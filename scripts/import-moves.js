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
import { transformMove } from './lib/transformers.js';

export async function importMoves({ useCache = true, resume = false } = {}) {
  console.log('\n[Moves] Fetching all moves from PokéAPI...');
  const supabase = getSupabaseAdmin();
  const state = await loadImportState();
  const completedSet = new Set(resume ? state.completed.moves || [] : []);

  const stubs = await fetchAllPaginatedList('move', 200);
  const pendingStubs = stubs.filter((s) => !completedSet.has(extractIdFromUrl(s.url)));
  console.log(`[Moves] Found ${stubs.length} moves (${pendingStubs.length} to process).`);

  const failed = [];
  const rows = [];

  await mapWithConcurrency(
    pendingStubs,
    12,
    async (stub) => {
      const id = extractIdFromUrl(stub.url);
      try {
        const moveJson = await fetchCachedResource('move', stub.url, { useCache });
        rows.push(transformMove(moveJson));
      } catch (err) {
        failed.push({ id, name: stub.name, error: err.message });
      }
    },
    {
      delayMs: 20,
      onProgress: (done, total) => {
        process.stdout.write(`\r[Moves] Downloaded ${done}/${total}`);
      },
    }
  );
  process.stdout.write('\n');

  if (rows.length > 0) {
    console.log(`[Moves] Upserting ${rows.length} moves...`);
    await batchUpsert(supabase, 'moves', rows, {
      onConflict: 'id',
      batchSize: 250,
    });
  }

  state.completed.moves = Array.from(new Set([...completedSet, ...rows.map((r) => r.id)]));
  state.failed.moves = failed;
  await saveImportState(state);

  console.log(`[Moves] Done. Upserted ${rows.length} moves (${failed.length} failed).`);
  return { count: stubs.length, upserted: rows.length, failed };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const useCache = !process.argv.includes('--refresh');
  const resume = process.argv.includes('--resume');
  importMoves({ useCache, resume }).catch((err) => {
    console.error('[Moves] Fatal error:', err);
    process.exit(1);
  });
}
