import { useState } from 'react';
import {
  ArrowRight,
  Bot,
  CheckCircle2,
  Coins,
  Globe2,
  Grid3x3,
  Layers,
  Play,
  RotateCcw,
  Sparkles,
  Swords,
  Trophy,
  Zap,
} from 'lucide-react';
import {
  CPU_DIFFICULTY_PROFILES,
  POKEGRID_BATTLE_MODES,
} from '../../pokegrid/pokegridBattleEngine.js';
import PrimaryActionDock from '../ui/PrimaryActionDock.tsx';

export default function PokeGridModeSelection({
  progression,
  onStartSoloMode,
  onStartCpuMatch,
  onOpenOnlineLobby,
  onResetProgression,
  onSwitchToDaily,
}) {
  const [cpuPickerOpen, setCpuPickerOpen] = useState(false);
  const [cpuModeId, setCpuModeId] = useState('normal_battle');
  const [cpuDifficulty, setCpuDifficulty] = useState('normal');

  const completedModes = progression?.completedModes || [];
  const nextModeId = progression?.nextModeId;
  const normalCompleted = completedModes.includes('normal_battle');
  const longCompleted = completedModes.includes('long_battle');
  const allCompleted = normalCompleted && longCompleted;

  const modes = [POKEGRID_BATTLE_MODES.normal_battle, POKEGRID_BATTLE_MODES.long_battle];

  return (
    <section
      aria-label="PokéGrid Battle Mode Selection"
      className="space-y-5"
    >
      {/* Progression Track Header Banner */}
      <div className="rounded-2xl border border-white/15 bg-[#0d1422]/60 backdrop-blur-md p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-[0_8px_32px_rgba(0,0,0,0.45)]">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-400/45 text-[10px] font-black uppercase tracking-[0.18em] text-cyan-200">
            <Swords className="w-3 h-3" />
            BATTLE PROGRESSION TRACK
          </div>
          <h2 className="font-display text-xl sm:text-2xl font-black text-white">
            Choose Your PokéGrid Battle Mode
          </h2>
          <p className="text-xs sm:text-sm text-slate-300/90 max-w-2xl">
            Complete <strong className="text-cyan-200">Normal Battle</strong> to advance directly into the extended{' '}
            <strong className="text-violet-200">Long Battle</strong> 3-round series, or challenge an AI rival or live online opponent.
          </p>
        </div>

        {/* Visual Step Indicator */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-extrabold ${
              normalCompleted
                ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                : 'bg-cyan-500/15 border-cyan-400/60 text-cyan-100'
            }`}
          >
            {normalCompleted ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Grid3x3 className="w-3.5 h-3.5" />}
            1. Normal Battle
          </span>
          <ArrowRight className="w-4 h-4 text-slate-500" />
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-extrabold ${
              longCompleted
                ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                : nextModeId === 'long_battle'
                  ? 'bg-violet-500/25 border-violet-400/75 text-violet-100 shadow-[0_0_16px_rgba(139,92,246,0.3)]'
                  : 'bg-slate-900/80 border-slate-700 text-slate-400'
            }`}
          >
            {longCompleted ? <Trophy className="w-3.5 h-3.5 text-amber-300" /> : <Layers className="w-3.5 h-3.5" />}
            2. Long Battle
          </span>
          {allCompleted && (
            <button
              type="button"
              onClick={onResetProgression}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-bold text-slate-300 hover:text-white cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              New Run
            </button>
          )}
        </div>
      </div>

      {/* Two Primary Battle Mode Cards: NORMAL BATTLE & LONG BATTLE */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {modes.map((cfg) => {
          const isNormal = cfg.id === 'normal_battle';
          const isCompleted = completedModes.includes(cfg.id);
          const isRecommendedNext = nextModeId === cfg.id;

          return (
            <article
              key={cfg.id}
              data-battle-mode-card={cfg.id}
              className={`relative rounded-2xl border p-6 flex flex-col justify-between gap-5 transition-all overflow-hidden ${
                isNormal
                  ? isRecommendedNext
                    ? 'border-cyan-400/75 bg-gradient-to-br from-[#0C1D33]/95 via-[#0B1425]/96 to-[#091120]/98 shadow-[0_0_34px_rgba(34,211,238,0.18)]'
                    : 'border-cyan-500/40 bg-gradient-to-br from-[#0C182B]/95 via-[#0B1323]/96 to-[#09101E]/98'
                  : isRecommendedNext
                    ? 'border-violet-400/80 bg-gradient-to-br from-[#191334]/95 via-[#11132A]/96 to-[#0A1020]/98 shadow-[0_0_36px_rgba(139,92,246,0.24)]'
                    : 'border-violet-500/40 bg-gradient-to-br from-[#14112B]/95 via-[#0E1325]/96 to-[#09101E]/98'
              }`}
            >
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[10px] font-black uppercase tracking-[0.16em] ${
                      isNormal
                        ? 'bg-cyan-500/15 border-cyan-400/50 text-cyan-200'
                        : 'bg-violet-500/15 border-violet-400/55 text-violet-200'
                    }`}
                  >
                    {isNormal ? <Grid3x3 className="w-3.5 h-3.5" /> : <Layers className="w-3.5 h-3.5" />}
                    {cfg.badge}
                  </span>

                  <div className="flex items-center gap-1.5">
                    {isRecommendedNext && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black uppercase tracking-wider shadow-[0_0_12px_rgba(251,191,36,0.45)]">
                        <Sparkles className="w-3 h-3" />
                        NEXT UP
                      </span>
                    )}
                    {isCompleted && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/60 text-emerald-200 text-[10px] font-black uppercase">
                        <CheckCircle2 className="w-3 h-3" />
                        COMPLETED
                      </span>
                    )}
                  </div>
                </div>

                <div>
                  <h3 className="font-display text-2xl font-black uppercase tracking-tight text-white">
                    {cfg.shortLabel}
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-300/90 mt-1.5 leading-relaxed">
                    {cfg.description}
                  </p>
                </div>

                {/* Actual Mode Configuration Specs */}
                <div className="grid grid-cols-3 gap-2.5">
                  <div className="rounded-xl bg-slate-950/75 border border-slate-800/90 p-3">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Rounds
                    </div>
                    <div className="font-mono-num text-base font-black text-white mt-0.5">
                      {cfg.roundsCount} {cfg.roundsCount === 1 ? 'Round' : 'Rounds'}
                    </div>
                  </div>
                  <div className="rounded-xl bg-slate-950/75 border border-slate-800/90 p-3">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Questions / Cells
                    </div>
                    <div className="font-mono-num text-base font-black text-cyan-200 mt-0.5">
                      {cfg.totalCells} Cells
                    </div>
                  </div>
                  <div className="rounded-xl bg-slate-950/75 border border-slate-800/90 p-3">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Difficulty
                    </div>
                    <div className="text-xs font-extrabold text-violet-200 mt-1 leading-tight">
                      {cfg.difficultyLabel}
                    </div>
                  </div>
                </div>

                {/* Rewards Row */}
                <div className="flex flex-wrap items-center gap-3 text-xs font-bold text-slate-300">
                  <span className="inline-flex items-center gap-1 text-amber-200">
                    <Zap className="w-3.5 h-3.5 text-amber-300" />
                    Up to +{cfg.baseXp + cfg.winBonusXp} XP
                  </span>
                  <span className="text-slate-600">•</span>
                  <span className="inline-flex items-center gap-1 text-amber-200">
                    <Coins className="w-3.5 h-3.5 text-amber-300" />
                    +{cfg.winCoins} PokéCoins on Win
                  </span>
                  <span className="text-slate-600">•</span>
                  <span className="text-slate-400">
                    Win Target: {cfg.winMinSolved}+ / {cfg.totalCells} solved
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onStartSoloMode?.(cfg.id)}
                className={`w-full py-3 px-5 rounded-xl font-black text-xs sm:text-sm uppercase tracking-wider inline-flex items-center justify-center gap-2 transition-all cursor-pointer ${
                  isNormal
                    ? 'bg-gradient-to-r from-cyan-400 to-sky-500 hover:from-cyan-300 hover:to-sky-400 text-slate-950 shadow-[0_0_24px_rgba(34,211,238,0.3)]'
                    : 'bg-gradient-to-r from-violet-500 to-fuchsia-500 hover:from-violet-400 hover:to-fuchsia-400 text-white shadow-[0_0_24px_rgba(139,92,246,0.35)]'
                }`}
              >
                <Play className="w-4 h-4 fill-current" />
                <span>Play {cfg.title}</span>
              </button>
            </article>
          );
        })}
      </div>

      {/* Competitive Versus Strip: Play with CPU & Play Online */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* CPU Versus Card */}
        <div className="rounded-2xl border border-slate-700/80 bg-[#0B1425]/92 p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest text-emerald-300">
                <Bot className="w-3.5 h-3.5" />
                AI RIVAL MATCH
              </div>
              <h3 className="font-display text-lg font-black text-white">Play with CPU</h3>
              <p className="text-xs text-slate-400">
                Face a rules-driven PokéBot that solves the exact same 3×3 matrix live using the same scoring formula.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setCpuPickerOpen((v) => !v)}
              className="px-4 py-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/60 text-xs font-black uppercase text-emerald-100 cursor-pointer shrink-0"
            >
              {cpuPickerOpen ? 'Hide Setup' : 'Configure CPU'}
            </button>
          </div>

          {cpuPickerOpen && (
            <div className="space-y-3 pt-2 border-t border-slate-800">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-bold text-slate-400">Format:</span>
                {['normal_battle', 'long_battle'].map((mId) => (
                  <button
                    key={mId}
                    type="button"
                    onClick={() => setCpuModeId(mId)}
                    className={`px-3 py-1 rounded-lg border text-xs font-bold cursor-pointer ${
                      cpuModeId === mId
                        ? 'bg-cyan-500/20 border-cyan-400 text-cyan-100'
                        : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-white'
                    }`}
                  >
                    {POKEGRID_BATTLE_MODES[mId].title}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {Object.values(CPU_DIFFICULTY_PROFILES).map((prof) => (
                  <button
                    key={prof.id}
                    type="button"
                    onClick={() => setCpuDifficulty(prof.id)}
                    className={`rounded-xl border p-2.5 text-left transition-all cursor-pointer ${
                      cpuDifficulty === prof.id
                        ? 'bg-emerald-500/20 border-emerald-400 text-white'
                        : 'bg-slate-950/70 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    <div className="text-xs font-black">{prof.label}</div>
                    <div className="text-[10px] text-slate-400 truncate mt-0.5">
                      {prof.trainerName}
                    </div>
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => onStartCpuMatch?.({ modeId: cpuModeId, difficulty: cpuDifficulty })}
                className="w-full py-2.5 rounded-xl bg-gradient-to-r from-emerald-400 to-cyan-400 hover:brightness-110 text-slate-950 font-black text-xs uppercase tracking-wider cursor-pointer"
              >
                Start VS {CPU_DIFFICULTY_PROFILES[cpuDifficulty].trainerName} ({POKEGRID_BATTLE_MODES[cpuModeId].title})
              </button>
            </div>
          )}
        </div>

        {/* Online Multiplayer Card */}
        <div className="rounded-2xl border border-slate-700/80 bg-[#0B1425]/92 p-5 flex flex-col justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest text-sky-300">
              <Globe2 className="w-3.5 h-3.5" />
              REALTIME 1v1 MULTIPLAYER
            </div>
            <h3 className="font-display text-lg font-black text-white">Play Online</h3>
            <p className="text-xs text-slate-400">
              Create a private <span className="font-mono-num text-cyan-200">GRID-XXXX</span> room or join a friend to race the exact same seeded PokéGrid with live synchronized scores.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => onOpenOnlineLobby?.()}
              className="flex-1 py-2.5 px-4 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/65 text-sky-100 font-black text-xs uppercase tracking-wider inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Globe2 className="w-4 h-4" />
              Open Online Room Lobby
            </button>
            {onSwitchToDaily && (
              <button
                type="button"
                onClick={onSwitchToDaily}
                className="py-2.5 px-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-slate-300 hover:text-white cursor-pointer"
              >
                Daily Matrix
              </button>
            )}
          </div>
        </div>
      </div>

      <PrimaryActionDock
        dockTestId="pokegrid-enter-matrix-dock"
        testId="pokegrid-enter-matrix-btn"
        variant="cyan"
        label={`ENTER MATRIX · ${POKEGRID_BATTLE_MODES[nextModeId || 'normal_battle']?.title || 'NORMAL BATTLE'}`}
        sublabel="Launch 3×3 PokéGrid Matrix Challenge"
        icon={<Play className="w-4 h-4 fill-current" />}
        onClick={() => onStartSoloMode?.(nextModeId || 'normal_battle')}
        secondaryActions={
          <button
            type="button"
            onClick={() => onOpenOnlineLobby?.()}
            className="min-h-[46px] px-4 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/60 text-sky-100 text-xs font-extrabold uppercase tracking-wider cursor-pointer"
          >
            Online Room
          </button>
        }
      />
      <div className="h-24" aria-hidden="true" />
    </section>
  );
}
