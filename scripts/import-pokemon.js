import { fileURLToPath } from 'node:url';
import {
  extractIdFromUrl,
  fetchAllPaginatedList,
  fetchCachedResource,
  mapWithConcurrency,
  verifyImageUrlExists,
} from './lib/pokeapi.js';
import {
  batchUpsert,
  getSupabaseAdmin,
  loadImportState,
  resetImportState,
  saveImportState,
} from './lib/supabaseAdmin.js';
import { transformPokemonVariety } from './lib/transformers.js';
import { importTypes } from './import-types.js';
import { importSpecies } from './import-species.js';
import { importAbilities } from './import-abilities.js';
import { importMoves } from './import-moves.js';
import { importForms } from './import-forms.js';

async function loadExistingMap(supabase, table, columns = 'id') {
  const rows = [];
  let from = 0;
  const pageSize = 1000;
  while (true) {
    const { data, error } = await supabase
      .from(table)
      .select(columns)
      .range(from, from + pageSize - 1);
    if (error) throw new Error(`Failed loading ${table}: ${error.message}`);
    if (!data || data.length === 0) break;
    rows.push(...data);
    if (data.length < pageSize) break;
    from += pageSize;
  }
  return rows;
}

export async function importPokemonVarieties({
  useCache = true,
  resume = false,
  skipArtworkVerify = false,
} = {}) {
  console.log('\n[Pokemon] Fetching all pokemon varieties from PokéAPI...');
  const supabase = getSupabaseAdmin();
  const state = await loadImportState();
  const completedSet = new Set(resume ? state.completed.pokemon || [] : []);

  const speciesRows = await loadExistingMap(supabase, 'pokemon_species', 'id, display_name');
  const speciesDisplayById = new Map(speciesRows.map((s) => [s.id, s.display_name]));

  const abilityRowsDb = await loadExistingMap(supabase, 'abilities', 'id');
  const validAbilityIds = new Set(abilityRowsDb.map((a) => a.id));

  const moveRowsDb = await loadExistingMap(supabase, 'moves', 'id');
  const validMoveIds = new Set(moveRowsDb.map((m) => m.id));

  const stubs = await fetchAllPaginatedList('pokemon', 200);
  console.log(`[Pokemon] Found ${stubs.length} pokemon varieties.`);

  const failed = [];
  const rawPokemonList = await mapWithConcurrency(
    stubs,
    12,
    async (stub) => {
      const id = extractIdFromUrl(stub.url);
      try {
        const pokemonJson = await fetchCachedResource('pokemon', stub.url, { useCache });
        // Fetch primary form metadata (cached for importForms reuse)
        const primaryFormUrl = pokemonJson.forms?.[0]?.url || null;
        let defaultFormJson = null;
        if (primaryFormUrl) {
          try {
            defaultFormJson = await fetchCachedResource('pokemon-form', primaryFormUrl, {
              useCache,
            });
          } catch {
            defaultFormJson = null;
          }
        }
        return { pokemonJson, defaultFormJson };
      } catch (err) {
        failed.push({ id, name: stub.name, error: err.message });
        return null;
      }
    },
    {
      delayMs: 20,
      onProgress: (done, total) => {
        process.stdout.write(`\r[Pokemon] Downloaded ${done}/${total}`);
      },
    }
  );
  process.stdout.write('\n');

  const validEntries = rawPokemonList.filter(Boolean);

  // Process default varieties first so default artwork is resolved for fallbacks
  validEntries.sort((a, b) => Number(b.pokemonJson.is_default) - Number(a.pokemonJson.is_default));

  const defaultArtworkBySpecies = new Map();
  const artworkByPokemonId = new Map();
  const missingArtwork = [];

  console.log('[Pokemon] Resolving and verifying official artwork URLs...');
  await mapWithConcurrency(
    validEntries.filter((e) => e.pokemonJson.is_default),
    20,
    async ({ pokemonJson }) => {
      const candidatePrimary =
        pokemonJson.sprites?.other?.['official-artwork']?.front_default || null;
      const candidateShiny =
        pokemonJson.sprites?.other?.['official-artwork']?.front_shiny || null;

      const primaryOk = skipArtworkVerify
        ? Boolean(candidatePrimary)
        : await verifyImageUrlExists(candidatePrimary);
      const shinyOk = skipArtworkVerify
        ? Boolean(candidateShiny)
        : await verifyImageUrlExists(candidateShiny);

      const resolved = {
        officialArtworkUrl: primaryOk ? candidatePrimary : null,
        officialArtworkShinyUrl: shinyOk ? candidateShiny : null,
        isArtworkFallback: false,
      };

      const speciesId = extractIdFromUrl(pokemonJson.species?.url);
      if (speciesId) {
        defaultArtworkBySpecies.set(speciesId, resolved);
      }
      artworkByPokemonId.set(pokemonJson.id, resolved);

      if (!resolved.officialArtworkUrl) {
        missingArtwork.push({
          id: pokemonJson.id,
          name: pokemonJson.name,
          is_default: true,
        });
      }
    },
    { delayMs: 10 }
  );

  await mapWithConcurrency(
    validEntries.filter((e) => !e.pokemonJson.is_default),
    20,
    async ({ pokemonJson }) => {
      const candidatePrimary =
        pokemonJson.sprites?.other?.['official-artwork']?.front_default || null;
      const candidateShiny =
        pokemonJson.sprites?.other?.['official-artwork']?.front_shiny || null;

      const primaryOk = skipArtworkVerify
        ? Boolean(candidatePrimary)
        : await verifyImageUrlExists(candidatePrimary);
      const shinyOk = skipArtworkVerify
        ? Boolean(candidateShiny)
        : await verifyImageUrlExists(candidateShiny);

      const speciesId = extractIdFromUrl(pokemonJson.species?.url);
      const speciesDefault = speciesId ? defaultArtworkBySpecies.get(speciesId) : null;

      let officialArtworkUrl = primaryOk ? candidatePrimary : null;
      let isArtworkFallback = false;

      if (!officialArtworkUrl && speciesDefault?.officialArtworkUrl) {
        officialArtworkUrl = speciesDefault.officialArtworkUrl;
        isArtworkFallback = true;
      }

      const officialArtworkShinyUrl = shinyOk
        ? candidateShiny
        : speciesDefault?.officialArtworkShinyUrl || null;

      artworkByPokemonId.set(pokemonJson.id, {
        officialArtworkUrl,
        officialArtworkShinyUrl,
        isArtworkFallback,
      });

      if (!primaryOk) {
        missingArtwork.push({
          id: pokemonJson.id,
          name: pokemonJson.name,
          is_default: false,
          fallback_used: isArtworkFallback,
        });
      }
    },
    { delayMs: 10 }
  );

  const pendingEntries = validEntries.filter(
    (e) => !completedSet.has(e.pokemonJson.id)
  );

  const pokemonRows = [];
  const typeRows = [];
  const statsRows = [];
  const abilityRows = [];
  const moveRows = [];

  for (const { pokemonJson, defaultFormJson } of pendingEntries) {
    const speciesId = extractIdFromUrl(pokemonJson.species?.url);
    const transformed = transformPokemonVariety({
      pokemonJson,
      defaultFormJson,
      speciesDisplayName: speciesDisplayById.get(speciesId) || null,
      artwork: artworkByPokemonId.get(pokemonJson.id) || {},
    });

    if (!speciesDisplayById.has(transformed.pokemonRow.species_id)) {
      failed.push({
        id: pokemonJson.id,
        name: pokemonJson.name,
        error: `Missing species ${transformed.pokemonRow.species_id}`,
      });
      continue;
    }

    pokemonRows.push(transformed.pokemonRow);
    typeRows.push(...transformed.typeRows);
    statsRows.push(transformed.statsRow);
    abilityRows.push(
      ...transformed.abilityRows.filter((a) => validAbilityIds.has(a.ability_id))
    );
    moveRows.push(...transformed.moveRows.filter((m) => validMoveIds.has(m.move_id)));
  }

  if (pokemonRows.length > 0) {
    console.log(`[Pokemon] Upserting ${pokemonRows.length} pokemon varieties...`);
    await batchUpsert(supabase, 'pokemon', pokemonRows, {
      onConflict: 'id',
      batchSize: 200,
    });

    console.log(`[Pokemon] Upserting ${statsRows.length} pokemon_stats rows...`);
    await batchUpsert(supabase, 'pokemon_stats', statsRows, {
      onConflict: 'pokemon_id',
      batchSize: 250,
    });

    console.log(`[Pokemon] Upserting ${typeRows.length} pokemon_types rows...`);
    await batchUpsert(supabase, 'pokemon_types', typeRows, {
      onConflict: 'pokemon_id,slot',
      batchSize: 400,
    });

    console.log(`[Pokemon] Upserting ${abilityRows.length} pokemon_abilities rows...`);
    await batchUpsert(supabase, 'pokemon_abilities', abilityRows, {
      onConflict: 'pokemon_id,slot',
      batchSize: 400,
    });

    console.log(`[Pokemon] Upserting ${moveRows.length} pokemon_moves rows...`);
    await batchUpsert(supabase, 'pokemon_moves', moveRows, {
      onConflict: 'pokemon_id,move_id',
      batchSize: 500,
    });
  }

  state.completed.pokemon = Array.from(
    new Set([...completedSet, ...pokemonRows.map((r) => r.id)])
  );
  state.failed.pokemon = failed;
  state.missingArtwork = missingArtwork;
  await saveImportState(state);

  console.log(
    `[Pokemon] Done. Upserted ${pokemonRows.length} varieties, ${missingArtwork.length} missing/fallback artwork, ${failed.length} failed.`
  );
  return {
    count: validEntries.length,
    upserted: pokemonRows.length,
    missingArtwork,
    failed,
  };
}

export async function runFullImport({ useCache = true, resume = false, reset = false } = {}) {
  if (reset) {
    await resetImportState();
  }

  const startedAt = Date.now();
  console.log('====================================================');
  console.log('  POKÉMON DRAFT ARENA — FULL POKÉAPI IMPORT');
  console.log('====================================================');

  const typesRes = await importTypes({ useCache });
  const speciesRes = await importSpecies({ useCache, resume });
  const abilitiesRes = await importAbilities({ useCache, resume });
  const movesRes = await importMoves({ useCache, resume });
  const pokemonRes = await importPokemonVarieties({ useCache, resume });
  const formsRes = await importForms({ useCache, resume });

  const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(1);
  console.log('\n====================================================');
  console.log(`  IMPORT COMPLETE in ${elapsedSec}s`);
  console.log('====================================================');
  console.log(`  Type matrix rows:  ${typesRes.count}`);
  console.log(`  Species processed: ${speciesRes.count} (upserted ${speciesRes.upserted})`);
  console.log(`  Abilities:         ${abilitiesRes.count} (upserted ${abilitiesRes.upserted})`);
  console.log(`  Moves:             ${movesRes.count} (upserted ${movesRes.upserted})`);
  console.log(`  Varieties:         ${pokemonRes.count} (upserted ${pokemonRes.upserted})`);
  console.log(`  Forms:             ${formsRes.count} (upserted ${formsRes.upserted})`);
  console.log(`  Missing/fallback artwork records: ${pokemonRes.missingArtwork.length}`);
  const totalFailed =
    typesRes.failed.length +
    speciesRes.failed.length +
    abilitiesRes.failed.length +
    movesRes.failed.length +
    pokemonRes.failed.length +
    formsRes.failed.length;
  console.log(`  Failed records:    ${totalFailed}`);
  console.log('====================================================\n');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const useCache = !process.argv.includes('--refresh');
  const resume = process.argv.includes('--resume');
  const reset = process.argv.includes('--reset');
  const runAll = process.argv.includes('--all');

  const runner = runAll
    ? runFullImport({ useCache, resume, reset })
    : importPokemonVarieties({ useCache, resume });

  runner.catch((err) => {
    console.error('[Import] Fatal error:', err);
    process.exit(1);
  });
}
