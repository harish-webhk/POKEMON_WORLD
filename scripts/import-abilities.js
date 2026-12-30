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
import { transformAbility } from './lib/transformers.js';

export async function importAbilities({ useCache = true, resume = false } = {}) {
  console.log('\n[Abilities] Fetching all abilities from PokéAPI...');
  const supabase = getSupabaseAdmin();
  const state = await loadImportState();
  const completedSet = new Set(resume ? state.completed.abilities || [] : []);

  const stubs = await fetchAllPaginatedList('ability', 200);
  const pendingStubs = stubs.filter((s) => !completedSet.has(extractIdFromUrl(s.url)));
  console.log(
    `[Abilities] Found ${stubs.length} abilities (${pendingStubs.length} to process).`
  );

  const failed = [];
  const rows = [];

  await mapWithConcurrency(
    pendingStubs,
    12,
    async (stub) => {
      const id = extractIdFromUrl(stub.url);
      try {
        const abilityJson = await fetchCachedResource('ability', stub.url, { useCache });
        rows.push(transformAbility(abilityJson));
      } catch (err) {
        failed.push({ id, name: stub.name, error: err.message });
      }
    },
    {
      delayMs: 20,
      onProgress: (done, total) => {
        process.stdout.write(`\r[Abilities] Downloaded ${done}/${total}`);
      },
    }
  );
  process.stdout.write('\n');

  if (rows.length > 0) {
    console.log(`[Abilities] Upserting ${rows.length} abilities...`);
    await batchUpsert(supabase, 'abilities', rows, {
      onConflict: 'id',
      batchSize: 200,
    });
  }

  state.completed.abilities = Array.from(
    new Set([...completedSet, ...rows.map((r) => r.id)])
  );
  state.failed.abilities = failed;
  await saveImportState(state);

  console.log(
    `[Abilities] Done. Upserted ${rows.length} abilities (${failed.length} failed).`
  );
  return { count: stubs.length, upserted: rows.length, failed };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const useCache = !process.argv.includes('--refresh');
  const resume = process.argv.includes('--resume');
  importAbilities({ useCache, resume }).catch((err) => {
    console.error('[Abilities] Fatal error:', err);
    process.exit(1);
  });
}
