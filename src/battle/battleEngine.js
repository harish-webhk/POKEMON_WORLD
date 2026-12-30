import {
  computeBattleHp,
  computeBattleStat,
  selectCompetitiveMoveset,
} from './battleDamageCalculator.js';
import { resolveBattleStats } from './battleStatsResolver.js';
import {
  applyEndOfTurnEffects,
  chooseBattleMove,
  executeSingleAction,
  getEffectiveSpeed,
  triggerEntryAbilities,
} from './battleTurnResolver.js';
import { buildTypeMatrix } from '../utils/typeEffectiveness.js';

export const MAX_BATTLE_ROUNDS = 200;

/**
 * Deterministic seeded PRNG (FNV-1a hash + Mulberry32).
 */
export function createSeededRng(seedInput = 'default-seed') {
  const str = String(seedInput || 'default-seed');
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  let state = h >>> 0;
  return function rng() {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Validate and hydrate a team entry (`draft_team_slots` or `player_pokemon_ownership` row,
 * or direct Pokémon detail object) into a deterministic battle fighter.
 */
export function buildBattleParticipant(entry, index, side) {
  const pokemon = entry?.pokemon || entry;
  if (!pokemon || !pokemon.id || !pokemon.display_name) {
    throw new Error(
      `Invalid Pokémon entry at Team ${side} slot ${index + 1}: missing Pokémon identity or stats.`
    );
  }

  const resolved = resolveBattleStats(pokemon);
  const hpBase = resolved.hp;
  const atkBase = resolved.atk;
  const defBase = resolved.def;
  const spaBase = resolved.spa;
  const spdBase = resolved.spd;
  const speBase = resolved.spe;

  if (hpBase <= 0) {
    throw new Error(
      `Invalid Pokémon stats for ${pokemon.display_name}: HP stat must be positive.`
    );
  }

  const maxHp = resolved.maxHp || computeBattleHp(hpBase);
  const ability = resolved.ability;
  const moves = selectCompetitiveMoveset({
    ...pokemon,
    primary_type: pokemon.primary_type || resolved.types[0],
    secondary_type: pokemon.secondary_type ?? resolved.types[1] ?? null,
    pokemon_stats: {
      hp: hpBase,
      attack: atkBase,
      defense: defBase,
      special_attack: spaBase,
      special_defense: spdBase,
      speed: speBase,
    },
  });
  const types = resolved.types;

  return {
    side,
    slotNumber: Number(entry?.slot_number || index + 1),
    pokemonId: Number(pokemon.id),
    speciesId: Number(pokemon.species_id || pokemon.id),
    displayName: pokemon.display_name,
    artworkUrl: pokemon.official_artwork_url || pokemon.front_default_sprite || null,
    spriteUrl: pokemon.front_default_sprite || pokemon.official_artwork_url || null,
    types: types.length > 0 ? types : ['normal'],
    level: resolved.level,
    baseStats: {
      hp: hpBase,
      attack: atkBase,
      defense: defBase,
      special_attack: spaBase,
      special_defense: spdBase,
      speed: speBase,
      base_stat_total: resolved.bst,
    },
    baseBattleStats: {
      hp: maxHp,
      atk: computeBattleStat(atkBase, resolved.level),
      def: computeBattleStat(defBase, resolved.level),
      spa: computeBattleStat(spaBase, resolved.level),
      spd: computeBattleStat(spdBase, resolved.level),
      spe: computeBattleStat(speBase, resolved.level),
    },
    maxHp,
    currentHp: maxHp,
    ability,
    moves,
    movesUsedSet: new Set(),
    stages: { atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
    status: null,
    sleepTurns: 0,
    confusedTurns: 0,
    toxicCounter: 0,
    flinched: false,
    flashFireBoosted: false,
    fainted: false,
    damageDealt: 0,
    damageTaken: 0,
    successfulMoves: 0,
    criticalHits: 0,
    kos: 0,
  };
}

/**
 * Validate two teams (1 to 6 Pokémon per side, unique Pokémon IDs within a team).
 */
export function validateBattleTeams(teamAInput = [], teamBInput = [], { maxTeamSize = 6 } = {}) {
  if (!Array.isArray(teamAInput) || teamAInput.length === 0) {
    throw new Error('Team A must have at least 1 eligible Pokémon to start battle.');
  }
  if (!Array.isArray(teamBInput) || teamBInput.length === 0) {
    throw new Error('Team B must have at least 1 eligible Pokémon to start battle.');
  }
  if (teamAInput.length > maxTeamSize || teamBInput.length > maxTeamSize) {
    throw new Error(`Teams cannot exceed ${maxTeamSize} Pokémon in ${maxTeamSize}v${maxTeamSize} Battle Arena.`);
  }

  const teamA = teamAInput
    .slice()
    .sort((x, y) => Number(x?.slot_number || 0) - Number(y?.slot_number || 0))
    .map((entry, idx) => buildBattleParticipant(entry, idx, 'A'));
  const teamB = teamBInput
    .slice()
    .sort((x, y) => Number(x?.slot_number || 0) - Number(y?.slot_number || 0))
    .map((entry, idx) => buildBattleParticipant(entry, idx, 'B'));

  return { teamA, teamB };
}

function nextLivingIndex(team = []) {
  return team.findIndex((m) => !m.fainted && m.currentHp > 0);
}

/**
 * Compute supplementary 0–100 performance score (strictly informational —
 * NEVER overrides the actual battle winner determined by simulation).
 */
export function calculatePerformanceScore({
  survivingCount,
  totalSlots,
  remainingHpTotal,
  maxHpTotal,
  koCount,
  opponentSlots,
  didWin,
}) {
  const survivalRatio = totalSlots > 0 ? survivingCount / totalSlots : 0;
  const hpRatio = maxHpTotal > 0 ? remainingHpTotal / maxHpTotal : 0;
  const koRatio = opponentSlots > 0 ? koCount / opponentSlots : 0;
  const winBonus = didWin ? 15 : 0;
  const raw = Math.round(survivalRatio * 45 + hpRatio * 20 + koRatio * 20 + winBonus);
  return Math.max(0, Math.min(100, raw));
}

/**
 * Execute a complete, deterministic 6v6 Pokémon battle simulation.
 */
export function simulateBattle({
  teamA: rawTeamA,
  teamB: rawTeamB,
  teamAMeta = {},
  teamBMeta = {},
  typeMatrix,
  seed = 'arena-battle-v1',
  maxTeamSize = 6,
}) {
  const { teamA, teamB } = validateBattleTeams(rawTeamA, rawTeamB, { maxTeamSize });
  const normalizedMatrix =
    typeMatrix?.matrix instanceof Map
      ? typeMatrix
      : buildTypeMatrix(Array.isArray(typeMatrix) ? typeMatrix : []);

  const rng = createSeededRng(seed);
  const events = [];
  const abilityImpacts = new Map();

  const recordAbilityImpact = (mon, description) => {
    const key = `${mon.side}:${mon.pokemonId}:${mon.ability.displayName}`;
    const existing = abilityImpacts.get(key) || {
      side: mon.side,
      pokemonName: mon.displayName,
      abilityName: mon.ability.displayName,
      triggers: 0,
      sampleEffect: description,
    };
    existing.triggers += 1;
    abilityImpacts.set(key, existing);
  };

  const state = {
    turn: 0,
    weather: null,
    weatherTurns: 0,
    activeAIndex: 0,
    activeBIndex: 0,
    rng,
  };

  const captureSnapshot = () => ({
    activeAIndex: state.activeAIndex,
    activeBIndex: state.activeBIndex,
    teamAHp: teamA.map((m) => m.currentHp),
    teamBHp: teamB.map((m) => m.currentHp),
    teamAStatus: teamA.map((m) => m.status || (m.confusedTurns > 0 ? 'confusion' : null)),
    teamBStatus: teamB.map((m) => m.status || (m.confusedTurns > 0 ? 'confusion' : null)),
    teamARemaining: teamA.filter((m) => !m.fainted).length,
    teamBRemaining: teamB.filter((m) => !m.fainted).length,
    weather: state.weather,
  });

  const emitEvent = (evt) => {
    events.push({
      id: events.length + 1,
      turn: state.turn,
      ...evt,
      snapshot: captureSnapshot(),
    });
  };

  emitEvent({
    type: 'battle_start',
    message: `Battle started! ${teamAMeta.trainerName || 'Team A'} (${teamA.length} Pokémon) vs ${teamBMeta.trainerName || 'Team B'} (${teamB.length} Pokémon).`,
  });

  // Initial entries + entry abilities
  const leadA = teamA[state.activeAIndex];
  const leadB = teamB[state.activeBIndex];
  emitEvent({
    type: 'switch_in',
    actorSide: 'A',
    actorName: leadA.displayName,
    slotNumber: leadA.slotNumber,
    message: `${teamAMeta.trainerName || 'Team A'} sent out ${leadA.displayName}!`,
  });
  emitEvent({
    type: 'switch_in',
    actorSide: 'B',
    actorName: leadB.displayName,
    slotNumber: leadB.slotNumber,
    message: `${teamBMeta.trainerName || 'Team B'} sent out ${leadB.displayName}!`,
  });

  // Faster lead triggers entry ability first
  if (leadA.baseBattleStats.spe >= leadB.baseBattleStats.spe) {
    triggerEntryAbilities({ entering: leadA, opponent: leadB, state, emitEvent, recordAbilityImpact });
    triggerEntryAbilities({ entering: leadB, opponent: leadA, state, emitEvent, recordAbilityImpact });
  } else {
    triggerEntryAbilities({ entering: leadB, opponent: leadA, state, emitEvent, recordAbilityImpact });
    triggerEntryAbilities({ entering: leadA, opponent: leadB, state, emitEvent, recordAbilityImpact });
  }

  // Turn loop
  while (state.turn < MAX_BATTLE_ROUNDS) {
    const aliveA = nextLivingIndex(teamA);
    const aliveB = nextLivingIndex(teamB);
    if (aliveA === -1 || aliveB === -1) break;

    state.turn += 1;
    const activeA = teamA[state.activeAIndex];
    const activeB = teamB[state.activeBIndex];
    const weatherNegated =
      activeA.ability?.name === 'cloud-nine' ||
      activeA.ability?.name === 'air-lock' ||
      activeB.ability?.name === 'cloud-nine' ||
      activeB.ability?.name === 'air-lock';

    const moveA = chooseBattleMove({
      attacker: activeA,
      defender: activeB,
      typeMatrix: normalizedMatrix,
      weather: state.weather,
      weatherNegated,
      rng,
    });
    const moveB = chooseBattleMove({
      attacker: activeB,
      defender: activeA,
      typeMatrix: normalizedMatrix,
      weather: state.weather,
      weatherNegated,
      rng,
    });

    const speedA = getEffectiveSpeed(activeA, state.weather, weatherNegated);
    const speedB = getEffectiveSpeed(activeB, state.weather, weatherNegated);

    const aGoesFirst =
      moveA.priority !== moveB.priority
        ? moveA.priority > moveB.priority
        : speedA !== speedB
          ? speedA > speedB
          : rng() < 0.5;

    const order = aGoesFirst
      ? [
          { attacker: activeA, defender: activeB, move: moveA, atkSpd: speedA, defSpd: speedB },
          { attacker: activeB, defender: activeA, move: moveB, atkSpd: speedB, defSpd: speedA },
        ]
      : [
          { attacker: activeB, defender: activeA, move: moveB, atkSpd: speedB, defSpd: speedA },
          { attacker: activeA, defender: activeB, move: moveA, atkSpd: speedA, defSpd: speedB },
        ];

    for (const action of order) {
      if (action.attacker.fainted || action.defender.fainted) continue;
      executeSingleAction({
        attacker: action.attacker,
        defender: action.defender,
        move: action.move,
        state,
        typeMatrix: normalizedMatrix,
        emitEvent: (evt) =>
          emitEvent({
            ...evt,
            speedInfo: {
              actorSpeed: action.atkSpd,
              targetSpeed: action.defSpd,
              priority: action.move.priority,
            },
          }),
        recordAbilityImpact,
      });
    }

    // End-of-turn weather, burn, poison, toxic, Shed Skin, Speed Boost
    applyEndOfTurnEffects({
      activeA: teamA[state.activeAIndex],
      activeB: teamB[state.activeBIndex],
      state,
      emitEvent,
      recordAbilityImpact,
    });

    // Automatic next eligible Pokémon entry upon knockout
    if (teamA[state.activeAIndex]?.fainted) {
      const nextIdxA = nextLivingIndex(teamA);
      if (nextIdxA !== -1) {
        state.activeAIndex = nextIdxA;
        const incomingA = teamA[nextIdxA];
        emitEvent({
          type: 'switch_in',
          actorSide: 'A',
          actorName: incomingA.displayName,
          slotNumber: incomingA.slotNumber,
          message: `${teamAMeta.trainerName || 'Team A'} sent out ${incomingA.displayName}!`,
        });
        if (!teamB[state.activeBIndex]?.fainted) {
          triggerEntryAbilities({
            entering: incomingA,
            opponent: teamB[state.activeBIndex],
            state,
            emitEvent,
            recordAbilityImpact,
          });
        }
      }
    }

    if (teamB[state.activeBIndex]?.fainted) {
      const nextIdxB = nextLivingIndex(teamB);
      if (nextIdxB !== -1) {
        state.activeBIndex = nextIdxB;
        const incomingB = teamB[nextIdxB];
        emitEvent({
          type: 'switch_in',
          actorSide: 'B',
          actorName: incomingB.displayName,
          slotNumber: incomingB.slotNumber,
          message: `${teamBMeta.trainerName || 'Team B'} sent out ${incomingB.displayName}!`,
        });
        if (!teamA[state.activeAIndex]?.fainted) {
          triggerEntryAbilities({
            entering: incomingB,
            opponent: teamA[state.activeAIndex],
            state,
            emitEvent,
            recordAbilityImpact,
          });
        }
      }
    }
  }

  // Final Winner Determination — strictly by battle simulation survival outcome
  const teamARemaining = teamA.filter((m) => !m.fainted).length;
  const teamBRemaining = teamB.filter((m) => !m.fainted).length;
  const teamAHpRemaining = teamA.reduce((s, m) => s + m.currentHp, 0);
  const teamBHpRemaining = teamB.reduce((s, m) => s + m.currentHp, 0);

  let winnerSide = 'A';
  if (teamARemaining !== teamBRemaining) {
    winnerSide = teamARemaining > teamBRemaining ? 'A' : 'B';
  } else {
    winnerSide = teamAHpRemaining >= teamBHpRemaining ? 'A' : 'B';
  }

  const winnerName =
    winnerSide === 'A'
      ? teamAMeta.trainerName || 'Team A'
      : teamBMeta.trainerName || 'Team B';
  const winnerRemaining = winnerSide === 'A' ? teamARemaining : teamBRemaining;

  emitEvent({
    type: 'battle_end',
    winnerSide,
    winnerName,
    message: `${winnerName} wins with ${winnerRemaining} Pokémon remaining!`,
  });

  const buildTeamSummary = (team, oppTeam, meta, didWin) => {
    const survivingCount = team.filter((m) => !m.fainted).length;
    const faintedCount = team.length - survivingCount;
    const damageDealt = team.reduce((s, m) => s + m.damageDealt, 0);
    const damageReceived = team.reduce((s, m) => s + m.damageTaken, 0);
    const remainingHpTotal = team.reduce((s, m) => s + m.currentHp, 0);
    const maxHpTotal = team.reduce((s, m) => s + m.maxHp, 0);
    const koCount = team.reduce((s, m) => s + m.kos, 0);

    return {
      playerId: meta.playerId || null,
      trainerName: meta.trainerName || 'Trainer',
      avatarKey: meta.avatarKey || 'pikachu',
      avatarUrl: meta.avatarUrl || null,
      survivingCount,
      faintedCount,
      totalSlots: team.length,
      damageDealt,
      damageReceived,
      remainingHpTotal,
      maxHpTotal,
      koCount,
      performanceScore: calculatePerformanceScore({
        survivingCount,
        totalSlots: team.length,
        remainingHpTotal,
        maxHpTotal,
        koCount,
        opponentSlots: oppTeam.length,
        didWin,
      }),
      roster: team.map((m) => ({
        slotNumber: m.slotNumber,
        pokemonId: m.pokemonId,
        speciesId: m.speciesId,
        displayName: m.displayName,
        artworkUrl: m.artworkUrl,
        spriteUrl: m.spriteUrl,
        types: m.types,
        ability: {
          name: m.ability.name,
          displayName: m.ability.displayName,
          supported: m.ability.supported,
          effectDescription: m.ability.effectDescription,
        },
        maxHp: m.maxHp,
        finalHp: m.currentHp,
        fainted: m.fainted,
        status: m.status,
        damageDealt: m.damageDealt,
        damageTaken: m.damageTaken,
        kos: m.kos,
        moves: m.moves.map((mv) => ({
          id: mv.id,
          display_name: mv.display_name,
          type_name: mv.type_name,
          damage_class: mv.damage_class,
          power: mv.power,
          accuracy: mv.accuracy,
          priority: mv.priority,
          isFallbackMove: Boolean(mv.isFallbackMove),
        })),
        movesUsed: Array.from(m.movesUsedSet),
      })),
    };
  };

  const summaryA = buildTeamSummary(teamA, teamB, teamAMeta, winnerSide === 'A');
  const summaryB = buildTeamSummary(teamB, teamA, teamBMeta, winnerSide === 'B');

  const allFighters = [...teamA, ...teamB];
  const mvpCandidate = allFighters
    .slice()
    .sort((x, y) => y.kos * 150 + y.damageDealt - (x.kos * 150 + x.damageDealt))[0];
  const topDamager = allFighters
    .slice()
    .sort((x, y) => y.damageDealt - x.damageDealt)[0];
  const topAbility = Array.from(abilityImpacts.values()).sort(
    (x, y) => y.triggers - x.triggers
  )[0] || null;

  const finalReport = {
    seed: String(seed),
    winnerSide,
    winnerPlayerId: winnerSide === 'A' ? summaryA.playerId : summaryB.playerId,
    winnerName,
    headline: `${winnerName} wins — ${winnerRemaining} Pokémon remaining`,
    totalTurns: state.turn,
    estimatedDurationSeconds: Math.max(12, state.turn * 4),
    performanceScoreNote:
      'Performance score (0–100) is supplementary and never overrides the actual remaining-Pokémon battle winner.',
    teamA: summaryA,
    teamB: summaryB,
    highlights: {
      mvpPokemon: mvpCandidate
        ? {
            side: mvpCandidate.side,
            pokemonId: mvpCandidate.pokemonId,
            displayName: mvpCandidate.displayName,
            artworkUrl: mvpCandidate.artworkUrl,
            kos: mvpCandidate.kos,
            damageDealt: mvpCandidate.damageDealt,
          }
        : null,
      highestDamageDealer: topDamager
        ? {
            side: topDamager.side,
            pokemonId: topDamager.pokemonId,
            displayName: topDamager.displayName,
            damageDealt: topDamager.damageDealt,
          }
        : null,
      mostEffectiveAbility: topAbility,
    },
    implementedMechanics: [
      'Level 50 HP & Attack/Defense/Sp.Atk/Sp.Def/Speed calculation from base stats',
      'Learned PokéAPI physical, special & supported status moves (with Struggle fallback when no moves exist)',
      'STAB (1.5x / 2.0x Adaptability), critical hits, move accuracy, move priority, Speed-based turn order & tie rolls',
      'Imported PokéAPI type effectiveness matrix including dual types, 4x weaknesses & 0x immunities',
      'Weather setters/modifiers, entry stat abilities, type immunities/absorbs, contact effects & damage abilities',
      'Burn, Poison, Badly Poisoned (Toxic), Paralysis, Sleep, Freeze, and Confusion conditions',
    ],
  };

  return {
    seed: String(seed),
    teamAInitial: summaryA.roster.map((r) => ({
      slotNumber: r.slotNumber,
      pokemonId: r.pokemonId,
      displayName: r.displayName,
      artworkUrl: r.artworkUrl,
      spriteUrl: r.spriteUrl,
      types: r.types,
      ability: r.ability,
      maxHp: r.maxHp,
      moves: r.moves,
    })),
    teamBInitial: summaryB.roster.map((r) => ({
      slotNumber: r.slotNumber,
      pokemonId: r.pokemonId,
      displayName: r.displayName,
      artworkUrl: r.artworkUrl,
      spriteUrl: r.spriteUrl,
      types: r.types,
      ability: r.ability,
      maxHp: r.maxHp,
      moves: r.moves,
    })),
    events,
    finalReport,
  };
}

/**
 * Create an interactive two-player 6v6 battle state for turn-by-turn human control
 * (supports preparation -> lead selection -> simultaneous move/switch turns -> forced switch -> victory).
 */
export function createInteractiveBattleState({
  teamA: rawTeamA,
  teamB: rawTeamB,
  teamAMeta = {},
  teamBMeta = {},
  typeMatrix,
  seed = 'interactive-battle-v1',
}) {
  const { teamA, teamB } = validateBattleTeams(rawTeamA, rawTeamB);
  const normalizedMatrix =
    typeMatrix?.matrix instanceof Map
      ? typeMatrix
      : buildTypeMatrix(Array.isArray(typeMatrix) ? typeMatrix : []);

  return {
    seed: String(seed),
    phase: 'preparation',
    currentRound: 0,
    teamA,
    teamB,
    teamAMeta: { playerId: teamAMeta.playerId || 'A', trainerName: teamAMeta.trainerName || 'Player 1' },
    teamBMeta: { playerId: teamBMeta.playerId || 'B', trainerName: teamBMeta.trainerName || 'Player 2' },
    activeASlot: null,
    activeBSlot: null,
    weather: null,
    weatherTurns: 0,
    forcedSwitchSides: [],
    pendingActions: new Map(),
    processedRequestIds: new Set(),
    events: [],
    abilityImpacts: new Map(),
    rng: createSeededRng(seed),
    typeMatrix: normalizedMatrix,
    winnerSide: null,
    startedAtMs: Date.now(),
  };
}

function getSlotFighter(team, slotNumber) {
  return team.find((m) => m.slotNumber === Number(slotNumber)) || null;
}

export function selectInteractiveLead(battle, side, slotNumber, clientRequestId = null) {
  if (clientRequestId && battle.processedRequestIds.has(`${side}:${clientRequestId}`)) {
    return battle;
  }
  if (battle.phase !== 'preparation' && battle.phase !== 'lead_selection') {
    throw new Error('[INVALID_PHASE] Lead selection is already complete.');
  }
  const team = side === 'A' ? battle.teamA : battle.teamB;
  const mon = getSlotFighter(team, slotNumber);
  if (!mon || mon.fainted) {
    throw new Error('[INVALID_SLOT] Selected lead slot is invalid or unavailable.');
  }
  if (clientRequestId) battle.processedRequestIds.add(`${side}:${clientRequestId}`);
  battle.phase = 'lead_selection';
  battle.pendingActions.set(`lead:${side}`, Number(slotNumber));

  const leadA = battle.pendingActions.get('lead:A');
  const leadB = battle.pendingActions.get('lead:B');
  if (leadA != null && leadB != null) {
    battle.activeASlot = leadA;
    battle.activeBSlot = leadB;
    battle.phase = 'battle';
    battle.currentRound = 1;
    const fA = getSlotFighter(battle.teamA, leadA);
    const fB = getSlotFighter(battle.teamB, leadB);
    const emit = (e) => battle.events.push({ id: battle.events.length + 1, turn: 0, ...e });
    const recordAb = (m, desc) => {
      const k = `${m.side}:${m.pokemonId}`;
      const ex = battle.abilityImpacts.get(k) || { side: m.side, abilityName: m.ability.displayName, triggers: 0, sampleEffect: desc };
      ex.triggers += 1;
      battle.abilityImpacts.set(k, ex);
    };
    emit({ type: 'switch_in', actorSide: 'A', message: `${battle.teamAMeta.trainerName} sent out ${fA.displayName}!` });
    emit({ type: 'switch_in', actorSide: 'B', message: `${battle.teamBMeta.trainerName} sent out ${fB.displayName}!` });
    const innerState = { weather: battle.weather, weatherTurns: battle.weatherTurns, rng: battle.rng };
    if (fA.baseBattleStats.spe >= fB.baseBattleStats.spe) {
      triggerEntryAbilities({ entering: fA, opponent: fB, state: innerState, emitEvent: emit, recordAbilityImpact: recordAb });
      triggerEntryAbilities({ entering: fB, opponent: fA, state: innerState, emitEvent: emit, recordAbilityImpact: recordAb });
    } else {
      triggerEntryAbilities({ entering: fB, opponent: fA, state: innerState, emitEvent: emit, recordAbilityImpact: recordAb });
      triggerEntryAbilities({ entering: fA, opponent: fB, state: innerState, emitEvent: emit, recordAbilityImpact: recordAb });
    }
    battle.weather = innerState.weather;
    battle.weatherTurns = innerState.weatherTurns;
  }
  return battle;
}

export function submitInteractiveAction(
  battle,
  { side, roundNumber, actionType, moveIndex = 0, switchSlotNumber = null, clientRequestId = null }
) {
  if (clientRequestId && battle.processedRequestIds.has(`${side}:${clientRequestId}`)) {
    return battle;
  }
  if (battle.phase === 'completed') {
    throw new Error('[BATTLE_COMPLETED] Battle has already ended.');
  }
  if (Number(roundNumber) !== battle.currentRound) {
    throw new Error(`[STALE_ROUND] Round ${roundNumber} is no longer active.`);
  }

  const team = side === 'A' ? battle.teamA : battle.teamB;
  const oppTeam = side === 'A' ? battle.teamB : battle.teamA;
  const activeSlot = side === 'A' ? battle.activeASlot : battle.activeBSlot;
  const oppSlot = side === 'A' ? battle.activeBSlot : battle.activeASlot;

  const emit = (e) => battle.events.push({ id: battle.events.length + 1, turn: battle.currentRound, ...e });
  const recordAb = (m, desc) => {
    const k = `${m.side}:${m.pokemonId}`;
    const ex = battle.abilityImpacts.get(k) || { side: m.side, abilityName: m.ability.displayName, triggers: 0, sampleEffect: desc };
    ex.triggers += 1;
    battle.abilityImpacts.set(k, ex);
  };

  // Forced Switch
  if (battle.phase === 'forced_switch') {
    if (actionType !== 'forced_switch' || !battle.forcedSwitchSides.includes(side)) {
      throw new Error('[FORCED_SWITCH_REQUIRED] Only the side with a fainted Pokémon may switch now.');
    }
    const target = getSlotFighter(team, switchSlotNumber);
    if (!target || target.fainted || target.currentHp <= 0) {
      throw new Error('[INVALID_SWITCH] Cannot switch to a fainted or missing Pokémon.');
    }
    if (clientRequestId) battle.processedRequestIds.add(`${side}:${clientRequestId}`);
    if (side === 'A') battle.activeASlot = target.slotNumber;
    else battle.activeBSlot = target.slotNumber;
    battle.forcedSwitchSides = battle.forcedSwitchSides.filter((s) => s !== side);
    emit({ type: 'switch_in', actorSide: side, message: `Team ${side} sent out ${target.displayName}!` });
    const innerState = { weather: battle.weather, weatherTurns: battle.weatherTurns, rng: battle.rng };
    triggerEntryAbilities({
      entering: target,
      opponent: getSlotFighter(oppTeam, oppSlot),
      state: innerState,
      emitEvent: emit,
      recordAbilityImpact: recordAb,
    });
    battle.weather = innerState.weather;
    battle.weatherTurns = innerState.weatherTurns;
    if (battle.forcedSwitchSides.length === 0) {
      battle.phase = 'battle';
      battle.currentRound += 1;
    }
    return battle;
  }

  if (battle.phase !== 'battle') {
    throw new Error('[INVALID_PHASE] Battle is not in active combat phase.');
  }
  const key = `r${battle.currentRound}:${side}`;
  if (battle.pendingActions.has(key)) {
    throw new Error('[DUPLICATE_ACTION] Action already locked for this round.');
  }

  const activeMon = getSlotFighter(team, activeSlot);
  if (!activeMon || activeMon.fainted) {
    throw new Error('[ACTIVE_FAINTED] Active Pokémon cannot act.');
  }

  if (actionType === 'switch') {
    if (Number(switchSlotNumber) === activeMon.slotNumber) {
      throw new Error('[ALREADY_ACTIVE] Pokémon is already active.');
    }
    const target = getSlotFighter(team, switchSlotNumber);
    if (!target || target.fainted || target.currentHp <= 0) {
      throw new Error('[INVALID_SWITCH] Cannot switch to a fainted Pokémon.');
    }
    battle.pendingActions.set(key, { actionType: 'switch', switchSlotNumber: Number(switchSlotNumber) });
  } else if (actionType === 'move') {
    if (moveIndex < -1 || moveIndex >= activeMon.moves.length) {
      throw new Error('[INVALID_MOVE] Move index out of range.');
    }
    if (moveIndex >= 0 && activeMon.moves[moveIndex].pp <= 0) {
      throw new Error('[NO_PP] Move has 0 PP remaining.');
    }
    battle.pendingActions.set(key, { actionType: 'move', moveIndex });
  } else {
    throw new Error('[INVALID_ACTION] Invalid combat action.');
  }

  if (clientRequestId) battle.processedRequestIds.add(`${side}:${clientRequestId}`);

  const actA = battle.pendingActions.get(`r${battle.currentRound}:A`);
  const actB = battle.pendingActions.get(`r${battle.currentRound}:B`);
  if (!actA || !actB) return battle;

  // Both sides locked -> resolve round deterministically
  const innerState = { weather: battle.weather, weatherTurns: battle.weatherTurns, rng: battle.rng };
  if (actA.actionType === 'switch') {
    battle.activeASlot = actA.switchSlotNumber;
    const fA = getSlotFighter(battle.teamA, battle.activeASlot);
    fA.stages = { atk: 0, def: 0, spa: 0, spd: 0, spe: 0 };
    emit({ type: 'switch_in', actorSide: 'A', message: `Team A switched in ${fA.displayName}!` });
    triggerEntryAbilities({ entering: fA, opponent: getSlotFighter(battle.teamB, battle.activeBSlot), state: innerState, emitEvent: emit, recordAbilityImpact: recordAb });
  }
  if (actB.actionType === 'switch') {
    battle.activeBSlot = actB.switchSlotNumber;
    const fB = getSlotFighter(battle.teamB, battle.activeBSlot);
    fB.stages = { atk: 0, def: 0, spa: 0, spd: 0, spe: 0 };
    emit({ type: 'switch_in', actorSide: 'B', message: `Team B switched in ${fB.displayName}!` });
    triggerEntryAbilities({ entering: fB, opponent: getSlotFighter(battle.teamA, battle.activeASlot), state: innerState, emitEvent: emit, recordAbilityImpact: recordAb });
  }

  const fA = getSlotFighter(battle.teamA, battle.activeASlot);
  const fB = getSlotFighter(battle.teamB, battle.activeBSlot);

  if (actA.actionType === 'move' && actB.actionType === 'move') {
    const mA = actA.moveIndex >= 0 ? fA.moves[actA.moveIndex] : fA.moves[0];
    const mB = actB.moveIndex >= 0 ? fB.moves[actB.moveIndex] : fB.moves[0];
    const speA = getEffectiveSpeed(fA, innerState.weather, false);
    const speB = getEffectiveSpeed(fB, innerState.weather, false);
    const aFirst = mA.priority !== mB.priority ? mA.priority > mB.priority : speA !== speB ? speA > speB : innerState.rng() < 0.5;
    const order = aFirst
      ? [{ a: fA, d: fB, m: mA }, { a: fB, d: fA, m: mB }]
      : [{ a: fB, d: fA, m: mB }, { a: fA, d: fB, m: mA }];
    for (const step of order) {
      if (!step.a.fainted && !step.d.fainted) {
        executeSingleAction({ attacker: step.a, defender: step.d, move: step.m, state: innerState, typeMatrix: battle.typeMatrix, emitEvent: emit, recordAbilityImpact: recordAb });
      }
    }
  } else if (actA.actionType === 'move') {
    executeSingleAction({ attacker: fA, defender: fB, move: fA.moves[actA.moveIndex] || fA.moves[0], state: innerState, typeMatrix: battle.typeMatrix, emitEvent: emit, recordAbilityImpact: recordAb });
  } else if (actB.actionType === 'move') {
    executeSingleAction({ attacker: fB, defender: fA, move: fB.moves[actB.moveIndex] || fB.moves[0], state: innerState, typeMatrix: battle.typeMatrix, emitEvent: emit, recordAbilityImpact: recordAb });
  }

  applyEndOfTurnEffects({ activeA: fA, activeB: fB, state: innerState, emitEvent: emit, recordAbilityImpact: recordAb });
  battle.weather = innerState.weather;
  battle.weatherTurns = innerState.weatherTurns;

  const remA = battle.teamA.filter((m) => !m.fainted).length;
  const remB = battle.teamB.filter((m) => !m.fainted).length;
  if (remA === 0 || remB === 0) {
    battle.phase = 'completed';
    battle.winnerSide = remA > remB ? 'A' : 'B';
    emit({ type: 'battle_end', winnerSide: battle.winnerSide, message: `Team ${battle.winnerSide} wins!` });
    return battle;
  }

  const forced = [];
  if (getSlotFighter(battle.teamA, battle.activeASlot)?.fainted) forced.push('A');
  if (getSlotFighter(battle.teamB, battle.activeBSlot)?.fainted) forced.push('B');
  if (forced.length > 0) {
    battle.phase = 'forced_switch';
    battle.forcedSwitchSides = forced;
  } else {
    battle.phase = 'battle';
    battle.currentRound += 1;
  }

  return battle;
}
