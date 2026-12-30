import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Coins,
  Crown,
  FastForward,
  History,
  Loader2,
  RotateCcw,
  Shield,
  Sparkles,
  Swords,
  Trophy,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { TYPE_STYLES } from '../../data/pokemonMeta.js';
import { useAuth } from '../../hooks/useAuth.jsx';
import { usePokemonStorage } from '../../hooks/usePokemonStorage.jsx';
import { useProgression } from '../../hooks/useProgression.jsx';
import { extractDistinctTeamTypes } from '../../progression/xpEngine.js';
import { playMoveTypeSound, playSound } from '../../services/soundManager.js';
import {
  fetchCommunityFeaturedSquads,
  loadSquadChallengeHistory,
  recordSquadChallengeResult,
} from '../../services/squadChallengeService.js';
import {
  BOSS_SQUAD_PRESETS,
  simulateSquadVsSquadMatch,
} from '../../squad/squadBattleEngine.js';
import { SQUAD_CHALLENGE_ARENAS } from '../../squad/squadChallenge3DHandoff.ts';

function HpBar({ currentHp, maxHp, side = 'player' }) {
  const pct = maxHp > 0 ? Math.max(0, Math.min(100, Math.round((currentHp / maxHp) * 100))) : 0;
  const barColor =
    pct > 50
      ? side === 'player'
        ? 'from-cyan-400 to-emerald-400'
        : 'from-rose-400 to-amber-400'
      : pct > 22
        ? 'from-amber-400 to-orange-400'
        : 'from-rose-500 to-red-600';

  return (
    <div className="space-y-1 w-full">
      <div className="flex items-center justify-between text-[10px] font-mono-num font-bold">
        <span className="text-slate-400">HP</span>
        <span className="text-white">
          {currentHp} / {maxHp}
        </span>
      </div>
      <div className="h-2.5 w-full rounded-full bg-slate-900 border border-slate-700/80 overflow-hidden">
        <div
          className={`h-full rounded-full bg-gradient-to-r ${barColor} transition-all duration-300`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export default function SquadVsSquadModal(props) {
  if (!props.open) return null;
  return <SquadVsSquadModalContent {...props} />;
}

function SquadVsSquadModalContent({
  open = false,
  onClose,
  initialOpponent = null,
  launchMode = '2d',
  onLaunch3DChallenge = null,
}) {
  const { user, isRegistered, activeTrainer } = useAuth();
  const { activeSquad, squadPower, adjustPokeCoins } = usePokemonStorage();
  const { submitMatchResult } = useProgression();

  const [tab, setTab] = useState(launchMode === 'arena-3d' ? 'trainers' : 'bosses'); // 'bosses' | 'trainers' | 'history'
  const [selectedArenaKey, setSelectedArenaKey] = useState('grass');
  const [communitySquads, setCommunitySquads] = useState([]);
  const [loadingCommunity, setLoadingCommunity] = useState(false);
  const [historyRows, setHistoryRows] = useState([]);

  // Active battle state
  const [selectedOpponent, setSelectedOpponent] = useState(null);
  const [matchResult, setMatchResult] = useState(null);
  const [visibleTurnIdx, setVisibleTurnIdx] = useState(0);
  const [speedMult, setSpeedMult] = useState(1); // 1 | 2
  const [battleFinished, setBattleFinished] = useState(false);
  const settledMatchKeyRef = useRef(null);

  const playerName = activeTrainer?.displayName || 'Your Squad';

  // Load community squads and recent history whenever modal opens
  useEffect(() => {
    if (!open) return;
    setLoadingCommunity(true);
    fetchCommunityFeaturedSquads(12)
      .then((res) => {
        const filtered = (res?.squads || []).filter((s) => s.trainerId !== user?.id);
        setCommunitySquads(filtered);
      })
      .finally(() => setLoadingCommunity(false));

    loadSquadChallengeHistory({ userId: user?.id, isRegistered, limit: 15 }).then((rows) => {
      setHistoryRows(rows || []);
    });
  }, [open, user?.id, isRegistered]);

  const startBattleWithOpponent = useCallback(
    (opponent) => {
      if (!opponent || !activeSquad || activeSquad.length === 0) return;
      if (launchMode === 'arena-3d' && typeof onLaunch3DChallenge === 'function') {
        onLaunch3DChallenge(opponent, selectedArenaKey);
        return;
      }
      playSound('battleStart', { forceGesture: true });
      const sim = simulateSquadVsSquadMatch(activeSquad, opponent.squad || [], {
        opponentName: opponent.name,
        opponentKey: opponent.key || opponent.id,
        opponentType: opponent.type || 'boss',
        rewardCoins: opponent.rewardCoins ?? null,
        rewardXp: opponent.rewardXp ?? null,
        seed: `${opponent.key || opponent.id}-${Date.now()}`,
      });
      settledMatchKeyRef.current = null;
      setSelectedOpponent(opponent);
      setMatchResult(sim);
      setVisibleTurnIdx(0);
      setBattleFinished(sim.turns.length === 0);
    },
    [activeSquad, launchMode, onLaunch3DChallenge, selectedArenaKey]
  );

  // Auto-launch if opened with a specific trainer opponent (from Public Profile or Community Hub)
  useEffect(() => {
    if (!open) {
      setSelectedOpponent(null);
      setMatchResult(null);
      setVisibleTurnIdx(0);
      setBattleFinished(false);
      return;
    }
    if (initialOpponent && activeSquad.length > 0) {
      startBattleWithOpponent(initialOpponent);
    }
  }, [open, initialOpponent]); // eslint-disable-line react-hooks/exhaustive-deps

  // Step through battle turns smoothly
  useEffect(() => {
    if (!open || !matchResult || battleFinished) return undefined;
    if (visibleTurnIdx >= matchResult.turns.length - 1) {
      setBattleFinished(true);
      return undefined;
    }
    const intervalMs = speedMult === 2 ? 260 : 620;
    const timer = window.setTimeout(() => {
      setVisibleTurnIdx((prev) => {
        const next = prev + 1;
        const turnObj = matchResult.turns[next];
        if (turnObj) {
          playMoveTypeSound(turnObj.moveType);
          if (turnObj.ko) playSound('battle.faint');
          else if (turnObj.isCrit) playSound('battle.critical');
          else if (turnObj.effectiveness >= 2) playSound('battle.super_effective');
        }
        if (next >= matchResult.turns.length - 1) {
          setBattleFinished(true);
        }
        return Math.min(next, matchResult.turns.length - 1);
      });
    }, intervalMs);
    return () => window.clearTimeout(timer);
  }, [open, matchResult, visibleTurnIdx, speedMult, battleFinished]);

  // Award PokéCoins + Trainer XP + save history exactly once when battle finishes
  useEffect(() => {
    if (!battleFinished || !matchResult || !selectedOpponent) return;
    const key = `${selectedOpponent.key || selectedOpponent.id}:${matchResult.turns.length}:${matchResult.playerRemaining}:${matchResult.opponentRemaining}`;
    if (settledMatchKeyRef.current === key) return;
    settledMatchKeyRef.current = key;

    if (matchResult.coinsEarned > 0) {
      adjustPokeCoins(matchResult.coinsEarned);
    }
    playSound(matchResult.winner === 'player' ? 'victory' : 'defeat', { forceGesture: true });

    submitMatchResult({
      mode: 'classic_battle',
      matchId: `squad-challenge:${selectedOpponent.key || selectedOpponent.id}:${Date.now()}`,
      isCpu: (selectedOpponent.type || 'boss') === 'boss',
      isOneDevice: false,
      didWin: matchResult.winner === 'player',
      isDraw: false,
      typesUsed: extractDistinctTeamTypes(
        activeSquad.map((m) => ({
          pokemon: { primary_type: m.primary_type, secondary_type: m.secondary_type },
        }))
      ),
    });

    recordSquadChallengeResult({
      userId: user?.id || null,
      isRegistered,
      opponentUserId: selectedOpponent.userId || null,
      result: matchResult,
    }).then((saved) => {
      if (saved) {
        setHistoryRows((prev) => [saved, ...prev].slice(0, 20));
      }
    });
  }, [
    battleFinished,
    matchResult,
    selectedOpponent,
    adjustPokeCoins,
    submitMatchResult,
    activeSquad,
    user?.id,
    isRegistered,
  ]);

  const currentTurn = useMemo(() => {
    if (!matchResult || matchResult.turns.length === 0) return null;
    return matchResult.turns[Math.min(visibleTurnIdx, matchResult.turns.length - 1)];
  }, [matchResult, visibleTurnIdx]);

  const visibleLog = useMemo(() => {
    if (!matchResult) return [];
    return matchResult.turns.slice(0, visibleTurnIdx + 1).reverse().slice(0, 8);
  }, [matchResult, visibleTurnIdx]);

  if (!open) return null;

  const activePlayerFighter = matchResult
    ? matchResult.playerRoster[currentTurn?.playerActiveIdx ?? 0] || matchResult.playerRoster[0]
    : null;
  const activeOppFighter = matchResult
    ? matchResult.opponentRoster[currentTurn?.opponentActiveIdx ?? 0] || matchResult.opponentRoster[0]
    : null;

  const activePlayerHp =
    currentTurn?.playerHpSnapshot?.[activePlayerFighter?.slotIndex ?? 0] ||
    (activePlayerFighter
      ? { currentHp: activePlayerFighter.maxHp, maxHp: activePlayerFighter.maxHp, fainted: false }
      : { currentHp: 0, maxHp: 100, fainted: true });
  const activeOppHp =
    currentTurn?.opponentHpSnapshot?.[activeOppFighter?.slotIndex ?? 0] ||
    (activeOppFighter
      ? { currentHp: activeOppFighter.maxHp, maxHp: activeOppFighter.maxHp, fainted: false }
      : { currentHp: 0, maxHp: 100, fainted: true });

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Squad vs. Squad Battle Challenge"
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
    >
      <div className="relative w-full max-w-5xl rounded-3xl border border-cyan-400/45 bg-[#080E1C]/98 shadow-[0_28px_90px_rgba(0,0,0,0.85),0_0_40px_rgba(34,211,238,0.16)] overflow-hidden my-auto">
        {/* Top Modal Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-800/90 bg-gradient-to-r from-[#0C1D33] via-[#0F162B] to-[#231438]">
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-400 to-rose-500 text-slate-950 flex items-center justify-center shadow-[0_0_20px_rgba(251,146,60,0.4)]">
              <Swords className="w-5 h-5" />
            </span>
            <div>
              <div className="text-[10px] font-black uppercase tracking-[0.2em] text-cyan-300">
                {launchMode === 'arena-3d'
                  ? 'REAL-TIME 6v6 · ARENA 3D SQUAD CHALLENGE'
                  : 'ACTIVE SQUAD · 6v6 COMPETITIVE SHOWDOWN'}
              </div>
              <h2 className="font-display text-lg sm:text-xl font-black text-white">
                {launchMode === 'arena-3d'
                  ? 'Choose Opponent for 3D Arena'
                  : 'Squad vs. Squad Challenge Arena'}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400/15 border border-amber-400/45 text-xs font-mono-num font-black text-amber-300">
              <Zap className="w-3.5 h-3.5" />
              Your Power: {squadPower.toLocaleString()} ({activeSquad.length}/6)
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Squad Battle Modal"
              className="p-2 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-700 text-slate-300 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-5 max-h-[82vh] overflow-y-auto space-y-5">
          {activeSquad.length === 0 ? (
            <div className="rounded-2xl border border-amber-400/40 bg-amber-500/10 p-6 text-center space-y-2">
              <div className="text-sm font-black text-amber-200">
                Your Active Squad is Empty!
              </div>
              <p className="text-xs text-slate-300">
                Add at least 1 caught Pokémon to your Active Squad before challenging Bosses or other Trainers.
              </p>
            </div>
          ) : matchResult && selectedOpponent ? (
            /* LIVE 6v6 BATTLE STAGE */
            <div className="space-y-4">
              {/* Top Battle Controls */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setMatchResult(null);
                    setSelectedOpponent(null);
                    setBattleFinished(false);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 hover:border-cyan-400/50 text-xs font-bold text-slate-200 cursor-pointer"
                >
                  ← Choose Opponent
                </button>

                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-[11px] font-mono-num font-bold text-cyan-300">
                    Turn {currentTurn?.turn || 1} / {Math.max(1, matchResult.turns.length)}
                  </span>
                  {!battleFinished && (
                    <>
                      <button
                        type="button"
                        onClick={() => setSpeedMult((s) => (s === 1 ? 2 : 1))}
                        className={`px-3 py-1.5 rounded-lg border text-xs font-black cursor-pointer ${
                          speedMult === 2
                            ? 'bg-cyan-400/20 border-cyan-400/60 text-cyan-200'
                            : 'bg-slate-900 border-slate-700 text-slate-300'
                        }`}
                      >
                        {speedMult}x Speed
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setVisibleTurnIdx(Math.max(0, matchResult.turns.length - 1));
                          setBattleFinished(true);
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-400/15 border border-amber-400/50 text-amber-200 text-xs font-black cursor-pointer"
                      >
                        <FastForward className="w-3.5 h-3.5" />
                        Skip to Result
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Dual Holographic Arena Stage */}
              <div className="grid grid-cols-1 md:grid-cols-11 gap-4 items-center rounded-2xl border border-slate-800 bg-gradient-to-b from-[#0C162A] via-[#091121] to-[#070C17] p-4 sm:p-5">
                {/* LEFT: Player Active Fighter */}
                <div className="md:col-span-5 rounded-2xl border border-cyan-400/40 bg-[#0B1528]/90 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-[10px] font-black uppercase tracking-wider text-cyan-300">
                        {playerName}
                      </div>
                      <div className="font-display text-base font-black text-white">
                        {activePlayerFighter?.label}
                      </div>
                    </div>
                    <div className="text-right font-mono-num">
                      <div className="text-xs font-black text-amber-300">
                        CP {activePlayerFighter?.cp?.toLocaleString()}
                      </div>
                      <div className="text-[10px] text-slate-400">Lv.{activePlayerFighter?.level}</div>
                    </div>
                  </div>

                  <div className="relative h-32 flex items-center justify-center">
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute bottom-1 w-28 h-6 rounded-full border border-cyan-400/60 bg-cyan-400/20 blur-[1px]"
                    />
                    {activePlayerFighter && (
                      <img
                        src={activePlayerFighter.artwork_url}
                        alt={activePlayerFighter.label}
                        className={`relative z-10 w-28 h-28 object-contain transition-all duration-300 ${
                          activePlayerHp.fainted
                            ? 'opacity-30 grayscale scale-90'
                            : currentTurn?.attackerSide === 'player'
                              ? 'scale-105 drop-shadow-[0_0_18px_rgba(34,211,238,0.55)]'
                              : 'drop-shadow-[0_10px_18px_rgba(0,0,0,0.65)]'
                        }`}
                      />
                    )}
                  </div>

                  <HpBar currentHp={activePlayerHp.currentHp} maxHp={activePlayerHp.maxHp} side="player" />

                  {/* 6-slot status strip */}
                  <div className="grid grid-cols-6 gap-1.5 pt-1">
                    {matchResult.playerRoster.map((mon) => {
                      const snap = currentTurn?.playerHpSnapshot?.[mon.slotIndex];
                      const fainted = snap?.fainted;
                      const isActive = mon.slotIndex === activePlayerFighter?.slotIndex;
                      return (
                        <div
                          key={mon.id}
                          title={`${mon.label} · CP ${mon.cp}`}
                          className={`rounded-lg p-1 border flex items-center justify-center ${
                            fainted
                              ? 'bg-slate-950/70 border-slate-800 opacity-35 grayscale'
                              : isActive
                                ? 'bg-cyan-500/20 border-cyan-400'
                                : 'bg-slate-900/90 border-slate-700'
                          }`}
                        >
                          <img src={mon.artwork_url} alt={mon.label} className="w-7 h-7 object-contain" />
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* CENTER: VS & Current Action Banner */}
                <div className="md:col-span-1 flex flex-col items-center justify-center gap-2 py-2">
                  <div className="w-11 h-11 rounded-full bg-gradient-to-br from-cyan-400 via-amber-400 to-rose-500 p-[2px] shadow-[0_0_24px_rgba(251,191,36,0.35)]">
                    <div className="w-full h-full rounded-full bg-[#091120] flex items-center justify-center font-display text-xs font-black text-white">
                      VS
                    </div>
                  </div>
                </div>

                {/* RIGHT: Opponent Active Fighter */}
                <div className="md:col-span-5 rounded-2xl border border-rose-400/40 bg-[#181024]/90 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-[10px] font-black uppercase tracking-wider text-rose-300">
                        {selectedOpponent.name}
                      </div>
                      <div className="font-display text-base font-black text-white">
                        {activeOppFighter?.label}
                      </div>
                    </div>
                    <div className="text-right font-mono-num">
                      <div className="text-xs font-black text-amber-300">
                        CP {activeOppFighter?.cp?.toLocaleString()}
                      </div>
                      <div className="text-[10px] text-slate-400">Lv.{activeOppFighter?.level}</div>
                    </div>
                  </div>

                  <div className="relative h-32 flex items-center justify-center">
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute bottom-1 w-28 h-6 rounded-full border border-rose-400/60 bg-rose-500/20 blur-[1px]"
                    />
                    {activeOppFighter && (
                      <img
                        src={activeOppFighter.artwork_url}
                        alt={activeOppFighter.label}
                        className={`relative z-10 w-28 h-28 object-contain transition-all duration-300 ${
                          activeOppHp.fainted
                            ? 'opacity-30 grayscale scale-90'
                            : currentTurn?.attackerSide === 'opponent'
                              ? 'scale-105 drop-shadow-[0_0_18px_rgba(244,63,94,0.55)]'
                              : 'drop-shadow-[0_10px_18px_rgba(0,0,0,0.65)]'
                        }`}
                      />
                    )}
                  </div>

                  <HpBar currentHp={activeOppHp.currentHp} maxHp={activeOppHp.maxHp} side="opponent" />

                  <div className="grid grid-cols-6 gap-1.5 pt-1">
                    {matchResult.opponentRoster.map((mon) => {
                      const snap = currentTurn?.opponentHpSnapshot?.[mon.slotIndex];
                      const fainted = snap?.fainted;
                      const isActive = mon.slotIndex === activeOppFighter?.slotIndex;
                      return (
                        <div
                          key={mon.id}
                          title={`${mon.label} · CP ${mon.cp}`}
                          className={`rounded-lg p-1 border flex items-center justify-center ${
                            fainted
                              ? 'bg-slate-950/70 border-slate-800 opacity-35 grayscale'
                              : isActive
                                ? 'bg-rose-500/20 border-rose-400'
                                : 'bg-slate-900/90 border-slate-700'
                          }`}
                        >
                          <img src={mon.artwork_url} alt={mon.label} className="w-7 h-7 object-contain" />
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Latest Strike Highlight */}
              {currentTurn && (
                <div className="rounded-xl bg-[#0D1628] border border-cyan-400/35 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="font-bold text-white">
                    <span
                      className={
                        currentTurn.attackerSide === 'player' ? 'text-cyan-300' : 'text-rose-300'
                      }
                    >
                      {currentTurn.attackerName}
                    </span>{' '}
                    used <span className="text-amber-300 font-black">{currentTurn.moveName}</span> on{' '}
                    <span className="text-white">{currentTurn.defenderName}</span>!
                  </div>
                  <div className="flex items-center gap-2 font-mono-num">
                    {currentTurn.effectiveness >= 2 && (
                      <span className="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/50 text-[10px] font-black text-emerald-300">
                        SUPER EFFECTIVE ({currentTurn.effectiveness}x)
                      </span>
                    )}
                    {currentTurn.effectiveness <= 0.5 && (
                      <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-600 text-[10px] font-bold text-slate-300">
                        RESISTED ({currentTurn.effectiveness}x)
                      </span>
                    )}
                    {currentTurn.isCrit && (
                      <span className="px-2 py-0.5 rounded bg-amber-400/20 border border-amber-400/60 text-[10px] font-black text-amber-300">
                        ★ CRIT!
                      </span>
                    )}
                    <span className="font-black text-rose-300">-{currentTurn.damage} HP</span>
                    {currentTurn.ko && (
                      <span className="px-2 py-0.5 rounded bg-rose-500/25 border border-rose-400/60 text-[10px] font-black text-rose-200">
                        KO!
                      </span>
                    )}
                  </div>
                </div>
              )}

              {/* Victory / Defeat Settlement Banner */}
              {battleFinished && (
                <div
                  data-testid="squad-battle-result-banner"
                  className={`rounded-2xl border p-5 flex flex-col sm:flex-row items-center justify-between gap-4 ${
                    matchResult.winner === 'player'
                      ? 'bg-gradient-to-r from-emerald-950/70 via-[#0E1D2F] to-amber-950/50 border-emerald-400/60 shadow-[0_0_30px_rgba(16,185,129,0.2)]'
                      : 'bg-gradient-to-r from-rose-950/65 via-[#131426] to-slate-950/80 border-rose-400/55'
                  }`}
                >
                  <div className="flex items-center gap-3.5">
                    <span
                      className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${
                        matchResult.winner === 'player'
                          ? 'bg-emerald-400 text-slate-950'
                          : 'bg-rose-500/25 text-rose-300 border border-rose-400/50'
                      }`}
                    >
                      <Trophy className="w-6 h-6" />
                    </span>
                    <div>
                      <div className="text-[10px] font-black uppercase tracking-widest text-amber-300">
                        {matchResult.winner === 'player' ? 'SQUAD VICTORY!' : 'DEFEATED — POWER UP & REMATCH'}
                      </div>
                      <h3 className="font-display text-lg sm:text-xl font-black text-white">
                        {matchResult.winner === 'player'
                          ? `You defeated ${selectedOpponent.name}! (${matchResult.playerRemaining} remaining)`
                          : `${selectedOpponent.name} won with ${matchResult.opponentRemaining} remaining`}
                      </h3>
                      <div className="flex flex-wrap items-center gap-3 mt-1 text-xs font-mono-num font-black">
                        <span className="inline-flex items-center gap-1 text-amber-300">
                          <Coins className="w-3.5 h-3.5" />+{matchResult.coinsEarned.toLocaleString()} PokéCoins
                        </span>
                        <span className="inline-flex items-center gap-1 text-cyan-300">
                          <Sparkles className="w-3.5 h-3.5" />+{matchResult.xpEarned} Trainer XP
                        </span>
                        <span className="inline-flex items-center gap-1 text-emerald-300">
                          <CheckCircle2 className="w-3.5 h-3.5" />Rewards Credited
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => startBattleWithOpponent(selectedOpponent)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black uppercase cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Rematch
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMatchResult(null);
                        setSelectedOpponent(null);
                        setBattleFinished(false);
                      }}
                      className="px-4 py-2 rounded-xl bg-slate-900 border border-slate-700 hover:border-cyan-400/50 text-xs font-bold text-white cursor-pointer"
                    >
                      Next Opponent
                    </button>
                  </div>
                </div>
              )}

              {/* Compact Combat Log */}
              <div className="rounded-xl bg-[#070C17] border border-slate-800 p-3 space-y-1.5 max-h-36 overflow-y-auto">
                <div className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                  LIVE COMBAT FEED
                </div>
                {visibleLog.map((t) => (
                  <div
                    key={t.turn}
                    className="text-[11px] text-slate-300 flex items-center justify-between gap-2"
                  >
                    <span className="truncate">
                      <span className="text-slate-500 font-mono-num mr-1.5">T{t.turn}</span>
                      <strong className={t.attackerSide === 'player' ? 'text-cyan-300' : 'text-rose-300'}>
                        {t.attackerName}
                      </strong>{' '}
                      used {t.moveName} → <strong>{t.defenderName}</strong>
                      {t.ko ? ' (FAINTED!)' : ''}
                    </span>
                    <span className="font-mono-num font-bold text-rose-300 shrink-0">-{t.damage}</span>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            /* OPPONENT SELECTOR VIEW */
            <div className="space-y-4">
              {launchMode === 'arena-3d' && (
                <div className="rounded-2xl bg-[#0d1422]/70 backdrop-blur-md border border-white/15 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[10px] font-black uppercase tracking-widest text-cyan-300">
                    3D STADIUM BIOME · TOUGH &amp; FAIR CPU
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {SQUAD_CHALLENGE_ARENAS.map((ar) => (
                      <button
                        key={ar.key}
                        type="button"
                        onClick={() => setSelectedArenaKey(ar.key)}
                        className={`px-2.5 py-1 rounded-lg border text-[10px] font-black uppercase tracking-wider cursor-pointer transition-colors ${
                          selectedArenaKey === ar.key
                            ? 'bg-amber-400/20 border-amber-300/75 text-amber-200'
                            : 'bg-white/[0.04] border-white/12 text-slate-300 hover:text-white'
                        }`}
                      >
                        {ar.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Mode Tabs */}
              <div className="flex flex-wrap items-center gap-2">
                {[
                  { id: 'bosses', label: 'Champion Boss Squads (5)', icon: Crown },
                  {
                    id: 'trainers',
                    label: `Trainer Squads (${communitySquads.length})`,
                    icon: Users,
                  },
                  {
                    id: 'history',
                    label: `Recent Battles (${historyRows.length})`,
                    icon: History,
                  },
                ].map((t) => {
                  const Icon = t.icon;
                  const active = tab === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setTab(t.id)}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-black uppercase tracking-wider cursor-pointer transition-all ${
                        active
                          ? 'bg-cyan-500/20 border-cyan-400/65 text-cyan-200 shadow-[0_0_16px_rgba(34,211,238,0.16)]'
                          : 'bg-[#0C1424] border-slate-800 text-slate-400 hover:text-white'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      {t.label}
                    </button>
                  );
                })}
              </div>

              {/* TAB 1: BOSS SQUADS */}
              {tab === 'bosses' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {BOSS_SQUAD_PRESETS.map((boss) => {
                    const favored = squadPower >= boss.squadPower * 0.92;
                    return (
                      <article
                        key={boss.id}
                        className="rounded-2xl border border-slate-800 hover:border-amber-400/55 bg-gradient-to-br from-[#0F172A] via-[#0B1222] to-[#080E1B] p-4 flex flex-col justify-between gap-3 transition-all"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <img
                              src={boss.avatarUrl}
                              alt={boss.name}
                              className="w-12 h-12 rounded-xl object-contain bg-slate-950 border border-amber-400/40 p-1 shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="text-[10px] font-black uppercase tracking-widest text-amber-300">
                                {boss.title}
                              </div>
                              <h3 className="font-display text-base font-black text-white truncate">
                                {boss.name}
                              </h3>
                              <p className="text-[11px] text-slate-400 italic truncate">
                                “{boss.quote}”
                              </p>
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <div className="font-mono-num text-xs font-black text-amber-300">
                              CP {boss.squadPower.toLocaleString()}
                            </div>
                            <span
                              className={`inline-block mt-1 px-2 py-0.5 rounded text-[9px] font-black uppercase ${
                                favored
                                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-400/40'
                                  : 'bg-rose-500/15 text-rose-300 border border-rose-400/40'
                              }`}
                            >
                              {favored ? 'Favorable' : 'Tough Fight'}
                            </span>
                          </div>
                        </div>

                        {/* 6-Pokémon Preview Strip */}
                        <div className="grid grid-cols-6 gap-1.5">
                          {boss.squad.map((m) => (
                            <div
                              key={m.id}
                              title={`${m.display_name} · Lv.${m.level} · CP ${m.cp}`}
                              className="rounded-lg bg-[#080F1E] border border-slate-800 p-1 flex flex-col items-center"
                            >
                              <img src={m.artwork_url} alt={m.display_name} className="w-8 h-8 object-contain" />
                              <span className="text-[8px] font-mono-num text-slate-400">
                                {m.cp}
                              </span>
                            </div>
                          ))}
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800/80">
                          <div className="flex items-center gap-2.5 text-[11px] font-mono-num font-bold">
                            <span className="text-amber-300">+{boss.rewardCoins} Coins</span>
                            <span className="text-cyan-300">+{boss.rewardXp} XP</span>
                          </div>
                          <button
                            type="button"
                            data-testid={`challenge-boss-${boss.id}`}
                            onClick={() =>
                              startBattleWithOpponent({
                                ...boss,
                                type: 'boss',
                              })
                            }
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 hover:brightness-110 text-slate-950 text-xs font-black uppercase tracking-wider cursor-pointer"
                          >
                            <Swords className="w-3.5 h-3.5" />
                            Battle Boss
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}

              {/* TAB 2: COMMUNITY TRAINER SQUADS */}
              {tab === 'trainers' && (
                <div className="space-y-3">
                  {loadingCommunity ? (
                    <div className="py-10 flex items-center justify-center gap-2 text-xs text-cyan-200">
                      <Loader2 className="w-4 h-4 animate-spin text-cyan-300" />
                      Loading public Trainer Active Squads...
                    </div>
                  ) : communitySquads.length === 0 ? (
                    <div className="rounded-2xl bg-[#0A1120] border border-slate-800 p-6 text-center space-y-1.5">
                      <Shield className="w-7 h-7 text-slate-500 mx-auto" />
                      <div className="text-xs font-bold text-slate-200">
                        No other Trainer Squads listed yet
                      </div>
                      <p className="text-[11px] text-slate-400">
                        Run migration 046 in Supabase or challenge any of the 5 Champion Boss Squads while other trainers assemble their teams!
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                      {communitySquads.map((entry) => (
                        <article
                          key={entry.trainerId}
                          className="rounded-2xl border border-cyan-400/30 bg-[#0C1426] p-4 space-y-3"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-xs font-black text-white truncate">
                                {entry.displayName}{' '}
                                {entry.username && (
                                  <span className="text-cyan-300 font-bold">@{entry.username}</span>
                                )}
                              </div>
                              <div className="text-[10px] text-slate-400">
                                LV. {entry.level} · {entry.squadCount}/6 Active Squad
                              </div>
                            </div>
                            <span className="font-mono-num text-xs font-black text-amber-300">
                              CP {entry.squadPower.toLocaleString()}
                            </span>
                          </div>

                          <div className="grid grid-cols-6 gap-1.5">
                            {entry.squad.map((m, idx) => (
                              <div
                                key={m.id || idx}
                                className="rounded-lg bg-[#080F1E] border border-slate-800 p-1 flex flex-col items-center"
                              >
                                <img src={m.artwork_url} alt={m.display_name} className="w-8 h-8 object-contain" />
                                <span className="text-[8px] font-mono-num text-slate-400">{m.cp}</span>
                              </div>
                            ))}
                          </div>

                          <div className="flex justify-end">
                            <button
                              type="button"
                              onClick={() =>
                                startBattleWithOpponent({
                                  id: entry.trainerId,
                                  key: `trainer:${entry.trainerId}`,
                                  userId: entry.trainerId,
                                  name: entry.username ? `@${entry.username}` : entry.displayName,
                                  type: 'trainer',
                                  squad: entry.squad,
                                  squadPower: entry.squadPower,
                                })
                              }
                              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-xs font-black uppercase tracking-wider cursor-pointer"
                            >
                              <Swords className="w-3.5 h-3.5" />
                              Challenge Squad
                            </button>
                          </div>
                        </article>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 3: RECENT CHALLENGE HISTORY */}
              {tab === 'history' && (
                <div className="space-y-2">
                  {historyRows.length === 0 ? (
                    <div className="rounded-2xl bg-[#0A1120] border border-slate-800 p-6 text-center text-xs text-slate-400">
                      No Squad vs. Squad battles recorded yet. Challenge a Champion Boss or Trainer Squad to earn PokéCoins and XP!
                    </div>
                  ) : (
                    historyRows.map((row) => (
                      <div
                        key={row.id}
                        className="rounded-xl bg-[#0C1426] border border-slate-800 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <div className="flex items-center gap-2.5">
                          <span
                            className={`px-2 py-0.5 rounded font-black text-[10px] uppercase ${
                              row.winner === 'player'
                                ? 'bg-emerald-500/20 border border-emerald-400/50 text-emerald-300'
                                : 'bg-rose-500/20 border border-rose-400/50 text-rose-300'
                            }`}
                          >
                            {row.winner === 'player' ? 'WIN' : 'LOSS'}
                          </span>
                          <span className="font-bold text-white">vs {row.opponent_name}</span>
                          <span className="text-[11px] text-slate-400 font-mono-num">
                            (CP {Number(row.player_squad_power || 0).toLocaleString()} vs{' '}
                            {Number(row.opponent_squad_power || 0).toLocaleString()})
                          </span>
                        </div>
                        <div className="flex items-center gap-3 font-mono-num text-[11px] font-bold">
                          <span className="text-amber-300">+{row.coins_earned} Coins</span>
                          <span className="text-cyan-300">+{row.xp_earned} XP</span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
