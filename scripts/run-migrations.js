import fs from 'node:fs/promises';
import path from 'node:path';
import dotenv from 'dotenv';
import pg from 'pg';

dotenv.config();

const { Client } = pg;

async function runMigrations() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error(
      'Missing DATABASE_URL in .env. Either set DATABASE_URL or run supabase/migrations/001_initial_pokemon_schema.sql in the Supabase SQL Editor.'
    );
    process.exit(1);
  }

  const migrationsDir = path.resolve(process.cwd(), 'supabase', 'migrations');
  const files = (await fs.readdir(migrationsDir))
    .filter((f) => f.endsWith('.sql'))
    .sort();

  const client = new Client({
    connectionString: databaseUrl,
    ssl: { rejectUnauthorized: false },
  });

  await client.connect();
  try {
    for (const file of files) {
      const fullPath = path.join(migrationsDir, file);
      const sql = await fs.readFile(fullPath, 'utf8');
      console.log(`[Migrate] Applying ${file}...`);
      await client.query(sql);
      console.log(`[Migrate] Applied ${file} successfully.`);
    }
  } finally {
    await client.end();
  }
}

runMigrations().catch((err) => {
  console.error('[Migrate] Error:', err.message);
  process.exit(1);
});
