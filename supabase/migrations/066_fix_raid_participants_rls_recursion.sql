-- =============================================================================
-- Migration 066: Fix RLS Infinite Recursion (42P17) on raid_participants & raid_rooms
--
-- Schema audit verified against 063_pokeraid_phase1.sql:
--   - public.raid_participants foreign key column: `raid_id` (references public.raid_rooms(id))
--   - public.raid_participants user column:        `user_id` (references auth.users(id))
--   - public.raid_rooms owner/status columns:      `host_id`, `status`
--
-- Root cause of 42P17:
--   1. `raid_participants_select_room_members` queried `public.raid_participants` (self-recursion)
--      AND `public.raid_rooms`.
--   2. `raid_rooms_select_waiting_or_member` queried `public.raid_participants` directly,
--      causing mutual recursion on `INSERT ... RETURNING *` into `raid_rooms`.
--
-- Fix:
--   - Introduce `SECURITY DEFINER` helpers `public.is_raid_room_member(p_raid_id, p_user_id)`
--     and `public.is_raid_room_open_or_host(p_raid_id, p_user_id)` with `SET search_path = public`
--     so membership checks bypass RLS safely without recursion.
--   - Drop ALL previous policies on `raid_participants` and replace `raid_rooms` SELECT policy
--     so neither table ever triggers recursive RLS evaluation.
-- =============================================================================

-- 1. SECURITY DEFINER membership helper (bypasses RLS safely -> zero recursion)
CREATE OR REPLACE FUNCTION public.is_raid_room_member(p_raid_id UUID, p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1
    FROM public.raid_participants rp
    WHERE rp.raid_id = p_raid_id
      AND rp.user_id = p_user_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.is_raid_room_member(UUID, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_raid_room_member(UUID, UUID) TO authenticated, service_role;

-- Helper for raid_participants SELECT so waiting lobby & host visibility also stay non-recursive
CREATE OR REPLACE FUNCTION public.is_raid_room_open_or_host(p_raid_id UUID, p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1
    FROM public.raid_rooms r
    WHERE r.id = p_raid_id
      AND (r.status = 'waiting' OR r.host_id = p_user_id)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.is_raid_room_open_or_host(UUID, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_raid_room_open_or_host(UUID, UUID) TO authenticated, service_role;

-- 2. Replace ALL policies on public.raid_participants (drop legacy 063 names + normalized names)
ALTER TABLE public.raid_participants ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "raid_participants_select_room_members" ON public.raid_participants;
DROP POLICY IF EXISTS "raid_participants_update_self" ON public.raid_participants;
DROP POLICY IF EXISTS "raid_participants_delete_self" ON public.raid_participants;
DROP POLICY IF EXISTS "raid_participants_select" ON public.raid_participants;
DROP POLICY IF EXISTS "raid_participants_insert" ON public.raid_participants;
DROP POLICY IF EXISTS "raid_participants_update" ON public.raid_participants;
DROP POLICY IF EXISTS "raid_participants_delete" ON public.raid_participants;

CREATE POLICY "raid_participants_select"
ON public.raid_participants
FOR SELECT
TO authenticated
USING (
  user_id = (SELECT auth.uid())
  OR public.is_raid_room_member(raid_id, (SELECT auth.uid()))
  OR public.is_raid_room_open_or_host(raid_id, (SELECT auth.uid()))
);

CREATE POLICY "raid_participants_insert"
ON public.raid_participants
FOR INSERT
TO authenticated
WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY "raid_participants_update"
ON public.raid_participants
FOR UPDATE
TO authenticated
USING (user_id = (SELECT auth.uid()))
WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY "raid_participants_delete"
ON public.raid_participants
FOR DELETE
TO authenticated
USING (user_id = (SELECT auth.uid()));

-- 3. Update public.raid_rooms SELECT policy to use SECURITY DEFINER helper (breaks mutual recursion!)
ALTER TABLE public.raid_rooms ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "raid_rooms_select_waiting_or_member" ON public.raid_rooms;
CREATE POLICY "raid_rooms_select_waiting_or_member"
ON public.raid_rooms
FOR SELECT
TO authenticated
USING (
  status = 'waiting'
  OR host_id = (SELECT auth.uid())
  OR public.is_raid_room_member(id, (SELECT auth.uid()))
);
