import { useState } from 'react';
import { ArrowRight, Crown, FastForward, Flame, Loader2, RotateCcw, Sparkles, Swords, Zap } from 'lucide-react';
import { TYPE_EFFECT_THEMES } from '../animations/typeEffectConfig.js';
import BattlePokemonCard from './BattlePokemonCard.jsx';
import {
  CLASH_PHASES,
  buildClashSequenceKey,
  getClashVictoryTier,
  useCardClashController,
} from './CardClashAnimationController.js';
import ImpactShockwave from './ImpactShockwave.jsx';
import ProMaxClashCanvas from './ProMaxClashCanvas.tsx';

/**
 * Shared Cinematic Card Clash Arena Presentation Engine.
 * Used identically across PokéAuction Classic Battle and PokéDraft Classic Battle
 * for CPU, One-Device Pass & Play, and Synchronized Online PvP matches.
 *
 * Purely presentational: `winnerSide` (`'left' | 'right' | 'tie'`) must be supplied
 * from the authoritative battle engine or server round record.
 */
export default function CardClashArena({
  battleSessionId = 'local',
  roundId = 1,
  roundLabel = 'Round Reveal',
  statLabel = 'STAT',
  statMeta = null,
  leftPlayer = {},
  rightPlayer = {},
  winnerSide = 'tie', // 'left' | 'right' | 'tie'
  viewerSide = null, // 'A' | 'B' | null (for ROUND WON / ROUND LOST perspective)
  isRevealed = true,
  speedMultiplier = 1,
  remainingRoundsText = null,
  scoreSummary = null,
  actionButton = null, // { label, onClick, loading, disabled, icon }
  secondaryActions = null,
  onClashSettled = null,
  showMiniStats = false,
  allowReplay = true,
  allowSkipAnimation = true,
}) {
  const [replayNonce, setReplayNonce] = useState(0);
  const [skipNonce, setSkipNonce] = useState(0);

  const leftName =
    leftPlayer?.pokemon?.display_name ||
    leftPlayer?.pokemon?.pokemon_name ||
    leftPlayer?.pokemon?.name ||
    'Pokémon A';
  const rightName =
    rightPlayer?.pokemon?.display_name ||
    rightPlayer?.pokemon?.pokemon_name ||
    rightPlayer?.pokemon?.name ||
    'Pokémon B';
  const leftVal = Number(leftPlayer?.statValue ?? 0);
  const rightVal = Number(rightPlayer?.statValue ?? 0);

  const victoryTier = getClashVictoryTier({
    leftStat: leftVal,
    rightStat: rightVal,
    winnerSide,
  });

  const viewerLost =
    winnerSide !== 'tie' &&
    ((viewerSide === 'B' && winnerSide === 'left') ||
      (viewerSide !== 'B' && winnerSide === 'right'));

  const sequenceKey = buildClashSequenceKey({
    battleSessionId,
    roundId,
    leftName,
    rightName,
    leftStat: leftVal,
    rightStat: rightVal,
    winnerSide,
  });

  const {
    phase,
    strikeStage,
    isAnimating,
    isSettled,
    resultAnnouncementVisible,
    reducedMotion,
    lowPower,
  } = useCardClashController({
    sequenceKey,
    isRevealed,
    winnerSide,
    speedMultiplier,
    replayNonce,
    skipNonce,
    victoryTier,
    viewerLost,
    onSettled: onClashSettled,
  });

  const isTie = winnerSide === 'tie';
  const winnerPlayer = winnerSide === 'left' ? leftPlayer : winnerSide === 'right' ? rightPlayer : null;
  const winnerPokemonName =
    winnerSide === 'left' ? leftName : winnerSide === 'right' ? rightName : null;
  const loserPokemonName =
    winnerSide === 'left' ? rightName : winnerSide === 'right' ? leftName : null;
  const winnerPrimaryType = String(
    winnerPlayer?.pokemon?.primary_type || winnerPlayer?.pokemon?.primaryType || 'fire'
  ).toLowerCase();
  const attackTheme = TYPE_EFFECT_THEMES[winnerPrimaryType] || TYPE_EFFECT_THEMES.fire;

  const leftRole = !isRevealed
    ? 'idle'
    : isTie
      ? 'draw'
      : winnerSide === 'left'
        ? 'winner'
        : 'loser';
  const rightRole = !isRevealed
    ? 'idle'
    : isTie
      ? 'draw'
      : winnerSide === 'right'
        ? 'winner'
        : 'loser';

  const maxStat = Math.max(1, leftVal, rightVal);
  const statMargin = Math.abs(leftVal - rightVal);
  const impactIntensity =
    victoryTier === 'dominant' ? 1.35 : victoryTier === 'close' ? 0.88 : 1.08;
  const arenaShake =
    !reducedMotion &&
    (phase === CLASH_PHASES.IMPACT || phase === CLASH_PHASES.DRAW_COLLISION);
  const arenaShakeClass = arenaShake
    ? victoryTier === 'dominant'
      ? 'animate-promax-shake-heavy'
      : 'animate-promax-shake-normal'
    : '';
  const showImpactCallout =
    isRevealed &&
    !isTie &&
    (phase === CLASH_PHASES.WINNER_ATTACK ||
      phase === CLASH_PHASES.IMPACT ||
      phase === CLASH_PHASES.LOSER_SHATTER);
  const winnerStatVal = winnerSide === 'left' ? leftVal : rightVal;

  const canAdvance = Boolean(actionButton?.onClick) && (!isRevealed || resultAnnouncementVisible || !isAnimating);

  let headlineText = 'CARD CLASH READY';
  let sublineText = `${leftPlayer?.name || 'Player 1'} vs ${rightPlayer?.name || 'Opponent'}`;
  let headlineClass = 'text-slate-100';
  let outcomeTierBadge = null;

  if (isRevealed) {
    if (!resultAnnouncementVisible) {
      headlineText = isTie
        ? 'EQUAL POWER CLASH!'
        : victoryTier === 'close'
          ? 'RAZOR-CLOSE CLASH...'
          : 'CLASH IN PROGRESS...';
      sublineText = `${statLabel} Showdown — ${leftName} vs ${rightName}`;
      headlineClass = 'text-amber-300';
    } else if (isTie) {
      headlineText = 'DRAW — EQUAL POWER!';
      sublineText = 'NEITHER POKÉMON WON. BOTH HAVE EQUAL POWER.';
      headlineClass = 'text-cyan-300';
      outcomeTierBadge = {
        label: 'EQUAL MATCH',
        className: 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200',
        Icon: Sparkles,
      };
    } else if (viewerLost) {
      headlineText = `${String(winnerPokemonName).toUpperCase()} WINS THE ROUND!`;
      sublineText = `ROUND LOST · ${winnerPokemonName} edged out ${loserPokemonName} in ${statLabel} (${Math.max(leftVal, rightVal)} vs ${Math.min(leftVal, rightVal)})`;
      headlineClass = 'text-amber-300';
      outcomeTierBadge = {
        label: 'ROUND LOST',
        className: 'bg-violet-500/20 border-violet-400/50 text-violet-200',
        Icon: Flame,
      };
    } else {
      headlineText = `${String(winnerPokemonName).toUpperCase()} WINS THE ROUND!`;
      if (victoryTier === 'dominant') {
        sublineText = `DOMINANT WIN! ${winnerPokemonName} overwhelmed ${loserPokemonName} (${Math.max(leftVal, rightVal)} vs ${Math.min(leftVal, rightVal)})`;
        headlineClass = 'text-emerald-300';
        outcomeTierBadge = {
          label: 'DOMINANT WIN!',
          className: 'bg-gradient-to-r from-amber-400/30 to-emerald-400/30 border-amber-300/70 text-amber-200 shadow-[0_0_20px_rgba(251,191,36,0.35)]',
          Icon: Crown,
        };
      } else if (victoryTier === 'close') {
        sublineText = `CLOSE VICTORY! ${winnerPokemonName} narrowly defeated ${loserPokemonName} (${Math.max(leftVal, rightVal)} vs ${Math.min(leftVal, rightVal)})`;
        headlineClass = 'text-cyan-300';
        outcomeTierBadge = {
          label: 'CLOSE VICTORY!',
          className: 'bg-cyan-500/25 border-cyan-300/60 text-cyan-200 shadow-[0_0_16px_rgba(34,211,238,0.3)]',
          Icon: Zap,
        };
      } else {
        sublineText = `ROUND WON! ${winnerPlayer?.name || 'Winner'} claims the round · ${loserPokemonName} defeated`;
        headlineClass = 'text-emerald-300';
        outcomeTierBadge = {
          label: 'ROUND WON!',
          className: 'bg-emerald-500/20 border-emerald-400/55 text-emerald-200',
          Icon: Sparkles,
        };
      }
    }
  }

  return (
    <section
      data-testid="card-clash-arena"
      data-clash-phase={phase}
      data-strike-stage={strikeStage}
      data-winner-side={winnerSide}
      data-victory-tier={victoryTier}
      className={`relative rounded-3xl bg-[#0d1422]/65 backdrop-blur-md border-2 ${
        isTie && resultAnnouncementVisible
          ? 'border-cyan-400/60 shadow-[0_0_50px_rgba(32,230,240,0.22)]'
          : resultAnnouncementVisible && winnerSide !== 'tie'
            ? victoryTier === 'dominant' && !viewerLost
              ? 'border-amber-300/80 shadow-[0_0_65px_rgba(251,191,36,0.32)]'
              : viewerLost
                ? 'border-violet-400/55 shadow-[0_0_42px_rgba(139,92,246,0.22)]'
                : 'border-emerald-400/60 shadow-[0_0_50px_rgba(16,185,129,0.22)]'
            : 'border-cyan-400/25 shadow-[0_8px_32px_rgba(0,0,0,0.45)]'
      } p-2.5 sm:p-6 space-y-2.5 sm:space-y-5 overflow-hidden ${arenaShakeClass}`}
    >
      {/* Dramatic Twilight Stadium Spotlights & Type-Reactive Ambient Lighting */}
      <div
        aria-hidden="true"
        style={{
          background: isTie
            ? 'radial-gradient(circle at 25% 45%, rgba(32,230,240,0.18), transparent 48%), radial-gradient(circle at 75% 45%, rgba(139,92,246,0.18), transparent 48%), radial-gradient(ellipse at 50% 0%, rgba(251,191,36,0.14), transparent 55%)'
            : `radial-gradient(circle at ${winnerSide === 'left' ? '32%' : '68%'} 45%, ${attackTheme.primary}2b, transparent 58%), radial-gradient(ellipse at 18% 0%, rgba(56,189,248,0.16), transparent 45%), radial-gradient(ellipse at 82% 0%, rgba(251,191,36,0.15), transparent 45%)`,
        }}
        className="pointer-events-none absolute inset-0"
      />
      {/* Floor Reflection Horizon */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-black/55 via-transparent to-transparent"
      />

      {/* Top Round Pill & Dynamic Result Headline */}
      <div className="relative z-30 text-center space-y-1.5">
        <div className="flex flex-wrap items-center justify-center gap-2">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400/15 border border-amber-400/40 text-[11px] font-black uppercase tracking-widest text-amber-300">
            <Swords className="w-3.5 h-3.5" />
            {roundLabel}
          </span>
          {outcomeTierBadge && (
            <span
              data-testid="clash-tier-badge"
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-[11px] font-black uppercase tracking-widest ${outcomeTierBadge.className}`}
            >
              <outcomeTierBadge.Icon className="w-3.5 h-3.5" />
              {outcomeTierBadge.label}
            </span>
          )}
          {remainingRoundsText && (
            <span className="px-2.5 py-1 rounded-full bg-[#0a101d]/65 border border-white/15 text-[10px] font-bold uppercase tracking-wider text-slate-200">
              {remainingRoundsText}
            </span>
          )}
        </div>

        <h2
          data-testid="clash-headline"
          className={`font-display text-base sm:text-3xl font-black uppercase tracking-tight leading-tight ${headlineClass}`}
        >
          {headlineText}
        </h2>
        <p className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-slate-400 line-clamp-2">{sublineText}</p>
      </div>

      {/* Floating Metallic CLASH IMPACT! Callout Banner (Phase 2 & 3) */}
      {showImpactCallout && (
        <div
          data-testid="clash-impact-callout"
          className={`relative z-40 flex justify-center ${
            reducedMotion ? '' : 'animate-promax-callout'
          }`}
        >
          <div
            style={{
              textShadow: `0 0 24px ${attackTheme.primary}, 0 3px 12px rgba(0,0,0,0.85)`,
            }}
            className="inline-flex items-center gap-2 px-5 py-1.5 rounded-full bg-[#090f1d]/80 border border-amber-300/65 font-display text-base sm:text-2xl font-black italic uppercase tracking-wider bg-gradient-to-b from-amber-100 via-amber-300 to-orange-400 bg-clip-text text-transparent shadow-[0_0_32px_rgba(251,191,36,0.35)]"
          >
            CLASH IMPACT! — {winnerStatVal} {String(statLabel).toUpperCase()}
          </div>
        </div>
      )}

      {/* Compact Mobile VS + Stat Meta Pill (Desktop shows center medallion between cards) */}
      <div className="relative z-30 flex md:hidden items-center justify-center gap-2 -my-1">
        <span className="px-2.5 py-0.5 rounded-full bg-[#091122]/85 border border-amber-400/70 font-display text-[11px] font-black text-amber-300 shadow-[0_0_12px_rgba(251,191,36,0.28)]">
          VS
        </span>
        {statMeta && (
          <span className="text-[10px] font-mono-num text-cyan-300/90 truncate max-w-[220px]">
            {statMeta}
          </span>
        )}
      </div>

      {/* Main 3D Perspective Card vs Card Arena (Compact side-by-side 2-col on mobile, 3-col on md+) */}
      <div
        style={{ perspective: '1200px', transformStyle: 'preserve-3d' }}
        className="relative z-10 grid grid-cols-2 md:grid-cols-[1fr_92px_1fr] items-stretch md:items-center gap-2 md:gap-4 px-0.5 sm:px-5 py-1 sm:py-4"
      >
        <BattlePokemonCard
          side="left"
          trainerName={leftPlayer?.name || 'Player 1'}
          pokemon={leftPlayer?.pokemon}
          statLabel={statLabel}
          statValue={leftVal}
          maxStat={maxStat}
          typeMultiplier={leftPlayer?.typeMultiplier}
          role={leftRole}
          phase={phase}
          strikeStage={strikeStage}
          speedMultiplier={speedMultiplier}
          isRevealed={isRevealed}
          attackerTheme={attackTheme}
          reducedMotion={reducedMotion}
          lowPower={lowPower}
          showMiniStats={showMiniStats}
          victoryTier={victoryTier}
          statDelta={statMargin}
        />

        {/* Center VS Energy Medallion (Desktop between cards) */}
        <div
          className={`hidden md:flex relative z-30 mx-auto flex-col items-center gap-1.5 select-none transition-all duration-300 ${
            !isTie &&
            (phase === CLASH_PHASES.WINNER_ATTACK ||
              phase === CLASH_PHASES.IMPACT ||
              phase === CLASH_PHASES.LOSER_SHATTER)
              ? 'opacity-15 scale-75'
              : 'opacity-100'
          }`}
        >
          <div
            className={`w-14 h-14 sm:w-16 sm:h-16 rounded-full flex items-center justify-center font-display text-xl font-black border-2 transition-all duration-300 backdrop-blur-md ${
              isTie &&
              (phase === CLASH_PHASES.DRAW_COLLISION ||
                phase === CLASH_PHASES.DRAW_ENERGY_CLASH ||
                phase === CLASH_PHASES.DRAW_RETURN)
                ? 'bg-cyan-950/80 border-[#20E6F0] text-cyan-200 shadow-[0_0_32px_rgba(32,230,240,0.85)] scale-110'
                : 'bg-[#091122]/80 border-amber-400/75 text-amber-300 shadow-[0_0_24px_rgba(251,191,36,0.32)]'
            }`}
          >
            VS
          </div>
          {statMeta && (
            <span className="text-[9px] font-mono-num text-cyan-300/90 text-center leading-tight max-w-[100px]">
              {statMeta}
            </span>
          )}
        </div>

        <BattlePokemonCard
          side="right"
          trainerName={rightPlayer?.name || 'Opponent'}
          pokemon={rightPlayer?.pokemon}
          statLabel={statLabel}
          statValue={rightVal}
          maxStat={maxStat}
          typeMultiplier={rightPlayer?.typeMultiplier}
          role={rightRole}
          phase={phase}
          strikeStage={strikeStage}
          speedMultiplier={speedMultiplier}
          isRevealed={isRevealed}
          attackerTheme={attackTheme}
          reducedMotion={reducedMotion}
          lowPower={lowPower}
          showMiniStats={showMiniStats}
          victoryTier={victoryTier}
          statDelta={statMargin}
        />

        {/* Center / Directional Collision Beam & Shockwave SVG Layer */}
        <ImpactShockwave
          phase={phase}
          winnerSide={winnerSide}
          attackTheme={attackTheme}
          reducedMotion={reducedMotion}
        />

        {/* Pro Max 60fps Canvas Volumetric Beam, Hit-Stop Flash & Physics Glass Shards Layer */}
        <ProMaxClashCanvas
          phase={phase}
          winnerSide={winnerSide}
          attackColor={attackTheme.primary || '#f97316'}
          coreColor={attackTheme.core || '#fef08a'}
          reducedMotion={reducedMotion}
          intensity={impactIntensity}
        />
      </div>

      {/* Round Result Strip & Next Action Controls */}
      <div className="relative z-30 space-y-3 pt-1">
        {isRevealed && resultAnnouncementVisible && (
          <div
            data-testid="clash-round-summary"
            className="rounded-xl bg-[#0B1222]/90 border border-slate-800 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
          >
            <div className="flex flex-wrap items-center gap-2 font-bold">
              <Crown className={`w-4 h-4 ${isTie ? 'text-cyan-300' : 'text-amber-300'}`} />
              {isTie ? (
                <span className="text-cyan-200">
                  {leftName} ({leftVal}) = {rightName} ({rightVal}) · {statLabel} Tied
                </span>
              ) : (
                <span className="text-slate-100">
                  Winner: <strong className="text-amber-300">{winnerPokemonName}</strong> vs{' '}
                  <span className="text-slate-400">{loserPokemonName}</span> · {statLabel}:{' '}
                  <span className="font-mono-num text-cyan-300">{leftVal}</span> vs{' '}
                  <span className="font-mono-num text-rose-300">{rightVal}</span>
                </span>
              )}
            </div>
            {scoreSummary && (
              <div className="font-mono-num text-slate-300 font-bold">
                Score: <span className="text-sky-300">{scoreSummary.leftScore}</span> –{' '}
                <span className="text-rose-300">{scoreSummary.rightScore}</span>
              </div>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-center gap-2.5">
          {actionButton && (
            <button
              type="button"
              disabled={!canAdvance || actionButton.disabled || actionButton.loading}
              onClick={actionButton.onClick}
              data-testid="clash-next-round-btn"
              className={`px-7 py-3 rounded-xl font-black text-xs uppercase tracking-widest inline-flex items-center gap-2 shadow-xl transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                canAdvance
                  ? 'bg-amber-400 hover:bg-amber-300 text-slate-950'
                  : 'bg-slate-800 text-slate-400'
              }`}
            >
              {actionButton.loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" /> Advancing...
                </>
              ) : (
                <>
                  {actionButton.icon || <Sparkles className="w-4 h-4" />}
                  <span>
                    {isRevealed && !resultAnnouncementVisible && isAnimating
                      ? 'Resolving Clash...'
                      : actionButton.label}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          )}

          {isRevealed && allowSkipAnimation && !resultAnnouncementVisible && isAnimating && (
            <button
              type="button"
              onClick={() => setSkipNonce((n) => n + 1)}
              className="px-3.5 py-2.5 rounded-xl bg-[#0a101d]/70 border border-white/15 hover:border-cyan-400/55 text-xs font-bold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <FastForward className="w-3.5 h-3.5 text-cyan-300" />
              Skip Animation
            </button>
          )}

          {secondaryActions}

          {allowReplay && isRevealed && isSettled && (
            <button
              type="button"
              onClick={() => setReplayNonce((n) => n + 1)}
              className="px-3.5 py-2.5 rounded-xl bg-[#0a101d]/70 border border-white/15 hover:border-cyan-400/55 text-xs font-bold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5 text-cyan-300" />
              Replay Clash
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
