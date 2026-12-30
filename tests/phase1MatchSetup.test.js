import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const rpcMock = vi.fn();
const fromMock = vi.fn();
const removeChannelMock = vi.fn();
const registeredHandlers = [];
let statusCb = null;

const channelMock = {
  on: vi.fn((type, filter, handler) => {
    registeredHandlers.push({ type, filter, handler });
    return channelMock;
  }),
  subscribe: vi.fn((cb) => {
    statusCb = cb;
    cb?.('SUBSCRIBED');
    return channelMock;
  }),
};

const mockSupabase = {
  rpc: rpcMock,
  from: fromMock,
  channel: vi.fn(() => channelMock),
  removeChannel: removeChannelMock,
};

vi.mock('../src/services/supabaseClient.js', () => ({
  isSupabaseConfigured: () => true,
  supabase: mockSupabase,
}));

const {
  DEFAULT_MATCH_CONFIG,
  normalizeMatchConfig,
  validateMatchConfig,
} = await import('../src/utils/matchConfig.js');

const {
  fetchOnlineMultiplayerSummary,
  fetchRoomMatchConfig,
  parseMatchSetupError,
  saveRoomMatchConfig,
  subscribeToMatchSetup,
} = await import('../src/services/matchSetupService.js');

const { evaluateRoomStartReadiness } = await import('../src/services/roomService.js');
const { parseHashRoute } = await import('../src/utils/routing.js');

describe('Phase 1: Multiplayer Game Home, Match Setup, Trainer Matchup & Realtime', () => {
  beforeEach(() => {
    rpcMock.mockReset();
    fromMock.mockReset();
    removeChannelMock.mockReset();
    channelMock.on.mockClear();
    channelMock.subscribe.mockClear();
    mockSupabase.channel.mockClear();
    registeredHandlers.length = 0;
    statusCb = null;
  });

  it('defaults root & #/home to Game Home while preserving Pokédex and protected setup/matchup routes', async () => {
    expect(parseHashRoute('')).toEqual({ route: 'home', pokemonId: null, roomId: null });
    expect(parseHashRoute('#/home')).toEqual({ route: 'home', pokemonId: null, roomId: null });
    expect(parseHashRoute('#/pokedex')).toEqual({ route: 'pokedex', pokemonId: null, roomId: null });
    expect(parseHashRoute('#/setup/room-1')).toEqual({ route: 'setup', pokemonId: null, roomId: 'room-1' });
    expect(parseHashRoute('#/matchup/room-1')).toEqual({ route: 'matchup', pokemonId: null, roomId: 'room-1' });

    const appSource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/App.jsx'),
      'utf8'
    );

    // App.jsx exports only React components so Vite Fast Refresh never invalidates
    expect(appSource).not.toContain('export function parseHashRoute');

    // Verify setup, matchup, draft, lobby, create-room, join-room, auction, and team routes are wrapped in ProtectedRoute
    for (const protectedRoute of ['setup', 'matchup', 'draft', 'lobby', 'create-room', 'join-room', 'auction', 'team', 'team-compare']) {
      const pattern = new RegExp(`route === '${protectedRoute}'[\\s\\S]*?<ProtectedRoute`, 'm');
      expect(appSource).toMatch(pattern);
    }

    // Verify Navbar exposes Game Home without forcing Pokédex-first while keeping Pokédex directly accessible
    const navbarSource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/Navbar.jsx'),
      'utf8'
    );
    expect(navbarSource).toContain("id: 'home'");
    expect(navbarSource).toContain("id: 'pokedex'");
    expect(navbarSource).toContain("id: 'active-room'");

    // Match workflow tabs remain cleanly accessible inside MatchFlowHeader
    const flowHeaderSource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/MatchFlowHeader.jsx'),
      'utf8'
    );
    expect(flowHeaderSource).toContain("id: 'setup'");
    expect(flowHeaderSource).toContain("id: 'matchup'");
  });

  it('validates match setup settings and rejects out-of-bounds or capacity-conflicting values', () => {
    const valid = validateMatchConfig(
      {
        ...DEFAULT_MATCH_CONFIG,
        max_players: 4,
        team_size: 5,
        selected_roles: DEFAULT_MATCH_CONFIG.selected_roles.slice(0, 5),
        match_format: 'multi_player_draft',
        battle_rounds: 5,
        starting_budget: 200,
        min_starting_bid: 5,
        min_bid_increment: 5,
        bid_duration_seconds: 45,
        late_bid_window_seconds: 10,
        late_bid_extension_seconds: 15,
      },
      3
    );
    expect(valid.valid).toBe(true);
    expect(valid.errors).toEqual([]);

    const invalid = validateMatchConfig(
      {
        max_players: 2,
        team_size: 0,
        match_format: 'invalid_format',
        battle_rounds: 20,
        starting_budget: 5,
        min_starting_bid: 10,
        min_bid_increment: 0,
        bid_duration_seconds: 5,
        late_bid_window_seconds: 12,
        late_bid_extension_seconds: 90,
      },
      3 // 3 active players > max_players 2
    );
    expect(invalid.valid).toBe(false);
    expect(invalid.fieldErrors.max_players).toMatch(/cannot be below currently joined players/i);
    expect(invalid.fieldErrors.team_size).toBeDefined();
    expect(invalid.fieldErrors.match_format).toBeDefined();
    expect(invalid.fieldErrors.battle_rounds).toBeDefined();
    expect(invalid.fieldErrors.starting_budget).toBeDefined();
    expect(invalid.fieldErrors.min_starting_bid).toBeDefined();
    expect(invalid.fieldErrors.min_bid_increment).toBeDefined();
    expect(invalid.fieldErrors.bid_duration_seconds).toBeDefined();
    expect(invalid.fieldErrors.late_bid_window_seconds).toBeDefined();
    expect(invalid.fieldErrors.late_bid_extension_seconds).toBeDefined();
  });

  it('normalizes room match config defaults and locks setup once room leaves waiting state', () => {
    const waitingCfg = normalizeMatchConfig(null, { max_players: 2, status: 'waiting' });
    expect(waitingCfg.match_format).toBe('1v1_draft');
    expect(waitingCfg.selection_method).toBe('random');
    expect(waitingCfg.auction_mode).toBe('standard');
    expect(waitingCfg.starting_budget).toBe(100);
    expect(waitingCfg.bid_duration_seconds).toBe(30);
    expect(waitingCfg.setup_status).toBe('configuring');

    const startedCfg = normalizeMatchConfig(
      { starting_budget: 250, bid_duration_seconds: 60 },
      { max_players: 4, status: 'pre_auction' }
    );
    expect(startedCfg.starting_budget).toBe(250);
    expect(startedCfg.bid_duration_seconds).toBe(60);
    expect(startedCfg.setup_status).toBe('locked');
  });

  it('enforces host-only match config persistence via RPC and retrieves config & online summary cleanly', async () => {
    rpcMock.mockResolvedValueOnce({
      data: { room_id: 'room-1', starting_budget: 150, bid_duration_seconds: 45 },
      error: null,
    });

    const saved = await saveRoomMatchConfig(
      'room-1',
      {
        ...DEFAULT_MATCH_CONFIG,
        max_players: 2,
        starting_budget: 150,
        bid_duration_seconds: 45,
      },
      2
    );
    expect(saved.starting_budget).toBe(150);
    expect(rpcMock).toHaveBeenCalledWith('save_room_match_config', {
      p_room_id: 'room-1',
      p_max_players: 2,
      p_team_size: 6,
      p_match_format: '1v1_draft',
      p_battle_rounds: 6,
      p_starting_budget: 150,
      p_min_starting_bid: 1,
      p_min_bid_increment: 1,
      p_bid_duration_seconds: 45,
      p_late_bid_window_seconds: 10,
      p_late_bid_extension_seconds: 10,
    });

    // Non-host error propagation
    rpcMock.mockResolvedValueOnce({
      data: null,
      error: { message: '[HOST_ONLY] Only the room host can modify match configuration' },
    });
    await expect(
      saveRoomMatchConfig('room-1', DEFAULT_MATCH_CONFIG, 2)
    ).rejects.toThrow(/Only the room host/i);

    expect(parseMatchSetupError({ message: '[SETUP_LOCKED] Match started' })).toEqual({
      code: 'SETUP_LOCKED',
      message: 'Match started',
    });

    // Retrieval from room_match_configs
    const maybeSingleMock = vi.fn().mockResolvedValue({
      data: { room_id: 'room-1', team_size: 4, starting_budget: 150 },
      error: null,
    });
    const eqMock = vi.fn(() => ({ maybeSingle: maybeSingleMock }));
    const selectMock = vi.fn(() => ({ eq: eqMock }));
    fromMock.mockReturnValueOnce({ select: selectMock });

    const fetched = await fetchRoomMatchConfig('room-1');
    expect(fromMock).toHaveBeenCalledWith('room_match_configs');
    expect(fetched.team_size).toBe(4);

    // Online summary
    rpcMock.mockResolvedValueOnce({
      data: { waiting_rooms_count: 3, active_rooms_count: 5, active_trainers_count: 11 },
      error: null,
    });
    const summary = await fetchOnlineMultiplayerSummary();
    expect(summary).toEqual({
      waiting_rooms_count: 3,
      active_rooms_count: 5,
      active_trainers_count: 11,
    });
  });

  it('requires minimum players and full readiness before allowing Matchup Start Match', () => {
    const room = { id: 'room-1', status: 'waiting', min_players: 2 };
    expect(
      evaluateRoomStartReadiness(room, [
        { player_id: 'host-1', is_ready: true },
        { player_id: 'p-2', is_ready: false },
      ]).canStart
    ).toBe(false);

    expect(
      evaluateRoomStartReadiness(room, [
        { player_id: 'host-1', is_ready: true },
        { player_id: 'p-2', is_ready: true },
      ]).canStart
    ).toBe(true);
  });

  it('subscribes to Match Setup & Matchup Realtime events (rooms, members, config, profiles), deduplicates, and cleans up', () => {
    const onRoomEvent = vi.fn();
    const onMemberEvent = vi.fn();
    const onConfigEvent = vi.fn();
    const onProfileEvent = vi.fn();
    const onStatusChange = vi.fn();

    const unsub = subscribeToMatchSetup({
      roomId: 'room-42',
      onRoomEvent,
      onMemberEvent,
      onConfigEvent,
      onProfileEvent,
      onStatusChange,
    });

    expect(mockSupabase.channel).toHaveBeenCalledWith('match-setup:room-42');
    expect(onStatusChange).toHaveBeenCalledWith('SUBSCRIBED');
    expect(registeredHandlers).toHaveLength(4);
    expect(registeredHandlers.map((h) => h.filter.table)).toEqual([
      'rooms',
      'room_members',
      'room_match_configs',
      'player_profiles',
    ]);

    // Simulate disconnect/reconnect
    statusCb?.('TIMED_OUT');
    statusCb?.('SUBSCRIBED');
    expect(onStatusChange).toHaveBeenCalledWith('TIMED_OUT');

    // Config deduplication
    const cfgHandler = registeredHandlers.find((h) => h.filter.table === 'room_match_configs').handler;
    const dupCfg = {
      eventType: 'UPDATE',
      new: { room_id: 'room-42', starting_budget: 200, updated_at: '2026-12-02T12:00:00Z' },
    };
    cfgHandler(dupCfg);
    cfgHandler(dupCfg);
    expect(onConfigEvent).toHaveBeenCalledTimes(1);

    // Avatar/profile update triggers live refresh callback
    const profileHandler = registeredHandlers.find((h) => h.filter.table === 'player_profiles').handler;
    profileHandler({
      eventType: 'UPDATE',
      new: { id: 'u-1', avatar_key: 'lucario', updated_at: '2026-12-02T12:01:00Z' },
    });
    expect(onProfileEvent).toHaveBeenCalledTimes(1);

    unsub();
    expect(removeChannelMock).toHaveBeenCalledWith(channelMock);
  });

  it('enforces Phase 1 security/RLS invariants in migration 006 and strict Phase 1 scope control', () => {
    const sql006 = fs.readFileSync(
      path.resolve(process.cwd(), 'supabase/migrations/006_phase1_match_setup.sql'),
      'utf8'
    );
    expect(sql006).toContain('CREATE TABLE IF NOT EXISTS public.room_match_configs');
    expect(sql006).toContain('ALTER TABLE public.room_match_configs ENABLE ROW LEVEL SECURITY');
    expect(sql006).toContain('public.is_active_room_member(room_id, auth.uid())');
    expect(sql006).toContain("IF v_room.host_id <> v_uid THEN");
    expect(sql006).toContain('SET search_path = public');
    expect(sql006).toContain('REVOKE ALL ON FUNCTION');
    expect(sql006).toContain('ALTER PUBLICATION supabase_realtime ADD TABLE public.room_match_configs');

    // Migration 006 itself stays scoped to Match Setup without mixing Battle tables/RPCs
    expect(sql006).not.toContain('battle_matches');
    expect(sql006).not.toContain('resolve_eligible_pokemon_pool');
    expect(sql006).not.toContain('execute_battle_move');
    expect(fs.existsSync(path.resolve(process.cwd(), 'src/pages/BattleArenaPage.jsx'))).toBe(true);
  });
});
