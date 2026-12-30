import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const MIGRATION_FILES = [
  'supabase/migrations/024_pokemon_arena_2d.sql',
  'supabase/migrations/025_pokeauction_classic_stat_competition.sql',
  'supabase/migrations/026_arena2d_realtime_actions.sql',
  'supabase/migrations/027_pokemon_scale_mode.sql',
  'supabase/migrations/028_trainer_progression_system.sql',
  'supabase/migrations/029_100_level_collection_and_mystery_rewards.sql',
  'supabase/migrations/030_isolate_auction_battle_modes.sql',
  'supabase/migrations/031_trainer_character_creator.sql',
];

describe('Database Migrations 024, 025 & 026 Schema Consistency', () => {
  for (const relPath of MIGRATION_FILES) {
    it(`${relPath} avoids invalid room_members.is_active, missing is_room_member, and GRANT...FROM syntax errors`, () => {
      const sql = readFileSync(resolve(relPath), 'utf8');

      // room_members uses status = 'active' / is_active_room_member(), never is_active
      expect(sql).not.toMatch(/\brm\.is_active\b/i);
      expect(sql).not.toMatch(/INSERT\s+INTO\s+public\.room_members\s*\([^)]*\bis_active\b/is);

      // Must call public.is_active_room_member(), never non-existent public.is_room_member()
      expect(sql).not.toMatch(/\bpublic\.is_room_member\s*\(/i);

      // GRANT statements must use TO <role>, never FROM <role>
      const grantBlocks = sql.match(/GRANT[\s\S]*?;/gi) || [];
      for (const stmt of grantBlocks) {
        expect(stmt).toMatch(/\bTO\s+(authenticated|anon|service_role|PUBLIC)\b/i);
        expect(stmt).not.toMatch(/\bFROM\s+(authenticated|anon|service_role|PUBLIC)\b/i);
      }

      // Even count of $$ dollar-quoting delimiters
      const dollarCount = (sql.match(/\$\$/g) || []).length;
      expect(dollarCount % 2).toBe(0);
    });
  }
});
