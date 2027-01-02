import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Bot,
  Check,
  CloudRain,
  Dices,
  Flame,
  Home,
  MapPin,
  Shield,
  Snowflake,
  Sparkles,
  Star,
  Sun,
  Swords,
  Trophy,
  Wind,
} from 'lucide-react';
import { ARENA_2D_ENVIRONMENTS, getArenaEnvironment } from '../../arena2d/arena2dEnvironments.js';
import { CPU_DIFFICULTIES } from '../../battle/cpuDecisionEngine.js';
import { playSfx } from '../../lib/audioEngine.ts';
import { prefetchArena3DBattle } from '../../lib/routePrefetch.ts';
import { generateAutoCpuSquad } from '../../arena2d/cpuSquadSelection.js';
import PokemonImage from '../PokemonImage.jsx';
import PokemonTypes from '../PokemonTypes.jsx';
import ArenaBackButton from './ArenaBackButton.jsx';
import PrimaryActionDock from '../ui/PrimaryActionDock.tsx';
import CpuSquadPicker from './CpuSquadPicker.jsx';

const CPU_DIFFICULTY_DESCRIPTIONS = {
  easy: 'Relaxed pacing · Basic spacing',
  normal: 'Balanced AI · Strafes & attacks',
  hard: 'Tactical AI · Dodges projectiles',
  expert: 'Peak AI · Dodges & timed Protect',
};

const TYPE_AURA_STYLES = {
  psychic: {
    glow: 'radial-gradient(circle, rgba(192,132,252,0.45) 0%, rgba(126,34,206,0.08) 65%, transparent 100%)',
    hoverBorder: 'hover:border-fuchsia-400/55 hover:shadow-[0_10px_28px_rgba(192,132,252,0.22)]',
  },
  flying: {
    glow: 'radial-gradient(circle, rgba(56,189,248,0.45) 0%, rgba(14,165,233,0.08) 65%, transparent 100%)',
    hoverBorder: 'hover:border-sky-400/55 hover:shadow-[0_10px_28px_rgba(56,189,248,0.22)]',
  },
  dragon: {
    glow: 'radial-gradient(circle, rgba(129,140,248,0.48) 0%, rgba(245,158,11,0.12) 65%, transparent 100%)',
    hoverBorder: 'hover:border-indigo-400/55 hover:shadow-[0_10px_28px_rgba(129,140,248,0.24)]',
  },
  ground: {
    glow: 'radial-gradient(circle, rgba(245,158,11,0.45) 0%, rgba(180,83,9,0.1) 65%, transparent 100%)',
    hoverBorder: 'hover:border-amber-400/55 hover:shadow-[0_10px_28px_rgba(245,158,11,0.22)]',
  },
  fighting: {
    glow: 'radial-gradient(circle, rgba(244,63,94,0.42) 0%, rgba(56,189,248,0.12) 65%, transparent 100%)',
    hoverBorder: 'hover:border-rose-400/55 hover:shadow-[0_10px_28px_rgba(244,63,94,0.22)]',
  },
  steel: {
    glow: 'radial-gradient(circle, rgba(148,163,184,0.48) 0%, rgba(34,211,238,0.12) 65%, transparent 100%)',
    hoverBorder: 'hover:border-slate-300/55 hover:shadow-[0_10px_28px_rgba(148,163,184,0.22)]',
  },
  dark: {
    glow: 'radial-gradient(circle, rgba(139,92,246,0.45) 0%, rgba(30,27,75,0.16) 65%, transparent 100%)',
    hoverBorder: 'hover:border-violet-400/55 hover:shadow-[0_10px_28px_rgba(139,92,246,0.24)]',
  },
  fire: {
    glow: 'radial-gradient(circle, rgba(251,146,60,0.48) 0%, rgba(239,68,68,0.12) 65%, transparent 100%)',
    hoverBorder: 'hover:border-orange-400/55 hover:shadow-[0_10px_28px_rgba(251,146,60,0.24)]',
  },
  water: {
    glow: 'radial-gradient(circle, rgba(34,211,238,0.46) 0%, rgba(37,99,235,0.12) 65%, transparent 100%)',
    hoverBorder: 'hover:border-cyan-400/55 hover:shadow-[0_10px_28px_rgba(34,211,238,0.24)]',
  },
  grass: {
    glow: 'radial-gradient(circle, rgba(52,211,153,0.46) 0%, rgba(16,185,129,0.1) 65%, transparent 100%)',
    hoverBorder: 'hover:border-emerald-400/55 hover:shadow-[0_10px_28px_rgba(52,211,153,0.24)]',
  },
  electric: {
    glow: 'radial-gradient(circle, rgba(250,204,21,0.48) 0%, rgba(245,158,11,0.12) 65%, transparent 100%)',
    hoverBorder: 'hover:border-yellow-300/60 hover:shadow-[0_10px_28px_rgba(250,204,21,0.24)]',
  },
  ice: {
    glow: 'radial-gradient(circle, rgba(103,232,249,0.48) 0%, rgba(56,189,248,0.12) 65%, transparent 100%)',
    hoverBorder: 'hover:border-cyan-300/60 hover:shadow-[0_10px_28px_rgba(103,232,249,0.24)]',
  },
  ghost: {
    glow: 'radial-gradient(circle, rgba(168,85,247,0.46) 0%, rgba(76,29,149,0.14) 65%, transparent 100%)',
    hoverBorder: 'hover:border-purple-400/55 hover:shadow-[0_10px_28px_rgba(168,85,247,0.24)]',
  },
  fairy: {
    glow: 'radial-gradient(circle, rgba(244,114,182,0.46) 0%, rgba(217,70,239,0.12) 65%, transparent 100%)',
    hoverBorder: 'hover:border-pink-400/55 hover:shadow-[0_10px_28px_rgba(244,114,182,0.24)]',
  },
  rock: {
    glow: 'radial-gradient(circle, rgba(217,119,6,0.42) 0%, rgba(120,53,15,0.12) 65%, transparent 100%)',
    hoverBorder: 'hover:border-amber-400/50 hover:shadow-[0_10px_28px_rgba(217,119,6,0.22)]',
  },
  poison: {
    glow: 'radial-gradient(circle, rgba(192,132,252,0.44) 0%, rgba(147,51,234,0.12) 65%, transparent 100%)',
    hoverBorder: 'hover:border-purple-400/55 hover:shadow-[0_10px_28px_rgba(192,132,252,0.22)]',
  },
  bug: {
    glow: 'radial-gradient(circle, rgba(163,230,53,0.42) 0%, rgba(101,163,13,0.12) 65%, transparent 100%)',
    hoverBorder: 'hover:border-lime-400/55 hover:shadow-[0_10px_28px_rgba(163,230,53,0.22)]',
  },
  normal: {
    glow: 'radial-gradient(circle, rgba(226,232,240,0.36) 0%, rgba(148,163,184,0.1) 65%, transparent 100%)',
    hoverBorder: 'hover:border-cyan-300/45 hover:shadow-[0_10px_28px_rgba(34,211,238,0.18)]',
  },
};

function resolvePokemonArtworkUrls(p) {
  const rawId = Number(p?.species_id || p?.pokemon_id || p?.id || 0);
  const officialUrl =
    p?.official_artwork_url ||
    (rawId > 0
      ? `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${rawId}.png`
      : null);
  const spriteFallback =
    p?.front_default_sprite ||
    (rawId > 0
      ? `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${rawId}.png`
      : null);
  return { officialUrl, spriteFallback };
}

function getWeatherBadgeMeta(weather) {
  switch (String(weather || '').toLowerCase()) {
    case 'rain':
      return { label: 'Weather: Rain', icon: CloudRain, tone: 'text-sky-200 border-sky-300/40 bg-sky-950/65' };
    case 'sun':
      return { label: 'Weather: Sun', icon: Sun, tone: 'text-amber-200 border-amber-300/45 bg-orange-950/65' };
    case 'hail':
      return { label: 'Weather: Hail', icon: Snowflake, tone: 'text-cyan-100 border-cyan-300/45 bg-cyan-950/65' };
    case 'sandstorm':
      return { label: 'Weather: Sandstorm', icon: Wind, tone: 'text-amber-200 border-amber-400/45 bg-amber-950/65' };
    default:
      return { label: 'Balanced', icon: Sparkles, tone: 'text-emerald-200 border-emerald-300/35 bg-emerald-950/60' };
  }
}

function KeycapGroup({ keys, label, accentClass = 'text-white' }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="inline-flex items-center gap-1">
        {keys.map((k) => (
          <kbd
            key={k}
            className="inline-flex items-center justify-center min-w-[22px] h-[22px] px-1.5 rounded-md bg-white/[0.08] border border-white/20 shadow-[inset_0_-1px_0_rgba(0,0,0,0.45)] font-mono-num text-[10px] font-black text-white"
          >
            {k}
          </kbd>
        ))}
      </span>
      <span className={`text-[11px] font-bold ${accentClass}`}>{label}</span>
    </span>
  );
}

/**
 * Shared Arena 3D Battle Preparation & Arena Selection screen (`/arena-3d/prep`).
 * Cyan-to-Gold Frosted Glassmorphism shell, high-res Pokémon portrait cards with
 * full wrapping 4-move chips, rival strip, and 7 illustrated arena landscape cards.
 */
export default function Arena2DBattlePrep({
  mode = 'quick',
  teamA = [],
  teamBPreview = [],
  teamName = 'Squad Alpha',
  opponentName = 'PokéBot',
  initialArenaKey = 'grass',
  initialCpuDifficulty = 'normal',
  initialEnvEffects = true,
  cpuSquadConfig = null,
  playerSquad = [],
  onCpuSquadChange = null,
  backLabel = 'Back to Team Selection',
  intent = 'prep', // 'prep' | 'change-arena'
  hasLastResult = false,
  lastResultWon = false,
  onViewLastResult = null,
  onBack,
  onReturnHome,
  onStartBattle,
}) {
  const [arenaKey, setArenaKey] = useState(initialArenaKey || 'grass');
  const [cpuDifficulty, setCpuDifficulty] = useState(initialCpuDifficulty || 'normal');
  const [envEffects, setEnvEffects] = useState(Boolean(initialEnvEffects));
  const [focusedCardKey, setFocusedCardKey] = useState(null);
  const [failedArenaImgs, setFailedArenaImgs] = useState({});

  // Pre-warm Three.js + Arena 3D battle chunks and confirmed squad sprites while user picks arena
  useEffect(() => {
    prefetchArena3DBattle();
    if (typeof Image === 'undefined') return;
    const allUnits = [...(teamA || []), ...(teamBPreview || [])].slice(0, 12);
    for (const slot of allUnits) {
      const p = slot?.pokemon || slot;
      const pid = p?.species_id || p?.id || slot?.pokemon_id;
      const url =
        p?.official_artwork_url ||
        (pid
          ? `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${pid}.png`
          : null);
      if (url) {
        const img = new Image();
        img.decoding = 'async';
        img.src = url;
      }
    }
  }, [teamA, teamBPreview]);

  const selectedArena = getArenaEnvironment(arenaKey) || getArenaEnvironment('grass');
  const activeEnv = selectedArena;
  const supportsDifficulty = mode === 'cpu';

  const modeLabel =
    mode === 'cpu'
      ? 'VS CPU'
      : mode === 'story'
        ? 'Story Campaign'
        : mode === 'tower'
          ? 'Endless Tower'
          : mode === 'local' || mode === 'local-p2'
            ? 'Local 2-Player'
            : 'Quick Battle';

  const handleConfirmBattle = () => {
    // Single clean match-start fanfare (zero double-triggering)
    playSfx('sfx-match-start', { forceGesture: true });
    onStartBattle?.({
      arenaKey,
      cpuDifficulty,
      environmentEffectsEnabled: envEffects,
      cpuSquadConfig,
    });
  };

  const handleSelectArena = (key) => {
    playSfx('sfx-ui-select', { forceGesture: true });
    setArenaKey(key);
  };

  const handleToggleWeather = () => {
    playSfx('sfx-ui-select', { forceGesture: true });
    setEnvEffects((v) => !v);
  };

  const handlePreviewCardTap = (cardKey) => {
    playSfx('sfx-char-pick', { forceGesture: true });
    setFocusedCardKey(cardKey);
  };

  return (
    <div
      data-testid="arena-3d-prep-page"
      className="relative w-full max-w-6xl mx-auto px-3 sm:px-5 pt-14 sm:pt-5 pb-8 pl-dock-clearance space-y-4 overflow-x-hidden"
    >
      {/* TOP FROSTED GLASS COMMAND BAR */}
      <header className="flex flex-wrap items-center justify-between gap-2.5 sm:pr-28 lg:pr-0">
        <div className="flex flex-wrap items-center gap-2">
          <ArenaBackButton
            label={backLabel}
            fallbackRoute="arena-3d"
            fallbackParam={
              mode === 'story' ? 'story' : mode === 'tower' ? 'tower' : mode === 'cpu' ? 'cpu' : 'quick'
            }
            onClick={onBack}
            className="!min-h-[44px] !rounded-full !bg-[#0d1422]/60 !backdrop-blur-md !border-white/15 hover:!border-cyan-400/50"
          />
          <span className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-full bg-gradient-to-r from-emerald-500/20 via-cyan-500/20 to-teal-500/15 backdrop-blur-md border border-cyan-300/45 text-[11px] font-black uppercase tracking-wider text-cyan-200 shadow-[0_0_20px_rgba(34,211,238,0.22)]">
            <Sparkles className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
            <span>
              {intent === 'change-arena' ? 'Arena Selection' : 'Battle Preparation'} • {modeLabel}
            </span>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {hasLastResult && typeof onViewLastResult === 'function' && (
            <button
              type="button"
              onClick={() => {
                playSfx('sfx-ui-select', { forceGesture: true });
                onViewLastResult();
              }}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 rounded-full bg-amber-400/18 backdrop-blur-md border border-amber-300/55 text-xs font-extrabold text-amber-200 hover:bg-amber-400/28 hover:border-amber-200 shadow-[0_0_20px_rgba(251,191,36,0.24)] transition-all cursor-pointer"
            >
              <Trophy className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              <span>Last Match ({lastResultWon ? 'Victory' : 'Defeat'}) →</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              playSfx('sfx-ui-select', { forceGesture: true });
              onReturnHome?.();
            }}
            className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 rounded-full bg-[#0d1422]/60 backdrop-blur-md border border-white/15 hover:border-cyan-400/50 hover:bg-[#131d33]/75 text-xs font-bold text-slate-100 transition-all cursor-pointer"
          >
            <Home className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
            <span>Arena Home</span>
          </button>
        </div>
      </header>

      {/* MAIN FROSTED GLASSMORPHISM CONTAINER WITH 1PX CYAN-TO-GOLD GRADIENT RIM */}
      <div
        className="p-[1px] rounded-[24px] shadow-[0_24px_64px_rgba(0,0,0,0.48)]"
        style={{
          background:
            'linear-gradient(135deg, rgba(34,211,238,0.62), rgba(148,163,184,0.2) 48%, rgba(251,191,36,0.62))',
        }}
      >
        <div
          className="rounded-[23px] bg-[rgba(10,18,38,0.44)] backdrop-blur-xl backdrop-saturate-150 p-4 sm:p-6 space-y-5"
          style={{
            boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.18)',
          }}
        >
          {/* Title & Matchup Header */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/12 pb-4">
            <div className="min-w-0">
              <h1 className="font-display text-2xl sm:text-3xl font-black uppercase tracking-tight text-white drop-shadow-[0_2px_12px_rgba(0,0,0,0.65)]">
                <span className="bg-gradient-to-r from-white via-cyan-100 to-amber-200 bg-clip-text text-transparent">
                  {intent === 'change-arena' ? 'SELECT 3D ARENA ENVIRONMENT' : 'READY FOR THE 3D ARENA'}
                </span>
              </h1>
              <p className="text-xs sm:text-[13px] text-slate-200/85 mt-1">
                {supportsDifficulty
                  ? 'Review your confirmed squad, configure CPU difficulty & arena weather, then launch into 3D combat.'
                  : 'Review your confirmed squad, choose a 3D stadium environment & weather effects, then launch into battle.'}
              </p>
            </div>

            <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-[rgba(15,23,42,0.55)] backdrop-blur-md border border-white/15 shadow-[0_8px_24px_rgba(0,0,0,0.35)] text-xs shrink-0">
              <Swords className="w-4 h-4 text-amber-300 shrink-0" />
              <span className="font-extrabold text-cyan-200">{teamName}</span>
              <span className="text-slate-400 font-bold text-[10px] uppercase">vs</span>
              <span className="font-extrabold text-rose-300">
                {supportsDifficulty ? `PokéBot (${cpuDifficulty.toUpperCase()})` : opponentName}
              </span>
            </div>
          </div>

          {/* SECTION 1: YOUR CONFIRMED SQUAD — HIGH-RES PORTRAIT CARDS (3×2 DESKTOP, 1×6 MOBILE) */}
          <section className="rounded-2xl bg-[rgba(15,23,42,0.42)] backdrop-blur-md border border-white/12 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[11px] font-black uppercase tracking-[0.16em] text-cyan-200/90">
                Your Confirmed Squad ({teamA.length} Pokémon)
              </div>
              <span className="text-[10px] font-semibold text-slate-300/80 hidden sm:inline">
                Full 4-Move 3D Loadout Ready
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {teamA.map((slot, idx) => {
                const p = slot?.pokemon || slot;
                if (!p) return null;
                const primaryKey = String(p.primary_type || 'normal').toLowerCase();
                const aura = TYPE_AURA_STYLES[primaryKey] || TYPE_AURA_STYLES.normal;
                const { officialUrl, spriteFallback } = resolvePokemonArtworkUrls(p);
                const rawName = String(p.display_name || p.name || `Pokémon #${p.id}`);
                const hasStarPrefix = rawName.startsWith('★');
                const isStarred = hasStarPrefix || Boolean(p.is_shiny || slot?.is_shiny || slot?.isShiny);
                const cleanName = rawName.replace(/^★\s*/, '');
                const cardKey = `player-${p.id}-${idx}`;
                const isFocused = focusedCardKey === cardKey;
                const moves = Array.isArray(slot?.customMoves) ? slot.customMoves.slice(0, 4) : [];

                return (
                  <button
                    key={cardKey}
                    type="button"
                    data-testid={`prep-squad-card-${idx}`}
                    onClick={() => handlePreviewCardTap(cardKey)}
                    className={`group relative text-left rounded-2xl bg-[rgba(9,16,34,0.52)] backdrop-blur-md border p-3.5 flex items-center gap-3.5 transition-all duration-200 hover:-translate-y-0.5 cursor-pointer overflow-hidden ${
                      isFocused
                        ? 'border-cyan-300/75 shadow-[0_0_24px_rgba(34,211,238,0.28)]'
                        : `border-white/12 ${aura.hoverBorder}`
                    }`}
                  >
                    {/* Soft Radial Type-Colored Aura Behind Portrait */}
                    <div className="relative w-16 h-16 sm:w-20 sm:h-20 shrink-0 flex items-center justify-center">
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute -inset-2 rounded-full opacity-85 group-hover:opacity-100 transition-opacity"
                        style={{ background: aura.glow }}
                      />
                      <PokemonImage
                        officialArtworkUrl={officialUrl}
                        frontSpriteUrl={spriteFallback}
                        alt={cleanName}
                        eager
                        className="relative z-10 w-16 h-16 sm:w-20 sm:h-20 transition-transform duration-200 group-hover:scale-105"
                      />
                    </div>

                    {/* Name, Star, Type Pills & Full Wrapping 4-Move Chips */}
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {isStarred && (
                          <Star className="w-3.5 h-3.5 text-amber-300 fill-amber-300 shrink-0 drop-shadow-[0_0_8px_rgba(251,191,36,0.75)]" />
                        )}
                        <span className="font-display text-sm sm:text-base font-black text-white truncate">
                          {cleanName}
                        </span>
                      </div>

                      <PokemonTypes
                        primaryType={p.primary_type}
                        secondaryType={p.secondary_type}
                        size="xs"
                      />

                      {moves.length > 0 && (
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {moves.map((m, mIdx) => (
                            <span
                              key={`${cardKey}-m-${mIdx}`}
                              className="px-2 py-0.5 rounded-md bg-white/[0.07] border border-white/12 text-[10px] font-semibold text-slate-100 leading-tight whitespace-nowrap"
                            >
                              {m.display_name || m.name}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* SECTION 2: OPPONENT SQUAD PREVIEW (SLEEK 6-COLUMN RIVAL STRIP) */}
          {Array.isArray(teamBPreview) && teamBPreview.length > 0 && (
            <section className="rounded-2xl bg-[rgba(15,23,42,0.42)] backdrop-blur-md border border-rose-400/20 p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="text-[11px] font-black uppercase tracking-[0.16em] text-rose-300">
                  Opponent Squad Preview ({opponentName})
                </div>
                <span className="text-[10px] font-bold text-rose-200/75 uppercase tracking-wider">
                  {teamBPreview.length} Fighters
                </span>
              </div>

              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
                {teamBPreview.map((slot, idx) => {
                  const p = slot?.pokemon || slot;
                  if (!p) return null;
                  const { officialUrl, spriteFallback } = resolvePokemonArtworkUrls(p);
                  const oppName = String(p.display_name || p.name || `Rival #${idx + 1}`).replace(/^★\s*/, '');
                  const cardKey = `opp-${p.id}-${idx}`;
                  const isFocused = focusedCardKey === cardKey;

                  return (
                    <button
                      key={cardKey}
                      type="button"
                      data-testid={`prep-opponent-card-${idx}`}
                      onClick={() => handlePreviewCardTap(cardKey)}
                      className={`group rounded-xl bg-[rgba(15,12,28,0.52)] backdrop-blur-md border px-2.5 py-2.5 flex flex-col items-center justify-center gap-1.5 transition-all duration-200 hover:-translate-y-0.5 cursor-pointer ${
                        isFocused
                          ? 'border-amber-300/75 shadow-[0_0_20px_rgba(251,191,36,0.28)]'
                          : 'border-rose-400/20 hover:border-rose-400/55 hover:shadow-[0_0_20px_rgba(244,63,94,0.22)]'
                      }`}
                    >
                      <div className="relative w-12 h-12 sm:w-14 sm:h-14 flex items-center justify-center">
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute -inset-1 rounded-full opacity-60 group-hover:opacity-95 transition-opacity"
                          style={{
                            background:
                              'radial-gradient(circle, rgba(244,63,94,0.34) 0%, rgba(245,158,11,0.1) 65%, transparent 100%)',
                          }}
                        />
                        <PokemonImage
                          officialArtworkUrl={officialUrl}
                          frontSpriteUrl={spriteFallback}
                          alt={oppName}
                          eager
                          className="relative z-10 w-12 h-12 sm:w-14 sm:h-14 transition-transform duration-200 group-hover:scale-105"
                        />
                      </div>
                      <span className="text-[11px] font-extrabold text-slate-100 text-center truncate w-full">
                        {oppName}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* OPTIONAL CPU DIFFICULTY SELECTOR (VS CPU MODE) */}
          {supportsDifficulty && (
            <section className="rounded-2xl bg-[rgba(15,23,42,0.42)] backdrop-blur-md border border-white/12 p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-amber-300">
                <Bot className="w-4 h-4" />
                CPU Difficulty
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {CPU_DIFFICULTIES.map((diff) => {
                  const active = cpuDifficulty === diff;
                  return (
                    <button
                      key={diff}
                      type="button"
                      onClick={() => {
                        playSfx('sfx-ui-select', { forceGesture: true });
                        setCpuDifficulty(diff);
                      }}
                      aria-pressed={active}
                      className={`min-h-[44px] rounded-xl border p-3 text-left transition-all cursor-pointer ${
                        active
                          ? 'bg-gradient-to-br from-amber-300/95 via-amber-400 to-orange-400 text-slate-950 border-amber-200 shadow-[0_0_22px_rgba(251,191,36,0.35)]'
                          : 'bg-[rgba(10,18,38,0.52)] border-white/12 text-slate-100 hover:border-amber-300/50'
                      }`}
                    >
                      <div className="text-xs font-black uppercase tracking-wider">{diff}</div>
                      <div
                        className={`text-[10px] mt-0.5 ${
                          active ? 'text-slate-900 font-semibold' : 'text-slate-300/80'
                        }`}
                      >
                        {CPU_DIFFICULTY_DESCRIPTIONS[diff] || 'Solo Arena AI'}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {(mode === 'cpu' || mode === 'quick') && cpuSquadConfig && (
            <CpuSquadPicker
              config={cpuSquadConfig}
              playerSquad={playerSquad}
              compact={mode === 'quick'}
              onChange={(nextConfig) => {
                setCpuDifficulty(nextConfig.difficulty || cpuDifficulty);
                onCpuSquadChange?.(nextConfig);
              }}
              onReroll={() => {
                const autoSlots = (cpuSquadConfig.slots || []).map((slot) =>
                  slot.source === 'manual' ? slot : null
                );
                const generated = generateAutoCpuSquad({ difficulty: cpuDifficulty, playerSquad, size: 3 });
                let generatedIndex = 0;
                const slots = autoSlots.map((slot) => slot || generated[generatedIndex++]);
                onCpuSquadChange?.({ difficulty: cpuDifficulty, slots, mode: slots.some((slot) => slot.source === 'manual') ? 'mixed' : 'auto' });
              }}
              onReset={() => onCpuSquadChange?.({
                difficulty: cpuDifficulty,
                mode: 'auto',
                slots: generateAutoCpuSquad({ difficulty: cpuDifficulty, playerSquad, size: 3 }),
              })}
              onMirror={() => onCpuSquadChange?.({
                difficulty: cpuDifficulty,
                mode: 'manual',
                slots: playerSquad.slice(0, 3).map((slot) => ({ pokemonId: String(slot.pokemon_id || slot.pokemon?.id), source: 'manual' })),
              })}
            />
          )}

          {/* SECTION 3: 7 ILLUSTRATED ARENA ENVIRONMENT PICTURE CARDS */}
          <section
            data-testid="arena-environment-panel"
            className="relative rounded-2xl bg-[rgba(15,23,42,0.44)] backdrop-blur-md border border-white/12 p-4 space-y-3.5 overflow-hidden transition-colors duration-300"
            style={{
              backgroundImage: `radial-gradient(circle at 22% 15%, ${
                selectedArena.ambientTint || 'rgba(34,211,238,0.16)'
              }, transparent 62%)`,
            }}
          >
            {/* Dynamic Arena Header + Weather Toggle */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-2 min-w-0">
                <MapPin className="w-4 h-4 text-cyan-300 shrink-0" />
                <span
                  data-testid="selected-arena-heading"
                  className="text-xs sm:text-sm font-black uppercase tracking-wider text-cyan-200 truncate"
                >
                  Arena Environment ({selectedArena.name})
                </span>
              </div>

              <button
                type="button"
                data-testid="arena-weather-toggle"
                onClick={handleToggleWeather}
                aria-pressed={envEffects}
                className={`inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-1.5 rounded-full backdrop-blur-md border text-xs font-extrabold transition-all cursor-pointer ${
                  envEffects
                    ? 'bg-emerald-400/20 border-emerald-300/60 text-emerald-200 shadow-[0_0_18px_rgba(52,211,153,0.22)]'
                    : 'bg-[#0d1422]/65 border-white/15 text-slate-300 hover:border-white/30'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span>Arena FX / Weather: {envEffects ? 'ON' : 'OFF'}</span>
              </button>
            </div>

            {/* 7 Lush Illustrated Picture Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
              {ARENA_2D_ENVIRONMENTS.map((env) => {
                const active = arenaKey === env.key;
                const weatherMeta = getWeatherBadgeMeta(env.weather);
                const WeatherIcon = weatherMeta.icon;
                const imgFailed = Boolean(failedArenaImgs[env.key]);
                const isRandom = env.key === 'random';

                return (
                  <button
                    key={env.key}
                    type="button"
                    data-testid={`arena-card-${env.key}`}
                    onClick={() => handleSelectArena(env.key)}
                    aria-pressed={active}
                    className={`group relative min-h-[132px] sm:min-h-[144px] rounded-xl overflow-hidden border text-left transition-all duration-200 cursor-pointer flex flex-col justify-between p-2.5 ${
                      active
                        ? 'scale-[1.03] border-amber-300/90 ring-2 ring-cyan-300/90 shadow-[0_0_26px_rgba(34,211,238,0.42),0_0_16px_rgba(251,191,36,0.25)] z-10'
                        : 'border-white/15 hover:border-cyan-300/60 hover:-translate-y-0.5 hover:shadow-[0_10px_24px_rgba(0,0,0,0.45)]'
                    }`}
                    style={{
                      background: `linear-gradient(155deg, ${env.bgGradStart}, ${env.bgGradMid} 55%, ${env.bgGradEnd})`,
                    }}
                  >
                    {/* Full-Bleed Illustrated Arena Background */}
                    {!imgFailed && env.previewImage && (
                      <img
                        src={env.previewImage}
                        alt={env.name}
                        loading="eager"
                        decoding="async"
                        onError={() =>
                          setFailedArenaImgs((prev) => ({ ...prev, [env.key]: true }))
                        }
                        className="absolute inset-0 w-full h-full object-cover object-center transition-transform duration-300 group-hover:scale-110"
                      />
                    )}

                    {/* Bottom Readability Scrim + Subtle Top Sheen */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#040814]/95 via-[#070d1e]/42 to-black/15"
                    />

                    {/* Top Row: Selected Badge / Random Dice Emblem */}
                    <div className="relative z-10 flex items-start justify-between gap-1">
                      {active ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-gradient-to-r from-emerald-400 to-cyan-300 text-slate-950 text-[9px] font-black uppercase tracking-wider shadow-[0_0_12px_rgba(52,211,153,0.75)]">
                          <Check className="w-2.5 h-2.5 stroke-[3]" />
                          Selected
                        </span>
                      ) : (
                        <span />
                      )}

                      {isRandom && (
                        <span className="w-7 h-7 rounded-full bg-violet-500/35 backdrop-blur-md border border-amber-300/65 flex items-center justify-center shadow-[0_0_14px_rgba(167,139,250,0.65)]">
                          <Dices className="w-3.5 h-3.5 text-amber-200" />
                        </span>
                      )}
                    </div>

                    {/* Bottom Row: Bold Arena Name + Weather Pill */}
                    <div className="relative z-10 space-y-1">
                      <div className="font-display text-xs sm:text-[13px] font-black uppercase tracking-wider text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)] leading-tight">
                        {env.shortLabel}
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[9px] font-extrabold backdrop-blur-sm ${weatherMeta.tone}`}
                      >
                        <WeatherIcon className="w-2.5 h-2.5 shrink-0" />
                        <span className="truncate">{weatherMeta.label}</span>
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Frosted Keycap Controls Strip */}
            <div className="rounded-xl bg-[rgba(7,12,26,0.58)] backdrop-blur-md border border-white/10 px-3.5 py-2.5 flex flex-wrap items-center gap-x-4 gap-y-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-cyan-300">
                <Shield className="w-3.5 h-3.5 shrink-0" />
                Controls
              </span>
              <KeycapGroup keys={['W', 'A', 'S', 'D']} label="Move" accentClass="text-slate-200" />
              <KeycapGroup keys={['I', 'J', 'K', 'L']} label="Attacks" accentClass="text-amber-300" />
              <KeycapGroup keys={['H']} label="Protect" accentClass="text-cyan-300" />
              <KeycapGroup keys={['Q']} label="Switch" accentClass="text-emerald-300" />
              <KeycapGroup keys={['SPACE']} label="Pause" accentClass="text-slate-300" />
            </div>
          </section>

          <PrimaryActionDock
            dockTestId="arena-prep-action-dock"
            testId="arena-prep-start-battle-btn"
            variant="cyan"
            disabled={teamA.length === 0}
            label="LAUNCH BATTLE"
            disabledLabel="SELECT AT LEAST 1 POKÉMON TO LAUNCH BATTLE"
            ariaLabel="Continue and start Arena 3D battle"
            sublabel={`Continue · Start Battle · ${activeEnv?.shortLabel || activeEnv?.name || 'Grass'}`}
            icon={<Flame className="w-4 h-4" />}
            trailingIcon={<ArrowRight className="w-4 h-4" />}
            onClick={handleConfirmBattle}
            secondaryActions={
              <ArenaBackButton
                label="Back"
                fallbackRoute="arena-3d"
                fallbackParam={mode === 'cpu' ? 'cpu' : 'quick'}
                onClick={onBack}
                className="!min-h-[46px] !rounded-xl !bg-[#0d1422]/75 !backdrop-blur-md !border-white/15 hover:!border-cyan-400/50"
              />
            }
          />
        </div>
      </div>
    </div>
  );
}
