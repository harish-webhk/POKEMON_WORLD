import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  BACKGROUND_MUSIC_SRC,
  SOUND_EFFECT_CATALOG,
  getSoundSettings,
  initBackgroundMusic,
  markUserAudioGesture,
  playSound,
  resetSoundDebounceForTests,
  setMusicEnabled,
  setMusicVolume,
  setSoundEnabled,
  setSoundVolume,
} from '../src/services/soundManager.js';
import {
  buildDefaultLocalPlayers,
  buildRoundRobinPairings,
  clearLocalDraftState,
  commitLocalSurprisePick,
  confirmLocalHandoffWithPokemon,
  createLocalDraftSession,
  createRematchLocalDraftSession,
  executeLocalTournamentBattles,
  getCurrentLocalTurn,
  getNextLocalSurprisePokemonId,
  loadLocalDraftState,
  saveLocalDraftState,
  shuffleLocalPlayers,
  skipLocalSurprisePick,
} from '../src/utils/localDraftEngine.js';
import { buildPathForRoute, parseHashRoute } from '../src/utils/routing.js';

function makeMockPokemon(id) {
  const types = ['fire', 'water', 'grass', 'electric', 'psychic', 'dragon', 'steel', 'dark'];
  const idx = id - 100;
  return {
    id,
    species_id: id,
    name: `poke-${id}`,
    display_name: `MockMon ${id}`,
    primary_type: types[Math.abs(idx) % types.length],
    secondary_type: Math.abs(idx) % 3 === 0 ? types[(Math.abs(idx) + 2) % types.length] : null,
    hp: 90 + (Math.abs(idx) % 5) * 8,
    attack: 95 + (Math.abs(idx) % 6) * 7,
    defense: 85 + (Math.abs(idx) % 4) * 6,
    special_attack: 90 + (Math.abs(idx) % 5) * 6,
    special_defense: 85 + (Math.abs(idx) % 4) * 5,
    speed: 80 + (Math.abs(idx) % 7) * 6,
    base_stat_total: 525 + (Math.abs(idx) % 10) * 5,
    official_artwork_url: `https://example.com/${id}.png`,
    front_default_sprite: `https://example.com/s/${id}.png`,
  };
}

describe('One-Device PokéDraft Engine (Identical Role-Slotting & Skip-Reroll Rules)', () => {
  beforeEach(() => {
    const store = new Map();
    globalThis.window = {
      localStorage: {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => store.set(k, String(v)),
        removeItem: (k) => store.delete(k),
      },
    };
    clearLocalDraftState();
  });

  it('supports 2, 3, and 4 player setup, name preservation, and randomized order', () => {
    const p3 = buildDefaultLocalPlayers(3, ['Harish', 'Akmal', 'Zara']);
    expect(p3.map((p) => p.name)).toEqual(['Harish', 'Akmal', 'Zara']);

    const p4 = buildDefaultLocalPlayers(4, p3.map((p) => p.name));
    expect(p4).toHaveLength(4);
    expect(p4[3].name).toBe('Friend 4');

    const shuffled = shuffleLocalPlayers(p4, () => 0.1);
    expect(shuffled).toHaveLength(4);
    expect(new Set(shuffled.map((p) => p.name))).toEqual(new Set(p4.map((p) => p.name)));
  });

  it('enforces Turn 1 immediate reveal, Role slotting, Same-Turn Skip & Reroll, and shared-screen advancement with zero privacy handoff', () => {
    const players = buildDefaultLocalPlayers(3, ['Harish', 'Akmal', 'Zara']);
    const smallIds = Array.from({ length: 6 }, (_, i) => 100 + i);

    // Reject pool too small for 3 players x 3 picks (needs 9)
    expect(() =>
      createLocalDraftSession({
        players,
        teamSize: 3,
        draftOrder: 'snake',
        shuffledPoolIds: smallIds,
        eligibleTotalCount: 6,
      })
    ).toThrow(/at least 9 Pokémon/i);

    const ids = Array.from({ length: 14 }, (_, i) => 100 + i);
    let session = createLocalDraftSession({
      players,
      teamSize: 3,
      draftOrder: 'snake',
      allowPass: true,
      maxPassesPerPlayer: 2,
      shuffledPoolIds: ids,
      eligibleTotalCount: ids.length,
      initialRevealPokemon: makeMockPokemon(100),
    });

    // Turn 1 starts directly on shared screen for Player 1 with Turn 1 Pokémon revealed
    expect(session.handoffConfirmed).toBe(true);
    expect(session.currentRevealPokemon.id).toBe(100);
    expect(() => commitLocalSurprisePick(session, { playerId: 'local-p2', slotNumber: 1 })).toThrow(/not this player/i);

    // Player 1 places into specific Role slot #2 (Ace) -> atomically advances to Player 2 on shared screen with next reveal
    const t2Id = getNextLocalSurprisePokemonId(session, { ignoreCurrent: true });
    expect(t2Id).toBe(101);
    session = commitLocalSurprisePick(session, {
      playerId: 'local-p1',
      slotNumber: 2,
      nextRevealPokemonRaw: makeMockPokemon(t2Id),
    });
    expect(session.teamsByPlayer['local-p1'][0].slot_number).toBe(2);
    expect(session.handoffConfirmed).toBe(true);
    expect(session.currentRevealPokemon.id).toBe(101);

    // Turn 2: Akmal has ID 101 immediately visible -> PASS · Skip & Reroll draws ID 102 on SAME turn
    expect(getCurrentLocalTurn(session).playerId).toBe('local-p2');
    const rerollId = getNextLocalSurprisePokemonId(session, { ignoreCurrent: true });
    expect(rerollId).toBe(102);
    session = skipLocalSurprisePick(session, {
      playerId: 'local-p2',
      nextRevealPokemonRaw: makeMockPokemon(rerollId),
    });
    expect(getCurrentLocalTurn(session).playerId).toBe('local-p2');
    expect(getCurrentLocalTurn(session).passesRemaining).toBe(1);
    expect(session.currentRevealPokemon.id).toBe(102);
    expect(session.skippedPokemonIds).toContain(101);
    expect(() => confirmLocalHandoffWithPokemon(session, makeMockPokemon(101))).toThrow(/previously skipped/i);

    // Akmal places rerolled Pokémon 102 into slot 1 -> immediately hands turn to Friend 3 (Zara)
    const t3Id = getNextLocalSurprisePokemonId(session, { ignoreCurrent: true });
    session = commitLocalSurprisePick(session, {
      playerId: 'local-p2',
      slotNumber: 1,
      nextRevealPokemonRaw: makeMockPokemon(t3Id),
    });
    expect(getCurrentLocalTurn(session).playerId).toBe('local-p3');
    expect(session.currentRevealPokemon.id).toBe(t3Id);

    // Finish remaining picks cleanly across Snake order without repeats
    while (session.phase === 'drafting') {
      const t = getCurrentLocalTurn(session);
      if (!session.currentRevealPokemon) {
        const id = getNextLocalSurprisePokemonId(session);
        session = confirmLocalHandoffWithPokemon(session, makeMockPokemon(id));
      }
      expect(session.skippedPokemonIds).not.toContain(session.currentRevealPokemon.id);
      expect(session.pickedPokemonIds).not.toContain(session.currentRevealPokemon.id);
      const nextId =
        t.remainingPicksCount > 1
          ? getNextLocalSurprisePokemonId(session, { ignoreCurrent: true })
          : null;
      session = commitLocalSurprisePick(session, {
        playerId: t.playerId,
        nextRevealPokemonRaw: nextId ? makeMockPokemon(nextId) : null,
      });
    }

    expect(session.phase).toBe('draft_complete');
    for (const p of players) {
      expect(session.teamsByPlayer[p.id]).toHaveLength(3);
    }
    expect(new Set(session.pickedPokemonIds).size).toBe(9);
    expect(session.pickedPokemonIds).not.toContain(101);

    saveLocalDraftState(session);
    expect(loadLocalDraftState().phase).toBe('draft_complete');
  });

  it('disables Skip automatically when maxPasses=0 OR remaining deck equals remaining required picks', () => {
    const players = buildDefaultLocalPlayers(2, ['Harish', 'Akmal']);
    const exactIds = [100, 101, 102, 103, 104, 105];
    let session = createLocalDraftSession({
      players,
      teamSize: 3,
      draftOrder: 'alternating',
      allowPass: true,
      maxPassesPerPlayer: 5,
      shuffledPoolIds: exactIds,
      eligibleTotalCount: exactIds.length,
      initialRevealPokemon: makeMockPokemon(100),
    });
    expect(getCurrentLocalTurn(session).canSkip).toBe(false);
    expect(() => skipLocalSurprisePick(session, { playerId: 'local-p1' })).toThrow(/Skip is unavailable/i);

    // Exhausting passes also disables Skip
    const bigIds = Array.from({ length: 14 }, (_, i) => 100 + i);
    let passCapSession = createLocalDraftSession({
      players,
      teamSize: 3,
      draftOrder: 'alternating',
      allowPass: true,
      maxPassesPerPlayer: 1,
      shuffledPoolIds: bigIds,
      initialRevealPokemon: makeMockPokemon(100),
    });
    expect(getCurrentLocalTurn(passCapSession).canSkip).toBe(true);
    passCapSession = skipLocalSurprisePick(passCapSession, {
      playerId: 'local-p1',
      nextRevealPokemonRaw: makeMockPokemon(101),
    });
    expect(getCurrentLocalTurn(passCapSession).canSkip).toBe(false);
    expect(() =>
      skipLocalSurprisePick(passCapSession, { playerId: 'local-p1', nextRevealPokemonRaw: makeMockPokemon(102) })
    ).toThrow(/No skips remaining/i);
  });

  it('runs real 1v1 battles for 2P and Round-Robin tournaments for 3P and 4P', async () => {
    expect(buildRoundRobinPairings([0, 1])).toEqual([[0, 1]]);
    expect(buildRoundRobinPairings([0, 1, 2])).toHaveLength(3);
    expect(buildRoundRobinPairings([0, 1, 2, 3])).toHaveLength(6);

    const ids = Array.from({ length: 16 }, (_, i) => 200 + i);
    const p3 = buildDefaultLocalPlayers(3, ['Harish', 'Akmal', 'Zara']);
    let s3 = createLocalDraftSession({
      players: p3,
      teamSize: 3,
      draftOrder: 'alternating',
      shuffledPoolIds: ids,
    });
    while (s3.phase === 'drafting') {
      const t = getCurrentLocalTurn(s3);
      const id = getNextLocalSurprisePokemonId(s3);
      s3 = confirmLocalHandoffWithPokemon(s3, makeMockPokemon(id));
      s3 = commitLocalSurprisePick(s3, { playerId: t.playerId });
    }

    const res3 = await executeLocalTournamentBattles(s3, {
      typeMatrix: [],
      hydrateDetails: null,
    });
    expect(res3.format).toBe('round_robin');
    expect(res3.matches).toHaveLength(3);
    expect(res3.leaderboard).toHaveLength(3);
    expect(res3.champion.playerId).toBe(res3.leaderboard[0].playerId);

    const rematch = createRematchLocalDraftSession(s3, makeMockPokemon(ids[0]));
    expect(rematch.phase).toBe('drafting');
    expect(rematch.handoffConfirmed).toBe(true);
    expect(rematch.pickedPokemonIds).toHaveLength(0);
    expect(rematch.skippedPokemonIds).toHaveLength(0);
    expect(rematch.players.map((p) => p.name)).toEqual(['Harish', 'Akmal', 'Zara']);
  });
});

describe('Shared Normal PokéDraft Reuse & Global Sound System', () => {
  beforeEach(() => {
    resetSoundDebounceForTests();
  });

  it('reuses DraftArenaView across Online/CPU PokéDraft and One-Device PokéDraft with zero pool-browsing grid', () => {
    const normalSrc = readFileSync(
      resolve(process.cwd(), 'src/pages/RandomDraftStagePage.jsx'),
      'utf8'
    );
    const localSrc = readFileSync(
      resolve(process.cwd(), 'src/pages/LocalDraftPage.jsx'),
      'utf8'
    );
    const sharedArenaSrc = readFileSync(
      resolve(process.cwd(), 'src/components/draft/DraftArenaView.jsx'),
      'utf8'
    );

    expect(normalSrc).toContain('DraftArenaView');
    expect(localSrc).toContain('DraftArenaView');
    expect(localSrc).toContain('PokemonComparisonView');
    expect(localSrc).toContain('PokemonBattleArena');
    expect(localSrc).toContain('BattleResultsPage');
    expect(sharedArenaSrc).toContain('PICK A ROLE');
    expect(sharedArenaSrc).toContain('PASS · Skip & Reroll');
    expect(sharedArenaSrc).toContain('HOW DO YOU WANT TO WATCH?');
    expect(sharedArenaSrc).not.toContain('PASS THE DEVICE TO');
    expect(sharedArenaSrc).not.toContain('Privacy Handoff Mode');
    expect(localSrc).not.toContain('privacyHandoff');
    expect(sharedArenaSrc).not.toContain('Available Pokémon Pool');
    expect(sharedArenaSrc).not.toContain('Search name or Dex');
    expect(sharedArenaSrc).not.toContain('Highest BST');
  });

  it('persists sound preferences and routes /pokedraft/local cleanly', () => {
    expect(SOUND_EFFECT_CATALOG.length).toBeGreaterThanOrEqual(10);
    const updated = setSoundVolume(0.75);
    expect(updated.volume).toBe(0.75);
    setSoundEnabled(false);
    expect(getSoundSettings().enabled).toBe(false);
    expect(playSound('click', { forceGesture: true })).toBe(false);

    setSoundEnabled(true);
    markUserAudioGesture();
    expect(() => playSound('confirm', { forceGesture: true })).not.toThrow();

    expect(BACKGROUND_MUSIC_SRC).toBe('/audio/pokemon-theme-bgm.mp3');
    expect(existsSync(resolve(process.cwd(), 'public', 'audio', 'pokemon-theme-bgm.mp3'))).toBe(
      true
    );
    expect(setMusicEnabled(false).musicEnabled).toBe(false);
    expect(setMusicVolume(0.5).musicVolume).toBe(0.5);
    expect(setMusicEnabled(true).musicEnabled).toBe(true);
    expect(() => initBackgroundMusic()).not.toThrow();

    expect(parseHashRoute('/pokedraft/local/3')).toEqual({
      route: 'draft-local',
      pokemonId: null,
      roomId: '3',
    });
    expect(buildPathForRoute('draft-local', '3')).toBe('/pokedraft/local/3');
  });
});
