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
  saveImportState,
} from './lib/supabaseAdmin.js';
import { transformPokemonForm } from './lib/transformers.js';

async function loadVarietyMap(supabase) {
  const map = new Map();
  let from = 0;
  const pageSize = 1000;
  while (true) {
    const { data, error } = await supabase
      .from('pokemon')
      .select('id, is_default, official_artwork_url, official_artwork_shiny_url')
      .range(from, from + pageSize - 1);
    if (error) throw new Error(`Failed loading pokemon varieties: ${error.message}`);
    if (!data || data.length === 0) break;
    for (const row of data) map.set(row.id, row);
    if (data.length < pageSize) break;
    from += pageSize;
  }
  return map;
}

export async function importForms({
  useCache = true,
  resume = false,
  skipArtworkVerify = false,
} = {}) {
  console.log('\n[Forms] Fetching all pokemon-form records from PokéAPI...');
  const supabase = getSupabaseAdmin();
  const state = await loadImportState();
  const completedSet = new Set(resume ? state.completed.forms || [] : []);

  const varietyMap = await loadVarietyMap(supabase);
  const stubs = await fetchAllPaginatedList('pokemon-form', 200);
  const pendingStubs = stubs.filter((s) => !completedSet.has(extractIdFromUrl(s.url)));
  console.log(
    `[Forms] Found ${stubs.length} forms (${pendingStubs.length} to process).`
  );

  const failed = [];
  const rows = [];

  await mapWithConcurrency(
    pendingStubs,
    12,
    async (stub) => {
      const id = extractIdFromUrl(stub.url);
      try {
        const formJson = await fetchCachedResource('pokemon-form', stub.url, { useCache });
        const pokemonId = extractIdFromUrl(formJson.pokemon?.url);
        const varietyInfo = varietyMap.get(pokemonId);

        if (!varietyInfo) {
          failed.push({
            id,
            name: stub.name,
            error: `Missing parent variety ${pokemonId}`,
          });
          return;
        }

        const candidateArt =
          formJson.sprites?.other?.['official-artwork']?.front_default || null;
        const candidateShinyArt =
          formJson.sprites?.other?.['official-artwork']?.front_shiny || null;

        let verifiedArtworkUrl = null;
        let verifiedShinyArtworkUrl = null;

        // Only verify if distinct from the variety's already-verified artwork URL
        if (candidateArt) {
          if (candidateArt === varietyInfo.official_artwork_url) {
            verifiedArtworkUrl = candidateArt;
          } else if (
            skipArtworkVerify ||
            (await verifyImageUrlExists(candidateArt))
          ) {
            verifiedArtworkUrl = candidateArt;
          }
        }

        if (candidateShinyArt) {
          if (candidateShinyArt === varietyInfo.official_artwork_shiny_url) {
            verifiedShinyArtworkUrl = candidateShinyArt;
          } else if (
            skipArtworkVerify ||
            (await verifyImageUrlExists(candidateShinyArt))
          ) {
            verifiedShinyArtworkUrl = candidateShinyArt;
          }
        }

        rows.push(
          transformPokemonForm({
            formJson,
            varietyInfo,
            verifiedArtworkUrl,
            verifiedShinyArtworkUrl,
          })
        );
      } catch (err) {
        failed.push({ id, name: stub.name, error: err.message });
      }
    },
    {
      delayMs: 20,
      onProgress: (done, total) => {
        process.stdout.write(`\r[Forms] Downloaded ${done}/${total}`);
      },
    }
  );
  process.stdout.write('\n');

  if (rows.length > 0) {
    console.log(`[Forms] Upserting ${rows.length} pokemon_forms...`);
    await batchUpsert(supabase, 'pokemon_forms', rows, {
      onConflict: 'id',
      batchSize: 250,
    });
  }

  state.completed.forms = Array.from(
    new Set([...completedSet, ...rows.map((r) => r.id)])
  );
  state.failed.forms = failed;
  await saveImportState(state);

  console.log(
    `[Forms] Done. Upserted ${rows.length} forms (${failed.length} failed).`
  );
  return { count: stubs.length, upserted: rows.length, failed };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const useCache = !process.argv.includes('--refresh');
  const resume = process.argv.includes('--resume');
  importForms({ useCache, resume }).catch((err) => {
    console.error('[Forms] Fatal error:', err);
    process.exit(1);
  });
}
