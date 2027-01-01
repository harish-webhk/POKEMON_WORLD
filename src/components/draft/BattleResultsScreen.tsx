import React, { useEffect, useRef } from 'react';
import {
  ArrowLeft,
  Crown,
  MessageSquare,
  Play,
  RotateCcw,
  Settings,
  Swords,
  Trophy,
  User,
  Users,
  X,
} from 'lucide-react';
import BackButton from '../BackButton.jsx';
import { useBattleBgmLock } from '../../context/AudioContext.tsx';
import { playSfx } from '../../lib/audioEngine.ts';
import { playSound } from '../../services/soundManager.js';

export interface AutoBattleRoundRecord {
  roundIndex: number;
  roleLabel: string;
  p1Id: number;
  p1Name: string;
  p1Artwork: string;
  p1HpPct: number;
  p2Id: number;
  p2Name: string;
  p2Artwork: string;
  p2HpPct: number;
  winner: 'p1' | 'p2' | 'draw';
  scoreAfterP1: number;
  scoreAfterP2: number;
  mvpMove: string;
  mvpFighter: string;
  mvpDamage: number;
}

export interface AutoBattleResultsData {
  player1Name: string;
  player2Name: string;
  p1Wins: number;
  p2Wins: number;
  rounds: AutoBattleRoundRecord[];
  playOfMatch: {
    fighter: string;
    move: string;
    damage: number;
  } | null;
  finishingMoveName?: string | null;
  finishingMoveType?: string | null;
  lastDefeatedName?: string | null;
  mvp?: {
    fighter: string;
    move: string;
    damage: number;
  } | null;
  calloutBadge?: string | null;
}

export default function BattleResultsScreen({
  results,
  sourceMode = 'draft',
  trainerHandle = 'trainer',
  trainerLevel = 1,
  returnLabel,
  onReturnToSwitchMode,
  onReplayAll,
  onReplayRound,
  onNewDraft,
  onBack,
  onExit,
  onNavigate,
}: {
  results: AutoBattleResultsData;
  sourceMode?: 'draft' | 'auction';
  trainerHandle?: string;
  trainerLevel?: number;
  returnLabel?: string;
  onReturnToSwitchMode?: () => void;
  onReplayAll: () => void;
  onReplayRound?: (roundIndex: number) => void;
  onNewDraft: () => void;
  onBack?: () => void;
  onExit?: () => void;
  onNavigate?: (route: string, param?: any) => void;
}) {
  const confettiFiredRef = useRef(false);

  // Keep all looping BGM suppressed on Draft/Auction Match Results (one-shot SFX sting only)
  useBattleBgmLock(true, 'auto-battle-results');

  const stingFiredRef = useRef(false);
  const rewardCoinsFiredRef = useRef(false);
  useEffect(() => {
    const p1Won = results.p1Wins >= results.p2Wins;
    if (!stingFiredRef.current) {
      stingFiredRef.current = true;
      playSfx(p1Won ? 'sfx-win-sting' : 'sfx-defeat-sting', { forceGesture: true });
    }
    if (p1Won && !rewardCoinsFiredRef.current) {
      const timer = window.setTimeout(() => {
        if (!rewardCoinsFiredRef.current) {
          rewardCoinsFiredRef.current = true;
          playSfx('sfx-reward-coins', { forceGesture: true, volumeScale: 0.85 });
        }
      }, 360);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [results.p1Wins, results.p2Wins]);

  useEffect(() => {
    if (confettiFiredRef.current || typeof window === 'undefined') return;
    if (
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    confettiFiredRef.current = true;
    import('canvas-confetti')
      .then((mod) => {
        const fire = mod?.default || mod;
        if (typeof fire !== 'function') return;
        fire({
          particleCount: 85,
          spread: 76,
          origin: { y: 0.52 },
          colors: ['#F59E0B', '#FDE047', '#38BDF8', '#34D399', '#FB7185'],
        });
      })
      .catch(() => {});
  }, []);

  const isDraw = results.p1Wins === results.p2Wins;
  const p1Won = results.p1Wins > results.p2Wins;
  const headline = isDraw
    ? `DRAW ${results.p1Wins} - ${results.p2Wins}`
    : `${(p1Won ? results.player1Name : results.player2Name).toUpperCase()} WINS ${
        p1Won ? results.p1Wins : results.p2Wins
      } - ${p1Won ? results.p2Wins : results.p1Wins}`;

  const cleanHandle = String(trainerHandle || 'trainer').replace(/^@+/, '');

  return (
    <main
      data-testid="auto-battle-results-screen"
      className="relative min-h-dvh w-full flex-1 min-w-0 bg-transparent text-white overflow-x-clip pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:pb-6 flex flex-col justify-between"
    >
      <div className="relative z-10 w-full max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-8 pt-3 sm:pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] flex-1 flex flex-col justify-between gap-5">
        {/* TOP COMMAND BAR */}
        <header className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            {onBack ? (
              <button
                type="button"
                onClick={() => {
                  playSound('click', { forceGesture: true });
                  onBack();
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#0d1422]/65 backdrop-blur-md border border-white/15 hover:border-amber-400/50 px-3 py-1.5 min-h-[40px] text-xs sm:text-sm font-bold text-slate-100 flex-shrink-0 whitespace-nowrap shadow-[0_8px_24px_rgba(0,0,0,0.35)] cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5 text-cyan-300" />
                <span>{returnLabel || 'Back'}</span>
              </button>
            ) : (
              <BackButton
                fallbackRoute="draft-hub"
                label="Back"
                onNavigate={onNavigate}
                className="hidden md:inline-flex !rounded-xl !bg-[#0d1422]/65 !backdrop-blur-md !border-white/15 hover:!border-amber-400/50 !px-3 !py-1.5 !min-h-[40px] !text-xs sm:!text-sm !font-bold !text-slate-100 !flex-shrink-0 !whitespace-nowrap"
              />
            )}
            <button
              type="button"
              data-testid="results-exit-btn"
              onClick={() => {
                playSound('click', { forceGesture: true });
                if (onExit) onExit();
                else onNavigate?.('home');
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0d1422]/65 backdrop-blur-md border border-white/15 hover:border-rose-400/55 px-3 py-1.5 min-h-[40px] text-xs sm:text-sm font-bold text-slate-200 flex-shrink-0 whitespace-nowrap shadow-[0_8px_24px_rgba(0,0,0,0.35)] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Exit</span>
            </button>
          </div>

          <div className="hidden md:flex items-center gap-2 text-xs font-display font-black uppercase tracking-[0.2em] text-slate-200">
            <span className="text-amber-300">
              {sourceMode === 'auction' ? 'POKÉAUCTION' : 'POKÉDRAFT'}
            </span>
            <span className="text-slate-500">//</span>
            <span>MATCH SUMMARY</span>
          </div>

          <div className="inline-flex items-center gap-2 rounded-xl bg-[#0d1422]/65 backdrop-blur-md border border-white/15 px-3 py-1.5 min-h-[40px] shadow-[0_8px_24px_rgba(0,0,0,0.35)]">
            <User className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <span className="text-xs font-bold text-white">
              @{cleanHandle} (Lv. {trainerLevel})
            </span>
          </div>
        </header>

        {/* CENTER FROSTED-GLASS VICTORY CARD */}
        <section className="w-full max-w-4xl mx-auto my-auto">
          <div className="rounded-2xl bg-[#0d1422]/75 backdrop-blur-xl border border-amber-400/45 p-3 sm:p-8 shadow-[0_24px_72px_rgba(0,0,0,0.65),0_0_48px_rgba(251,191,36,0.16)] space-y-3.5 sm:space-y-6">
            {/* Header & Laurel Victory Banner */}
            <div className="text-center space-y-2.5">
              <div className="inline-flex items-center gap-1.5 px-4 py-1 rounded-full bg-amber-400/12 border border-amber-300/50 text-[10px] sm:text-[11px] font-black uppercase tracking-[0.18em] text-amber-200">
                <Trophy className="w-3.5 h-3.5 text-amber-300" />
                <span>
                  {results.calloutBadge ? `${results.calloutBadge} • ` : 'MATCH RESULT • '}
                  {results.rounds.length}{' '}
                  {results.rounds.length === 1 ? 'ROUND' : 'ROUNDS'} COMPLETE
                </span>
              </div>

              <h1 className="font-display text-2xl sm:text-4xl lg:text-5xl font-black uppercase tracking-tight bg-gradient-to-r from-amber-200 via-yellow-300 to-amber-400 bg-clip-text text-transparent drop-shadow-[0_4px_24px_rgba(251,191,36,0.35)]">
                {headline}
              </h1>

              {(results.finishingMoveName || results.lastDefeatedName) && (
                <div
                  data-testid="results-finishing-blow-pill"
                  className="inline-flex flex-wrap items-center justify-center gap-2 px-3.5 py-1.5 rounded-full bg-[#070c17]/75 border border-cyan-400/35 text-[11px] font-bold text-slate-200"
                >
                  {results.finishingMoveName && (
                    <span>
                      FINAL MOVE:{' '}
                      <strong className="text-amber-300 uppercase">
                        {results.finishingMoveName}
                      </strong>
                    </span>
                  )}
                  {results.lastDefeatedName && (
                    <span>
                      • K.O.:{' '}
                      <strong className="text-rose-300 uppercase">
                        {results.lastDefeatedName}
                      </strong>
                    </span>
                  )}
                </div>
              )}

              {(results.playOfMatch || results.mvp) && (
                <p className="text-xs sm:text-sm text-slate-200/95">
                  Play of the Match:{' '}
                  <strong className="text-amber-300">
                    {(results.playOfMatch || results.mvp)!.fighter}&apos;s{' '}
                    {(results.playOfMatch || results.mvp)!.move}
                  </strong>{' '}
                  dealt{' '}
                  <strong className="font-mono-num text-cyan-300">
                    {(results.playOfMatch || results.mvp)!.damage} DMG
                  </strong>
                  !
                </p>
              )}
            </div>

            {/* Round-by-Round Breakdown List */}
            <div className="space-y-2.5" data-testid="results-round-breakdown">
              {results.rounds.map((r) => (
                <div
                  key={`res-round-${r.roundIndex}`}
                  className="rounded-xl bg-[#070c17]/75 border border-white/10 hover:border-amber-400/35 px-3.5 sm:px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 transition-colors"
                >
                  <div className="flex items-center justify-between sm:justify-start gap-2.5 min-w-0">
                    <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 whitespace-nowrap shrink-0">
                      ROUND {r.roundIndex + 1} • {r.roleLabel}
                    </span>
                    {onReplayRound && (
                      <button
                        type="button"
                        onClick={() => {
                          playSound('click', { forceGesture: true });
                          onReplayRound(r.roundIndex);
                        }}
                        title={`Replay Round ${r.roundIndex + 1}`}
                        className="sm:hidden inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/5 border border-white/15 text-[10px] font-bold text-amber-200 cursor-pointer"
                      >
                        <Play className="w-2.5 h-2.5 fill-current" /> Replay
                      </button>
                    )}
                  </div>

                  {/* Fighters VS Strip */}
                  <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-3 flex-1">
                    <div className="inline-flex items-center gap-1.5">
                      <img
                        src={r.p1Artwork}
                        alt={r.p1Name}
                        className="w-7 h-7 object-contain"
                      />
                      <span className="text-xs font-bold text-white">{r.p1Name}</span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase ${
                          r.winner === 'p1'
                            ? 'bg-emerald-500/20 border border-emerald-400/50 text-emerald-300'
                            : 'bg-rose-500/20 border border-rose-400/45 text-rose-300'
                        }`}
                      >
                        {r.winner === 'p1' ? (
                          <span className="inline-flex items-center gap-0.5">
                            <Crown className="w-2.5 h-2.5" /> WIN ({r.p1HpPct}%)
                          </span>
                        ) : (
                          'K.O.'
                        )}
                      </span>
                    </div>

                    <span className="text-[10px] font-black text-slate-500">VS</span>

                    <div className="inline-flex items-center gap-1.5">
                      <img
                        src={r.p2Artwork}
                        alt={r.p2Name}
                        className="w-7 h-7 object-contain"
                      />
                      <span className="text-xs font-bold text-white">{r.p2Name}</span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase ${
                          r.winner === 'p2'
                            ? 'bg-emerald-500/20 border border-emerald-400/50 text-emerald-300'
                            : 'bg-rose-500/20 border border-rose-400/45 text-rose-300'
                        }`}
                      >
                        {r.winner === 'p2' ? (
                          <span className="inline-flex items-center gap-0.5">
                            <Crown className="w-2.5 h-2.5" /> WIN ({r.p2HpPct}%)
                          </span>
                        ) : (
                          'K.O.'
                        )}
                      </span>
                    </div>
                  </div>

                  {/* Running Score + MVP Move + Replay */}
                  <div className="flex items-center justify-between sm:justify-end gap-3 text-[11px] shrink-0">
                    <span className="font-mono-num font-black text-white">
                      {r.scoreAfterP1} - {r.scoreAfterP2}
                    </span>
                    <span className="text-slate-300">
                      MVP: <strong className="text-amber-200">{r.mvpMove}</strong>
                    </span>
                    {onReplayRound && (
                      <button
                        type="button"
                        onClick={() => {
                          playSound('click', { forceGesture: true });
                          onReplayRound(r.roundIndex);
                        }}
                        className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/5 hover:bg-amber-400/20 border border-white/15 hover:border-amber-400/50 text-[10px] font-bold text-amber-200 transition-colors cursor-pointer"
                      >
                        <Play className="w-2.5 h-2.5 fill-current" /> Replay
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Action Buttons (min-h-[46px] touch-safe) */}
            <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center justify-center gap-3 pt-2">
              {onReturnToSwitchMode && (
                <button
                  type="button"
                  data-testid="results-switch-mode-btn"
                  onClick={() => {
                    playSound('navigate', { forceGesture: true });
                    onReturnToSwitchMode();
                  }}
                  className="min-h-[46px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-violet-500 via-indigo-500 to-cyan-500 hover:brightness-110 text-white font-display text-xs sm:text-sm font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 shadow-[0_0_24px_rgba(99,102,241,0.4)] cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>
                    {sourceMode === 'auction'
                      ? 'RETURN TO AUCTION & SWITCH MODE'
                      : 'RETURN TO DRAFT & SWITCH MODE'}
                  </span>
                </button>
              )}

              <button
                type="button"
                data-testid="results-replay-rounds-btn"
                onClick={() => {
                  playSound('click', { forceGesture: true });
                  onReplayAll();
                }}
                className="min-h-[46px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-300 via-amber-400 to-yellow-400 hover:brightness-110 text-slate-950 font-display text-xs sm:text-sm font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 shadow-[0_0_22px_rgba(251,191,36,0.38)] cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>REPLAY ROUNDS</span>
              </button>

              <button
                type="button"
                data-testid="results-new-draft-btn"
                onClick={() => {
                  playSound('navigate', { forceGesture: true });
                  onNewDraft();
                }}
                className="min-h-[46px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan-400 via-sky-400 to-amber-400 hover:brightness-110 text-slate-950 font-display text-xs sm:text-sm font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 shadow-[0_0_22px_rgba(56,189,248,0.3)] cursor-pointer"
              >
                <Swords className="w-4 h-4" />
                <span>{sourceMode === 'auction' ? 'NEW AUCTION' : 'NEW DRAFT'}</span>
              </button>

              <button
                type="button"
                data-testid="results-back-hub-btn"
                onClick={() => {
                  playSound('navigate', { forceGesture: true });
                  if (onExit) onExit();
                  else onNavigate?.('home');
                }}
                className="min-h-[46px] px-5 py-2.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] border border-white/20 text-white font-display text-xs sm:text-sm font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>BACK TO HUB</span>
              </button>
            </div>
          </div>
        </section>

        {/* SIMPLIFIED 2-PILL FROSTED BOTTOM DOCK */}
        <footer className="w-full max-w-2xl mx-auto pt-1 pb-[env(safe-area-inset-bottom)]">
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap sm:items-center sm:justify-center gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate?.('community')}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-cyan-500/15 border border-cyan-400/45 text-cyan-200 hover:bg-cyan-500/25 px-5 min-h-[44px] text-xs font-bold uppercase tracking-wider shadow-[0_0_16px_rgba(34,211,238,0.18)] transition-colors cursor-pointer"
            >
              <Users className="w-4 h-4 text-cyan-300 shrink-0" />
              <span className="truncate">FRIENDS HUB</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate?.('home')}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#0d1422]/70 backdrop-blur-md border border-amber-400/40 text-amber-300 hover:bg-amber-400/15 px-5 min-h-[44px] text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer"
            >
              <Settings className="w-4 h-4 text-amber-300 shrink-0" />
              <span className="truncate">SETTINGS</span>
            </button>
          </div>
        </footer>
      </div>
    </main>
  );
}
