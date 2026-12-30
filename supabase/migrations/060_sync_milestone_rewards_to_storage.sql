-- ============================================================================
-- Migration 060: Sync Claimed Milestone & Collection Pokémon to PokéBox Storage
--
-- Root Cause Fixed:
--   Progression RPCs (`select_starter_pokemon`, `claim_milestone_reward`,
--   `reveal_mystery_milestone`, `_prog_sync_milestones_and_evolutions`, and
--   `link_guest_progression_to_account`) inserted unlocked Pokémon ONLY into
--   `public.trainer_pokemon_collection`, never into `public.caught_pokemon`
--   (which powers `/squad` PokéBox / Caught Storage).
--
-- What this migration does (100% idempotent, zero duplicates, preserves all
-- existing caught/squad Pokémon, shinies, custom moves, CP, levels & favorites):
--   1. Adds `milestone_sync_key TEXT` + partial unique index on
--      `public.caught_pokemon (user_id, milestone_sync_key)` so every unlocked
--      progression Pokémon maps deterministically 1:1 (`collection:<pokemon_id>`)
--      while still allowing trainers to catch unlimited wild copies (`NULL` key).
--   2. Creates `public._sync_collection_row_to_caught_pokemon(...)` and attaches
--      an `AFTER INSERT` trigger on `public.trainer_pokemon_collection` so every
--      future Starter, Evolution, Roadmap, Milestone, or Mystery claim lands in
--      `public.caught_pokemon` inside the exact same atomic DB transaction.
--   3. Runs an idempotent backfill across all existing
--      `public.trainer_pokemon_collection` rows and claimed
--      `public.trainer_milestone_rewards` rows (e.g. Cobalion #638).
-- ============================================================================

ALTER TABLE IF EXISTS public.caught_pokemon
  ADD COLUMN IF NOT EXISTS tags TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS notes TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS trade_locked BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS is_shiny BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS original_trainer TEXT,
  ADD COLUMN IF NOT EXISTS milestone_sync_key TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS uq_caught_pokemon_user_milestone_sync
  ON public.caught_pokemon (user_id, milestone_sync_key)
  WHERE milestone_sync_key IS NOT NULL;

CREATE OR REPLACE FUNCTION public._sync_collection_row_to_caught_pokemon(
  p_trainer_id UUID,
  p_pokemon_id INTEGER,
  p_unlock_source TEXT DEFAULT 'milestone',
  p_milestone_level INTEGER DEFAULT NULL,
  p_unlocked_at TIMESTAMPTZ DEFAULT NOW()
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sync_key TEXT;
  v_sync_tag TEXT;
  v_existing_id UUID;
  v_poke RECORD;
  v_species_id INTEGER;
  v_name TEXT;
  v_display_name TEXT;
  v_primary_type TEXT;
  v_secondary_type TEXT;
  v_bst INTEGER;
  v_is_legendary BOOLEAN := FALSE;
  v_is_mythical BOOLEAN := FALSE;
  v_level INTEGER;
  v_cp INTEGER;
  v_caught_biome TEXT;
  v_ball_used TEXT;
  v_artwork_url TEXT;
  v_weight_kg NUMERIC(8,2);
  v_height_m NUMERIC(6,2);
  v_source TEXT;
  v_origin_tag TEXT;
  v_inserted_id UUID;
BEGIN
  IF p_trainer_id IS NULL OR p_pokemon_id IS NULL OR p_pokemon_id <= 0 THEN
    RETURN NULL;
  END IF;

  v_source := COALESCE(NULLIF(TRIM(p_unlock_source), ''), 'milestone');
  v_sync_key := 'collection:' || p_pokemon_id::TEXT;
  v_sync_tag := 'milestone_sync:' || v_sync_key;

  -- Idempotency check 1: Already synced via milestone_sync_key
  SELECT id INTO v_existing_id
  FROM public.caught_pokemon
  WHERE user_id = p_trainer_id
    AND milestone_sync_key = v_sync_key
  LIMIT 1;

  IF v_existing_id IS NOT NULL THEN
    RETURN v_existing_id;
  END IF;

  -- Idempotency check 2: Already synced earlier by client reconciliation tag (before Migration 060)
  SELECT id INTO v_existing_id
  FROM public.caught_pokemon
  WHERE user_id = p_trainer_id
    AND pokemon_id = p_pokemon_id
    AND (
      v_sync_tag = ANY(COALESCE(tags, ARRAY[]::TEXT[]))
      OR caught_biome ILIKE 'Milestone%'
      OR caught_biome ILIKE 'Starter Partner%'
      OR caught_biome ILIKE 'Mystery Vault%'
      OR caught_biome ILIKE 'Ultimate Vault%'
      OR caught_biome ILIKE 'Evolution Lv.%'
    )
  ORDER BY caught_at ASC
  LIMIT 1;

  IF v_existing_id IS NOT NULL THEN
    UPDATE public.caught_pokemon
    SET milestone_sync_key = v_sync_key
    WHERE id = v_existing_id
      AND milestone_sync_key IS NULL;
    RETURN v_existing_id;
  END IF;

  -- Hydrate authentic Pokédex metadata from public.pokemon + public.pokemon_species
  SELECT
    p.id,
    p.species_id,
    p.name,
    p.display_name,
    p.primary_type,
    p.secondary_type,
    p.base_stat_total,
    p.official_artwork_url,
    p.front_default_sprite,
    p.weight,
    p.height,
    COALESCE(ps.is_legendary, FALSE) AS is_legendary,
    COALESCE(ps.is_mythical, FALSE) AS is_mythical
  INTO v_poke
  FROM public.pokemon p
  LEFT JOIN public.pokemon_species ps ON ps.id = p.species_id
  WHERE p.id = p_pokemon_id
  LIMIT 1;

  v_species_id := COALESCE(v_poke.species_id, p_pokemon_id);
  v_name := LOWER(COALESCE(NULLIF(TRIM(v_poke.name), ''), 'pokemon-' || p_pokemon_id::TEXT));
  v_display_name := COALESCE(
    NULLIF(TRIM(v_poke.display_name), ''),
    INITCAP(REPLACE(v_name, '-', ' '))
  );
  v_primary_type := LOWER(COALESCE(NULLIF(TRIM(v_poke.primary_type), ''), 'normal'));
  v_secondary_type := NULLIF(LOWER(TRIM(COALESCE(v_poke.secondary_type, ''))), '');
  v_bst := GREATEST(200, COALESCE(v_poke.base_stat_total, 480));
  v_is_legendary := COALESCE(v_poke.is_legendary, FALSE);
  v_is_mythical := COALESCE(v_poke.is_mythical, FALSE);

  v_level := LEAST(
    100,
    GREATEST(
      5,
      CASE
        WHEN v_source = 'starter' THEN 10
        WHEN p_milestone_level IS NOT NULL AND p_milestone_level > 0
          THEN LEAST(80, GREATEST(15, p_milestone_level + 10))
        ELSE 25
      END
    )
  );

  v_cp := GREATEST(100, ROUND(v_bst::NUMERIC * (1.85 + (v_level::NUMERIC / 42.0)))::INTEGER);

  v_caught_biome := CASE v_source
    WHEN 'starter' THEN 'Starter Partner'
    WHEN 'evolution' THEN 'Evolution Lv. ' || COALESCE(p_milestone_level, 14)::TEXT
    WHEN 'mystery_reward' THEN 'Mystery Vault Lv. ' || COALESCE(p_milestone_level, 25)::TEXT
    WHEN 'level_100' THEN 'Ultimate Vault Lv. 100'
    WHEN 'collection_roadmap' THEN 'Milestone Lv. ' || COALESCE(p_milestone_level, 1)::TEXT
    ELSE 'Milestone Lv. ' || COALESCE(p_milestone_level, 10)::TEXT
  END;

  v_origin_tag := CASE v_source
    WHEN 'starter' THEN 'Starter'
    WHEN 'evolution' THEN 'Evolution'
    WHEN 'mystery_reward' THEN 'Mystery Reward'
    WHEN 'level_100' THEN 'Level 100 Vault'
    ELSE 'Milestone'
  END;

  v_ball_used := CASE
    WHEN v_is_legendary OR v_is_mythical OR v_source IN ('mystery_reward', 'level_100')
      THEN 'Master Ball'
    ELSE 'Cherish Ball'
  END;

  v_artwork_url := COALESCE(
    NULLIF(TRIM(v_poke.official_artwork_url), ''),
    NULLIF(TRIM(v_poke.front_default_sprite), ''),
    'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/' || p_pokemon_id::TEXT || '.png'
  );

  v_weight_kg := GREATEST(0.1, ROUND(COALESCE(v_poke.weight, 100)::NUMERIC / 10.0, 2));
  v_height_m := GREATEST(0.1, ROUND(COALESCE(v_poke.height, 6)::NUMERIC / 10.0, 2));

  INSERT INTO public.caught_pokemon (
    user_id,
    pokemon_id,
    species_id,
    name,
    display_name,
    nickname,
    primary_type,
    secondary_type,
    cp,
    level,
    is_favorite,
    in_squad,
    squad_slot,
    is_fusion,
    fusion_data,
    caught_biome,
    ball_used,
    artwork_url,
    weight_kg,
    height_m,
    gender,
    caught_at,
    tags,
    notes,
    trade_locked,
    is_shiny,
    milestone_sync_key
  )
  VALUES (
    p_trainer_id,
    p_pokemon_id,
    v_species_id,
    v_name,
    v_display_name,
    NULL,
    v_primary_type,
    v_secondary_type,
    v_cp,
    v_level,
    FALSE,
    FALSE,
    NULL,
    FALSE,
    NULL,
    v_caught_biome,
    v_ball_used,
    v_artwork_url,
    v_weight_kg,
    v_height_m,
    CASE WHEN v_is_legendary OR v_is_mythical THEN 'Unknown' ELSE 'Male' END,
    COALESCE(p_unlocked_at, NOW()),
    ARRAY[v_origin_tag, v_sync_tag],
    'Unlocked via ' || v_caught_biome,
    FALSE,
    FALSE,
    v_sync_key
  )
  ON CONFLICT (user_id, milestone_sync_key)
    WHERE milestone_sync_key IS NOT NULL
  DO NOTHING
  RETURNING id INTO v_inserted_id;

  RETURN v_inserted_id;
END;
$$;

-- Trigger function so EVERY new trainer_pokemon_collection insert automatically
-- syncs into public.caught_pokemon in the exact same transaction.
CREATE OR REPLACE FUNCTION public.trg_sync_trainer_collection_to_caught_pokemon()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public._sync_collection_row_to_caught_pokemon(
    NEW.trainer_id,
    NEW.pokemon_id,
    NEW.unlock_source,
    NEW.milestone_level,
    NEW.unlocked_at
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_trainer_collection_sync_caught_pokemon ON public.trainer_pokemon_collection;
CREATE TRIGGER trg_trainer_collection_sync_caught_pokemon
  AFTER INSERT ON public.trainer_pokemon_collection
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_sync_trainer_collection_to_caught_pokemon();

-- ============================================================================
-- Idempotent Backfill:
--   1. Ensure every claimed `trainer_milestone_rewards` row is in
--      `trainer_pokemon_collection` (which also triggers sync).
--   2. Backfill every existing `trainer_pokemon_collection` row missing from
--      `public.caught_pokemon` (including Cobalion #638 and all earlier rewards).
-- ============================================================================
DO $$
DECLARE
  v_row RECORD;
BEGIN
  -- Pass 1: Repair any claimed milestone reward missing from trainer_pokemon_collection
  FOR v_row IN
    SELECT
      m.trainer_id,
      m.selected_pokemon_id AS pokemon_id,
      CASE
        WHEN m.tier_key = 'starter' THEN 'starter'
        WHEN m.milestone_level = 100 THEN 'level_100'
        WHEN m.tier_key = 'mystery' THEN 'mystery_reward'
        ELSE 'milestone'
      END AS unlock_source,
      m.milestone_level,
      COALESCE(m.claimed_at, m.unlocked_at, NOW()) AS unlocked_at
    FROM public.trainer_milestone_rewards m
    WHERE m.status = 'claimed'
      AND m.selected_pokemon_id IS NOT NULL
  LOOP
    INSERT INTO public.trainer_pokemon_collection (
      trainer_id,
      pokemon_id,
      unlock_source,
      is_starter,
      milestone_level,
      unlocked_at
    )
    VALUES (
      v_row.trainer_id,
      v_row.pokemon_id,
      v_row.unlock_source,
      (v_row.unlock_source = 'starter'),
      v_row.milestone_level,
      v_row.unlocked_at
    )
    ON CONFLICT (trainer_id, pokemon_id) DO NOTHING;
  END LOOP;

  -- Pass 2: Backfill every trainer_pokemon_collection entry into caught_pokemon
  FOR v_row IN
    SELECT
      c.trainer_id,
      c.pokemon_id,
      c.unlock_source,
      c.milestone_level,
      c.unlocked_at
    FROM public.trainer_pokemon_collection c
    ORDER BY c.unlocked_at ASC
  LOOP
    PERFORM public._sync_collection_row_to_caught_pokemon(
      v_row.trainer_id,
      v_row.pokemon_id,
      v_row.unlock_source,
      v_row.milestone_level,
      v_row.unlocked_at
    );
  END LOOP;
END
$$;
