-- ============================================================================
-- Migration 038: PokéGrid — Daily 3×3 Pokémon Logic Matrix Mode
-- Stores Daily UTC grid completions, global per-cell Pokémon pick tallies
-- (for real-time uniqueness / rarity % scoring), trainer daily streaks,
-- and authoritative PokéCoins reward grants into trainer_pokecoin_wallets.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Daily Grid Completions (1 authoritative completion per user per UTC day)
CREATE TABLE IF NOT EXISTS public.pokegrid_daily_results (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  date_key TEXT NOT NULL,
  puzzle_seed TEXT NOT NULL,
  solved_count INTEGER NOT NULL CHECK (solved_count BETWEEN 0 AND 9),
  guesses_used INTEGER NOT NULL CHECK (guesses_used BETWEEN 0 AND 9),
  rarity_score INTEGER NOT NULL CHECK (rarity_score BETWEEN 0 AND 900),
  cell_picks JSONB NOT NULL DEFAULT '[]'::jsonb,
  coins_awarded INTEGER NOT NULL DEFAULT 0 CHECK (coins_awarded >= 0),
  completed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, date_key)
);

CREATE INDEX IF NOT EXISTS idx_pokegrid_daily_results_date
  ON public.pokegrid_daily_results (date_key, rarity_score ASC);

-- 2. Global Per-Cell Pokémon Pick Tallies (powers live pick % uniqueness)
CREATE TABLE IF NOT EXISTS public.pokegrid_daily_cell_picks (
  date_key TEXT NOT NULL,
  cell_index INTEGER NOT NULL CHECK (cell_index BETWEEN 0 AND 8),
  pokemon_id INTEGER NOT NULL,
  pick_count INTEGER NOT NULL DEFAULT 0 CHECK (pick_count >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (date_key, cell_index, pokemon_id)
);

CREATE INDEX IF NOT EXISTS idx_pokegrid_daily_cell_picks_date
  ON public.pokegrid_daily_cell_picks (date_key, cell_index);

-- 3. Trainer PokéGrid Streak & Lifetime Stats
CREATE TABLE IF NOT EXISTS public.pokegrid_trainer_stats (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  current_streak INTEGER NOT NULL DEFAULT 0 CHECK (current_streak >= 0),
  best_streak INTEGER NOT NULL DEFAULT 0 CHECK (best_streak >= 0),
  last_completed_date TEXT,
  daily_played INTEGER NOT NULL DEFAULT 0 CHECK (daily_played >= 0),
  immaculate_clears INTEGER NOT NULL DEFAULT 0 CHECK (immaculate_clears >= 0),
  best_rarity_score INTEGER,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Enable Row Level Security
ALTER TABLE public.pokegrid_daily_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pokegrid_daily_cell_picks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pokegrid_trainer_stats ENABLE ROW LEVEL SECURITY;

-- Policies
DROP POLICY IF EXISTS "Users can view own pokegrid daily results" ON public.pokegrid_daily_results;
CREATE POLICY "Users can view own pokegrid daily results"
  ON public.pokegrid_daily_results
  FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Anyone can read daily cell pick tallies" ON public.pokegrid_daily_cell_picks;
CREATE POLICY "Anyone can read daily cell pick tallies"
  ON public.pokegrid_daily_cell_picks
  FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Users can view own pokegrid stats" ON public.pokegrid_trainer_stats;
CREATE POLICY "Users can view own pokegrid stats"
  ON public.pokegrid_trainer_stats
  FOR SELECT
  USING (auth.uid() = user_id);

-- 4. RPC: Fetch Daily Community Pick Tallies (callable by anon & authenticated)
CREATE OR REPLACE FUNCTION public.get_pokegrid_daily_stats(
  p_date_key TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_total INTEGER := 0;
  v_tallies JSONB := '{}'::jsonb;
BEGIN
  SELECT COUNT(*)::INTEGER
  INTO v_total
  FROM public.pokegrid_daily_results
  WHERE date_key = p_date_key;

  SELECT COALESCE(
    jsonb_object_agg(cell_key, cell_map),
    '{}'::jsonb
  )
  INTO v_tallies
  FROM (
    SELECT
      cell_index::TEXT AS cell_key,
      jsonb_object_agg(pokemon_id::TEXT, pick_count) AS cell_map
    FROM public.pokegrid_daily_cell_picks
    WHERE date_key = p_date_key
    GROUP BY cell_index
  ) grouped;

  RETURN jsonb_build_object(
    'date_key', p_date_key,
    'total_submissions', v_total,
    'cell_tallies', v_tallies
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_pokegrid_daily_stats(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_pokegrid_daily_stats(TEXT) TO anon, authenticated;

-- 5. RPC: Submit Daily Grid Completion (idempotent per user + UTC date)
CREATE OR REPLACE FUNCTION public.submit_pokegrid_daily_result(
  p_date_key TEXT,
  p_puzzle_seed TEXT,
  p_solved_count INTEGER,
  p_guesses_used INTEGER,
  p_rarity_score INTEGER,
  p_cell_picks JSONB DEFAULT '[]'::jsonb,
  p_coins_reward INTEGER DEFAULT 0
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_existing public.pokegrid_daily_results%ROWTYPE;
  v_stats public.pokegrid_trainer_stats%ROWTYPE;
  v_clamped_solved INTEGER := GREATEST(0, LEAST(9, COALESCE(p_solved_count, 0)));
  v_clamped_guesses INTEGER := GREATEST(0, LEAST(9, COALESCE(p_guesses_used, 0)));
  v_clamped_rarity INTEGER := GREATEST(0, LEAST(900, COALESCE(p_rarity_score, 900)));
  v_coins INTEGER := 0;
  v_prev_date TEXT;
  v_next_streak INTEGER := 0;
  v_item JSONB;
  v_cell_idx INTEGER;
  v_poke_id INTEGER;
  v_wallet_balance INTEGER;
  v_community JSONB;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required to record Daily PokéGrid results.';
  END IF;

  -- Check if already submitted today (idempotent)
  SELECT * INTO v_existing
  FROM public.pokegrid_daily_results
  WHERE user_id = v_uid AND date_key = p_date_key;

  IF FOUND THEN
    SELECT * INTO v_stats FROM public.pokegrid_trainer_stats WHERE user_id = v_uid;
    v_community := public.get_pokegrid_daily_stats(p_date_key);
    RETURN jsonb_build_object(
      'already_completed', true,
      'coins_credited', v_existing.coins_awarded,
      'current_streak', COALESCE(v_stats.current_streak, 0),
      'best_streak', COALESCE(v_stats.best_streak, 0),
      'community_stats', v_community
    );
  END IF;

  -- Authoritative coin cap on server side
  IF v_clamped_solved = 9 THEN
    v_coins := 250;
  ELSIF v_clamped_solved >= 6 THEN
    v_coins := 120;
  ELSIF v_clamped_solved >= 3 THEN
    v_coins := 60;
  ELSE
    v_coins := v_clamped_solved * 10;
  END IF;

  INSERT INTO public.pokegrid_daily_results (
    user_id,
    date_key,
    puzzle_seed,
    solved_count,
    guesses_used,
    rarity_score,
    cell_picks,
    coins_awarded
  ) VALUES (
    v_uid,
    p_date_key,
    COALESCE(p_puzzle_seed, 'pokegrid-daily-' || p_date_key),
    v_clamped_solved,
    v_clamped_guesses,
    v_clamped_rarity,
    COALESCE(p_cell_picks, '[]'::jsonb),
    v_coins
  );

  -- Increment per-cell community pick counts
  IF jsonb_typeof(p_cell_picks) = 'array' THEN
    FOR v_item IN SELECT * FROM jsonb_array_elements(p_cell_picks) LOOP
      v_cell_idx := NULLIF(v_item->>'cell_index', '')::INTEGER;
      v_poke_id := NULLIF(v_item->>'pokemon_id', '')::INTEGER;
      IF v_cell_idx IS NOT NULL AND v_cell_idx BETWEEN 0 AND 8 AND v_poke_id IS NOT NULL AND v_poke_id > 0 THEN
        INSERT INTO public.pokegrid_daily_cell_picks (date_key, cell_index, pokemon_id, pick_count, updated_at)
        VALUES (p_date_key, v_cell_idx, v_poke_id, 1, now())
        ON CONFLICT (date_key, cell_index, pokemon_id)
        DO UPDATE SET
          pick_count = public.pokegrid_daily_cell_picks.pick_count + 1,
          updated_at = now();
      END IF;
    END LOOP;
  END IF;

  -- Update Trainer PokéGrid streak & stats
  SELECT * INTO v_stats
  FROM public.pokegrid_trainer_stats
  WHERE user_id = v_uid
  FOR UPDATE;

  BEGIN
    v_prev_date := to_char((p_date_key::DATE - INTERVAL '1 day'), 'YYYY-MM-DD');
  EXCEPTION WHEN OTHERS THEN
    v_prev_date := NULL;
  END;

  IF NOT FOUND THEN
    v_next_streak := CASE WHEN v_clamped_solved > 0 THEN 1 ELSE 0 END;
    INSERT INTO public.pokegrid_trainer_stats (
      user_id,
      current_streak,
      best_streak,
      last_completed_date,
      daily_played,
      immaculate_clears,
      best_rarity_score,
      updated_at
    ) VALUES (
      v_uid,
      v_next_streak,
      v_next_streak,
      p_date_key,
      1,
      CASE WHEN v_clamped_solved = 9 THEN 1 ELSE 0 END,
      CASE WHEN v_clamped_solved = 9 THEN v_clamped_rarity ELSE NULL END,
      now()
    )
    RETURNING * INTO v_stats;
  ELSE
    IF v_clamped_solved > 0 THEN
      IF v_stats.last_completed_date = v_prev_date THEN
        v_next_streak := v_stats.current_streak + 1;
      ELSE
        v_next_streak := 1;
      END IF;
    ELSE
      v_next_streak := 0;
    END IF;

    UPDATE public.pokegrid_trainer_stats
    SET
      current_streak = v_next_streak,
      best_streak = GREATEST(best_streak, v_next_streak),
      last_completed_date = p_date_key,
      daily_played = daily_played + 1,
      immaculate_clears = immaculate_clears + CASE WHEN v_clamped_solved = 9 THEN 1 ELSE 0 END,
      best_rarity_score = CASE
        WHEN v_clamped_solved = 9 THEN
          CASE WHEN best_rarity_score IS NULL THEN v_clamped_rarity ELSE LEAST(best_rarity_score, v_clamped_rarity) END
        ELSE best_rarity_score
      END,
      updated_at = now()
    WHERE user_id = v_uid
    RETURNING * INTO v_stats;
  END IF;

  -- Credit PokéCoins into trainer_pokecoin_wallets if Migration 037 is installed
  IF v_coins > 0 AND to_regclass('public.trainer_pokecoin_wallets') IS NOT NULL THEN
    INSERT INTO public.trainer_pokecoin_wallets (user_id, pokecoins)
    VALUES (v_uid, 2450 + v_coins)
    ON CONFLICT (user_id)
    DO UPDATE SET
      pokecoins = public.trainer_pokecoin_wallets.pokecoins + v_coins,
      updated_at = now()
    RETURNING pokecoins INTO v_wallet_balance;

    IF to_regclass('public.pokepack_transactions') IS NOT NULL THEN
      INSERT INTO public.pokepack_transactions (
        user_id,
        tx_type,
        coins_delta,
        tickets_delta,
        balance_after,
        reference_id,
        metadata
      ) VALUES (
        v_uid,
        'reward_grant',
        v_coins,
        0,
        COALESCE(v_wallet_balance, 0),
        'pokegrid-daily-' || p_date_key,
        jsonb_build_object(
          'source', 'pokegrid_daily',
          'date_key', p_date_key,
          'solved_count', v_clamped_solved,
          'rarity_score', v_clamped_rarity
        )
      );
    END IF;
  END IF;

  v_community := public.get_pokegrid_daily_stats(p_date_key);

  RETURN jsonb_build_object(
    'already_completed', false,
    'coins_credited', v_coins,
    'current_streak', v_stats.current_streak,
    'best_streak', v_stats.best_streak,
    'community_stats', v_community
  );
END;
$$;

REVOKE ALL ON FUNCTION public.submit_pokegrid_daily_result(TEXT, TEXT, INTEGER, INTEGER, INTEGER, JSONB, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_pokegrid_daily_result(TEXT, TEXT, INTEGER, INTEGER, INTEGER, JSONB, INTEGER) TO authenticated;
