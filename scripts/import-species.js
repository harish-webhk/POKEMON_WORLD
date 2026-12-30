import { fileURLToPath } from 'node:url';
import {
  extractIdFromUrl,
  fetchAllPaginatedList,
  fetchCachedResource,
  mapWithConcurrency,
} from './lib/pokeapi.js';
import {
  batchUpsert,
  getSupabaseAdmin,
  loadImportState,
  saveImportState,
} from './lib/supabaseAdmin.js';
import {
  buildEvolutionTree,
  formatSlug,
  pickEnglishEntry,
  transformSpecies,
} from './lib/transformers.js';

export async function importSpecies({ useCache = true, resume = false } = {}) {
  console.log('\n[Species] Fetching all pokemon-species from PokéAPI...');
  const supabase = getSupabaseAdmin();
  const state = await loadImportState();
  const completedSet = new Set(resume ? state.completed.species || [] : []);

  const stubs = await fetchAllPaginatedList('pokemon-species', 200);
  console.log(`[Species] Found ${stubs.length} species stubs.`);

  const failed = [];
  const speciesList = await mapWithConcurrency(
    stubs,
    12,
    async (stub) => {
      try {
        return await fetchCachedResource('pokemon-species', stub.url, { useCache });
      } catch (err) {
        failed.push({ id: extractIdFromUrl(stub.url), name: stub.name, error: err.message });
        return null;
      }
    },
    {
      delayMs: 20,
      onProgress: (done, total) => {
        process.stdout.write(`\r[Species] Downloaded ${done}/${total}`);
      },
    }
  );
  process.stdout.write('\n');

  const validSpecies = speciesList.filter(Boolean);
  const displayNamesById = new Map();
  const chainIds = new Set();

  for (const sp of validSpecies) {
    displayNamesById.set(
      sp.id,
      pickEnglishEntry(sp.names, 'name') || formatSlug(sp.name)
    );
    const chainId = extractIdFromUrl(sp.evolution_chain?.url);
    if (chainId) chainIds.add(chainId);
  }

  console.log(`[Species] Fetching ${chainIds.size} unique evolution chains...`);
  const chainTreesById = new Map();
  await mapWithConcurrency(
    Array.from(chainIds),
    12,
    async (chainId) => {
      try {
        const chainJson = await fetchCachedResource('evolution-chain', chainId, {
          useCache,
        });
        chainTreesById.set(chainId, buildEvolutionTree(chainJson.chain, displayNamesById));
      } catch (err) {
        failed.push({ resource: 'evolution-chain', id: chainId, error: err.message });
      }
    },
    {
      delayMs: 20,
      onProgress: (done, total) => {
        process.stdout.write(`\r[EvolutionChains] Downloaded ${done}/${total}`);
      },
    }
  );
  process.stdout.write('\n');

  const rows = validSpecies
    .filter((sp) => !completedSet.has(sp.id))
    .map((sp) => {
      const chainId = extractIdFromUrl(sp.evolution_chain?.url);
      const chainTree = chainId ? chainTreesById.get(chainId) || null : null;
      return transformSpecies(sp, chainTree, displayNamesById);
    });

  if (rows.length > 0) {
    // Pass 1: Upsert without self-FK so pre-evolutions with higher National Dex IDs (e.g. Pichu #172 -> Pikachu #25) never fail FK checks
    const pass1Rows = rows.map((r) => ({ ...r, evolves_from_species_id: null }));
    console.log(`[Species] Upserting ${pass1Rows.length} species (pass 1: base records)...`);
    await batchUpsert(supabase, 'pokemon_species', pass1Rows, {
      onConflict: 'id',
      batchSize: 200,
    });

    // Pass 2: Upsert full records with evolves_from_species_id populated
    const pass2Rows = rows.filter((r) => r.evolves_from_species_id !== null);
    if (pass2Rows.length > 0) {
      console.log(`[Species] Linking ${pass2Rows.length} pre-evolution foreign keys (pass 2)...`);
      await batchUpsert(supabase, 'pokemon_species', pass2Rows, {
        onConflict: 'id',
        batchSize: 200,
      });
    }
  }

  state.completed.species = Array.from(
    new Set([...completedSet, ...rows.map((r) => r.id)])
  );
  state.failed.species = failed;
  await saveImportState(state);

  console.log(
    `[Species] Done. Upserted ${rows.length} species (${failed.length} failed).`
  );
  return { count: validSpecies.length, upserted: rows.length, failed };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const useCache = !process.argv.includes('--refresh');
  const resume = process.argv.includes('--resume');
  importSpecies({ useCache, resume }).catch((err) => {
    console.error('[Species] Fatal error:', err);
    process.exit(1);
  });
}
