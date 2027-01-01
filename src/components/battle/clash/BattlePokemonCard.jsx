import { Crown, ShieldAlert, Trophy } from 'lucide-react';
import { TYPE_EFFECT_THEMES } from '../animations/typeEffectConfig.js';
import PokemonImage from '../../PokemonImage.jsx';
import PokemonTypes from '../../PokemonTypes.jsx';
import {
  CLASH_PHASES,
  DUEL_STRIKE_STAGES,
  getSpeedDurationFactor,
} from './CardClashAnimationController.js';
import CardShatterEffect, { CardCrackOverlay } from './CardShatterEffect.jsx';

/**
 * Collectible 3D-perspective holographic Pokémon Battle Card for the shared
 * Card Clash Presentation Engine across PokéAuction and PokéDraft Classic Battles.
 */
export default function BattlePokemonCard({
  side = 'left',
  trainerName = 'Trainer',
  pokemon = {},
  statLabel = 'STAT',
  statValue = 0,
  maxStat = 1,
  typeMultiplier = null,
  role = 'idle', // 'idle' | 'winner' | 'loser' | 'draw'
  phase = CLASH_PHASES.IDLE,
  strikeStage = DUEL_STRIKE_STAGES.IDLE,
  speedMultiplier = 1,
  isRevealed = true,
  attackerTheme = null,
  reducedMotion = false,
  lowPower = false,
  showMiniStats = false,
  victoryTier = 'normal',
  statDelta = 0,
}) {
  const isLeft = side === 'left';
  const primaryType = String(pokemon?.primary_type || pokemon?.primaryType || 'normal').toLowerCase();
  const typeTheme = TYPE_EFFECT_THEMES[primaryType] || TYPE_EFFECT_THEMES.normal;
  const strikeAccent = attackerTheme?.primary || '#F97316';
  const strikeSecondary = attackerTheme?.core || '#FEF08A';

  const isWinner = role === 'winner';
  const isLoser = role === 'loser';
  const isDraw = role === 'draw';

  const speedFactor = getSpeedDurationFactor(speedMultiplier);
  const chargeDurMs = Math.max(60, Math.round(180 * speedFactor));
  const lungeDurMs = Math.max(60, Math.round(160 * speedFactor));

  // GPU-only transform & visual stage state derived deterministically from strike FSM
  let cardTransform = 'translate3d(0, 0, 0) scale(1)';
  let extraClass = '';
  let crackIntensity = null;
  let shatterActive = false;
  let cardState = 'ready';

  if (isWinner) {
    if (phase === CLASH_PHASES.REVEAL || phase === CLASH_PHASES.WINNER_CHARGE) {
      if (reducedMotion) {
        cardTransform = 'translate3d(0, 0, 0) scale(1)';
      } else {
        cardTransform = 'translate3d(0, 0, 0) scale(1.18)';
        extraClass = 'animate-duel-charge';
      }
      cardState = 'charging';
    } else if (phase === CLASH_PHASES.WINNER_ATTACK) {
      if (reducedMotion) {
        cardTransform = 'translate3d(0, 0, 0) scale(1)';
      } else {
        cardTransform = `translate3d(${isLeft ? '32%' : '-32%'}, -6px, 0) scale(1.15) rotate(${isLeft ? '5deg' : '-5deg'})`;
        extraClass = isLeft ? 'animate-duel-lunge-right' : 'animate-duel-lunge-left';
      }
      cardState = 'attacking';
    } else if (phase === CLASH_PHASES.IMPACT) {
      // Brief ~45ms hitstop contact hold before easing back cleanly
      cardTransform = reducedMotion
        ? 'translate3d(0, 0, 0) scale(1)'
        : `translate3d(${isLeft ? '10%' : '-10%'}, -2px, 0) scale(1.06) rotate(${isLeft ? '2deg' : '-2deg'})`;
      cardState = 'impact';
    } else if (phase === CLASH_PHASES.LOSER_SHATTER) {
      cardTransform = 'translate3d(0, 0, 0) scale(1.02)';
      cardState = 'victorious';
    } else if (phase === CLASH_PHASES.VICTORY || phase === CLASH_PHASES.ROUND_RESULT) {
      // Clear temporary lunge transforms completely on settle so cards & stat lines stay crisp
      cardTransform = 'translate3d(0, 0, 0) scale(1)';
      cardState = 'victorious';
    }
  } else if (isLoser) {
    if (phase === CLASH_PHASES.IMPACT) {
      cardTransform = reducedMotion
        ? 'translate3d(0, 0, 0) scale(1)'
        : `translate3d(${isLeft ? '-14px' : '14px'}, 2px, 0) scale(0.96) rotate(${isLeft ? '-3deg' : '3deg'})`;
      if (!reducedMotion) extraClass = 'animate-battle-hit';
      crackIntensity = 'medium';
      cardState = 'impacted';
    } else if (phase === CLASH_PHASES.LOSER_SHATTER) {
      cardTransform = reducedMotion
        ? 'translate3d(0, 0, 0) scale(1)'
        : `translate3d(${isLeft ? '-10px' : '10px'}, 4px, 0) scale(0.95) rotate(${isLeft ? '-2deg' : '2deg'})`;
      crackIntensity = 'heavy';
      shatterActive = true;
      cardState = 'shattering';
    } else if (phase === CLASH_PHASES.VICTORY || phase === CLASH_PHASES.ROUND_RESULT) {
      // Settled cleanly in home slot with SHATTERED crack overlay
      cardTransform = 'translate3d(0, 0, 0) scale(1)';
      crackIntensity = 'heavy';
      cardState = 'shattered';
    }
  } else if (isDraw) {
    if (phase === CLASH_PHASES.DRAW_CHARGE) {
      if (!reducedMotion) {
        cardTransform = 'translate3d(0, 0, 0) scale(1.08)';
        extraClass = 'animate-duel-charge';
      }
      cardState = 'draw-charging';
    } else if (phase === CLASH_PHASES.DRAW_ATTACK) {
      if (!reducedMotion) {
        cardTransform = `translate3d(${isLeft ? '14%' : '-14%'}, -3px, 0) scale(1.06) rotate(${isLeft ? '3deg' : '-3deg'})`;
      }
      cardState = 'draw-attacking';
    } else if (phase === CLASH_PHASES.DRAW_COLLISION || phase === CLASH_PHASES.DRAW_ENERGY_CLASH) {
      if (!reducedMotion) {
        cardTransform = `translate3d(${isLeft ? '8%' : '-8%'}, -2px, 0) scale(1.04)`;
      }
      cardState = 'draw-clashing';
    } else if (phase === CLASH_PHASES.DRAW_RETURN || phase === CLASH_PHASES.ROUND_RESULT) {
      cardTransform = 'translate3d(0, 0, 0) scale(1)';
      cardState = 'draw-intact';
    }
  }

  const isElevatedWinner =
    isWinner &&
    (phase === CLASH_PHASES.REVEAL ||
      phase === CLASH_PHASES.WINNER_CHARGE ||
      phase === CLASH_PHASES.WINNER_ATTACK ||
      phase === CLASH_PHASES.IMPACT);

  const showWinnerCrown =
    isWinner && (phase === CLASH_PHASES.VICTORY || phase === CLASH_PHASES.ROUND_RESULT);
  const showShatteredGhost =
    isLoser && (phase === CLASH_PHASES.VICTORY || phase === CLASH_PHASES.ROUND_RESULT);
  const statPct = Math.max(8, Math.min(100, Math.round((Number(statValue || 0) / Math.max(1, maxStat)) * 100)));

  const borderColor = isWinner && phase !== CLASH_PHASES.IDLE && phase !== CLASH_PHASES.REVEAL
    ? typeTheme.primary
    : isDraw && phase !== CLASH_PHASES.IDLE
      ? isLeft
        ? '#20E6F0'
        : '#A855F7'
      : isLeft
        ? '#38BDF8'
        : '#FB7185';

  const isDominantWin = victoryTier === 'dominant';
  const showDominantBurst =
    isWinner &&
    isDominantWin &&
    (phase === CLASH_PHASES.VICTORY || phase === CLASH_PHASES.ROUND_RESULT);

  const glowShadow =
    isWinner && phase !== CLASH_PHASES.IDLE && phase !== CLASH_PHASES.REVEAL
      ? isDominantWin
        ? `0 0 54px rgba(251,191,36,0.52), 0 0 38px ${typeTheme.glow}, 0 20px 48px rgba(0,0,0,0.7)`
        : `0 0 38px ${typeTheme.glow}, 0 18px 44px rgba(0,0,0,0.68)`
      : isDraw && phase !== CLASH_PHASES.IDLE && phase !== CLASH_PHASES.REVEAL
        ? isLeft
          ? '0 0 34px rgba(32,230,240,0.48), 0 16px 38px rgba(0,0,0,0.65)'
          : '0 0 34px rgba(168,85,247,0.48), 0 16px 38px rgba(0,0,0,0.65)'
        : isLeft
          ? '0 0 24px rgba(56,189,248,0.20), 0 16px 34px rgba(0,0,0,0.55)'
          : '0 0 24px rgba(168,85,247,0.20), 0 16px 34px rgba(0,0,0,0.55)';

  const pokemonName = pokemon?.display_name || pokemon?.pokemon_name || pokemon?.name || 'Pokémon';
  const artworkUrl = pokemon?.official_artwork_url || pokemon?.artwork_url || null;
  const spriteUrl = pokemon?.front_default_sprite || pokemon?.sprite_url || null;
  const baseStats = pokemon?.base_stats || pokemon?.pokemon_stats || null;

  return (
    <div
      data-testid={`clash-card-${side}`}
      data-card-role={role}
      data-card-state={cardState}
      data-strike-stage={strikeStage}
      style={{
        transform: cardTransform,
        '--duel-charge-dur': `${chargeDurMs}ms`,
        '--duel-lunge-dur': `${lungeDurMs}ms`,
        transition: reducedMotion
          ? 'opacity 180ms ease'
          : 'transform 160ms cubic-bezier(0.22, 1, 0.36, 1), opacity 240ms ease',
      }}
      className={`relative select-none ${isElevatedWinner ? 'z-30' : 'z-10'} ${extraClass}`}
    >
      {/* Floating Margin / Overpowered Delta Pill on Heavy Impact */}
      {isRevealed &&
        isLoser &&
        statDelta > 0 &&
        (phase === CLASH_PHASES.IMPACT ||
          phase === CLASH_PHASES.LOSER_SHATTER ||
          phase === CLASH_PHASES.VICTORY ||
          phase === CLASH_PHASES.ROUND_RESULT) && (
          <div
            data-testid="clash-delta-pill"
            className={`pointer-events-none absolute -top-3.5 left-1/2 -translate-x-1/2 z-40 whitespace-nowrap px-3 py-1 rounded-full border text-[10px] font-black uppercase tracking-widest shadow-[0_6px_22px_rgba(239,68,68,0.55)] ${
              victoryTier === 'dominant'
                ? 'bg-gradient-to-r from-rose-600 to-amber-500 border-amber-200/80 text-white'
                : 'bg-rose-600/95 border-rose-300/70 text-white'
            } ${reducedMotion ? '' : 'animate-promax-callout'}`}
          >
            {victoryTier === 'dominant'
              ? `OVERPOWERED! +${statDelta}`
              : `+${statDelta} ADVANTAGE`}
          </div>
        )}

      {/* Shattered Card Debris Canvas Engine */}
      <CardShatterEffect
        active={shatterActive}
        accentColor={strikeAccent}
        secondaryColor={strikeSecondary}
        strikeFrom={isLeft ? 'right' : 'left'}
        lowPower={lowPower}
        reducedMotion={reducedMotion}
      />

      {/* Collectible Frosted Glass Battle Card Frame */}
      <div
        style={{
          borderColor:
            isLoser && (phase === CLASH_PHASES.IMPACT || phase === CLASH_PHASES.LOSER_SHATTER)
              ? '#ef4444'
              : borderColor,
          boxShadow: glowShadow,
        }}
        className={`relative overflow-hidden rounded-xl sm:rounded-2xl border-2 bg-[#0d1422]/75 backdrop-blur-md p-2 sm:p-5 space-y-1.5 sm:space-y-3 transition-opacity h-full flex flex-col justify-between ${
          showShatteredGhost ? 'opacity-45 grayscale-[0.45] brightness-75' : 'opacity-100'
        } ${
          isLoser &&
          !reducedMotion &&
          (phase === CLASH_PHASES.IMPACT || phase === CLASH_PHASES.LOSER_SHATTER)
            ? 'animate-promax-danger-border'
            : ''
        }`}
      >
        {showDominantBurst && !reducedMotion && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -inset-4 animate-victory-rays opacity-60"
            style={{
              background:
                'radial-gradient(circle at 50% 35%, rgba(251,191,36,0.34), rgba(16,185,129,0.14) 55%, transparent 75%)',
            }}
          />
        )}
        {/* Inner Foil Bevel & Glossy Top Highlight */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-[4px] rounded-xl border border-white/10"
        />
        <div
          aria-hidden="true"
          style={{
            background: `radial-gradient(circle at 50% 24%, ${borderColor}26 0%, transparent 66%)`,
          }}
          className="pointer-events-none absolute inset-0"
        />

        {/* Holographic Sheen on Winner / Draw */}
        {!reducedMotion &&
          ((isWinner && (phase === CLASH_PHASES.WINNER_CHARGE || phase === CLASH_PHASES.VICTORY)) ||
            (isDraw && (phase === CLASH_PHASES.DRAW_CHARGE || phase === CLASH_PHASES.DRAW_RETURN))) && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-white/18 to-transparent animate-clash-sheen"
            />
          )}

        {/* Crack Overlay when struck */}
        {crackIntensity && (
          <CardCrackOverlay
            intensity={crackIntensity}
            accentColor={strikeAccent}
            strikeOrigin={isLeft ? 'right' : 'left'}
          />
        )}

        {/* Trainer Header & Edge Pill */}
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-1 text-[9px] sm:text-[10px] font-black uppercase tracking-wider sm:tracking-widest">
          <span
            className={`px-1.5 sm:px-2 py-0.5 rounded-md border truncate max-w-[92px] sm:max-w-none ${
              isLeft
                ? 'bg-sky-500/15 border-sky-400/40 text-sky-200'
                : 'bg-rose-500/15 border-rose-400/40 text-rose-200'
            }`}
          >
            {trainerName}
          </span>
          {isRevealed && typeMultiplier > 1 && (
            <span className="px-1.5 sm:px-2 py-0.5 rounded-full bg-amber-400/20 border border-amber-400/50 text-amber-200">
              {typeMultiplier}×
            </span>
          )}
          {showWinnerCrown && (
            <span className="inline-flex items-center gap-0.5 px-1.5 sm:px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 font-black">
              <Crown className="w-2.5 h-2.5 sm:w-3 sm:h-3" /> Win
            </span>
          )}
          {showShatteredGhost && (
            <span className="inline-flex items-center gap-0.5 px-1.5 sm:px-2 py-0.5 rounded-full bg-rose-500/25 border border-rose-400/50 text-rose-200">
              <ShieldAlert className="w-2.5 h-2.5 sm:w-3 sm:h-3" /> KO
            </span>
          )}
        </div>

        {/* Artwork Window */}
        <div
          style={{
            background: `radial-gradient(circle at 50% 55%, ${typeTheme.primary}26 0%, rgba(7,11,21,0.72) 72%)`,
          }}
          className="relative z-10 mx-auto w-16 h-16 sm:w-40 sm:h-40 rounded-xl sm:rounded-2xl border border-white/15 flex items-center justify-center shadow-inner overflow-hidden backdrop-blur-sm"
        >
          <PokemonImage
            officialArtworkUrl={artworkUrl}
            frontSpriteUrl={spriteUrl}
            alt={pokemonName}
            className="w-14 h-14 sm:w-36 sm:h-36 object-contain drop-shadow-[0_14px_22px_rgba(0,0,0,0.75)]"
            eager
          />
        </div>

        {/* Name & Types */}
        <div className="relative z-10 text-center space-y-0.5 sm:space-y-1">
          <div className="font-display text-xs sm:text-xl font-black text-white tracking-tight truncate">
            {pokemonName}
          </div>
          {(pokemon?.primary_type || pokemon?.primaryType) && (
            <div className="flex justify-center">
              <PokemonTypes
                primaryType={pokemon.primary_type || pokemon.primaryType}
                secondaryType={pokemon.secondary_type || pokemon.secondaryType}
                size="xs"
              />
            </div>
          )}
        </div>

        {/* Optional Compact 6-Stat Mini Grid (used in PokéDraft Sim) */}
        {showMiniStats && baseStats && (
          <div className="relative z-10 grid grid-cols-2 sm:grid-cols-3 gap-0.5 sm:gap-1 text-[8px] sm:text-[9px] font-mono-num">
            {[
              { k: 'hp', label: 'HP' },
              { k: 'attack', label: 'ATK' },
              { k: 'defense', label: 'DEF' },
              { k: 'special_attack', label: 'SPA' },
              { k: 'special_defense', label: 'SPD' },
              { k: 'speed', label: 'SPE' },
            ].map(({ k, label }) => (
              <div key={k} className="rounded bg-slate-900/90 border border-slate-800 px-1.5 py-0.5 text-center">
                <span className="text-slate-500 mr-1">{label}</span>
                <strong className="text-slate-100">{baseStats[k] ?? '-'}</strong>
              </div>
            ))}
          </div>
        )}

        {/* Selected Category Stat Bar */}
        <div className="relative z-10 space-y-1 pt-1">
          <div className="flex items-center justify-between text-xs font-bold">
            <span className="text-slate-400 uppercase tracking-wider text-[10px]">{statLabel}</span>
            <span
              className={`font-mono-num text-2xl font-black ${
                !isRevealed
                  ? 'text-slate-500'
                  : isWinner && showWinnerCrown
                    ? 'text-amber-300'
                    : isLeft
                      ? 'text-cyan-300'
                      : 'text-rose-300'
              }`}
            >
              {isRevealed ? statValue : '???'}
            </span>
          </div>
          <div className="relative h-2.5 w-full rounded-full bg-slate-900/95 border border-slate-800 overflow-hidden">
            {/* Delayed white trail drain on impacted/shattered defender */}
            <div
              style={{
                width: isRevealed
                  ? isLoser && (phase === CLASH_PHASES.LOSER_SHATTER || showShatteredGhost)
                    ? `${Math.max(8, Math.round(statPct * 0.45))}%`
                    : `${statPct}%`
                  : '0%',
              }}
              className="absolute inset-y-0 left-0 bg-white/75 transition-all duration-1000"
            />
            <div
              style={{
                width: isRevealed
                  ? isLoser && (phase === CLASH_PHASES.IMPACT || phase === CLASH_PHASES.LOSER_SHATTER || showShatteredGhost)
                    ? `${Math.max(6, Math.round(statPct * 0.35))}%`
                    : `${statPct}%`
                  : '0%',
              }}
              className={`relative h-full transition-all duration-500 ${
                isWinner && (phase === CLASH_PHASES.WINNER_CHARGE || phase === CLASH_PHASES.WINNER_ATTACK || showWinnerCrown)
                  ? 'bg-gradient-to-r from-amber-300 via-orange-400 to-rose-400 shadow-[0_0_12px_rgba(251,191,36,0.75)]'
                  : isDraw
                    ? isLeft
                      ? 'bg-gradient-to-r from-cyan-400 to-sky-400'
                      : 'bg-gradient-to-r from-violet-400 to-amber-300'
                    : isLoser && (phase === CLASH_PHASES.IMPACT || phase === CLASH_PHASES.LOSER_SHATTER)
                      ? 'bg-gradient-to-r from-rose-600 to-red-400'
                      : isLeft
                        ? 'bg-sky-400'
                        : 'bg-rose-400'
              }`}
            />
          </div>
        </div>

        {/* Victory Badge Footer when card wins */}
        {showWinnerCrown && (
          <div className="relative z-10 flex items-center justify-center gap-1.5 pt-0.5 text-[10px] font-black uppercase tracking-widest text-amber-300">
            <Trophy className="w-3.5 h-3.5" /> Clash Victor
          </div>
        )}
      </div>
    </div>
  );
}
