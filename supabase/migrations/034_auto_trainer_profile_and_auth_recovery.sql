-- =============================================================================
-- Pokémon Legends — Migration 034:
-- Automatic Atomic Trainer Profile & Progression Initialization + Safe Recovery
-- Incremental migration preserving Migrations 001–033 untouched.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Upgrade handle_new_auth_user() to atomically initialize:
--    - public.player_profiles
--    - public.trainer_progression (Level 1, 0 XP, unique TRN-XXXXXX code)
--    - public.trainer_achievements (default achievement rows)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_display TEXT;
BEGIN
  v_display := COALESCE(
    NULLIF(TRIM(NEW.raw_user_meta_data->>'display_name'), ''),
    'Trainer'
  );
  v_display := LEFT(v_display, 40);

  INSERT INTO public.player_profiles (id, display_name, avatar_key, onboarding_completed)
  VALUES (NEW.id, v_display, 'pikachu', FALSE)
  ON CONFLICT (id) DO NOTHING;

  -- Initialize progression & achievements safely without blocking auth.users insert
  BEGIN
    IF to_regprocedure('public._prog_ensure_trainer_row(uuid)') IS NOT NULL THEN
      PERFORM public._prog_ensure_trainer_row(NEW.id);
    END IF;
    IF to_regprocedure('public._prog_sync_achievements(uuid)') IS NOT NULL THEN
      PERFORM public._prog_sync_achievements(NEW.id);
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING '[handle_new_auth_user] Progression init deferred for %: %', NEW.id, SQLERRM;
  END;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_on_auth_user_created ON auth.users;
CREATE TRIGGER trg_on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

-- -----------------------------------------------------------------------------
-- 2. Idempotent Server-Side Recovery RPC for Authenticated Users Missing Profile
--    Never trusts client-supplied IDs; uses auth.uid() exclusively.
--    Never overwrites existing profile or progression data.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.ensure_my_trainer_profile()
RETURNS public.player_profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_profile public.player_profiles;
  v_meta_display TEXT := 'Trainer';
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[AUTH_REQUIRED] Authentication required to initialize trainer profile.';
  END IF;

  SELECT COALESCE(NULLIF(TRIM(u.raw_user_meta_data->>'display_name'), ''), 'Trainer')
  INTO v_meta_display
  FROM auth.users u
  WHERE u.id = v_uid;

  INSERT INTO public.player_profiles (id, display_name, avatar_key, onboarding_completed)
  VALUES (v_uid, LEFT(COALESCE(v_meta_display, 'Trainer'), 40), 'pikachu', FALSE)
  ON CONFLICT (id) DO NOTHING;

  BEGIN
    IF to_regprocedure('public._prog_ensure_trainer_row(uuid)') IS NOT NULL THEN
      PERFORM public._prog_ensure_trainer_row(v_uid);
    END IF;
    IF to_regprocedure('public._prog_sync_achievements(uuid)') IS NOT NULL THEN
      PERFORM public._prog_sync_achievements(v_uid);
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING '[ensure_my_trainer_profile] Progression init warning for %: %', v_uid, SQLERRM;
  END;

  SELECT * INTO v_profile
  FROM public.player_profiles
  WHERE id = v_uid;

  RETURN v_profile;
END;
$$;

REVOKE ALL ON FUNCTION public.ensure_my_trainer_profile() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ensure_my_trainer_profile() TO authenticated;

-- -----------------------------------------------------------------------------
-- 3. Safe Idempotent Backfill for Any Existing auth.users Missing a Profile
-- -----------------------------------------------------------------------------
INSERT INTO public.player_profiles (id, display_name, avatar_key, onboarding_completed)
SELECT
  u.id,
  LEFT(COALESCE(NULLIF(TRIM(u.raw_user_meta_data->>'display_name'), ''), 'Trainer'), 40),
  'pikachu',
  FALSE
FROM auth.users u
LEFT JOIN public.player_profiles pp ON pp.id = u.id
WHERE pp.id IS NULL
ON CONFLICT (id) DO NOTHING;
