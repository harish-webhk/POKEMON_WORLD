import { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bot,
  CheckCircle2,
  Coins,
  Globe2,
  Percent,
  ShieldAlert,
  Sparkles,
  Trophy,
  XCircle,
  Zap,
} from 'lucide-react';
import {
  CPU_DIFFICULTY_PROFILES,
  POKEGRID_BATTLE_MODES,
} from '../../pokegrid/pokegridBattleEngine.js';

export default function PokeGridPostMatchScreen({
  summary,
  onPlayNextRound,
  onStartCpuMatch,
  onOpenOnlineLobby,
  onBackToPokeGrid,
  onInspectSolutions,
}) {
  const [showCpuDifficulty, setShowCpuDifficulty] = useState(false);
  const [selectedCpuDiff, setSelectedCpuDiff] = useState(summary?.cpuDifficulty || 'normal');

  if (!summary) return null;

  const isVictory = summary.outcome === 'victory';
  const isDraw = summary.outcome === 'draw';
  const nextModeCfg = summary.nextProgressionModeId
    ? POKEGRID_BATTLE_MODES[summary.nextProgressionModeId]
    : null;

  const hasOpponent = summary.opponentType === 'cpu' || summary.opponentType === 'online';

  return (
    <section
      aria-label="PokéGrid Post-Match Results"
      data-testid="pokegrid-post-match-screen"
      className="space-y-5"
    >
      {/* TOP: Match Completed + Victory / Defeat / Draw Hero */}
      <div
        className={`relative rounded-3xl border p-6 sm:p-8 text-center overflow-hidden shadow-[0_24px_60px_rgba(0,0,0,0.55)] ${
          isVictory
            ? 'border-emerald-400/60 bg-gradient-to-b from-emerald-950/55 via-[#0C182B]/95 to-[#08101E]/98'
            : isDraw
              ? 'border-amber-400/55 bg-gradient-to-b from-amber-950/45 via-[#0E1629]/95 to-[#08101E]/98'
              : 'border-rose-500/55 bg-gradient-to-b from-rose-950/45 via-[#111327]/95 to-[#08101E]/98'
        }`}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-96 h-64 rounded-full blur-3xl opacity-35"
          style={{
            background: isVictory
              ? 'radial-gradient(circle, rgba(16,185,129,0.7), transparent 70%)'
              : isDraw
                ? 'radial-gradient(circle, rgba(251,191,36,0.6), transparent 70%)'
                : 'radial-gradient(circle, rgba(244,63,94,0.6), transparent 70%)',
          }}
        />

        <div className="relative z-10 space-y-3">
          <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-slate-950/80 border border-slate-700/80 text-[11px] font-black uppercase tracking-[0.2em] text-cyan-200">
            <span>MATCH COMPLETED</span>
            <span className="text-slate-600">•</span>
            <span>{summary.modeTitle}</span>
            <span className="text-slate-600">•</span>
            <span>
              Round {summary.roundsCompleted} / {summary.totalRounds}
            </span>
          </div>

          <div className="flex items-center justify-center gap-3">
            {isVictory ? (
              <Trophy className="w-9 h-9 text-amber-300 drop-shadow-[0_0_16px_rgba(251,191,36,0.6)]" />
            ) : isDraw ? (
              <Sparkles className="w-9 h-9 text-amber-300" />
            ) : (
              <ShieldAlert className="w-9 h-9 text-rose-400" />
            )}
            <h2
              className={`font-display text-3xl sm:text-5xl font-black uppercase tracking-tight ${
                isVictory
                  ? 'text-emerald-300'
                  : isDraw
                    ? 'text-amber-200'
                    : 'text-rose-300'
              }`}
            >
              {isVictory ? 'VICTORY' : isDraw ? 'DRAW' : 'DEFEAT'}
            </h2>
          </div>

          <p className="text-xs sm:text-sm text-slate-300 max-w-xl mx-auto">
            {summary.progressionCompleted
              ? 'Progression Complete! You have conquered both Normal Battle and the 3-round Long Battle series.'
              : nextModeCfg
                ? `${summary.modeTitle} complete! Ready to advance to ${nextModeCfg.title} (${nextModeCfg.roundsCount} rounds, ${nextModeCfg.totalCells} cells).`
                : hasOpponent
                  ? `Finished ${summary.modeTitle} against ${summary.opponentSummary?.name || 'Opponent'}.`
                  : `${summary.modeTitle} results locked in and saved.`}
          </p>
        </div>
      </div>

      {/* MIDDLE: Final Score, Match Statistics & Head-to-Head Comparison */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="rounded-2xl border border-cyan-400/45 bg-[#0C1527]/95 p-4 text-center">
          <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
            Final Score
          </div>
          <div className="font-mono-num text-2xl font-black text-cyan-200 mt-1">
            {Number(summary.finalScore || 0).toLocaleString()}
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">
            Avg Rarity {summary.avgRarityScore}
          </div>
        </div>

        <div className="rounded-2xl border border-emerald-400/40 bg-[#0C1527]/95 p-4 text-center">
          <div className="text-[10px] font-black uppercase tracking-wider text-slate-400 inline-flex items-center gap-1">
            <CheckCircle2 className="w-3 h-3 text-emerald-400" />
            Correct
          </div>
          <div className="font-mono-num text-2xl font-black text-emerald-300 mt-1">
            {summary.correctAnswers}
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">
            of {summary.totalRounds * 9} cells
          </div>
        </div>

        <div className="rounded-2xl border border-rose-400/35 bg-[#0C1527]/95 p-4 text-center">
          <div className="text-[10px] font-black uppercase tracking-wider text-slate-400 inline-flex items-center gap-1">
            <XCircle className="w-3 h-3 text-rose-400" />
            Incorrect
          </div>
          <div className="font-mono-num text-2xl font-black text-rose-300 mt-1">
            {summary.incorrectAnswers}
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">
            Strikes used
          </div>
        </div>

        <div className="rounded-2xl border border-violet-400/40 bg-[#0C1527]/95 p-4 text-center">
          <div className="text-[10px] font-black uppercase tracking-wider text-slate-400 inline-flex items-center gap-1">
            <Percent className="w-3 h-3 text-violet-300" />
            Accuracy
          </div>
          <div className="font-mono-num text-2xl font-black text-violet-200 mt-1">
            {summary.accuracyPct}%
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">
            {summary.totalAttempts} guesses
          </div>
        </div>

        <div className="rounded-2xl border border-amber-400/40 bg-[#0C1527]/95 p-4 text-center">
          <div className="text-[10px] font-black uppercase tracking-wider text-slate-400 inline-flex items-center gap-1">
            <Zap className="w-3 h-3 text-amber-300" />
            XP Earned
          </div>
          <div className="font-mono-num text-2xl font-black text-amber-300 mt-1">
            +{summary.xpEarned}
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">
            Trainer XP
          </div>
        </div>

        <div className="rounded-2xl border border-amber-400/40 bg-[#0C1527]/95 p-4 text-center">
          <div className="text-[10px] font-black uppercase tracking-wider text-slate-400 inline-flex items-center gap-1">
            <Coins className="w-3 h-3 text-amber-400" />
            PokéCoins
          </div>
          <div className="font-mono-num text-2xl font-black text-amber-200 mt-1">
            +{summary.pokecoinsEarned}
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">
            Wallet synced
          </div>
        </div>
      </div>

      {/* Head-to-Head Opponent Scoreboard (CPU / Online Matches) */}
      {hasOpponent && summary.opponentSummary && (
        <div className="rounded-2xl border border-slate-700/80 bg-[#0B1324]/92 p-4 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-cyan-500/20 border border-cyan-400/50 flex items-center justify-center text-cyan-200 font-black">
              YOU
            </div>
            <div>
              <div className="text-xs font-bold text-slate-400">Your Result</div>
              <div className="font-mono-num text-lg font-black text-white">
                {summary.finalScore.toLocaleString()} pts • {summary.correctAnswers} correct ({summary.accuracyPct}%)
              </div>
            </div>
          </div>

          <span className="px-3 py-1 rounded-full bg-slate-900 border border-slate-700 text-[10px] font-black uppercase tracking-widest text-slate-400">
            VS
          </span>

          <div className="flex items-center gap-3 text-right">
            <div>
              <div className="text-xs font-bold text-slate-400">
                {summary.opponentSummary.name}
                {summary.opponentSummary.pending ? ' (Still Finishing...)' : ''}
              </div>
              <div className="font-mono-num text-lg font-black text-violet-200">
                {Number(summary.opponentSummary.finalScore || 0).toLocaleString()} pts •{' '}
                {summary.opponentSummary.correctAnswers || 0} correct
              </div>
            </div>
            <div className="w-10 h-10 rounded-xl bg-violet-500/20 border border-violet-400/50 flex items-center justify-center text-violet-200">
              {summary.opponentType === 'cpu' ? <Bot className="w-5 h-5" /> : <Globe2 className="w-5 h-5" />}
            </div>
          </div>
        </div>
      )}

      {/* Round-by-Round Breakdown (Especially informative for 3-Round Long Battle) */}
      {Array.isArray(summary.rounds) && summary.rounds.length > 1 && (
        <div className="rounded-2xl border border-slate-800 bg-[#0A1120]/90 p-4 space-y-2.5">
          <div className="text-[11px] font-black uppercase tracking-wider text-slate-400">
            Series Round Breakdown
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {summary.rounds.map((r, idx) => (
              <div
                key={idx}
                className="rounded-xl bg-slate-950/75 border border-slate-800 px-3.5 py-2.5 flex items-center justify-between text-xs"
              >
                <div>
                  <div className="font-black text-white">
                    Round {idx + 1} <span className="text-violet-300 uppercase text-[10px]">({r.difficulty})</span>
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {r.correctAnswers}/9 solved • {r.accuracyPct}% acc
                  </div>
                </div>
                <div className="font-mono-num font-black text-cyan-200">
                  {r.score} pts
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Optional Inline CPU Difficulty Picker when "Play with CPU" is clicked */}
      {showCpuDifficulty && (
        <div className="rounded-2xl border border-emerald-400/50 bg-[#0B1726]/95 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-black uppercase tracking-wider text-emerald-200">
              Select CPU Opponent Difficulty ({summary.modeTitle})
            </span>
            <button
              type="button"
              onClick={() => setShowCpuDifficulty(false)}
              className="text-xs text-slate-400 hover:text-white cursor-pointer"
            >
              Close
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {Object.values(CPU_DIFFICULTY_PROFILES).map((prof) => (
              <button
                key={prof.id}
                type="button"
                onClick={() => setSelectedCpuDiff(prof.id)}
                className={`rounded-xl border p-2.5 text-left cursor-pointer ${
                  selectedCpuDiff === prof.id
                    ? 'bg-emerald-500/20 border-emerald-400 text-white'
                    : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                <div className="text-xs font-black">{prof.label}</div>
                <div className="text-[10px] text-slate-400 truncate">{prof.trainerName}</div>
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() =>
              onStartCpuMatch?.({
                modeId: summary.modeId,
                difficulty: selectedCpuDiff,
              })
            }
            className="w-full py-2.5 rounded-xl bg-gradient-to-r from-emerald-400 to-cyan-400 text-slate-950 font-black text-xs uppercase tracking-wider cursor-pointer"
          >
            Launch VS {CPU_DIFFICULTY_PROFILES[selectedCpuDiff].trainerName}
          </button>
        </div>
      )}

      {/* BOTTOM: Four Primary Next Actions */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {/* A. PLAY NEXT ROUND */}
        <button
          type="button"
          disabled={!nextModeCfg}
          onClick={() => nextModeCfg && onPlayNextRound?.(nextModeCfg.id)}
          className={`rounded-2xl border p-4 text-left flex flex-col justify-between gap-2 transition-all ${
            nextModeCfg
              ? 'border-cyan-300 bg-gradient-to-br from-cyan-500/25 via-sky-500/20 to-violet-600/25 hover:brightness-110 shadow-[0_0_30px_rgba(34,211,238,0.28)] cursor-pointer'
              : 'border-emerald-400/40 bg-emerald-950/25 opacity-85 cursor-default'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-widest text-cyan-200">
              {nextModeCfg ? 'NEXT PROGRESSION' : 'PROGRESSION COMPLETE'}
            </span>
            <ArrowRight className="w-4 h-4 text-cyan-200" />
          </div>
          <div>
            <div className="font-display text-base font-black text-white">
              {nextModeCfg ? 'Play Next Round' : 'All Rounds Complete'}
            </div>
            <div className="text-[11px] text-slate-300 mt-0.5">
              {nextModeCfg
                ? `Advance to ${nextModeCfg.title} (${nextModeCfg.roundsCount} Rounds)`
                : 'Normal & Long Battle cleared!'}
            </div>
          </div>
        </button>

        {/* B. PLAY WITH CPU */}
        <button
          type="button"
          onClick={() => setShowCpuDifficulty((v) => !v)}
          className="rounded-2xl border border-emerald-400/50 bg-[#0C1628]/95 hover:border-emerald-300 hover:bg-emerald-950/25 p-4 text-left flex flex-col justify-between gap-2 transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-widest text-emerald-300">
              AI VERSUS
            </span>
            <Bot className="w-4 h-4 text-emerald-300" />
          </div>
          <div>
            <div className="font-display text-base font-black text-white">Play with CPU</div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              Battle a real PokéBot solver
            </div>
          </div>
        </button>

        {/* C. PLAY ONLINE */}
        <button
          type="button"
          onClick={() => onOpenOnlineLobby?.()}
          className="rounded-2xl border border-violet-400/50 bg-[#0C1628]/95 hover:border-violet-300 hover:bg-violet-950/25 p-4 text-left flex flex-col justify-between gap-2 transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-widest text-violet-300">
              LIVE MULTIPLAYER
            </span>
            <Globe2 className="w-4 h-4 text-violet-300" />
          </div>
          <div>
            <div className="font-display text-base font-black text-white">Play Online</div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              Create or join a live GRID room
            </div>
          </div>
        </button>

        {/* D. BACK TO POKÉGRID */}
        <button
          type="button"
          onClick={() => onBackToPokeGrid?.()}
          className="rounded-2xl border border-slate-700/85 bg-[#0C1424]/95 hover:border-slate-500 hover:bg-slate-800/80 p-4 text-left flex flex-col justify-between gap-2 transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">
              MODE LOBBY
            </span>
            <ArrowLeft className="w-4 h-4 text-slate-300" />
          </div>
          <div>
            <div className="font-display text-base font-black text-white">Back to PokéGrid</div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              Return to Normal / Long mode select
            </div>
          </div>
        </button>
      </div>

      {onInspectSolutions && (
        <div className="flex justify-center">
          <button
            type="button"
            onClick={onInspectSolutions}
            className="text-xs font-bold text-cyan-300 hover:text-cyan-200 underline cursor-pointer"
          >
            Inspect Valid Solutions for Final Board
          </button>
        </div>
      )}
    </section>
  );
}
