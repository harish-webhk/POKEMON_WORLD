import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  buildArena2DMatchReport,
  createArena2DBattleState,
  fireArena2DMove,
  getActiveArenaUnit,
  stepArena2DBattle,
} from '../src/arena2d/arena2dBattleEngine.js';
import {
  SQUAD_TACTICAL_DIFFICULTY,
  TACTICAL_REACTION_MIN_MS,
  TACTICAL_SWITCH_COOLDOWN_MS,
  chooseTacticalForcedSwitchIndex,
  chooseTacticalSwitchIndex,
  scoreTacticalMoves,
} from '../src/arena2d/squadTacticalAI.ts';
import {
  buildSquadChallenge3DPayload,
  computeSquadChallenge3DRewards,
  formatOpponentCpuDisplayLabel,
  pickSquadChallengeMvp,
} from '../src/squad/squadChallenge3DHandoff.ts';
import { buildTypeMatrix } from '../src/utils/typeEffectiveness.js';
import Arena2DLiveBattle from '../src/components/arena2d/Arena2DLiveBattle.jsx';
import Arena2DMatchResults from '../src/components/arena2d/Arena2DMatchResults.jsx';

function makeCaughtMon(id, name, primary, secondary = null, cp = 2400, level = 50) {
  return {
    id: `mon-${id}`,
    pokemon_id: id,
    species_id: id,
    name: name.toLowerCase(),
    display_name: name,
    primary_type: primary,
    secondary_type: secondary,
    cp,
    level,
    is_shiny: false,
    artwork_url: `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${id}.png`,
  };
}

const SAMPLE_6_PLAYER = [
  makeCaughtMon(150, 'Mewtwo', 'psychic', null, 3168, 60),
  makeCaughtMon(249, 'Lugia', 'psychic', 'flying', 2820, 58),
  makeCaughtMon(384, 'Rayquaza', 'dragon', 'flying', 2544, 56),
  makeCaughtMon(385, 'Jirachi', 'steel', 'psychic', 2500, 55),
  makeCaughtMon(373, 'Salamence', 'dragon', 'flying', 2425, 54),
  makeCaughtMon(149, 'Dragonite', 'dragon', 'flying', 2652, 55),
];

const SAMPLE_6_FRIEND = [
  makeCaughtMon(6, 'Charizard', 'fire', 'flying', 2833, 58),
  makeCaughtMon(94, 'Gengar', 'ghost', 'poison', 2529, 56),
  makeCaughtMon(445, 'Garchomp', 'dragon', 'ground', 2598, 56),
  makeCaughtMon(448, 'Lucario', 'fighting', 'steel', 2410, 55),
  makeCaughtMon(658, 'Greninja', 'water', 'dark', 2391, 55),
  makeCaughtMon(212, 'Scizor', 'bug', 'steel', 2320, 54),
];

const SAMPLE_TYPE_ROWS = [
  { attacking_type: 'water', defending_type: 'fire', multiplier: 2 },
  { attacking_type: 'fire', defending_type: 'water', multiplier: 0.5 },
  { attacking_type: 'fire', defending_type: 'grass', multiplier: 2 },
  { attacking_type: 'electric', defending_type: 'ground', multiplier: 0 },
  { attacking_type: 'electric', defending_type: 'water', multiplier: 2 },
  { attacking_type: 'ground', defending_type: 'electric', multiplier: 2 },
  { attacking_type: 'grass', defending_type: 'water', multiplier: 2 },
  { attacking_type: 'grass', defending_type: 'fire', multiplier: 0.5 },
  { attacking_type: 'ice', defending_type: 'dragon', multiplier: 2 },
  { attacking_type: 'ice', defending_type: 'ground', multiplier: 2 },
  { attacking_type: 'fighting', defending_type: 'steel', multiplier: 2 },
  { attacking_type: 'ghost', defending_type: 'psychic', multiplier: 2 },
];

describe('6v6 Friend Squad Challenge in Real-Time 3D Arena + Tough & Fair CPU AI', () => {
  it('builds full 6v6 handoff payloads with identical fairness rules and strict win-only rewards', () => {
    const payload = buildSquadChallenge3DPayload({
      playerSquad: SAMPLE_6_PLAYER,
      opponentSquad: SAMPLE_6_FRIEND,
      playerMeta: { id: 'u1', name: 'God of monsters', squadName: 'God of monsters', squadPower: 16109 },
      opponentMeta: {
        id: 'u2',
        userId: 'u2',
        handle: '@pineapple_grave',
        name: 'King of monsters',
        squadName: 'King of monsters',
        squadPower: 14128,
        type: 'trainer',
      },
      arenaKey: 'grass',
    });

    expect(payload.teamA).toHaveLength(6);
    expect(payload.teamB).toHaveLength(6);
    expect(payload.challengeId).toContain('sc3d:');
    expect(formatOpponentCpuDisplayLabel(payload.opponentMeta)).toBe(
      '@pineapple_grave • King of monsters (CPU)'
    );

    // Rejects empty squads cleanly
    expect(() =>
      buildSquadChallenge3DPayload({
        playerSquad: [],
        opponentSquad: SAMPLE_6_FRIEND,
        playerMeta: { id: 'u1', name: 'Me', squadPower: 0 },
        opponentMeta: { id: 'u2', name: 'Friend', squadPower: 1000 },
      })
    ).toThrow(/empty/i);

    // Strict win-only rewards
    const winRewards = computeSquadChallenge3DRewards({
      didWin: true,
      playerRemaining: 3,
      opponentSquadPower: 14128,
      opponentType: 'trainer',
    });
    expect(winRewards.coinsEarned).toBeGreaterThan(100);
    expect(winRewards.xpEarned).toBeGreaterThan(100);

    const defeatRewards = computeSquadChallenge3DRewards({
      didWin: false,
      playerRemaining: 0,
      opponentSquadPower: 14128,
      opponentType: 'trainer',
    });
    expect(defeatRewards).toEqual({ coinsEarned: 0, xpEarned: 0 });
  });

  it('guarantees zero CPU stat inflation (identical mirror Pokémon have identical Max HP & stats)', () => {
    const mirror = buildSquadChallenge3DPayload({
      playerSquad: SAMPLE_6_PLAYER,
      opponentSquad: SAMPLE_6_PLAYER,
      playerMeta: { id: 'u1', name: 'You', squadPower: 16109 },
      opponentMeta: { id: 'u2', name: 'Mirror Rival', squadPower: 16109 },
    });

    const state = createArena2DBattleState({
      teamA: mirror.teamA,
      teamB: mirror.teamB,
      vsCpu: true,
      cpuDifficulty: SQUAD_TACTICAL_DIFFICULTY,
      mode: 'squad-challenge',
      typeMatrix: SAMPLE_TYPE_ROWS,
      seed: 'fairness-mirror-test',
    });

    expect(state.cpuDifficulty).toBe(SQUAD_TACTICAL_DIFFICULTY);
    expect(state.teamA).toHaveLength(6);
    expect(state.teamB).toHaveLength(6);

    for (let i = 0; i < 6; i += 1) {
      expect(state.teamB[i].maxHp).toBe(state.teamA[i].maxHp);
      expect(state.teamB[i].baseBattleStats).toEqual(state.teamA[i].baseBattleStats);
    }
  });

  it('enforces realistic 220-400ms reaction delay (zero frame-0 Protect input reading)', () => {
    const payload = buildSquadChallenge3DPayload({
      playerSquad: SAMPLE_6_PLAYER,
      opponentSquad: SAMPLE_6_FRIEND,
      playerMeta: { id: 'u1', name: 'You', squadPower: 16109 },
      opponentMeta: { id: 'u2', name: 'Friend', squadPower: 14128 },
    });

    const state = createArena2DBattleState({
      teamA: payload.teamA,
      teamB: payload.teamB,
      vsCpu: true,
      cpuDifficulty: SQUAD_TACTICAL_DIFFICULTY,
      mode: 'squad-challenge',
      typeMatrix: SAMPLE_TYPE_ROWS,
      seed: 'no-frame0-protect',
    });

    const cpu = getActiveArenaUnit(state, 'B');
    // Spawn a hostile super-effective projectile aimed straight at CPU right next to it
    state.projectiles.push({
      id: 'proj-frame0-test',
      ownerSide: 'A',
      moveIndex: 3,
      move: { name: 'hydro-pump', display_name: 'Hydro Pump', type_name: 'water', power: 110, damage_class: 'special' },
      x: cpu.position.x - 110,
      y: cpu.position.y,
      vx: 620,
      vy: 0,
      speed: 620,
      homingRate: 0,
      radius: 22,
      traveledPx: 0,
      maxRangePx: 900,
    });

    // Advance 64ms (< 220ms minimum human reaction delay) -> CPU must NOT frame-0 Protect!
    for (let i = 0; i < 4; i += 1) {
      stepArena2DBattle(state, 16);
    }
    expect(state.elapsedMs).toBeLessThan(TACTICAL_REACTION_MIN_MS);
    expect(cpu.protectRemainingMs).toBe(0);
  });

  it('scores moves smartly: prefers super-effective STAB, avoids 0x immune, gates Swords Dance, and applies anti-repetition decay', () => {
    const matrix = buildTypeMatrix(SAMPLE_TYPE_ROWS);
    const cpuUnit = {
      currentHp: 720,
      maxHp: 800,
      types: ['water', 'dark'],
      stages: { atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
      baseBattleStats: { atk: 95, spa: 103 },
      moves: [
        { name: 'thunderbolt', display_name: 'Thunderbolt', type_name: 'electric', power: 90, damage_class: 'special', delivery: 'beam', pp: 15, cooldownRemainingMs: 0 },
        { name: 'surf', display_name: 'Surf', type_name: 'water', power: 90, damage_class: 'special', delivery: 'aoe_wave', pp: 15, cooldownRemainingMs: 0 },
        { name: 'swords-dance', display_name: 'Swords Dance', type_name: 'normal', power: 0, damage_class: 'status', statBoostSelf: { atk: 2 }, pp: 20, cooldownRemainingMs: 0 },
        { name: 'hydro-pump', display_name: 'Hydro Pump', type_name: 'water', power: 110, damage_class: 'special', delivery: 'projectile', pp: 5, max_pp: 5, cooldownRemainingMs: 0 },
      ],
    };

    const fireGroundOpp = {
      currentHp: 680,
      maxHp: 800,
      types: ['fire', 'ground'],
      status: null,
    };

    const scored = scoreTacticalMoves({
      cpu: cpuUnit,
      opp: fireGroundOpp,
      dist: 240,
      typeMatrix: matrix,
      underImmediateThreat: false,
      lastMoveIndex: -1,
      consecutiveSameMoveCount: 0,
    });

    // Electric (0x vs Ground) must be ranked dead last with negative score
    const elec = scored.find((s) => s.move.name === 'thunderbolt');
    expect(elec.effectiveness).toBe(0);
    expect(elec.score).toBeLessThan(0);

    // Water STAB 2x must be top pick
    expect(scored[0].move.type_name).toBe('water');

    // Anti-repetition decay reduces score when repeating the same move consecutively
    const topIdx = scored[0].moveIndex;
    const repeated = scoreTacticalMoves({
      cpu: cpuUnit,
      opp: fireGroundOpp,
      dist: 240,
      typeMatrix: matrix,
      lastMoveIndex: topIdx,
      consecutiveSameMoveCount: 2,
    });
    const repeatedTop = repeated.find((s) => s.moveIndex === topIdx);
    expect(repeatedTop.score).toBeLessThan(scored[0].score * 0.6);

    // Swords Dance is NEVER spammed when low HP (<55%), under threat, or already at +2 ATK
    const lowHpScored = scoreTacticalMoves({
      cpu: { ...cpuUnit, currentHp: 300, maxHp: 800 },
      opp: fireGroundOpp,
      dist: 240,
      typeMatrix: matrix,
    });
    expect(lowHpScored.find((s) => s.move.name === 'swords-dance').score).toBeLessThan(0);

    const alreadyBuffedScored = scoreTacticalMoves({
      cpu: { ...cpuUnit, stages: { atk: 2, def: 0, spa: 0, spd: 0, spe: 0 } },
      opp: fireGroundOpp,
      dist: 240,
      typeMatrix: matrix,
    });
    expect(alreadyBuffedScored.find((s) => s.move.name === 'swords-dance').score).toBeLessThan(0);
  });

  it('gates tactical switches strictly by 12s cooldown and selects smart counter on faint', () => {
    const matrix = buildTypeMatrix(SAMPLE_TYPE_ROWS);
    const opp = { types: ['water'], currentHp: 700, maxHp: 800 };
    const fireCpu = {
      types: ['fire'],
      currentHp: 620,
      maxHp: 800,
      fainted: false,
      moves: [{ type_name: 'fire', damage_class: 'special', pp: 15 }],
    };
    const grassCounter = {
      types: ['grass'],
      currentHp: 780,
      maxHp: 800,
      fainted: false,
      moves: [{ type_name: 'grass', damage_class: 'special', pp: 15 }],
    };

    // Ready to switch -> picks Grass counter (idx 1)
    expect(
      chooseTacticalSwitchIndex({
        cpu: fireCpu,
        opp,
        teamB: [fireCpu, grassCounter],
        activeIndexB: 0,
        typeMatrix: matrix,
        switchCooldownMs: 0,
        tacticalSwitchCooldownMs: 0,
      })
    ).toBe(1);

    // While 12s tactical cooldown is active -> strictly blocked (-1)
    expect(
      chooseTacticalSwitchIndex({
        cpu: fireCpu,
        opp,
        teamB: [fireCpu, grassCounter],
        activeIndexB: 0,
        typeMatrix: matrix,
        switchCooldownMs: 0,
        tacticalSwitchCooldownMs: TACTICAL_SWITCH_COOLDOWN_MS,
      })
    ).toBe(-1);

    // On faint -> picks healthiest counter
    expect(
      chooseTacticalForcedSwitchIndex({
        teamB: [{ ...fireCpu, fainted: true, currentHp: 0 }, grassCounter],
        opp,
        typeMatrix: matrix,
      })
    ).toBe(1);
  });

  it('renders 6 squad indicator dots on both sides in Arena2DLiveBattle and standalone frosted Victory/Defeat summary in Arena2DMatchResults', () => {
    const payload = buildSquadChallenge3DPayload({
      playerSquad: SAMPLE_6_PLAYER,
      opponentSquad: SAMPLE_6_FRIEND,
      playerMeta: { id: 'u1', name: 'God of monsters', squadName: 'God of monsters', squadPower: 16109 },
      opponentMeta: {
        id: 'u2',
        handle: '@pineapple_grave',
        name: 'King of monsters',
        squadName: 'King of monsters',
        squadPower: 14128,
      },
    });

    const oppLabel = formatOpponentCpuDisplayLabel(payload.opponentMeta);
    const liveHtml = renderToStaticMarkup(
      React.createElement(Arena2DLiveBattle, {
        teamA: payload.teamA,
        teamB: payload.teamB,
        playerA: { id: 'u1', name: 'God of monsters', avatarKey: 'pikachu' },
        playerB: { id: 'u2', name: oppLabel, avatarKey: 'charizard' },
        arenaKey: 'grass',
        vsCpu: true,
        cpuDifficulty: SQUAD_TACTICAL_DIFFICULTY,
        mode: 'squad-challenge',
        typeMatrix: SAMPLE_TYPE_ROWS,
      })
    );

    expect(liveHtml).toContain('hud-team-a-dots');
    expect(liveHtml).toContain('hud-team-b-dots');
    expect(liveHtml).toContain('God of monsters');
    expect(liveHtml).toContain('@pineapple_grave • King of monsters (CPU)');

    // Count rendered dots inside hud-team-a-dots and hud-team-b-dots (must be 6 each!)
    const teamAMatch = liveHtml.match(/data-testid="hud-team-a-dots"[^>]*>([\s\S]*?)<\/div>/);
    const teamBMatch = liveHtml.match(/data-testid="hud-team-b-dots"[^>]*>([\s\S]*?)<\/div>/);
    expect((teamAMatch?.[1].match(/<span /g) || []).length).toBe(6);
    expect((teamBMatch?.[1].match(/<span /g) || []).length).toBe(6);

    // Verify Standalone Victory & Defeat results summary cards
    const state = createArena2DBattleState({
      teamA: payload.teamA,
      teamB: payload.teamB,
      playerA: { id: 'u1', name: 'God of monsters', avatarKey: 'pikachu' },
      playerB: { id: 'u2', name: oppLabel, avatarKey: 'charizard' },
      vsCpu: true,
      cpuDifficulty: SQUAD_TACTICAL_DIFFICULTY,
      mode: 'squad-challenge',
      typeMatrix: SAMPLE_TYPE_ROWS,
    });
    state.teamA[0].kos = 3;
    state.teamA[0].damageDealt = 2450;
    state.teamB.forEach((u) => {
      u.fainted = true;
      u.currentHp = 0;
    });
    state.winnerSide = 'A';
    const report = buildArena2DMatchReport(state);
    expect(pickSquadChallengeMvp(report.teamA.roster)?.displayName).toBe('Mewtwo');

    const winHtml = renderToStaticMarkup(
      React.createElement(Arena2DMatchResults, {
        report,
        mode: 'squad-challenge',
        localSide: 'A',
        squadChallengeRewards: { coinsEarned: 350, xpEarned: 240 },
        onRematch: () => {},
        onChooseOpponent: () => {},
        onBackToHub: () => {},
      })
    );
    expect(winHtml).toContain('squad-challenge-3d-results');
    expect(winHtml).toContain('VICTORY!');
    expect(winHtml).toContain('+350 PokéCoins');
    expect(winHtml).toContain('+240 XP');
    expect(winHtml).toContain('REMATCH 3D');
    expect(winHtml).toContain('CHOOSE OPPONENT');
    expect(winHtml).toContain('BACK TO HUB');

    const loseHtml = renderToStaticMarkup(
      React.createElement(Arena2DMatchResults, {
        report: { ...report, winnerSide: 'B' },
        mode: 'squad-challenge',
        localSide: 'A',
        squadChallengeRewards: { coinsEarned: 0, xpEarned: 0 },
        onRematch: () => {},
        onChooseOpponent: () => {},
        onBackToHub: () => {},
      })
    );
    expect(loseHtml).toContain('DEFEAT!');
    expect(loseHtml).toContain('Defeat grants 0 PokéCoins');
  });
});
