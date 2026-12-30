-- ============================================================================
-- Migration 049: PokéCatch 2.0 — Exploration world, habitats, shared world clock,
-- server-validated encounters / catches, discoveries, journal, missions, milestones.
--
-- * Config tables are seeded by migration 050 (generated from src/catch/world/worldConfig.js).
-- * World state (season / time of day / weather) is a PURE FUNCTION of UTC time, identical to
--   src/catch/world/worldClock.js, so every client and the server always agree.
-- * Players never write progress tables directly: every mutation goes through SECURITY DEFINER
--   RPCs that validate ownership, expiry, idempotency and rewards.
-- * Existing caught_pokemon rows are preserved; they are back-filled into catch_discoveries.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ---------------------------------------------------------------------------
-- 1. Configuration tables (public read-only reference data)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.catch_world_config (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  epoch TIMESTAMPTZ NOT NULL DEFAULT TIMESTAMPTZ '2024-01-01 00:00:00+00',
  season_length_hours INTEGER NOT NULL DEFAULT 72 CHECK (season_length_hours > 0),
  day_length_minutes INTEGER NOT NULL DEFAULT 96 CHECK (day_length_minutes > 3),
  weather_window_minutes INTEGER NOT NULL DEFAULT 30 CHECK (weather_window_minutes > 0),
  missions_daily INTEGER NOT NULL DEFAULT 3,
  missions_weekly INTEGER NOT NULL DEFAULT 2,
  legendary_cooldown_minutes INTEGER NOT NULL DEFAULT 60,
  encounter_ttl_seconds INTEGER NOT NULL DEFAULT 1200,
  alternate_form_weight NUMERIC NOT NULL DEFAULT 0.45,
  max_rule_boost NUMERIC NOT NULL DEFAULT 3
);
INSERT INTO public.catch_world_config (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.catch_destinations (
  id TEXT PRIMARY KEY,
  sort_order INTEGER NOT NULL,
  name TEXT NOT NULL,
  tagline TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  type_affinity JSONB NOT NULL DEFAULT '{}'::jsonb,
  weather_weights JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE IF NOT EXISTS public.catch_world_modifiers (
  kind TEXT NOT NULL CHECK (kind IN ('season', 'time', 'weather', 'season_weather')),
  key TEXT NOT NULL,
  modifiers JSONB NOT NULL DEFAULT '{}'::jsonb,
  PRIMARY KEY (kind, key)
);

CREATE TABLE IF NOT EXISTS public.catch_rarity_config (
  rarity TEXT PRIMARY KEY,
  rank INTEGER NOT NULL,
  tier_weight NUMERIC NOT NULL,
  base_catch_rate NUMERIC NOT NULL,
  coin_bonus INTEGER NOT NULL DEFAULT 0,
  xp_bonus INTEGER NOT NULL DEFAULT 0,
  min_level INTEGER NOT NULL DEFAULT 1,
  bst_min INTEGER
);

CREATE TABLE IF NOT EXISTS public.catch_special_rules (
  id TEXT PRIMARY KEY,
  sort_order INTEGER NOT NULL,
  types TEXT[],
  destinations TEXT[],
  seasons TEXT[],
  weathers TEXT[],
  times TEXT[],
  boost NUMERIC NOT NULL DEFAULT 1,
  mythical_only BOOLEAN NOT NULL DEFAULT false,
  label TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS public.catch_mission_templates (
  key TEXT PRIMARY KEY,
  sort_order INTEGER NOT NULL,
  period TEXT NOT NULL CHECK (period IN ('daily', 'weekly')),
  event TEXT NOT NULL CHECK (event IN ('seen', 'caught', 'visit')),
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  filter JSONB NOT NULL DEFAULT '{}'::jsonb,
  distinct_by TEXT CHECK (distinct_by IS NULL OR distinct_by IN ('species', 'destination')),
  target INTEGER NOT NULL CHECK (target > 0),
  coins INTEGER NOT NULL DEFAULT 0,
  xp INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS public.catch_milestones (
  key TEXT PRIMARY KEY,
  sort_order INTEGER NOT NULL,
  stat TEXT NOT NULL CHECK (stat IN ('discovered', 'caught', 'destinations', 'rare')),
  target INTEGER NOT NULL CHECK (target > 0),
  title TEXT NOT NULL,
  coins INTEGER NOT NULL DEFAULT 0,
  xp INTEGER NOT NULL DEFAULT 0
);

-- ---------------------------------------------------------------------------
-- 2. Player tables (written ONLY through SECURITY DEFINER RPCs)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.catch_encounters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  destination_id TEXT NOT NULL REFERENCES public.catch_destinations(id),
  pokemon_id INTEGER NOT NULL,
  species_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  display_name TEXT NOT NULL,
  primary_type TEXT NOT NULL,
  secondary_type TEXT,
  rarity TEXT NOT NULL REFERENCES public.catch_rarity_config(rarity),
  bst INTEGER NOT NULL DEFAULT 300,
  level INTEGER NOT NULL,
  cp INTEGER NOT NULL,
  is_shiny BOOLEAN NOT NULL DEFAULT false,
  gender TEXT NOT NULL DEFAULT 'Male',
  conditions JSONB NOT NULL DEFAULT '{}'::jsonb,
  special_rule_id TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'caught', 'expired')),
  attempts INTEGER NOT NULL DEFAULT 0,
  issued_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  seen_at TIMESTAMPTZ,
  resolved_at TIMESTAMPTZ,
  caught_pokemon_id UUID,
  result JSONB
);
CREATE INDEX IF NOT EXISTS idx_catch_encounters_user_status ON public.catch_encounters (user_id, status, expires_at);
CREATE INDEX IF NOT EXISTS idx_catch_encounters_user_issued ON public.catch_encounters (user_id, issued_at DESC);

CREATE TABLE IF NOT EXISTS public.catch_discoveries (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  pokemon_id INTEGER NOT NULL,
  species_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  display_name TEXT NOT NULL,
  primary_type TEXT,
  secondary_type TEXT,
  artwork_url TEXT,
  best_rarity TEXT NOT NULL DEFAULT 'common',
  caught BOOLEAN NOT NULL DEFAULT false,
  times_seen INTEGER NOT NULL DEFAULT 0,
  times_caught INTEGER NOT NULL DEFAULT 0,
  first_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  first_seen_destination TEXT,
  first_seen_conditions JSONB,
  first_caught_at TIMESTAMPTZ,
  first_caught_destination TEXT,
  PRIMARY KEY (user_id, pokemon_id)
);
CREATE INDEX IF NOT EXISTS idx_catch_discoveries_user_species ON public.catch_discoveries (user_id, species_id);

CREATE TABLE IF NOT EXISTS public.catch_destination_progress (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  destination_id TEXT NOT NULL REFERENCES public.catch_destinations(id),
  visit_count INTEGER NOT NULL DEFAULT 0,
  first_visit_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_visit_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_visit_day DATE NOT NULL DEFAULT (now() AT TIME ZONE 'utc')::date,
  PRIMARY KEY (user_id, destination_id)
);

CREATE TABLE IF NOT EXISTS public.catch_exploration_profile (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  rare_found INTEGER NOT NULL DEFAULT 0,
  legendary_cooldown_until TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.catch_journal (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('visit', 'seen', 'caught', 'milestone', 'mission')),
  destination_id TEXT,
  pokemon_id INTEGER,
  species_id INTEGER,
  display_name TEXT,
  primary_type TEXT,
  secondary_type TEXT,
  rarity TEXT,
  rarity_rank INTEGER,
  is_new BOOLEAN NOT NULL DEFAULT false,
  is_rare BOOLEAN NOT NULL DEFAULT false,
  season TEXT,
  weather TEXT,
  time_slot TEXT,
  meta JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_catch_journal_user_time ON public.catch_journal (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_catch_journal_user_kind ON public.catch_journal (user_id, kind, created_at DESC);

CREATE TABLE IF NOT EXISTS public.catch_mission_claims (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  mission_key TEXT NOT NULL REFERENCES public.catch_mission_templates(key),
  period_start DATE NOT NULL,
  claimed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, mission_key, period_start)
);

CREATE TABLE IF NOT EXISTS public.catch_milestone_claims (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  milestone_key TEXT NOT NULL REFERENCES public.catch_milestones(key),
  claimed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, milestone_key)
);

-- Idempotent reward ledger: a (user, source, ref) triple can only ever be credited once.
CREATE TABLE IF NOT EXISTS public.catch_reward_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  source TEXT NOT NULL,
  ref_key TEXT NOT NULL,
  coins INTEGER NOT NULL DEFAULT 0 CHECK (coins >= 0),
  xp INTEGER NOT NULL DEFAULT 0 CHECK (xp >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, source, ref_key)
);

-- caught_pokemon <- encounter link (NULL for legacy catches) prevents duplicate catches per encounter.
ALTER TABLE public.caught_pokemon ADD COLUMN IF NOT EXISTS encounter_id UUID;
CREATE UNIQUE INDEX IF NOT EXISTS uq_caught_pokemon_encounter
  ON public.caught_pokemon (encounter_id) WHERE encounter_id IS NOT NULL;

-- ---------------------------------------------------------------------------
-- 3. Row Level Security
-- ---------------------------------------------------------------------------
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'catch_world_config', 'catch_destinations', 'catch_world_modifiers', 'catch_rarity_config',
    'catch_special_rules', 'catch_mission_templates', 'catch_milestones'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS "catch config readable" ON public.%I', t);
    EXECUTE format('CREATE POLICY "catch config readable" ON public.%I FOR SELECT USING (true)', t);
    EXECUTE format('GRANT SELECT ON public.%I TO anon, authenticated', t);
  END LOOP;

  FOREACH t IN ARRAY ARRAY[
    'catch_encounters', 'catch_discoveries', 'catch_destination_progress', 'catch_exploration_profile',
    'catch_journal', 'catch_mission_claims', 'catch_milestone_claims', 'catch_reward_ledger'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS "catch own rows readable" ON public.%I', t);
    EXECUTE format('CREATE POLICY "catch own rows readable" ON public.%I FOR SELECT USING (auth.uid() = user_id)', t);
    -- No INSERT/UPDATE/DELETE policies: all writes happen in SECURITY DEFINER RPCs.
    EXECUTE format('REVOKE INSERT, UPDATE, DELETE ON public.%I FROM anon, authenticated', t);
    EXECUTE format('GRANT SELECT ON public.%I TO authenticated', t);
  END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- 4. Pure helper functions (mirror src/catch/world/*.js)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.catch_world_hash01(p_window BIGINT, p_dest_index INTEGER, p_season_index INTEGER)
RETURNS DOUBLE PRECISION
LANGUAGE plpgsql IMMUTABLE
AS $$
DECLARE h BIGINT;
BEGIN
  h := ((p_window % 1000003) * 48271 + (p_dest_index + 1) * 7919 + p_season_index::BIGINT * 104729) % 2147483647;
  h := (h * 48271) % 2147483647;
  h := (h * 48271) % 2147483647;
  RETURN h::DOUBLE PRECISION / 2147483647;
END;
$$;

CREATE OR REPLACE FUNCTION public.catch_type_mod(p_mods JSONB, p_t1 TEXT, p_t2 TEXT)
RETURNS NUMERIC
LANGUAGE sql IMMUTABLE
AS $$
  SELECT GREATEST(
    COALESCE((p_mods ->> p_t1)::NUMERIC, 1),
    CASE WHEN p_t2 IS NULL THEN 0 ELSE COALESCE((p_mods ->> p_t2)::NUMERIC, 1) END
  );
$$;

CREATE OR REPLACE FUNCTION public.catch_affinity(p_aff JSONB, p_t1 TEXT, p_t2 TEXT)
RETURNS NUMERIC
LANGUAGE plpgsql IMMUTABLE
AS $$
DECLARE a1 NUMERIC; a2 NUMERIC; mx NUMERIC;
BEGIN
  a1 := COALESCE((p_aff ->> p_t1)::NUMERIC, 0);
  a2 := CASE WHEN p_t2 IS NULL THEN 0 ELSE COALESCE((p_aff ->> p_t2)::NUMERIC, 0) END;
  mx := GREATEST(a1, a2);
  IF mx <= 0 THEN RETURN 0; END IF;
  IF p_t2 IS NOT NULL AND a1 > 0 AND a2 > 0 THEN RETURN mx * 1.25; END IF;
  RETURN mx;
END;
$$;

CREATE OR REPLACE FUNCTION public.catch_classify_rarity(p_legendary BOOLEAN, p_mythical BOOLEAN, p_bst INTEGER)
RETURNS TEXT
LANGUAGE sql STABLE
AS $$
  SELECT CASE
    WHEN COALESCE(p_mythical, false) THEN 'mythical'
    WHEN COALESCE(p_legendary, false) THEN 'legendary'
    WHEN COALESCE(p_bst, 0) >= (SELECT bst_min FROM public.catch_rarity_config WHERE rarity = 'epic') THEN 'epic'
    WHEN COALESCE(p_bst, 0) >= (SELECT bst_min FROM public.catch_rarity_config WHERE rarity = 'very_rare') THEN 'very_rare'
    WHEN COALESCE(p_bst, 0) >= (SELECT bst_min FROM public.catch_rarity_config WHERE rarity = 'rare') THEN 'rare'
    WHEN COALESCE(p_bst, 0) >= (SELECT bst_min FROM public.catch_rarity_config WHERE rarity = 'uncommon') THEN 'uncommon'
    ELSE 'common'
  END;
$$;

-- Deterministic world state for a destination at an instant. Mirrors getWorldState() in worldClock.js.
CREATE OR REPLACE FUNCTION public.catch_world_state(p_destination TEXT, p_at TIMESTAMPTZ DEFAULT now())
RETURNS JSONB
LANGUAGE plpgsql STABLE
AS $$
DECLARE
  cfg public.catch_world_config%ROWTYPE;
  dest public.catch_destinations%ROWTYPE;
  v_secs DOUBLE PRECISION;
  v_season_idx INTEGER;
  v_slot INTEGER;
  v_window BIGINT;
  v_minutes BIGINT;
  v_into BIGINT;
  v_seasons TEXT[] := ARRAY['spring', 'summer', 'autumn', 'winter'];
  v_slots TEXT[] := ARRAY['morning', 'afternoon', 'evening', 'night'];
  v_weathers TEXT[] := ARRAY['sunny', 'rain', 'thunderstorm', 'snow', 'fog', 'windy', 'aurora', 'sandstorm', 'ashfall'];
  v_shift JSONB;
  v_w TEXT;
  v_wt NUMERIC;
  v_total NUMERIC := 0;
  v_acc NUMERIC := 0;
  v_r DOUBLE PRECISION;
  v_weather TEXT := NULL;
  v_last TEXT := NULL;
BEGIN
  SELECT * INTO cfg FROM public.catch_world_config WHERE id = 1;
  SELECT * INTO dest FROM public.catch_destinations WHERE id = p_destination;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'unknown_destination';
  END IF;

  v_secs := extract(epoch FROM (p_at - cfg.epoch));
  v_season_idx := (((floor(floor(v_secs / 3600) / cfg.season_length_hours))::BIGINT % 4) + 4)::INTEGER % 4;
  v_minutes := floor(v_secs / 60)::BIGINT;
  v_into := ((v_minutes % cfg.day_length_minutes) + cfg.day_length_minutes) % cfg.day_length_minutes;
  v_slot := LEAST(3, floor((v_into::DOUBLE PRECISION / cfg.day_length_minutes) * 4)::INTEGER);
  v_window := floor(v_secs / (cfg.weather_window_minutes * 60))::BIGINT;

  SELECT modifiers INTO v_shift FROM public.catch_world_modifiers
   WHERE kind = 'season_weather' AND key = v_seasons[v_season_idx + 1];
  v_shift := COALESCE(v_shift, '{}'::jsonb);

  FOREACH v_w IN ARRAY v_weathers LOOP
    v_wt := COALESCE((dest.weather_weights ->> v_w)::NUMERIC, 0) * COALESCE((v_shift ->> v_w)::NUMERIC, 1);
    IF v_wt > 0 THEN v_total := v_total + v_wt; END IF;
  END LOOP;

  v_r := public.catch_world_hash01(v_window, dest.sort_order, v_season_idx) * v_total;
  FOREACH v_w IN ARRAY v_weathers LOOP
    v_wt := COALESCE((dest.weather_weights ->> v_w)::NUMERIC, 0) * COALESCE((v_shift ->> v_w)::NUMERIC, 1);
    IF v_wt > 0 THEN
      v_acc := v_acc + v_wt;
      v_last := v_w;
      IF v_weather IS NULL AND v_r < v_acc THEN v_weather := v_w; END IF;
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'destination_id', p_destination,
    'season', v_seasons[v_season_idx + 1],
    'time_slot', v_slots[v_slot + 1],
    'weather', COALESCE(v_weather, v_last),
    'weather_window', v_window,
    'server_time', p_at
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.catch_world_clock()
RETURNS TIMESTAMPTZ
LANGUAGE sql STABLE
AS $$ SELECT now(); $$;

-- Best matching special-rule boost for a legendary/mythical (NULL = not eligible).
CREATE OR REPLACE FUNCTION public.catch_rule_boost(
  p_types TEXT[], p_dest TEXT, p_season TEXT, p_weather TEXT, p_time TEXT, p_level INTEGER, p_rarity TEXT
) RETURNS TABLE (boost NUMERIC, rule_id TEXT)
LANGUAGE sql STABLE
AS $$
  SELECT LEAST(r.boost, (SELECT max_rule_boost FROM public.catch_world_config WHERE id = 1)), r.id
    FROM public.catch_special_rules r
   WHERE (NOT r.mythical_only OR p_rarity = 'mythical')
     AND (r.types IS NULL OR r.types && p_types)
     AND (r.destinations IS NULL OR p_dest = ANY (r.destinations))
     AND (r.seasons IS NULL OR p_season = ANY (r.seasons))
     AND (r.weathers IS NULL OR p_weather = ANY (r.weathers))
     AND (r.times IS NULL OR p_time = ANY (r.times))
     AND p_level >= COALESCE((SELECT min_level FROM public.catch_rarity_config WHERE rarity = p_rarity), 1)
   ORDER BY r.boost DESC, r.sort_order
   LIMIT 1;
$$;

-- Weighted species pool for the given world conditions. Mirrors buildTierPools() in habitatEngine.js.
CREATE OR REPLACE FUNCTION public.catch_pool_weights(
  p_dest TEXT, p_season TEXT, p_weather TEXT, p_time TEXT, p_level INTEGER, p_allow_legend BOOLEAN
) RETURNS TABLE (
  pokemon_id INTEGER, species_id INTEGER, name TEXT, display_name TEXT, primary_type TEXT, secondary_type TEXT,
  bst INTEGER, rarity TEXT, weight NUMERIC, boost NUMERIC, rule_id TEXT, artwork_url TEXT
)
LANGUAGE plpgsql STABLE
AS $$
DECLARE
  dest public.catch_destinations%ROWTYPE;
  cfg public.catch_world_config%ROWTYPE;
  m_season JSONB; m_time JSONB; m_weather JSONB;
BEGIN
  SELECT * INTO dest FROM public.catch_destinations WHERE id = p_dest;
  IF NOT FOUND THEN RAISE EXCEPTION 'unknown_destination'; END IF;
  SELECT * INTO cfg FROM public.catch_world_config WHERE id = 1;
  SELECT modifiers INTO m_season FROM public.catch_world_modifiers WHERE kind = 'season' AND key = p_season;
  SELECT modifiers INTO m_time FROM public.catch_world_modifiers WHERE kind = 'time' AND key = p_time;
  SELECT modifiers INTO m_weather FROM public.catch_world_modifiers WHERE kind = 'weather' AND key = p_weather;

  RETURN QUERY
  WITH base AS (
    SELECT c.id AS pid, c.species_id AS sid, c.name AS nm, c.display_name AS dn,
           lower(c.primary_type) AS t1, lower(c.secondary_type) AS t2,
           COALESCE(c.base_stat_total, 300)::INTEGER AS bst_v,
           public.catch_classify_rarity(c.is_legendary, c.is_mythical, c.base_stat_total) AS rar,
           c.official_artwork_url AS art,
           ((COALESCE(lower(c.form_classification), 'standard') NOT IN ('standard', 'base', ''))
             OR (c.id > 10000 AND c.id <> c.species_id)) AS is_alt
      FROM public.pokemon_catalogue_view c
     WHERE c.primary_type IS NOT NULL
       AND COALESCE(c.form_classification, 'standard') !~* '(mega|gigantamax|gmax|primal|eternamax|totem|ultra-burst|battle-bond)'
       AND COALESCE(c.name, '') !~* '(mega|gigantamax|gmax|primal|eternamax|totem|ultra-burst|battle-bond)'
  ), scored AS (
    SELECT b.*,
           CASE WHEN b.rar IN ('legendary', 'mythical')
                THEN GREATEST(public.catch_affinity(dest.type_affinity, b.t1, b.t2), 1)
                ELSE public.catch_affinity(dest.type_affinity, b.t1, b.t2) END AS aff
      FROM base b
  ), weighted AS (
    SELECT s.*,
           s.aff * (CASE WHEN s.is_alt THEN cfg.alternate_form_weight ELSE 1 END)
             * public.catch_type_mod(m_season, s.t1, s.t2)
             * public.catch_type_mod(m_time, s.t1, s.t2)
             * public.catch_type_mod(m_weather, s.t1, s.t2) AS w
      FROM scored s
     WHERE s.aff > 0
  )
  SELECT w.pid, w.sid, w.nm, w.dn, w.t1, w.t2, w.bst_v, w.rar, w.w, 1::NUMERIC, NULL::TEXT, w.art
    FROM weighted w
   WHERE w.rar NOT IN ('legendary', 'mythical')
  UNION ALL
  SELECT w.pid, w.sid, w.nm, w.dn, w.t1, w.t2, w.bst_v, w.rar, w.w, rb.boost, rb.rule_id, w.art
    FROM weighted w
   CROSS JOIN LATERAL public.catch_rule_boost(
          ARRAY_REMOVE(ARRAY[w.t1, w.t2], NULL), p_dest, p_season, p_weather, p_time, p_level, w.rar
        ) rb
   WHERE p_allow_legend AND w.rar IN ('legendary', 'mythical');
END;
$$;

-- ---------------------------------------------------------------------------
-- 5. RPC: issue server-authoritative encounters for a destination
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.catch_issue_encounters(p_destination TEXT, p_count INTEGER DEFAULT 5)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user UUID := auth.uid();
  cfg public.catch_world_config%ROWTYPE;
  v_world JSONB;
  v_discovered INTEGER;
  v_level INTEGER;
  v_cooldown TIMESTAMPTZ;
  v_allow_legend BOOLEAN;
  v_recent INTEGER;
  v_chosen INTEGER[] := ARRAY[]::INTEGER[];
  v_out JSONB := '[]'::jsonb;
  v_tier TEXT;
  v_tier_total NUMERIC;
  v_acc NUMERIC;
  v_r DOUBLE PRECISION;
  rec RECORD;
  pick RECORD;
  v_level_mon INTEGER;
  v_cp INTEGER;
  v_shiny BOOLEAN;
  v_enc_id UUID;
  v_today DATE := (now() AT TIME ZONE 'utc')::date;
  v_prev public.catch_destination_progress%ROWTYPE;
  v_visit_xp INTEGER := 0;
  v_visit_new BOOLEAN := false;
  v_pool JSONB;
  v_legend_ok BOOLEAN;
  i INTEGER;
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'not_authenticated'; END IF;
  IF p_count IS NULL OR p_count < 1 OR p_count > 8 THEN RAISE EXCEPTION 'invalid_count'; END IF;
  SELECT * INTO cfg FROM public.catch_world_config WHERE id = 1;
  IF NOT EXISTS (SELECT 1 FROM public.catch_destinations WHERE id = p_destination) THEN
    RAISE EXCEPTION 'unknown_destination';
  END IF;

  -- Abuse guard: at most 60 encounters issued per 10 minutes.
  SELECT count(*) INTO v_recent FROM public.catch_encounters
   WHERE user_id = v_user AND issued_at > now() - interval '10 minutes';
  IF v_recent + p_count > 60 THEN RAISE EXCEPTION 'rate_limited'; END IF;

  UPDATE public.catch_encounters SET status = 'expired'
   WHERE user_id = v_user AND status = 'active' AND expires_at < now();

  v_world := public.catch_world_state(p_destination, now());

  -- Daily destination visit (once per UTC day per destination).
  SELECT * INTO v_prev FROM public.catch_destination_progress
   WHERE user_id = v_user AND destination_id = p_destination FOR UPDATE;
  IF NOT FOUND THEN
    INSERT INTO public.catch_destination_progress (user_id, destination_id, visit_count, last_visit_day)
    VALUES (v_user, p_destination, 1, v_today);
    v_visit_new := true;
  ELSIF v_prev.last_visit_day <> v_today THEN
    UPDATE public.catch_destination_progress
       SET visit_count = visit_count + 1, last_visit_at = now(), last_visit_day = v_today
     WHERE user_id = v_user AND destination_id = p_destination;
    v_visit_new := true;
  END IF;
  IF v_visit_new THEN
    v_visit_xp := 10;
    INSERT INTO public.catch_journal (user_id, kind, destination_id, season, weather, time_slot, is_new)
    VALUES (v_user, 'visit', p_destination, v_world ->> 'season', v_world ->> 'weather', v_world ->> 'time_slot', v_prev.user_id IS NULL);
    INSERT INTO public.catch_reward_ledger (user_id, source, ref_key, xp)
    VALUES (v_user, 'visit', p_destination || ':' || v_today::TEXT, v_visit_xp)
    ON CONFLICT (user_id, source, ref_key) DO NOTHING;
  END IF;

  SELECT count(*) INTO v_discovered FROM public.catch_discoveries WHERE user_id = v_user;
  v_level := 1 + (v_discovered / 10);
  INSERT INTO public.catch_exploration_profile (user_id) VALUES (v_user) ON CONFLICT (user_id) DO NOTHING;
  SELECT legendary_cooldown_until INTO v_cooldown FROM public.catch_exploration_profile WHERE user_id = v_user;
  v_allow_legend := v_cooldown IS NULL OR v_cooldown < now();

  -- Build the weighted pool ONCE per batch (the SQL mirrors buildTierPools in habitatEngine.js).
  SELECT COALESCE(jsonb_agg(to_jsonb(pw)), '[]'::jsonb) INTO v_pool
    FROM public.catch_pool_weights(
      p_destination, v_world ->> 'season', v_world ->> 'weather', v_world ->> 'time_slot', v_level, v_allow_legend
    ) pw;
  v_legend_ok := v_allow_legend;

  -- Build the weighted pool ONCE per batch (the SQL mirrors buildTierPools in habitatEngine.js).
  SELECT COALESCE(jsonb_agg(to_jsonb(pw)), '[]'::jsonb) INTO v_pool
    FROM public.catch_pool_weights(
      p_destination, v_world ->> 'season', v_world ->> 'weather', v_world ->> 'time_slot', v_level, v_allow_legend
    ) pw;
  v_legend_ok := v_allow_legend;

  FOR i IN 1..p_count LOOP
    -- Stage 1: choose a rarity tier from the weighted tier table (legend tiers only if eligible).
    SELECT sum(q.tw) INTO v_tier_total FROM (
      SELECT rc.tier_weight * (CASE WHEN x.rarity IN ('legendary', 'mythical') THEN max(x.boost) ELSE 1 END) AS tw
        FROM jsonb_to_recordset(v_pool) AS x(
          pokemon_id INTEGER, species_id INTEGER, name TEXT, display_name TEXT, primary_type TEXT, secondary_type TEXT,
          bst INTEGER, rarity TEXT, weight NUMERIC, boost NUMERIC, rule_id TEXT, artwork_url TEXT)
        JOIN public.catch_rarity_config rc ON rc.rarity = x.rarity
       WHERE x.pokemon_id <> ALL (v_chosen)
         AND (v_legend_ok OR x.rarity NOT IN ('legendary', 'mythical'))
       GROUP BY x.rarity, rc.tier_weight
    ) q;
    EXIT WHEN v_tier_total IS NULL OR v_tier_total <= 0;

    v_r := random() * v_tier_total;
    v_acc := 0;
    v_tier := NULL;
    FOR rec IN
      SELECT x.rarity AS rarity, rc.rank AS rk,
             rc.tier_weight * (CASE WHEN x.rarity IN ('legendary', 'mythical') THEN max(x.boost) ELSE 1 END) AS tw
        FROM jsonb_to_recordset(v_pool) AS x(
          pokemon_id INTEGER, species_id INTEGER, name TEXT, display_name TEXT, primary_type TEXT, secondary_type TEXT,
          bst INTEGER, rarity TEXT, weight NUMERIC, boost NUMERIC, rule_id TEXT, artwork_url TEXT)
        JOIN public.catch_rarity_config rc ON rc.rarity = x.rarity
       WHERE x.pokemon_id <> ALL (v_chosen)
         AND (v_legend_ok OR x.rarity NOT IN ('legendary', 'mythical'))
       GROUP BY x.rarity, rc.rank, rc.tier_weight
       ORDER BY rc.rank
    LOOP
      v_acc := v_acc + rec.tw;
      v_tier := rec.rarity;
      EXIT WHEN v_r < v_acc;
    END LOOP;

    -- Stage 2: weighted species pick inside the chosen tier.
    v_r := random();
    SELECT q.* INTO pick FROM (
      SELECT x.*, sum(x.weight) OVER (ORDER BY x.pokemon_id) AS cum, sum(x.weight) OVER () AS tot
        FROM jsonb_to_recordset(v_pool) AS x(
          pokemon_id INTEGER, species_id INTEGER, name TEXT, display_name TEXT, primary_type TEXT, secondary_type TEXT,
          bst INTEGER, rarity TEXT, weight NUMERIC, boost NUMERIC, rule_id TEXT, artwork_url TEXT)
       WHERE x.rarity = v_tier AND x.pokemon_id <> ALL (v_chosen)
    ) q
    WHERE q.cum > v_r * q.tot
    ORDER BY q.cum
    LIMIT 1;
    IF NOT FOUND THEN CONTINUE; END IF;

    v_chosen := v_chosen || pick.pokemon_id;
    IF pick.rarity IN ('legendary', 'mythical') THEN
      v_legend_ok := false; -- max one legend per batch
      UPDATE public.catch_exploration_profile
         SET legendary_cooldown_until = now() + make_interval(mins => cfg.legendary_cooldown_minutes), updated_at = now()
       WHERE user_id = v_user;
    END IF;

    v_shiny := random() < (1.0 / 64);
    v_level_mon := GREATEST(5, LEAST(60, round(8 + (GREATEST(150, pick.bst)::NUMERIC / 680) * 34 + random() * 14)::INTEGER));
    v_cp := GREATEST(65, round(GREATEST(150, pick.bst) * (0.5 + v_level_mon * 0.068) * (0.9 + random() * 0.2))::INTEGER);

    INSERT INTO public.catch_encounters (
      user_id, destination_id, pokemon_id, species_id, name, display_name, primary_type, secondary_type,
      rarity, bst, level, cp, is_shiny, gender, conditions, special_rule_id, expires_at
    ) VALUES (
      v_user, p_destination, pick.pokemon_id, pick.species_id, pick.name, pick.display_name,
      pick.primary_type, pick.secondary_type, pick.rarity, pick.bst, v_level_mon, v_cp, v_shiny,
      CASE WHEN random() > 0.45 THEN 'Male' ELSE 'Female' END,
      jsonb_build_object('season', v_world ->> 'season', 'weather', v_world ->> 'weather', 'timeSlot', v_world ->> 'time_slot'),
      pick.rule_id, now() + make_interval(secs => cfg.encounter_ttl_seconds)
    ) RETURNING id INTO v_enc_id;

    v_out := v_out || jsonb_build_object(
      'server_encounter_id', v_enc_id,
      'pokemon_id', pick.pokemon_id,
      'species_id', pick.species_id,
      'name', pick.name,
      'display_name', pick.display_name,
      'primary_type', pick.primary_type,
      'secondary_type', pick.secondary_type,
      'rarity', pick.rarity,
      'bst', pick.bst,
      'level', v_level_mon,
      'cp', v_cp,
      'is_shiny', v_shiny,
      'artwork_url', pick.artwork_url,
      'special_rule_id', pick.rule_id,
      'expires_at', now() + make_interval(secs => cfg.encounter_ttl_seconds)
    );
  END LOOP;

  RETURN jsonb_build_object(
    'world', v_world,
    'exploration_level', v_level,
    'encounters', v_out,
    'visit', jsonb_build_object('new_today', v_visit_new, 'xp', v_visit_xp, 'coins', 0)
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- 6. RPC: mark an encounter as SEEN (discovery) — idempotent
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.catch_mark_seen(p_encounter UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user UUID := auth.uid();
  e public.catch_encounters%ROWTYPE;
  v_exists BOOLEAN;
  v_rank INTEGER;
  v_rare BOOLEAN;
  v_xp INTEGER := 0;
  v_coins INTEGER := 0;
  v_cond_bonus BOOLEAN;
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'not_authenticated'; END IF;
  SELECT * INTO e FROM public.catch_encounters WHERE id = p_encounter AND user_id = v_user FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'encounter_not_found'; END IF;
  IF e.seen_at IS NOT NULL THEN
    RETURN jsonb_build_object('already_seen', true, 'is_new', false, 'rewards', jsonb_build_object('xp', 0, 'coins', 0));
  END IF;
  IF e.status = 'expired' OR e.expires_at < now() THEN RAISE EXCEPTION 'encounter_expired'; END IF;

  SELECT rank INTO v_rank FROM public.catch_rarity_config WHERE rarity = e.rarity;
  v_rare := v_rank >= 2;
  SELECT EXISTS (SELECT 1 FROM public.catch_discoveries WHERE user_id = v_user AND pokemon_id = e.pokemon_id) INTO v_exists;

  UPDATE public.catch_encounters SET seen_at = now() WHERE id = e.id;

  INSERT INTO public.catch_discoveries (
    user_id, pokemon_id, species_id, name, display_name, primary_type, secondary_type, artwork_url,
    best_rarity, times_seen, first_seen_destination, first_seen_conditions
  ) VALUES (
    v_user, e.pokemon_id, e.species_id, e.name, e.display_name, e.primary_type, e.secondary_type,
    'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/' || e.pokemon_id || '.png',
    e.rarity, 1, e.destination_id, e.conditions
  )
  ON CONFLICT (user_id, pokemon_id) DO UPDATE
    SET times_seen = public.catch_discoveries.times_seen + 1,
        best_rarity = CASE WHEN (SELECT rank FROM public.catch_rarity_config WHERE rarity = EXCLUDED.best_rarity)
                              > (SELECT rank FROM public.catch_rarity_config WHERE rarity = public.catch_discoveries.best_rarity)
                           THEN EXCLUDED.best_rarity ELSE public.catch_discoveries.best_rarity END;

  INSERT INTO public.catch_journal (
    user_id, kind, destination_id, pokemon_id, species_id, display_name, primary_type, secondary_type,
    rarity, rarity_rank, is_new, is_rare, season, weather, time_slot
  ) VALUES (
    v_user, 'seen', e.destination_id, e.pokemon_id, e.species_id, e.display_name, e.primary_type, e.secondary_type,
    e.rarity, v_rank, NOT v_exists, v_rare, e.conditions ->> 'season', e.conditions ->> 'weather', e.conditions ->> 'timeSlot'
  );

  IF NOT v_exists THEN
    v_xp := 15 + CASE WHEN v_rare THEN 25 ELSE 0 END;
    v_coins := 10;
    v_cond_bonus := (e.conditions ->> 'weather') IN ('thunderstorm', 'fog', 'aurora') OR (e.conditions ->> 'timeSlot') = 'night';
    IF v_cond_bonus THEN v_xp := v_xp + 10; v_coins := v_coins + 5; END IF;
    IF v_rare THEN
      INSERT INTO public.catch_exploration_profile (user_id, rare_found) VALUES (v_user, 1)
      ON CONFLICT (user_id) DO UPDATE SET rare_found = public.catch_exploration_profile.rare_found + 1, updated_at = now();
    END IF;
    INSERT INTO public.catch_reward_ledger (user_id, source, ref_key, coins, xp)
    VALUES (v_user, 'discovery', e.pokemon_id::TEXT, v_coins, v_xp)
    ON CONFLICT (user_id, source, ref_key) DO NOTHING;
  END IF;

  RETURN jsonb_build_object(
    'already_seen', false, 'is_new', NOT v_exists, 'is_rare', v_rare,
    'rewards', jsonb_build_object('xp', v_xp, 'coins', v_coins)
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- 7. RPC: attempt a catch — the BACKEND decides success, never the animation
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.catch_attempt(
  p_encounter UUID, p_ball TEXT, p_berry TEXT DEFAULT NULL, p_throw TEXT DEFAULT 'hit'
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user UUID := auth.uid();
  e public.catch_encounters%ROWTYPE;
  rc public.catch_rarity_config%ROWTYPE;
  v_ball NUMERIC;
  v_berry NUMERIC := 1;
  v_throw NUMERIC;
  v_throw_xp INTEGER;
  v_chance NUMERIC;
  v_success BOOLEAN;
  v_new_species BOOLEAN;
  v_caught_id UUID;
  v_xp INTEGER;
  v_coins INTEGER;
  v_first_catch BOOLEAN;
  v_caught_row JSONB;
  v_result JSONB;
  v_ball_name TEXT;
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'not_authenticated'; END IF;

  v_ball := CASE p_ball WHEN 'poke-ball' THEN 1.0 WHEN 'great-ball' THEN 1.5 WHEN 'ultra-ball' THEN 2.0 ELSE NULL END;
  IF v_ball IS NULL THEN RAISE EXCEPTION 'invalid_ball'; END IF;
  v_ball_name := CASE p_ball WHEN 'poke-ball' THEN 'Poké Ball' WHEN 'great-ball' THEN 'Great Ball' ELSE 'Ultra Ball' END;
  IF p_berry IS NOT NULL THEN
    v_berry := CASE p_berry WHEN 'razz-berry' THEN 1.35 WHEN 'nanab-berry' THEN 1.1 ELSE NULL END;
    IF v_berry IS NULL THEN RAISE EXCEPTION 'invalid_berry'; END IF;
  END IF;
  v_throw := CASE p_throw WHEN 'excellent' THEN 1.6 WHEN 'great' THEN 1.3 WHEN 'nice' THEN 1.15 WHEN 'hit' THEN 1.0 ELSE NULL END;
  IF v_throw IS NULL THEN RAISE EXCEPTION 'invalid_throw'; END IF;
  v_throw_xp := CASE p_throw WHEN 'excellent' THEN 100 WHEN 'great' THEN 50 WHEN 'nice' THEN 25 ELSE 10 END;

  -- Row lock serialises repeated / concurrent requests for the same encounter.
  SELECT * INTO e FROM public.catch_encounters WHERE id = p_encounter AND user_id = v_user FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'encounter_not_found'; END IF;

  IF e.status = 'caught' THEN
    -- Idempotent replay: same outcome, no second reward, no second Pokémon.
    RETURN COALESCE(e.result, '{}'::jsonb) || jsonb_build_object('already_resolved', true, 'rewards', NULL);
  END IF;
  IF e.status = 'expired' OR e.expires_at < now() THEN
    UPDATE public.catch_encounters SET status = 'expired' WHERE id = e.id AND status = 'active';
    RAISE EXCEPTION 'encounter_expired';
  END IF;

  SELECT * INTO rc FROM public.catch_rarity_config WHERE rarity = e.rarity;
  v_chance := GREATEST(0.06, LEAST(0.97, round(rc.base_catch_rate * v_ball * v_berry * v_throw, 4)));
  v_success := random() <= v_chance;

  UPDATE public.catch_encounters SET attempts = attempts + 1 WHERE id = e.id;

  IF NOT v_success THEN
    RETURN jsonb_build_object('success', false, 'chance', v_chance, 'verified', true, 'already_resolved', false, 'rewards', NULL);
  END IF;

  SELECT NOT EXISTS (
    SELECT 1 FROM public.caught_pokemon cp
     WHERE cp.user_id = v_user AND cp.species_id = e.species_id AND COALESCE(cp.is_fusion, false) = false
  ) INTO v_new_species;

  v_xp := 100 + (e.level * 2) + v_throw_xp + rc.xp_bonus + CASE WHEN v_new_species THEN 75 ELSE 0 END;
  v_coins := LEAST(800, 60 + round(e.bst / 10.0)::INTEGER + rc.coin_bonus + CASE WHEN v_new_species THEN 40 ELSE 0 END);

  INSERT INTO public.caught_pokemon (
    user_id, pokemon_id, species_id, name, display_name, primary_type, secondary_type, cp, level,
    caught_biome, ball_used, artwork_url, gender, is_shiny, encounter_id
  ) VALUES (
    v_user, e.pokemon_id, e.species_id, e.name,
    CASE WHEN e.is_shiny AND e.display_name NOT ILIKE 'shiny %' THEN 'Shiny ' || e.display_name ELSE e.display_name END,
    e.primary_type, e.secondary_type, e.cp, e.level,
    (SELECT name FROM public.catch_destinations WHERE id = e.destination_id), v_ball_name,
    CASE WHEN e.is_shiny
         THEN 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/shiny/' || e.pokemon_id || '.png'
         ELSE 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/' || e.pokemon_id || '.png' END,
    e.gender, e.is_shiny, e.id
  )
  ON CONFLICT (encounter_id) WHERE encounter_id IS NOT NULL DO NOTHING
  RETURNING id INTO v_caught_id;

  IF v_caught_id IS NULL THEN
    SELECT id INTO v_caught_id FROM public.caught_pokemon WHERE encounter_id = e.id;
  END IF;
  SELECT to_jsonb(cp) INTO v_caught_row FROM public.caught_pokemon cp WHERE cp.id = v_caught_id;

  SELECT NOT COALESCE((SELECT caught FROM public.catch_discoveries WHERE user_id = v_user AND pokemon_id = e.pokemon_id), false)
    INTO v_first_catch;

  INSERT INTO public.catch_discoveries (
    user_id, pokemon_id, species_id, name, display_name, primary_type, secondary_type, artwork_url,
    best_rarity, caught, times_seen, times_caught, first_seen_destination, first_seen_conditions,
    first_caught_at, first_caught_destination
  ) VALUES (
    v_user, e.pokemon_id, e.species_id, e.name, e.display_name, e.primary_type, e.secondary_type,
    'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/' || e.pokemon_id || '.png',
    e.rarity, true, 1, 1, e.destination_id, e.conditions, now(), e.destination_id
  )
  ON CONFLICT (user_id, pokemon_id) DO UPDATE
    SET caught = true,
        times_caught = public.catch_discoveries.times_caught + 1,
        first_caught_at = COALESCE(public.catch_discoveries.first_caught_at, now()),
        first_caught_destination = COALESCE(public.catch_discoveries.first_caught_destination, e.destination_id);

  IF v_first_catch THEN
    v_xp := v_xp + 25;
    v_coins := v_coins + 25;
  END IF;

  INSERT INTO public.catch_journal (
    user_id, kind, destination_id, pokemon_id, species_id, display_name, primary_type, secondary_type,
    rarity, rarity_rank, is_new, is_rare, season, weather, time_slot
  ) VALUES (
    v_user, 'caught', e.destination_id, e.pokemon_id, e.species_id, e.display_name, e.primary_type, e.secondary_type,
    e.rarity, rc.rank, v_first_catch, rc.rank >= 2, e.conditions ->> 'season', e.conditions ->> 'weather', e.conditions ->> 'timeSlot'
  );

  INSERT INTO public.catch_reward_ledger (user_id, source, ref_key, coins, xp)
  VALUES (v_user, 'catch', e.id::TEXT, v_coins, v_xp)
  ON CONFLICT (user_id, source, ref_key) DO NOTHING;

  v_result := jsonb_build_object(
    'success', true, 'chance', v_chance, 'verified', true, 'already_resolved', false,
    'is_new_species', v_new_species, 'is_first_catch', v_first_catch,
    'rewards', jsonb_build_object('xp', v_xp, 'coins', v_coins, 'throwXp', v_throw_xp, 'candy', CASE WHEN rc.rank >= 4 THEN 5 ELSE 3 END, 'isNewSpecies', v_new_species),
    'caught_pokemon', v_caught_row
  );

  UPDATE public.catch_encounters
     SET status = 'caught', resolved_at = now(), caught_pokemon_id = v_caught_id, result = v_result - 'rewards'
   WHERE id = e.id;

  RETURN v_result;
END;
$$;

-- ---------------------------------------------------------------------------
-- 8. Missions (deterministic rotation, progress derived from verified journal rows)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.catch_active_missions(p_period TEXT, p_period_start DATE)
RETURNS TABLE (mission_key TEXT)
LANGUAGE sql STABLE
AS $$
  WITH t AS (
    SELECT m.key, (row_number() OVER (ORDER BY m.sort_order) - 1)::INTEGER AS idx
      FROM public.catch_mission_templates m WHERE m.period = p_period
  )
  SELECT t.key
    FROM t
   ORDER BY public.catch_world_hash01(
              floor(extract(epoch FROM (p_period_start::TIMESTAMP AT TIME ZONE 'UTC')) / 86400)::BIGINT,
              t.idx,
              CASE WHEN p_period = 'daily' THEN 1 ELSE 2 END),
            t.key
   LIMIT (SELECT CASE WHEN p_period = 'daily' THEN missions_daily ELSE missions_weekly END
            FROM public.catch_world_config WHERE id = 1);
$$;

CREATE OR REPLACE FUNCTION public.catch_mission_progress(p_user UUID, p_mission TEXT, p_period_start DATE)
RETURNS INTEGER
LANGUAGE plpgsql STABLE
SET search_path = public
AS $$
DECLARE
  m public.catch_mission_templates%ROWTYPE;
  v_end DATE;
  v_val INTEGER;
BEGIN
  SELECT * INTO m FROM public.catch_mission_templates WHERE key = p_mission;
  IF NOT FOUND THEN RETURN 0; END IF;
  v_end := p_period_start + CASE WHEN m.period = 'daily' THEN 1 ELSE 7 END;
  SELECT CASE m.distinct_by
           WHEN 'species' THEN count(DISTINCT j.species_id)
           WHEN 'destination' THEN count(DISTINCT j.destination_id)
           ELSE count(*) END
    INTO v_val
    FROM public.catch_journal j
   WHERE j.user_id = p_user
     AND j.kind = m.event
     AND j.created_at >= (p_period_start::TIMESTAMP AT TIME ZONE 'UTC')
     AND j.created_at < (v_end::TIMESTAMP AT TIME ZONE 'UTC')
     AND (m.filter ->> 'type' IS NULL OR j.primary_type = m.filter ->> 'type' OR j.secondary_type = m.filter ->> 'type')
     AND (m.filter ->> 'destination' IS NULL OR j.destination_id = m.filter ->> 'destination')
     AND (m.filter ->> 'time' IS NULL OR j.time_slot = m.filter ->> 'time')
     AND (m.filter ->> 'weather' IS NULL OR j.weather = m.filter ->> 'weather')
     AND (m.filter ->> 'minRarityRank' IS NULL OR COALESCE(j.rarity_rank, 0) >= (m.filter ->> 'minRarityRank')::INTEGER);
  RETURN LEAST(m.target, COALESCE(v_val, 0));
END;
$$;

CREATE OR REPLACE FUNCTION public.catch_mission_board()
RETURNS JSONB
LANGUAGE plpgsql STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user UUID := auth.uid();
  v_today DATE := (now() AT TIME ZONE 'utc')::date;
  v_week DATE := ((now() AT TIME ZONE 'utc')::date - ((extract(isodow FROM (now() AT TIME ZONE 'utc')::date)::INTEGER) - 1));
  v_out JSONB := '[]'::jsonb;
  r RECORD;
  v_start DATE;
  v_prog INTEGER;
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'not_authenticated'; END IF;
  FOR r IN
    SELECT m.*, 'daily'::TEXT AS p FROM public.catch_mission_templates m WHERE m.key IN (SELECT mission_key FROM public.catch_active_missions('daily', v_today))
    UNION ALL
    SELECT m.*, 'weekly'::TEXT FROM public.catch_mission_templates m WHERE m.key IN (SELECT mission_key FROM public.catch_active_missions('weekly', v_week))
  LOOP
    v_start := CASE WHEN r.p = 'daily' THEN v_today ELSE v_week END;
    v_prog := public.catch_mission_progress(v_user, r.key, v_start);
    v_out := v_out || jsonb_build_object(
      'key', r.key, 'period', r.p, 'title', r.title, 'desc', r.description, 'target', r.target,
      'coins', r.coins, 'xp', r.xp, 'progress', v_prog, 'complete', v_prog >= r.target,
      'period_start', v_start,
      'claimed', EXISTS (SELECT 1 FROM public.catch_mission_claims c WHERE c.user_id = v_user AND c.mission_key = r.key AND c.period_start = v_start)
    );
  END LOOP;
  RETURN v_out;
END;
$$;

CREATE OR REPLACE FUNCTION public.catch_claim_mission(p_mission TEXT, p_period_start DATE)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user UUID := auth.uid();
  m public.catch_mission_templates%ROWTYPE;
  v_today DATE := (now() AT TIME ZONE 'utc')::date;
  v_week DATE := ((now() AT TIME ZONE 'utc')::date - ((extract(isodow FROM (now() AT TIME ZONE 'utc')::date)::INTEGER) - 1));
  v_expected DATE;
  v_inserted INTEGER;
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'not_authenticated'; END IF;
  SELECT * INTO m FROM public.catch_mission_templates WHERE key = p_mission;
  IF NOT FOUND THEN RAISE EXCEPTION 'unknown_mission'; END IF;
  v_expected := CASE WHEN m.period = 'daily' THEN v_today ELSE v_week END;
  IF p_period_start <> v_expected THEN RAISE EXCEPTION 'mission_period_closed'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.catch_active_missions(m.period, v_expected) a WHERE a.mission_key = m.key) THEN
    RAISE EXCEPTION 'mission_not_active';
  END IF;
  IF public.catch_mission_progress(v_user, m.key, v_expected) < m.target THEN RAISE EXCEPTION 'mission_incomplete'; END IF;

  INSERT INTO public.catch_mission_claims (user_id, mission_key, period_start)
  VALUES (v_user, m.key, v_expected) ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  IF v_inserted = 0 THEN RAISE EXCEPTION 'already_claimed'; END IF;

  INSERT INTO public.catch_reward_ledger (user_id, source, ref_key, coins, xp)
  VALUES (v_user, 'mission', m.key || ':' || v_expected::TEXT, m.coins, m.xp)
  ON CONFLICT (user_id, source, ref_key) DO NOTHING;
  INSERT INTO public.catch_journal (user_id, kind, display_name, meta)
  VALUES (v_user, 'mission', m.title, jsonb_build_object('key', m.key, 'coins', m.coins, 'xp', m.xp));

  RETURN jsonb_build_object('claimed', true, 'rewards', jsonb_build_object('coins', m.coins, 'xp', m.xp), 'title', m.title);
END;
$$;

-- ---------------------------------------------------------------------------
-- 9. Milestones & summary
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.catch_exploration_summary()
RETURNS JSONB
LANGUAGE plpgsql STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user UUID := auth.uid();
  v_disc INTEGER; v_caught INTEGER; v_dest INTEGER; v_rare INTEGER; v_cool TIMESTAMPTZ;
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'not_authenticated'; END IF;
  SELECT count(*), count(*) FILTER (WHERE caught) INTO v_disc, v_caught FROM public.catch_discoveries WHERE user_id = v_user;
  SELECT count(*) INTO v_dest FROM public.catch_destination_progress WHERE user_id = v_user;
  SELECT COALESCE(rare_found, 0), legendary_cooldown_until INTO v_rare, v_cool
    FROM public.catch_exploration_profile WHERE user_id = v_user;
  RETURN jsonb_build_object(
    'discovered', v_disc, 'caught', v_caught, 'seen_not_caught', v_disc - v_caught,
    'destinations', v_dest, 'rare', COALESCE(v_rare, 0), 'level', 1 + (v_disc / 10),
    'legendary_cooldown_until', v_cool,
    'catalogue_total', (SELECT count(*) FROM public.pokemon_catalogue_view WHERE primary_type IS NOT NULL),
    'milestones', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'key', m.key, 'title', m.title, 'stat', m.stat, 'target', m.target, 'coins', m.coins, 'xp', m.xp,
        'value', LEAST(m.target, CASE m.stat WHEN 'discovered' THEN v_disc WHEN 'caught' THEN v_caught
                                              WHEN 'destinations' THEN v_dest ELSE COALESCE(v_rare, 0) END),
        'reached', (CASE m.stat WHEN 'discovered' THEN v_disc WHEN 'caught' THEN v_caught
                                WHEN 'destinations' THEN v_dest ELSE COALESCE(v_rare, 0) END) >= m.target,
        'claimed', EXISTS (SELECT 1 FROM public.catch_milestone_claims c WHERE c.user_id = v_user AND c.milestone_key = m.key)
      ) ORDER BY m.sort_order), '[]'::jsonb) FROM public.catch_milestones m)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.catch_claim_milestone(p_key TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user UUID := auth.uid();
  m public.catch_milestones%ROWTYPE;
  v_sum JSONB;
  v_val INTEGER;
  v_inserted INTEGER;
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'not_authenticated'; END IF;
  SELECT * INTO m FROM public.catch_milestones WHERE key = p_key;
  IF NOT FOUND THEN RAISE EXCEPTION 'unknown_milestone'; END IF;
  v_sum := public.catch_exploration_summary();
  v_val := CASE m.stat WHEN 'discovered' THEN (v_sum ->> 'discovered')::INTEGER WHEN 'caught' THEN (v_sum ->> 'caught')::INTEGER
                       WHEN 'destinations' THEN (v_sum ->> 'destinations')::INTEGER ELSE (v_sum ->> 'rare')::INTEGER END;
  IF v_val < m.target THEN RAISE EXCEPTION 'milestone_not_reached'; END IF;

  INSERT INTO public.catch_milestone_claims (user_id, milestone_key) VALUES (v_user, m.key) ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  IF v_inserted = 0 THEN RAISE EXCEPTION 'already_claimed'; END IF;

  INSERT INTO public.catch_reward_ledger (user_id, source, ref_key, coins, xp)
  VALUES (v_user, 'milestone', m.key, m.coins, m.xp) ON CONFLICT (user_id, source, ref_key) DO NOTHING;
  INSERT INTO public.catch_journal (user_id, kind, display_name, meta)
  VALUES (v_user, 'milestone', m.title, jsonb_build_object('key', m.key, 'coins', m.coins, 'xp', m.xp));

  RETURN jsonb_build_object('claimed', true, 'rewards', jsonb_build_object('coins', m.coins, 'xp', m.xp), 'title', m.title);
END;
$$;

-- ---------------------------------------------------------------------------
-- 10. Back-fill discoveries from existing catches (preserves all prior progress)
-- ---------------------------------------------------------------------------
INSERT INTO public.catch_discoveries (
  user_id, pokemon_id, species_id, name, display_name, primary_type, secondary_type, artwork_url,
  best_rarity, caught, times_seen, times_caught, first_seen_at, first_caught_at
)
SELECT cp.user_id, cp.pokemon_id, cp.species_id, min(cp.name), min(cp.display_name),
       min(cp.primary_type), min(cp.secondary_type), min(cp.artwork_url),
       'common', true, count(*)::INTEGER, count(*)::INTEGER, min(cp.caught_at), min(cp.caught_at)
  FROM public.caught_pokemon cp
 WHERE COALESCE(cp.is_fusion, false) = false
 GROUP BY cp.user_id, cp.pokemon_id, cp.species_id
ON CONFLICT (user_id, pokemon_id) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 11. Function privileges (authenticated only; never PUBLIC)
-- ---------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.catch_issue_encounters(TEXT, INTEGER) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.catch_mark_seen(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.catch_attempt(UUID, TEXT, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.catch_mission_board() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.catch_claim_mission(TEXT, DATE) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.catch_exploration_summary() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.catch_claim_milestone(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.catch_pool_weights(TEXT, TEXT, TEXT, TEXT, INTEGER, BOOLEAN) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.catch_mission_progress(UUID, TEXT, DATE) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.catch_issue_encounters(TEXT, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.catch_mark_seen(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.catch_attempt(UUID, TEXT, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.catch_mission_board() TO authenticated;
GRANT EXECUTE ON FUNCTION public.catch_claim_mission(TEXT, DATE) TO authenticated;
GRANT EXECUTE ON FUNCTION public.catch_exploration_summary() TO authenticated;
GRANT EXECUTE ON FUNCTION public.catch_claim_milestone(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.catch_world_state(TEXT, TIMESTAMPTZ) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.catch_world_clock() TO anon, authenticated;
