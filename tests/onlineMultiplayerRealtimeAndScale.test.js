import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import ScaleGameplayView from '../src/components/scale/ScaleGameplayView.jsx';
import { AudioProvider } from '../src/context/AudioContext.tsx';
import {
  createRealtimeRoom,
  createRevisionGuard,
  resolveRoomRole,
  shouldAllowBotOpponent,
} from '../src/lib/realtimeRoom.ts';
import { computeScaleDeductionState, normalizeScalePokemon } from '../src/scale/scaleEngine.js';

const ROOT = resolve(process.cwd());
const readText = (relPath) => readFileSync(resolve(ROOT, relPath), 'utf8');

function buildMockSupabaseClient() {
  const order = [];
  let subscribeCb = null;
  const channelObj = {
    topic: 'room:scale:room-1',
    on: vi.fn(function on() {
      return channelObj;
    }),
    subscribe: vi.fn((cb) => {
      order.push('subscribe');
      subscribeCb = cb;
      return channelObj;
    }),
    send: vi.fn(async () => 'ok'),
    track: vi.fn(async () => 'ok'),
    presenceState: vi.fn(() => ({})),
  };

  const client = {
    auth: {
      getSession: vi.fn(async () => {
        order.push('getSession');
        return {
          data: {
            session: {
              access_token: 'jwt-test-token',
              user: { id: 'user-host-1' },
            },
          },
          error: null,
        };
      }),
    },
    realtime: {
      setAuth: vi.fn((token) => {
        order.push(`setAuth:${token}`);
      }),
    },
    getChannels: vi.fn(() => []),
    channel: vi.fn(() => {
      order.push('channel');
      return channelObj;
    }),
    removeChannel: vi.fn(async () => 'ok'),
    __order: order,
    __triggerStatus: (status) => subscribeCb?.(status),
    __channel: channelObj,
  };
  return client;
}

describe('Shared Realtime Room Helper (src/lib/realtimeRoom.ts)', () => {
  it('authenticates session and sets Realtime JWT BEFORE creating/subscribing channel', async () => {
    const client = buildMockSupabaseClient();
    const statuses = [];
    const resyncs = [];

    const ctrl = createRealtimeRoom({
      client,
      mode: 'scale',
      roomId: 'room-1',
      tables: [{ table: 'scale_rounds', filter: 'room_id=eq.room-1' }],
      onStatusChange: (st) => statuses.push(st),
      onSnapshotResync: (reason) => resyncs.push(reason),
    });

    await vi.waitFor(() => {
      expect(client.channel).toHaveBeenCalledTimes(1);
    });

    expect(client.__order).toEqual([
      'getSession',
      'setAuth:jwt-test-token',
      'channel',
      'subscribe',
    ]);

    client.__triggerStatus('SUBSCRIBED');
    expect(ctrl.getState()).toBe('connected');
    expect(statuses).toContain('connected');
    expect(resyncs).toContain('subscribed');

    const sent = await ctrl.sendBroadcast('clue_revealed', { count: 1 });
    expect(sent).toBe(true);
    expect(client.__channel.send).toHaveBeenCalledTimes(1);

    ctrl.unsubscribe();
    expect(client.removeChannel).toHaveBeenCalledTimes(1);
  });

  it('strictly blocks silent Bot fallback in online friend rooms and locks host/guest roles', () => {
    expect(shouldAllowBotOpponent({ isOnlineRoom: true, isCpuMatch: true })).toBe(false);
    expect(shouldAllowBotOpponent({ roomId: 'abc-123', isCpuMatch: false })).toBe(false);
    expect(shouldAllowBotOpponent({ roomCode: 'AB12CD', isCpuMatch: false })).toBe(false);
    expect(shouldAllowBotOpponent({ isOnlineRoom: false, isCpuMatch: true })).toBe(true);

    expect(resolveRoomRole({ currentUserId: 'u1', hostId: 'u1', guestId: 'u2' })).toBe('host');
    expect(resolveRoomRole({ currentUserId: 'u2', hostId: 'u1', guestId: 'u2' })).toBe('guest');
    expect(resolveRoomRole({ currentUserId: 'u3', hostId: 'u1', guestId: 'u2' })).toBe('spectator');

    const guard = createRevisionGuard();
    expect(guard.accept(10)).toBe(true);
    expect(guard.accept(8)).toBe(false);
    expect(guard.accept(10)).toBe(true);
    expect(guard.accept(12)).toBe(true);
  });
});

describe('PokéScale Online Mode Fixes (Weight Bracket, Clues, Autocomplete & Header)', () => {
  const samplePool = [
    normalizeScalePokemon({
      id: 6,
      species_id: 6,
      name: 'charizard',
      display_name: 'Charizard',
      primary_type: 'fire',
      secondary_type: 'flying',
      generation_id: 1,
      weight: 905,
      height: 17,
      hp: 78,
      attack: 84,
      defense: 78,
      special_attack: 109,
      special_defense: 85,
      speed: 100,
      base_stat_total: 534,
    }),
    normalizeScalePokemon({
      id: 143,
      species_id: 143,
      name: 'snorlax',
      display_name: 'Snorlax',
      primary_type: 'normal',
      secondary_type: null,
      generation_id: 1,
      weight: 4600,
      height: 21,
      hp: 160,
      attack: 110,
      defense: 65,
      special_attack: 65,
      special_defense: 110,
      speed: 30,
      base_stat_total: 540,
    }),
  ];

  const serverRoundMetadata = {
    weightBracket: 'Heavy (100+ kg)',
    revealedCluesCount: 1,
    cluesTotal: 3,
    progressiveClues: [
      { id: 'typeStage', label: 'Types & Evolution Stage', text: 'Stage: Basic • Type: Normal' },
      { id: 'genRegion', label: 'Generation & Region', text: 'Gen 1 • Kanto' },
      { id: 'powerSpeed', label: 'Power & Speed', text: 'Power: 540 BST (High Atk) • Speed: 30 (Very Slow)' },
    ],
  };

  it('hydrates real weight bracket and 3 classic clues in online mode without leaking secret', () => {
    const state = computeScaleDeductionState({
      secret: null,
      roundMetadata: serverRoundMetadata,
      guesses: [],
      revealedCluesCount: 0,
    });

    expect(state.weightBracket).toBe('Heavy (100+ kg)');
    expect(state.weightBracket).not.toMatch(/unknown weight/i);
    expect(state.progressiveClues).toHaveLength(3);
    expect(state.cluesRevealed).toBe(1);
  });

  it('never displays Unknown weight even before server metadata arrives', () => {
    const fallbackState = computeScaleDeductionState({
      secret: null,
      roundMetadata: null,
      guesses: [],
      revealedCluesCount: 0,
    });
    expect(fallbackState.weightBracket).not.toMatch(/unknown weight/i);
  });

  it('renders unlocked online clues, inline AudioControls, LIVE badge, and zero Unknown weight', () => {
    const html = renderToStaticMarkup(
      createElement(
        AudioProvider,
        null,
        createElement(ScaleGameplayView, {
          mode: 'online',
          currentRound: 1,
          totalRounds: 5,
          phase: 'playing',
          players: [
            { player_id: 'u1', display_name: 'Trainer Alpha', score: 0 },
            { player_id: 'u2', display_name: 'God of monsters', score: 0 },
          ],
          activePlayer: { player_id: 'u1', display_name: 'Trainer Alpha' },
          currentUserId: 'u1',
          isYourTurn: true,
          config: { maxAttempts: 5, visibleAttributes: ['types', 'generation', 'weight'] },
          roundMetadata: serverRoundMetadata,
          onlineRevealedCluesCount: 1,
          searchablePool: samplePool,
          myGuesses: [],
          maxAttempts: 5,
          realtimeStatus: 'connected',
          onRevealClue: vi.fn(),
          onSubmitGuess: vi.fn(),
          onExit: vi.fn(),
        })
      )
    );

    expect(html).not.toMatch(/Unknown weight/i);
    expect(html).not.toMatch(/Classic clues appear during live Solo/i);
    expect(html).toContain('Heavy (100+ kg)');
    expect(html).toContain('Stage: Basic • Type: Normal');
    expect(html).toContain('data-testid="scale-reveal-clue-btn"');
    expect(html).toContain('data-testid="realtime-status-badge"');
    expect(html).toContain('LIVE');
    expect(html).toContain('God of monsters');
    expect(html).toContain('BGM');
    expect(html).toContain('SFX');
  });
});

describe('Cross-Mode Multiplayer Regression & SQL Migration Guards', () => {
  it('excludes scale from floating App fallback AudioControls and fixes service bugs', () => {
    const appSrc = readText('src/App.jsx');
    expect(appSrc).toContain("'scale'");

    const pokegridSrc = readText('src/services/pokegridService.js');
    expect(pokegridSrc).toContain('createRealtimeRoom');
    expect(pokegridSrc).not.toContain('createRealtimeChannel(`pokegrid-room-${roomId}`)');

    const chatSrc = readText('src/lib/friendsChatService.ts');
    expect(chatSrc).toContain("select('player_id, status')");
    expect(chatSrc).not.toContain('membership_status');

    const commSrc = readText('src/services/communityService.js');
    expect(commSrc).toContain('room?.room || room');

    const arenaLiveSrc = readText('src/components/arena2d/Arena2DLiveBattle.jsx');
    expect(arenaLiveSrc).toContain('const effectiveVsCpu = Boolean(onlineRoomId) ? false : Boolean(vsCpu);');

    const draftStageSrc = readText('src/pages/RandomDraftStagePage.jsx');
    expect(draftStageSrc).toContain('battleSeed={sharedDraftBattleSeed}');

    const migrationSrc = readText('supabase/migrations/058_realtime_online_rooms_fix.sql');
    expect(migrationSrc).toContain('ALTER PUBLICATION supabase_realtime ADD TABLE');
    expect(migrationSrc).toContain('reveal_scale_clue');
    expect(migrationSrc).toContain('_scale_build_safe_round_metadata');
    expect(migrationSrc).not.toMatch(/ADD TABLE public\.scale_round_secrets/);
    expect(migrationSrc).not.toMatch(/ADD TABLE public\.draft_private_turns/);
  });
});
