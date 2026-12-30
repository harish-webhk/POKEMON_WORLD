-- =============================================================================
-- Migration 063: PokéRaid Phase 1 — Real-Time 2–6 Player Co-op Giant Boss Raid
--
-- Tables:
--   1. `public.raid_rooms` (room code, boss, arena theme, dynamic 2P–6P scaling)
--   2. `public.raid_participants` (slots 0..5, 3-Pokémon squad snapshot, stats, shiny roll)
--
-- Security & Realtime:
--   - All RLS policies wrap `auth.uid()` inside `(SELECT auth.uid())` (InitPlan).
--   - Idempotently adds `raid_rooms` & `raid_participants` to `supabase_realtime`.
--   - Widens `caught_pokemon_source_check` to include `'raid'` cleanly.
--
-- Atomic SECURITY DEFINER RPCs:
--   1. `join_raid_room(p_room_code, p_display_name, p_squad)` — row-locked slot assignment
--   2. `start_raid_battle(p_raid_id)` — locks real 2–6 participant scaling & timer
--   3. `complete_raid_battle(p_raid_id, p_outcome, p_last_hit_user_id, p_stats)` —
--      idempotent completion, XP grant via `_prog_award_xp_internal`, and equal-CP
--      boss catch insertion into `public.caught_pokemon` with `origin_key = 'raid:<raid_id>:<user_id>'`
--      and independent fair 1/64 per-player shiny roll.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 0. Safely allow `source = 'raid'` on unified `public.caught_pokemon`
-- -----------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('public.caught_pokemon') IS NOT NULL THEN
    ALTER TABLE public.caught_pokemon
      DROP CONSTRAINT IF EXISTS caught_pokemon_source_check;
    ALTER TABLE public.caught_pokemon
      ADD CONSTRAINT caught_pokemon_source_check
      CHECK (source IN ('caught', 'traded', 'gift', 'milestone', 'fusion', 'pack', 'raid'));
  END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 1. Tables: raid_rooms & raid_participants
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.raid_rooms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_code TEXT NOT NULL UNIQUE,
  host_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  boss_id TEXT NOT NULL DEFAULT 'solgaleo',
  arena_theme TEXT NOT NULL DEFAULT 'grass',
  status TEXT NOT NULL DEFAULT 'waiting'
    CHECK (status IN ('waiting', 'starting', 'active', 'completed', 'failed', 'cancelled')),
  party_size INTEGER NOT NULL DEFAULT 2 CHECK (party_size BETWEEN 2 AND 6),
  boss_raid_cp INTEGER,
  boss_max_hp INTEGER,
  boss_current_hp INTEGER,
  reward_cp INTEGER,
  reward_level INTEGER,
  timer_seconds INTEGER,
  started_at TIMESTAMPTZ,
  ends_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  winner_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.raid_participants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  raid_id UUID NOT NULL REFERENCES public.raid_rooms(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  slot_index INTEGER NOT NULL CHECK (slot_index BETWEEN 0 AND 5),
  display_name TEXT NOT NULL DEFAULT 'Trainer',
  is_ready BOOLEAN NOT NULL DEFAULT FALSE,
  squad_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  damage_dealt INTEGER NOT NULL DEFAULT 0,
  perfect_dodges INTEGER NOT NULL DEFAULT 0,
  damage_taken INTEGER NOT NULL DEFAULT 0,
  fainted_count INTEGER NOT NULL DEFAULT 0,
  reward_granted BOOLEAN NOT NULL DEFAULT FALSE,
  reward_is_shiny BOOLEAN NOT NULL DEFAULT FALSE,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (raid_id, user_id),
  UNIQUE (raid_id, slot_index)
);

CREATE INDEX IF NOT EXISTS idx_raid_rooms_room_code ON public.raid_rooms (room_code);
CREATE INDEX IF NOT EXISTS idx_raid_rooms_status ON public.raid_rooms (status);
CREATE INDEX IF NOT EXISTS idx_raid_rooms_host_id ON public.raid_rooms (host_id);
CREATE INDEX IF NOT EXISTS idx_raid_participants_raid_id ON public.raid_participants (raid_id);
CREATE INDEX IF NOT EXISTS idx_raid_participants_user_id ON public.raid_participants (user_id);

-- -----------------------------------------------------------------------------
-- 2. RLS Policies (All auth.uid() wrapped in (SELECT auth.uid()) for InitPlan)
-- -----------------------------------------------------------------------------
ALTER TABLE public.raid_rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.raid_participants ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "raid_rooms_select_waiting_or_member" ON public.raid_rooms;
CREATE POLICY "raid_rooms_select_waiting_or_member"
  ON public.raid_rooms FOR SELECT TO authenticated
  USING (
    status = 'waiting'
    OR host_id = (SELECT auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.raid_participants rp
      WHERE rp.raid_id = raid_rooms.id
        AND rp.user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS "raid_rooms_insert_host" ON public.raid_rooms;
CREATE POLICY "raid_rooms_insert_host"
  ON public.raid_rooms FOR INSERT TO authenticated
  WITH CHECK (host_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "raid_rooms_update_host" ON public.raid_rooms;
CREATE POLICY "raid_rooms_update_host"
  ON public.raid_rooms FOR UPDATE TO authenticated
  USING (host_id = (SELECT auth.uid()))
  WITH CHECK (host_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "raid_participants_select_room_members" ON public.raid_participants;
CREATE POLICY "raid_participants_select_room_members"
  ON public.raid_participants FOR SELECT TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.raid_rooms r
      WHERE r.id = raid_participants.raid_id
        AND (
          r.status = 'waiting'
          OR r.host_id = (SELECT auth.uid())
          OR EXISTS (
            SELECT 1 FROM public.raid_participants rp2
            WHERE rp2.raid_id = r.id AND rp2.user_id = (SELECT auth.uid())
          )
        )
    )
  );

DROP POLICY IF EXISTS "raid_participants_update_self" ON public.raid_participants;
CREATE POLICY "raid_participants_update_self"
  ON public.raid_participants FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "raid_participants_delete_self" ON public.raid_participants;
CREATE POLICY "raid_participants_delete_self"
  ON public.raid_participants FOR DELETE TO authenticated
  USING (user_id = (SELECT auth.uid()));

-- -----------------------------------------------------------------------------
-- 3. Idempotently add raid_rooms & raid_participants to supabase_realtime
-- -----------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'raid_rooms'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.raid_rooms;
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'raid_participants'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.raid_participants;
    END IF;
  END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 4. Atomic RPC: join_raid_room (row-locked, race-safe slot assignment 0..5)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.join_raid_room(
  p_room_code TEXT,
  p_display_name TEXT DEFAULT 'Trainer',
  p_squad JSONB DEFAULT '[]'::jsonb
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_code TEXT := UPPER(TRIM(COALESCE(p_room_code, '')));
  v_room public.raid_rooms%ROWTYPE;
  v_existing public.raid_participants%ROWTYPE;
  v_slot INTEGER;
  v_clean_name TEXT := COALESCE(NULLIF(TRIM(p_display_name), ''), 'Trainer');
  v_safe_squad JSONB := CASE WHEN jsonb_typeof(p_squad) = 'array' THEN p_squad ELSE '[]'::jsonb END;
  v_inserted public.raid_participants%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[AUTH_REQUIRED] Sign in required to join a PokéRaid room.';
  END IF;

  SELECT * INTO v_room
  FROM public.raid_rooms
  WHERE room_code = v_code
  FOR UPDATE;

  IF v_room.id IS NULL THEN
    RAISE EXCEPTION '[NOT_FOUND] Raid room code "%" not found.', v_code;
  END IF;

  -- Idempotent return if caller already holds a slot
  SELECT * INTO v_existing
  FROM public.raid_participants
  WHERE raid_id = v_room.id AND user_id = v_uid;

  IF v_existing.id IS NOT NULL THEN
    UPDATE public.raid_participants
    SET display_name = v_clean_name,
        squad_json = CASE WHEN jsonb_array_length(v_safe_squad) > 0 THEN v_safe_squad ELSE squad_json END,
        updated_at = NOW()
    WHERE id = v_existing.id
    RETURNING * INTO v_existing;

    RETURN jsonb_build_object(
      'ok', TRUE,
      'already_joined', TRUE,
      'room', to_jsonb(v_room),
      'participant', to_jsonb(v_existing)
    );
  END IF;

  IF v_room.status <> 'waiting' THEN
    RAISE EXCEPTION '[ROOM_NOT_OPEN] This PokéRaid has already started or ended.';
  END IF;

  -- Find lowest open slot_index in 0..5
  SELECT s.idx INTO v_slot
  FROM generate_series(0, 5) AS s(idx)
  WHERE NOT EXISTS (
    SELECT 1 FROM public.raid_participants rp
    WHERE rp.raid_id = v_room.id AND rp.slot_index = s.idx
  )
  ORDER BY s.idx ASC
  LIMIT 1;

  IF v_slot IS NULL THEN
    RAISE EXCEPTION '[ROOM_FULL] This PokéRaid lobby is full (6/6 trainers).';
  END IF;

  INSERT INTO public.raid_participants (
    raid_id, user_id, slot_index, display_name, is_ready, squad_json
  )
  VALUES (
    v_room.id, v_uid, v_slot, v_clean_name, FALSE, v_safe_squad
  )
  RETURNING * INTO v_inserted;

  UPDATE public.raid_rooms
  SET version = version + 1,
      updated_at = NOW()
  WHERE id = v_room.id
  RETURNING * INTO v_room;

  RETURN jsonb_build_object(
    'ok', TRUE,
    'already_joined', FALSE,
    'room', to_jsonb(v_room),
    'participant', to_jsonb(v_inserted)
  );
END;
$$;

-- -----------------------------------------------------------------------------
-- 5. Atomic RPC: start_raid_battle (locks 2P–6P scaling & timer server-side)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.start_raid_battle(p_raid_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_room public.raid_rooms%ROWTYPE;
  v_total_count INTEGER;
  v_ready_count INTEGER;
  v_party_size INTEGER;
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

  -- Exact 2P–6P scaling table mirrored from src/data/raidBosses.ts
  CASE v_party_size
    WHEN 2 THEN v_boss_cp := 9200;  v_boss_hp := 7600;  v_reward_cp := 2350; v_reward_level := 50; v_timer_sec := 150;
    WHEN 3 THEN v_boss_cp := 15500; v_boss_hp := 12500; v_reward_cp := 2480; v_reward_level := 52; v_timer_sec := 180;
    WHEN 4 THEN v_boss_cp := 23500; v_boss_hp := 18200; v_reward_cp := 2610; v_reward_level := 55; v_timer_sec := 210;
    WHEN 5 THEN v_boss_cp := 34000; v_boss_hp := 24800; v_reward_cp := 2740; v_reward_level := 58; v_timer_sec := 240;
    ELSE        v_boss_cp := 48500; v_boss_hp := 32400; v_reward_cp := 2860; v_reward_level := 60; v_timer_sec := 270;
  END CASE;

  UPDATE public.raid_rooms
  SET status = 'active',
      party_size = v_party_size,
      boss_raid_cp = v_boss_cp,
      boss_max_hp = v_boss_hp,
      boss_current_hp = v_boss_hp,
      reward_cp = v_reward_cp,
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

-- -----------------------------------------------------------------------------
-- 6. Atomic RPC: complete_raid_battle (idempotent rewards + equal-CP boss catch)
-- -----------------------------------------------------------------------------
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
  v_uid UUID := auth.uid();
  v_room public.raid_rooms%ROWTYPE;
  v_outcome TEXT := LOWER(TRIM(COALESCE(p_outcome, 'defeat')));
  v_now TIMESTAMPTZ := NOW();
  v_rp RECORD;
  v_stat JSONB;
  v_dmg INTEGER;
  v_dodges INTEGER;
  v_taken INTEGER;
  v_faints INTEGER;
  v_is_shiny BOOLEAN;
  v_boss_dex_id INTEGER;
  v_boss_name TEXT;
  v_boss_display TEXT;
  v_boss_t1 TEXT;
  v_boss_t2 TEXT;
  v_boss_weight NUMERIC(8,2);
  v_boss_height NUMERIC(6,2);
  v_boss_art TEXT;
  v_xp_base INTEGER;
  v_origin_key TEXT;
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

  IF v_room.host_id <> v_uid AND NOT EXISTS (
    SELECT 1 FROM public.raid_participants WHERE raid_id = v_room.id AND user_id = v_uid
  ) THEN
    RAISE EXCEPTION '[FORBIDDEN] Only raid participants can finalize this battle.';
  END IF;

  -- Strictly idempotent: if already completed or failed, return stored snapshot without double-granting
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

  -- Resolve Phase 1 boss metadata (Solgaleo #791)
  v_boss_dex_id := CASE WHEN v_room.boss_id = 'lunala' THEN 792 ELSE 791 END;
  v_boss_name := CASE WHEN v_room.boss_id = 'lunala' THEN 'lunala' ELSE 'solgaleo' END;
  v_boss_display := CASE WHEN v_room.boss_id = 'lunala' THEN 'Lunala' ELSE 'Solgaleo' END;
  v_boss_t1 := 'psychic';
  v_boss_t2 := CASE WHEN v_room.boss_id = 'lunala' THEN 'ghost' ELSE 'steel' END;
  v_boss_weight := CASE WHEN v_room.boss_id = 'lunala' THEN 120.0 ELSE 230.0 END;
  v_boss_height := CASE WHEN v_room.boss_id = 'lunala' THEN 4.0 ELSE 3.4 END;

  v_xp_base := CASE v_room.party_size
    WHEN 2 THEN 120
    WHEN 3 THEN 150
    WHEN 4 THEN 185
    WHEN 5 THEN 220
    ELSE 260
  END;

  -- Update sanitized per-participant stats and grant rewards
  FOR v_rp IN
    SELECT * FROM public.raid_participants
    WHERE raid_id = v_room.id
    ORDER BY slot_index ASC
    FOR UPDATE
  LOOP
    v_stat := NULL;
    IF jsonb_typeof(p_stats) = 'array' THEN
      SELECT elem INTO v_stat
      FROM jsonb_array_elements(p_stats) AS elem
      WHERE (elem->>'userId')::TEXT = v_rp.user_id::TEXT
      LIMIT 1;
    END IF;

    v_dmg := LEAST(COALESCE(v_room.boss_max_hp, 50000), GREATEST(0, COALESCE((v_stat->>'damageDealt')::INTEGER, v_rp.damage_dealt, 0)));
    v_dodges := LEAST(200, GREATEST(0, COALESCE((v_stat->>'perfectDodges')::INTEGER, v_rp.perfect_dodges, 0)));
    v_taken := LEAST(25000, GREATEST(0, COALESCE((v_stat->>'damageTaken')::INTEGER, v_rp.damage_taken, 0)));
    v_faints := LEAST(3, GREATEST(0, COALESCE((v_stat->>'faintedCount')::INTEGER, v_rp.fainted_count, 0)));

    IF v_outcome = 'victory' THEN
      -- Independent fair 1/64 per-player shiny roll; CP, Level, and Species stay 100% identical
      v_is_shiny := (random() < (1.0 / 64.0));
      v_boss_art := CASE
        WHEN v_is_shiny THEN
          'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/shiny/' || v_boss_dex_id::TEXT || '.png'
        ELSE
          'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/' || v_boss_dex_id::TEXT || '.png'
      END;
      v_origin_key := 'raid:' || v_room.id::TEXT || ':' || v_rp.user_id::TEXT;

      INSERT INTO public.caught_pokemon (
        user_id, pokemon_id, species_id, name, display_name, nickname,
        primary_type, secondary_type, cp, level, is_favorite, in_squad, squad_slot,
        is_fusion, fusion_data, caught_biome, ball_used, artwork_url,
        weight_kg, height_m, gender, caught_at, tags, notes, trade_locked,
        is_shiny, source, obtained_from, origin_key
      )
      VALUES (
        v_rp.user_id, v_boss_dex_id, v_boss_dex_id, v_boss_name, v_boss_display, NULL,
        v_boss_t1, v_boss_t2,
        COALESCE(v_room.reward_cp, 2350),
        COALESCE(v_room.reward_level, 50),
        FALSE, FALSE, NULL, FALSE, NULL,
        'PokéRaid Tier ' || v_room.party_size::TEXT,
        'Premier Ball',
        v_boss_art,
        v_boss_weight, v_boss_height, 'Unknown', v_now,
        ARRAY['PokéRaid', 'Tier ' || v_room.party_size::TEXT],
        'Defeated in ' || v_room.party_size::TEXT || 'P PokéRaid (' || COALESCE(v_room.boss_raid_cp, 9200)::TEXT || ' CP Boss)',
        FALSE, v_is_shiny, 'raid',
        'PokéRaid • ' || v_room.party_size::TEXT || 'P Co-op Boss',
        v_origin_key
      )
      ON CONFLICT (user_id, origin_key) WHERE origin_key IS NOT NULL DO NOTHING;

      UPDATE public.raid_participants
      SET damage_dealt = v_dmg,
          perfect_dodges = v_dodges,
          damage_taken = v_taken,
          fainted_count = v_faints,
          reward_granted = TRUE,
          reward_is_shiny = v_is_shiny,
          updated_at = v_now
      WHERE id = v_rp.id;

      -- Grant Trainer XP cleanly via existing idempotent progression helper
      BEGIN
        PERFORM public._prog_award_xp_internal(
          v_rp.user_id,
          'match',
          'pokeraid',
          v_room.id::TEXT,
          'raid:' || v_room.id::TEXT || ':' || v_rp.user_id::TEXT,
          v_xp_base + CASE WHEN p_last_hit_user_id = v_rp.user_id THEN 25 ELSE 0 END,
          jsonb_build_object('boss', v_room.boss_id, 'party_size', v_room.party_size, 'outcome', 'victory'),
          FALSE,
          NULL
        );
      EXCEPTION WHEN OTHERS THEN
        -- Never fail raid catch persistence if optional XP ledger helper is missing
        NULL;
      END;
    ELSE
      UPDATE public.raid_participants
      SET damage_dealt = v_dmg,
          perfect_dodges = v_dodges,
          damage_taken = v_taken,
          fainted_count = v_faints,
          reward_granted = FALSE,
          updated_at = v_now
      WHERE id = v_rp.id;

      BEGIN
        PERFORM public._prog_award_xp_internal(
          v_rp.user_id,
          'match',
          'pokeraid',
          v_room.id::TEXT,
          'raid:' || v_room.id::TEXT || ':' || v_rp.user_id::TEXT,
          30,
          jsonb_build_object('boss', v_room.boss_id, 'party_size', v_room.party_size, 'outcome', 'defeat'),
          FALSE,
          NULL
        );
      EXCEPTION WHEN OTHERS THEN
        NULL;
      END;
    END IF;
  END LOOP;

  UPDATE public.raid_rooms
  SET status = CASE WHEN v_outcome = 'victory' THEN 'completed' ELSE 'failed' END,
      boss_current_hp = CASE WHEN v_outcome = 'victory' THEN 0 ELSE COALESCE(boss_current_hp, 1) END,
      winner_user_id = CASE WHEN v_outcome = 'victory' THEN COALESCE(p_last_hit_user_id, v_uid) ELSE NULL END,
      completed_at = v_now,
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
    'duplicate', FALSE,
    'room', to_jsonb(v_room),
    'participants', v_participants
  );
END;
$$;

REVOKE ALL ON FUNCTION public.join_raid_room(TEXT, TEXT, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.join_raid_room(TEXT, TEXT, JSONB) TO authenticated;

REVOKE ALL ON FUNCTION public.start_raid_battle(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.start_raid_battle(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.complete_raid_battle(UUID, TEXT, UUID, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.complete_raid_battle(UUID, TEXT, UUID, JSONB) TO authenticated;
