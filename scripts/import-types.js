import { fileURLToPath } from 'node:url';
import {
  fetchAllPaginatedList,
  fetchCachedResource,
  mapWithConcurrency,
} from './lib/pokeapi.js';
import { batchUpsert, getSupabaseAdmin } from './lib/supabaseAdmin.js';
import { transformTypeEffectiveness } from './lib/transformers.js';

export async function importTypes({ useCache = true } = {}) {
  console.log('\n[Types] Fetching type list from PokéAPI...');
  const supabase = getSupabaseAdmin();
  const typeStubs = await fetchAllPaginatedList('type', 50);

  const failed = [];
  const typeDetails = await mapWithConcurrency(
    typeStubs,
    8,
    async (stub) => {
      try {
        return await fetchCachedResource('type', stub.url, { useCache });
      } catch (err) {
        failed.push({ resource: 'type', name: stub.name, error: err.message });
        return null;
      }
    },
    { delayMs: 20 }
  );

  const rows = typeDetails
    .filter(Boolean)
    .flatMap((typeJson) => transformTypeEffectiveness(typeJson));

  console.log(`[Types] Upserting ${rows.length} type_effectiveness matrix rows...`);
  await batchUpsert(supabase, 'type_effectiveness', rows, {
    onConflict: 'attacking_type,defending_type',
    batchSize: 200,
  });

  console.log(`[Types] Done. Imported ${rows.length} rows (${failed.length} failed).`);
  return { count: rows.length, failed };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const useCache = !process.argv.includes('--refresh');
  importTypes({ useCache }).catch((err) => {
    console.error('[Types] Fatal error:', err);
    process.exit(1);
  });
}
