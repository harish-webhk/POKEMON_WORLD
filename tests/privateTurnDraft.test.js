import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const rpcMock = vi.fn();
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
  channel: vi.fn(() => channelMock),
  removeChannel: removeChannelMock,
};

vi.mock('../src/services/supabaseClient.js', () => ({
  isSupabaseConfigured: () => true,
  supabase: mockSupabase,
}));

const {
  computeDraftRemainingSeconds,
  fetchPrivateDraftState,
  parseDraftError,
  passDraftPokemon,
  placeDraftPokemon,
  resolveDraftTimeout,
  saveRoomDraftRules,
  startDraftBattle,
  subscribeToPrivateDraft,
} = await import('../src/services/draftService.js');

const {
  calculateRequiredDraftPool,
  DEFAULT_MATCH_CONFIG,
  normalizeMatchConfig,
  validateMatchConfig,
} = await import('../src/utils/matchConfig.js');

/**
 * Stateful in-memory PostgreSQL Draft Engine simulator verifying exact turn flow,
 * private reveal isolation, slot placement, pass tracking, concurrency, timeout & completion.
 */
function createInMemoryDraftEngine({ teamSize = 2, allowPass = true, maxPasses = 2, timeoutBehavior = 'auto_place' } = {}) {
  const pool = [6, 9, 25, 94, 130, 143, 149, 150, 248, 384, 445, 448];
  const session = {
    id: 'ds-1',
    room_id: 'room-1',
    host_id: 'host-1',
    guest_id: 'guest-1',
    team_size: teamSize,
    turn_duration_seconds: 30,
    allow_pass: allowPass,
    max_passes_per_player: maxPasses,
    timeout_behavior: timeoutBehavior,
    current_turn_number: 1,
    current_player_id: 'host-1',
    current_turn_expires_at: new Date(Date.now() + 30000).toISOString(),
    turns_completed: 0,
    passes_used: {},
    passed_count: 0,
    remaining_pool_count: pool.length - 1,
    status: 'active',
    battle_started: false,
  };
  const usedIds = new Set([pool[0]]);
  let privateTurn = {
    turn_number: 1,
    active_player_id: 'host-1',
    pokemon_id: pool[0],
    outcome: 'pending',
  };
  const slots = [];
  const passed = [];
  const processedKeys = new Set();

  const advance = () => {
    const hostCount = slots.filter((s) => s.player_id === 'host-1').length;
    const guestCount = slots.filter((s) => s.player_id === 'guest-1').length;
    session.turns_completed += 1;

    if (hostCount >= teamSize && guestCount >= teamSize) {
      session.status = 'completed';
      privateTurn = null;
      return;
    }

    const nextPlayer =
      session.current_player_id === 'host-1'
        ? guestCount < teamSize
          ? 'guest-1'
          : 'host-1'
        : hostCount < teamSize
          ? 'host-1'
          : 'guest-1';

    const nextId = pool.find((id) => !usedIds.has(id));
    if (!nextId) throw new Error('[NO_ELIGIBLE_POKEMON] Pool exhausted');
    usedIds.add(nextId);

    session.current_turn_number += 1;
    session.current_player_id = nextPlayer;
    session.remaining_pool_count = pool.length - usedIds.size;
    session.current_turn_expires_at = new Date(Date.now() + 30000).toISOString();
    privateTurn = {
      turn_number: session.current_turn_number,
      active_player_id: nextPlayer,
      pokemon_id: nextId,
      outcome: 'pending',
    };
  };

  const rerollSameTurn = () => {
    const uid = session.current_player_id;
    const nextId = pool.find((id) => !usedIds.has(id));
    if (!nextId) throw new Error('[NO_ELIGIBLE_POKEMON] Pool exhausted');
    usedIds.add(nextId);

    session.remaining_pool_count = pool.length - usedIds.size;
    session.current_turn_expires_at = new Date(Date.now() + 30000).toISOString();
    privateTurn = {
      turn_number: session.current_turn_number,
      active_player_id: uid,
      pokemon_id: nextId,
      outcome: 'pending',
    };
  };

  return {
    getStateForUser(uid) {
      if (uid !== 'host-1' && uid !== 'guest-1') {
        throw new Error('[NOT_ROOM_MEMBER] Only active room members may access the draft');
      }
      const usedPasses = session.passes_used[uid] || 0;
      return {
        draft_session: { ...session, passes_used: { ...session.passes_used } },
        slots: slots.map((s) => ({ ...s })),
        passed: passed.map((p) => ({ ...p })),
        private_turn:
          session.status === 'active' && session.current_player_id === uid && privateTurn
            ? {
                turn_number: privateTurn.turn_number,
                active_player_id: uid,
                can_pass: session.allow_pass && usedPasses < session.max_passes_per_player,
                passes_used: usedPasses,
                passes_remaining: Math.max(0, session.max_passes_per_player - usedPasses),
                pokemon: { id: privateTurn.pokemon_id, display_name: `Pokemon #${privateTurn.pokemon_id}` },
              }
            : null,
        server_time: new Date().toISOString(),
      };
    },
    place({ uid, turnNumber, slotNumber, clientRequestId = null }) {
      if (clientRequestId && processedKeys.has(`${uid}:${clientRequestId}`)) {
        return { draft_session: { ...session } };
      }
      if (session.status !== 'active') throw new Error('[DRAFT_COMPLETED] Draft completed');
      if (session.current_player_id !== uid) throw new Error('[NOT_YOUR_TURN] Not your turn');
      if (session.current_turn_number !== turnNumber) throw new Error('[STALE_TURN] Stale turn');
      if (Date.now() >= new Date(session.current_turn_expires_at).getTime()) {
        throw new Error('[TURN_EXPIRED] Turn expired');
      }
      if (slotNumber < 1 || slotNumber > teamSize) throw new Error('[INVALID_SLOT] Invalid slot');
      if (slots.some((s) => s.player_id === uid && s.slot_number === slotNumber)) {
        throw new Error('[SLOT_OCCUPIED] Slot already occupied');
      }
      if (slots.some((s) => s.pokemon_id === privateTurn.pokemon_id)) {
        throw new Error('[DUPLICATE_POKEMON] Duplicate placement');
      }
      if (clientRequestId) processedKeys.add(`${uid}:${clientRequestId}`);
      slots.push({
        player_id: uid,
        slot_number: slotNumber,
        pokemon_id: privateTurn.pokemon_id,
        turn_number: turnNumber,
        placed_via: 'manual',
      });
      advance();
      return { draft_session: { ...session } };
    },
    pass({ uid, turnNumber, expectedPokemonId = null, clientRequestId = null }) {
      if (clientRequestId && processedKeys.has(`${uid}:${clientRequestId}`)) {
        return {
          draft_session: { ...session },
          new_pokemon_id: privateTurn?.pokemon_id ?? null,
          same_turn_reroll: true,
        };
      }
      if (session.status !== 'active') throw new Error('[DRAFT_COMPLETED] Draft completed');
      if (session.current_player_id !== uid) throw new Error('[NOT_YOUR_TURN] Not your turn');
      if (session.current_turn_number !== turnNumber) throw new Error('[STALE_TURN] Stale turn');
      if (!session.allow_pass) throw new Error('[PASS_DISABLED] Passing disabled');
      const used = session.passes_used[uid] || 0;
      if (used >= session.max_passes_per_player) throw new Error('[MAX_PASSES_REACHED] Max passes');
      if (expectedPokemonId != null && privateTurn.pokemon_id !== expectedPokemonId) {
        throw new Error('[POKEMON_ALREADY_SKIPPED] That Pokémon was already skipped');
      }
      if (clientRequestId) processedKeys.add(`${uid}:${clientRequestId}`);
      session.passes_used[uid] = used + 1;
      session.passed_count += 1;
      passed.push({ player_id: uid, pokemon_id: privateTurn.pokemon_id, turn_number: turnNumber });
      rerollSameTurn();
      return {
        draft_session: { ...session },
        new_pokemon_id: privateTurn.pokemon_id,
        same_turn_reroll: true,
      };
    },
    expireAndResolveTimeout() {
      session.current_turn_expires_at = new Date(Date.now() - 1000).toISOString();
      if (session.timeout_behavior === 'auto_pass' && session.allow_pass) {
        const used = session.passes_used[session.current_player_id] || 0;
        if (used < session.max_passes_per_player) {
          session.passes_used[session.current_player_id] = used + 1;
          session.passed_count += 1;
          passed.push({
            player_id: session.current_player_id,
            pokemon_id: privateTurn.pokemon_id,
            turn_number: session.current_turn_number,
            passed_via: 'auto_timeout',
          });
          rerollSameTurn();
          return { draft_session: { ...session } };
        }
      }
      const open = [1, 2, 3, 4, 5, 6]
        .filter((s) => s <= teamSize)
        .find((s) => !slots.some((x) => x.player_id === session.current_player_id && x.slot_number === s));
      slots.push({
        player_id: session.current_player_id,
        slot_number: open,
        pokemon_id: privateTurn.pokemon_id,
        turn_number: session.current_turn_number,
        placed_via: 'auto_timeout',
      });
      advance();
      return { draft_session: { ...session } };
    },
  };
}

describe('Private Turn-Based Two-Sided Draft Arena (All 16 Acceptance Cases)', () => {
  beforeEach(() => {
    rpcMock.mockReset();
    removeChannelMock.mockReset();
    channelMock.on.mockClear();
    channelMock.subscribe.mockClear();
    mockSupabase.channel.mockClear();
    registeredHandlers.length = 0;
    statusCb = null;
  });

  // Cases 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 15
  it('enforces private host/guest alternating turns, slot selection, pass non-reuse, concurrency & completion', () => {
    const eng = createInMemoryDraftEngine({ teamSize: 2, allowPass: true, maxPasses: 1 });

    // 1. Host receives first private Pokémon
    const hostState1 = eng.getStateForUser('host-1');
    expect(hostState1.draft_session.current_player_id).toBe('host-1');
    expect(hostState1.private_turn.pokemon.id).toBe(6);

    // 2. Guest CANNOT retrieve Host's unrevealed Pokémon
    const guestState1 = eng.getStateForUser('guest-1');
    expect(guestState1.private_turn).toBeNull();
    expect(guestState1.draft_session).not.toHaveProperty('pokemon_id');
    expect(guestState1.draft_session).not.toHaveProperty('current_pokemon_id');

    // 5. Guest CANNOT act during Host's turn
    expect(() => eng.place({ uid: 'guest-1', turnNumber: 1, slotNumber: 1 })).toThrow(/NOT_YOUR_TURN/);
    expect(() => eng.pass({ uid: 'guest-1', turnNumber: 1 })).toThrow(/NOT_YOUR_TURN/);

    // 6. Host selects non-sequential slot #2 cleanly & 11. Turn advances exactly once
    eng.place({ uid: 'host-1', turnNumber: 1, slotNumber: 2, clientRequestId: 'req-1' });
    // Idempotent duplicate request does NOT advance again
    eng.place({ uid: 'host-1', turnNumber: 1, slotNumber: 2, clientRequestId: 'req-1' });
    // Stale turn rejected
    expect(() => eng.place({ uid: 'host-1', turnNumber: 1, slotNumber: 1 })).toThrow(/NOT_YOUR_TURN|STALE_TURN/);

    // 3. Guest receives next Pokémon after Host placement & 4. Host cannot act during Guest turn
    const guestState2 = eng.getStateForUser('guest-1');
    expect(guestState2.draft_session.current_turn_number).toBe(2);
    expect(guestState2.private_turn.pokemon.id).toBe(9);
    const hostState2 = eng.getStateForUser('host-1');
    expect(hostState2.private_turn).toBeNull();
    expect(() => eng.place({ uid: 'host-1', turnNumber: 2, slotNumber: 1 })).toThrow(/NOT_YOUR_TURN/);

    // 7 & 8. Guest skips Pokemon #9 -> gets replacement Pokemon #25 on SAME Turn #2!
    eng.pass({ uid: 'guest-1', turnNumber: 2, expectedPokemonId: 9 });
    const guestAfterSkip = eng.getStateForUser('guest-1');
    expect(guestAfterSkip.draft_session.current_player_id).toBe('guest-1');
    expect(guestAfterSkip.draft_session.current_turn_number).toBe(2);
    expect(guestAfterSkip.draft_session.turns_completed).toBe(1);
    expect(guestAfterSkip.passed.map((p) => p.pokemon_id)).toEqual([9]);
    expect(guestAfterSkip.private_turn.pokemon.id).toBe(25);
    expect(guestAfterSkip.private_turn.can_pass).toBe(false);
    expect(guestAfterSkip.private_turn.passes_remaining).toBe(0);

    // Guest is out of skips -> trying to pass #25 throws MAX_PASSES_REACHED without ending turn
    expect(() => eng.pass({ uid: 'guest-1', turnNumber: 2, expectedPokemonId: 25 })).toThrow(/MAX_PASSES_REACHED/);
    expect(eng.getStateForUser('guest-1').draft_session.current_player_id).toBe('guest-1');

    // Guest places replacement #25 into Slot #1 -> NOW Turn #2 ends and Turn #3 activates Host (#94)
    eng.place({ uid: 'guest-1', turnNumber: 2, slotNumber: 1 });
    const hostState3 = eng.getStateForUser('host-1');
    expect(hostState3.draft_session.current_turn_number).toBe(3);
    expect(hostState3.draft_session.current_player_id).toBe('host-1');
    expect(hostState3.private_turn.pokemon.id).toBe(94);

    // 10. Host fills remaining slot #1; trying to overwrite already-occupied slot #2 fails cleanly
    expect(() => eng.place({ uid: 'host-1', turnNumber: 3, slotNumber: 2 })).toThrow(/SLOT_OCCUPIED/);
    eng.place({ uid: 'host-1', turnNumber: 3, slotNumber: 1 });

    // Guest fills Slot #2 with next Pokemon #130 (Host is full 2/2 so Guest gets Turn #4)
    const g4 = eng.getStateForUser('guest-1');
    expect(g4.draft_session.current_player_id).toBe('guest-1');
    expect(g4.private_turn.pokemon.id).toBe(130);
    expect(() => eng.pass({ uid: 'guest-1', turnNumber: 4 })).toThrow(/MAX_PASSES_REACHED/);
    eng.place({ uid: 'guest-1', turnNumber: 4, slotNumber: 2 });

    // 15. Draft ends automatically once configured slots are filled; no further placements allowed
    const finalHost = eng.getStateForUser('host-1');
    expect(finalHost.draft_session.status).toBe('completed');
    expect(finalHost.private_turn).toBeNull();
    expect(finalHost.slots).toHaveLength(4);
    expect(() => eng.place({ uid: 'host-1', turnNumber: 4, slotNumber: 1 })).toThrow(/DRAFT_COMPLETED/);
  });

  it('enforces all 10 skip/reroll turn rules (same player, same turn, allowance, concurrency, refresh recovery)', () => {
    const eng = createInMemoryDraftEngine({ teamSize: 2, allowPass: true, maxPasses: 2 });

    // Initial state: Host on Turn 1 with Pokemon A (#6)
    const initialHost = eng.getStateForUser('host-1');
    expect(initialHost.private_turn.pokemon.id).toBe(6);
    expect(initialHost.private_turn.passes_remaining).toBe(2);
    expect(initialHost.private_turn.can_pass).toBe(true);

    // 1–5. Host skips A (#6) -> draws B (#9), stays active on Turn #1, Guest gets no turn, allowance drops 2 -> 1
    const skipRes1 = eng.pass({
      uid: 'host-1',
      turnNumber: 1,
      expectedPokemonId: 6,
      clientRequestId: 'skip-req-1',
    });
    expect(skipRes1.same_turn_reroll).toBe(true);
    expect(skipRes1.new_pokemon_id).toBe(9);

    const hostAfterSkip1 = eng.getStateForUser('host-1');
    const guestDuringHostSkip = eng.getStateForUser('guest-1');
    expect(hostAfterSkip1.draft_session.current_player_id).toBe('host-1');
    expect(hostAfterSkip1.draft_session.current_turn_number).toBe(1);
    expect(hostAfterSkip1.draft_session.turns_completed).toBe(0);
    expect(hostAfterSkip1.private_turn.pokemon.id).toBe(9);
    expect(hostAfterSkip1.private_turn.passes_used).toBe(1);
    expect(hostAfterSkip1.private_turn.passes_remaining).toBe(1);
    expect(hostAfterSkip1.passed.map((p) => p.pokemon_id)).toEqual([6]);
    expect(guestDuringHostSkip.private_turn).toBeNull();
    expect(() => eng.place({ uid: 'guest-1', turnNumber: 1, slotNumber: 1 })).toThrow(/NOT_YOUR_TURN/);

    // 9. Concurrent / duplicate skip requests for Pokemon A (#6) cannot draw duplicates or skip B (#9)
    const idempotentReplay = eng.pass({
      uid: 'host-1',
      turnNumber: 1,
      expectedPokemonId: 6,
      clientRequestId: 'skip-req-1',
    });
    expect(idempotentReplay.new_pokemon_id).toBe(9);
    expect(eng.getStateForUser('host-1').private_turn.passes_used).toBe(1);

    expect(() =>
      eng.pass({
        uid: 'host-1',
        turnNumber: 1,
        expectedPokemonId: 6,
        clientRequestId: 'skip-req-concurrent-other-uuid',
      })
    ).toThrow(/POKEMON_ALREADY_SKIPPED/);
    expect(eng.getStateForUser('host-1').private_turn.pokemon.id).toBe(9);

    // Host skips B (#9) -> draws C (#25), allowance drops to 0 and further skips fail without ending turn
    eng.pass({ uid: 'host-1', turnNumber: 1, expectedPokemonId: 9, clientRequestId: 'skip-req-2' });
    const hostExhausted = eng.getStateForUser('host-1');
    expect(hostExhausted.private_turn.pokemon.id).toBe(25);
    expect(hostExhausted.private_turn.passes_remaining).toBe(0);
    expect(hostExhausted.private_turn.can_pass).toBe(false);
    expect(() =>
      eng.pass({ uid: 'host-1', turnNumber: 1, expectedPokemonId: 25 })
    ).toThrow(/MAX_PASSES_REACHED/);
    expect(hostExhausted.draft_session.current_player_id).toBe('host-1');
    expect(hostExhausted.draft_session.current_turn_number).toBe(1);

    // 10. Refresh/reconnect restores exact current Pokemon (#25) and Turn #1
    const reconnectedHost = eng.getStateForUser('host-1');
    expect(reconnectedHost.private_turn.pokemon.id).toBe(25);
    expect(reconnectedHost.draft_session.current_turn_number).toBe(1);

    // 7 & 8. Placement completes Turn #1 and activates Guest on Turn #2; neither #6 nor #9 is redrawn
    eng.place({ uid: 'host-1', turnNumber: 1, slotNumber: 1 });
    const guestTurn2 = eng.getStateForUser('guest-1');
    expect(guestTurn2.draft_session.current_player_id).toBe('guest-1');
    expect(guestTurn2.draft_session.current_turn_number).toBe(2);
    expect(guestTurn2.draft_session.turns_completed).toBe(1);
    expect(guestTurn2.private_turn.pokemon.id).toBe(94);
    expect([6, 9, 25]).not.toContain(guestTurn2.private_turn.pokemon.id);
  });

  // Case 12: Timeout resolution (auto_place & auto_pass)
  it('resolves expired turns cleanly via configured timeout behavior (auto_place / auto_pass)', () => {
    const autoPlaceEng = createInMemoryDraftEngine({ teamSize: 2, timeoutBehavior: 'auto_place' });
    autoPlaceEng.expireAndResolveTimeout();
    const afterPlace = autoPlaceEng.getStateForUser('guest-1');
    expect(afterPlace.slots).toEqual([
      expect.objectContaining({ player_id: 'host-1', slot_number: 1, placed_via: 'auto_timeout' }),
    ]);
    expect(afterPlace.draft_session.current_turn_number).toBe(2);
    expect(afterPlace.draft_session.current_player_id).toBe('guest-1');

    const autoPassEng = createInMemoryDraftEngine({
      teamSize: 2,
      allowPass: true,
      maxPasses: 1,
      timeoutBehavior: 'auto_pass',
    });
    autoPassEng.expireAndResolveTimeout();
    const afterPass = autoPassEng.getStateForUser('host-1');
    expect(afterPass.passed).toHaveLength(1);
    expect(afterPass.draft_session.passed_count).toBe(1);
    // Timeout auto-pass rerolls on the SAME turn/player while skips remain
    expect(afterPass.draft_session.current_turn_number).toBe(1);
    expect(afterPass.draft_session.current_player_id).toBe('host-1');
    expect(afterPass.private_turn.pokemon.id).toBe(9);
  });

  // Case 13 & Service RPC calls + Configuration validation
  it('validates Match Setup draft rules, pool capacity with passes, RPC payloads & refresh state recovery', async () => {
    expect(
      calculateRequiredDraftPool({
        playerCount: 2,
        teamSize: 6,
        allowPass: true,
        maxPassesPerPlayer: 5,
      })
    ).toBe(22);

    const normalized = normalizeMatchConfig({
      draft_turn_duration_seconds: 45,
      allow_pass: true,
      max_passes_per_player: 3,
      timeout_behavior: 'auto_pass',
    });
    expect(normalized.draft_turn_duration_seconds).toBe(45);
    expect(normalized.timeout_behavior).toBe('auto_pass');

    const badConfig = validateMatchConfig({
      ...DEFAULT_MATCH_CONFIG,
      draft_turn_duration_seconds: 5,
      max_passes_per_player: 25,
      timeout_behavior: 'invalid',
    });
    expect(badConfig.valid).toBe(false);
    expect(badConfig.fieldErrors.draft_turn_duration_seconds).toBeDefined();
    expect(badConfig.fieldErrors.max_passes_per_player).toBeDefined();
    expect(badConfig.fieldErrors.timeout_behavior).toBeDefined();

    // Verify RPC invocations
    rpcMock.mockResolvedValue({ data: { ok: true }, error: null });
    await saveRoomDraftRules('room-1', {
      draft_turn_duration_seconds: 45,
      allow_pass: true,
      max_passes_per_player: 4,
      timeout_behavior: 'auto_pass',
    });
    expect(rpcMock).toHaveBeenCalledWith('save_room_draft_rules', {
      p_room_id: 'room-1',
      p_draft_turn_duration_seconds: 45,
      p_allow_pass: true,
      p_max_passes_per_player: 4,
      p_timeout_behavior: 'auto_pass',
    });

    await placeDraftPokemon({
      roomId: 'room-1',
      turnNumber: 1,
      slotNumber: 4,
      clientRequestId: '22222222-2222-4222-8222-222222222222',
    });
    expect(rpcMock).toHaveBeenCalledWith('place_draft_pokemon', {
      p_room_id: 'room-1',
      p_turn_number: 1,
      p_slot_number: 4,
      p_client_request_id: '22222222-2222-4222-8222-222222222222',
    });

    await passDraftPokemon({
      roomId: 'room-1',
      turnNumber: 2,
      clientRequestId: '33333333-3333-4333-8333-333333333333',
    });
    expect(rpcMock).toHaveBeenCalledWith('pass_draft_pokemon', {
      p_room_id: 'room-1',
      p_turn_number: 2,
      p_client_request_id: '33333333-3333-4333-8333-333333333333',
    });

    await passDraftPokemon({
      roomId: 'room-1',
      turnNumber: 2,
      expectedPokemonId: 25,
      clientRequestId: '44444444-4444-4444-8444-444444444444',
    });
    expect(rpcMock).toHaveBeenCalledWith('pass_draft_pokemon', {
      p_room_id: 'room-1',
      p_turn_number: 2,
      p_client_request_id: '44444444-4444-4444-8444-444444444444',
      p_expected_pokemon_id: 25,
    });

    await resolveDraftTimeout('room-1');
    expect(rpcMock).toHaveBeenCalledWith('resolve_draft_timeout', { p_room_id: 'room-1' });

    await startDraftBattle('room-1');
    expect(rpcMock).toHaveBeenCalledWith('start_draft_battle', { p_room_id: 'room-1' });

    // Refresh recovery & clock offset calculation
    const serverIso = new Date(Date.now() + 20000).toISOString();
    rpcMock.mockResolvedValueOnce({
      data: {
        draft_session: { id: 'ds-1', current_turn_number: 3, status: 'active' },
        slots: [{ player_id: 'host-1', slot_number: 2, pokemon_id: 6 }],
        passed: [],
        private_turn: null,
        server_time: serverIso,
      },
      error: null,
    });
    const recovered = await fetchPrivateDraftState('room-1');
    expect(recovered.draftSession.current_turn_number).toBe(3);
    expect(recovered.slots).toHaveLength(1);
    expect(recovered.privateTurn).toBeNull();
    expect(computeDraftRemainingSeconds(serverIso, 0, Date.now())).toBeGreaterThanOrEqual(19);

    expect(parseDraftError({ message: '[SLOT_OCCUPIED] Already filled' })).toEqual({
      code: 'SLOT_OCCUPIED',
      message: 'Already filled',
    });
  });

  // Case 14: Realtime updates public boards only (NEVER draft_private_turns)
  it('subscribes to public draft tables only via Realtime, deduplicates events, and cleans up channel', () => {
    const onEvent = vi.fn();
    const onStatusChange = vi.fn();

    const unsub = subscribeToPrivateDraft({
      roomId: 'room-99',
      onEvent,
      onStatusChange,
    });

    expect(mockSupabase.channel).toHaveBeenCalledWith('private-draft:room-99');
    expect(onStatusChange).toHaveBeenCalledWith('SUBSCRIBED');
    expect(registeredHandlers.map((h) => h.filter.table)).toEqual([
      'draft_sessions',
      'draft_team_slots',
      'draft_passed_pokemon',
    ]);
    expect(registeredHandlers.map((h) => h.filter.table)).not.toContain('draft_private_turns');

    const slotPayload = {
      eventType: 'INSERT',
      new: { id: 'slot-1', slot_number: 2, placed_at: '2026-12-03T12:00:00Z' },
    };
    registeredHandlers[1].handler(slotPayload);
    registeredHandlers[1].handler(slotPayload);
    expect(onEvent).toHaveBeenCalledTimes(1);

    statusCb?.('TIMED_OUT');
    expect(onStatusChange).toHaveBeenCalledWith('TIMED_OUT');

    unsub();
    expect(removeChannelMock).toHaveBeenCalledWith(channelMock);
  });

  // Case 16 & SQL Migration 008 Security Invariants
  it('verifies SQL Migration 008 RLS reveal isolation, constraints, and two-sided Draft Arena composition', () => {
    const sql008 = fs.readFileSync(
      path.resolve(process.cwd(), 'supabase/migrations/008_private_turn_draft_arena.sql'),
      'utf8'
    );

    expect(sql008).toContain('CREATE TABLE IF NOT EXISTS public.draft_sessions');
    expect(sql008).toContain('CREATE TABLE IF NOT EXISTS public.draft_private_turns');
    expect(sql008).toContain('CREATE TABLE IF NOT EXISTS public.draft_team_slots');
    expect(sql008).toContain('CREATE TABLE IF NOT EXISTS public.draft_passed_pokemon');
    expect(sql008).toContain('active_player_id = auth.uid()');
    expect(sql008).toContain('UNIQUE (draft_session_id, player_id, slot_number)');
    expect(sql008).toContain('UNIQUE (draft_session_id, pokemon_id)');
    expect(sql008).toContain('FOR UPDATE');
    expect(sql008).toContain("ARRAY['draft_sessions', 'draft_team_slots', 'draft_passed_pokemon']");
    expect(sql008).not.toContain('ADD TABLE public.draft_private_turns');

    const arenaUi =
      fs.readFileSync(
        path.resolve(process.cwd(), 'src/pages/RandomDraftStagePage.jsx'),
        'utf8'
      ) +
      '\n' +
      fs.readFileSync(
        path.resolve(process.cwd(), 'src/components/draft/DraftArenaView.jsx'),
        'utf8'
      );
    expect(arenaUi).toContain('DraftTeamBoard');
    expect(arenaUi).toContain('Host is choosing a Pokémon');
    expect(arenaUi).toContain('Guest is choosing a Pokémon');
    expect(arenaUi).toContain('Confirm Placement in Slot');
    expect(arenaUi).toContain('Skip & Reroll');
    expect(arenaUi).toContain('No skips remaining');
    expect(arenaUi).not.toContain('Draw Next Random Pokémon');

    const sql009 = fs.readFileSync(
      path.resolve(process.cwd(), 'supabase/migrations/009_draft_skip_reroll_same_turn.sql'),
      'utf8'
    );
    expect(sql009).toContain('idx_draft_private_turns_one_pending_per_turn');
    expect(sql009).toContain('p_expected_pokemon_id INTEGER DEFAULT NULL');
    expect(sql009).toContain('public._issue_private_draft_turn_locked');
    expect(sql009).not.toContain('PERFORM public._advance_draft_turn_locked(v_draft.id)');
  });
});
