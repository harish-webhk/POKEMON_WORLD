-- =============================================================================
-- Pokémon Draft Arena — Migration 011:
-- Server-Authoritative Interactive Multiplayer 6v6 Pokémon Battle System
-- Incremental migration preserving Migrations 001–010.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Ensure battle_matches Baseline Exists & Extend for Interactive 6v6 Combat
--    (Self-healing guard if 010 was skipped or an earlier partial table exists)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.battle_matches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  mode TEXT NOT NULL DEFAULT 'draft',
  team_a_player_id UUID REFERENCES public.player_profiles(id),
  team_b_player_id UUID REFERENCES public.player_profiles(id),
  battle_seed TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'initialized',
  team_a_snapshot JSONB NOT NULL DEFAULT '[]'::jsonb,
  team_b_snapshot JSONB NOT NULL DEFAULT '[]'::jsonb,
  events_log JSONB NOT NULL DEFAULT '[]'::jsonb,
  final_report JSONB,
  winner_side TEXT,
  winner_player_id UUID REFERENCES public.player_profiles(id),
  team_a_remaining INTEGER NOT NULL DEFAULT 0,
  team_b_remaining INTEGER NOT NULL DEFAULT 0,
  total_turns INTEGER NOT NULL DEFAULT 0,
  created_by UUID REFERENCES public.player_profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

ALTER TABLE public.battle_matches
  ADD COLUMN IF NOT EXISTS room_id UUID REFERENCES public.rooms(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS mode TEXT NOT NULL DEFAULT 'draft',
  ADD COLUMN IF NOT EXISTS team_a_player_id UUID REFERENCES public.player_profiles(id),
  ADD COLUMN IF NOT EXISTS team_b_player_id UUID REFERENCES public.player_profiles(id),
  ADD COLUMN IF NOT EXISTS battle_seed TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'initialized',
  ADD COLUMN IF NOT EXISTS team_a_snapshot JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS team_b_snapshot JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS events_log JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS final_report JSONB,
  ADD COLUMN IF NOT EXISTS winner_side TEXT,
  ADD COLUMN IF NOT EXISTS winner_player_id UUID REFERENCES public.player_profiles(id),
  ADD COLUMN IF NOT EXISTS team_a_remaining INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS team_b_remaining INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_turns INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES public.player_profiles(id),
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ;

ALTER TABLE public.battle_matches
  DROP CONSTRAINT IF EXISTS battle_matches_room_id_key,
  DROP CONSTRAINT IF EXISTS battle_matches_status_check;

ALTER TABLE public.battle_matches
  ADD CONSTRAINT battle_matches_status_check
  CHECK (status IN ('initialized', 'completed', 'archived'));

DROP INDEX IF EXISTS public.idx_battle_matches_one_active_per_room;
CREATE UNIQUE INDEX idx_battle_matches_one_active_per_room
  ON public.battle_matches (room_id)
  WHERE status <> 'archived';

ALTER TABLE public.battle_matches
  ADD COLUMN IF NOT EXISTS phase TEXT NOT NULL DEFAULT 'preparation',
  ADD COLUMN IF NOT EXISTS current_round INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS team_a_active_slot INTEGER,
  ADD COLUMN IF NOT EXISTS team_b_active_slot INTEGER,
  ADD COLUMN IF NOT EXISTS weather TEXT,
  ADD COLUMN IF NOT EXISTS weather_turns INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS forced_switch_players UUID[] NOT NULL DEFAULT '{}'::uuid[],
  ADD COLUMN IF NOT EXISTS rng_counter INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS battle_number INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS battle_stats JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS started_at TIMESTAMPTZ;

ALTER TABLE public.battle_matches
  DROP CONSTRAINT IF EXISTS chk_battle_matches_phase;
ALTER TABLE public.battle_matches
  ADD CONSTRAINT chk_battle_matches_phase
  CHECK (phase IN ('preparation', 'lead_selection', 'battle', 'forced_switch', 'completed'));

-- -----------------------------------------------------------------------------
-- 2. Authoritative Battle Slots (6 Pokémon per Team with Real Stats, Moves & HP)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.battle_slots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  battle_id UUID NOT NULL REFERENCES public.battle_matches(id) ON DELETE CASCADE,
  room_id UUID NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  player_id UUID NOT NULL REFERENCES public.player_profiles(id),
  side TEXT NOT NULL CHECK (side IN ('A', 'B')),
  slot_number INTEGER NOT NULL CHECK (slot_number BETWEEN 1 AND 6),
  pokemon_id INTEGER NOT NULL REFERENCES public.pokemon(id),
  species_id INTEGER NOT NULL,
  pokemon_name TEXT NOT NULL,
  primary_type TEXT NOT NULL,
  secondary_type TEXT,
  artwork_url TEXT,
  sprite_url TEXT,
  ability_id INTEGER,
  ability_name TEXT NOT NULL DEFAULT 'none',
  ability_display_name TEXT NOT NULL DEFAULT 'No Ability Data',
  ability_supported BOOLEAN NOT NULL DEFAULT FALSE,
  max_hp INTEGER NOT NULL CHECK (max_hp > 0),
  current_hp INTEGER NOT NULL CHECK (current_hp >= 0),
  battle_atk INTEGER NOT NULL,
  battle_def INTEGER NOT NULL,
  battle_spa INTEGER NOT NULL,
  battle_spd INTEGER NOT NULL,
  battle_spe INTEGER NOT NULL,
  base_stats JSONB NOT NULL DEFAULT '{}'::jsonb,
  stages JSONB NOT NULL DEFAULT '{"atk":0,"def":0,"spa":0,"spd":0,"spe":0}'::jsonb,
  status TEXT CHECK (status IS NULL OR status IN ('burn', 'poison', 'toxic', 'paralysis', 'sleep', 'freeze')),
  sleep_turns INTEGER NOT NULL DEFAULT 0,
  toxic_counter INTEGER NOT NULL DEFAULT 0,
  confused_turns INTEGER NOT NULL DEFAULT 0,
  flinched BOOLEAN NOT NULL DEFAULT FALSE,
  flash_fire_boosted BOOLEAN NOT NULL DEFAULT FALSE,
  fainted BOOLEAN NOT NULL DEFAULT FALSE,
  moves JSONB NOT NULL DEFAULT '[]'::jsonb,
  damage_dealt INTEGER NOT NULL DEFAULT 0,
  damage_taken INTEGER NOT NULL DEFAULT 0,
  kos INTEGER NOT NULL DEFAULT 0,
  critical_hits INTEGER NOT NULL DEFAULT 0,
  successful_moves INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (battle_id, side, slot_number)
);

CREATE INDEX IF NOT EXISTS idx_battle_slots_battle
  ON public.battle_slots (battle_id, side, slot_number);

DROP TRIGGER IF EXISTS trg_battle_slots_updated_at ON public.battle_slots;
CREATE TRIGGER trg_battle_slots_updated_at
  BEFORE UPDATE ON public.battle_slots
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 3. Private Turn Actions (Secret until both players commit & server resolves)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.battle_turn_actions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  battle_id UUID NOT NULL REFERENCES public.battle_matches(id) ON DELETE CASCADE,
  room_id UUID NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  round_number INTEGER NOT NULL CHECK (round_number >= 0),
  player_id UUID NOT NULL REFERENCES public.player_profiles(id),
  side TEXT NOT NULL CHECK (side IN ('A', 'B')),
  action_type TEXT NOT NULL CHECK (action_type IN ('lead', 'move', 'switch', 'forced_switch')),
  move_index INTEGER CHECK (move_index IS NULL OR move_index BETWEEN -1 AND 3),
  target_slot_number INTEGER CHECK (target_slot_number IS NULL OR target_slot_number BETWEEN 1 AND 6),
  client_request_id UUID,
  resolved BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (battle_id, round_number, player_id, action_type)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_battle_turn_actions_idempotency
  ON public.battle_turn_actions (battle_id, player_id, client_request_id)
  WHERE client_request_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_battle_turn_actions_lookup
  ON public.battle_turn_actions (battle_id, round_number, resolved);

-- -----------------------------------------------------------------------------
-- 4. Chronological Server-Authored Battle Timeline Events
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.battle_events (
  id BIGSERIAL PRIMARY KEY,
  battle_id UUID NOT NULL REFERENCES public.battle_matches(id) ON DELETE CASCADE,
  room_id UUID NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  round_number INTEGER NOT NULL DEFAULT 0,
  seq INTEGER NOT NULL,
  event_type TEXT NOT NULL,
  actor_side TEXT,
  target_side TEXT,
  move_name TEXT,
  move_type TEXT,
  damage INTEGER DEFAULT 0,
  effectiveness NUMERIC,
  is_crit BOOLEAN DEFAULT FALSE,
  status TEXT,
  message TEXT NOT NULL,
  snapshot JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_battle_events_battle
  ON public.battle_events (battle_id, seq ASC);

-- -----------------------------------------------------------------------------
-- 5. Deterministic PRNG & Calculation Helpers (Server-Side)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._battle_next_rng_locked(p_battle_id UUID)
RETURNS DOUBLE PRECISION
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_seed TEXT;
  v_counter INTEGER;
  v_hash BYTEA;
  v_num BIGINT;
BEGIN
  UPDATE public.battle_matches
  SET rng_counter = rng_counter + 1
  WHERE id = p_battle_id
  RETURNING battle_seed, rng_counter INTO v_seed, v_counter;

  v_hash := extensions.digest(v_seed || ':' || v_counter::text, 'sha256');
  v_num :=
    (get_byte(v_hash, 0)::bigint << 24) +
    (get_byte(v_hash, 1)::bigint << 16) +
    (get_byte(v_hash, 2)::bigint << 8) +
    get_byte(v_hash, 3)::bigint;

  RETURN v_num::double precision / 4294967296.0;
END;
$$;

CREATE OR REPLACE FUNCTION public._battle_stage_mult(p_stage INTEGER)
RETURNS DOUBLE PRECISION
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN LEAST(6, GREATEST(-6, COALESCE(p_stage, 0))) >= 0
      THEN (2.0 + LEAST(6, COALESCE(p_stage, 0))) / 2.0
    ELSE 2.0 / (2.0 - GREATEST(-6, COALESCE(p_stage, 0)))
  END;
$$;

CREATE OR REPLACE FUNCTION public._battle_type_mult(
  p_atk_type TEXT,
  p_def_primary TEXT,
  p_def_secondary TEXT
)
RETURNS DOUBLE PRECISION
LANGUAGE plpgsql
STABLE
SET search_path = public
AS $$
DECLARE
  v_atk TEXT := LOWER(COALESCE(p_atk_type, 'normal'));
  v_m1 DOUBLE PRECISION := 1.0;
  v_m2 DOUBLE PRECISION := 1.0;
BEGIN
  IF v_atk = 'typeless' THEN
    RETURN 1.0;
  END IF;

  IF p_def_primary IS NOT NULL THEN
    SELECT COALESCE(te.multiplier, 1.0) INTO v_m1
    FROM public.type_effectiveness te
    WHERE te.attacking_type = v_atk AND te.defending_type = LOWER(p_def_primary);
    v_m1 := COALESCE(v_m1, 1.0);
  END IF;

  IF p_def_secondary IS NOT NULL AND LOWER(p_def_secondary) <> LOWER(COALESCE(p_def_primary, '')) THEN
    SELECT COALESCE(te.multiplier, 1.0) INTO v_m2
    FROM public.type_effectiveness te
    WHERE te.attacking_type = v_atk AND te.defending_type = LOWER(p_def_secondary);
    v_m2 := COALESCE(v_m2, 1.0);
  END IF;

  RETURN v_m1 * v_m2;
END;
$$;

CREATE OR REPLACE FUNCTION public._battle_append_event_locked(
  p_battle_id UUID,
  p_room_id UUID,
  p_round INTEGER,
  p_type TEXT,
  p_actor_side TEXT,
  p_target_side TEXT,
  p_move_name TEXT,
  p_move_type TEXT,
  p_damage INTEGER,
  p_effectiveness NUMERIC,
  p_is_crit BOOLEAN,
  p_status TEXT,
  p_message TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_seq INTEGER;
  v_battle public.battle_matches;
  v_hp_a JSONB;
  v_hp_b JSONB;
BEGIN
  SELECT COALESCE(MAX(seq), 0) + 1 INTO v_seq
  FROM public.battle_events
  WHERE battle_id = p_battle_id;

  SELECT * INTO v_battle FROM public.battle_matches WHERE id = p_battle_id;

  SELECT COALESCE(jsonb_agg(current_hp ORDER BY slot_number ASC), '[]'::jsonb)
  INTO v_hp_a
  FROM public.battle_slots
  WHERE battle_id = p_battle_id AND side = 'A';

  SELECT COALESCE(jsonb_agg(current_hp ORDER BY slot_number ASC), '[]'::jsonb)
  INTO v_hp_b
  FROM public.battle_slots
  WHERE battle_id = p_battle_id AND side = 'B';

  INSERT INTO public.battle_events (
    battle_id, room_id, round_number, seq, event_type,
    actor_side, target_side, move_name, move_type, damage,
    effectiveness, is_crit, status, message, snapshot
  ) VALUES (
    p_battle_id, p_room_id, p_round, v_seq, p_type,
    p_actor_side, p_target_side, p_move_name, p_move_type, COALESCE(p_damage, 0),
    p_effectiveness, COALESCE(p_is_crit, FALSE), p_status, p_message,
    jsonb_build_object(
      'activeASlot', v_battle.team_a_active_slot,
      'activeBSlot', v_battle.team_b_active_slot,
      'teamAHp', v_hp_a,
      'teamBHp', v_hp_b,
      'weather', v_battle.weather
    )
  );
END;
$$;

-- -----------------------------------------------------------------------------
-- 6. Build Authentic Moveset & Primary Ability Inside PostgreSQL
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._battle_populate_slots_locked(
  p_battle_id UUID,
  p_room_id UUID,
  p_player_id UUID,
  p_side TEXT,
  p_snap JSONB
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_elem JSONB;
  v_slot INTEGER;
  v_poke_id INTEGER;
  v_p public.pokemon;
  v_st public.pokemon_stats;
  v_ab_id INTEGER;
  v_ab_name TEXT;
  v_ab_disp TEXT;
  v_ab_supported BOOLEAN;
  v_moves JSONB;
  v_supported_abs TEXT[] := ARRAY[
    'drizzle','drought','sand-stream','snow-warning','cloud-nine','air-lock',
    'intimidate','download','moxie','beast-boost','speed-boost','protean','libero',
    'levitate','water-absorb','dry-skin','volt-absorb','flash-fire','storm-drain',
    'lightning-rod','motor-drive','sap-sipper','huge-power','pure-power','hustle',
    'guts','marvel-scale','thick-fat','filter','solid-rock','prism-armor',
    'multiscale','shadow-shield','adaptability','technician','sheer-force',
    'iron-fist','strong-jaw','tinted-lens','sniper','compound-eyes','no-guard',
    'battle-armor','shell-armor','sturdy','serene-grace','blaze','torrent',
    'overgrow','swarm','water-bubble','swift-swim','chlorophyll','sand-rush',
    'slush-rush','sand-force','solar-power','immunity','pastel-veil','insomnia',
    'vital-spirit','comatose','limber','water-veil','magma-armor','own-tempo',
    'shield-dust','magic-guard','shed-skin','clear-body','white-smoke',
    'full-metal-body','hyper-cutter','rough-skin','iron-barbs','static',
    'flame-body','poison-point'
  ];
  v_max_hp INTEGER;
BEGIN
  FOR v_elem IN SELECT * FROM jsonb_array_elements(COALESCE(p_snap, '[]'::jsonb))
  LOOP
    v_slot := (v_elem ->> 'slot_number')::INTEGER;
    v_poke_id := (v_elem ->> 'pokemon_id')::INTEGER;

    SELECT * INTO v_p FROM public.pokemon WHERE id = v_poke_id;
    SELECT * INTO v_st FROM public.pokemon_stats WHERE pokemon_id = v_poke_id;

    -- Resolve primary ability strictly from pokemon_abilities
    SELECT a.id, a.name, a.display_name, (LOWER(a.name) = ANY(v_supported_abs))
    INTO v_ab_id, v_ab_name, v_ab_disp, v_ab_supported
    FROM public.pokemon_abilities pa
    INNER JOIN public.abilities a ON a.id = pa.ability_id
    WHERE pa.pokemon_id = v_poke_id
    ORDER BY
      (CASE WHEN LOWER(a.name) = ANY(v_supported_abs) AND NOT pa.is_hidden THEN 0
            WHEN NOT pa.is_hidden THEN 1
            WHEN LOWER(a.name) = ANY(v_supported_abs) THEN 2
            ELSE 3 END),
      pa.slot ASC
    LIMIT 1;

    -- Select up to 4 real learned moves (STAB + coverage + priority/status), fallback to Struggle if empty
    WITH candidate_moves AS (
      SELECT DISTINCT ON (m.id)
        m.id,
        m.name,
        m.display_name,
        LOWER(m.type_name) AS type_name,
        LOWER(m.damage_class) AS damage_class,
        m.power,
        m.accuracy,
        GREATEST(1, COALESCE(m.pp, 15)) AS max_pp,
        COALESCE(m.priority, 0) AS priority,
        m.effect_chance,
        m.short_effect,
        (
          COALESCE(m.power, 0)
          * (CASE WHEN LOWER(m.type_name) IN (LOWER(v_p.primary_type), LOWER(COALESCE(v_p.secondary_type, ''))) THEN 1.5 ELSE 1.0 END)
          * (CASE WHEN (LOWER(m.damage_class) = 'physical' AND v_st.attack >= v_st.special_attack)
                    OR (LOWER(m.damage_class) = 'special' AND v_st.special_attack > v_st.attack)
                  THEN 1.2 ELSE 0.9 END)
          + (CASE WHEN COALESCE(m.priority, 0) > 0 THEN 20 ELSE 0 END)
          + (CASE WHEN LOWER(m.damage_class) = 'status' AND m.name IN (
              'will-o-wisp','thunder-wave','toxic','spore','sleep-powder','hypnosis',
              'recover','roost','slack-off','soft-boiled','swords-dance','nasty-plot',
              'dragon-dance','calm-mind','bulk-up','quiver-dance','agility','shell-smash'
            ) THEN 45 ELSE 0 END)
        ) AS move_score
      FROM public.pokemon_moves pm
      INNER JOIN public.moves m ON m.id = pm.move_id
      WHERE pm.pokemon_id = v_poke_id
        AND (
          (LOWER(m.damage_class) IN ('physical', 'special') AND COALESCE(m.power, 0) > 0
            AND COALESCE(LOWER(m.short_effect), '') NOT LIKE '%requires a turn to charge%'
            AND COALESCE(LOWER(m.short_effect), '') NOT LIKE '%user faints%')
          OR (LOWER(m.damage_class) = 'status' AND m.name IN (
              'will-o-wisp','thunder-wave','toxic','spore','sleep-powder','hypnosis',
              'recover','roost','slack-off','soft-boiled','swords-dance','nasty-plot',
              'dragon-dance','calm-mind','bulk-up','quiver-dance','agility','shell-smash',
              'confuse-ray','iron-defense','amnesia'
            ))
        )
    ),
    top4 AS (
      SELECT * FROM candidate_moves ORDER BY move_score DESC, id ASC LIMIT 4
    )
    SELECT COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'id', id,
          'name', name,
          'display_name', display_name,
          'type_name', type_name,
          'damage_class', damage_class,
          'power', power,
          'accuracy', accuracy,
          'pp', max_pp,
          'max_pp', max_pp,
          'priority', priority,
          'effect_chance', effect_chance,
          'short_effect', short_effect,
          'is_fallback', FALSE
        )
        ORDER BY move_score DESC, id ASC
      ),
      '[]'::jsonb
    )
    INTO v_moves
    FROM top4;

    IF jsonb_array_length(v_moves) = 0 THEN
      v_moves := jsonb_build_array(
        jsonb_build_object(
          'id', -1,
          'name', 'struggle',
          'display_name', 'Struggle',
          'type_name', 'normal',
          'damage_class', 'physical',
          'power', 50,
          'accuracy', NULL,
          'pp', 99,
          'max_pp', 99,
          'priority', 0,
          'effect_chance', NULL,
          'short_effect', 'Fallback move when no learnable moves are available; inflicts 1/4 recoil.',
          'is_fallback', TRUE
        )
      );
    END IF;

    v_max_hp := GREATEST(1, COALESCE(v_st.hp, 50) + 60);

    INSERT INTO public.battle_slots (
      battle_id, room_id, player_id, side, slot_number, pokemon_id, species_id,
      pokemon_name, primary_type, secondary_type, artwork_url, sprite_url,
      ability_id, ability_name, ability_display_name, ability_supported,
      max_hp, current_hp, battle_atk, battle_def, battle_spa, battle_spd, battle_spe,
      base_stats, moves
    ) VALUES (
      p_battle_id, p_room_id, p_player_id, p_side, v_slot, v_p.id, v_p.species_id,
      v_p.display_name, LOWER(v_p.primary_type), LOWER(v_p.secondary_type),
      v_p.official_artwork_url, v_p.front_default_sprite,
      v_ab_id, LOWER(COALESCE(v_ab_name, 'none')), COALESCE(v_ab_disp, 'No Ability Data'), COALESCE(v_ab_supported, FALSE),
      v_max_hp, v_max_hp,
      GREATEST(1, COALESCE(v_st.attack, 50) + 5),
      GREATEST(1, COALESCE(v_st.defense, 50) + 5),
      GREATEST(1, COALESCE(v_st.special_attack, 50) + 5),
      GREATEST(1, COALESCE(v_st.special_defense, 50) + 5),
      GREATEST(1, COALESCE(v_st.speed, 50) + 5),
      jsonb_build_object(
        'hp', v_st.hp, 'attack', v_st.attack, 'defense', v_st.defense,
        'special_attack', v_st.special_attack, 'special_defense', v_st.special_defense,
        'speed', v_st.speed, 'base_stat_total', v_st.base_stat_total
      ),
      v_moves
    );
  END LOOP;
END;
$$;

-- -----------------------------------------------------------------------------
-- 7. Trigger Entry Abilities Server-Side
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._battle_entry_ability_locked(
  p_battle_id UUID,
  p_round INTEGER,
  p_entering_side TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_battle public.battle_matches;
  v_enter public.battle_slots;
  v_opp public.battle_slots;
  v_weather TEXT;
  v_new_stage INTEGER;
  v_boost_stat TEXT;
BEGIN
  SELECT * INTO v_battle FROM public.battle_matches WHERE id = p_battle_id;
  SELECT * INTO v_enter FROM public.battle_slots
  WHERE battle_id = p_battle_id AND side = p_entering_side
    AND slot_number = (CASE WHEN p_entering_side = 'A' THEN v_battle.team_a_active_slot ELSE v_battle.team_b_active_slot END);

  SELECT * INTO v_opp FROM public.battle_slots
  WHERE battle_id = p_battle_id AND side = (CASE WHEN p_entering_side = 'A' THEN 'B' ELSE 'A' END)
    AND slot_number = (CASE WHEN p_entering_side = 'A' THEN v_battle.team_b_active_slot ELSE v_battle.team_a_active_slot END);

  IF v_enter.id IS NULL OR v_enter.fainted OR NOT v_enter.ability_supported THEN
    RETURN;
  END IF;

  v_weather := CASE v_enter.ability_name
    WHEN 'drizzle' THEN 'rain'
    WHEN 'drought' THEN 'sun'
    WHEN 'sand-stream' THEN 'sandstorm'
    WHEN 'snow-warning' THEN 'hail'
    ELSE NULL
  END;

  IF v_weather IS NOT NULL AND COALESCE(v_battle.weather, '') <> v_weather THEN
    UPDATE public.battle_matches
    SET weather = v_weather, weather_turns = 5
    WHERE id = p_battle_id;
    PERFORM public._battle_append_event_locked(
      p_battle_id, v_battle.room_id, p_round, 'weather_change', p_entering_side, NULL,
      NULL, NULL, 0, NULL, FALSE, NULL,
      format('%s''s %s whipped up %s!', v_enter.pokemon_name, v_enter.ability_display_name, v_weather)
    );
    RETURN;
  END IF;

  IF v_enter.ability_name = 'intimidate' AND v_opp.id IS NOT NULL AND NOT v_opp.fainted THEN
    IF v_opp.ability_name IN ('clear-body', 'white-smoke', 'full-metal-body', 'hyper-cutter') THEN
      PERFORM public._battle_append_event_locked(
        p_battle_id, v_battle.room_id, p_round, 'ability', v_opp.side, NULL,
        NULL, NULL, 0, NULL, FALSE, NULL,
        format('%s''s %s prevents Attack drops!', v_opp.pokemon_name, v_opp.ability_display_name)
      );
      RETURN;
    END IF;
    v_new_stage := GREATEST(-6, COALESCE((v_opp.stages ->> 'atk')::INTEGER, 0) - 1);
    UPDATE public.battle_slots
    SET stages = jsonb_set(stages, '{atk}', to_jsonb(v_new_stage))
    WHERE id = v_opp.id;
    PERFORM public._battle_append_event_locked(
      p_battle_id, v_battle.room_id, p_round, 'stat_change', p_entering_side, v_opp.side,
      NULL, NULL, 0, NULL, FALSE, NULL,
      format('%s''s Intimidate cut %s''s Attack!', v_enter.pokemon_name, v_opp.pokemon_name)
    );
    RETURN;
  END IF;

  IF v_enter.ability_name = 'download' AND v_opp.id IS NOT NULL AND NOT v_opp.fainted THEN
    v_boost_stat := CASE WHEN v_opp.battle_def < v_opp.battle_spd THEN 'atk' ELSE 'spa' END;
    v_new_stage := LEAST(6, COALESCE((v_enter.stages ->> v_boost_stat)::INTEGER, 0) + 1);
    UPDATE public.battle_slots
    SET stages = jsonb_set(stages, ARRAY[v_boost_stat], to_jsonb(v_new_stage))
    WHERE id = v_enter.id;
    PERFORM public._battle_append_event_locked(
      p_battle_id, v_battle.room_id, p_round, 'stat_change', p_entering_side, p_entering_side,
      NULL, NULL, 0, NULL, FALSE, NULL,
      format('%s''s Download boosted its %s!', v_enter.pokemon_name, CASE WHEN v_boost_stat = 'atk' THEN 'Attack' ELSE 'Sp. Atk' END)
    );
  END IF;
END;
$$;

-- -----------------------------------------------------------------------------
-- 8. Initialize / Rematch Interactive Battle RPC
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.initialize_interactive_battle(
  p_room_id UUID,
  p_rematch BOOLEAN DEFAULT FALSE,
  p_opponent_id UUID DEFAULT NULL
)
RETURNS public.battle_matches
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_room public.rooms;
  v_existing public.battle_matches;
  v_draft public.draft_sessions;
  v_auction public.auction_sessions;
  v_mode TEXT := 'draft';
  v_team_a_player UUID;
  v_team_b_player UUID;
  v_snap_a JSONB := '[]'::jsonb;
  v_snap_b JSONB := '[]'::jsonb;
  v_cnt_a INTEGER := 0;
  v_cnt_b INTEGER := 0;
  v_next_num INTEGER := 1;
  v_seed TEXT;
  v_battle public.battle_matches;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[UNAUTHENTICATED] Authentication required';
  END IF;

  IF NOT public.is_active_room_member(p_room_id, v_uid) THEN
    RAISE EXCEPTION '[NOT_ROOM_MEMBER] Only active room members may access battles';
  END IF;

  SELECT * INTO v_room FROM public.rooms WHERE id = p_room_id FOR UPDATE;
  IF v_room.id IS NULL THEN
    RAISE EXCEPTION '[ROOM_NOT_FOUND] Room not found';
  END IF;

  SELECT * INTO v_existing
  FROM public.battle_matches
  WHERE room_id = p_room_id AND status <> 'archived'
  FOR UPDATE;

  IF v_existing.id IS NOT NULL THEN
    IF v_uid <> v_existing.team_a_player_id AND v_uid <> v_existing.team_b_player_id THEN
      RAISE EXCEPTION '[FORBIDDEN] Only match participants may access this battle';
    END IF;

    IF p_rematch AND v_existing.phase = 'completed' AND v_room.host_id = v_uid THEN
      SELECT COALESCE(MAX(battle_number), 1) + 1 INTO v_next_num
      FROM public.battle_matches WHERE room_id = p_room_id;

      UPDATE public.battle_matches
      SET status = 'archived'
      WHERE id = v_existing.id;
    ELSE
      -- Ensure slots are populated if upgraded from 010 initialized row
      IF NOT EXISTS (SELECT 1 FROM public.battle_slots WHERE battle_id = v_existing.id) THEN
        PERFORM public._battle_populate_slots_locked(v_existing.id, p_room_id, v_existing.team_a_player_id, 'A', v_existing.team_a_snapshot);
        PERFORM public._battle_populate_slots_locked(v_existing.id, p_room_id, v_existing.team_b_player_id, 'B', v_existing.team_b_snapshot);
      END IF;
      RETURN v_existing;
    END IF;
  END IF;

  IF v_room.host_id <> v_uid THEN
    RAISE EXCEPTION '[HOST_ONLY] Only the room host can initialize the battle';
  END IF;

  v_team_a_player := v_room.host_id;

  SELECT * INTO v_draft FROM public.draft_sessions WHERE room_id = p_room_id;
  IF v_draft.id IS NOT NULL THEN
    IF v_draft.status <> 'completed' THEN
      RAISE EXCEPTION '[DRAFT_NOT_COMPLETED] Complete PokéDraft before starting battle';
    END IF;
    v_mode := 'draft';
    v_team_b_player := v_draft.guest_id;

    SELECT
      COALESCE(jsonb_agg(jsonb_build_object('slot_number', rn, 'pokemon_id', pokemon_id) ORDER BY slot_number ASC), '[]'::jsonb),
      COUNT(*)::INTEGER
    INTO v_snap_a, v_cnt_a
    FROM (
      SELECT ts.slot_number, ts.pokemon_id, ROW_NUMBER() OVER (ORDER BY ts.slot_number ASC) AS rn
      FROM public.draft_team_slots ts
      WHERE ts.draft_session_id = v_draft.id AND ts.player_id = v_team_a_player
      LIMIT 6
    ) s;

    SELECT
      COALESCE(jsonb_agg(jsonb_build_object('slot_number', rn, 'pokemon_id', pokemon_id) ORDER BY slot_number ASC), '[]'::jsonb),
      COUNT(*)::INTEGER
    INTO v_snap_b, v_cnt_b
    FROM (
      SELECT ts.slot_number, ts.pokemon_id, ROW_NUMBER() OVER (ORDER BY ts.slot_number ASC) AS rn
      FROM public.draft_team_slots ts
      WHERE ts.draft_session_id = v_draft.id AND ts.player_id = v_team_b_player
      LIMIT 6
    ) s;

    UPDATE public.draft_sessions SET battle_started = TRUE WHERE id = v_draft.id;
  ELSE
    SELECT * INTO v_auction FROM public.auction_sessions WHERE room_id = p_room_id;
    IF v_auction.id IS NULL OR v_auction.status <> 'completed' THEN
      RAISE EXCEPTION '[MATCH_NOT_READY] Teams must be completed before starting battle';
    END IF;
    v_mode := 'auction';

    IF p_opponent_id IS NOT NULL AND p_opponent_id <> v_team_a_player THEN
      v_team_b_player := p_opponent_id;
    ELSE
      SELECT pw.player_id INTO v_team_b_player
      FROM public.player_wallets pw
      WHERE pw.auction_session_id = v_auction.id AND pw.player_id <> v_team_a_player
      ORDER BY pw.pokemon_count DESC, pw.created_at ASC
      LIMIT 1;
    END IF;

    SELECT
      COALESCE(jsonb_agg(jsonb_build_object('slot_number', rn, 'pokemon_id', pokemon_id) ORDER BY rn ASC), '[]'::jsonb),
      COUNT(*)::INTEGER
    INTO v_snap_a, v_cnt_a
    FROM (
      SELECT o.pokemon_id, ROW_NUMBER() OVER (ORDER BY o.acquired_at ASC, o.id ASC) AS rn
      FROM public.player_pokemon_ownership o
      WHERE o.auction_session_id = v_auction.id AND o.owner_id = v_team_a_player
      LIMIT 6
    ) a;

    SELECT
      COALESCE(jsonb_agg(jsonb_build_object('slot_number', rn, 'pokemon_id', pokemon_id) ORDER BY rn ASC), '[]'::jsonb),
      COUNT(*)::INTEGER
    INTO v_snap_b, v_cnt_b
    FROM (
      SELECT o.pokemon_id, ROW_NUMBER() OVER (ORDER BY o.acquired_at ASC, o.id ASC) AS rn
      FROM public.player_pokemon_ownership o
      WHERE o.auction_session_id = v_auction.id AND o.owner_id = v_team_b_player
      LIMIT 6
    ) b;
  END IF;

  IF v_cnt_a < 1 OR v_cnt_b < 1 THEN
    RAISE EXCEPTION '[INCOMPLETE_TEAMS] Both teams need at least 1 Pokémon before battle';
  END IF;

  v_seed := encode(extensions.gen_random_bytes(16), 'hex');

  INSERT INTO public.battle_matches (
    room_id, mode, team_a_player_id, team_b_player_id, battle_seed,
    status, phase, current_round, team_a_snapshot, team_b_snapshot,
    team_a_remaining, team_b_remaining, battle_number, created_by
  ) VALUES (
    p_room_id, v_mode, v_team_a_player, v_team_b_player, v_seed,
    'initialized', 'preparation', 0, v_snap_a, v_snap_b,
    v_cnt_a, v_cnt_b, v_next_num, v_uid
  )
  RETURNING * INTO v_battle;

  PERFORM public._battle_populate_slots_locked(v_battle.id, p_room_id, v_team_a_player, 'A', v_snap_a);
  PERFORM public._battle_populate_slots_locked(v_battle.id, p_room_id, v_team_b_player, 'B', v_snap_b);

  PERFORM public._battle_append_event_locked(
    v_battle.id, p_room_id, 0, 'battle_prepared', NULL, NULL,
    NULL, NULL, 0, NULL, FALSE, NULL,
    format('6v6 Battle #%s initialized! Review rosters and enter lead selection.', v_next_num)
  );

  UPDATE public.rooms SET status = 'completed' WHERE id = p_room_id AND status <> 'closed';

  RETURN v_battle;
END;
$$;

CREATE OR REPLACE FUNCTION public.advance_battle_to_lead_selection(
  p_room_id UUID,
  p_battle_id UUID
)
RETURNS public.battle_matches
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_battle public.battle_matches;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[UNAUTHENTICATED] Authentication required';
  END IF;

  SELECT * INTO v_battle FROM public.battle_matches
  WHERE id = p_battle_id AND room_id = p_room_id FOR UPDATE;

  IF v_battle.id IS NULL THEN
    RAISE EXCEPTION '[BATTLE_NOT_FOUND] Battle not found';
  END IF;
  IF v_uid <> v_battle.team_a_player_id AND v_uid <> v_battle.team_b_player_id THEN
    RAISE EXCEPTION '[FORBIDDEN] Only match participants may advance preparation';
  END IF;

  IF v_battle.phase = 'preparation' THEN
    UPDATE public.battle_matches
    SET phase = 'lead_selection', updated_at = clock_timestamp()
    WHERE id = v_battle.id
    RETURNING * INTO v_battle;
  END IF;

  RETURN v_battle;
END;
$$;

-- -----------------------------------------------------------------------------
-- 9. Opening Lead Selection RPC (Both Players Select Independently)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.select_battle_lead(
  p_room_id UUID,
  p_battle_id UUID,
  p_slot_number INTEGER,
  p_client_request_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_battle public.battle_matches;
  v_side TEXT;
  v_slot public.battle_slots;
  v_lead_a INTEGER;
  v_lead_b INTEGER;
  v_a_spe INTEGER;
  v_b_spe INTEGER;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[UNAUTHENTICATED] Authentication required';
  END IF;

  SELECT * INTO v_battle FROM public.battle_matches
  WHERE id = p_battle_id AND room_id = p_room_id FOR UPDATE;

  IF v_battle.id IS NULL THEN
    RAISE EXCEPTION '[BATTLE_NOT_FOUND] Battle not found';
  END IF;
  IF v_uid <> v_battle.team_a_player_id AND v_uid <> v_battle.team_b_player_id THEN
    RAISE EXCEPTION '[FORBIDDEN] Only battle participants may pick a lead';
  END IF;
  IF v_battle.phase NOT IN ('preparation', 'lead_selection') THEN
    RAISE EXCEPTION '[INVALID_PHASE] Lead selection is already finished';
  END IF;

  v_side := CASE WHEN v_uid = v_battle.team_a_player_id THEN 'A' ELSE 'B' END;

  SELECT * INTO v_slot FROM public.battle_slots
  WHERE battle_id = v_battle.id AND side = v_side AND slot_number = p_slot_number AND NOT fainted;
  IF v_slot.id IS NULL THEN
    RAISE EXCEPTION '[INVALID_SLOT] Selected slot % is invalid or unavailable', p_slot_number;
  END IF;

  INSERT INTO public.battle_turn_actions (
    battle_id, room_id, round_number, player_id, side, action_type, target_slot_number, client_request_id
  ) VALUES (
    v_battle.id, p_room_id, 0, v_uid, v_side, 'lead', p_slot_number, p_client_request_id
  )
  ON CONFLICT (battle_id, round_number, player_id, action_type)
  DO UPDATE SET target_slot_number = EXCLUDED.target_slot_number
  WHERE NOT public.battle_turn_actions.resolved;

  IF v_battle.phase = 'preparation' THEN
    UPDATE public.battle_matches SET phase = 'lead_selection' WHERE id = v_battle.id;
  END IF;

  SELECT target_slot_number INTO v_lead_a
  FROM public.battle_turn_actions
  WHERE battle_id = v_battle.id AND round_number = 0 AND side = 'A' AND action_type = 'lead';

  SELECT target_slot_number INTO v_lead_b
  FROM public.battle_turn_actions
  WHERE battle_id = v_battle.id AND round_number = 0 AND side = 'B' AND action_type = 'lead';

  IF v_lead_a IS NOT NULL AND v_lead_b IS NOT NULL THEN
    UPDATE public.battle_turn_actions
    SET resolved = TRUE
    WHERE battle_id = v_battle.id AND round_number = 0 AND action_type = 'lead';

    UPDATE public.battle_matches
    SET
      team_a_active_slot = v_lead_a,
      team_b_active_slot = v_lead_b,
      phase = 'battle',
      current_round = 1,
      started_at = COALESCE(started_at, clock_timestamp())
    WHERE id = v_battle.id
    RETURNING * INTO v_battle;

    PERFORM public._battle_append_event_locked(
      v_battle.id, p_room_id, 0, 'switch_in', 'A', NULL,
      NULL, NULL, 0, NULL, FALSE, NULL,
      format('Team A sent out %s!', (SELECT pokemon_name FROM public.battle_slots WHERE battle_id = v_battle.id AND side = 'A' AND slot_number = v_lead_a))
    );
    PERFORM public._battle_append_event_locked(
      v_battle.id, p_room_id, 0, 'switch_in', 'B', NULL,
      NULL, NULL, 0, NULL, FALSE, NULL,
      format('Team B sent out %s!', (SELECT pokemon_name FROM public.battle_slots WHERE battle_id = v_battle.id AND side = 'B' AND slot_number = v_lead_b))
    );

    SELECT battle_spe INTO v_a_spe FROM public.battle_slots WHERE battle_id = v_battle.id AND side = 'A' AND slot_number = v_lead_a;
    SELECT battle_spe INTO v_b_spe FROM public.battle_slots WHERE battle_id = v_battle.id AND side = 'B' AND slot_number = v_lead_b;

    IF COALESCE(v_a_spe, 0) >= COALESCE(v_b_spe, 0) THEN
      PERFORM public._battle_entry_ability_locked(v_battle.id, 0, 'A');
      PERFORM public._battle_entry_ability_locked(v_battle.id, 0, 'B');
    ELSE
      PERFORM public._battle_entry_ability_locked(v_battle.id, 0, 'B');
      PERFORM public._battle_entry_ability_locked(v_battle.id, 0, 'A');
    END IF;
  END IF;

  SELECT * INTO v_battle FROM public.battle_matches WHERE id = v_battle.id;
  RETURN jsonb_build_object('battle_match', row_to_json(v_battle));
END;
$$;

-- -----------------------------------------------------------------------------
-- 10. Server-Authoritative Move Execution Helper
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._battle_execute_move_action_locked(
  p_battle_id UUID,
  p_round INTEGER,
  p_atk_side TEXT,
  p_move_index INTEGER
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_battle public.battle_matches;
  v_atk public.battle_slots;
  v_def public.battle_slots;
  v_def_side TEXT := CASE WHEN p_atk_side = 'A' THEN 'B' ELSE 'A' END;
  v_move JSONB;
  v_move_name TEXT;
  v_move_disp TEXT;
  v_move_type TEXT;
  v_dmg_class TEXT;
  v_power INTEGER;
  v_accuracy INTEGER;
  v_effect_chance INTEGER;
  v_short_effect TEXT;
  v_pp INTEGER;
  v_no_guard BOOLEAN;
  v_acc_mult DOUBLE PRECISION := 1.0;
  v_type_mult DOUBLE PRECISION := 1.0;
  v_is_crit BOOLEAN := FALSE;
  v_crit_chance DOUBLE PRECISION;
  v_atk_stage INTEGER;
  v_def_stage INTEGER;
  v_atk_stat DOUBLE PRECISION;
  v_def_stat DOUBLE PRECISION;
  v_move_power DOUBLE PRECISION;
  v_base_dmg DOUBLE PRECISION;
  v_mod DOUBLE PRECISION := 1.0;
  v_roll DOUBLE PRECISION;
  v_final_dmg INTEGER := 0;
  v_dealt INTEGER := 0;
  v_sturdy BOOLEAN := FALSE;
  v_heal_amt INTEGER := 0;
  v_recoil INTEGER := 0;
  v_weather_neg BOOLEAN;
  v_inflict_status TEXT := NULL;
  v_sec_status TEXT := NULL;
  v_sec_chance INTEGER := 0;
  v_eff_text TEXT := '';
  v_new_hp INTEGER;
  v_tmp_stage INTEGER;
BEGIN
  SELECT * INTO v_battle FROM public.battle_matches WHERE id = p_battle_id FOR UPDATE;
  SELECT * INTO v_atk FROM public.battle_slots
  WHERE battle_id = p_battle_id AND side = p_atk_side
    AND slot_number = (CASE WHEN p_atk_side = 'A' THEN v_battle.team_a_active_slot ELSE v_battle.team_b_active_slot END)
  FOR UPDATE;
  SELECT * INTO v_def FROM public.battle_slots
  WHERE battle_id = p_battle_id AND side = v_def_side
    AND slot_number = (CASE WHEN v_def_side = 'A' THEN v_battle.team_a_active_slot ELSE v_battle.team_b_active_slot END)
  FOR UPDATE;

  IF v_atk.id IS NULL OR v_atk.fainted OR v_def.id IS NULL OR v_def.fainted THEN
    RETURN;
  END IF;

  -- Pre-action status checks (Flinch, Sleep, Freeze, Paralysis, Confusion)
  IF v_atk.flinched THEN
    UPDATE public.battle_slots SET flinched = FALSE WHERE id = v_atk.id;
    PERFORM public._battle_append_event_locked(
      p_battle_id, v_battle.room_id, p_round, 'status_blocked', p_atk_side, NULL,
      NULL, NULL, 0, NULL, FALSE, NULL, format('%s flinched and couldn''t move!', v_atk.pokemon_name)
    );
    RETURN;
  END IF;

  IF v_atk.status = 'sleep' THEN
    IF v_atk.sleep_turns > 0 THEN
      UPDATE public.battle_slots SET sleep_turns = sleep_turns - 1 WHERE id = v_atk.id;
      PERFORM public._battle_append_event_locked(
        p_battle_id, v_battle.room_id, p_round, 'status_blocked', p_atk_side, NULL,
        NULL, NULL, 0, NULL, FALSE, 'sleep', format('%s is fast asleep.', v_atk.pokemon_name)
      );
      RETURN;
    END IF;
    UPDATE public.battle_slots SET status = NULL, sleep_turns = 0 WHERE id = v_atk.id;
    v_atk.status := NULL;
    PERFORM public._battle_append_event_locked(
      p_battle_id, v_battle.room_id, p_round, 'status_cure', p_atk_side, NULL,
      NULL, NULL, 0, NULL, FALSE, 'sleep', format('%s woke up!', v_atk.pokemon_name)
    );
  END IF;

  IF v_atk.status = 'freeze' THEN
    IF public._battle_next_rng_locked(p_battle_id) >= 0.2 THEN
      PERFORM public._battle_append_event_locked(
        p_battle_id, v_battle.room_id, p_round, 'status_blocked', p_atk_side, NULL,
        NULL, NULL, 0, NULL, FALSE, 'freeze', format('%s is frozen solid!', v_atk.pokemon_name)
      );
      RETURN;
    END IF;
    UPDATE public.battle_slots SET status = NULL WHERE id = v_atk.id;
    v_atk.status := NULL;
    PERFORM public._battle_append_event_locked(
      p_battle_id, v_battle.room_id, p_round, 'status_cure', p_atk_side, NULL,
      NULL, NULL, 0, NULL, FALSE, 'freeze', format('%s thawed out!', v_atk.pokemon_name)
    );
  END IF;

  IF v_atk.status = 'paralysis' AND public._battle_next_rng_locked(p_battle_id) < 0.25 THEN
    PERFORM public._battle_append_event_locked(
      p_battle_id, v_battle.room_id, p_round, 'status_blocked', p_atk_side, NULL,
      NULL, NULL, 0, NULL, FALSE, 'paralysis', format('%s is paralyzed and can''t move!', v_atk.pokemon_name)
    );
    RETURN;
  END IF;

  IF v_atk.confused_turns > 0 THEN
    IF v_atk.confused_turns = 1 THEN
      UPDATE public.battle_slots SET confused_turns = 0 WHERE id = v_atk.id;
      PERFORM public._battle_append_event_locked(
        p_battle_id, v_battle.room_id, p_round, 'status_cure', p_atk_side, NULL,
        NULL, NULL, 0, NULL, FALSE, 'confusion', format('%s snapped out of confusion!', v_atk.pokemon_name)
      );
    ELSE
      UPDATE public.battle_slots SET confused_turns = confused_turns - 1 WHERE id = v_atk.id;
      IF public._battle_next_rng_locked(p_battle_id) < 0.33 THEN
        v_recoil := LEAST(v_atk.current_hp, GREATEST(1, FLOOR(v_atk.max_hp / 8.0)::INTEGER));
        UPDATE public.battle_slots
        SET current_hp = current_hp - v_recoil,
            damage_taken = damage_taken + v_recoil,
            fainted = (current_hp - v_recoil <= 0)
        WHERE id = v_atk.id
        RETURNING current_hp INTO v_new_hp;

        PERFORM public._battle_append_event_locked(
          p_battle_id, v_battle.room_id, p_round, 'status_damage', p_atk_side, p_atk_side,
          NULL, NULL, v_recoil, NULL, FALSE, 'confusion',
          format('%s hurt itself in its confusion! (-%s HP)', v_atk.pokemon_name, v_recoil)
        );
        IF v_new_hp <= 0 THEN
          PERFORM public._battle_append_event_locked(
            p_battle_id, v_battle.room_id, p_round, 'faint', p_atk_side, p_atk_side,
            NULL, NULL, 0, NULL, FALSE, NULL, format('%s fainted!', v_atk.pokemon_name)
          );
        END IF;
        RETURN;
      END IF;
    END IF;
  END IF;

  -- Load chosen move (or Struggle fallback if index = -1 or PP = 0)
  IF p_move_index >= 0 AND p_move_index < jsonb_array_length(v_atk.moves) THEN
    v_move := v_atk.moves -> p_move_index;
    v_pp := COALESCE((v_move ->> 'pp')::INTEGER, 0);
  ELSE
    v_pp := 0;
  END IF;

  IF v_move IS NULL OR v_pp <= 0 THEN
    v_move := jsonb_build_object(
      'id', -1, 'name', 'struggle', 'display_name', 'Struggle',
      'type_name', 'typeless', 'damage_class', 'physical', 'power', 50,
      'accuracy', NULL, 'pp', 99, 'is_fallback', TRUE
    );
  ELSE
    UPDATE public.battle_slots
    SET moves = jsonb_set(moves, ARRAY[p_move_index::text, 'pp'], to_jsonb(GREATEST(0, v_pp - 1)))
    WHERE id = v_atk.id;
  END IF;

  v_move_name := LOWER(v_move ->> 'name');
  v_move_disp := v_move ->> 'display_name';
  v_move_type := LOWER(COALESCE(v_move ->> 'type_name', 'normal'));
  v_dmg_class := LOWER(COALESCE(v_move ->> 'damage_class', 'physical'));
  v_power := NULLIF(v_move ->> 'power', '')::INTEGER;
  v_accuracy := NULLIF(v_move ->> 'accuracy', '')::INTEGER;
  v_effect_chance := NULLIF(v_move ->> 'effect_chance', '')::INTEGER;
  v_short_effect := LOWER(COALESCE(v_move ->> 'short_effect', ''));

  -- Protean / Libero type shift
  IF v_atk.ability_name IN ('protean', 'libero') AND v_move_type <> 'typeless' THEN
    UPDATE public.battle_slots
    SET primary_type = v_move_type, secondary_type = NULL
    WHERE id = v_atk.id;
    v_atk.primary_type := v_move_type;
    v_atk.secondary_type := NULL;
  END IF;

  PERFORM public._battle_append_event_locked(
    p_battle_id, v_battle.room_id, p_round, 'move_use', p_atk_side, v_def_side,
    v_move_disp, v_move_type, 0, NULL, FALSE, NULL,
    format('%s used %s!', v_atk.pokemon_name, v_move_disp)
  );

  -- Accuracy check
  v_no_guard := (v_atk.ability_name = 'no-guard' OR v_def.ability_name = 'no-guard');
  IF NOT v_no_guard AND v_accuracy IS NOT NULL AND v_accuracy < 100 THEN
    IF v_atk.ability_name = 'compound-eyes' THEN v_acc_mult := v_acc_mult * 1.3; END IF;
    IF v_atk.ability_name = 'hustle' AND v_dmg_class = 'physical' THEN v_acc_mult := v_acc_mult * 0.8; END IF;
    IF public._battle_next_rng_locked(p_battle_id) > LEAST(1.0, (v_accuracy / 100.0) * v_acc_mult) THEN
      PERFORM public._battle_append_event_locked(
        p_battle_id, v_battle.room_id, p_round, 'attack_miss', p_atk_side, v_def_side,
        v_move_disp, v_move_type, 0, NULL, FALSE, NULL,
        format('%s''s %s missed!', v_atk.pokemon_name, v_move_disp)
      );
      RETURN;
    END IF;
  END IF;

  -- Status / Non-Damaging moves
  IF v_dmg_class = 'status' THEN
    UPDATE public.battle_slots SET successful_moves = successful_moves + 1 WHERE id = v_atk.id;

    IF v_move_name IN ('recover','roost','slack-off','soft-boiled','milk-drink','moonlight','synthesis','morning-sun','shore-up') THEN
      v_heal_amt := LEAST(v_atk.max_hp - v_atk.current_hp, GREATEST(1, FLOOR(v_atk.max_hp * 0.5)::INTEGER));
      UPDATE public.battle_slots SET current_hp = current_hp + v_heal_amt WHERE id = v_atk.id;
      PERFORM public._battle_append_event_locked(
        p_battle_id, v_battle.room_id, p_round, 'heal', p_atk_side, p_atk_side,
        v_move_disp, v_move_type, 0, NULL, FALSE, NULL,
        format('%s restored %s HP!', v_atk.pokemon_name, v_heal_amt)
      );
      RETURN;
    END IF;

    IF v_move_name = 'swords-dance' THEN
      v_tmp_stage := LEAST(6, COALESCE((v_atk.stages ->> 'atk')::INTEGER, 0) + 2);
      UPDATE public.battle_slots SET stages = jsonb_set(stages, '{atk}', to_jsonb(v_tmp_stage)) WHERE id = v_atk.id;
    ELSIF v_move_name IN ('nasty-plot', 'tail-glow') THEN
      v_tmp_stage := LEAST(6, COALESCE((v_atk.stages ->> 'spa')::INTEGER, 0) + CASE WHEN v_move_name = 'tail-glow' THEN 3 ELSE 2 END);
      UPDATE public.battle_slots SET stages = jsonb_set(stages, '{spa}', to_jsonb(v_tmp_stage)) WHERE id = v_atk.id;
    ELSIF v_move_name = 'dragon-dance' THEN
      UPDATE public.battle_slots SET stages = jsonb_set(
        jsonb_set(stages, '{atk}', to_jsonb(LEAST(6, COALESCE((stages ->> 'atk')::INTEGER, 0) + 1))),
        '{spe}', to_jsonb(LEAST(6, COALESCE((stages ->> 'spe')::INTEGER, 0) + 1))
      ) WHERE id = v_atk.id;
    ELSIF v_move_name = 'calm-mind' THEN
      UPDATE public.battle_slots SET stages = jsonb_set(
        jsonb_set(stages, '{spa}', to_jsonb(LEAST(6, COALESCE((stages ->> 'spa')::INTEGER, 0) + 1))),
        '{spd}', to_jsonb(LEAST(6, COALESCE((stages ->> 'spd')::INTEGER, 0) + 1))
      ) WHERE id = v_atk.id;
    ELSIF v_move_name = 'bulk-up' THEN
      UPDATE public.battle_slots SET stages = jsonb_set(
        jsonb_set(stages, '{atk}', to_jsonb(LEAST(6, COALESCE((stages ->> 'atk')::INTEGER, 0) + 1))),
        '{def}', to_jsonb(LEAST(6, COALESCE((stages ->> 'def')::INTEGER, 0) + 1))
      ) WHERE id = v_atk.id;
    ELSIF v_move_name = 'quiver-dance' THEN
      UPDATE public.battle_slots SET stages = jsonb_set(
        jsonb_set(
          jsonb_set(stages, '{spa}', to_jsonb(LEAST(6, COALESCE((stages ->> 'spa')::INTEGER, 0) + 1))),
          '{spd}', to_jsonb(LEAST(6, COALESCE((stages ->> 'spd')::INTEGER, 0) + 1))
        ),
        '{spe}', to_jsonb(LEAST(6, COALESCE((stages ->> 'spe')::INTEGER, 0) + 1))
      ) WHERE id = v_atk.id;
    ELSIF v_move_name = 'agility' THEN
      v_tmp_stage := LEAST(6, COALESCE((v_atk.stages ->> 'spe')::INTEGER, 0) + 2);
      UPDATE public.battle_slots SET stages = jsonb_set(stages, '{spe}', to_jsonb(v_tmp_stage)) WHERE id = v_atk.id;
    ELSIF v_move_name = 'iron-defense' THEN
      v_tmp_stage := LEAST(6, COALESCE((v_atk.stages ->> 'def')::INTEGER, 0) + 2);
      UPDATE public.battle_slots SET stages = jsonb_set(stages, '{def}', to_jsonb(v_tmp_stage)) WHERE id = v_atk.id;
    ELSIF v_move_name = 'amnesia' THEN
      v_tmp_stage := LEAST(6, COALESCE((v_atk.stages ->> 'spd')::INTEGER, 0) + 2);
      UPDATE public.battle_slots SET stages = jsonb_set(stages, '{spd}', to_jsonb(v_tmp_stage)) WHERE id = v_atk.id;
    ELSIF v_move_name = 'shell-smash' THEN
      UPDATE public.battle_slots SET stages = jsonb_build_object(
        'atk', LEAST(6, COALESCE((stages ->> 'atk')::INTEGER, 0) + 2),
        'spa', LEAST(6, COALESCE((stages ->> 'spa')::INTEGER, 0) + 2),
        'spe', LEAST(6, COALESCE((stages ->> 'spe')::INTEGER, 0) + 2),
        'def', GREATEST(-6, COALESCE((stages ->> 'def')::INTEGER, 0) - 1),
        'spd', GREATEST(-6, COALESCE((stages ->> 'spd')::INTEGER, 0) - 1)
      ) WHERE id = v_atk.id;
    ELSE
      v_inflict_status := CASE
        WHEN v_move_name = 'will-o-wisp' THEN 'burn'
        WHEN v_move_name IN ('thunder-wave', 'glare', 'stun-spore') THEN 'paralysis'
        WHEN v_move_name = 'toxic' THEN 'toxic'
        WHEN v_move_name IN ('poison-powder', 'poison-gas') THEN 'poison'
        WHEN v_move_name IN ('spore', 'sleep-powder', 'hypnosis') THEN 'sleep'
        WHEN v_move_name = 'confuse-ray' THEN 'confusion'
        ELSE NULL
      END;

      IF v_inflict_status IS NOT NULL THEN
        IF (v_inflict_status = 'burn' AND ('fire' IN (v_def.primary_type, COALESCE(v_def.secondary_type, '')) OR v_def.ability_name IN ('water-veil','water-bubble','comatose')))
           OR (v_inflict_status IN ('poison','toxic') AND (v_def.primary_type IN ('poison','steel') OR COALESCE(v_def.secondary_type,'') IN ('poison','steel') OR v_def.ability_name IN ('immunity','pastel-veil','comatose')))
           OR (v_inflict_status = 'paralysis' AND ('electric' IN (v_def.primary_type, COALESCE(v_def.secondary_type,'')) OR v_def.ability_name IN ('limber','comatose') OR (v_move_type = 'electric' AND public._battle_type_mult('electric', v_def.primary_type, v_def.secondary_type) = 0)))
           OR (v_inflict_status = 'sleep' AND v_def.ability_name IN ('insomnia','vital-spirit','comatose'))
           OR (v_inflict_status <> 'confusion' AND v_def.status IS NOT NULL)
           OR (v_inflict_status = 'confusion' AND v_def.confused_turns > 0) THEN
          PERFORM public._battle_append_event_locked(
            p_battle_id, v_battle.room_id, p_round, 'status_blocked', p_atk_side, v_def_side,
            v_move_disp, v_move_type, 0, NULL, FALSE, v_inflict_status,
            format('It doesn''t affect %s!', v_def.pokemon_name)
          );
          RETURN;
        END IF;

        IF v_inflict_status = 'confusion' THEN
          UPDATE public.battle_slots SET confused_turns = 2 + FLOOR(public._battle_next_rng_locked(p_battle_id) * 3)::INTEGER WHERE id = v_def.id;
        ELSIF v_inflict_status = 'sleep' THEN
          UPDATE public.battle_slots SET status = 'sleep', sleep_turns = 1 + FLOOR(public._battle_next_rng_locked(p_battle_id) * 3)::INTEGER WHERE id = v_def.id;
        ELSE
          UPDATE public.battle_slots SET status = v_inflict_status, toxic_counter = CASE WHEN v_inflict_status = 'toxic' THEN 1 ELSE 0 END WHERE id = v_def.id;
        END IF;

        PERFORM public._battle_append_event_locked(
          p_battle_id, v_battle.room_id, p_round, 'status_inflict', p_atk_side, v_def_side,
          v_move_disp, v_move_type, 0, NULL, FALSE, v_inflict_status,
          format('%s was afflicted with %s!', v_def.pokemon_name, v_inflict_status)
        );
        RETURN;
      END IF;
    END IF;

    PERFORM public._battle_append_event_locked(
      p_battle_id, v_battle.room_id, p_round, 'stat_change', p_atk_side, p_atk_side,
      v_move_disp, v_move_type, 0, NULL, FALSE, NULL,
      format('%s boosted its stats with %s!', v_atk.pokemon_name, v_move_disp)
    );
    RETURN;
  END IF;

  -- Damaging moves: Ability immunities/absorptions
  IF v_move_type <> 'typeless' AND (
    (v_def.ability_name = 'levitate' AND v_move_type = 'ground')
    OR (v_def.ability_name IN ('water-absorb','dry-skin','storm-drain') AND v_move_type = 'water')
    OR (v_def.ability_name IN ('volt-absorb','lightning-rod','motor-drive') AND v_move_type = 'electric')
    OR (v_def.ability_name = 'flash-fire' AND v_move_type = 'fire')
    OR (v_def.ability_name = 'sap-sipper' AND v_move_type = 'grass')
  ) THEN
    IF v_def.ability_name IN ('water-absorb','dry-skin','volt-absorb') THEN
      v_heal_amt := LEAST(v_def.max_hp - v_def.current_hp, GREATEST(1, FLOOR(v_def.max_hp * 0.25)::INTEGER));
      UPDATE public.battle_slots SET current_hp = current_hp + v_heal_amt WHERE id = v_def.id;
      PERFORM public._battle_append_event_locked(
        p_battle_id, v_battle.room_id, p_round, 'attack_immune', p_atk_side, v_def_side,
        v_move_disp, v_move_type, 0, 0, FALSE, NULL,
        format('%s''s %s absorbed %s (+%s HP)!', v_def.pokemon_name, v_def.ability_display_name, v_move_disp, v_heal_amt)
      );
    ELSIF v_def.ability_name = 'flash-fire' THEN
      UPDATE public.battle_slots SET flash_fire_boosted = TRUE WHERE id = v_def.id;
      PERFORM public._battle_append_event_locked(
        p_battle_id, v_battle.room_id, p_round, 'attack_immune', p_atk_side, v_def_side,
        v_move_disp, v_move_type, 0, 0, FALSE, NULL,
        format('%s''s Flash Fire absorbed %s and powered up!', v_def.pokemon_name, v_move_disp)
      );
    ELSE
      PERFORM public._battle_append_event_locked(
        p_battle_id, v_battle.room_id, p_round, 'attack_immune', p_atk_side, v_def_side,
        v_move_disp, v_move_type, 0, 0, FALSE, NULL,
        format('%s is immune due to %s!', v_def.pokemon_name, v_def.ability_display_name)
      );
    END IF;
    RETURN;
  END IF;

  -- Type matrix effectiveness
  v_type_mult := public._battle_type_mult(v_move_type, v_def.primary_type, v_def.secondary_type);
  IF v_type_mult = 0 THEN
    PERFORM public._battle_append_event_locked(
      p_battle_id, v_battle.room_id, p_round, 'attack_immune', p_atk_side, v_def_side,
      v_move_disp, v_move_type, 0, 0, FALSE, NULL,
      format('It doesn''t affect %s!', v_def.pokemon_name)
    );
    RETURN;
  END IF;

  -- Critical hit check
  IF v_def.ability_name IN ('battle-armor', 'shell-armor') THEN
    v_crit_chance := 0;
  ELSIF v_short_effect LIKE '%increased chance for a critical hit%' OR v_move_name IN ('stone-edge','slash','leaf-blade','night-slash','shadow-claw','cross-chop','cross-poison','psycho-cut','karate-chop') THEN
    v_crit_chance := 1.0 / 8.0;
  ELSE
    v_crit_chance := 1.0 / 24.0;
  END IF;
  v_is_crit := public._battle_next_rng_locked(p_battle_id) < v_crit_chance;

  -- Offensive & defensive stats with stages
  v_atk_stage := COALESCE((v_atk.stages ->> (CASE WHEN v_dmg_class = 'physical' THEN 'atk' ELSE 'spa' END))::INTEGER, 0);
  v_def_stage := COALESCE((v_def.stages ->> (CASE WHEN v_dmg_class = 'physical' THEN 'def' ELSE 'spd' END))::INTEGER, 0);
  IF v_is_crit THEN
    v_atk_stage := GREATEST(0, v_atk_stage);
    v_def_stage := LEAST(0, v_def_stage);
  END IF;

  v_atk_stat := (CASE WHEN v_dmg_class = 'physical' THEN v_atk.battle_atk ELSE v_atk.battle_spa END) * public._battle_stage_mult(v_atk_stage);
  v_def_stat := (CASE WHEN v_dmg_class = 'physical' THEN v_def.battle_def ELSE v_def.battle_spd END) * public._battle_stage_mult(v_def_stage);

  IF v_dmg_class = 'physical' AND v_atk.ability_name IN ('huge-power', 'pure-power') THEN v_atk_stat := v_atk_stat * 2.0; END IF;
  IF v_dmg_class = 'physical' AND v_atk.ability_name = 'hustle' THEN v_atk_stat := v_atk_stat * 1.5; END IF;
  IF v_dmg_class = 'physical' AND v_atk.ability_name = 'guts' AND v_atk.status IS NOT NULL THEN v_atk_stat := v_atk_stat * 1.5; END IF;
  IF v_dmg_class = 'physical' AND v_def.ability_name = 'marvel-scale' AND v_def.status IS NOT NULL THEN v_def_stat := v_def_stat * 1.5; END IF;

  v_weather_neg := (v_atk.ability_name IN ('cloud-nine','air-lock') OR v_def.ability_name IN ('cloud-nine','air-lock'));
  IF NOT v_weather_neg AND v_battle.weather = 'sun' AND v_dmg_class = 'special' AND v_atk.ability_name = 'solar-power' THEN
    v_atk_stat := v_atk_stat * 1.5;
  END IF;
  IF NOT v_weather_neg AND v_battle.weather = 'sandstorm' AND v_dmg_class = 'special' AND 'rock' IN (v_def.primary_type, COALESCE(v_def.secondary_type,'')) THEN
    v_def_stat := v_def_stat * 1.5;
  END IF;

  v_move_power := GREATEST(1, COALESCE(v_power, 50));
  IF v_atk.ability_name = 'technician' AND v_move_power <= 60 THEN v_move_power := v_move_power * 1.5; END IF;
  IF v_atk.ability_name = 'sheer-force' AND v_effect_chance IS NOT NULL THEN v_move_power := v_move_power * 1.3; END IF;
  IF v_atk.ability_name = 'water-bubble' AND v_move_type = 'water' THEN v_move_power := v_move_power * 2.0; END IF;
  IF v_atk.flash_fire_boosted AND v_move_type = 'fire' THEN v_move_power := v_move_power * 1.5; END IF;
  IF (
    (v_atk.ability_name = 'blaze' AND v_move_type = 'fire')
    OR (v_atk.ability_name = 'torrent' AND v_move_type = 'water')
    OR (v_atk.ability_name = 'overgrow' AND v_move_type = 'grass')
    OR (v_atk.ability_name = 'swarm' AND v_move_type = 'bug')
  ) AND v_atk.current_hp <= FLOOR(v_atk.max_hp / 3.0) THEN
    v_move_power := v_move_power * 1.5;
  END IF;

  v_base_dmg := FLOOR((22.0 * v_move_power * v_atk_stat) / GREATEST(1.0, v_def_stat) / 50.0 + 2.0);

  IF NOT v_weather_neg AND v_battle.weather = 'rain' THEN
    IF v_move_type = 'water' THEN v_mod := v_mod * 1.5; ELSIF v_move_type = 'fire' THEN v_mod := v_mod * 0.5; END IF;
  ELSIF NOT v_weather_neg AND v_battle.weather = 'sun' THEN
    IF v_move_type = 'fire' THEN v_mod := v_mod * 1.5; ELSIF v_move_type = 'water' THEN v_mod := v_mod * 0.5; END IF;
  END IF;

  IF v_is_crit THEN
    v_mod := v_mod * (CASE WHEN v_atk.ability_name = 'sniper' THEN 2.25 ELSE 1.5 END);
  END IF;

  v_roll := 0.85 + public._battle_next_rng_locked(p_battle_id) * 0.15;
  v_mod := v_mod * v_roll;

  -- STAB
  IF v_move_type <> 'typeless' AND v_move_type IN (v_atk.primary_type, COALESCE(v_atk.secondary_type,'')) THEN
    v_mod := v_mod * (CASE WHEN v_atk.ability_name = 'adaptability' THEN 2.0 ELSE 1.5 END);
  END IF;

  v_mod := v_mod * v_type_mult;
  IF v_atk.ability_name = 'tinted-lens' AND v_type_mult < 1.0 THEN v_mod := v_mod * 2.0; END IF;
  IF v_dmg_class = 'physical' AND v_atk.status = 'burn' AND v_atk.ability_name <> 'guts' THEN v_mod := v_mod * 0.5; END IF;
  IF v_def.ability_name = 'thick-fat' AND v_move_type IN ('fire','ice') THEN v_mod := v_mod * 0.5; END IF;
  IF v_def.ability_name = 'water-bubble' AND v_move_type = 'fire' THEN v_mod := v_mod * 0.5; END IF;
  IF v_def.ability_name = 'dry-skin' AND v_move_type = 'fire' THEN v_mod := v_mod * 1.25; END IF;
  IF v_def.ability_name IN ('filter','solid-rock','prism-armor') AND v_type_mult > 1.0 THEN v_mod := v_mod * 0.75; END IF;
  IF v_def.ability_name IN ('multiscale','shadow-shield') AND v_def.current_hp = v_def.max_hp THEN v_mod := v_mod * 0.5; END IF;

  v_final_dmg := GREATEST(1, FLOOR(v_base_dmg * v_mod)::INTEGER);
  IF v_def.ability_name = 'sturdy' AND v_def.current_hp = v_def.max_hp AND v_final_dmg >= v_def.current_hp THEN
    v_final_dmg := GREATEST(0, v_def.current_hp - 1);
    v_sturdy := TRUE;
  END IF;

  v_dealt := LEAST(v_def.current_hp, v_final_dmg);
  UPDATE public.battle_slots
  SET current_hp = GREATEST(0, current_hp - v_dealt),
      damage_taken = damage_taken + v_dealt,
      fainted = (current_hp - v_dealt <= 0)
  WHERE id = v_def.id
  RETURNING current_hp INTO v_new_hp;

  UPDATE public.battle_slots
  SET damage_dealt = damage_dealt + v_dealt,
      successful_moves = successful_moves + 1,
      critical_hits = critical_hits + (CASE WHEN v_is_crit THEN 1 ELSE 0 END),
      kos = kos + (CASE WHEN v_new_hp <= 0 THEN 1 ELSE 0 END)
  WHERE id = v_atk.id;

  v_eff_text := CASE
    WHEN v_type_mult >= 4 THEN ' It''s doubly super effective!'
    WHEN v_type_mult >= 2 THEN ' It''s super effective!'
    WHEN v_type_mult <= 0.25 THEN ' It''s barely effective...'
    WHEN v_type_mult < 1 THEN ' It''s not very effective...'
    ELSE ''
  END;

  PERFORM public._battle_append_event_locked(
    p_battle_id, v_battle.room_id, p_round, 'attack_hit', p_atk_side, v_def_side,
    v_move_disp, v_move_type, v_dealt, v_type_mult::numeric, v_is_crit, NULL,
    trim(format('%s dealt %s dmg to %s!%s%s%s',
      v_move_disp, v_dealt, v_def.pokemon_name,
      CASE WHEN v_is_crit THEN ' Critical hit!' ELSE '' END,
      v_eff_text,
      CASE WHEN v_sturdy THEN format(' %s endured with Sturdy!', v_def.pokemon_name) ELSE '' END
    ))
  );

  -- Drain / Recoil / Struggle
  IF (v_short_effect LIKE '%drains%' OR v_move_name IN ('giga-drain','drain-punch','leech-life','horn-leech','bitter-blade')) AND v_dealt > 0 THEN
    v_heal_amt := LEAST(v_atk.max_hp - v_atk.current_hp, GREATEST(1, FLOOR(v_dealt * 0.5)::INTEGER));
    IF v_heal_amt > 0 THEN
      UPDATE public.battle_slots SET current_hp = LEAST(max_hp, current_hp + v_heal_amt) WHERE id = v_atk.id;
      PERFORM public._battle_append_event_locked(
        p_battle_id, v_battle.room_id, p_round, 'heal', p_atk_side, p_atk_side,
        v_move_disp, v_move_type, 0, NULL, FALSE, NULL,
        format('%s drained %s HP!', v_atk.pokemon_name, v_heal_amt)
      );
    END IF;
  END IF;

  IF v_move_name = 'struggle' OR v_short_effect LIKE '%recoil%' OR v_move_name IN ('flare-blitz','brave-bird','double-edge','wood-hammer','wild-charge','head-smash') THEN
    v_recoil := CASE WHEN v_move_name = 'struggle' THEN GREATEST(1, FLOOR(v_atk.max_hp * 0.25)::INTEGER)
                     ELSE GREATEST(1, FLOOR(v_dealt * 0.33)::INTEGER) END;
    UPDATE public.battle_slots
    SET current_hp = GREATEST(0, current_hp - LEAST(current_hp, v_recoil)),
        damage_taken = damage_taken + LEAST(current_hp, v_recoil),
        fainted = (current_hp - LEAST(current_hp, v_recoil) <= 0)
    WHERE id = v_atk.id;
    PERFORM public._battle_append_event_locked(
      p_battle_id, v_battle.room_id, p_round, 'recoil', p_atk_side, p_atk_side,
      v_move_disp, v_move_type, v_recoil, NULL, FALSE, NULL,
      format('%s was hit by recoil (-%s HP)!', v_atk.pokemon_name, v_recoil)
    );
  END IF;

  -- Secondary status chance if defender survived
  IF v_new_hp > 0 AND v_atk.ability_name <> 'sheer-force' AND v_def.ability_name <> 'shield-dust' AND v_def.status IS NULL THEN
    v_sec_status := CASE
      WHEN v_short_effect LIKE '%chance to burn%' THEN 'burn'
      WHEN v_short_effect LIKE '%chance to paralyze%' THEN 'paralysis'
      WHEN v_short_effect LIKE '%chance to badly poison%' THEN 'toxic'
      WHEN v_short_effect LIKE '%chance to poison%' THEN 'poison'
      WHEN v_short_effect LIKE '%chance to freeze%' THEN 'freeze'
      ELSE NULL
    END;
    v_sec_chance := COALESCE(v_effect_chance, 0) * (CASE WHEN v_atk.ability_name = 'serene-grace' THEN 2 ELSE 1 END);
    IF v_sec_status IS NOT NULL AND v_sec_chance > 0 AND public._battle_next_rng_locked(p_battle_id) < (LEAST(100, v_sec_chance) / 100.0) THEN
      IF NOT (v_sec_status = 'burn' AND 'fire' IN (v_def.primary_type, COALESCE(v_def.secondary_type,'')))
         AND NOT (v_sec_status IN ('poison','toxic') AND (v_def.primary_type IN ('poison','steel') OR COALESCE(v_def.secondary_type,'') IN ('poison','steel')))
         AND NOT (v_sec_status = 'paralysis' AND 'electric' IN (v_def.primary_type, COALESCE(v_def.secondary_type,'')))
         AND NOT (v_sec_status = 'freeze' AND 'ice' IN (v_def.primary_type, COALESCE(v_def.secondary_type,''))) THEN
        UPDATE public.battle_slots SET status = v_sec_status WHERE id = v_def.id;
        PERFORM public._battle_append_event_locked(
          p_battle_id, v_battle.room_id, p_round, 'status_inflict', p_atk_side, v_def_side,
          v_move_disp, v_move_type, 0, NULL, FALSE, v_sec_status,
          format('%s was afflicted with %s!', v_def.pokemon_name, v_sec_status)
        );
      END IF;
    END IF;
  END IF;

  -- Knockout handling
  IF v_new_hp <= 0 THEN
    PERFORM public._battle_append_event_locked(
      p_battle_id, v_battle.room_id, p_round, 'faint', p_atk_side, v_def_side,
      NULL, NULL, 0, NULL, FALSE, NULL,
      format('%s fainted!', v_def.pokemon_name)
    );
    IF v_atk.ability_name = 'moxie' THEN
      UPDATE public.battle_slots
      SET stages = jsonb_set(stages, '{atk}', to_jsonb(LEAST(6, COALESCE((stages ->> 'atk')::INTEGER, 0) + 1)))
      WHERE id = v_atk.id AND NOT fainted;
    END IF;
  END IF;
END;
$$;

-- -----------------------------------------------------------------------------
-- 11. Round Resolution Engine (Atomic Inside Locked Transaction)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._resolve_battle_round_locked(p_battle_id UUID)
RETURNS public.battle_matches
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_battle public.battle_matches;
  v_act_a public.battle_turn_actions;
  v_act_b public.battle_turn_actions;
  v_slot_a public.battle_slots;
  v_slot_b public.battle_slots;
  v_mv_a JSONB;
  v_mv_b JSONB;
  v_prio_a INTEGER := 0;
  v_prio_b INTEGER := 0;
  v_spe_a DOUBLE PRECISION := 0;
  v_spe_b DOUBLE PRECISION := 0;
  v_a_first BOOLEAN := TRUE;
  v_rem_a INTEGER := 0;
  v_rem_b INTEGER := 0;
  v_fainted_a BOOLEAN := FALSE;
  v_fainted_b BOOLEAN := FALSE;
  v_forced UUID[] := '{}'::uuid[];
  v_winner_side TEXT;
  v_winner_id UUID;
  v_mon public.battle_slots;
  v_chip INTEGER;
  v_top_move JSONB;
  v_mvp JSONB;
  v_report JSONB;
  v_duration INTEGER;
BEGIN
  SELECT * INTO v_battle FROM public.battle_matches WHERE id = p_battle_id FOR UPDATE;

  SELECT * INTO v_act_a FROM public.battle_turn_actions
  WHERE battle_id = p_battle_id AND round_number = v_battle.current_round AND side = 'A' AND NOT resolved;
  SELECT * INTO v_act_b FROM public.battle_turn_actions
  WHERE battle_id = p_battle_id AND round_number = v_battle.current_round AND side = 'B' AND NOT resolved;

  IF v_act_a.id IS NULL OR v_act_b.id IS NULL THEN
    RETURN v_battle;
  END IF;

  -- Mark actions resolved atomically
  UPDATE public.battle_turn_actions
  SET resolved = TRUE
  WHERE id IN (v_act_a.id, v_act_b.id);

  -- 1. Execute Switch actions before moves
  IF v_act_a.action_type = 'switch' THEN
    UPDATE public.battle_slots SET stages = '{"atk":0,"def":0,"spa":0,"spd":0,"spe":0}'::jsonb, flinched = FALSE, flash_fire_boosted = FALSE
    WHERE battle_id = p_battle_id AND side = 'A' AND slot_number = v_battle.team_a_active_slot;
    UPDATE public.battle_matches SET team_a_active_slot = v_act_a.target_slot_number WHERE id = p_battle_id;
    PERFORM public._battle_append_event_locked(
      p_battle_id, v_battle.room_id, v_battle.current_round, 'switch_in', 'A', NULL, NULL, NULL, 0, NULL, FALSE, NULL,
      format('Team A switched in %s!', (SELECT pokemon_name FROM public.battle_slots WHERE battle_id = p_battle_id AND side = 'A' AND slot_number = v_act_a.target_slot_number))
    );
    PERFORM public._battle_entry_ability_locked(p_battle_id, v_battle.current_round, 'A');
  END IF;

  IF v_act_b.action_type = 'switch' THEN
    UPDATE public.battle_slots SET stages = '{"atk":0,"def":0,"spa":0,"spd":0,"spe":0}'::jsonb, flinched = FALSE, flash_fire_boosted = FALSE
    WHERE battle_id = p_battle_id AND side = 'B' AND slot_number = v_battle.team_b_active_slot;
    UPDATE public.battle_matches SET team_b_active_slot = v_act_b.target_slot_number WHERE id = p_battle_id;
    PERFORM public._battle_append_event_locked(
      p_battle_id, v_battle.room_id, v_battle.current_round, 'switch_in', 'B', NULL, NULL, NULL, 0, NULL, FALSE, NULL,
      format('Team B switched in %s!', (SELECT pokemon_name FROM public.battle_slots WHERE battle_id = p_battle_id AND side = 'B' AND slot_number = v_act_b.target_slot_number))
    );
    PERFORM public._battle_entry_ability_locked(p_battle_id, v_battle.current_round, 'B');
  END IF;

  SELECT * INTO v_battle FROM public.battle_matches WHERE id = p_battle_id;

  -- 2. Execute Moves ordered by Priority -> Effective Speed -> Seeded Tie-break
  IF v_act_a.action_type = 'move' AND v_act_b.action_type = 'move' THEN
    SELECT * INTO v_slot_a FROM public.battle_slots WHERE battle_id = p_battle_id AND side = 'A' AND slot_number = v_battle.team_a_active_slot;
    SELECT * INTO v_slot_b FROM public.battle_slots WHERE battle_id = p_battle_id AND side = 'B' AND slot_number = v_battle.team_b_active_slot;

    IF v_act_a.move_index >= 0 AND v_act_a.move_index < jsonb_array_length(v_slot_a.moves) THEN
      v_mv_a := v_slot_a.moves -> v_act_a.move_index;
      v_prio_a := COALESCE((v_mv_a ->> 'priority')::INTEGER, 0);
    END IF;
    IF v_act_b.move_index >= 0 AND v_act_b.move_index < jsonb_array_length(v_slot_b.moves) THEN
      v_mv_b := v_slot_b.moves -> v_act_b.move_index;
      v_prio_b := COALESCE((v_mv_b ->> 'priority')::INTEGER, 0);
    END IF;

    v_spe_a := v_slot_a.battle_spe * public._battle_stage_mult(COALESCE((v_slot_a.stages ->> 'spe')::INTEGER, 0))
      * (CASE WHEN v_slot_a.status = 'paralysis' THEN 0.5 ELSE 1.0 END)
      * (CASE WHEN (v_battle.weather = 'rain' AND v_slot_a.ability_name = 'swift-swim')
                OR (v_battle.weather = 'sun' AND v_slot_a.ability_name = 'chlorophyll')
                OR (v_battle.weather = 'sandstorm' AND v_slot_a.ability_name = 'sand-rush')
                OR (v_battle.weather = 'hail' AND v_slot_a.ability_name = 'slush-rush') THEN 2.0 ELSE 1.0 END);

    v_spe_b := v_slot_b.battle_spe * public._battle_stage_mult(COALESCE((v_slot_b.stages ->> 'spe')::INTEGER, 0))
      * (CASE WHEN v_slot_b.status = 'paralysis' THEN 0.5 ELSE 1.0 END)
      * (CASE WHEN (v_battle.weather = 'rain' AND v_slot_b.ability_name = 'swift-swim')
                OR (v_battle.weather = 'sun' AND v_slot_b.ability_name = 'chlorophyll')
                OR (v_battle.weather = 'sandstorm' AND v_slot_b.ability_name = 'sand-rush')
                OR (v_battle.weather = 'hail' AND v_slot_b.ability_name = 'slush-rush') THEN 2.0 ELSE 1.0 END);

    IF v_prio_a <> v_prio_b THEN
      v_a_first := v_prio_a > v_prio_b;
    ELSIF v_spe_a <> v_spe_b THEN
      v_a_first := v_spe_a > v_spe_b;
    ELSE
      v_a_first := public._battle_next_rng_locked(p_battle_id) < 0.5;
    END IF;

    IF v_a_first THEN
      PERFORM public._battle_execute_move_action_locked(p_battle_id, v_battle.current_round, 'A', COALESCE(v_act_a.move_index, 0));
      PERFORM public._battle_execute_move_action_locked(p_battle_id, v_battle.current_round, 'B', COALESCE(v_act_b.move_index, 0));
    ELSE
      PERFORM public._battle_execute_move_action_locked(p_battle_id, v_battle.current_round, 'B', COALESCE(v_act_b.move_index, 0));
      PERFORM public._battle_execute_move_action_locked(p_battle_id, v_battle.current_round, 'A', COALESCE(v_act_a.move_index, 0));
    END IF;
  ELSIF v_act_a.action_type = 'move' THEN
    PERFORM public._battle_execute_move_action_locked(p_battle_id, v_battle.current_round, 'A', COALESCE(v_act_a.move_index, 0));
  ELSIF v_act_b.action_type = 'move' THEN
    PERFORM public._battle_execute_move_action_locked(p_battle_id, v_battle.current_round, 'B', COALESCE(v_act_b.move_index, 0));
  END IF;

  -- 3. End-of-Turn Weather / Burn / Poison / Toxic / Speed Boost
  SELECT * INTO v_battle FROM public.battle_matches WHERE id = p_battle_id;
  FOR v_mon IN
    SELECT * FROM public.battle_slots
    WHERE battle_id = p_battle_id
      AND ((side = 'A' AND slot_number = v_battle.team_a_active_slot)
        OR (side = 'B' AND slot_number = v_battle.team_b_active_slot))
      AND NOT fainted
    FOR UPDATE
  LOOP
    IF v_mon.ability_name <> 'magic-guard' AND v_mon.status IN ('burn', 'poison', 'toxic') THEN
      v_chip := CASE
        WHEN v_mon.status = 'burn' THEN GREATEST(1, FLOOR(v_mon.max_hp / 16.0)::INTEGER)
        WHEN v_mon.status = 'poison' THEN GREATEST(1, FLOOR(v_mon.max_hp / 8.0)::INTEGER)
        ELSE GREATEST(1, FLOOR(v_mon.max_hp * GREATEST(1, v_mon.toxic_counter + 1) / 16.0)::INTEGER)
      END;
      v_chip := LEAST(v_mon.current_hp, v_chip);
      UPDATE public.battle_slots
      SET current_hp = current_hp - v_chip,
          damage_taken = damage_taken + v_chip,
          toxic_counter = CASE WHEN status = 'toxic' THEN toxic_counter + 1 ELSE 0 END,
          fainted = (current_hp - v_chip <= 0)
      WHERE id = v_mon.id;

      PERFORM public._battle_append_event_locked(
        p_battle_id, v_battle.room_id, v_battle.current_round, 'status_damage', v_mon.side, v_mon.side,
        NULL, NULL, v_chip, NULL, FALSE, v_mon.status,
        format('%s took %s %s damage!', v_mon.pokemon_name, v_chip, v_mon.status)
      );
      IF v_mon.current_hp - v_chip <= 0 THEN
        PERFORM public._battle_append_event_locked(
          p_battle_id, v_battle.room_id, v_battle.current_round, 'faint', v_mon.side, v_mon.side,
          NULL, NULL, 0, NULL, FALSE, NULL, format('%s fainted!', v_mon.pokemon_name)
        );
        CONTINUE;
      END IF;
    END IF;

    IF v_mon.ability_name = 'speed-boost' THEN
      UPDATE public.battle_slots
      SET stages = jsonb_set(stages, '{spe}', to_jsonb(LEAST(6, COALESCE((stages ->> 'spe')::INTEGER, 0) + 1)))
      WHERE id = v_mon.id;
    END IF;
  END LOOP;

  -- Weather duration tick
  IF v_battle.weather IS NOT NULL AND v_battle.weather_turns > 0 THEN
    UPDATE public.battle_matches
    SET weather_turns = weather_turns - 1,
        weather = CASE WHEN weather_turns - 1 <= 0 THEN NULL ELSE weather END
    WHERE id = p_battle_id;
  END IF;

  -- 4. Check Win Condition or Forced Switch
  SELECT COUNT(*) FILTER (WHERE side = 'A' AND NOT fainted)::INTEGER,
         COUNT(*) FILTER (WHERE side = 'B' AND NOT fainted)::INTEGER
  INTO v_rem_a, v_rem_b
  FROM public.battle_slots
  WHERE battle_id = p_battle_id;

  IF v_rem_a = 0 OR v_rem_b = 0 THEN
    v_winner_side := CASE WHEN v_rem_a > v_rem_b THEN 'A' ELSE 'B' END;
    v_winner_id := CASE WHEN v_winner_side = 'A' THEN v_battle.team_a_player_id ELSE v_battle.team_b_player_id END;
    v_duration := GREATEST(1, EXTRACT(EPOCH FROM (clock_timestamp() - COALESCE(v_battle.started_at, v_battle.created_at)))::INTEGER);

    SELECT jsonb_build_object(
      'pokemonName', pokemon_name, 'pokemonId', pokemon_id, 'side', side, 'kos', kos, 'damageDealt', damage_dealt
    ) INTO v_mvp
    FROM public.battle_slots WHERE battle_id = p_battle_id
    ORDER BY (kos * 150 + damage_dealt) DESC LIMIT 1;

    SELECT jsonb_build_object('moveName', move_name, 'damage', damage, 'actorSide', actor_side)
    INTO v_top_move
    FROM public.battle_events WHERE battle_id = p_battle_id AND event_type = 'attack_hit'
    ORDER BY damage DESC LIMIT 1;

    v_report := jsonb_build_object(
      'seed', v_battle.battle_seed,
      'winnerSide', v_winner_side,
      'winnerPlayerId', v_winner_id,
      'totalRounds', v_battle.current_round,
      'durationSeconds', v_duration,
      'teamARemaining', v_rem_a,
      'teamBRemaining', v_rem_b,
      'mvpPokemon', v_mvp,
      'mostDamagingMove', v_top_move
    );

    UPDATE public.battle_matches
    SET status = 'completed',
        phase = 'completed',
        winner_side = v_winner_side,
        winner_player_id = v_winner_id,
        team_a_remaining = v_rem_a,
        team_b_remaining = v_rem_b,
        total_turns = v_battle.current_round,
        forced_switch_players = '{}'::uuid[],
        final_report = v_report,
        completed_at = clock_timestamp()
    WHERE id = p_battle_id
    RETURNING * INTO v_battle;

    PERFORM public._battle_append_event_locked(
      p_battle_id, v_battle.room_id, v_battle.current_round, 'battle_end', v_winner_side, NULL,
      NULL, NULL, 0, NULL, FALSE, NULL,
      format('Team %s wins the 6v6 battle with %s Pokémon remaining!', v_winner_side, GREATEST(v_rem_a, v_rem_b))
    );
    RETURN v_battle;
  END IF;

  SELECT fainted INTO v_fainted_a FROM public.battle_slots
  WHERE battle_id = p_battle_id AND side = 'A' AND slot_number = v_battle.team_a_active_slot;
  SELECT fainted INTO v_fainted_b FROM public.battle_slots
  WHERE battle_id = p_battle_id AND side = 'B' AND slot_number = v_battle.team_b_active_slot;

  IF COALESCE(v_fainted_a, FALSE) THEN
    v_forced := array_append(v_forced, v_battle.team_a_player_id);
  END IF;
  IF COALESCE(v_fainted_b, FALSE) THEN
    v_forced := array_append(v_forced, v_battle.team_b_player_id);
  END IF;

  IF array_length(v_forced, 1) > 0 THEN
    UPDATE public.battle_matches
    SET phase = 'forced_switch',
        team_a_remaining = v_rem_a,
        team_b_remaining = v_rem_b,
        forced_switch_players = v_forced,
        total_turns = v_battle.current_round
    WHERE id = p_battle_id
    RETURNING * INTO v_battle;
  ELSE
    UPDATE public.battle_matches
    SET phase = 'battle',
        current_round = v_battle.current_round + 1,
        team_a_remaining = v_rem_a,
        team_b_remaining = v_rem_b,
        total_turns = v_battle.current_round
    WHERE id = p_battle_id
    RETURNING * INTO v_battle;
  END IF;

  RETURN v_battle;
END;
$$;

-- -----------------------------------------------------------------------------
-- 12. Submit Combat Action / Forced Switch RPC (Server-Validated & Idempotent)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.submit_battle_action(
  p_room_id UUID,
  p_battle_id UUID,
  p_round_number INTEGER,
  p_action_type TEXT,
  p_move_index INTEGER DEFAULT NULL,
  p_switch_slot_number INTEGER DEFAULT NULL,
  p_client_request_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_battle public.battle_matches;
  v_side TEXT;
  v_active_slot public.battle_slots;
  v_target_slot public.battle_slots;
  v_existing public.battle_turn_actions;
  v_opp_submitted BOOLEAN := FALSE;
  v_remaining_forced UUID[] := '{}'::uuid[];
  v_a_spe INTEGER;
  v_b_spe INTEGER;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[UNAUTHENTICATED] Authentication required';
  END IF;

  SELECT * INTO v_battle FROM public.battle_matches
  WHERE id = p_battle_id AND room_id = p_room_id FOR UPDATE;

  IF v_battle.id IS NULL THEN
    RAISE EXCEPTION '[BATTLE_NOT_FOUND] Battle match not found';
  END IF;
  IF v_uid <> v_battle.team_a_player_id AND v_uid <> v_battle.team_b_player_id THEN
    RAISE EXCEPTION '[FORBIDDEN] Only active battle participants may submit actions';
  END IF;

  -- Idempotency guard
  IF p_client_request_id IS NOT NULL THEN
    SELECT * INTO v_existing FROM public.battle_turn_actions
    WHERE battle_id = v_battle.id AND player_id = v_uid AND client_request_id = p_client_request_id;
    IF v_existing.id IS NOT NULL THEN
      RETURN jsonb_build_object('battle_match', row_to_json(v_battle), 'idempotent', TRUE);
    END IF;
  END IF;

  IF v_battle.phase = 'completed' OR v_battle.status = 'completed' THEN
    RAISE EXCEPTION '[BATTLE_COMPLETED] Battle has already ended';
  END IF;

  IF v_battle.current_round <> p_round_number THEN
    RAISE EXCEPTION '[STALE_ROUND] Round % is no longer active (current round %)', p_round_number, v_battle.current_round;
  END IF;

  v_side := CASE WHEN v_uid = v_battle.team_a_player_id THEN 'A' ELSE 'B' END;

  -- Handle Forced Switch after KO
  IF v_battle.phase = 'forced_switch' THEN
    IF p_action_type <> 'forced_switch' THEN
      RAISE EXCEPTION '[FORCED_SWITCH_REQUIRED] A fainted Pokémon must be replaced first';
    END IF;
    IF NOT (v_uid = ANY(v_battle.forced_switch_players)) THEN
      RAISE EXCEPTION '[WAIT_FOR_OPPONENT] Waiting for opponent to replace their fainted Pokémon';
    END IF;

    SELECT * INTO v_target_slot FROM public.battle_slots
    WHERE battle_id = v_battle.id AND side = v_side AND slot_number = p_switch_slot_number;

    IF v_target_slot.id IS NULL OR v_target_slot.fainted OR v_target_slot.current_hp <= 0 THEN
      RAISE EXCEPTION '[INVALID_SWITCH] Cannot switch to a fainted or missing Pokémon';
    END IF;

    INSERT INTO public.battle_turn_actions (
      battle_id, room_id, round_number, player_id, side, action_type, target_slot_number, client_request_id, resolved
    ) VALUES (
      v_battle.id, p_room_id, p_round_number, v_uid, v_side, 'forced_switch', p_switch_slot_number, p_client_request_id, TRUE
    );

    UPDATE public.battle_matches
    SET
      team_a_active_slot = CASE WHEN v_side = 'A' THEN p_switch_slot_number ELSE team_a_active_slot END,
      team_b_active_slot = CASE WHEN v_side = 'B' THEN p_switch_slot_number ELSE team_b_active_slot END,
      forced_switch_players = array_remove(forced_switch_players, v_uid)
    WHERE id = v_battle.id
    RETURNING * INTO v_battle;

    PERFORM public._battle_append_event_locked(
      v_battle.id, p_room_id, p_round_number, 'switch_in', v_side, NULL,
      NULL, NULL, 0, NULL, FALSE, NULL,
      format('Team %s sent out %s!', v_side, v_target_slot.pokemon_name)
    );
    PERFORM public._battle_entry_ability_locked(v_battle.id, p_round_number, v_side);

    IF COALESCE(array_length(v_battle.forced_switch_players, 1), 0) = 0 THEN
      UPDATE public.battle_matches
      SET phase = 'battle', current_round = current_round + 1
      WHERE id = v_battle.id
      RETURNING * INTO v_battle;
    END IF;

    RETURN jsonb_build_object('battle_match', row_to_json(v_battle));
  END IF;

  -- Normal Battle Round ('move' or 'switch')
  IF v_battle.phase <> 'battle' THEN
    RAISE EXCEPTION '[INVALID_PHASE] Battle is currently in phase "%"', v_battle.phase;
  END IF;

  IF p_action_type NOT IN ('move', 'switch') THEN
    RAISE EXCEPTION '[INVALID_ACTION] Action must be move or switch';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.battle_turn_actions
    WHERE battle_id = v_battle.id AND round_number = p_round_number AND player_id = v_uid AND action_type IN ('move','switch')
  ) THEN
    RAISE EXCEPTION '[DUPLICATE_ACTION] You have already locked your action for Round %', p_round_number;
  END IF;

  SELECT * INTO v_active_slot FROM public.battle_slots
  WHERE battle_id = v_battle.id AND side = v_side
    AND slot_number = (CASE WHEN v_side = 'A' THEN v_battle.team_a_active_slot ELSE v_battle.team_b_active_slot END);

  IF v_active_slot.id IS NULL OR v_active_slot.fainted THEN
    RAISE EXCEPTION '[ACTIVE_FAINTED] Active Pokémon cannot act while fainted';
  END IF;

  IF p_action_type = 'switch' THEN
    IF p_switch_slot_number = v_active_slot.slot_number THEN
      RAISE EXCEPTION '[ALREADY_ACTIVE] That Pokémon is already on the field';
    END IF;
    SELECT * INTO v_target_slot FROM public.battle_slots
    WHERE battle_id = v_battle.id AND side = v_side AND slot_number = p_switch_slot_number;
    IF v_target_slot.id IS NULL OR v_target_slot.fainted OR v_target_slot.current_hp <= 0 THEN
      RAISE EXCEPTION '[INVALID_SWITCH] Cannot switch to a fainted Pokémon';
    END IF;
  ELSE
    IF p_move_index IS NULL OR p_move_index < -1 OR p_move_index >= jsonb_array_length(v_active_slot.moves) THEN
      RAISE EXCEPTION '[INVALID_MOVE] Move index out of bounds for this Pokémon';
    END IF;
    IF p_move_index >= 0 AND COALESCE(((v_active_slot.moves -> p_move_index) ->> 'pp')::INTEGER, 0) <= 0 THEN
      RAISE EXCEPTION '[NO_PP] Selected move has 0 PP remaining';
    END IF;
  END IF;

  INSERT INTO public.battle_turn_actions (
    battle_id, room_id, round_number, player_id, side, action_type, move_index, target_slot_number, client_request_id
  ) VALUES (
    v_battle.id, p_room_id, p_round_number, v_uid, v_side, p_action_type, p_move_index, p_switch_slot_number, p_client_request_id
  );

  SELECT EXISTS (
    SELECT 1 FROM public.battle_turn_actions
    WHERE battle_id = v_battle.id AND round_number = p_round_number
      AND player_id <> v_uid AND action_type IN ('move','switch') AND NOT resolved
  ) INTO v_opp_submitted;

  IF v_opp_submitted THEN
    v_battle := public._resolve_battle_round_locked(v_battle.id);
  END IF;

  RETURN jsonb_build_object('battle_match', row_to_json(v_battle), 'round_resolved', v_opp_submitted);
END;
$$;

-- -----------------------------------------------------------------------------
-- 13. Role-Filtered Interactive Battle State RPC
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_interactive_battle_state(
  p_room_id UUID,
  p_battle_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_battle public.battle_matches;
  v_slots JSONB := '[]'::jsonb;
  v_events JSONB := '[]'::jsonb;
  v_history JSONB := '[]'::jsonb;
  v_my_action public.battle_turn_actions;
  v_opp_submitted BOOLEAN := FALSE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[UNAUTHENTICATED] Authentication required';
  END IF;
  IF NOT public.is_active_room_member(p_room_id, v_uid) THEN
    RAISE EXCEPTION '[NOT_ROOM_MEMBER] Only active room members may view this battle';
  END IF;

  IF p_battle_id IS NOT NULL THEN
    SELECT * INTO v_battle FROM public.battle_matches WHERE id = p_battle_id AND room_id = p_room_id;
  ELSE
    SELECT * INTO v_battle FROM public.battle_matches WHERE room_id = p_room_id AND status <> 'archived'
    ORDER BY created_at DESC LIMIT 1;
    IF v_battle.id IS NULL THEN
      SELECT * INTO v_battle FROM public.battle_matches WHERE room_id = p_room_id
      ORDER BY battle_number DESC, created_at DESC LIMIT 1;
    END IF;
  END IF;

  IF v_battle.id IS NULL THEN
    RETURN jsonb_build_object('battle_match', NULL, 'slots', '[]'::jsonb, 'events', '[]'::jsonb, 'history', '[]'::jsonb, 'server_time', clock_timestamp());
  END IF;

  IF v_uid <> v_battle.team_a_player_id AND v_uid <> v_battle.team_b_player_id THEN
    RAISE EXCEPTION '[FORBIDDEN] Only the two participants can view this battle';
  END IF;

  SELECT COALESCE(jsonb_agg(row_to_json(s) ORDER BY s.side, s.slot_number ASC), '[]'::jsonb)
  INTO v_slots
  FROM public.battle_slots s WHERE s.battle_id = v_battle.id;

  SELECT COALESCE(jsonb_agg(row_to_json(e) ORDER BY e.seq ASC), '[]'::jsonb)
  INTO v_events
  FROM public.battle_events e WHERE e.battle_id = v_battle.id;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', bm.id, 'battle_number', bm.battle_number, 'mode', bm.mode,
      'winner_side', bm.winner_side, 'winner_player_id', bm.winner_player_id,
      'team_a_remaining', bm.team_a_remaining, 'team_b_remaining', bm.team_b_remaining,
      'total_turns', bm.total_turns, 'completed_at', bm.completed_at, 'final_report', bm.final_report
    ) ORDER BY bm.battle_number DESC
  ), '[]'::jsonb)
  INTO v_history
  FROM public.battle_matches bm
  WHERE bm.room_id = p_room_id AND bm.final_report IS NOT NULL;

  SELECT * INTO v_my_action FROM public.battle_turn_actions
  WHERE battle_id = v_battle.id AND round_number = v_battle.current_round
    AND player_id = v_uid AND NOT resolved
  LIMIT 1;

  SELECT EXISTS (
    SELECT 1 FROM public.battle_turn_actions
    WHERE battle_id = v_battle.id AND round_number = v_battle.current_round
      AND player_id <> v_uid AND NOT resolved
  ) INTO v_opp_submitted;

  RETURN jsonb_build_object(
    'battle_match', row_to_json(v_battle),
    'slots', v_slots,
    'events', v_events,
    'history', v_history,
    'my_action', CASE WHEN v_my_action.id IS NOT NULL THEN row_to_json(v_my_action) ELSE NULL END,
    'opponent_submitted', v_opp_submitted,
    'server_time', clock_timestamp()
  );
END;
$$;

-- -----------------------------------------------------------------------------
-- 14. RLS Policies, Function Grants & Realtime Publication
-- -----------------------------------------------------------------------------
ALTER TABLE public.battle_slots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.battle_turn_actions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.battle_events ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.battle_slots, public.battle_turn_actions, public.battle_events TO authenticated;

REVOKE ALL ON FUNCTION
  public._battle_next_rng_locked(UUID),
  public._battle_append_event_locked(UUID, UUID, INTEGER, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, NUMERIC, BOOLEAN, TEXT, TEXT),
  public._battle_populate_slots_locked(UUID, UUID, UUID, TEXT, JSONB),
  public._battle_entry_ability_locked(UUID, INTEGER, TEXT),
  public._battle_execute_move_action_locked(UUID, INTEGER, TEXT, INTEGER),
  public._resolve_battle_round_locked(UUID),
  public.initialize_interactive_battle(UUID, BOOLEAN, UUID),
  public.advance_battle_to_lead_selection(UUID, UUID),
  public.select_battle_lead(UUID, UUID, INTEGER, UUID),
  public.submit_battle_action(UUID, UUID, INTEGER, TEXT, INTEGER, INTEGER, UUID),
  public.get_interactive_battle_state(UUID, UUID)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
  public.initialize_interactive_battle(UUID, BOOLEAN, UUID),
  public.advance_battle_to_lead_selection(UUID, UUID),
  public.select_battle_lead(UUID, UUID, INTEGER, UUID),
  public.submit_battle_action(UUID, UUID, INTEGER, TEXT, INTEGER, INTEGER, UUID),
  public.get_interactive_battle_state(UUID, UUID)
TO authenticated;

DROP POLICY IF EXISTS "Battle slots readable by participants" ON public.battle_slots;
CREATE POLICY "Battle slots readable by participants"
  ON public.battle_slots FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.battle_matches bm
      WHERE bm.id = battle_id
        AND (bm.team_a_player_id = auth.uid() OR bm.team_b_player_id = auth.uid())
    )
  );

DROP POLICY IF EXISTS "Battle turn actions secret until resolved" ON public.battle_turn_actions;
CREATE POLICY "Battle turn actions secret until resolved"
  ON public.battle_turn_actions FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.battle_matches bm
      WHERE bm.id = battle_id
        AND (bm.team_a_player_id = auth.uid() OR bm.team_b_player_id = auth.uid())
    )
    AND (player_id = auth.uid() OR resolved = TRUE)
  );

DROP POLICY IF EXISTS "Battle events readable by participants" ON public.battle_events;
CREATE POLICY "Battle events readable by participants"
  ON public.battle_events FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.battle_matches bm
      WHERE bm.id = battle_id
        AND (bm.team_a_player_id = auth.uid() OR bm.team_b_player_id = auth.uid())
    )
  );

ALTER TABLE public.battle_slots REPLICA IDENTITY FULL;
ALTER TABLE public.battle_turn_actions REPLICA IDENTITY FULL;
ALTER TABLE public.battle_events REPLICA IDENTITY FULL;

DO $$
DECLARE
  tbl TEXT;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH tbl IN ARRAY ARRAY['battle_slots', 'battle_turn_actions', 'battle_events']
    LOOP
      IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = tbl
      ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I;', tbl);
      END IF;
    END LOOP;
  END IF;
END;
$$;
