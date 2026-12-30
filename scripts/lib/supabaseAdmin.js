import fs from 'node:fs/promises';
import path from 'node:path';
import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';

dotenv.config();

const STATE_FILE = path.resolve(process.cwd(), '.import-state.json');

export function getSupabaseAdmin() {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceKey) {
    throw new Error(
      'Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in environment (.env). Backend imports require the service role key.'
    );
  }

  return createClient(url, serviceKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

/**
 * Idempotent batched upsert with retry logic.
 */
export async function batchUpsert(
  supabase,
  table,
  rows,
  { onConflict = 'id', batchSize = 250, retries = 5 } = {}
) {
  if (!rows || rows.length === 0) return { count: 0 };

  let totalProcessed = 0;

  for (let i = 0; i < rows.length; i += batchSize) {
    const chunk = rows.slice(i, i + batchSize);
    let lastErr;

    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        const { error } = await supabase.from(table).upsert(chunk, {
          onConflict,
          ignoreDuplicates: false,
        });

        if (!error) {
          totalProcessed += chunk.length;
          lastErr = null;
          break;
        }

        lastErr = error;
        if (error.message && /schema cache/i.test(error.message)) {
          throw new Error(
            `Database table "public.${table}" was not found in Supabase (${error.message}). Apply supabase/migrations/001..007 in the Supabase SQL Editor before running imports.`
          );
        }
      } catch (thrown) {
        if (thrown?.message && /Database table "public\./.test(thrown.message)) {
          throw thrown;
        }
        lastErr = thrown;
      }

      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 800 * 2 ** attempt));
      }
    }

    if (lastErr) {
      throw new Error(
        `Upsert failed for ${table} (batch ${i}-${i + chunk.length}): ${lastErr.message}`
      );
    }

    if (rows.length >= 5000 && ((i / batchSize) % 10 === 9 || i + batchSize >= rows.length)) {
      process.stdout.write(`\r[${table}] Upserted ${Math.min(i + batchSize, rows.length)}/${rows.length}`);
    }
  }

  if (rows.length >= 5000) process.stdout.write('\n');
  return { count: totalProcessed };
}

export async function loadImportState() {
  try {
    const raw = await fs.readFile(STATE_FILE, 'utf8');
    return JSON.parse(raw);
  } catch {
    return {
      completed: {},
      failed: {},
      missingArtwork: [],
      lastUpdated: null,
    };
  }
}

export async function saveImportState(state) {
  state.lastUpdated = new Date().toISOString();
  await fs.writeFile(STATE_FILE, JSON.stringify(state, null, 2), 'utf8');
}

export async function resetImportState() {
  try {
    await fs.unlink(STATE_FILE);
  } catch {
    // ignore if absent
  }
}
