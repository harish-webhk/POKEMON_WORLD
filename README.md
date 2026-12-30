# Pokémon Draft Arena — Phases 1–5

Multiplayer Pokémon auction & competitive team-building platform built with React, Vite, Tailwind CSS, Supabase PostgreSQL, Supabase Auth, Supabase Realtime, and PokéAPI.

## Setup

1. Copy `.env.example` to `.env` and fill in your Supabase project credentials:
   - `VITE_SUPABASE_URL` & `VITE_SUPABASE_ANON_KEY` (frontend public read-only + auth access)
   - `SUPABASE_URL` & `SUPABASE_SERVICE_ROLE_KEY` (backend importer scripts only)
   - `DATABASE_URL` (optional, for running SQL migrations via CLI)

2. Apply database migrations in order:
   - `supabase/migrations/001_initial_pokemon_schema.sql`
   - `supabase/migrations/002_phase2_catalogue_indexes_and_view.sql`
   - `supabase/migrations/003_phase3_auth_rooms_lobby.sql`
   - `supabase/migrations/004_phase4_auction_engine.sql`
   - `supabase/migrations/005_phase5_fix_room_invite_code_pgcrypto.sql`
   - `supabase/migrations/006_phase1_match_setup.sql`
   - `supabase/migrations/007_phase2_random_pokemon_engine.sql`
   - `supabase/migrations/008_private_turn_draft_arena.sql`
   Or set `DATABASE_URL` in `.env` and run `npm run db:migrate`.

3. Run the full PokéAPI import (if not already imported):
   ```bash
   npm run import:all
   npm run import:verify
   ```

# Pokemon-Game

4. Run tests and start the application:
   ```bash
   npm test
   npm run dev
   ```
