import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const rpcMock = vi.fn();
const removeChannelMock = vi.fn();
const registeredHandlers = [];
let subscribeStatusCallback = null;

const channelMock = {
  on: vi.fn((type, filter, handler) => {
    registeredHandlers.push({ type, filter, handler });
    return channelMock;
  }),
  subscribe: vi.fn((cb) => {
    subscribeStatusCallback = cb;
    cb?.('SUBSCRIBED');
    return channelMock;
  }),
};

const mockSupabase = {
  rpc: rpcMock,
  channel: vi.fn(() => channelMock),
  removeChannel: removeChannelMock,
  from: vi.fn(),
};

vi.mock('../src/services/supabaseClient.js', () => ({
  isSupabaseConfigured: () => true,
  supabase: mockSupabase,
}));

const {
  INVITE_CODE_ALPHABET,
  closeRoom,
  createPrivateRoom,
  evaluateRoomStartReadiness,
  joinRoomByCode,
  leaveRoom,
  normalizeInviteCode,
  removeRoomMember,
  startRoom,
  subscribeToRoomLobby,
  toggleReadyStatus,
  updateRoomSettings,
  validateInviteCode,
  validateMaxPlayers,
  validateRoomName,
} = await import('../src/services/roomService.js');

describe('Phase 3 & Migration 005 Private Rooms, Invite Codes, Lobby Permissions & Realtime', () => {
  beforeEach(() => {
    rpcMock.mockReset();
    removeChannelMock.mockReset();
    channelMock.on.mockClear();
    channelMock.subscribe.mockClear();
    mockSupabase.channel.mockClear();
    registeredHandlers.length = 0;
    subscribeStatusCallback = null;
  });

  it('validates room creation inputs, uses unambiguous alphabet, and creates private room with idempotency key', async () => {
    expect(validateRoomName('A')).toBeTruthy();
    expect(validateMaxPlayers(1)).toBeTruthy();
    expect(validateMaxPlayers(9)).toBeTruthy();
    expect(validateInviteCode('')).toBeTruthy();

    // Unambiguous alphabet excludes confusing O/0/I/1/L (23 letters + 8 digits = 31 chars)
    expect(INVITE_CODE_ALPHABET).not.toMatch(/[O0I1L]/);
    expect(INVITE_CODE_ALPHABET).toHaveLength(31);

    rpcMock.mockResolvedValueOnce({
      data: {
        id: 'room-1',
        room_name: 'Kanto Draft',
        invite_code: 'PK7M9X2A',
        max_players: 8,
        min_players: 2,
        is_private: true,
        status: 'waiting',
      },
      error: null,
    });

    const room = await createPrivateRoom({
      roomName: 'Kanto Draft',
      maxPlayers: 8,
      clientRequestId: '11111111-1111-4111-8111-111111111111',
    });
    expect(room.invite_code).toBe('PK7M9X2A');
    expect(room.status).toBe('waiting');
    expect(rpcMock).toHaveBeenCalledWith('create_private_room', {
      p_room_name: 'Kanto Draft',
      p_max_players: 8,
      p_client_request_id: '11111111-1111-4111-8111-111111111111',
    });
  });

  it('supports concurrent room creation calls with distinct room IDs and codes', async () => {
    rpcMock
      .mockResolvedValueOnce({
        data: { id: 'room-a', invite_code: 'PK7M9X2A', status: 'waiting' },
        error: null,
      })
      .mockResolvedValueOnce({
        data: { id: 'room-b', invite_code: 'QW8R4T5Y', status: 'waiting' },
        error: null,
      });

    const [roomA, roomB] = await Promise.all([
      createPrivateRoom({ roomName: 'Room A', maxPlayers: 4 }),
      createPrivateRoom({ roomName: 'Room B', maxPlayers: 6 }),
    ]);

    expect(roomA.id).not.toBe(roomB.id);
    expect(roomA.invite_code).not.toBe(roomB.invite_code);
  });

  it('normalizes lowercase/whitespace invitation codes and rejects invalid, full, closed, or duplicate rooms', async () => {
    expect(normalizeInviteCode('  pk7m 9x2a  ')).toBe('PK7M9X2A');

    rpcMock.mockResolvedValueOnce({
      data: { id: 'room-1', invite_code: 'PK7M9X2A', status: 'waiting' },
      error: null,
    });
    const joined = await joinRoomByCode('  pk7m 9x2a ');
    expect(joined.id).toBe('room-1');
    expect(rpcMock).toHaveBeenCalledWith('join_room_by_code', {
      p_invite_code: 'PK7M9X2A',
    });

    rpcMock.mockResolvedValueOnce({
      data: null,
      error: { message: 'Invalid invitation code. No room found.' },
    });
    await expect(joinRoomByCode('BADCODE1')).rejects.toThrow(/Invalid invitation code/i);

    rpcMock.mockResolvedValueOnce({
      data: null,
      error: { message: 'This room is full (8 / 8 players)' },
    });
    await expect(joinRoomByCode('PK7M9X2A')).rejects.toThrow(/room is full/i);

    rpcMock.mockResolvedValueOnce({
      data: null,
      error: { message: 'You are already a member of this room' },
    });
    await expect(joinRoomByCode('PK7M9X2A')).rejects.toThrow(/already a member/i);
  });

  it('updates ready status, enforces host permissions, and rejects non-host operations', async () => {
    rpcMock.mockResolvedValueOnce({
      data: { id: 'mem-1', is_ready: true },
      error: null,
    });
    const readyRes = await toggleReadyStatus('room-1', true);
    expect(readyRes.is_ready).toBe(true);

    rpcMock.mockResolvedValueOnce({
      data: { id: 'room-1', room_name: 'Johto Draft', max_players: 6 },
      error: null,
    });
    const updated = await updateRoomSettings({
      roomId: 'room-1',
      roomName: 'Johto Draft',
      maxPlayers: 6,
    });
    expect(updated.room_name).toBe('Johto Draft');

    rpcMock.mockResolvedValueOnce({
      data: null,
      error: { message: 'Only the room host can remove players' },
    });
    await expect(removeRoomMember('room-1', 'player-2')).rejects.toThrow(/Only the room host/i);

    rpcMock.mockResolvedValueOnce({
      data: null,
      error: { message: 'Only the room host can close the room' },
    });
    await expect(closeRoom('room-1')).rejects.toThrow(/Only the room host/i);

    rpcMock.mockResolvedValueOnce({
      data: { left: true, room_id: 'room-1' },
      error: null,
    });
    const leftRes = await leaveRoom('room-1');
    expect(leftRes.left).toBe(true);
  });

  it('prevents starting with fewer than 2 players or unready players, and succeeds when all ready', async () => {
    const waitingRoom = { id: 'room-1', status: 'waiting', min_players: 2 };

    expect(
      evaluateRoomStartReadiness(waitingRoom, [{ player_id: 'u-1', is_ready: true }])
    ).toEqual({
      canStart: false,
      reason: 'At least 2 players are required to start (1 joined).',
    });

    expect(
      evaluateRoomStartReadiness(waitingRoom, [
        { player_id: 'u-1', is_ready: true },
        { player_id: 'u-2', is_ready: false },
      ])
    ).toEqual({
      canStart: false,
      reason: '1 player is not ready yet.',
    });

    expect(
      evaluateRoomStartReadiness(waitingRoom, [
        { player_id: 'u-1', is_ready: true },
        { player_id: 'u-2', is_ready: true },
      ]).canStart
    ).toBe(true);

    rpcMock.mockResolvedValueOnce({
      data: null,
      error: { message: 'All joined players must be ready before starting (1 unready)' },
    });
    await expect(startRoom('room-1')).rejects.toThrow(/must be ready/i);

    rpcMock.mockResolvedValueOnce({
      data: { id: 'room-1', status: 'pre_auction' },
      error: null,
    });
    const started = await startRoom('room-1');
    expect(started.status).toBe('pre_auction');
  });

  it('subscribes to Realtime player-list and ready-status updates, handles reconnect status, deduplicates events, and cleans up channel', () => {
    const onRoomEvent = vi.fn();
    const onMemberEvent = vi.fn();
    const onStatusChange = vi.fn();

    const unsubscribe = subscribeToRoomLobby({
      roomId: 'room-1',
      onRoomEvent,
      onMemberEvent,
      onStatusChange,
    });

    expect(mockSupabase.channel).toHaveBeenCalledWith('room-lobby:room-1');
    expect(onStatusChange).toHaveBeenCalledWith('SUBSCRIBED');
    expect(registeredHandlers).toHaveLength(2);

    // Simulate disconnect & reconnect status transitions
    subscribeStatusCallback('CHANNEL_ERROR');
    subscribeStatusCallback('SUBSCRIBED');
    expect(onStatusChange).toHaveBeenCalledWith('CHANNEL_ERROR');

    // Room update deduplication
    const roomsHandler = registeredHandlers[0].handler;
    const duplicatePayload = {
      eventType: 'UPDATE',
      new: { id: 'room-1', status: 'waiting', updated_at: '2026-12-01T00:00:00Z' },
    };
    roomsHandler(duplicatePayload);
    roomsHandler(duplicatePayload);
    expect(onRoomEvent).toHaveBeenCalledTimes(1);

    // Player join + ready-status Realtime updates
    const membersHandler = registeredHandlers[1].handler;
    membersHandler({
      eventType: 'INSERT',
      new: { id: 'mem-2', room_id: 'room-1', is_ready: false, updated_at: '2026-12-01T00:00:01Z' },
    });
    membersHandler({
      eventType: 'UPDATE',
      new: { id: 'mem-2', room_id: 'room-1', is_ready: true, updated_at: '2026-12-01T00:00:02Z' },
    });
    expect(onMemberEvent).toHaveBeenCalledTimes(2);

    unsubscribe();
    expect(removeChannelMock).toHaveBeenCalledWith(channelMock);
  });

  it('verifies Migration 005 fixes pgcrypto schema, collision retries, host membership, and SECURITY DEFINER privileges', () => {
    const sql005 = fs.readFileSync(
      path.resolve(process.cwd(), 'supabase/migrations/005_phase5_fix_room_invite_code_pgcrypto.sql'),
      'utf8'
    );
    const sql003 = fs.readFileSync(
      path.resolve(process.cwd(), 'supabase/migrations/003_phase3_auth_rooms_lobby.sql'),
      'utf8'
    );

    expect(sql005).toContain('CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions');
    expect(sql005).toContain('SET search_path = public, extensions');
    expect(sql005).toContain('extensions.gen_random_bytes(8)');
    expect(sql005).toContain('WHEN unique_violation THEN');
    expect(sql005).toContain("INSERT INTO public.room_members (room_id, player_id, role, is_ready, status)");
    expect(sql005).toContain('REVOKE ALL ON FUNCTION public.generate_room_invite_code() FROM PUBLIC, anon, authenticated');
    expect(sql005).toContain('REVOKE ALL ON FUNCTION public.create_private_room(TEXT, INTEGER, UUID) FROM PUBLIC, anon');
    expect(sql005).toContain('GRANT EXECUTE ON FUNCTION public.create_private_room(TEXT, INTEGER, UUID) TO authenticated');

    // Fresh-install consistency check in 003
    expect(sql003).toContain('CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions');
    expect(sql003).toContain('extensions.gen_random_bytes(8)');
    expect(sql003).toContain('SET search_path = public, extensions');
  });
});
