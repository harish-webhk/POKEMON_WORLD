-- =============================================================================
-- Pokémon Legends — Migration 059:
-- Performance Indexes & Supabase RLS InitPlan Optimization
--
-- 1. Wraps bare `auth.uid()` and `auth.jwt()` calls inside public-schema RLS
--    policies with `(select auth.uid())` / `(select auth.jwt())` so Postgres
--    evaluates them once per statement (InitPlan) instead of once per row,
--    preserving 100% identical access rules and security.
-- 2. Adds missing btree indexes on high-traffic RLS, room lookup, chat,
--    squad storage, and leaderboard columns (guarded with to_regclass checks).
-- Idempotent migration preserving Migrations 001–058 untouched.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Rewrite Bare auth.uid() / auth.jwt() in Existing Public RLS Policies
--    to InitPlan-Cached `(SELECT auth.uid())` / `(SELECT auth.jwt())`
-- -----------------------------------------------------------------------------
DO $$
DECLARE
  pol RECORD;
  v_qual TEXT;
  v_check TEXT;
  v_changed BOOLEAN;
  v_sql TEXT;
  v_roles TEXT;
  v_permissive TEXT;
BEGIN
  FOR pol IN
    SELECT
      schemaname,
      tablename,
      policyname,
      permissive,
      roles,
      cmd,
      qual,
      with_check
    FROM pg_policies
    WHERE schemaname = 'public'
      AND (
        COALESCE(qual, '') ~ 'auth\.(uid|jwt)\(\)'
        OR COALESCE(with_check, '') ~ 'auth\.(uid|jwt)\(\)'
      )
  LOOP
    v_qual := pol.qual;
    v_check := pol.with_check;
    v_changed := FALSE;

    -- Replace bare auth.uid() not already inside (SELECT auth.uid())
    IF v_qual IS NOT NULL THEN
      v_qual := regexp_replace(
        v_qual,
        '\(\s*SELECT\s+auth\.uid\(\)\s*(?:AS\s+uid\s*)?\)',
        '__INITPLAN_UID__',
        'gi'
      );
      v_qual := regexp_replace(
        v_qual,
        '\(\s*SELECT\s+auth\.jwt\(\)\s*(?:AS\s+jwt\s*)?\)',
        '__INITPLAN_JWT__',
        'gi'
      );
      IF v_qual ~ 'auth\.(uid|jwt)\(\)' THEN
        v_qual := regexp_replace(v_qual, 'auth\.uid\(\)', '(SELECT auth.uid())', 'g');
        v_qual := regexp_replace(v_qual, 'auth\.jwt\(\)', '(SELECT auth.jwt())', 'g');
        v_changed := TRUE;
      END IF;
      v_qual := replace(v_qual, '__INITPLAN_UID__', '(SELECT auth.uid())');
      v_qual := replace(v_qual, '__INITPLAN_JWT__', '(SELECT auth.jwt())');
    END IF;

    IF v_check IS NOT NULL THEN
      v_check := regexp_replace(
        v_check,
        '\(\s*SELECT\s+auth\.uid\(\)\s*(?:AS\s+uid\s*)?\)',
        '__INITPLAN_UID__',
        'gi'
      );
      v_check := regexp_replace(
        v_check,
        '\(\s*SELECT\s+auth\.jwt\(\)\s*(?:AS\s+jwt\s*)?\)',
        '__INITPLAN_JWT__',
        'gi'
      );
      IF v_check ~ 'auth\.(uid|jwt)\(\)' THEN
        v_check := regexp_replace(v_check, 'auth\.uid\(\)', '(SELECT auth.uid())', 'g');
        v_check := regexp_replace(v_check, 'auth\.jwt\(\)', '(SELECT auth.jwt())', 'g');
        v_changed := TRUE;
      END IF;
      v_check := replace(v_check, '__INITPLAN_UID__', '(SELECT auth.uid())');
      v_check := replace(v_check, '__INITPLAN_JWT__', '(SELECT auth.jwt())');
    END IF;

    IF v_changed THEN
      v_permissive := CASE WHEN UPPER(pol.permissive) = 'RESTRICTIVE' THEN 'AS RESTRICTIVE' ELSE 'AS PERMISSIVE' END;
      SELECT string_agg(CASE WHEN r = 'public' THEN 'PUBLIC' ELSE quote_ident(r) END, ', ')
      INTO v_roles
      FROM unnest(pol.roles) AS r;

      EXECUTE format('DROP POLICY IF EXISTS %I ON %I.%I', pol.policyname, pol.schemaname, pol.tablename);

      v_sql := format(
        'CREATE POLICY %I ON %I.%I %s FOR %s TO %s',
        pol.policyname,
        pol.schemaname,
        pol.tablename,
        v_permissive,
        pol.cmd,
        COALESCE(v_roles, 'PUBLIC')
      );

      IF v_qual IS NOT NULL THEN
        v_sql := v_sql || ' USING (' || v_qual || ')';
      END IF;
      IF v_check IS NOT NULL THEN
        v_sql := v_sql || ' WITH CHECK (' || v_check || ')';
      END IF;

      EXECUTE v_sql;
    END IF;
  END LOOP;
END $$;

-- -----------------------------------------------------------------------------
-- 2. Targeted B-Tree Indexes for Fast Room Lookups, RLS Filters & Sorted Lists
-- -----------------------------------------------------------------------------
DO $$
BEGIN
  -- Rooms & Members
  IF to_regclass('public.rooms') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_perf_rooms_host_status_created
      ON public.rooms (host_id, status, created_at DESC);
  END IF;

  IF to_regclass('public.room_members') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_perf_room_members_player_status
      ON public.room_members (player_id, status, joined_at DESC);
  END IF;

  -- Draft Sessions & Slots
  IF to_regclass('public.draft_sessions') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_perf_draft_sessions_host_guest_status
      ON public.draft_sessions (host_id, guest_id, status, completed_at DESC);
  END IF;

  IF to_regclass('public.draft_team_slots') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_perf_draft_team_slots_room_player
      ON public.draft_team_slots (room_id, player_id, slot_number);
  END IF;

  -- Auction Sessions, Wallets & Ownership
  IF to_regclass('public.auction_sessions') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_perf_auction_sessions_room_status
      ON public.auction_sessions (room_id, status);
  END IF;

  IF to_regclass('public.player_wallets') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_perf_player_wallets_room_player
      ON public.player_wallets (room_id, player_id);
  END IF;

  -- Arena 3D Sessions & Actions
  IF to_regclass('public.arena_2d_sessions') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_perf_arena2d_sessions_host_guest
      ON public.arena_2d_sessions (host_id, guest_id, status);
  END IF;

  -- PokéScale
  IF to_regclass('public.scale_rooms') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_perf_scale_rooms_host_status
      ON public.scale_rooms (host_id, status, created_at DESC);
  END IF;

  IF to_regclass('public.scale_room_players') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_perf_scale_room_players_player
      ON public.scale_room_players (player_id, room_id);
  END IF;

  -- Caught Pokémon & Active Squad Storage
  IF to_regclass('public.caught_pokemon') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_perf_caught_pokemon_user_squad
      ON public.caught_pokemon (user_id, in_squad, squad_slot);
    CREATE INDEX IF NOT EXISTS idx_perf_caught_pokemon_user_caught_at
      ON public.caught_pokemon (user_id, caught_at DESC);
  END IF;

  -- Social: Friendships, Requests, Invitations & 1-on-1 Friends Chat
  IF to_regclass('public.friendships') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_perf_friendships_pair
      ON public.friendships (user_a_id, user_b_id);
  END IF;

  IF to_regclass('public.friend_requests') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_perf_friend_requests_recipient_status
      ON public.friend_requests (recipient_id, status, created_at DESC);
  END IF;

  IF to_regclass('public.game_invitations') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_perf_game_invitations_recipient_status
      ON public.game_invitations (recipient_id, status, created_at DESC);
  END IF;

  IF to_regclass('public.friend_messages') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_perf_friend_messages_conv_created
      ON public.friend_messages (conversation_key, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_perf_friend_messages_unread
      ON public.friend_messages (receiver_id, read_at)
      WHERE read_at IS NULL;
  END IF;

  -- Donations (Monthly support total RPC)
  IF to_regclass('public.donations') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_perf_donations_status_created
      ON public.donations (status, created_at DESC);
  END IF;
END $$;
