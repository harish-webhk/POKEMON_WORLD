import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  INVITE_STALE_EXPIRY_MS,
  isRoomClosedErrorMessage,
  resolveInviteRoomLifecycle,
} from '../src/lib/friendsChatService.ts';

describe('Friends Chat Invite Card — Live ROOM CLOSED Detection & UI', () => {
  it('classifies terminal room statuses and expired waiting rooms as closed', () => {
    const now = new Date('2026-12-30T20:00:00Z').getTime();
    const recentIso = new Date(now - 5 * 60_000).toISOString();
    const oldIso = new Date(now - INVITE_STALE_EXPIRY_MS - 60_000).toISOString();

    expect(resolveInviteRoomLifecycle('closed', recentIso, now).state).toBe('closed');
    expect(resolveInviteRoomLifecycle('cancelled', recentIso, now).state).toBe('closed');
    expect(resolveInviteRoomLifecycle('completed', recentIso, now).state).toBe('closed');
    expect(resolveInviteRoomLifecycle('expired', recentIso, now).state).toBe('closed');
    expect(resolveInviteRoomLifecycle('failed', recentIso, now).state).toBe('closed');
    expect(resolveInviteRoomLifecycle('missing', recentIso, now).state).toBe('closed');

    // Old invite from days ago (e.g. Dec 22) is closed even if DB row still says waiting or unknown
    expect(resolveInviteRoomLifecycle('waiting', oldIso, now).state).toBe('closed');
    expect(resolveInviteRoomLifecycle(null, oldIso, now).state).toBe('closed');

    // Active fresh invites stay open / in_progress
    expect(resolveInviteRoomLifecycle('waiting', recentIso, now).state).toBe('open');
    expect(resolveInviteRoomLifecycle('in_auction', recentIso, now).state).toBe('in_progress');
    expect(resolveInviteRoomLifecycle('in_battle', recentIso, now).state).toBe('in_progress');
  });

  it('recognizes room-closed errors so clicking a newly closed invite flips it to ROOM CLOSED immediately', () => {
    expect(isRoomClosedErrorMessage('This match room has been closed or expired.')).toBe(true);
    expect(isRoomClosedErrorMessage('Room not found')).toBe(true);
    expect(isRoomClosedErrorMessage('This Arena 3D match has already ended.')).toBe(true);
    expect(isRoomClosedErrorMessage('Network timeout')).toBe(false);
  });

  it('verifies migration 073 RPC and ROOM CLOSED card rendering in FriendsChatPage.tsx', () => {
    const sql = fs.readFileSync(
      path.resolve(process.cwd(), 'supabase/migrations/073_chat_invite_room_status_rpc.sql'),
      'utf8'
    );
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.get_chat_invite_room_statuses_rpc');
    expect(sql).toContain('SECURITY DEFINER');
    expect(sql).toContain('public.rooms');
    expect(sql).toContain('public.raid_rooms');
    expect(sql).toContain('public.arena_2d_sessions');

    const chatPage = fs.readFileSync(
      path.resolve(process.cwd(), 'src/pages/FriendsChatPage.tsx'),
      'utf8'
    );
    expect(chatPage).toContain('data-testid="chat-room-closed-badge"');
    expect(chatPage).toContain('ROOM CLOSED');
    expect(chatPage).toContain('chat.inviteStatuses');
  });
});
