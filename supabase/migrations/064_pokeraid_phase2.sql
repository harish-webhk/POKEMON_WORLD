-- =============================================================================
-- Migration 064: PokéRaid Phase 2 — Full 16-Boss Roster (Tier 2–6),
-- Auto-Scale vs Fixed Challenge Tier, Shield/Break Bar Stats, Teammate Revives
-- =============================================================================
-- Purely additive on top of 063_pokeraid_phase1.sql (do NOT edit 063).
-- Upgrades `start_raid_battle` and `complete_raid_battle` to support all 16
-- playable Tier 2–6 bosses with exact dex/form IDs, dynamic types, equal-CP
-- idempotent caught_pokemon grants (`origin_key = 'raid:' || raid_id || ':' || user_id`),
-- independent 1/64 shiny rolls, shield damage, and teammate revive metrics.
-- =============================================================================

-- 1. Additive columns on raid_rooms
ALTER TABLE public.raid_rooms
  ADD COLUMN IF NOT EXISTS scale_mode TEXT NOT NULL DEFAULT 'auto',
  ADD COLUMN IF NOT EXISTS boss_tier SMALLINT NOT NULL DEFAULT 2,
  ADD COLUMN IF NOT EXISTS shield_phase SMALLINT NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'raid_rooms_scale_mode_check'
  ) THEN
    ALTER TABLE public.raid_rooms
      ADD CONSTRAINT raid_rooms_scale_mode_check
      CHECK (scale_mode IN ('auto', 'fixed'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'raid_rooms_boss_tier_check'
  ) THEN
    ALTER TABLE public.raid_rooms
      ADD CONSTRAINT raid_rooms_boss_tier_check
      CHECK (boss_tier BETWEEN 2 AND 6);
  END IF;
END $$;

-- 2. Additive Phase 2 stat columns on raid_participants
ALTER TABLE public.raid_participants
  ADD COLUMN IF NOT EXISTS shield_damage INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS team_revives SMALLINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS times_revived SMALLINT NOT NULL DEFAULT 0;

-- 3. Immutable Boss Metadata Catalog Helper (mirrors src/data/raidBosses.ts 1:1)
CREATE OR REPLACE FUNCTION public.get_raid_boss_metadata(p_boss_id TEXT)
RETURNS TABLE (
  boss_id TEXT,
  dex_id INTEGER,
  species_id INTEGER,
  name TEXT,
  display_name TEXT,
  primary_type TEXT,
  secondary_type TEXT,
  base_tier SMALLINT,
  weight_kg DOUBLE PRECISION,
  height_m DOUBLE PRECISION,
  artwork_url TEXT,
  shiny_artwork_url TEXT
)
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT v.boss_id,
         v.dex_id,
         v.species_id,
         v.name,
         v.display_name,
         v.primary_type,
         v.secondary_type,
         v.base_tier::SMALLINT,
         v.weight_kg::DOUBLE PRECISION,
         v.height_m::DOUBLE PRECISION,
         'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/' || v.dex_id || '.png',
         'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/shiny/' || v.dex_id || '.png'
  FROM (
    VALUES
      -- Tier 2 · Apex Duo
      ('solgaleo',          791,   791, 'solgaleo',          'Solgaleo',                 'psychic',  'steel',  2, 230.0,  3.4),
      ('lunala',            792,   792, 'lunala',            'Lunala',                   'psychic',  'ghost',  2, 120.0,  4.0),
      ('giratina-origin',   10007, 487, 'giratina-origin',   'Giratina (Origin)',        'ghost',    'dragon', 2, 650.0,  6.9),
      -- Tier 3 · Mythic Trio
      ('kyurem-black',      10022, 646, 'kyurem-black',      'Black Kyurem',             'dragon',   'ice',    3, 325.0,  3.3),
      ('kyurem-white',      10023, 646, 'kyurem-white',      'White Kyurem',             'dragon',   'ice',    3, 325.0,  3.6),
      ('zacian-crowned',    10188, 888, 'zacian-crowned',    'Crowned Sword Zacian',     'fairy',    'steel',  3, 355.0,  2.8),
      ('zamazenta-crowned', 10189, 889, 'zamazenta-crowned', 'Crowned Shield Zamazenta', 'fighting', 'steel',  3, 785.0,  2.9),
      -- Tier 4 · Primal Surge
      ('groudon-primal',    10078, 383, 'groudon-primal',    'Primal Groudon',           'ground',   'fire',   4, 999.7,  5.0),
      ('kyogre-primal',     10077, 382, 'kyogre-primal',     'Primal Kyogre',            'water',    NULL,     4, 430.0,  9.8),
      ('necrozma-dusk',     10155, 800, 'necrozma-dusk',     'Dusk Mane Necrozma',       'psychic',  'steel',  4, 460.0,  3.8),
      ('necrozma-dawn',     10156, 800, 'necrozma-dawn',     'Dawn Wings Necrozma',      'psychic',  'ghost',  4, 350.0,  4.2),
      -- Tier 5 · Mega Sovereign
      ('rayquaza-mega',     10079, 384, 'rayquaza-mega',     'Mega Rayquaza',            'dragon',   'flying', 5, 392.0, 10.8),
      ('mewtwo-mega-x',     10043, 150, 'mewtwo-mega-x',     'Mega Mewtwo X',            'psychic',  'fighting', 5, 127.0, 2.3),
      ('mewtwo-mega-y',     10044, 150, 'mewtwo-mega-y',     'Mega Mewtwo Y',            'psychic',  NULL,     5,  33.0,  1.5),
      -- Tier 6 · Calamity Raid
      ('necrozma-ultra',    10157, 800, 'necrozma-ultra',    'Ultra Necrozma',           'psychic',  'dragon', 6, 230.0,  7.5),
      ('eternatus',         890,   890, 'eternatus',         'Eternatus',                'poison',   'dragon', 6, 950.0, 20.0)
  ) AS v(boss_id, dex_id, species_id, name, display_name, primary_type, secondary_type, base_tier, weight_kg, height_m)
  WHERE v.boss_id = LOWER(TRIM(COALESCE(p_boss_id, 'solgaleo')));
$$;

-- 4. Upgrade start_raid_battle: validates all 16 bosses + Auto-Scale vs Fixed Challenge Tier
CREATE OR REPLACE FUNCTION public.start_raid_battle(p_raid_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
  v_room public.raid_rooms%ROWTYPE;
  v_boss RECORD;
  v_total_count INTEGER;
  v_ready_count INTEGER;
  v_party_size INTEGER;
  v_effective_tier INTEGER;
  v_boss_cp INTEGER;
  v_boss_hp INTEGER;
  v_reward_cp INTEGER;
  v_reward_level INTEGER;
  v_timer_sec INTEGER;
  v_now TIMESTAMPTZ := NOW();
  v_participants JSONB;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[AUTH_REQUIRED] Sign in required.';
  END IF;

  SELECT * INTO v_room
  FROM public.raid_rooms
  WHERE id = p_raid_id
  FOR UPDATE;

  IF v_room.id IS NULL THEN
    RAISE EXCEPTION '[NOT_FOUND] Raid room not found.';
  END IF;

  IF v_room.host_id <> v_uid THEN
    RAISE EXCEPTION '[HOST_ONLY] Only the Raid Host can start the battle.';
  END IF;

  IF v_room.status = 'active' THEN
    SELECT COALESCE(jsonb_agg(to_jsonb(rp) ORDER BY rp.slot_index ASC), '[]'::jsonb)
    INTO v_participants
    FROM public.raid_participants rp
    WHERE rp.raid_id = v_room.id;

    RETURN jsonb_build_object('ok', TRUE, 'room', to_jsonb(v_room), 'participants', v_participants);
  END IF;

  IF v_room.status <> 'waiting' THEN
    RAISE EXCEPTION '[INVALID_STATE] Raid room cannot be started from status "%".', v_room.status;
  END IF;

  SELECT * INTO v_boss FROM public.get_raid_boss_metadata(v_room.boss_id) LIMIT 1;
  IF v_boss.boss_id IS NULL THEN
    RAISE EXCEPTION '[INVALID_BOSS] Unsupported raid boss "%".', v_room.boss_id;
  END IF;

  SELECT COUNT(*)::INTEGER,
         COUNT(*) FILTER (WHERE is_ready = TRUE OR user_id = v_room.host_id)::INTEGER
  INTO v_total_count, v_ready_count
  FROM public.raid_participants
  WHERE raid_id = v_room.id;

  IF v_total_count < 2 THEN
    RAISE EXCEPTION '[NEED_PLAYERS] At least 2 real trainers are required to start an online PokéRaid.';
  END IF;

  IF v_ready_count < v_total_count THEN
    RAISE EXCEPTION '[NOT_ALL_READY] All connected trainers must mark Ready before starting.';
  END IF;

  v_party_size := LEAST(6, GREATEST(2, v_total_count));

  IF COALESCE(v_room.scale_mode, 'auto') = 'fixed' THEN
    v_effective_tier := LEAST(6, GREATEST(v_party_size, v_boss.base_tier::INTEGER));
  ELSE
    v_effective_tier := v_party_size;
  END IF;

  -- Exact 2P–6P scaling table mirrored from src/data/raidBosses.ts (reward CP strictly <= 2860)
  CASE v_effective_tier
    WHEN 2 THEN v_boss_cp := 9200;  v_boss_hp := 7600;  v_reward_cp := 2350; v_reward_level := 50; v_timer_sec := 150;
    WHEN 3 THEN v_boss_cp := 15500; v_boss_hp := 12500; v_reward_cp := 2480; v_reward_level := 52; v_timer_sec := 180;
    WHEN 4 THEN v_boss_cp := 23500; v_boss_hp := 18200; v_reward_cp := 2610; v_reward_level := 55; v_timer_sec := 210;
    WHEN 5 THEN v_boss_cp := 34000; v_boss_hp := 24800; v_reward_cp := 2740; v_reward_level := 58; v_timer_sec := 240;
    ELSE        v_boss_cp := 48500; v_boss_hp := 32400; v_reward_cp := 2860; v_reward_level := 60; v_timer_sec := 270;
  END CASE;

  UPDATE public.raid_rooms
  SET status = 'active',
      party_size = v_party_size,
      boss_tier = v_effective_tier::SMALLINT,
      shield_phase = 0,
      boss_raid_cp = v_boss_cp,
      boss_max_hp = v_boss_hp,
      boss_current_hp = v_boss_hp,
      reward_cp = LEAST(2860, v_reward_cp),
      reward_level = v_reward_level,
      timer_seconds = v_timer_sec,
      started_at = v_now,
      ends_at = v_now + make_interval(secs => v_timer_sec),
      version = version + 1,
      updated_at = v_now
  WHERE id = v_room.id
  RETURNING * INTO v_room;

  SELECT COALESCE(jsonb_agg(to_jsonb(rp) ORDER BY rp.slot_index ASC), '[]'::jsonb)
  INTO v_participants
  FROM public.raid_participants rp
  WHERE rp.raid_id = v_room.id;

  RETURN jsonb_build_object(
    'ok', TRUE,
    'room', to_jsonb(v_room),
    'participants', v_participants
  );
END;
$$;

-- 5. Upgrade complete_raid_battle: boss-agnostic across all 16 bosses + Phase 2 stats & medals
CREATE OR REPLACE FUNCTION public.complete_raid_battle(
  p_raid_id UUID,
  p_outcome TEXT,
  p_last_hit_user_id UUID DEFAULT NULL,
  p_stats JSONB DEFAULT '[]'::jsonb
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
  v_room public.raid_rooms%ROWTYPE;
  v_boss RECORD;
  v_is_member BOOLEAN := FALSE;
  v_outcome TEXT := LOWER(TRIM(COALESCE(p_outcome, 'defeat')));
  v_now TIMESTAMPTZ := NOW();
  v_stat JSONB;
  v_stat_uid UUID;
  v_rp RECORD;
  v_is_shiny BOOLEAN;
  v_origin_key TEXT;
  v_reward_cp INTEGER;
  v_reward_level INTEGER;
  v_base_xp INTEGER;
  v_medal_bonus_xp INTEGER;
  v_coins INTEGER;
  v_top_shield_uid UUID;
  v_top_revive_uid UUID;
  v_top_dmg_uid UUID;
  v_participants JSONB;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[AUTH_REQUIRED] Sign in required.';
  END IF;

  IF v_outcome NOT IN ('victory', 'defeat') THEN
    RAISE EXCEPTION '[INVALID_OUTCOME] Outcome must be "victory" or "defeat".';
  END IF;

  SELECT * INTO v_room
  FROM public.raid_rooms
  WHERE id = p_raid_id
  FOR UPDATE;

  IF v_room.id IS NULL THEN
    RAISE EXCEPTION '[NOT_FOUND] Raid room not found.';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.raid_participants rp
    WHERE rp.raid_id = v_room.id AND rp.user_id = v_uid
  ) INTO v_is_member;

  IF NOT v_is_member AND v_room.host_id <> v_uid THEN
    RAISE EXCEPTION '[FORBIDDEN] Only raid participants can complete this raid.';
  END IF;

  -- Idempotent guard: already finalized
  IF v_room.status IN ('completed', 'failed') THEN
    SELECT COALESCE(jsonb_agg(to_jsonb(rp) ORDER BY rp.slot_index ASC), '[]'::jsonb)
    INTO v_participants
    FROM public.raid_participants rp
    WHERE rp.raid_id = v_room.id;

    RETURN jsonb_build_object(
      'ok', TRUE,
      'duplicate', TRUE,
      'room', to_jsonb(v_room),
      'participants', v_participants
    );
  END IF;

  SELECT * INTO v_boss FROM public.get_raid_boss_metadata(v_room.boss_id) LIMIT 1;
  IF v_boss.boss_id IS NULL THEN
    SELECT * INTO v_boss FROM public.get_raid_boss_metadata('solgaleo') LIMIT 1;
  END IF;

  -- Persist per-participant battle stats including Phase 2 shield_damage, team_revives, times_revived
  IF jsonb_typeof(p_stats) = 'array' THEN
    FOR v_stat IN SELECT * FROM jsonb_array_elements(p_stats)
    LOOP
      BEGIN
        v_stat_uid := NULLIF(TRIM(COALESCE(v_stat->>'userId', v_stat->>'user_id', '')), '')::UUID;
      EXCEPTION WHEN OTHERS THEN
        v_stat_uid := NULL;
      END;

      IF v_stat_uid IS NOT NULL THEN
        UPDATE public.raid_participants
        SET damage_dealt = GREATEST(0, COALESCE((v_stat->>'damageDealt')::INTEGER, (v_stat->>'damage_dealt')::INTEGER, damage_dealt)),
            perfect_dodges = GREATEST(0, COALESCE((v_stat->>'perfectDodges')::INTEGER, (v_stat->>'perfect_dodges')::INTEGER, perfect_dodges)),
            damage_taken = GREATEST(0, COALESCE((v_stat->>'damageTaken')::INTEGER, (v_stat->>'damage_taken')::INTEGER, damage_taken)),
            fainted_count = GREATEST(0, COALESCE((v_stat->>'faintedCount')::INTEGER, (v_stat->>'fainted_count')::INTEGER, fainted_count)),
            shield_damage = GREATEST(0, COALESCE((v_stat->>'shieldDamage')::INTEGER, (v_stat->>'shield_damage')::INTEGER, shield_damage)),
            team_revives = GREATEST(0, LEAST(10, COALESCE((v_stat->>'teamRevives')::INTEGER, (v_stat->>'team_revives')::INTEGER, team_revives)))::SMALLINT,
            times_revived = GREATEST(0, LEAST(2, COALESCE((v_stat->>'timesRevived')::INTEGER, (v_stat->>'times_revived')::INTEGER, times_revived)))::SMALLINT,
            updated_at = v_now
        WHERE raid_id = v_room.id AND user_id = v_stat_uid;
      END IF;
    END LOOP;
  END IF;

  -- Determine Phase 2 medal earners
  SELECT user_id INTO v_top_dmg_uid
  FROM public.raid_participants
  WHERE raid_id = v_room.id AND damage_dealt > 0
  ORDER BY damage_dealt DESC, slot_index ASC
  LIMIT 1;

  SELECT user_id INTO v_top_shield_uid
  FROM public.raid_participants
  WHERE raid_id = v_room.id AND shield_damage > 0
  ORDER BY shield_damage DESC, slot_index ASC
  LIMIT 1;

  SELECT user_id INTO v_top_revive_uid
  FROM public.raid_participants
  WHERE raid_id = v_room.id AND team_revives > 0
  ORDER BY team_revives DESC, slot_index ASC
  LIMIT 1;

  -- Finalize room record
  UPDATE public.raid_rooms
  SET status = CASE WHEN v_outcome = 'victory' THEN 'completed' ELSE 'failed' END,
      boss_current_hp = CASE WHEN v_outcome = 'victory' THEN 0 ELSE boss_current_hp END,
      completed_at = v_now,
      winner_user_id = CASE WHEN v_outcome = 'victory' THEN COALESCE(p_last_hit_user_id, v_uid) ELSE NULL END,
      version = version + 1,
      updated_at = v_now
  WHERE id = v_room.id
  RETURNING * INTO v_room;

  IF v_outcome = 'victory' THEN
    v_reward_cp := LEAST(2860, COALESCE(v_room.reward_cp, 2350));
    v_reward_level := COALESCE(v_room.reward_level, 50);

    CASE COALESCE(v_room.boss_tier, v_room.party_size, 2)
      WHEN 2 THEN v_base_xp := 120; v_coins := 450;
      WHEN 3 THEN v_base_xp := 150; v_coins := 550;
      WHEN 4 THEN v_base_xp := 185; v_coins := 680;
      WHEN 5 THEN v_base_xp := 220; v_coins := 820;
      ELSE        v_base_xp := 260; v_coins := 1000;
    END CASE;

    FOR v_rp IN
      SELECT * FROM public.raid_participants
      WHERE raid_id = v_room.id AND reward_granted = FALSE
      ORDER BY slot_index ASC
    LOOP
      -- Independent fair 1/64 shiny roll per player
      v_is_shiny := (random() < (1.0 / 64.0));
      v_origin_key := 'raid:' || v_room.id::TEXT || ':' || v_rp.user_id::TEXT;

      v_medal_bonus_xp := 0;
      IF v_rp.user_id = v_top_dmg_uid THEN v_medal_bonus_xp := v_medal_bonus_xp + 15; END IF;
      IF v_rp.user_id = v_top_shield_uid THEN v_medal_bonus_xp := v_medal_bonus_xp + 15; END IF;
      IF v_rp.user_id = v_top_revive_uid THEN v_medal_bonus_xp := v_medal_bonus_xp + 15; END IF;

      -- Equal-CP, idempotent insertion into unified public.caught_pokemon table
      INSERT INTO public.caught_pokemon (
        user_id,
        pokemon_id,
        species_id,
        name,
        display_name,
        primary_type,
        secondary_type,
        artwork_url,
        weight_kg,
        height_m,
        is_shiny,
        cp,
        level,
        source,
        obtained_from,
        origin_key,
        tags,
        notes
      )
      VALUES (
        v_rp.user_id,
        v_boss.dex_id,
        v_boss.species_id,
        v_boss.name,
        v_boss.display_name,
        v_boss.primary_type,
        v_boss.secondary_type,
        CASE WHEN v_is_shiny THEN v_boss.shiny_artwork_url ELSE v_boss.artwork_url END,
        v_boss.weight_kg,
        v_boss.height_m,
        v_is_shiny,
        v_reward_cp,
        v_reward_level,
        'raid',
        'raid',
        v_origin_key,
        ARRAY['raid', 'tier-' || COALESCE(v_room.boss_tier, v_room.party_size, 2)::TEXT, v_boss.boss_id],
        'Captured in Tier ' || COALESCE(v_room.boss_tier, v_room.party_size, 2)::TEXT || ' PokéRaid (' || v_boss.display_name || ', Room ' || v_room.room_code || ')'
      )
      ON CONFLICT (user_id, origin_key) WHERE origin_key IS NOT NULL DO NOTHING;

      UPDATE public.raid_participants
      SET reward_granted = TRUE,
          reward_is_shiny = v_is_shiny,
          updated_at = v_now
      WHERE id = v_rp.id;

      -- Award Trainer XP + PokéCoins cleanly if progression tables exist
      BEGIN
        UPDATE public.trainer_profiles
        SET xp = COALESCE(xp, 0) + v_base_xp + v_medal_bonus_xp,
            pokecoins = COALESCE(pokecoins, 0) + v_coins,
            updated_at = v_now
        WHERE user_id = v_rp.user_id;
      EXCEPTION WHEN OTHERS THEN
        NULL;
      END;
    END LOOP;
  END IF;

  SELECT COALESCE(jsonb_agg(to_jsonb(rp) ORDER BY rp.slot_index ASC), '[]'::jsonb)
  INTO v_participants
  FROM public.raid_participants rp
  WHERE rp.raid_id = v_room.id;

  RETURN jsonb_build_object(
    'ok', TRUE,
    'duplicate', FALSE,
    'room', to_jsonb(v_room),
    'participants', v_participants
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_raid_boss_metadata(TEXT) TO authenticated, anon;
GRANT EXECUTE ON FUNCTION public.start_raid_battle(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.complete_raid_battle(UUID, TEXT, UUID, JSONB) TO authenticated;
