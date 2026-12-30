-- ============================================================================
-- Migration 046: Public Active Squad Showcase RPCs & Squad vs. Squad Challenges
-- Safely exposes ONLY `in_squad = true` Pokémon (never private box storage or
-- personal notes) for Public Trainer Profiles and the Community Hub, and adds
-- `public.squad_battle_challenges` to record 6v6 Squad vs. Squad battles.
-- ============================================================================

-- Ensure caught_pokemon has is_shiny column even if older migrations were skipped
ALTER TABLE IF EXISTS public.caught_pokemon
  ADD COLUMN IF NOT EXISTS is_shiny BOOLEAN NOT NULL DEFAULT FALSE;

-- 1. Squad vs. Squad Challenge History Table
CREATE TABLE IF NOT EXISTS public.squad_battle_challenges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  challenger_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  opponent_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  opponent_key TEXT NOT NULL,
  opponent_name TEXT NOT NULL,
  opponent_type TEXT NOT NULL DEFAULT 'boss' CHECK (opponent_type IN ('boss', 'trainer')),
  player_squad_power INTEGER NOT NULL DEFAULT 0,
  opponent_squad_power INTEGER NOT NULL DEFAULT 0,
  player_remaining INTEGER NOT NULL DEFAULT 0,
  opponent_remaining INTEGER NOT NULL DEFAULT 0,
  winner TEXT NOT NULL CHECK (winner IN ('player', 'opponent')),
  coins_earned INTEGER NOT NULL DEFAULT 0,
  xp_earned INTEGER NOT NULL DEFAULT 0,
  summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_squad_battle_challenges_challenger_created
  ON public.squad_battle_challenges (challenger_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_squad_battle_challenges_opponent_user
  ON public.squad_battle_challenges (opponent_user_id, created_at DESC)
  WHERE opponent_user_id IS NOT NULL;

ALTER TABLE public.squad_battle_challenges ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "squad_battle_challenges_select_own" ON public.squad_battle_challenges;
CREATE POLICY "squad_battle_challenges_select_own"
  ON public.squad_battle_challenges
  FOR SELECT
  TO authenticated
  USING (auth.uid() = challenger_id OR auth.uid() = opponent_user_id);

DROP POLICY IF EXISTS "squad_battle_challenges_insert_own" ON public.squad_battle_challenges;
CREATE POLICY "squad_battle_challenges_insert_own"
  ON public.squad_battle_challenges
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = challenger_id);

GRANT SELECT, INSERT ON public.squad_battle_challenges TO authenticated;

-- 2. Public Active Squad RPC for a single trainer (safe showcase projection only)
CREATE OR REPLACE FUNCTION public.get_public_trainer_active_squad(p_user_id UUID)
RETURNS TABLE (
  id UUID,
  pokemon_id INTEGER,
  species_id INTEGER,
  name TEXT,
  display_name TEXT,
  nickname TEXT,
  primary_type TEXT,
  secondary_type TEXT,
  cp INTEGER,
  level INTEGER,
  is_shiny BOOLEAN,
  is_fusion BOOLEAN,
  artwork_url TEXT,
  squad_slot INTEGER
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    cp_row.id,
    cp_row.pokemon_id,
    cp_row.species_id,
    cp_row.name,
    cp_row.display_name,
    cp_row.nickname,
    cp_row.primary_type,
    cp_row.secondary_type,
    cp_row.cp,
    cp_row.level,
    COALESCE(cp_row.is_shiny, FALSE) AS is_shiny,
    COALESCE(cp_row.is_fusion, FALSE) AS is_fusion,
    cp_row.artwork_url,
    COALESCE(cp_row.squad_slot, 99) AS squad_slot
  FROM public.caught_pokemon cp_row
  WHERE cp_row.user_id = p_user_id
    AND cp_row.in_squad = TRUE
  ORDER BY COALESCE(cp_row.squad_slot, 99) ASC, cp_row.cp DESC
  LIMIT 6;
$$;

REVOKE ALL ON FUNCTION public.get_public_trainer_active_squad(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_trainer_active_squad(UUID) TO authenticated, anon;

-- 3. Community Featured Active Squads RPC (top trainers with public 1–6 Pokémon Active Squads)
CREATE OR REPLACE FUNCTION public.get_community_featured_squads(p_limit INTEGER DEFAULT 12)
RETURNS TABLE (
  trainer_id UUID,
  display_name TEXT,
  username TEXT,
  avatar_key TEXT,
  avatar_url TEXT,
  trainer_level INTEGER,
  squad_count INTEGER,
  squad_power INTEGER,
  squad_members JSONB
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH squad_agg AS (
    SELECT
      c.user_id,
      COUNT(*)::INTEGER AS squad_count,
      COALESCE(SUM(c.cp), 0)::INTEGER AS squad_power,
      jsonb_agg(
        jsonb_build_object(
          'id', c.id,
          'pokemon_id', c.pokemon_id,
          'species_id', c.species_id,
          'name', c.name,
          'display_name', c.display_name,
          'nickname', c.nickname,
          'primary_type', c.primary_type,
          'secondary_type', c.secondary_type,
          'cp', c.cp,
          'level', c.level,
          'is_shiny', COALESCE(c.is_shiny, FALSE),
          'is_fusion', COALESCE(c.is_fusion, FALSE),
          'artwork_url', c.artwork_url,
          'squad_slot', COALESCE(c.squad_slot, 99)
        )
        ORDER BY COALESCE(c.squad_slot, 99) ASC, c.cp DESC
      ) AS squad_members
    FROM public.caught_pokemon c
    WHERE c.in_squad = TRUE
    GROUP BY c.user_id
  )
  SELECT
    sa.user_id AS trainer_id,
    COALESCE(p.display_name, 'Trainer') AS display_name,
    p.username,
    COALESCE(p.avatar_key, 'pikachu') AS avatar_key,
    p.avatar_url,
    COALESCE(tp.level, 1)::INTEGER AS trainer_level,
    LEAST(sa.squad_count, 6)::INTEGER AS squad_count,
    sa.squad_power,
    sa.squad_members
  FROM squad_agg sa
  LEFT JOIN public.player_profiles p ON p.id = sa.user_id
  LEFT JOIN public.trainer_progression tp ON tp.trainer_id = sa.user_id
  WHERE sa.squad_count > 0
  ORDER BY sa.squad_power DESC, sa.squad_count DESC
  LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 12), 24));
$$;

REVOKE ALL ON FUNCTION public.get_community_featured_squads(INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_community_featured_squads(INTEGER) TO authenticated, anon;
