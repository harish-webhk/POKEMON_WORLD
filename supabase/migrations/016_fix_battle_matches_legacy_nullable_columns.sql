-- =============================================================================
-- Pokémon Draft Arena — Migration 016:
-- Drop Legacy NOT NULL Constraints on public.battle_matches
-- Allows PokéDraft PvP & CPU battles (where auction_session_id / challenger_id /
-- opponent_id are unused) to initialize cleanly via initialize_interactive_battle.
-- Completely non-destructive and safe/idempotent.
-- =============================================================================

DO $$
DECLARE
  v_col TEXT;
BEGIN
  FOREACH v_col IN ARRAY ARRAY[
    'auction_session_id',
    'challenger_id',
    'opponent_id',
    'winner_id',
    'turn_number'
  ]
  LOOP
    IF EXISTS (
      SELECT 1
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = 'battle_matches'
        AND column_name = v_col
        AND is_nullable = 'NO'
    ) THEN
      EXECUTE format(
        'ALTER TABLE public.battle_matches ALTER COLUMN %I DROP NOT NULL',
        v_col
      );
    END IF;
  END LOOP;

  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'battle_matches'
      AND column_name = 'turn_number'
  ) THEN
    ALTER TABLE public.battle_matches
      ALTER COLUMN turn_number SET DEFAULT 0;
  END IF;
END;
$$;
