-- =============================================================================
-- Pokémon Draft Arena — Migration 027:
-- Pokémon Scale: Mystery Pokémon Challenge (Rooms, Simultaneous/Turn-Based Play,
-- Hidden Server-Authoritative Secret Table, 18-Attribute Comparison & Heat Engine,
-- Worldwide Matchmaking Queue, Reconnect State & Shareable Custom Presets)
-- Incremental migration preserving Migrations 001–026 untouched.
-- =============================================================================

-- 1. Tables
CREATE TABLE IF NOT EXISTS public.scale_rooms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_name TEXT NOT NULL DEFAULT 'Pokémon Scale Match'
    CHECK (char_length(trim(room_name)) BETWEEN 2 AND 60),
  invite_code TEXT NOT NULL,
  host_id UUID NOT NULL REFERENCES public.player_profiles(id) ON DELETE CASCADE,
  max_players SMALLINT NOT NULL DEFAULT 2 CHECK (max_players BETWEEN 2 AND 8),
  multiplayer_format TEXT NOT NULL DEFAULT 'simultaneous'
    CHECK (multiplayer_format IN ('simultaneous', 'turn_based')),
  status TEXT NOT NULL DEFAULT 'waiting'
    CHECK (status IN ('waiting', 'active', 'completed', 'cancelled')),
  is_matchmaking BOOLEAN NOT NULL DEFAULT FALSE,
  config JSONB NOT NULL DEFAULT '{}'::jsonb,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_scale_rooms_invite_code_ci
  ON public.scale_rooms (UPPER(invite_code));
CREATE INDEX IF NOT EXISTS idx_scale_rooms_status
  ON public.scale_rooms (status, created_at DESC);

DROP TRIGGER IF EXISTS trg_scale_rooms_updated_at ON public.scale_rooms;
CREATE TRIGGER trg_scale_rooms_updated_at
  BEFORE UPDATE ON public.scale_rooms
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.scale_room_players (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL REFERENCES public.scale_rooms(id) ON DELETE CASCADE,
  player_id UUID NOT NULL REFERENCES public.player_profiles(id) ON DELETE CASCADE,
  seat_order SMALLINT NOT NULL DEFAULT 1,
  display_name TEXT NOT NULL DEFAULT 'Trainer',
  avatar_key TEXT NOT NULL DEFAULT 'pikachu',
  is_ready BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'left', 'disconnected')),
  score INTEGER NOT NULL DEFAULT 0,
  correct_count INTEGER NOT NULL DEFAULT 0,
  total_attempts INTEGER NOT NULL DEFAULT 0,
  heat_sum INTEGER NOT NULL DEFAULT 0,
  heat_count INTEGER NOT NULL DEFAULT 0,
  best_heat_overall INTEGER NOT NULL DEFAULT 0,
  discovered_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  round_finished_number INTEGER NOT NULL DEFAULT 0,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (room_id, player_id)
);

CREATE INDEX IF NOT EXISTS idx_scale_room_players_room
  ON public.scale_room_players (room_id, seat_order);

CREATE TABLE IF NOT EXISTS public.scale_matches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL UNIQUE REFERENCES public.scale_rooms(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'completed')),
  phase TEXT NOT NULL DEFAULT 'playing'
    CHECK (phase IN ('playing', 'round_reveal', 'match_complete')),
  current_round INTEGER NOT NULL DEFAULT 1,
  total_rounds INTEGER NOT NULL DEFAULT 5 CHECK (total_rounds BETWEEN 1 AND 20),
  multiplayer_format TEXT NOT NULL DEFAULT 'simultaneous'
    CHECK (multiplayer_format IN ('simultaneous', 'turn_based')),
  active_turn_player_id UUID REFERENCES public.player_profiles(id),
  config JSONB NOT NULL DEFAULT '{}'::jsonb,
  eligible_ids INTEGER[] NOT NULL DEFAULT '{}'::integer[],
  used_secret_ids INTEGER[] NOT NULL DEFAULT '{}'::integer[],
  round_started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.scale_rounds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID NOT NULL REFERENCES public.scale_matches(id) ON DELETE CASCADE,
  room_id UUID NOT NULL REFERENCES public.scale_rooms(id) ON DELETE CASCADE,
  round_number INTEGER NOT NULL CHECK (round_number BETWEEN 1 AND 20),
  status TEXT NOT NULL DEFAULT 'playing' CHECK (status IN ('playing', 'revealed')),
  revealed_secret_json JSONB,
  winner_player_id UUID REFERENCES public.player_profiles(id),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revealed_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (match_id, round_number)
);

-- Secret Pokémon ID stored in an RLS-locked table with ZERO SELECT policies so
-- no client REST query or Realtime payload can read the secret Pokémon before reveal!
CREATE TABLE IF NOT EXISTS public.scale_round_secrets (
  round_id UUID PRIMARY KEY REFERENCES public.scale_rounds(id) ON DELETE CASCADE,
  secret_pokemon_id INTEGER NOT NULL REFERENCES public.pokemon(id)
);

CREATE TABLE IF NOT EXISTS public.scale_guesses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID NOT NULL REFERENCES public.scale_matches(id) ON DELETE CASCADE,
  round_id UUID NOT NULL REFERENCES public.scale_rounds(id) ON DELETE CASCADE,
  room_id UUID NOT NULL REFERENCES public.scale_rooms(id) ON DELETE CASCADE,
  round_number INTEGER NOT NULL,
  player_id UUID NOT NULL REFERENCES public.player_profiles(id) ON DELETE CASCADE,
  guess_pokemon_id INTEGER NOT NULL REFERENCES public.pokemon(id),
  attempt_number INTEGER NOT NULL CHECK (attempt_number >= 1),
  heat_score INTEGER NOT NULL CHECK (heat_score BETWEEN 0 AND 100),
  is_exact_match BOOLEAN NOT NULL DEFAULT FALSE,
  timed_out BOOLEAN NOT NULL DEFAULT FALSE,
  comparison_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  pokemon_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (round_id, player_id, guess_pokemon_id)
);

CREATE INDEX IF NOT EXISTS idx_scale_guesses_round_player
  ON public.scale_guesses (round_id, player_id, attempt_number ASC);

CREATE TABLE IF NOT EXISTS public.scale_custom_presets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.player_profiles(id) ON DELETE CASCADE,
  share_code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 2 AND 60),
  description TEXT NOT NULL DEFAULT '',
  config JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_public BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.scale_matchmaking_queue (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  player_id UUID NOT NULL REFERENCES public.player_profiles(id) ON DELETE CASCADE,
  multiplayer_format TEXT NOT NULL DEFAULT 'simultaneous'
    CHECK (multiplayer_format IN ('simultaneous', 'turn_based')),
  difficulty TEXT NOT NULL DEFAULT 'normal'
    CHECK (difficulty IN ('easy', 'normal', 'hard', 'expert')),
  status TEXT NOT NULL DEFAULT 'searching'
    CHECK (status IN ('searching', 'matched', 'cancelled', 'expired')),
  matched_room_id UUID REFERENCES public.scale_rooms(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + interval '5 minutes')
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_scale_mm_one_active
  ON public.scale_matchmaking_queue (player_id)
  WHERE status = 'searching';

-- 2. Membership Helper & RLS
CREATE OR REPLACE FUNCTION public.is_scale_room_member(p_room_id UUID, p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.scale_room_players srp
    WHERE srp.room_id = p_room_id
      AND srp.player_id = p_user_id
      AND srp.status IN ('active', 'disconnected')
  );
$$;

ALTER TABLE public.scale_rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scale_room_players ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scale_matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scale_rounds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scale_round_secrets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scale_guesses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scale_custom_presets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scale_matchmaking_queue ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "scale_rooms_member_select" ON public.scale_rooms;
CREATE POLICY "scale_rooms_member_select"
  ON public.scale_rooms FOR SELECT TO authenticated
  USING (host_id = auth.uid() OR public.is_scale_room_member(id, auth.uid()));

DROP POLICY IF EXISTS "scale_room_players_member_select" ON public.scale_room_players;
CREATE POLICY "scale_room_players_member_select"
  ON public.scale_room_players FOR SELECT TO authenticated
  USING (public.is_scale_room_member(room_id, auth.uid()));

DROP POLICY IF EXISTS "scale_matches_member_select" ON public.scale_matches;
CREATE POLICY "scale_matches_member_select"
  ON public.scale_matches FOR SELECT TO authenticated
  USING (public.is_scale_room_member(room_id, auth.uid()));

DROP POLICY IF EXISTS "scale_rounds_member_select" ON public.scale_rounds;
CREATE POLICY "scale_rounds_member_select"
  ON public.scale_rounds FOR SELECT TO authenticated
  USING (public.is_scale_room_member(room_id, auth.uid()));

CREATE POLICY "scale_secrets_deny_all"
  ON public.scale_round_secrets
  FOR ALL
  TO authenticated, anon
  USING (FALSE)
  WITH CHECK (FALSE);

DROP POLICY IF EXISTS "scale_guesses_privacy_select" ON public.scale_guesses;
CREATE POLICY "scale_guesses_privacy_select"
  ON public.scale_guesses FOR SELECT TO authenticated
  USING (
    public.is_scale_room_member(room_id, auth.uid())
    AND (
      player_id = auth.uid()
      OR EXISTS (
        SELECT 1 FROM public.scale_rounds r
        WHERE r.id = scale_guesses.round_id AND r.status = 'revealed'
      )
      OR EXISTS (
        SELECT 1 FROM public.scale_matches m
        WHERE m.id = scale_guesses.match_id AND m.multiplayer_format = 'turn_based'
      )
    )
  );

DROP POLICY IF EXISTS "scale_presets_select" ON public.scale_custom_presets;
CREATE POLICY "scale_presets_select"
  ON public.scale_custom_presets FOR SELECT TO authenticated
  USING (is_public = TRUE OR owner_id = auth.uid());

DROP POLICY IF EXISTS "scale_mm_own_select" ON public.scale_matchmaking_queue;
CREATE POLICY "scale_mm_own_select"
  ON public.scale_matchmaking_queue FOR SELECT TO authenticated
  USING (player_id = auth.uid());

-- Enable Realtime on Scale multiplayer tables (NEVER scale_round_secrets!)
DO $$
DECLARE
  v_tbl TEXT;
BEGIN
  FOREACH v_tbl IN ARRAY ARRAY[
    'scale_rooms',
    'scale_room_players',
    'scale_matches',
    'scale_rounds',
    'scale_guesses'
  ]
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = v_tbl
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', v_tbl);
    END IF;
  END LOOP;
END $$;

-- 3. Server-Side Pokémon Metric & Pool Query Helpers
CREATE OR REPLACE FUNCTION public._scale_region_from_pokemon(
  p_name TEXT,
  p_gen INTEGER
)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_slug TEXT := LOWER(COALESCE(p_name, ''));
BEGIN
  IF v_slug LIKE '%-alola%' THEN RETURN 'Alola'; END IF;
  IF v_slug LIKE '%-galar%' THEN RETURN 'Galar'; END IF;
  IF v_slug LIKE '%-hisui%' THEN RETURN 'Hisui'; END IF;
  IF v_slug LIKE '%-paldea%' THEN RETURN 'Paldea'; END IF;
  RETURN CASE COALESCE(p_gen, 1)
    WHEN 1 THEN 'Kanto'
    WHEN 2 THEN 'Johto'
    WHEN 3 THEN 'Hoenn'
    WHEN 4 THEN 'Sinnoh'
    WHEN 5 THEN 'Unova'
    WHEN 6 THEN 'Kalos'
    WHEN 7 THEN 'Alola'
    WHEN 8 THEN 'Galar'
    WHEN 9 THEN 'Paldea'
    ELSE 'Kanto'
  END;
END;
$$;

CREATE OR REPLACE FUNCTION public._scale_get_pokemon_profile(p_pokemon_id INTEGER)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_p RECORD;
  v_hp INTEGER;
  v_atk INTEGER;
  v_def INTEGER;
  v_spa INTEGER;
  v_spd INTEGER;
  v_spe INTEGER;
  v_bst INTEGER;
  v_region TEXT;
  v_stage INTEGER;
  v_ability TEXT;
  v_abilities TEXT[];
  v_rarity TEXT;
  v_mega TEXT;
  v_power INTEGER;
  v_iq INTEGER;
BEGIN
  SELECT
    p.id,
    p.species_id,
    p.name,
    p.display_name,
    p.form_classification,
    p.is_default,
    p.height,
    p.weight,
    p.primary_type,
    p.secondary_type,
    p.base_stat_total,
    p.official_artwork_url,
    p.front_default_sprite,
    s.generation_id,
    s.is_legendary,
    s.is_mythical,
    s.evolves_from_species_id,
    s.next_evolutions,
    COALESCE(st.hp, 60) AS hp,
    COALESCE(st.attack, 60) AS attack,
    COALESCE(st.defense, 60) AS defense,
    COALESCE(st.special_attack, 60) AS special_attack,
    COALESCE(st.special_defense, 60) AS special_defense,
    COALESCE(st.speed, 60) AS speed
  INTO v_p
  FROM public.pokemon p
  INNER JOIN public.pokemon_species s ON s.id = p.species_id
  LEFT JOIN public.pokemon_stats st ON st.pokemon_id = p.id
  WHERE p.id = p_pokemon_id;

  IF v_p.id IS NULL THEN
    RETURN NULL;
  END IF;

  v_hp := v_p.hp;
  v_atk := v_p.attack;
  v_def := v_p.defense;
  v_spa := v_p.special_attack;
  v_spd := v_p.special_defense;
  v_spe := v_p.speed;
  v_bst := COALESCE(NULLIF(v_p.base_stat_total, 0), v_hp + v_atk + v_def + v_spa + v_spd + v_spe);
  v_region := public._scale_region_from_pokemon(v_p.name, v_p.generation_id);

  IF v_p.form_classification = 'mega' THEN
    v_stage := 3;
  ELSIF v_p.evolves_from_species_id IS NULL THEN
    v_stage := 1;
  ELSIF EXISTS (
    SELECT 1 FROM public.pokemon_species parent_sp
    WHERE parent_sp.id = v_p.evolves_from_species_id
      AND parent_sp.evolves_from_species_id IS NOT NULL
  ) THEN
    v_stage := 3;
  ELSE
    v_stage := 2;
  END IF;

  SELECT COALESCE(ARRAY_AGG(a.display_name ORDER BY pa.slot ASC), ARRAY['Unknown']::text[])
  INTO v_abilities
  FROM public.pokemon_abilities pa
  INNER JOIN public.abilities a ON a.id = pa.ability_id
  WHERE pa.pokemon_id = v_p.id;

  v_ability := COALESCE(v_abilities[1], 'Unknown');
  v_rarity := CASE WHEN v_p.is_mythical THEN 'Mythical' WHEN v_p.is_legendary THEN 'Legendary' ELSE 'Standard' END;
  v_mega := CASE WHEN v_p.form_classification = 'mega' OR LOWER(v_p.name) LIKE '%-mega%' THEN 'Mega' ELSE 'Standard' END;
  v_power := GREATEST(10, ROUND(v_bst * 0.55 + GREATEST(v_atk, v_spa) * 0.9 + v_spe * 0.65)::INTEGER);
  v_iq := GREATEST(15, LEAST(100, (
    (CASE WHEN v_p.secondary_type IS NOT NULL THEN 12 ELSE 4 END)
    + (CASE WHEN ABS(v_atk - v_spa) <= 20 THEN 12 ELSE 5 END)
    + ROUND((v_spa + v_spd) * 0.19)::INTEGER
    + ROUND(v_spe * 0.16)::INTEGER
    + ROUND(v_def * 0.08)::INTEGER
    + (CASE WHEN v_p.is_mythical OR v_p.is_legendary THEN 8 ELSE 0 END)
  )));

  RETURN jsonb_build_object(
    'id', v_p.id,
    'speciesId', v_p.species_id,
    'name', v_p.name,
    'displayName', v_p.display_name,
    'artworkUrl', v_p.official_artwork_url,
    'spriteUrl', v_p.front_default_sprite,
    'primaryType', LOWER(v_p.primary_type),
    'secondaryType', LOWER(v_p.secondary_type),
    'generation', v_p.generation_id,
    'region', v_region,
    'evolutionStage', v_stage,
    'hp', v_hp,
    'attack', v_atk,
    'defense', v_def,
    'specialAttack', v_spa,
    'specialDefense', v_spd,
    'speed', v_spe,
    'bst', v_bst,
    'height', v_p.height,
    'weight', v_p.weight,
    'rarityTier', v_rarity,
    'megaStatus', v_mega,
    'ability', v_ability,
    'abilityList', to_jsonb(v_abilities),
    'overallPower', v_power,
    'iqRating', v_iq
  );
END;
$$;

CREATE OR REPLACE FUNCTION public._scale_query_eligible_ids(p_config JSONB DEFAULT '{}'::jsonb)
RETURNS INTEGER[]
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_pool JSONB := COALESCE(p_config->'pool', '{}'::jsonb);
  v_cat TEXT := COALESCE(v_pool->>'presetCategory', 'all');
  v_diff TEXT := COALESCE(p_config->>'difficulty', 'normal');
  v_gens INTEGER[];
  v_types TEXT[];
  v_regions TEXT[];
  v_include INTEGER[];
  v_exclude INTEGER[];
  v_type_mode TEXT := COALESCE(v_pool->>'typeMatchMode', 'any');
  v_starters CONSTANT INTEGER[] := ARRAY[
    1,2,3,4,5,6,7,8,9,
    152,153,154,155,156,157,158,159,160,
    252,253,254,255,256,257,258,259,260,
    387,388,389,390,391,392,393,394,395,
    495,496,497,498,499,500,501,502,503,
    650,651,652,653,654,655,656,657,658,
    722,723,724,725,726,727,728,729,730,
    810,811,812,813,814,815,816,817,818,
    906,907,908,909,910,911,912,913,914
  ];
  v_ids INTEGER[];
BEGIN
  SELECT COALESCE(ARRAY_AGG((x)::INTEGER), '{}'::integer[]) INTO v_gens
  FROM jsonb_array_elements_text(
    CASE WHEN jsonb_typeof(v_pool->'generations') = 'array' THEN v_pool->'generations' ELSE '[]'::jsonb END
  ) x;

  SELECT COALESCE(ARRAY_AGG(LOWER(x)), '{}'::text[]) INTO v_types
  FROM jsonb_array_elements_text(
    CASE WHEN jsonb_typeof(v_pool->'types') = 'array' THEN v_pool->'types' ELSE '[]'::jsonb END
  ) x;

  SELECT COALESCE(ARRAY_AGG(x), '{}'::text[]) INTO v_regions
  FROM jsonb_array_elements_text(
    CASE WHEN jsonb_typeof(v_pool->'regions') = 'array' THEN v_pool->'regions' ELSE '[]'::jsonb END
  ) x;

  SELECT COALESCE(ARRAY_AGG((x)::INTEGER), '{}'::integer[]) INTO v_include
  FROM jsonb_array_elements_text(
    CASE WHEN jsonb_typeof(v_pool->'includeIds') = 'array' THEN v_pool->'includeIds' ELSE '[]'::jsonb END
  ) x;

  SELECT COALESCE(ARRAY_AGG((x)::INTEGER), '{}'::integer[]) INTO v_exclude
  FROM jsonb_array_elements_text(
    CASE WHEN jsonb_typeof(v_pool->'excludeIds') = 'array' THEN v_pool->'excludeIds' ELSE '[]'::jsonb END
  ) x;

  SELECT COALESCE(ARRAY_AGG(p.id ORDER BY p.species_id ASC, p.id ASC), '{}'::integer[])
  INTO v_ids
  FROM public.pokemon p
  INNER JOIN public.pokemon_species s ON s.id = p.species_id
  WHERE NOT (p.id = ANY(v_exclude))
    AND (
      CASE
        WHEN v_cat = 'custom' AND COALESCE(array_length(v_include, 1), 0) > 0 THEN
          p.id = ANY(v_include)
        WHEN COALESCE(array_length(v_include, 1), 0) > 0 AND p.id = ANY(v_include) THEN
          TRUE
        ELSE
          (NOT (COALESCE((v_pool->>'legendaryOnly')::BOOLEAN, FALSE) OR v_cat = 'legendary') OR s.is_legendary = TRUE)
          AND (NOT (COALESCE((v_pool->>'mythicalOnly')::BOOLEAN, FALSE) OR v_cat = 'mythical') OR s.is_mythical = TRUE)
          AND (NOT (COALESCE((v_pool->>'megaOnly')::BOOLEAN, FALSE) OR v_cat = 'mega') OR p.form_classification = 'mega')
          AND (NOT (COALESCE((v_pool->>'starterOnly')::BOOLEAN, FALSE) OR v_cat = 'starter') OR p.species_id = ANY(v_starters))
          AND (v_cat <> 'regional' OR p.form_classification = 'regional')
          AND (COALESCE(array_length(v_gens, 1), 0) = 0 OR s.generation_id = ANY(v_gens))
          AND (COALESCE(array_length(v_regions, 1), 0) = 0 OR public._scale_region_from_pokemon(p.name, s.generation_id) = ANY(v_regions))
          AND (
            COALESCE(array_length(v_types, 1), 0) = 0
            OR (v_type_mode = 'all' AND LOWER(p.primary_type) = ANY(v_types) AND LOWER(COALESCE(p.secondary_type, '')) = ANY(v_types))
            OR (v_type_mode <> 'all' AND (LOWER(p.primary_type) = ANY(v_types) OR LOWER(COALESCE(p.secondary_type, '')) = ANY(v_types)))
          )
          AND (v_diff <> 'easy' OR v_cat IN ('mega', 'regional') OR p.is_default = TRUE)
      END
    );

  RETURN v_ids;
END;
$$;

CREATE OR REPLACE FUNCTION public._scale_evaluate_guess_server(
  p_guess_id INTEGER,
  p_secret_id INTEGER,
  p_config JSONB DEFAULT '{}'::jsonb
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_g JSONB := public._scale_get_pokemon_profile(p_guess_id);
  v_s JSONB := public._scale_get_pokemon_profile(p_secret_id);
  v_is_exact BOOLEAN := (p_guess_id = p_secret_id);
  v_weights JSONB := CASE WHEN jsonb_typeof(p_config->'attributeWeights') = 'object' THEN p_config->'attributeWeights' ELSE '{}'::jsonb END;
  v_enabled JSONB := CASE WHEN jsonb_typeof(p_config->'enabledAttributes') = 'array' THEN p_config->'enabledAttributes' ELSE '["types","generation","region","evolutionStage","hp","attack","defense","specialAttack","specialDefense","speed","bst","height","weight","rarityTier","megaStatus","ability","overallPower","iqRating"]'::jsonb END;
  v_comps JSONB := '{}'::jsonb;
  v_wsum DOUBLE PRECISION := 0;
  v_wtot DOUBLE PRECISION := 0;
  v_heat INTEGER;

  -- Pair metrics
  v_g_types TEXT[];
  v_s_types TEXT[];
  v_overlap INTEGER := 0;
  v_t_score DOUBLE PRECISION := 0;
  v_t_status TEXT := 'far';
  v_t_disp TEXT;
  v_attr RECORD;
  v_gnum DOUBLE PRECISION;
  v_snum DOUBLE PRECISION;
  v_span DOUBLE PRECISION;
  v_sc DOUBLE PRECISION;
  v_st TEXT;
  v_dir TEXT;
  v_disp TEXT;
  v_w DOUBLE PRECISION;
BEGIN
  IF v_g IS NULL OR v_s IS NULL THEN
    RAISE EXCEPTION '[INVALID_POKEMON] Pokémon profile not found.';
  END IF;

  -- Types comparison
  v_g_types := ARRAY[v_g->>'primaryType', NULLIF(v_g->>'secondaryType', '')];
  v_s_types := ARRAY[v_s->>'primaryType', NULLIF(v_s->>'secondaryType', '')];
  v_g_types := ARRAY(SELECT x FROM UNNEST(v_g_types) x WHERE x IS NOT NULL);
  v_s_types := ARRAY(SELECT x FROM UNNEST(v_s_types) x WHERE x IS NOT NULL);
  v_t_disp := ARRAY_TO_STRING(ARRAY(SELECT UPPER(x) FROM UNNEST(v_g_types) x), ' / ');
  SELECT COUNT(*)::INTEGER INTO v_overlap FROM UNNEST(v_g_types) gt WHERE gt = ANY(v_s_types);

  IF v_overlap = ARRAY_LENGTH(v_g_types, 1) AND v_overlap = ARRAY_LENGTH(v_s_types, 1) THEN
    v_t_score := 1; v_t_status := 'exact';
  ELSIF v_overlap > 0 THEN
    v_t_score := 0.58; v_t_status := 'close';
  END IF;
  v_comps := v_comps || jsonb_build_object('types', jsonb_build_object('key','types','displayValue',v_t_disp,'status',v_t_status,'direction','match','score01',v_t_score));
  IF v_enabled ? 'types' THEN
    v_w := GREATEST(0, COALESCE((v_weights->>'types')::DOUBLE PRECISION, 16));
    v_wsum := v_wsum + v_t_score * v_w;
    v_wtot := v_wtot + v_w;
  END IF;

  -- Region
  IF (v_g->>'region') = (v_s->>'region') THEN
    v_sc := 1; v_st := 'exact';
  ELSIF (v_g->>'generation') = (v_s->>'generation') THEN
    v_sc := 0.6; v_st := 'close';
  ELSE
    v_sc := 0; v_st := 'far';
  END IF;
  v_comps := v_comps || jsonb_build_object('region', jsonb_build_object('key','region','displayValue',v_g->>'region','status',v_st,'direction','match','score01',v_sc));
  IF v_enabled ? 'region' THEN
    v_w := GREATEST(0, COALESCE((v_weights->>'region')::DOUBLE PRECISION, 8));
    v_wsum := v_wsum + v_sc * v_w;
    v_wtot := v_wtot + v_w;
  END IF;

  -- Rarity Tier
  IF (v_g->>'rarityTier') = (v_s->>'rarityTier') THEN
    v_sc := 1; v_st := 'exact';
  ELSIF (v_g->>'rarityTier') <> 'Standard' AND (v_s->>'rarityTier') <> 'Standard' THEN
    v_sc := 0.5; v_st := 'close';
  ELSE
    v_sc := 0; v_st := 'far';
  END IF;
  v_comps := v_comps || jsonb_build_object('rarityTier', jsonb_build_object('key','rarityTier','displayValue',v_g->>'rarityTier','status',v_st,'direction','match','score01',v_sc));
  IF v_enabled ? 'rarityTier' THEN
    v_w := GREATEST(0, COALESCE((v_weights->>'rarityTier')::DOUBLE PRECISION, 7));
    v_wsum := v_wsum + v_sc * v_w;
    v_wtot := v_wtot + v_w;
  END IF;

  -- Mega Status
  IF (v_g->>'megaStatus') = (v_s->>'megaStatus') THEN
    v_sc := 1; v_st := 'exact';
  ELSE
    v_sc := 0; v_st := 'far';
  END IF;
  v_comps := v_comps || jsonb_build_object('megaStatus', jsonb_build_object('key','megaStatus','displayValue',v_g->>'megaStatus','status',v_st,'direction','match','score01',v_sc));
  IF v_enabled ? 'megaStatus' THEN
    v_w := GREATEST(0, COALESCE((v_weights->>'megaStatus')::DOUBLE PRECISION, 4));
    v_wsum := v_wsum + v_sc * v_w;
    v_wtot := v_wtot + v_w;
  END IF;

  -- Ability
  IF LOWER(v_g->>'ability') = LOWER(v_s->>'ability') THEN
    v_sc := 1; v_st := 'exact';
  ELSIF jsonb_typeof(v_g->'abilityList') = 'array'
    AND jsonb_typeof(v_s->'abilityList') = 'array'
    AND EXISTS (
      SELECT 1 FROM jsonb_array_elements_text(v_g->'abilityList') ga
      JOIN jsonb_array_elements_text(v_s->'abilityList') sa ON LOWER(ga) = LOWER(sa)
    ) THEN
    v_sc := 0.55; v_st := 'close';
  ELSE
    v_sc := 0; v_st := 'far';
  END IF;
  v_comps := v_comps || jsonb_build_object('ability', jsonb_build_object('key','ability','displayValue',v_g->>'ability','status',v_st,'direction','match','score01',v_sc));
  IF v_enabled ? 'ability' THEN
    v_w := GREATEST(0, COALESCE((v_weights->>'ability')::DOUBLE PRECISION, 6));
    v_wsum := v_wsum + v_sc * v_w;
    v_wtot := v_wtot + v_w;
  END IF;

  -- Numeric Attributes Loop
  FOR v_attr IN
    SELECT * FROM (VALUES
      ('generation', 8.0, 10.0, 0.15, 0.40),
      ('evolutionStage', 2.0, 7.0, 0.55, 0.60),
      ('hp', 160.0, 5.0, 0.14, 0.34),
      ('attack', 160.0, 5.0, 0.14, 0.34),
      ('defense', 160.0, 5.0, 0.14, 0.34),
      ('specialAttack', 160.0, 5.0, 0.14, 0.34),
      ('specialDefense', 160.0, 5.0, 0.14, 0.34),
      ('speed', 160.0, 6.0, 0.14, 0.34),
      ('bst', 450.0, 10.0, 0.13, 0.32),
      ('overallPower', 420.0, 5.0, 0.12, 0.30),
      ('iqRating', 70.0, 4.0, 0.15, 0.35),
      ('height', 2.8, 4.0, 0.16, 0.38),
      ('weight', 4.4, 4.0, 0.16, 0.38)
    ) AS t(k, span, def_w, th1, th2)
  LOOP
    v_gnum := (v_g->>v_attr.k)::DOUBLE PRECISION;
    v_snum := (v_s->>v_attr.k)::DOUBLE PRECISION;
    v_disp := CASE v_attr.k
      WHEN 'generation' THEN 'Gen ' || (v_g->>'generation')
      WHEN 'evolutionStage' THEN 'Stage ' || (v_g->>'evolutionStage')
      WHEN 'height' THEN TO_CHAR(ROUND((v_gnum / 10.0)::NUMERIC, 1), 'FM9990.0') || ' m'
      WHEN 'weight' THEN TO_CHAR(ROUND((v_gnum / 10.0)::NUMERIC, 1), 'FM9990.0') || ' kg'
      ELSE (v_g->>v_attr.k)
    END;

    IF v_gnum = v_snum THEN
      v_sc := 1.0; v_st := 'exact'; v_dir := 'match';
    ELSE
      v_dir := CASE WHEN v_snum > v_gnum THEN 'up' ELSE 'down' END;
      IF v_attr.k IN ('height', 'weight') THEN
        v_span := LEAST(1.0, ABS(LN(1.0 + GREATEST(0.1, v_snum)) - LN(1.0 + GREATEST(0.1, v_gnum))) / v_attr.span);
        v_sc := GREATEST(0.0, 1.0 - v_span);
      ELSE
        v_span := LEAST(1.0, ABS(v_snum - v_gnum) / v_attr.span);
        v_sc := GREATEST(0.0, POWER(1.0 - v_span, 0.85));
      END IF;
      v_st := CASE WHEN v_span <= v_attr.th1 THEN 'close' WHEN v_span <= v_attr.th2 THEN 'moderate' ELSE 'far' END;
    END IF;

    v_comps := v_comps || jsonb_build_object(v_attr.k, jsonb_build_object('key',v_attr.k,'displayValue',v_disp,'status',v_st,'direction',v_dir,'score01',ROUND(v_sc::NUMERIC, 4)));
    IF v_enabled ? v_attr.k THEN
      v_w := GREATEST(0, COALESCE((v_weights->>v_attr.k)::DOUBLE PRECISION, v_attr.def_w));
      v_wsum := v_wsum + v_sc * v_w;
      v_wtot := v_wtot + v_w;
    END IF;
  END LOOP;

  IF v_is_exact THEN
    v_heat := 100;
  ELSIF v_wtot <= 0 THEN
    v_heat := 1;
  ELSE
    v_heat := GREATEST(1, LEAST(99, ROUND((v_wsum / v_wtot) * 100)::INTEGER));
  END IF;

  RETURN jsonb_build_object(
    'heatScore', v_heat,
    'isExactMatch', v_is_exact,
    'comparisons', v_comps,
    'pokemonSnapshot', jsonb_build_object(
      'pokemonId', (v_g->>'id')::INTEGER,
      'displayName', v_g->>'displayName',
      'artworkUrl', v_g->>'artworkUrl',
      'spriteUrl', v_g->>'spriteUrl',
      'primaryType', v_g->>'primaryType',
      'secondaryType', v_g->>'secondaryType'
    )
  );
END;
$$;

-- 4. Room, Matchmaking, Guess, Reveal & Preset RPCs
CREATE OR REPLACE FUNCTION public.create_scale_room(
  p_room_name TEXT DEFAULT 'Pokémon Scale Match',
  p_config JSONB DEFAULT '{}'::jsonb,
  p_multiplayer_format TEXT DEFAULT 'simultaneous',
  p_max_players INTEGER DEFAULT 2
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_name TEXT := TRIM(COALESCE(p_room_name, 'Pokémon Scale Match'));
  v_fmt TEXT := CASE WHEN p_multiplayer_format = 'turn_based' THEN 'turn_based' ELSE 'simultaneous' END;
  v_max SMALLINT := LEAST(8, GREATEST(2, COALESCE(p_max_players, 2)));
  v_code TEXT;
  v_room public.scale_rooms;
  v_profile RECORD;
  v_eligible INTEGER[];
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[AUTH_REQUIRED] Sign in or use a Guest session to host online Pokémon Scale rooms.';
  END IF;
  IF char_length(v_name) < 2 THEN v_name := 'Pokémon Scale Match'; END IF;

  v_eligible := public._scale_query_eligible_ids(p_config);
  IF COALESCE(array_length(v_eligible, 1), 0) = 0 THEN
    RAISE EXCEPTION '[EMPTY_POOL] No Pokémon match your current pool configuration.';
  END IF;

  v_code := UPPER(SUBSTRING(REPLACE(gen_random_uuid()::TEXT, '-', '') FROM 1 FOR 6));

  INSERT INTO public.scale_rooms (room_name, invite_code, host_id, max_players, multiplayer_format, config)
  VALUES (LEFT(v_name, 60), v_code, v_uid, v_max, v_fmt, COALESCE(p_config, '{}'::jsonb))
  RETURNING * INTO v_room;

  SELECT display_name, avatar_key INTO v_profile FROM public.player_profiles WHERE id = v_uid;

  INSERT INTO public.scale_room_players (room_id, player_id, seat_order, display_name, avatar_key, is_ready, status)
  VALUES (v_room.id, v_uid, 1, COALESCE(v_profile.display_name, 'Host Trainer'), COALESCE(v_profile.avatar_key, 'pikachu'), TRUE, 'active');

  RETURN jsonb_build_object('room', to_jsonb(v_room), 'eligible_count', array_length(v_eligible, 1));
END;
$$;

CREATE OR REPLACE FUNCTION public.join_scale_room(p_invite_code TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_code TEXT := UPPER(REGEXP_REPLACE(COALESCE(p_invite_code, ''), '\s+', '', 'g'));
  v_room public.scale_rooms;
  v_count INTEGER;
  v_profile RECORD;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[AUTH_REQUIRED] Authentication required to join room.';
  END IF;

  SELECT * INTO v_room FROM public.scale_rooms WHERE UPPER(invite_code) = v_code FOR UPDATE;
  IF v_room.id IS NULL THEN
    RAISE EXCEPTION '[ROOM_NOT_FOUND] No Pokémon Scale room found for code %.', v_code;
  END IF;
  IF v_room.status IN ('completed', 'cancelled') THEN
    RAISE EXCEPTION '[ROOM_CLOSED] That Pokémon Scale match has ended.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.scale_room_players WHERE room_id = v_room.id AND player_id = v_uid) THEN
    SELECT COUNT(*)::INTEGER INTO v_count FROM public.scale_room_players WHERE room_id = v_room.id AND status IN ('active', 'disconnected');
    IF v_count >= v_room.max_players THEN
      RAISE EXCEPTION '[ROOM_FULL] This Pokémon Scale room is full.';
    END IF;
    SELECT display_name, avatar_key INTO v_profile FROM public.player_profiles WHERE id = v_uid;
    INSERT INTO public.scale_room_players (room_id, player_id, seat_order, display_name, avatar_key, is_ready, status)
    VALUES (
      v_room.id,
      v_uid,
      (SELECT COALESCE(MAX(seat_order), 0) + 1 FROM public.scale_room_players WHERE room_id = v_room.id),
      COALESCE(v_profile.display_name, 'Trainer'),
      COALESCE(v_profile.avatar_key, 'eevee'),
      FALSE,
      'active'
    );
  ELSE
    UPDATE public.scale_room_players
    SET status = 'active', last_seen_at = NOW()
    WHERE room_id = v_room.id AND player_id = v_uid;
  END IF;

  RETURN jsonb_build_object('room', to_jsonb(v_room));
END;
$$;

CREATE OR REPLACE FUNCTION public.set_scale_player_ready(p_room_id UUID, p_ready BOOLEAN)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
BEGIN
  IF NOT public.is_scale_room_member(p_room_id, v_uid) THEN
    RAISE EXCEPTION '[FORBIDDEN] You are not a member of this Scale room.';
  END IF;
  UPDATE public.scale_room_players
  SET is_ready = COALESCE(p_ready, TRUE), status = 'active', last_seen_at = NOW()
  WHERE room_id = p_room_id AND player_id = v_uid;
  RETURN jsonb_build_object('ok', TRUE);
END;
$$;

CREATE OR REPLACE FUNCTION public._scale_spawn_round(
  p_match_id UUID,
  p_room_id UUID,
  p_round_number INTEGER,
  p_eligible INTEGER[],
  p_used INTEGER[],
  p_config JSONB
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_allow_repeats BOOLEAN := COALESCE((p_config->>'allowRepeats')::BOOLEAN, FALSE);
  v_secret_mode TEXT := COALESCE(p_config->>'secretMode', 'random');
  v_custom_ids INTEGER[];
  v_candidates INTEGER[];
  v_secret_id INTEGER;
  v_round_id UUID;
BEGIN
  IF v_secret_mode = 'custom_secret' AND jsonb_typeof(p_config->'customSecretIds') = 'array' AND jsonb_array_length(p_config->'customSecretIds') > 0 THEN
    SELECT ARRAY_AGG((x)::INTEGER) INTO v_custom_ids
    FROM jsonb_array_elements_text(p_config->'customSecretIds') x
    WHERE (x)::INTEGER = ANY(p_eligible);
    IF COALESCE(array_length(v_custom_ids, 1), 0) > 0 THEN
      p_eligible := v_custom_ids;
    END IF;
  END IF;

  IF NOT v_allow_repeats THEN
    SELECT ARRAY_AGG(id) INTO v_candidates FROM UNNEST(p_eligible) id WHERE NOT (id = ANY(p_used));
  END IF;
  IF COALESCE(array_length(v_candidates, 1), 0) = 0 THEN
    v_candidates := p_eligible;
  END IF;

  v_secret_id := v_candidates[1 + FLOOR(RANDOM() * array_length(v_candidates, 1))::INTEGER];

  INSERT INTO public.scale_rounds (match_id, room_id, round_number, status)
  VALUES (p_match_id, p_room_id, p_round_number, 'playing')
  RETURNING id INTO v_round_id;

  INSERT INTO public.scale_round_secrets (round_id, secret_pokemon_id)
  VALUES (v_round_id, v_secret_id);

  RETURN v_secret_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.start_scale_match(p_room_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_room public.scale_rooms;
  v_eligible INTEGER[];
  v_total_rounds INTEGER;
  v_first_player UUID;
  v_match_id UUID;
  v_secret_id INTEGER;
BEGIN
  SELECT * INTO v_room FROM public.scale_rooms WHERE id = p_room_id FOR UPDATE;
  IF v_room.id IS NULL OR v_room.host_id <> v_uid THEN
    RAISE EXCEPTION '[FORBIDDEN] Only the room host can start the Pokémon Scale match.';
  END IF;
  IF v_room.status = 'active' THEN
    RETURN public.get_scale_match_state(p_room_id);
  END IF;

  v_eligible := public._scale_query_eligible_ids(v_room.config);
  IF COALESCE(array_length(v_eligible, 1), 0) = 0 THEN
    RAISE EXCEPTION '[EMPTY_POOL] No Pokémon match the configured pool filters.';
  END IF;

  v_total_rounds := LEAST(20, GREATEST(1, COALESCE((v_room.config->>'rounds')::INTEGER, 5)));

  SELECT player_id INTO v_first_player
  FROM public.scale_room_players
  WHERE room_id = p_room_id AND status = 'active'
  ORDER BY seat_order ASC LIMIT 1;

  INSERT INTO public.scale_matches (
    room_id, total_rounds, multiplayer_format, active_turn_player_id, config, eligible_ids, used_secret_ids
  )
  VALUES (
    p_room_id, v_total_rounds, v_room.multiplayer_format, v_first_player, v_room.config, v_eligible, '{}'::integer[]
  )
  RETURNING id INTO v_match_id;

  v_secret_id := public._scale_spawn_round(v_match_id, p_room_id, 1, v_eligible, '{}'::integer[], v_room.config);

  UPDATE public.scale_matches
  SET used_secret_ids = ARRAY[v_secret_id], round_started_at = NOW()
  WHERE id = v_match_id;

  UPDATE public.scale_rooms
  SET status = 'active', started_at = NOW()
  WHERE id = p_room_id;

  RETURN public.get_scale_match_state(p_room_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.get_scale_match_state(p_room_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_room public.scale_rooms;
  v_match public.scale_matches;
  v_round public.scale_rounds;
BEGIN
  IF v_uid IS NULL OR NOT public.is_scale_room_member(p_room_id, v_uid) THEN
    RAISE EXCEPTION '[FORBIDDEN] Scale room membership required.';
  END IF;

  UPDATE public.scale_room_players
  SET last_seen_at = NOW(), status = 'active'
  WHERE room_id = p_room_id AND player_id = v_uid;

  SELECT * INTO v_room FROM public.scale_rooms WHERE id = p_room_id;
  SELECT * INTO v_match FROM public.scale_matches WHERE room_id = p_room_id;
  IF v_match.id IS NOT NULL THEN
    SELECT * INTO v_round FROM public.scale_rounds WHERE match_id = v_match.id AND round_number = v_match.current_round;
  END IF;

  RETURN jsonb_build_object(
    'room', to_jsonb(v_room),
    'match', to_jsonb(v_match),
    'currentRound', to_jsonb(v_round),
    'players', COALESCE((
      SELECT jsonb_agg(to_jsonb(p) ORDER BY p.seat_order ASC)
      FROM public.scale_room_players p WHERE p.room_id = p_room_id
    ), '[]'::jsonb),
    'guesses', COALESCE((
      SELECT jsonb_agg(to_jsonb(g) ORDER BY g.attempt_number ASC, g.created_at ASC)
      FROM public.scale_guesses g
      WHERE v_round.id IS NOT NULL AND g.round_id = v_round.id
        AND (
          g.player_id = v_uid
          OR v_round.status = 'revealed'
          OR v_match.multiplayer_format = 'turn_based'
        )
    ), '[]'::jsonb),
    'roundHistory', COALESCE((
      SELECT jsonb_agg(to_jsonb(r) ORDER BY r.round_number ASC)
      FROM public.scale_rounds r
      WHERE v_match.id IS NOT NULL AND r.match_id = v_match.id AND r.status = 'revealed'
    ), '[]'::jsonb)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.submit_scale_guess(
  p_room_id UUID,
  p_pokemon_id INTEGER,
  p_timed_out BOOLEAN DEFAULT FALSE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_match public.scale_matches;
  v_round public.scale_rounds;
  v_secret_id INTEGER;
  v_max_attempts INTEGER;
  v_restrict BOOLEAN;
  v_attempt INTEGER := 0;
  v_eval JSONB;
  v_heat INTEGER := 0;
  v_exact BOOLEAN := FALSE;
  v_best_heat INTEGER := 0;
  v_points INTEGER := 0;
  v_all_done BOOLEAN := FALSE;
  v_next_turn UUID;
  v_secret_profile JSONB;
BEGIN
  IF v_uid IS NULL OR NOT public.is_scale_room_member(p_room_id, v_uid) THEN
    RAISE EXCEPTION '[FORBIDDEN] You are not an active participant in this Scale match.';
  END IF;

  SELECT * INTO v_match FROM public.scale_matches WHERE room_id = p_room_id FOR UPDATE;
  IF v_match.id IS NULL OR v_match.phase <> 'playing' THEN
    RAISE EXCEPTION '[ROUND_INACTIVE] Current round is not accepting guesses.';
  END IF;

  SELECT * INTO v_round FROM public.scale_rounds WHERE match_id = v_match.id AND round_number = v_match.current_round FOR UPDATE;
  IF v_round.id IS NULL OR v_round.status <> 'playing' THEN
    RAISE EXCEPTION '[ROUND_INACTIVE] Round already revealed.';
  END IF;

  IF v_match.multiplayer_format = 'turn_based' AND v_match.active_turn_player_id <> v_uid AND NOT p_timed_out THEN
    RAISE EXCEPTION '[NOT_YOUR_TURN] Please wait for the active trainer''s turn.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.scale_room_players
    WHERE room_id = p_room_id AND player_id = v_uid AND round_finished_number >= v_match.current_round
  ) THEN
    RAISE EXCEPTION '[ROUND_ALREADY_FINISHED] You have already finished this round.';
  END IF;

  v_max_attempts := LEAST(20, GREATEST(1, COALESCE((v_match.config->>'maxAttempts')::INTEGER, 6)));
  v_restrict := COALESCE((v_match.config->>'restrictGuessesToPool')::BOOLEAN, TRUE);

  SELECT secret_pokemon_id INTO v_secret_id FROM public.scale_round_secrets WHERE round_id = v_round.id;

  IF NOT p_timed_out THEN
    IF v_restrict AND NOT (p_pokemon_id = ANY(v_match.eligible_ids)) THEN
      RAISE EXCEPTION '[OUT_OF_POOL] Selected Pokémon is outside the configured challenge pool.';
    END IF;

    IF EXISTS (
      SELECT 1 FROM public.scale_guesses
      WHERE round_id = v_round.id AND player_id = v_uid AND guess_pokemon_id = p_pokemon_id
    ) THEN
      RAISE EXCEPTION '[DUPLICATE_GUESS] You already guessed this Pokémon in the current round.';
    END IF;

    SELECT COUNT(*)::INTEGER INTO v_attempt
    FROM public.scale_guesses WHERE round_id = v_round.id AND player_id = v_uid AND NOT timed_out;
    IF v_attempt >= v_max_attempts THEN
      RAISE EXCEPTION '[NO_ATTEMPTS_LEFT] You have used all attempts for this round.';
    END IF;

    v_eval := public._scale_evaluate_guess_server(p_pokemon_id, v_secret_id, v_match.config);
    v_heat := (v_eval->>'heatScore')::INTEGER;
    v_exact := (v_eval->>'isExactMatch')::BOOLEAN;

    INSERT INTO public.scale_guesses (
      match_id, round_id, room_id, round_number, player_id, guess_pokemon_id,
      attempt_number, heat_score, is_exact_match, comparison_json, pokemon_snapshot
    )
    VALUES (
      v_match.id, v_round.id, p_room_id, v_match.current_round, v_uid, p_pokemon_id,
      v_attempt + 1, v_heat, v_exact, v_eval->'comparisons', v_eval->'pokemonSnapshot'
    );

    UPDATE public.scale_room_players
    SET
      total_attempts = total_attempts + 1,
      heat_sum = heat_sum + v_heat,
      heat_count = heat_count + 1,
      best_heat_overall = GREATEST(best_heat_overall, v_heat),
      last_seen_at = NOW()
    WHERE room_id = p_room_id AND player_id = v_uid;
  END IF;

  -- Check if this player finished or round reveals
  IF v_match.multiplayer_format = 'turn_based' THEN
    IF v_exact THEN
      v_points := 150 + GREATEST(0, (v_max_attempts - (v_attempt + 1)) * 20);
      UPDATE public.scale_room_players
      SET score = score + v_points, correct_count = correct_count + 1, round_finished_number = v_match.current_round
      WHERE room_id = p_room_id AND player_id = v_uid;
      v_all_done := TRUE;
    ELSE
      SELECT COUNT(*) >= (SELECT COUNT(*) * v_max_attempts FROM public.scale_room_players WHERE room_id = p_room_id AND status = 'active')
      INTO v_all_done
      FROM public.scale_guesses WHERE round_id = v_round.id;
      IF p_timed_out THEN
        v_all_done := TRUE;
      END IF;
      IF v_all_done THEN
        UPDATE public.scale_room_players SET round_finished_number = v_match.current_round WHERE room_id = p_room_id;
      ELSE
        SELECT player_id INTO v_next_turn
        FROM public.scale_room_players
        WHERE room_id = p_room_id AND status = 'active' AND player_id <> v_uid
        ORDER BY seat_order ASC LIMIT 1;
        IF v_next_turn IS NOT NULL THEN
          UPDATE public.scale_matches SET active_turn_player_id = v_next_turn WHERE id = v_match.id;
        END IF;
      END IF;
    END IF;
  ELSE
    -- Simultaneous: check if every active player either guessed exact, reached max_attempts, or timed out
    IF v_exact THEN
      v_points := 150 + GREATEST(0, (v_max_attempts - (v_attempt + 1)) * 20);
      UPDATE public.scale_room_players
      SET score = score + v_points, correct_count = correct_count + 1, round_finished_number = v_match.current_round
      WHERE room_id = p_room_id AND player_id = v_uid;
    ELSIF p_timed_out OR (v_attempt + 1) >= v_max_attempts THEN
      SELECT COALESCE(MAX(heat_score), 0) INTO v_best_heat
      FROM public.scale_guesses WHERE round_id = v_round.id AND player_id = v_uid;
      UPDATE public.scale_room_players
      SET score = score + ROUND(v_best_heat * 0.75)::INTEGER, round_finished_number = v_match.current_round
      WHERE room_id = p_room_id AND player_id = v_uid;
    END IF;

    SELECT NOT EXISTS (
      SELECT 1 FROM public.scale_room_players p
      WHERE p.room_id = p_room_id AND p.status = 'active'
        AND p.round_finished_number < v_match.current_round
    ) INTO v_all_done;
  END IF;

  IF v_all_done THEN
    v_secret_profile := public._scale_get_pokemon_profile(v_secret_id);
    UPDATE public.scale_rounds
    SET
      status = 'revealed',
      revealed_secret_json = v_secret_profile,
      winner_player_id = CASE WHEN v_exact THEN v_uid ELSE winner_player_id END,
      revealed_at = NOW(),
      updated_at = NOW()
    WHERE id = v_round.id;

    UPDATE public.scale_matches
    SET phase = 'round_reveal', updated_at = NOW()
    WHERE id = v_match.id;
  END IF;

  RETURN public.get_scale_match_state(p_room_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.advance_scale_round(p_room_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_match public.scale_matches;
  v_next_round INTEGER;
  v_secret_id INTEGER;
BEGIN
  IF v_uid IS NULL OR NOT public.is_scale_room_member(p_room_id, v_uid) THEN
    RAISE EXCEPTION '[FORBIDDEN] Membership required.';
  END IF;

  SELECT * INTO v_match FROM public.scale_matches WHERE room_id = p_room_id FOR UPDATE;
  IF v_match.id IS NULL OR v_match.phase <> 'round_reveal' THEN
    RETURN public.get_scale_match_state(p_room_id);
  END IF;

  IF v_match.current_round >= v_match.total_rounds THEN
    UPDATE public.scale_matches
    SET status = 'completed', phase = 'match_complete', completed_at = NOW()
    WHERE id = v_match.id;
    UPDATE public.scale_rooms
    SET status = 'completed', completed_at = NOW()
    WHERE id = p_room_id;
    RETURN public.get_scale_match_state(p_room_id);
  END IF;

  v_next_round := v_match.current_round + 1;
  v_secret_id := public._scale_spawn_round(
    v_match.id, p_room_id, v_next_round, v_match.eligible_ids, v_match.used_secret_ids, v_match.config
  );

  UPDATE public.scale_matches
  SET
    current_round = v_next_round,
    phase = 'playing',
    used_secret_ids = array_append(used_secret_ids, v_secret_id),
    round_started_at = NOW(),
    updated_at = NOW()
  WHERE id = v_match.id;

  RETURN public.get_scale_match_state(p_room_id);
END;
$$;

-- Worldwide Random Matchmaking Queue
CREATE OR REPLACE FUNCTION public.join_scale_matchmaking(
  p_multiplayer_format TEXT DEFAULT 'simultaneous',
  p_difficulty TEXT DEFAULT 'normal',
  p_config JSONB DEFAULT '{}'::jsonb
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_fmt TEXT := CASE WHEN p_multiplayer_format = 'turn_based' THEN 'turn_based' ELSE 'simultaneous' END;
  v_diff TEXT := CASE WHEN p_difficulty IN ('easy','normal','hard','expert') THEN p_difficulty ELSE 'normal' END;
  v_now TIMESTAMPTZ := clock_timestamp();
  v_opp public.scale_matchmaking_queue;
  v_room_id UUID;
  v_code TEXT;
  v_p1 RECORD;
  v_p2 RECORD;
  v_eligible INTEGER[];
  v_total_rounds INTEGER;
  v_match_id UUID;
  v_secret_id INTEGER;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[AUTH_REQUIRED] Authentication required for worldwide matchmaking.';
  END IF;

  v_eligible := public._scale_query_eligible_ids(p_config);
  IF COALESCE(array_length(v_eligible, 1), 0) = 0 THEN
    RAISE EXCEPTION '[EMPTY_POOL] No Pokémon match your matchmaking pool configuration.';
  END IF;

  UPDATE public.scale_matchmaking_queue
  SET status = 'expired', updated_at = v_now
  WHERE status = 'searching' AND expires_at <= v_now;

  DELETE FROM public.scale_matchmaking_queue
  WHERE player_id = v_uid AND status = 'searching';

  SELECT * INTO v_opp
  FROM public.scale_matchmaking_queue
  WHERE status = 'searching'
    AND multiplayer_format = v_fmt
    AND player_id <> v_uid
    AND expires_at > v_now
  ORDER BY created_at ASC
  LIMIT 1
  FOR UPDATE SKIP LOCKED;

  IF v_opp.id IS NOT NULL THEN
    v_code := UPPER(SUBSTRING(REPLACE(gen_random_uuid()::TEXT, '-', '') FROM 1 FOR 6));
    INSERT INTO public.scale_rooms (room_name, invite_code, host_id, max_players, multiplayer_format, is_matchmaking, status, started_at, config)
    VALUES ('Pokémon Scale Global Match', v_code, v_opp.player_id, 2, v_fmt, TRUE, 'active', v_now, COALESCE(p_config, '{}'::jsonb))
    RETURNING id INTO v_room_id;

    SELECT display_name, avatar_key INTO v_p1 FROM public.player_profiles WHERE id = v_opp.player_id;
    SELECT display_name, avatar_key INTO v_p2 FROM public.player_profiles WHERE id = v_uid;

    INSERT INTO public.scale_room_players (room_id, player_id, seat_order, display_name, avatar_key, is_ready, status)
    VALUES
      (v_room_id, v_opp.player_id, 1, COALESCE(v_p1.display_name, 'Trainer 1'), COALESCE(v_p1.avatar_key, 'pikachu'), TRUE, 'active'),
      (v_room_id, v_uid, 2, COALESCE(v_p2.display_name, 'Trainer 2'), COALESCE(v_p2.avatar_key, 'eevee'), TRUE, 'active');

    v_total_rounds := LEAST(20, GREATEST(1, COALESCE((p_config->>'rounds')::INTEGER, 5)));
    INSERT INTO public.scale_matches (
      room_id, total_rounds, multiplayer_format, active_turn_player_id, config, eligible_ids, used_secret_ids
    )
    VALUES (
      v_room_id, v_total_rounds, v_fmt, v_opp.player_id, COALESCE(p_config, '{}'::jsonb), v_eligible, '{}'::integer[]
    )
    RETURNING id INTO v_match_id;

    v_secret_id := public._scale_spawn_round(v_match_id, v_room_id, 1, v_eligible, '{}'::integer[], COALESCE(p_config, '{}'::jsonb));
    UPDATE public.scale_matches SET used_secret_ids = ARRAY[v_secret_id], round_started_at = v_now WHERE id = v_match_id;

    UPDATE public.scale_matchmaking_queue
    SET status = 'matched', matched_room_id = v_room_id, updated_at = v_now
    WHERE id = v_opp.id;

    INSERT INTO public.scale_matchmaking_queue (player_id, multiplayer_format, difficulty, status, matched_room_id)
    VALUES (v_uid, v_fmt, v_diff, 'matched', v_room_id);

    RETURN jsonb_build_object('status', 'matched', 'room_id', v_room_id, 'invite_code', v_code);
  END IF;

  INSERT INTO public.scale_matchmaking_queue (player_id, multiplayer_format, difficulty, status)
  VALUES (v_uid, v_fmt, v_diff, 'searching');

  RETURN jsonb_build_object('status', 'searching');
END;
$$;

CREATE OR REPLACE FUNCTION public.poll_scale_matchmaking()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_row public.scale_matchmaking_queue;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[AUTH_REQUIRED] Authentication required.';
  END IF;
  SELECT * INTO v_row
  FROM public.scale_matchmaking_queue
  WHERE player_id = v_uid
  ORDER BY created_at DESC LIMIT 1;

  IF v_row.id IS NULL THEN
    RETURN jsonb_build_object('status', 'idle');
  END IF;
  RETURN jsonb_build_object('status', v_row.status, 'room_id', v_row.matched_room_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_scale_matchmaking()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('ok', TRUE); END IF;
  UPDATE public.scale_matchmaking_queue
  SET status = 'cancelled', updated_at = NOW()
  WHERE player_id = v_uid AND status = 'searching';
  RETURN jsonb_build_object('ok', TRUE);
END;
$$;

CREATE OR REPLACE FUNCTION public.save_scale_preset(
  p_name TEXT,
  p_description TEXT DEFAULT '',
  p_config JSONB DEFAULT '{}'::jsonb
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_code TEXT := 'SC-' || UPPER(SUBSTRING(REPLACE(gen_random_uuid()::TEXT, '-', '') FROM 1 FOR 6));
  v_row public.scale_custom_presets;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[AUTH_REQUIRED] Sign in to save cloud presets.';
  END IF;
  INSERT INTO public.scale_custom_presets (owner_id, share_code, name, description, config)
  VALUES (v_uid, v_code, LEFT(COALESCE(NULLIF(TRIM(p_name), ''), 'Custom Challenge'), 60), LEFT(COALESCE(p_description, ''), 140), COALESCE(p_config, '{}'::jsonb))
  RETURNING * INTO v_row;
  RETURN to_jsonb(v_row);
END;
$$;

REVOKE ALL ON FUNCTION
  public.is_scale_room_member(UUID, UUID),
  public._scale_region_from_pokemon(TEXT, INTEGER),
  public._scale_get_pokemon_profile(INTEGER),
  public._scale_query_eligible_ids(JSONB),
  public._scale_evaluate_guess_server(INTEGER, INTEGER, JSONB),
  public._scale_spawn_round(UUID, UUID, INTEGER, INTEGER[], INTEGER[], JSONB),
  public.create_scale_room(TEXT, JSONB, TEXT, INTEGER),
  public.join_scale_room(TEXT),
  public.set_scale_player_ready(UUID, BOOLEAN),
  public.start_scale_match(UUID),
  public.get_scale_match_state(UUID),
  public.submit_scale_guess(UUID, INTEGER, BOOLEAN),
  public.advance_scale_round(UUID),
  public.join_scale_matchmaking(TEXT, TEXT, JSONB),
  public.poll_scale_matchmaking(),
  public.cancel_scale_matchmaking(),
  public.save_scale_preset(TEXT, TEXT, JSONB)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
  public.create_scale_room(TEXT, JSONB, TEXT, INTEGER),
  public.join_scale_room(TEXT),
  public.set_scale_player_ready(UUID, BOOLEAN),
  public.start_scale_match(UUID),
  public.get_scale_match_state(UUID),
  public.submit_scale_guess(UUID, INTEGER, BOOLEAN),
  public.advance_scale_round(UUID),
  public.join_scale_matchmaking(TEXT, TEXT, JSONB),
  public.poll_scale_matchmaking(),
  public.cancel_scale_matchmaking(),
  public.save_scale_preset(TEXT, TEXT, JSONB)
TO authenticated;
