import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  buildBattleParticipant,
  calculatePerformanceScore,
  createSeededRng,
} from '../battle/battleEngine.js';
import {
  chooseCpuBattleAction,
  chooseCpuBattleLead,
  normalizeCpuDifficulty,
} from '../battle/cpuDecisionEngine.js';
import { STRUGGLE_FALLBACK_MOVE } from '../battle/battleDamageCalculator.js';
import {
  applyEndOfTurnEffects,
  executeSingleAction,
  getEffectiveSpeed,
  triggerEntryAbilities,
} from '../battle/battleTurnResolver.js';
import { buildTypeMatrix } from '../utils/typeEffectiveness.js';

function toArenaSlot(participant) {
  return {
    id: `local-${participant.side}-${participant.slotNumber}`,
    side: participant.side,
    slot_number: participant.slotNumber,
    pokemon_id: participant.pokemonId,
    pokemon_name: participant.displayName,
    display_name: participant.displayName,
    primary_type: participant.types?.[0] || 'normal',
    secondary_type: participant.types?.[1] || null,
    artwork_url: participant.artworkUrl,
    sprite_url: participant.spriteUrl,
    base_stats: participant.baseStats,
    max_hp: participant.maxHp,
    current_hp: participant.currentHp,
    ability_name: participant.ability?.name || 'none',
    ability_display_name: participant.ability?.displayName || 'Standard',
    ability_supported: Boolean(participant.ability?.implemented ?? participant.ability?.supported),
    ability_implemented: Boolean(participant.ability?.implemented ?? participant.ability?.supported),
    moves: (participant.moves || []).map((mv) => ({
      ...mv,
      max_pp: mv.max_pp ?? mv.pp ?? 15,
    })),
    status: participant.status,
    fainted: participant.fainted,
    damage_dealt: participant.damageDealt || 0,
    damage_taken: participant.damageTaken || 0,
    successful_moves: participant.successfulMoves || 0,
    kos: participant.kos || 0,
    critical_hits: participant.criticalHits || 0,
  };
}

export function buildInitialEngineState({
  matchKey,
  teamAEntries,
  teamBEntries,
  playerA,
  playerB,
  vsCpu = false,
  cpuDifficulty = 'normal',
}) {
  const teamA = (teamAEntries || [])
    .slice()
    .sort((a, b) => Number(a.slot_number || 0) - Number(b.slot_number || 0))
    .map((entry, idx) => {
      const p = buildBattleParticipant(entry, idx, 'A');
      if (typeof entry.initialHp === 'number' && Number.isFinite(entry.initialHp)) {
        p.currentHp = Math.min(p.maxHp, Math.max(0, Math.round(entry.initialHp)));
      }
      if (entry.initialFainted || p.currentHp <= 0) {
        p.currentHp = 0;
        p.fainted = true;
      }
      p.criticalHits = 0;
      p.moves = (p.moves || []).map((mv) => ({ ...mv, max_pp: mv.max_pp ?? mv.pp ?? 15 }));
      return p;
    });

  const teamB = (teamBEntries || [])
    .slice()
    .sort((a, b) => Number(a.slot_number || 0) - Number(b.slot_number || 0))
    .map((entry, idx) => {
      const p = buildBattleParticipant(entry, idx, 'B');
      p.criticalHits = 0;
      p.moves = (p.moves || []).map((mv) => ({ ...mv, max_pp: mv.max_pp ?? mv.pp ?? 15 }));
      return p;
    });

  const firstAliveA = teamA.find((p) => !p.fainted) || teamA[0];

  return {
    battleId: `local-battle-${matchKey}`,
    phase: 'preparation', // 'preparation' | 'lead_selection' | 'battle' | 'forced_switch' | 'completed'
    status: 'active',
    round: 1,
    startedAt: new Date().toISOString(),
    completedAt: null,
    hotSeatSide: 'A',
    teamA,
    teamB,
    activeSlotA: firstAliveA?.slotNumber ?? 1,
    activeSlotB: teamB[0]?.slotNumber ?? 1,
    leadSlotA: null,
    leadSlotB: null,
    pendingActionA: null,
    pendingActionB: null,
    forcedSwitchSides: [],
    weather: null,
    weatherTurns: 0,
    winnerSide: null,
    finalReport: null,
    events: [],
    rng: createSeededRng(`local-interactive-${matchKey}`),
    playerA,
    playerB,
    vsCpu: Boolean(vsCpu || playerB?.isCpu),
    cpuDifficulty: normalizeCpuDifficulty(cpuDifficulty || playerB?.cpuDifficulty),
  };
}

export function emitLocalEngineEvent(engine, evt) {
  engine.events.push({
    id: engine.events.length + 1,
    seq: engine.events.length + 1,
    round_number: engine.round,
    event_type: evt.type,
    actor_side: evt.actorSide || null,
    target_side: evt.targetSide || null,
    move_name: evt.moveName || null,
    move_type: evt.moveType || null,
    damage: evt.damage ?? null,
    effectiveness: evt.effectiveness ?? null,
    is_crit: Boolean(evt.isCrit),
    ohko_flagged: Boolean(evt.ohkoFlagged),
    damage_breakdown: evt.damageBreakdown || null,
    status: evt.status || null,
    message: evt.message,
  });
}

function finalizeLocalEngineIfComplete(engine) {
  const aliveA = engine.teamA.filter((m) => !m.fainted && m.currentHp > 0);
  const aliveB = engine.teamB.filter((m) => !m.fainted && m.currentHp > 0);
  if (aliveA.length > 0 && aliveB.length > 0) return false;

  const winnerSide = aliveA.length > 0 ? 'A' : aliveB.length > 0 ? 'B' : 'A';
  const winnerName = winnerSide === 'A' ? engine.playerA.name : engine.playerB.name;
  const winnerRem = winnerSide === 'A' ? aliveA.length : aliveB.length;
  engine.phase = 'completed';
  engine.status = 'completed';
  engine.winnerSide = winnerSide;
  engine.completedAt = new Date().toISOString();

  emitLocalEngineEvent(engine, {
    type: 'battle_end',
    winnerSide,
    winnerName,
    message: `${winnerName} wins with ${winnerRem} Pokémon remaining!`,
  });

  const durationSeconds = Math.max(
    1,
    Math.floor((new Date(engine.completedAt).getTime() - new Date(engine.startedAt).getTime()) / 1000)
  );
  const allSlots = [...engine.teamA, ...engine.teamB];
  const mvp = allSlots
    .slice()
    .sort((x, y) => y.kos * 150 + y.damageDealt - (x.kos * 150 + x.damageDealt))[0];
  const topHit = engine.events
    .filter((e) => e.event_type === 'attack_hit')
    .sort((x, y) => Number(y.damage || 0) - Number(x.damage || 0))[0];

  engine.finalReport = {
    winnerSide,
    winnerName,
    durationSeconds,
    teamAPerfScore: calculatePerformanceScore({
      survivingCount: aliveA.length,
      totalSlots: engine.teamA.length,
      remainingHpTotal: engine.teamA.reduce((s, m) => s + m.currentHp, 0),
      maxHpTotal: engine.teamA.reduce((s, m) => s + m.maxHp, 0),
      koCount: engine.teamA.reduce((s, m) => s + (m.kos || 0), 0),
      opponentSlots: engine.teamB.length,
      didWin: winnerSide === 'A',
    }),
    mvpPokemon: mvp ? { pokemonName: mvp.displayName, kos: mvp.kos, damageDealt: mvp.damageDealt } : null,
    mostDamagingMove: topHit ? { moveName: topHit.move_name, damage: topHit.damage } : null,
  };
  return true;
}

function advanceTurnOrCompleteRound(engine) {
  if (engine.hotSeatSide === 'A') {
    engine.hotSeatSide = 'B';
    engine.phase = 'battle';
    return;
  }

  // Side B has finished acting: run End-of-Turn weather / status effects for Round N
  applyEndOfTurnEffects({
    activeA: engine.teamA.find((m) => m.slotNumber === engine.activeSlotA),
    activeB: engine.teamB.find((m) => m.slotNumber === engine.activeSlotB),
    state: engine,
    emitEvent: (evt) => emitLocalEngineEvent(engine, evt),
    recordAbilityImpact: () => {},
  });

  if (finalizeLocalEngineIfComplete(engine)) return;

  const curA = engine.teamA.find((m) => m.slotNumber === engine.activeSlotA);
  const curB = engine.teamB.find((m) => m.slotNumber === engine.activeSlotB);
  const forced = [];
  if (curA?.fainted) forced.push(engine.playerA.id);
  if (curB?.fainted) forced.push(engine.playerB.id);

  if (forced.length > 0) {
    engine.forcedSwitchSides = forced;
    engine.roundCompletedPending = true;
    engine.resumeTurnSide = 'A';
    engine.phase = 'forced_switch';
    engine.hotSeatSide = curA?.fainted ? 'A' : 'B';
  } else {
    engine.round += 1;
    engine.phase = 'battle';
    engine.hotSeatSide = 'A';
  }
}

export function applyLocalBattleAction(engine, action, normalizedMatrix) {
  if (!engine || !action) return false;

  if (engine.phase === 'forced_switch') {
    if (action.actionType !== 'switch' && action.actionType !== 'forced_switch') {
      throw new Error('Choose a healthy replacement Pokémon before attacking.');
    }
    const side = engine.hotSeatSide;
    const list = side === 'A' ? engine.teamA : engine.teamB;
    const oppList = side === 'A' ? engine.teamB : engine.teamA;
    const target = list.find((m) => m.slotNumber === action.slotNumber && !m.fainted && m.currentHp > 0);
    if (!target) {
      throw new Error('Cannot switch to a fainted or missing Pokémon.');
    }
    if (side === 'A') engine.activeSlotA = target.slotNumber;
    else engine.activeSlotB = target.slotNumber;

    const oppSlot = side === 'A' ? engine.activeSlotB : engine.activeSlotA;
    const oppMon = oppList.find((m) => m.slotNumber === oppSlot);
    emitLocalEngineEvent(engine, {
      type: 'switch_in',
      actorSide: side,
      actorName: target.displayName,
      message: `${side === 'A' ? engine.playerA.name : engine.playerB.name} sent out ${target.displayName}!`,
    });
    if (oppMon && !oppMon.fainted) {
      triggerEntryAbilities({
        entering: target,
        opponent: oppMon,
        state: engine,
        emitEvent: (evt) => emitLocalEngineEvent(engine, evt),
        recordAbilityImpact: () => {},
      });
    }

    const idToRemove = side === 'A' ? engine.playerA.id : engine.playerB.id;
    engine.forcedSwitchSides = engine.forcedSwitchSides.filter((id) => id !== idToRemove);
    if (engine.forcedSwitchSides.length > 0) {
      engine.hotSeatSide = engine.forcedSwitchSides[0] === engine.playerA.id ? 'A' : 'B';
    } else {
      if (engine.roundCompletedPending) {
        engine.round += 1;
        engine.roundCompletedPending = false;
      }
      engine.phase = 'battle';
      engine.hotSeatSide = engine.resumeTurnSide || 'A';
      engine.resumeTurnSide = null;
    }
    return true;
  }

  if (engine.phase !== 'battle') return false;

  const side = engine.hotSeatSide || 'A';
  const myList = side === 'A' ? engine.teamA : engine.teamB;
  const oppList = side === 'A' ? engine.teamB : engine.teamA;
  const currentActiveSlot = side === 'A' ? engine.activeSlotA : engine.activeSlotB;

  if (action.actionType === 'switch') {
    if (action.slotNumber === currentActiveSlot) {
      throw new Error('That Pokémon is already active on the field.');
    }
    const target = myList.find((m) => m.slotNumber === action.slotNumber && !m.fainted && m.currentHp > 0);
    if (!target) {
      throw new Error('Cannot switch to a fainted or invalid Pokémon.');
    }
    if (side === 'A') engine.activeSlotA = target.slotNumber;
    else engine.activeSlotB = target.slotNumber;

    const oppSlotNum = side === 'A' ? engine.activeSlotB : engine.activeSlotA;
    const oppMon = oppList.find((m) => m.slotNumber === oppSlotNum);
    emitLocalEngineEvent(engine, {
      type: 'switch_in',
      actorSide: side,
      actorName: target.displayName,
      message: `${side === 'A' ? engine.playerA.name : engine.playerB.name} switched in ${target.displayName}!`,
    });
    if (oppMon && !oppMon.fainted) {
      triggerEntryAbilities({
        entering: target,
        opponent: oppMon,
        state: engine,
        emitEvent: (evt) => emitLocalEngineEvent(engine, evt),
        recordAbilityImpact: () => {},
      });
    }
    advanceTurnOrCompleteRound(engine);
    return true;
  }

  if (action.actionType === 'move') {
    const activeMon = myList.find((m) => m.slotNumber === currentActiveSlot);
    const oppSlotNum = side === 'A' ? engine.activeSlotB : engine.activeSlotA;
    const oppMon = oppList.find((m) => m.slotNumber === oppSlotNum);
    if (!activeMon || activeMon.fainted || !oppMon || oppMon.fainted) {
      return false;
    }

    let selectedMove;
    if (action.moveIndex === -1) {
      selectedMove = STRUGGLE_FALLBACK_MOVE;
    } else {
      const mv = activeMon.moves?.[action.moveIndex];
      if (!mv || (mv.pp ?? 0) <= 0) {
        throw new Error('Selected move has 0 PP remaining.');
      }
      selectedMove = mv;
    }

    // Attack executes strictly with the acting active Pokémon without switching active slots
    executeSingleAction({
      attacker: activeMon,
      defender: oppMon,
      move: selectedMove,
      state: engine,
      typeMatrix: normalizedMatrix,
      emitEvent: (evt) => emitLocalEngineEvent(engine, evt),
      recordAbilityImpact: () => {},
    });

    if (finalizeLocalEngineIfComplete(engine)) return true;

    if (oppMon.fainted) {
      const oppPlayerId = side === 'A' ? engine.playerB.id : engine.playerA.id;
      engine.forcedSwitchSides = [oppPlayerId];
      if (side === 'A') {
        engine.roundCompletedPending = false;
        engine.resumeTurnSide = 'B';
      } else {
        engine.roundCompletedPending = true;
        engine.resumeTurnSide = 'A';
      }
      engine.phase = 'forced_switch';
      engine.hotSeatSide = side === 'A' ? 'B' : 'A';
      return true;
    }

    if (activeMon.fainted) {
      const myPlayerId = side === 'A' ? engine.playerA.id : engine.playerB.id;
      engine.forcedSwitchSides = [myPlayerId];
      if (side === 'A') {
        engine.roundCompletedPending = false;
        engine.resumeTurnSide = 'B';
      } else {
        engine.roundCompletedPending = true;
        engine.resumeTurnSide = 'A';
      }
      engine.phase = 'forced_switch';
      engine.hotSeatSide = side;
      return true;
    }

    advanceTurnOrCompleteRound(engine);
    return true;
  }

  return false;
}

export function useLocalInteractiveBattle({
  matchKey,
  teamAEntries = [],
  teamBEntries = [],
  playerA = { id: 'local-p1', name: 'Player 1' },
  playerB = { id: 'local-p2', name: 'Player 2' },
  vsCpu = false,
  cpuDifficulty = 'normal',
  typeMatrix = [],
}) {
  const normalizedMatrix = useMemo(
    () => (typeMatrix?.matrix instanceof Map ? typeMatrix : buildTypeMatrix(Array.isArray(typeMatrix) ? typeMatrix : [])),
    [typeMatrix]
  );

  const latestPropsRef = useRef({
    teamAEntries,
    teamBEntries,
    playerA,
    playerB,
    vsCpu,
    cpuDifficulty,
  });
  latestPropsRef.current = {
    teamAEntries,
    teamBEntries,
    playerA,
    playerB,
    vsCpu,
    cpuDifficulty,
  };

  const engineRef = useRef(null);
  const submittingRef = useRef(false);
  const [version, setVersion] = useState(0);
  const [error, setError] = useState(null);

  const init = useCallback(() => {
    const props = latestPropsRef.current;
    engineRef.current = buildInitialEngineState({
      matchKey,
      teamAEntries: props.teamAEntries,
      teamBEntries: props.teamBEntries,
      playerA: props.playerA,
      playerB: props.playerB,
      vsCpu: props.vsCpu,
      cpuDifficulty: props.cpuDifficulty,
    });
    submittingRef.current = false;
    setError(null);
    setVersion((v) => v + 1);
  }, [matchKey]);

  useEffect(() => {
    init();
  }, [init]);

  const st = engineRef.current;
  const emit = (engine, evt) => emitLocalEngineEvent(engine, evt);

  const enterLeadSelection = () => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.phase = 'lead_selection';
    engine.hotSeatSide = 'A';
    setVersion((v) => v + 1);
  };

  const chooseLead = (slotNumber) => {
    const engine = engineRef.current;
    if (!engine || engine.phase !== 'lead_selection') return;
    if (engine.hotSeatSide === 'A') {
      engine.leadSlotA = slotNumber;
      engine.activeSlotA = slotNumber;
      if (engine.vsCpu) {
        const cpuLeadSlot = chooseCpuBattleLead({
          difficulty: engine.cpuDifficulty,
          cpuSlots: engine.teamB.map(toArenaSlot),
        });
        engine.leadSlotB = cpuLeadSlot;
        engine.activeSlotB = cpuLeadSlot;
        engine.phase = 'battle';
        engine.hotSeatSide = 'A';
        const leadA = engine.teamA.find((m) => m.slotNumber === engine.activeSlotA);
        const leadB = engine.teamB.find((m) => m.slotNumber === engine.activeSlotB);
        if (leadA) {
          emit(engine, {
            type: 'switch_in',
            actorSide: 'A',
            actorName: leadA.displayName,
            message: `${engine.playerA.name} sent out ${leadA.displayName}!`,
          });
        }
        if (leadB) {
          emit(engine, {
            type: 'switch_in',
            actorSide: 'B',
            actorName: leadB.displayName,
            message: `${engine.playerB.name} sent out ${leadB.displayName}!`,
          });
        }
        if (leadA && leadB) {
          triggerEntryAbilities({
            entering: leadA,
            opponent: leadB,
            state: engine,
            emitEvent: (evt) => emit(engine, evt),
            recordAbilityImpact: () => {},
          });
          triggerEntryAbilities({
            entering: leadB,
            opponent: leadA,
            state: engine,
            emitEvent: (evt) => emit(engine, evt),
            recordAbilityImpact: () => {},
          });
        }
      } else {
        engine.hotSeatSide = 'B';
      }
    } else {
      engine.leadSlotB = slotNumber;
      engine.activeSlotB = slotNumber;
      engine.phase = 'battle';
      engine.hotSeatSide = 'A';
      const leadA = engine.teamA.find((m) => m.slotNumber === engine.activeSlotA);
      const leadB = engine.teamB.find((m) => m.slotNumber === engine.activeSlotB);
      if (leadA) {
        emit(engine, {
          type: 'switch_in',
          actorSide: 'A',
          actorName: leadA.displayName,
          message: `${engine.playerA.name} sent out ${leadA.displayName}!`,
        });
      }
      if (leadB) {
        emit(engine, {
          type: 'switch_in',
          actorSide: 'B',
          actorName: leadB.displayName,
          message: `${engine.playerB.name} sent out ${leadB.displayName}!`,
        });
      }
      if (leadA && leadB) {
        triggerEntryAbilities({
          entering: leadA,
          opponent: leadB,
          state: engine,
          emitEvent: (evt) => emit(engine, evt),
          recordAbilityImpact: () => {},
        });
        triggerEntryAbilities({
          entering: leadB,
          opponent: leadA,
          state: engine,
          emitEvent: (evt) => emit(engine, evt),
          recordAbilityImpact: () => {},
        });
      }
    }
    setVersion((v) => v + 1);
  };

  const submitHotSeatAction = (action) => {
    const engine = engineRef.current;
    if (!engine || submittingRef.current) return;
    submittingRef.current = true;
    setError(null);
    try {
      applyLocalBattleAction(engine, action, normalizedMatrix);
      setVersion((v) => v + 1);
    } catch (err) {
      setError(err.message || 'Unable to execute battle action.');
    } finally {
      submittingRef.current = false;
    }
  };

  // Automatic CPU Battle Turn Execution in Guest/Local CPU Mode
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine || !engine.vsCpu) return undefined;
    if (engine.hotSeatSide !== 'B') return undefined;
    if (engine.phase !== 'battle' && engine.phase !== 'forced_switch') return undefined;

    const timer = setTimeout(() => {
      const cur = engineRef.current;
      if (!cur || !cur.vsCpu || cur.hotSeatSide !== 'B') return;
      if (cur.phase !== 'battle' && cur.phase !== 'forced_switch') return;

      const slotsA = cur.teamA.map(toArenaSlot);
      const slotsB = cur.teamB.map(toArenaSlot);
      const activeA = slotsA.find((s) => s.slot_number === cur.activeSlotA);
      const activeB = slotsB.find((s) => s.slot_number === cur.activeSlotB);
      const benchB = slotsB.filter(
        (s) => s.slot_number !== cur.activeSlotB && !s.fainted && s.current_hp > 0
      );

      let cpuAction = null;
      if (cur.phase === 'forced_switch') {
        const replacement = benchB[0] || slotsB.find((s) => !s.fainted && s.current_hp > 0);
        if (replacement) {
          cpuAction = { actionType: 'switch', slotNumber: replacement.slot_number };
        }
      } else {
        const decision = chooseCpuBattleAction({
          difficulty: cur.cpuDifficulty,
          cpuActiveSlot: activeB,
          opponentActiveSlot: activeA,
          cpuBenchSlots: benchB,
          typeEffectiveness: Array.isArray(typeMatrix) ? typeMatrix : typeMatrix?.rows || [],
        });
        if (decision?.actionType === 'switch' && decision.targetSlotNumber != null) {
          cpuAction = { actionType: 'switch', slotNumber: decision.targetSlotNumber };
        } else {
          cpuAction = { actionType: 'move', moveIndex: Number(decision?.moveIndex ?? 0) };
        }
      }

      if (cpuAction) {
        try {
          applyLocalBattleAction(cur, cpuAction, normalizedMatrix);
          setVersion((v) => v + 1);
        } catch (err) {
          setError(err.message || 'CPU battle move failed.');
        }
      }
    }, 450);

    return () => clearTimeout(timer);
  }, [version, normalizedMatrix, typeMatrix]);

  if (!st) {
    return {
      loading: true,
      battleMatch: null,
      teamASlots: [],
      teamBSlots: [],
    };
  }

  const teamASlots = st.teamA.map(toArenaSlot);
  const teamBSlots = st.teamB.map(toArenaSlot);
  const mySide = st.phase === 'lead_selection' ? st.hotSeatSide : 'A';
  const oppSide = mySide === 'A' ? 'B' : 'A';
  const mySlots = mySide === 'A' ? teamASlots : teamBSlots;
  const oppSlots = mySide === 'A' ? teamBSlots : teamASlots;
  const activeSlotA = teamASlots.find((s) => s.slot_number === st.activeSlotA) || null;
  const activeSlotB = teamBSlots.find((s) => s.slot_number === st.activeSlotB) || null;
  const myActiveSlot = mySide === 'A' ? activeSlotA : activeSlotB;
  const oppActiveSlot = mySide === 'A' ? activeSlotB : activeSlotA;
  const hotSeatPlayerId = st.hotSeatSide === 'A' ? playerA.id : playerB.id;

  const myAction =
    st.phase === 'lead_selection'
      ? mySide === 'A' && st.leadSlotA != null
        ? { action_type: 'lead', target_slot_number: st.leadSlotA }
        : mySide === 'B' && st.leadSlotB != null
          ? { action_type: 'lead', target_slot_number: st.leadSlotB }
          : null
      : null;

  return {
    version,
    isLocalHotSeat: !st.vsCpu,
    hotSeatSide: st.hotSeatSide,
    hotSeatPlayerId,
    battleMatch: {
      id: st.battleId,
      battle_number: 1,
      phase: st.phase,
      status: st.status,
      current_round: st.round,
      total_turns: st.round,
      started_at: st.startedAt,
      completed_at: st.completedAt,
      team_a_player_id: playerA.id,
      team_b_player_id: playerB.id,
      team_b_is_cpu: Boolean(st.vsCpu),
      team_a_active_slot: st.activeSlotA,
      team_b_active_slot: st.activeSlotB,
      forced_switch_players: st.forcedSwitchSides,
      weather: st.weather,
      winner_side: st.winnerSide,
      round_timer_seconds: 0,
      battle_rules: { battle_mode: 'standard', abilities_enabled: true },
      final_report: st.finalReport || {},
      created_by: playerA.id,
    },
    slots: [...teamASlots, ...teamBSlots],
    teamASlots,
    teamBSlots,
    mySlots,
    oppSlots,
    activeSlotA,
    activeSlotB,
    myActiveSlot,
    oppActiveSlot,
    mySide,
    oppSide,
    events: st.events.slice(),
    history: [],
    myAction,
    opponentSubmitted: false,
    isForcedSwitchForMe:
      st.phase === 'forced_switch' && st.forcedSwitchSides.includes(hotSeatPlayerId),
    loading: false,
    actionLoading: false,
    error,
    clearError: () => setError(null),
    realtimeStatus: 'SUBSCRIBED',
    initializeBattle: () => init(),
    enterLeadSelection,
    chooseLead,
    useMove: (moveIndex) => submitHotSeatAction({ actionType: 'move', moveIndex }),
    switchPokemon: (slotNumber) => submitHotSeatAction({ actionType: 'switch', slotNumber }),
  };
}
