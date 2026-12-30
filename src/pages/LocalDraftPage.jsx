import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Crown, Loader2, Swords, Trophy } from 'lucide-react';
import AutoBattleArena from '../components/draft/AutoBattleArena.tsx';
import DraftArenaView from '../components/draft/DraftArenaView.jsx';
import LocalDraftSetupPanel from '../components/draft/LocalDraftSetupPanel.jsx';
import PokeDraftBackdrop from '../components/draft/PokeDraftBackdrop.jsx';
import { useAuth } from '../hooks/useAuth.jsx';
import { useNavigationHistory } from '../hooks/useNavigationHistory.jsx';
import { useProgression } from '../hooks/useProgression.jsx';
import { extractDistinctTeamTypes } from '../progression/xpEngine.js';
import { useLocalInteractiveBattle } from '../hooks/useLocalInteractiveBattle.js';
import { fetchPokemonDetail } from '../services/pokemonService.js';
import { fetchSinglePokemonForLocalReveal } from '../services/randomSelectionService.js';
import { playSound } from '../services/soundManager.js';
import { playPokemonCry } from '../lib/audioEngine.ts';
import {
  buildRoundRobinPairings,
  clearLocalDraftState,
  commitLocalSurprisePick,
  confirmLocalHandoffWithPokemon,
  createLocalDraftSession,
  createRematchLocalDraftSession,
  decideLocalCpuDraftStep,
  forfeitLocalDraftSession,
  getCurrentLocalTurn,
  getNextLocalSurprisePokemonId,
  getSavedLocalDraftSummary,
  loadLocalDraftState,
  recordCompletedLocalDraftHistory,
  saveLocalDraftState,
  skipLocalSurprisePick,
} from '../utils/localDraftEngine.js';
import BattlePreparationPage from './BattlePreparationPage.jsx';
import BattleResultsPage from './BattleResultsPage.jsx';
import PokemonBattleArena from './PokemonBattleArena.jsx';
import { useBattleFinaleHold } from '../components/battle/animations/BattleAnimationController.js';
import { PokemonComparisonView } from './PokemonComparisonPage.jsx';
import { TeamComparisonView } from './TeamComparisonPage.jsx';

const LOCAL_PLAYER_ACCENTS = ['blue', 'red', 'emerald', 'amber'];

function toComparisonRoster(entries = []) {
  return (entries || [])
    .slice()
    .sort((a, b) => Number(a.slot_number || 0) - Number(b.slot_number || 0))
    .map((entry) => {
      const p = entry?.pokemon || {};
      const stats = p.pokemon_stats || p.base_stats || {};
      const firstAbility = (p.pokemon_abilities || [])[0]?.abilities?.display_name || null;
      return {
        slot_number: entry.slot_number,
        pokemon_id: entry.pokemon_id || p.id,
        pokemon_name: p.display_name || p.name || 'Pokémon',
        display_name: p.display_name || p.name || 'Pokémon',
        primary_type: p.primary_type || null,
        secondary_type: p.secondary_type || null,
        artwork_url: p.official_artwork_url || null,
        sprite_url: p.front_default_sprite || null,
        base_stats: stats,
        ability_display_name: firstAbility,
      };
    });
}

function buildRoundRobinStandings(players = [], matchOutcomes = {}) {
  const table = players.map((p, idx) => ({
    id: p.id,
    name: p.name,
    orderIndex: idx,
    played: 0,
    wins: 0,
    losses: 0,
    ties: 0,
    points: 0,
    roundDiff: 0,
  }));
  const rowById = new Map(table.map((r) => [r.id, r]));

  for (const m of Object.values(matchOutcomes)) {
    if (!m) continue;
    const rowA = rowById.get(m.playerAId);
    const rowB = rowById.get(m.playerBId);
    if (!rowA || !rowB) continue;
    rowA.played += 1;
    rowB.played += 1;
    rowA.roundDiff += (m.scoreA || 0) - (m.scoreB || 0);
    rowB.roundDiff += (m.scoreB || 0) - (m.scoreA || 0);
    if (m.scoreA > m.scoreB) {
      rowA.wins += 1;
      rowA.points += 3;
      rowB.losses += 1;
    } else if (m.scoreB > m.scoreA) {
      rowB.wins += 1;
      rowB.points += 3;
      rowA.losses += 1;
    } else {
      rowA.ties += 1;
      rowB.ties += 1;
      rowA.points += 1;
      rowB.points += 1;
    }
  }

  return table.sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    if (b.wins !== a.wins) return b.wins - a.wins;
    if (b.roundDiff !== a.roundDiff) return b.roundDiff - a.roundDiff;
    return a.orderIndex - b.orderIndex;
  });
}

function RoundRobinTournamentBar({
  players = [],
  pairings = [],
  matchIdx = 0,
  outcomes = {},
  onSelectMatch,
}) {
  if (pairings.length <= 1) return null;
  const standings = buildRoundRobinStandings(players, outcomes);
  const completedCount = Object.keys(outcomes).length;
  const allDone = completedCount >= pairings.length;

  return (
    <div className="rounded-2xl bg-[#0D1320]/95 border border-amber-400/40 p-4 space-y-3 shadow-xl">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-2 text-xs font-black uppercase tracking-widest text-amber-300">
          <Trophy className="w-4 h-4" />
          Round-Robin Tournament · Match {matchIdx + 1} of {pairings.length}
        </div>
        {allDone && standings[0] && (
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400 text-slate-950 text-xs font-black uppercase">
            <Crown className="w-3.5 h-3.5" /> Champion: {standings[0].name} ({standings[0].points} pts)
          </div>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {pairings.map(([idxA, idxB], i) => {
          const pA = players[idxA];
          const pB = players[idxB];
          const done = outcomes[i];
          const active = i === matchIdx;
          return (
            <button
              key={`${pA?.id}-${pB?.id}-${i}`}
              type="button"
              onClick={() => onSelectMatch(i)}
              className={`px-3 py-1.5 rounded-xl border text-[11px] font-bold cursor-pointer transition-colors ${
                active
                  ? 'bg-amber-400 text-slate-950 border-amber-300'
                  : done
                    ? 'bg-emerald-500/15 text-emerald-200 border-emerald-400/40'
                    : 'bg-slate-900/90 text-slate-300 border-slate-700 hover:border-slate-500'
              }`}
            >
              M{i + 1}: {pA?.name} vs {pB?.name}
              {done ? ` (${done.scoreA}-${done.scoreB})` : ''}
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
        {standings.map((row, rankIdx) => (
          <div
            key={row.id}
            className="rounded-xl bg-[#080D18] border border-slate-800 px-3 py-2 flex items-center justify-between gap-2"
          >
            <div className="truncate font-bold text-slate-100">
              #{rankIdx + 1} {row.name}
            </div>
            <div className="font-mono-num text-[11px] text-amber-300 font-black shrink-0">
              {row.wins}W-{row.losses}L ({row.points}p)
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function LocalInteractiveArenaStage({
  playerA,
  playerB,
  teamAEntries,
  teamBEntries,
  matchKey,
  vsCpu = false,
  cpuDifficulty = 'normal',
  typeMatrix,
  roundRobinHeader = null,
  extraResultActions = null,
  onMatchComplete = null,
  onRematch,
  onBackToDraft,
  onCompareTeams,
  onExit,
}) {
  const battle = useLocalInteractiveBattle({
    matchKey,
    teamAEntries,
    teamBEntries,
    playerA,
    playerB,
    vsCpu,
    cpuDifficulty,
    typeMatrix,
  });

  const reportedArenaDoneRef = useRef(null);
  const bm = battle.battleMatch;

  useEffect(() => {
    if (
      bm &&
      (bm.phase === 'completed' || bm.status === 'completed') &&
      onMatchComplete &&
      reportedArenaDoneRef.current !== bm.id
    ) {
      reportedArenaDoneRef.current = bm.id;
      const aliveA = battle.teamASlots.filter((s) => !s.fainted && s.current_hp > 0).length;
      const aliveB = battle.teamBSlots.filter((s) => !s.fainted && s.current_hp > 0).length;
      onMatchComplete({
        playerAId: playerA.id,
        playerBId: playerB.id,
        scoreA: bm.winner_side === 'A' ? Math.max(1, aliveA) : aliveA,
        scoreB: bm.winner_side === 'B' ? Math.max(1, aliveB) : aliveB,
      });
    }
  }, [bm, battle.teamASlots, battle.teamBSlots, onMatchComplete, playerA.id, playerB.id]);

  const profileA = useMemo(
    () => ({ display_name: playerA.name, username: `P${playerA.slotOrder || 1}` }),
    [playerA]
  );
  const profileB = useMemo(
    () => ({ display_name: playerB.name, username: `P${playerB.slotOrder || 2}` }),
    [playerB]
  );

  const { holdingFinale, skipFinale } = useBattleFinaleHold(bm);

  if (!bm) {
    return (
      <div className="max-w-5xl mx-auto p-12 text-center text-slate-300 flex items-center justify-center gap-2">
        <Loader2 className="w-5 h-5 animate-spin text-amber-400" /> Preparing Battle Arena…
      </div>
    );
  }

  if (bm.phase === 'preparation' || bm.phase === 'lead_selection') {
    return (
      <div className="relative isolate min-h-dvh overflow-x-hidden bg-[#070b14]">
        <PokeDraftBackdrop />
        <div className="relative z-20 space-y-4">
          {roundRobinHeader && (
            <div className="max-w-[1440px] mx-auto px-4 sm:px-6 pt-4">{roundRobinHeader}</div>
          )}
          <BattlePreparationPage
            battle={battle}
            profileA={profileA}
            profileB={profileB}
            currentUserId={vsCpu ? playerA.id : battle.hotSeatPlayerId}
            onNavigate={onBackToDraft}
            onBack={onBackToDraft}
            onExit={onExit}
            backLabel="Back to Draft"
            hideBackdrop
          />
        </div>
      </div>
    );
  }

  if ((bm.phase === 'completed' || bm.status === 'completed') && !holdingFinale) {
    return (
      <BattleResultsPage
        roomId={`local-${matchKey}`}
        typeMatrix={typeMatrix}
        onNavigate={onBackToDraft}
        battleHookData={battle}
        profileAOverride={profileA}
        profileBOverride={profileB}
        onRematchOverride={onRematch}
        onBackToDraftOverride={onBackToDraft}
        onCompareTeamsOverride={onCompareTeams}
        onExitOverride={onExit}
        extraHeroHeader={roundRobinHeader}
        extraActions={extraResultActions}
      />
    );
  }

  return (
    <div className="relative isolate min-h-dvh overflow-x-hidden bg-[#070b14]">
      <PokeDraftBackdrop />
      <div className="relative z-20 space-y-4">
        {roundRobinHeader && (
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 pt-4">{roundRobinHeader}</div>
        )}
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 pt-2">
          <div className="rounded-xl bg-amber-400/15 border border-amber-400/45 px-4 py-2 text-center text-xs font-extrabold uppercase tracking-wider text-amber-200 flex items-center justify-center gap-2">
            <Swords className="w-4 h-4 text-amber-300" />
            {vsCpu
              ? (battle.hotSeatSide || battle.mySide) === 'B'
                ? `${playerB.name} is choosing a move...`
                : `${playerA.name}'s Turn — Choose Attack or Switch`
              : `One-Device Turn: ${(battle.hotSeatSide || battle.mySide) === 'A' ? playerA.name : playerB.name} — Choose Move or Switch`}
          </div>
        </div>
        <PokemonBattleArena
          key={bm.id || matchKey}
          battle={battle}
          profileA={profileA}
          profileB={profileB}
          onNavigate={onBackToDraft}
          onBack={onBackToDraft}
          backLabel="Back to Draft"
          roomId={`local-${matchKey}`}
          onFinaleContinue={skipFinale}
          hideBackdrop
        />
      </div>
    </div>
  );
}

export default function LocalDraftPage({ param = null, typeMatrix = [], onNavigate }) {
  const { activeTrainer, isGuest, recordGuestResult } = useAuth();
  const navHistory = useNavigationHistory();
  const { submitMatchResult } = useProgression();
  const isCpuParam = typeof param === 'string' && param.startsWith('cpu');
  const parsedCpuDifficulty = isCpuParam && param.includes(':') ? param.split(':')[1] : 'normal';
  const wantsResume = param === 'resume' || param === 'active' || !param;
  const parsedCount = Number.parseInt(param, 10);
  const initialCount =
    Number.isInteger(parsedCount) && parsedCount >= 2 && parsedCount <= 4 ? parsedCount : 2;

  const [session, setSession] = useState(() => {
    const saved = loadLocalDraftState();
    if (wantsResume && saved && saved.phase !== 'results') return saved;
    if (param === 'active' && saved) return saved;
    return null;
  });
  const [savedSummary, setSavedSummary] = useState(() => getSavedLocalDraftSummary());
  const [subView, setSubView] = useState('draft'); // 'draft' | 'classic' | 'arena' | 'auto-battle' | 'team-compare'
  const [autoBattleSpeed, setAutoBattleSpeed] = useState(1);
  const [reopenModeModal, setReopenModeModal] = useState(false);
  const [matchIdx, setMatchIdx] = useState(0);
  const [rrOutcomes, setRrOutcomes] = useState({});
  const [hydratedTeams, setHydratedTeams] = useState(null);
  const [hydratingBattle, setHydratingBattle] = useState(false);

  const [actionLoading, setActionLoading] = useState(false);
  const [actionType, setActionType] = useState(null);
  const [skipStatusMessage, setSkipStatusMessage] = useState(null);
  const [actionError, setActionError] = useState(null);
  const inFlightRef = useRef(false);
  const skipTimerRef = useRef(null);

  useEffect(() => {
    if (session) {
      saveLocalDraftState(session);
      setSavedSummary(getSavedLocalDraftSummary());
      if (session.phase === 'draft_complete' || session.phase === 'results') {
        recordCompletedLocalDraftHistory(session);
      }
    }
  }, [session]);

  useEffect(() => {
    return () => {
      if (skipTimerRef.current) clearTimeout(skipTimerRef.current);
    };
  }, []);

  // Ensure any active session without a reveal immediately draws the current player's Pokémon
  useEffect(() => {
    if (!session || session.phase !== 'drafting' || session.currentRevealPokemon || inFlightRef.current) {
      return;
    }
    const nextId = getNextLocalSurprisePokemonId(session);
    if (!nextId) return;
    inFlightRef.current = true;
    setActionLoading(true);
    fetchSinglePokemonForLocalReveal(nextId)
      .then((pokemon) => {
        setSession((prev) => confirmLocalHandoffWithPokemon(prev, pokemon));
      })
      .catch((err) => {
        setActionError(err.message || 'Could not reveal mystery Pokémon.');
      })
      .finally(() => {
        setActionLoading(false);
        inFlightRef.current = false;
      });
  }, [session?.id, session?.phase, session?.turnNumber, session?.currentRevealPokemon]);

  const handleStartDraft = (config) => {
    const fresh = createLocalDraftSession(config);
    saveLocalDraftState(fresh);
    setSession(fresh);
    setSubView('draft');
    setHydratedTeams(null);
    setMatchIdx(0);
    setRrOutcomes({});
    setActionError(null);
    onNavigate('draft-local', 'active');
  };

  const handleResumeSaved = () => {
    const saved = loadLocalDraftState();
    if (saved) {
      setSession(saved);
      setSubView('draft');
      setActionError(null);
    }
  };

  const handleClearSaved = () => {
    clearLocalDraftState();
    setSavedSummary(null);
  };

  const handleGiveUpLocal = () => {
    if (!session || session.phase !== 'drafting') return;
    const forfeitingId = activeTurn?.player?.id || session.players?.[0]?.id;
    const nextSession = forfeitLocalDraftSession(session, forfeitingId);
    if (!nextSession) return;
    setSession(nextSession);
    saveLocalDraftState(nextSession);
    if (nextSession.phase === 'forfeited') {
      recordCompletedLocalDraftHistory(nextSession, {
        winnerName: nextSession.winnerName,
        didWin: session.vsCpu ? nextSession.winnerPlayerId === session.players?.[0]?.id : null,
        completionReason: 'forfeit',
        forfeitedByName: nextSession.forfeitedByName,
      });
    } else if (nextSession.lastForfeitNotice) {
      setSkipStatusMessage(nextSession.lastForfeitNotice);
    }
  };

  const handlePlaceSlot = async (slotNumber) => {
    if (!session || session.phase !== 'drafting' || inFlightRef.current) return;
    if (!session.currentRevealPokemon) return;

    inFlightRef.current = true;
    setActionLoading(true);
    setActionType('place');
    setActionError(null);
    setSkipStatusMessage(null);
    try {
      const completedAfterPick = (session.pickedPokemonIds?.length || 0) + 1;
      const totalRequired = session.playerCount * session.teamSize;
      let nextPokemon = null;

      if (completedAfterPick < totalRequired) {
        const nextId = getNextLocalSurprisePokemonId(session, { ignoreCurrent: true });
        if (!nextId) {
          throw new Error('No eligible Pokémon remain in the pool for the next turn.');
        }
        nextPokemon = await fetchSinglePokemonForLocalReveal(nextId);
      }

      const lockedPokemonId =
        session?.currentRevealPokemon?.species_id ||
        session?.currentRevealPokemon?.id ||
        session?.currentReveal?.pokemon_id ||
        null;

      setSession((prev) => {
        const updated = commitLocalSurprisePick(prev, {
          playerId: prev.activePlayerId,
          slotNumber,
          nextRevealPokemonRaw: nextPokemon,
        });
        if (updated.phase === 'drafting') {
          playSound('pick', { forceGesture: true });
        }
        return updated;
      });
      if (lockedPokemonId) {
        playPokemonCry(lockedPokemonId, 0.85);
      }
    } catch (err) {
      playSound('error', { forceGesture: true });
      setActionError(err.message || 'Unable to place Pokémon in role slot.');
      throw err;
    } finally {
      setActionLoading(false);
      setActionType(null);
      inFlightRef.current = false;
    }
  };

  const handlePassPokemon = async () => {
    if (!session || inFlightRef.current) return;
    inFlightRef.current = true;
    setActionLoading(true);
    setActionType('skip');
    setActionError(null);
    try {
      const nextId = getNextLocalSurprisePokemonId(session, { ignoreCurrent: true });
      if (!nextId) {
        throw new Error('No eligible replacement Pokémon remain in the pool.');
      }
      const nextPokemon = await fetchSinglePokemonForLocalReveal(nextId);
      playSound('skip', { forceGesture: true });
      setSession((prev) =>
        skipLocalSurprisePick(prev, {
          playerId: prev.activePlayerId,
          nextRevealPokemonRaw: nextPokemon,
        })
      );
      setSkipStatusMessage('Pokémon skipped — new Pokémon drawn');
      if (skipTimerRef.current) clearTimeout(skipTimerRef.current);
      skipTimerRef.current = setTimeout(() => setSkipStatusMessage(null), 3500);
    } catch (err) {
      playSound('error', { forceGesture: true });
      setActionError(err.message || 'Unable to skip Pokémon.');
      throw err;
    } finally {
      setActionLoading(false);
      setActionType(null);
      inFlightRef.current = false;
    }
  };

  const handleRestartDraft = () => {
    playSound('warning', { forceGesture: true });
    clearLocalDraftState();
    setSavedSummary(null);
    setSession(null);
    setSubView('draft');
    setHydratedTeams(null);
    setActionError(null);
  };

  const hydrateTeamsIfNeeded = useCallback(async () => {
    if (!session) return {};
    if (hydratedTeams) return hydratedTeams;
    setHydratingBattle(true);
    try {
      const uniqueIds = Array.from(
        new Set(
          session.players.flatMap((p) =>
            (session.teamsByPlayer[p.id] || []).map((slot) => Number(slot.pokemon_id))
          )
        )
      );
      const detailMap = new Map();
      await Promise.all(
        uniqueIds.map(async (pid) => {
          try {
            const full = await fetchPokemonDetail(pid);
            if (full?.id) detailMap.set(pid, full);
          } catch {
            // Fall back to existing snapshot on error
          }
        })
      );
      const nextMap = {};
      for (const p of session.players) {
        nextMap[p.id] = (session.teamsByPlayer[p.id] || []).map((slot) => ({
          ...slot,
          pokemon: detailMap.get(Number(slot.pokemon_id)) || slot.pokemon,
        }));
      }
      setHydratedTeams(nextMap);
      return nextMap;
    } finally {
      setHydratingBattle(false);
    }
  }, [session, hydratedTeams]);

  const handleStartBattleMode = async (modeChoice, opts = undefined) => {
    await hydrateTeamsIfNeeded();
    setReopenModeModal(false);
    setMatchIdx(0);
    setRrOutcomes({});
    if (modeChoice === 'auto-battle') {
      setAutoBattleSpeed(opts?.speed === 2 ? 2 : 1);
      setSubView('auto-battle');
      return;
    }
    setSubView(modeChoice === 'arena' ? 'arena' : 'classic');
  };

  const handleOpenTeamCompare = async () => {
    await hydrateTeamsIfNeeded();
    setSubView('team-compare');
  };

  const handleRematch = async () => {
    if (!session) return;
    let next = createRematchLocalDraftSession(session);
    try {
      const firstId = getNextLocalSurprisePokemonId(next);
      if (firstId) {
        const firstMon = await fetchSinglePokemonForLocalReveal(firstId);
        next = confirmLocalHandoffWithPokemon(next, firstMon);
      }
    } catch {
      // Fall back cleanly to handoff state if initial reveal fetch fails
    }
    saveLocalDraftState(next);
    setSession(next);
    setHydratedTeams(null);
    setMatchIdx(0);
    setRrOutcomes({});
    setSubView('draft');
    setActionError(null);
  };

  const activeTurn = useMemo(() => getCurrentLocalTurn(session), [session]);

  // Automatic CPU draft turns in Guest/Local vs CPU mode
  useEffect(() => {
    if (
      !session ||
      !session.vsCpu ||
      session.phase !== 'drafting' ||
      !activeTurn?.player?.isCpu ||
      !session.currentRevealPokemon ||
      inFlightRef.current
    ) {
      return undefined;
    }

    const timer = setTimeout(() => {
      if (inFlightRef.current) return;
      const decision = decideLocalCpuDraftStep(session, typeMatrix);
      if (!decision) return;
      if (decision.action === 'skip') {
        handlePassPokemon().catch(() => {});
      } else {
        handlePlaceSlot(decision.slotNumber).catch(() => {});
      }
    }, 680);

    return () => clearTimeout(timer);
  }, [
    session?.id,
    session?.vsCpu,
    session?.phase,
    session?.turnNumber,
    session?.currentRevealPokemon?.id,
    activeTurn?.player?.isCpu,
    typeMatrix,
  ]);

  const draftArenaData = useMemo(() => {
    if (!session) return null;
    const isCompleted = session.phase === 'draft_complete' || session.phase === 'results';
    const currentPlayer = activeTurn?.player || null;
    const participants = session.players.map((p, idx) => {
      const teamEntries = session.teamsByPlayer?.[p.id] || [];
      const slotsMap = new Map();
      for (const entry of teamEntries) {
        slotsMap.set(Number(entry.slot_number), entry);
      }
      return {
        id: p.id,
        member: {
          player_id: p.id,
          is_cpu: Boolean(p.isCpu),
          player_profiles: { display_name: p.name },
        },
        roleLabel: p.isCpu ? `CPU · ${(p.cpuDifficulty || session.cpuDifficulty || 'normal').toUpperCase()}` : `Player ${idx + 1}`,
        accent: LOCAL_PLAYER_ACCENTS[idx % LOCAL_PLAYER_ACCENTS.length],
        slotsMap,
        isActiveTurn: !isCompleted && session.activePlayerId === p.id,
        isSelf: !isCompleted && session.activePlayerId === p.id,
        passesUsed: Number(session.passesUsed?.[p.id] || 0),
      };
    });

    const activeParticipant = participants.find((p) => p.isActiveTurn) || null;
    const totalUsedPool =
      (session.pickedPokemonIds?.length || 0) + (session.skippedPokemonIds?.length || 0);
    const computedPoolRemaining = Math.max(0, (session.deckIds?.length || 0) - totalUsedPool);
    return {
      participants,
      activeParticipant,
      mySlotsMap: activeParticipant?.slotsMap || new Map(),
      draftSession: {
        status: isCompleted ? 'completed' : 'active',
        current_turn_number: session.turnNumber || 1,
        remaining_pool_count: activeTurn?.remainingPoolCount ?? computedPoolRemaining,
        passed_count: session.skippedHistory?.length || 0,
        max_passes_per_player: session.maxPassesPerPlayer ?? 5,
        allow_pass: session.allowPass !== false,
        battle_started: true,
        selected_roles: session.selectedRoles || [],
      },
      activePlayerName: currentPlayer?.name || session.players[0]?.name || 'Player 1',
    };
  }, [session, activeTurn]);

  const pairings = useMemo(
    () => (session ? buildRoundRobinPairings(session.players) : []),
    [session]
  );

  // SETUP SCREEN
  if (!session) {
    return (
      <div className="relative isolate min-h-dvh overflow-x-hidden bg-[#070b14] text-slate-100">
        <PokeDraftBackdrop />
        <div className="relative z-20">
          <LocalDraftSetupPanel
            initialPlayerCount={initialCount}
            initialVsCpu={isCpuParam}
            initialCpuDifficulty={parsedCpuDifficulty}
            defaultPlayerOneName={activeTrainer?.displayName || ''}
            savedSummary={savedSummary}
            onResumeSaved={handleResumeSaved}
            onClearSaved={handleClearSaved}
            onStartDraft={handleStartDraft}
            onBack={() =>
              navHistory?.goBack ? navHistory.goBack('draft-hub') : onNavigate('draft-hub')
            }
          />
        </div>
      </div>
    );
  }

  if (hydratingBattle) {
    return (
      <div className="relative isolate min-h-dvh overflow-x-hidden bg-[#070b14] text-slate-100">
        <PokeDraftBackdrop />
        <div className="relative z-20 max-w-6xl mx-auto p-12 text-center text-slate-300 flex items-center justify-center gap-2">
          <Loader2 className="w-5 h-5 animate-spin text-amber-400" /> Loading Pokédex Battle Data…
        </div>
      </div>
    );
  }

  // TEAM COMPARISON VIEW (exact shared TeamComparisonView)
  if (subView === 'team-compare') {
    const wallets = session.players.map((p, idx) => ({
      id: p.id,
      player_id: p.id,
      pokemon_count: (session.teamsByPlayer[p.id] || []).length,
      team_size: session.teamSize,
      spent_balance: 0,
      available_balance: 100,
      player_profiles: {
        display_name: p.name,
        username: `P${idx + 1}`,
      },
    }));
    const walletsByPlayer = new Map(wallets.map((w) => [w.player_id, w]));
    const teamsByPlayer = new Map(
      session.players.map((p) => [
        p.id,
        (hydratedTeams?.[p.id] || session.teamsByPlayer[p.id] || []),
      ])
    );
    return (
      <TeamComparisonView
        wallets={wallets}
        teamsByPlayer={teamsByPlayer}
        walletsByPlayer={walletsByPlayer}
        roomName={`One-Device (${session.playerCount}P)`}
        defaultPlayerAId={session.players[0]?.id}
        defaultPlayerBId={session.players[1]?.id}
        typeMatrix={typeMatrix}
        backLabel="Back to Draft Arena"
        onBack={() => setSubView('draft')}
        onOpenBattleArena={() => handleStartBattleMode('arena')}
        onInspectPokemon={(id) => onNavigate('detail', id)}
      />
    );
  }

  // LIVE 2.5D CANVAS AUTO-BATTLE ARENA VIEW
  if (subView === 'auto-battle' && pairings.length > 0) {
    const safeIdx = Math.min(matchIdx, pairings.length - 1);
    const [idxA, idxB] = pairings[safeIdx];
    const pA = session.players[idxA];
    const pB = session.players[idxB];
    const sourceTeams = hydratedTeams || session.teamsByPlayer;
    const teamA = (sourceTeams[pA.id] || [])
      .slice()
      .sort((a, b) => Number(a.slot_number || 0) - Number(b.slot_number || 0));
    const teamB = (sourceTeams[pB.id] || [])
      .slice()
      .sort((a, b) => Number(a.slot_number || 0) - Number(b.slot_number || 0));

    return (
      <AutoBattleArena
        teamA={teamA}
        teamB={teamB}
        player1Name={pA.name}
        player2Name={pB.name}
        selectedRoles={session.selectedRoles || []}
        initialSpeed={autoBattleSpeed}
        sourceMode="draft"
        trainerHandle={activeTrainer?.username || activeTrainer?.displayName || 'trainer'}
        trainerLevel={Number(activeTrainer?.level || 1)}
        onReturnToSwitchMode={() => {
          setReopenModeModal(true);
          setSubView('draft');
        }}
        onMatchComplete={(res) => {
          setRrOutcomes((prev) => ({
            ...prev,
            [safeIdx]: {
              playerAId: pA.id,
              playerBId: pB.id,
              scoreA: res.p1Wins,
              scoreB: res.p2Wins,
            },
          }));
          const wonAuto = res.p1Wins > res.p2Wins;
          recordCompletedLocalDraftHistory(session, {
            winnerName: wonAuto ? pA.name : res.p2Wins > res.p1Wins ? pB.name : 'Draw',
            scoreText: `${res.p1Wins}–${res.p2Wins}`,
            didWin: wonAuto,
          });
          if (isGuest) {
            recordGuestResult({
              id: `${session.id}-autobattle-${safeIdx}-${res.p1Wins}-${res.p2Wins}`,
              mode: 'pokedraft-autobattle',
              teamSize: session.teamSize,
              playerScore: res.p1Wins,
              oppScore: res.p2Wins,
              opponentName: pB.name,
              didWin: wonAuto,
              vsCpu: Boolean(session.vsCpu),
              difficulty: session.vsCpu ? session.cpuDifficulty : null,
            });
          }
          submitMatchResult({
            mode: 'pokedraft',
            matchId: `${session.id}-autobattle-${safeIdx}`,
            isCpu: Boolean(session.vsCpu),
            isOneDevice: !session.vsCpu,
            didWin: res.p1Wins > res.p2Wins,
            isDraw: res.p1Wins === res.p2Wins,
            typesUsed: extractDistinctTeamTypes(teamA),
          });
        }}
        onNewDraft={handleRematch}
        onBack={() => setSubView('draft')}
        onExit={() => onNavigate('home')}
        onNavigate={onNavigate}
      />
    );
  }

  // CLASSIC BATTLE SIM VIEW (exact shared PokemonComparisonView)
  if (subView === 'classic' && pairings.length > 0) {
    const safeIdx = Math.min(matchIdx, pairings.length - 1);
    const [idxA, idxB] = pairings[safeIdx];
    const pA = session.players[idxA];
    const pB = session.players[idxB];
    const sourceTeams = hydratedTeams || session.teamsByPlayer;
    const teamA = toComparisonRoster(sourceTeams[pA.id] || []);
    const teamB = toComparisonRoster(sourceTeams[pB.id] || []);
    const hasNextPairing = safeIdx + 1 < pairings.length;

    return (
      <PokemonComparisonView
        resolvedTeamA={teamA}
        resolvedTeamB={teamB}
        nameA={pA.name}
        nameB={pB.name}
        battleSessionId={session.id ? `${session.id}-${safeIdx}` : undefined}
        isCpuMatch={Boolean(session.vsCpu && pB.isCpu)}
        typeMatrix={typeMatrix}
        selectedRoles={session.selectedRoles || null}
        rematchLabel="Rematch Draft"
        watchFullBattleLabel={`Watch Full ${session.teamSize}v${session.teamSize} Arena`}
        arenaBtnLabel={`${session.teamSize}v${session.teamSize} Arena`}
        roundRobinHeader={
          pairings.length > 1 ? (
            <RoundRobinTournamentBar
              players={session.players}
              pairings={pairings}
              matchIdx={safeIdx}
              outcomes={rrOutcomes}
              onSelectMatch={(i) => setMatchIdx(i)}
            />
          ) : null
        }
        extraCompleteActions={
          hasNextPairing ? (
            <button
              type="button"
              onClick={() => setMatchIdx((prev) => Math.min(pairings.length - 1, prev + 1))}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-black text-xs uppercase tracking-wider cursor-pointer"
            >
              Next Tournament Match ({safeIdx + 2}/{pairings.length}) ▶
            </button>
          ) : null
        }
        onMatchComplete={({ score }) => {
          setRrOutcomes((prev) => ({
            ...prev,
            [safeIdx]: {
              playerAId: pA.id,
              playerBId: pB.id,
              scoreA: score.A,
              scoreB: score.B,
            },
          }));
          const wonClassic = score.A > score.B;
          recordCompletedLocalDraftHistory(session, {
            winnerName: wonClassic ? pA.name : score.B > score.A ? pB.name : 'Draw',
            scoreText: `${score.A}–${score.B}`,
            didWin: wonClassic,
          });
          if (isGuest) {
            recordGuestResult({
              id: `${session.id}-classic-${safeIdx}-${score.A}-${score.B}`,
              mode: 'pokedraft-classic',
              teamSize: session.teamSize,
              playerScore: score.A,
              oppScore: score.B,
              opponentName: pB.name,
              didWin: wonClassic,
              vsCpu: Boolean(session.vsCpu),
              difficulty: session.vsCpu ? session.cpuDifficulty : null,
            });
          }
          submitMatchResult({
            mode: 'classic_battle',
            matchId: `${session.id}-classic-${safeIdx}`,
            isCpu: Boolean(session.vsCpu),
            isOneDevice: !session.vsCpu,
            didWin: score.A > score.B,
            isDraw: score.A === score.B,
            typesUsed: extractDistinctTeamTypes(sourceTeams[pA.id] || []),
          });
        }}
        onWatchFullBattle={() => setSubView('arena')}
        onReturnToSwitchMode={() => {
          setReopenModeModal(true);
          setSubView('draft');
        }}
        onRematch={handleRematch}
        onBackToDraft={() => {
          setReopenModeModal(true);
          setSubView('draft');
        }}
        onExit={() => onNavigate('draft-hub')}
      />
    );
  }

  // WATCH IN THE ARENA VIEW (exact shared BattlePreparationPage -> PokemonBattleArena -> BattleResultsPage)
  if (subView === 'arena' && pairings.length > 0) {
    const safeIdx = Math.min(matchIdx, pairings.length - 1);
    const [idxA, idxB] = pairings[safeIdx];
    const pA = session.players[idxA];
    const pB = session.players[idxB];
    const sourceTeams = hydratedTeams || session.teamsByPlayer;
    const hasNextPairing = safeIdx + 1 < pairings.length;

    return (
      <LocalInteractiveArenaStage
        playerA={pA}
        playerB={pB}
        teamAEntries={sourceTeams[pA.id] || []}
        teamBEntries={sourceTeams[pB.id] || []}
        matchKey={`${session.id}-rr-${safeIdx}`}
        vsCpu={Boolean(session.vsCpu && pB.isCpu)}
        cpuDifficulty={session.cpuDifficulty || 'normal'}
        typeMatrix={typeMatrix}
        roundRobinHeader={
          pairings.length > 1 ? (
            <RoundRobinTournamentBar
              players={session.players}
              pairings={pairings}
              matchIdx={safeIdx}
              outcomes={rrOutcomes}
              onSelectMatch={(i) => setMatchIdx(i)}
            />
          ) : null
        }
        extraResultActions={
          hasNextPairing ? (
            <button
              type="button"
              onClick={() => setMatchIdx((prev) => Math.min(pairings.length - 1, prev + 1))}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-extrabold text-xs cursor-pointer"
            >
              Next Tournament Match ({safeIdx + 2}/{pairings.length}) ▶
            </button>
          ) : null
        }
        onMatchComplete={(outcome) => {
          setRrOutcomes((prev) => ({ ...prev, [safeIdx]: outcome }));
          const wonArena = outcome.scoreA > outcome.scoreB;
          recordCompletedLocalDraftHistory(session, {
            winnerName: wonArena ? pA.name : outcome.scoreB > outcome.scoreA ? pB.name : 'Draw',
            scoreText: `${outcome.scoreA}–${outcome.scoreB}`,
            didWin: wonArena,
          });
          if (isGuest) {
            recordGuestResult({
              id: `${session.id}-arena-${safeIdx}`,
              mode: 'pokedraft-arena',
              teamSize: session.teamSize,
              playerScore: outcome.scoreA,
              oppScore: outcome.scoreB,
              opponentName: pB.name,
              didWin: wonArena,
              vsCpu: Boolean(session.vsCpu),
              difficulty: session.vsCpu ? session.cpuDifficulty : null,
            });
          }
          submitMatchResult({
            mode: 'pokedraft',
            matchId: `${session.id}-arena-${safeIdx}`,
            isCpu: Boolean(session.vsCpu),
            isOneDevice: !session.vsCpu,
            didWin: outcome.scoreA > outcome.scoreB,
            isDraw: outcome.scoreA === outcome.scoreB,
            typesUsed: extractDistinctTeamTypes(sourceTeams[pA.id] || []),
          });
        }}
        onRematch={handleRematch}
        onBackToDraft={() => {
          setReopenModeModal(true);
          setSubView('draft');
        }}
        onCompareTeams={() => setSubView('team-compare')}
        onExit={() => onNavigate('draft-hub')}
      />
    );
  }

  // DRAFT ARENA & COMPLETION VIEW (Shared-screen Normal PokéDraft layout — zero privacy handoff)
  const totalRequiredPicks = session.playerCount * session.teamSize;
  const completedPicksCount = session.pickedPokemonIds?.length || 0;
  const localProgress = {
    roundNumber: activeTurn?.roundNumber ?? session.teamSize,
    pickNumber: activeTurn?.pickNumber ?? totalRequiredPicks,
    totalPicks: totalRequiredPicks,
    completedPicksCount,
    remainingPicksCount: Math.max(0, totalRequiredPicks - completedPicksCount),
    progressPct:
      totalRequiredPicks > 0 ? Math.round((completedPicksCount / totalRequiredPicks) * 100) : 100,
  };

  return (
    <DraftArenaView
      mode="local"
      participants={draftArenaData?.participants || []}
      draftSession={draftArenaData?.draftSession}
      teamSize={session.teamSize}
      selectedRoles={session.selectedRoles || []}
      typeMatrix={typeMatrix}
      activePlayerName={draftArenaData?.activePlayerName || 'Player 1'}
      isCpuTurn={Boolean(activeTurn?.player?.isCpu)}
      isMyTurn={session.phase === 'drafting' && !activeTurn?.player?.isCpu}
      mySlotsMap={draftArenaData?.mySlotsMap || new Map()}
      privatePokemon={session.currentRevealPokemon}
      canPass={Boolean(activeTurn?.canSkip)}
      passesRemaining={activeTurn?.passesRemaining ?? 0}
      passed={session.skippedHistory || []}
      actionLoading={actionLoading}
      actionType={actionType}
      skipStatusMessage={skipStatusMessage}
      error={actionError}
      clearError={() => setActionError(null)}
      canStartBattle={true}
      localProgress={localProgress}
      onPlaceSlot={handlePlaceSlot}
      onPassPokemon={handlePassPokemon}
      onStartBattleMode={handleStartBattleMode}
      onOpenTeamCompare={handleOpenTeamCompare}
      onInspectPokemon={(id) => onNavigate('detail', id)}
      onRestartDraft={handleRestartDraft}
      onGiveUp={handleGiveUpLocal}
      forfeitResult={
        session.phase === 'forfeited'
          ? {
              forfeitedByPlayerId: session.forfeitedByPlayerId,
              winnerPlayerId: session.winnerPlayerId,
              winnerName: session.winnerName,
              didSelfForfeit: session.vsCpu
                ? session.forfeitedByPlayerId === session.players?.[0]?.id
                : false,
            }
          : null
      }
      onReturnToLobby={() => onNavigate('draft-hub')}
      initialWatchModalOpen={reopenModeModal}
      onBack={() =>
        navHistory?.goBack ? navHistory.goBack('draft-hub') : onNavigate('draft-hub')
      }
      onExit={() => onNavigate('draft-hub')}
    />
  );
}
