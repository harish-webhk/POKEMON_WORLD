-- ============================================================================
-- Migration 039: Pokémon Catch 3D Expedition, Unified Squad & PokéBox Storage,
-- and Fused Pokémon AI Artwork Cloud Cache.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Caught Pokémon & Saved Hybrid Storage (powers /catch, /squad, /fusion, /arena-2d)
CREATE TABLE IF NOT EXISTS public.caught_pokemon (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  pokemon_id INTEGER NOT NULL,
  species_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  display_name TEXT NOT NULL,
  nickname TEXT,
  primary_type TEXT NOT NULL DEFAULT 'normal',
  secondary_type TEXT,
  cp INTEGER NOT NULL DEFAULT 300 CHECK (cp >= 10),
  level INTEGER NOT NULL DEFAULT 10 CHECK (level BETWEEN 1 AND 100),
  is_favorite BOOLEAN NOT NULL DEFAULT false,
  in_squad BOOLEAN NOT NULL DEFAULT false,
  squad_slot INTEGER CHECK (squad_slot IS NULL OR (squad_slot BETWEEN 1 AND 6)),
  is_fusion BOOLEAN NOT NULL DEFAULT false,
  fusion_data JSONB,
  caught_biome TEXT NOT NULL DEFAULT 'Viridian Meadow',
  ball_used TEXT NOT NULL DEFAULT 'Poké Ball',
  artwork_url TEXT,
  weight_kg NUMERIC(6, 1) DEFAULT 6.0,
  height_m NUMERIC(5, 2) DEFAULT 0.4,
  gender TEXT DEFAULT 'Male',
  caught_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_caught_pokemon_user_caught
  ON public.caught_pokemon (user_id, caught_at DESC);

CREATE INDEX IF NOT EXISTS idx_caught_pokemon_user_squad
  ON public.caught_pokemon (user_id, in_squad, squad_slot);

-- 2. Shared Fused Pokémon Artwork Cache (instant cloud cache for generated AI fusions)
CREATE TABLE IF NOT EXISTS public.fused_pokemon (
  pair_key TEXT PRIMARY KEY,
  head_id INTEGER NOT NULL,
  body_id INTEGER NOT NULL,
  fused_name TEXT NOT NULL,
  types TEXT[] NOT NULL DEFAULT ARRAY['psychic']::TEXT[],
  ability_name TEXT,
  artwork_url TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'gemini',
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. Trainer Catch Expedition Bag Inventory
CREATE TABLE IF NOT EXISTS public.trainer_catch_inventory (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  poke_balls INTEGER NOT NULL DEFAULT 124 CHECK (poke_balls >= 0),
  great_balls INTEGER NOT NULL DEFAULT 32 CHECK (great_balls >= 0),
  ultra_balls INTEGER NOT NULL DEFAULT 15 CHECK (ultra_balls >= 0),
  razz_berries INTEGER NOT NULL DEFAULT 6 CHECK (razz_berries >= 0),
  nanab_berries INTEGER NOT NULL DEFAULT 4 CHECK (nanab_berries >= 0),
  total_caught INTEGER NOT NULL DEFAULT 0 CHECK (total_caught >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Enable Row Level Security
ALTER TABLE public.caught_pokemon ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fused_pokemon ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trainer_catch_inventory ENABLE ROW LEVEL SECURITY;

-- Policies for caught_pokemon
DROP POLICY IF EXISTS "Users can view own caught pokemon" ON public.caught_pokemon;
CREATE POLICY "Users can view own caught pokemon"
  ON public.caught_pokemon FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own caught pokemon" ON public.caught_pokemon;
CREATE POLICY "Users can insert own caught pokemon"
  ON public.caught_pokemon FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own caught pokemon" ON public.caught_pokemon;
CREATE POLICY "Users can update own caught pokemon"
  ON public.caught_pokemon FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own caught pokemon" ON public.caught_pokemon;
CREATE POLICY "Users can delete own caught pokemon"
  ON public.caught_pokemon FOR DELETE
  USING (auth.uid() = user_id);

-- Policies for fused_pokemon (readable by all, writable by authenticated trainers)
DROP POLICY IF EXISTS "Anyone can read cached fused pokemon" ON public.fused_pokemon;
CREATE POLICY "Anyone can read cached fused pokemon"
  ON public.fused_pokemon FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Authenticated users can cache fused pokemon" ON public.fused_pokemon;
CREATE POLICY "Authenticated users can cache fused pokemon"
  ON public.fused_pokemon FOR INSERT
  WITH CHECK (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Authenticated users can update own cached fused pokemon" ON public.fused_pokemon;
CREATE POLICY "Authenticated users can update own cached fused pokemon"
  ON public.fused_pokemon FOR UPDATE
  USING (auth.uid() = created_by);

-- Policies for trainer_catch_inventory
DROP POLICY IF EXISTS "Users can manage own catch inventory" ON public.trainer_catch_inventory;
CREATE POLICY "Users can manage own catch inventory"
  ON public.trainer_catch_inventory FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);
