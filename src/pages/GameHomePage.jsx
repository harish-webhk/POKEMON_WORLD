import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import confetti from 'canvas-confetti';
import {
  Bell,
  BookOpen,
  ChevronRight,
  Coins,
  Compass,
  Dna,
  Flame,
  Heart,
  History,
  Loader2,
  MessageSquare,
  Play,
  Settings,
  Sparkles,
  Star,
  Swords,
  Trophy,
  User,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { useProPass } from '../context/ProPassContext.tsx';
import AudioControls from '../components/AudioControls.tsx';
import PokeDropInCrest from '../components/PokeDropInCrest.tsx';
import PointerCompanion, {
  getSavedCompanionSettings,
  saveCompanionSettings,
} from '../components/home/PointerCompanion.tsx';
import { getAvatarUrl } from '../data/avatars.js';
import { useAuth } from '../hooks/useAuth.jsx';
import { usePokemonStorage } from '../hooks/usePokemonStorage.jsx';
import { useProgression } from '../hooks/useProgression.jsx';
import { formatUnreadBadgeLabel, useUnreadChatCount } from '../hooks/useUnreadChatCount.ts';
import { formatRaidSpotlightBadge, getDailySpotlightBoss } from '../data/dailyRaidBoard.ts';
import { NATIONAL_DEX_MAX } from '../data/nationalDex1025.js';
import { playSfx } from '../lib/audioEngine.ts';
import { prefetchRoute } from '../lib/routePrefetch.ts';
import { playSound } from '../services/soundManager.js';
import MascotImage from '../components/home/mascots/MascotImage.jsx';
import DailyLoopStrip from '../components/home/DailyLoopStrip.jsx';
import {
  DAILY_LOOP_STEPS,
  DAILY_LOOP_UPDATED_EVENT,
  readDailyLoopState,
} from '../utils/dailyLoopTracker.js';
import { openFeedbackModal } from '../components/FeedbackReportModal.tsx';

const HubSettingsCompanionModal = lazy(() =>
  import('../components/home/HubSettingsCompanionModal.tsx')
);

const LAST_MODE_STORAGE_KEY = 'pda_last_played_mode_v1';

const art = (id) =>
  `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${id}.png`;

const GRID_MODES = [
  // Row 1
  {
    id: 'pokegrid',
    route: 'pokegrid',
    badge: 'MATRIX',
    spotlightTag: 'Daily Pick',
    badgeClass: 'bg-emerald-500/25 border-emerald-400/60 text-emerald-200',
    accentBorder: 'hover:border-emerald-400/75',
    title: 'POKÉGRID // LOGIC MATRIX',
    desc: 'Solve the daily 3×3 Pokémon logic matrix.',
    image: '/images/card-pokegrid.jpg',
    popoutId: 133,
  },
  {
    id: 'exchange',
    route: 'exchange',
    badge: 'LINK TRADE',
    badgeClass: 'bg-sky-500/25 border-sky-400/60 text-sky-200',
    accentBorder: 'hover:border-sky-400/75',
    title: 'POKÉEXCHANGE // GLOBAL TRADE',
    desc: 'Trade globally via GTS, 1v1, or Wonder Trade.',
    image: '/images/card-pokeexchange.jpg',
    popoutId: 448,
  },
  {
    id: 'arena-3d',
    route: 'arena-3d',
    badge: 'LIVE BATTLE',
    badgeClass: 'bg-orange-500/25 border-orange-400/60 text-orange-200',
    accentBorder: 'hover:border-orange-400/75',
    title: 'POKÉMON ARENA 3D // BATTLE',
    desc: 'Command Pokémon in real-time tactical 3D battles.',
    image: '/images/card-arena-3d.jpg',
    popoutId: 6,
  },
  {
    id: 'pokequiz',
    route: 'pokequiz',
    badge: 'TRIVIA',
    spotlightTag: 'Start Here',
    badgeClass: 'bg-violet-500/25 border-violet-400/60 text-violet-200',
    accentBorder: 'hover:border-violet-400/75',
    title: 'POKÉQUIZ // TRIVIA CHALLENGE',
    desc: 'Test your lore and match knowledge.',
    image: '/images/card-pokequiz.jpg',
    popoutId: 65,
  },
  // Row 2
  {
    id: 'pokedex',
    route: 'pokedex',
    badge: 'CATALOGUE',
    badgeClass: 'bg-blue-500/25 border-blue-400/60 text-blue-200',
    accentBorder: 'hover:border-blue-400/75',
    title: 'POKÉDEX // WORLD CATALOGUE',
    desc: 'Explore 1,025+ species, stats, and evolutions.',
    image: '/assets/cards/pokedex-world-catalogue-bg.png',
    popoutId: 658,
  },
  {
    id: 'detail',
    route: 'detail',
    badge: 'DATA',
    badgeClass: 'bg-blue-600/30 border-blue-500/30 text-blue-200',
    accentBorder: 'hover:border-indigo-400/75',
    title: 'POKÉMON DETAILS // ANALYTICS',
    desc: 'In-depth base stats, movesets, and counters.',
    image: '/assets/cards/pokemon-analytics-bg.png',
    popoutId: 445,
  },
  {
    id: 'scale',
    route: 'scale',
    badge: 'LOGIC',
    badgeClass: 'bg-amber-500/25 border-amber-400/60 text-amber-200',
    accentBorder: 'hover:border-amber-400/75',
    title: 'POKÉMON SCALE // MYSTERY',
    desc: 'Discover mystery Pokémon through logical clues.',
    image: '/images/card-pokemon-scale.jpg',
    popoutId: 149,
  },
  {
    id: 'gauntlet',
    route: 'gauntlet',
    badge: 'SURVIVAL',
    badgeClass: 'bg-rose-500/25 border-rose-400/60 text-rose-200',
    accentBorder: 'hover:border-rose-400/75',
    title: 'GAUNTLET // ENDLESS SURVIVAL',
    desc: 'Face escalating waves of trainer challenges.',
    image: '/assets/banners/gauntlet-survival-zamazenta-bg.png',
    popoutId: 248,
  },
  // Row 3
  {
    id: 'draft-hub',
    route: 'draft-hub',
    badge: 'STRATEGY',
    badgeClass: 'bg-red-500/25 border-red-400/60 text-red-200',
    accentBorder: 'hover:border-red-400/75',
    title: 'POKÉDRAFT // COMPETITIVE',
    desc: 'Draft squads turn-by-turn and battle.',
    image: '/images/card-draft-charizards.png',
    popoutId: 212,
  },
  {
    id: 'auction-hub',
    route: 'auction-hub',
    badge: 'LIVE BIDDING',
    badgeClass: 'bg-amber-500/25 border-amber-400/60 text-amber-200',
    accentBorder: 'hover:border-amber-400/75',
    title: 'POKÉAUCTION // LIVE BIDDING',
    desc: 'Bid, collect, and trade Pokémon in live auctions.',
    image: '/images/card-auction-legendaries.jpg',
    popoutId: 484,
  },
  {
    id: 'pokepacks',
    route: 'pokepacks',
    badge: 'BOOSTER',
    badgeClass: 'bg-yellow-500/25 border-yellow-400/60 text-yellow-200',
    accentBorder: 'hover:border-yellow-400/75',
    title: 'POKÉPACKS // CARD SHOP',
    desc: 'Open card packs and build your collection.',
    image: '/images/card-pokepacks-hero.jpg',
    popoutId: 151,
  },
  {
    id: 'history',
    route: 'history',
    badge: 'RECORD',
    badgeClass: 'bg-amber-600/25 border-amber-400/55 text-amber-100',
    accentBorder: 'hover:border-amber-400/75',
    title: 'DRAFT HISTORY // ARCHIVE',
    desc: 'Review your previous draft runs and records.',
    image: '/assets/cards/draft-history-archive-bg.png',
    popoutId: 59,
  },
];

const FUSION_MODE = {
  id: 'fusion',
  route: 'fusion',
  badge: 'GENE SPLICER',
  badgeClass: 'bg-violet-500/25 border-violet-400/60 text-violet-200',
  accentBorder: 'hover:border-violet-400/75',
  title: 'POKÉFUSION LAB // GENE SPLICER',
  desc: 'Splice two Pokémon into custom AI hybrids.',
  image: '/images/card-fusion-lab.jpg',
  popoutId: 150,
};

const HOME_MASCOTS = {
  'draft-hub': { kind: 'image', src: '/assets/mascots/charizard-x-draft.png', fallbackSrc: art(212), glow: 'drop-shadow-[0_6px_12px_rgba(0,0,0,0.65)]', className: '-top-8 -right-3 h-28 w-28 md:h-[112px] md:w-[112px]' },
  'auction-hub': { kind: 'image', src: art(890), fallbackSrc: art(890), glow: 'drop-shadow-[0_8px_16px_rgba(244,63,94,0.6)]' },
  fusion: { kind: 'image', src: art(10043), fallbackSrc: art(150), glow: 'drop-shadow-[0_8px_16px_rgba(167,139,250,0.6)]' },
  pokegrid: { kind: 'image', src: '/assets/mascots/sceptile-mega.png', fallbackSrc: art(10065), glow: 'drop-shadow-[0_6px_14px_rgba(34,197,94,0.38)] drop-shadow-[0_2px_8px_rgba(132,204,22,0.25)]', className: '-top-10 -right-4 h-28 w-28 md:h-[124px] md:w-[124px]' },
  exchange: { kind: 'image', src: '/assets/mascots/hoopa-exchange.png', fallbackSrc: art(720), glow: 'drop-shadow-[0_6px_14px_rgba(168,85,247,0.38)] drop-shadow-[0_2px_8px_rgba(250,204,21,0.28)]', className: '-top-8 -right-3 h-[124px] w-[124px] md:h-[144px] md:w-[144px]' },
  'arena-3d': {
    kind: 'pair',
    left: { src: '/assets/mascots/primal-groudon.png', fallbackSrc: art(10078) },
    right: { src: '/assets/mascots/primal-kyogre.png', fallbackSrc: art(10077) },
    glow: 'drop-shadow-[0_8px_16px_rgba(251,146,60,0.55)]',
  },
  pokequiz: { kind: 'image', src: art(10120), fallbackSrc: art(718), glow: 'drop-shadow-[0_8px_16px_rgba(45,212,191,0.6)]' },
  pokedex: { kind: 'image', src: '/assets/mascots/red-pokedex.png', fallbackSrc: art(151), glow: 'drop-shadow-[0_8px_16px_rgba(244,63,94,0.65)]' },
  detail: { kind: 'image', src: '/assets/mascots/deoxys-analytics.png', fallbackSrc: art(386), glow: 'drop-shadow-[0_4px_12px_rgba(239,68,68,0.35)] drop-shadow-[0_2px_8px_rgba(168,85,247,0.25)]', className: '-top-10 -right-3 h-[104px] w-[104px] md:h-[115px] md:w-[115px] motion-safe:transition-transform motion-safe:duration-300 group-hover:-translate-y-1.5 group-hover:scale-[1.05]' },
  scale: { kind: 'image', src: '/assets/mascots/greninja-scale.png', fallbackSrc: art(658), glow: 'drop-shadow-[0_8px_16px_rgba(34,211,238,0.55)]', className: '-top-8 -right-2 h-28 w-28 md:h-32 md:w-32' },
  gauntlet: null,
  pokepacks: { kind: 'image', src: '/assets/mascots/lake-trio.png', fallbackSrc: art(481), glow: 'drop-shadow-[0_8px_16px_rgba(244,114,182,0.55)]', className: '-top-7 -right-1 h-24 w-32 md:h-28 md:w-40' },
  history: { kind: 'image', src: '/assets/mascots/professor-oak.png', fallbackSrc: art(25), glow: 'drop-shadow-[0_8px_16px_rgba(251,191,36,0.45)]', className: '-top-8 right-2 h-28 w-28 md:h-32 md:w-32' },
  catch: { kind: 'image', src: '/assets/mascots/pikachu-ash-cap-catch.png', fallbackSrc: art(25), glow: 'drop-shadow-[0_4px_12px_rgba(250,204,21,0.38)] drop-shadow-[0_2px_8px_rgba(239,68,68,0.22)]', className: '-top-9 -right-3 h-24 w-24 md:h-[104px] md:w-[104px]' },
  raid: { kind: 'image', src: art(493), fallbackSrc: art(493), glow: 'drop-shadow-[0_6px_14px_rgba(253,224,71,0.38)]', className: '-top-7 -right-2 h-28 w-28 md:h-32 md:w-32' },
};

// Shared homepage registry. Card renderers consume these same mode definitions so
// responsive layouts can reorder modes without changing routes or artwork.
const GAME_MODES = [
  ...GRID_MODES,
  FUSION_MODE,
  {
    id: 'catch',
    route: 'catch',
    badge: 'EXPEDITION',
    badgeClass: 'bg-emerald-500/25 border-emerald-400/60 text-emerald-200',
    accentBorder: 'hover:border-emerald-400/75',
    title: 'POKÉMON CATCH // 3D EXPEDITION',
    desc: 'Catch across Generations 1–9 with seasons & weather.',
    image: '/images/card-pokemon-catch.jpg',
    popoutId: 25,
  },
  {
    id: 'raid',
    route: 'raid',
    badge: 'CO-OP BOSS',
    badgeClass: 'bg-amber-500/25 border-amber-400/60 text-amber-200',
    accentBorder: 'hover:border-amber-400/75',
    title: 'POKÉRAID // CO-OP RAID BOSS',
    desc: 'Team up 2–6 players vs. giant bosses & catch at equal CP.',
    image: '/assets/cards/pokeraid-stadium-bg.png',
    popoutId: 493,
  },
];
const MODE_BY_ID = Object.fromEntries(GAME_MODES.map((mode) => [mode.id, mode]));

function readLastPlayedMode() {
  if (typeof window === 'undefined') return 'home';
  try {
    return window.localStorage.getItem(LAST_MODE_STORAGE_KEY) || 'home';
  } catch {
    return 'home';
  }
}

function MascotLayer({ mascot, loading = 'lazy' }) {
  if (!mascot) return null;
  const baseClass = 'pointer-events-none select-none absolute -top-7 -right-3 z-20 h-24 w-24 object-contain md:h-[104px] md:w-[104px] motion-safe:transition-transform motion-safe:duration-300 group-hover:-translate-y-1';

  if (mascot.kind === 'pair') {
    return (
      <>
        <div className="pointer-events-none absolute -top-7 -left-2 z-20 h-[88px] w-[88px] md:h-[92px] md:w-[92px] motion-safe:transition-transform motion-safe:duration-300 group-hover:-translate-y-1">
          <MascotImage {...mascot.left} loading={loading} className={`h-full w-full object-contain ${mascot.glow || ''} ${mascot.left.flip ? 'scale-x-[-1]' : ''}`} />
        </div>
        <div className="pointer-events-none absolute -top-7 -right-2 z-20 h-[88px] w-[88px] md:h-[92px] md:w-[92px] motion-safe:transition-transform motion-safe:duration-300 group-hover:-translate-y-1">
          <MascotImage {...mascot.right} loading={loading} className={`h-full w-full object-contain ${mascot.glow || ''} ${mascot.right.flip ? 'scale-x-[-1]' : ''}`} />
        </div>
      </>
    );
  }

  return <MascotImage {...mascot} loading={loading} className={`${baseClass} ${mascot.className || ''} ${mascot.glow || ''}`} />;
}

function ModeCard({ mode, onLaunch, spanClass = '', loading = 'lazy', compact = false }) {
  const isArena3D = mode.id === 'arena-3d';
  const isGauntlet = mode.id === 'gauntlet';
  const hasExplicitMascot = Object.prototype.hasOwnProperty.call(HOME_MASCOTS, mode.id);
  const mascot = hasExplicitMascot
    ? HOME_MASCOTS[mode.id]
    : { kind: 'image', src: art(mode.popoutId), fallbackSrc: art(mode.popoutId) };
  const compactMascot = compact && mascot?.kind === 'image'
    ? { ...mascot, className: '-top-6 -right-1.5 h-12 w-12' }
    : mascot;

  return (
    <button
      type="button"
      data-game-card={mode.id}
      onClick={() => onLaunch(mode.route)}
      onPointerEnter={() => prefetchRoute(mode.route)}
      onFocus={() => prefetchRoute(mode.route)}
      onTouchStart={() => prefetchRoute(mode.route)}
      className={`group relative ${spanClass} rounded-2xl border border-white/15 ring-1 ring-inset ring-white/10 ${mode.accentBorder || 'hover:border-cyan-300/60'} bg-[#080d1a]/50 hover:bg-[#0b1326]/70 backdrop-blur-md ${compact ? 'p-2.5 min-h-[150px]' : 'p-4 min-h-[168px] lg:min-h-[176px]'} flex flex-col justify-between text-left overflow-visible shadow-[0_14px_38px_rgba(0,0,0,0.52)] transition-all duration-200 hover:-translate-y-1 hover:z-30 hover:shadow-[0_18px_42px_rgba(0,0,0,0.65),0_0_26px_rgba(56,189,248,0.22)] active:scale-[0.99] cursor-pointer`}
    >
      {/* Background Art Layer */}
      <div className="absolute inset-0 rounded-2xl overflow-hidden pointer-events-none">
        <img
          src={mode.image}
          alt=""
          loading={loading}
          decoding="async"
          className={`w-full h-full object-cover ${
            isGauntlet ? 'object-[12%_center] md:object-center' : 'object-center'
          } opacity-100 brightness-[1.03] saturate-[1.28] contrast-[1.04] group-hover:scale-105 transition-transform duration-500`}
        />
        {isGauntlet ? (
          <div
            aria-hidden="true"
            className="absolute inset-0"
            style={{
              background: 'linear-gradient(to top, rgba(10, 15, 28, 0.90), transparent 65%)',
            }}
          />
        ) : (
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-[#050914]/94 via-[#070d1c]/38 to-[#060b17]/22"
          />
        )}
        {/* Subtle Gaming HUD Top Specular Line & Corner Ticks */}
        <div
          aria-hidden="true"
          className="absolute inset-x-4 top-0 h-px bg-gradient-to-r from-transparent via-cyan-300/45 to-transparent opacity-60 group-hover:opacity-100 transition-opacity"
        />
        <span
          aria-hidden="true"
          className="absolute bottom-2 right-2 w-2.5 h-2.5 border-b-2 border-r-2 border-cyan-300/0 group-hover:border-cyan-300/75 rounded-br transition-colors"
        />
      </div>

      <MascotLayer mascot={compactMascot} loading={loading} />

      {isGauntlet ? (
        <span
          data-testid="gauntlet-survival-badge"
          style={{
            position: 'absolute',
            top: '12px',
            right: '12px',
            zIndex: 20,
            background: 'rgba(10, 15, 28, 0.82)',
            border: '1px solid rgba(255, 255, 255, 0.2)',
            backdropFilter: 'blur(6px)',
          }}
          className="inline-block px-2.5 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider text-rose-200 shadow-[0_4px_14px_rgba(0,0,0,0.45)]"
        >
          {mode.badge}
        </span>
      ) : (
        !isArena3D && mode.badge && (
          <div className={`relative z-10 flex flex-wrap items-center gap-1.5 ${compact ? 'pr-12' : 'pr-24'}`}>
            <span className={`inline-block px-2.5 py-0.5 rounded-full border backdrop-blur-md text-[9px] font-black uppercase tracking-wider shadow-[0_4px_12px_rgba(0,0,0,0.45)] ${mode.badgeClass || 'bg-slate-900/75 border-white/25 text-slate-100'}`}>
              {mode.badge}
            </span>
            {mode.spotlightTag && (
              <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-amber-400/25 border border-amber-300/75 backdrop-blur-md text-[9px] font-black uppercase tracking-wider text-amber-100 shadow-[0_0_12px_rgba(251,191,36,0.35)]">
                ★ {mode.spotlightTag}
              </span>
            )}
          </div>
        )
      )}

      <div className={`relative z-10 mt-auto pt-6 ${compact ? 'pr-2' : 'pr-3'}`}>
        {isArena3D && (
          <div className="inline-flex self-start bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 text-[9px] font-black px-2.5 py-0.5 rounded-full uppercase tracking-wider mb-1.5 shadow-[0_0_14px_rgba(249,115,22,0.45)]">
            LIVE BATTLE
          </div>
        )}
        <div className="flex items-end justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className={`font-display ${compact ? 'text-[11px] line-clamp-2' : 'text-[13px] xl:text-sm truncate'} font-black uppercase tracking-wide text-white leading-tight drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]`}>
              {mode.title}
            </div>
            <p className={`${compact ? 'text-[9px] line-clamp-2' : 'text-[11px] line-clamp-1'} text-slate-200/90 leading-snug mt-1 drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)]`}>
              {mode.desc}
            </p>
          </div>
          {!compact && (
            <span
              aria-hidden="true"
              className="shrink-0 inline-flex items-center gap-0.5 text-[10px] font-black uppercase tracking-wider text-cyan-300 opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all duration-200"
            >
              PLAY <ChevronRight className="w-3 h-3" />
            </span>
          )}
        </div>
      </div>
    </button>
  );
}

function SplitHero({ onLaunch }) {
  const raidBadge = formatRaidSpotlightBadge(getDailySpotlightBoss().badgeText);
  return (
    <section
      aria-label="Featured Esports Modes"
      className="relative grid min-h-[268px] lg:min-h-[282px] grid-cols-2 overflow-hidden rounded-2xl border border-cyan-300/35 ring-1 ring-inset ring-white/10 bg-slate-950/65 shadow-[0_22px_64px_rgba(0,0,0,0.62),0_0_32px_rgba(34,211,238,0.12)]"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 z-20 h-[2px] bg-gradient-to-r from-cyan-400/75 via-amber-300/80 to-cyan-400/75"
      />
      <article className="group relative overflow-hidden border-r border-cyan-300/30 p-6 lg:p-8 flex flex-col justify-between">
        <img
          src="/images/card-draft-charizards.png"
          alt=""
          className="absolute inset-0 h-full w-full object-cover object-right opacity-100 brightness-105 saturate-[1.35] contrast-[1.04] transition-transform duration-500 group-hover:scale-105"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#050914]/92 via-[#070e1f]/55 to-transparent" />
        <MascotImage
          src="/assets/mascots/mega-charizard-x.png"
          fallbackSrc={art(6)}
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute -right-2 -top-4 z-20 h-40 w-40 object-contain drop-shadow-[0_10px_22px_rgba(34,211,238,0.5)] transition-transform duration-300 group-hover:-translate-y-1 group-hover:scale-[1.04] lg:h-48 lg:w-48"
        />
        <div className="relative z-10 flex h-full flex-col justify-between gap-5 pr-28 lg:pr-40 drop-shadow-[0_2px_6px_rgba(0,0,0,0.92)]">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-400/65 bg-rose-500/20 backdrop-blur-md px-3 py-1 text-[11px] font-black uppercase tracking-wider text-rose-200">
                <span className="w-1.5 h-1.5 rounded-full bg-rose-400 animate-pulse" />
                LIVE SEASON 4
              </span>
              <span className="rounded-full border border-cyan-300/60 bg-cyan-500/20 backdrop-blur-md px-3 py-1 text-[11px] font-black uppercase tracking-wider text-cyan-100">
                COMPETITIVE STRATEGY
              </span>
            </div>
            <h1 className="font-display mt-3.5 text-2xl font-black uppercase tracking-wide text-white lg:text-[1.75rem] leading-tight">
              POKÉDRAFT // COMPETITIVE STRATEGY
            </h1>
            <p className="mt-1.5 text-xs sm:text-sm text-slate-200/90 max-w-md leading-relaxed">
              Draft squads turn-by-turn, counter-pick opponents, and battle live.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onLaunch('draft-hub')}
              className="min-h-[42px] rounded-xl bg-gradient-to-r from-cyan-300 via-sky-300 to-cyan-400 hover:brightness-110 active:scale-[0.98] px-5 py-2 text-xs sm:text-sm font-black uppercase tracking-wider text-slate-950 shadow-[0_0_24px_rgba(34,211,238,0.38)] transition-all cursor-pointer"
            >
              ENTER DRAFT
            </button>
            <button
              type="button"
              onClick={() => onLaunch('create-room', 'draft')}
              className="min-h-[42px] rounded-xl border border-white/25 bg-slate-950/75 hover:bg-slate-900/90 hover:border-cyan-300/60 active:scale-[0.98] backdrop-blur-md px-5 py-2 text-xs sm:text-sm font-bold uppercase tracking-wider text-white transition-all cursor-pointer"
            >
              SETUP LOBBY
            </button>
          </div>
        </div>
      </article>

      <article className="group relative overflow-hidden p-6 lg:p-8 flex flex-col justify-between">
        <img
          src="/assets/cards/pokeraid-stadium-bg.png"
          alt=""
          className="absolute inset-0 h-full w-full object-cover opacity-100 brightness-105 saturate-[1.35] contrast-[1.04] transition-transform duration-500 group-hover:scale-105"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#050914]/92 via-[#070e1f]/55 to-transparent" />
        <MascotImage
          src={art(493)}
          fallbackSrc={art(493)}
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute -right-2 -top-4 z-20 h-40 w-40 object-contain drop-shadow-[0_10px_22px_rgba(253,224,71,0.42)] transition-transform duration-300 group-hover:-translate-y-1 group-hover:scale-[1.04] lg:h-48 lg:w-48"
        />
        <div className="relative z-10 flex h-full flex-col justify-between gap-5 pr-28 lg:pr-40 drop-shadow-[0_2px_6px_rgba(0,0,0,0.92)]">
          <div>
            <div
              data-testid="home-raid-spotlight-badge"
              className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/75 bg-amber-400/20 backdrop-blur-md px-3 py-1 text-[11px] font-black uppercase tracking-wider text-amber-100"
            >
              ◉ {raidBadge}
            </div>
            <h2 className="font-display mt-3.5 text-2xl font-black uppercase tracking-wide text-white lg:text-[1.75rem] leading-tight">
              POKÉRAID // CO-OP RAID BOSS
            </h2>
            <p className="mt-1.5 text-xs sm:text-sm text-slate-200/90 max-w-md leading-relaxed">
              Team up 2–6 players vs. giant bosses &amp; catch at equal CP.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onLaunch('raid')}
              className="min-h-[42px] rounded-xl bg-gradient-to-r from-amber-300 via-yellow-400 to-cyan-300 hover:brightness-110 active:scale-[0.98] px-5 py-2 text-xs sm:text-sm font-black uppercase tracking-wider text-slate-950 shadow-[0_0_24px_rgba(250,204,21,0.38)] transition-all cursor-pointer"
            >
              ENTER RAID
            </button>
            <button
              type="button"
              onClick={() => onLaunch('raid')}
              className="min-h-[42px] rounded-xl border border-white/25 bg-slate-950/75 hover:bg-slate-900/90 hover:border-amber-300/60 active:scale-[0.98] backdrop-blur-md px-5 py-2 text-xs sm:text-sm font-bold uppercase tracking-wider text-white transition-all cursor-pointer"
            >
              SETUP LOBBY
            </button>
          </div>
        </div>
      </article>
    </section>
  );
}

function CategoryRow({ title, ids, onLaunch, compact = false, accent = 'cyan' }) {
  const gridClass = compact
    ? 'grid grid-cols-3 lg:grid-cols-6 gap-3'
    : ids.length === 3
      ? 'grid grid-cols-3 gap-5'
      : 'grid grid-cols-4 gap-5';
  const barTone =
    accent === 'amber'
      ? 'from-amber-400 to-orange-500 shadow-[0_0_12px_rgba(251,191,36,0.55)]'
      : accent === 'emerald'
        ? 'from-emerald-400 to-cyan-400 shadow-[0_0_12px_rgba(52,211,153,0.5)]'
        : accent === 'violet'
          ? 'from-violet-400 to-fuchsia-400 shadow-[0_0_12px_rgba(167,139,250,0.5)]'
          : 'from-cyan-400 to-sky-500 shadow-[0_0_12px_rgba(34,211,238,0.55)]';
  return (
    <section aria-label={title} className="space-y-4">
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className={`w-1.5 h-5 rounded-full bg-gradient-to-b shrink-0 ${barTone}`}
        />
        <h2 className="font-display shrink-0 text-base lg:text-lg font-black uppercase tracking-[0.08em] text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.85)]">
          {title}
        </h2>
        <span className="px-2 py-0.5 rounded-md bg-slate-950/70 border border-white/15 font-mono-num text-[10px] font-bold uppercase tracking-wider text-cyan-200/85 shrink-0">
          {ids.length} Modes
        </span>
        <div className="h-px flex-1 bg-gradient-to-r from-cyan-300/40 via-white/15 to-transparent" />
      </div>
      <div className={`${gridClass} pt-2`}>
        {ids.map((id) => (
          <ModeCard key={id} mode={MODE_BY_ID[id]} onLaunch={onLaunch} compact={compact} />
        ))}
      </div>
    </section>
  );
}

export default function GameHomePage({ onNavigate }) {
  const { user, profile, isRegistered, activeTrainer, guestSession } = useAuth();
  const {
    activeSquad = [],
    pokecoins = 0,
    uniqueSpeciesCount = 0,
    caughtList = [],
    grantCrossModeReward,
  } = usePokemonStorage();
  const { bundle, submitMatchResult } = useProgression();
  const { isAdmin } = useProPass();
  const { unreadCount: unreadChatCount } = useUnreadChatCount({
    userId: user?.id || null,
    isRegistered: Boolean(isRegistered && user?.id),
  });
  const unreadBadgeText = formatUnreadBadgeLabel(unreadChatCount);

  const [companionSettings, setCompanionSettings] = useState(() => getSavedCompanionSettings());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [quickLaunchOpen, setQuickLaunchOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyRooms, setHistoryRooms] = useState([]);
  const [historyError, setHistoryError] = useState(null);

  const trainerHandle = useMemo(() => {
    const raw =
      profile?.username ||
      activeTrainer?.username ||
      activeTrainer?.displayName ||
      'mango_brave';
    return raw.startsWith('@') ? raw : `@${raw}`;
  }, [profile?.username, activeTrainer?.username, activeTrainer?.displayName]);

  const trainerLevel = Number(bundle?.progression?.level || 1);
  const xpIntoLevel = Number(bundle?.progression?.xpIntoLevel || 0);
  const xpForNext = Math.max(100, Number(bundle?.progression?.xpForNextLevel || 500));
  const xpPct = Math.min(100, Math.max(8, Math.round((xpIntoLevel / xpForNext) * 100)));
  const totalXp = Number(bundle?.progression?.totalXp || 0);

  const [dailyLoopCompletedCount, setDailyLoopCompletedCount] = useState(() => {
    const st = readDailyLoopState(user?.id || null);
    return DAILY_LOOP_STEPS.filter((s) => Boolean(st.completed?.[s.id])).length;
  });

  useEffect(() => {
    const syncLoopCount = () => {
      const st = readDailyLoopState(user?.id || null);
      setDailyLoopCompletedCount(
        DAILY_LOOP_STEPS.filter((s) => Boolean(st.completed?.[s.id])).length
      );
    };
    syncLoopCount();
    if (typeof window === 'undefined') return undefined;
    window.addEventListener(DAILY_LOOP_UPDATED_EVENT, syncLoopCount);
    window.addEventListener('storage', syncLoopCount);
    return () => {
      window.removeEventListener(DAILY_LOOP_UPDATED_EVENT, syncLoopCount);
      window.removeEventListener('storage', syncLoopCount);
    };
  }, [user?.id]);

  const handleClaimDailyLoopBonus = (reward) => {
    const coins = Number(reward?.coins || 250);
    const xp = Number(reward?.xp || 150);
    const items = reward?.items || { 'ultra-ball': 3, 'razz-berry': 2 };

    grantCrossModeReward?.({
      coins,
      xp,
      items,
      title: 'Daily Loop 3/3 Bonus Claimed!',
    });

    if (typeof submitMatchResult === 'function') {
      const todayKey = new Date().toISOString().slice(0, 10);
      submitMatchResult({
        matchId: `daily-loop-bonus-${todayKey}`,
        gameMode: 'daily_loop',
        outcome: 'win',
        xpOverride: xp,
      }).catch(() => {});
    }

    try {
      confetti({
        particleCount: 55,
        spread: 68,
        origin: { y: 0.25 },
        colors: ['#fbbf24', '#22d3ee', '#34d399', '#f472b6'],
      });
    } catch {
      // Ignore headless/SSR canvas-confetti errors
    }
  };

  const dailyMissions = Array.isArray(bundle?.dailyMissions) ? bundle.dailyMissions : [];
  const dailyDone = Math.max(
    dailyMissions.filter((m) => m?.completed || m?.claimed).length,
    dailyLoopCompletedCount
  );
  const dailyTotal = Math.max(3, dailyMissions.length || 3);
  const dnaCrystals = useMemo(
    () => 1420 + caughtList.length * 5,
    [caughtList.length]
  );
  const avatarSrc = getAvatarUrl(profile?.avatar_id || activeTrainer?.avatarId || 'pikachu');

  const launch = (route, param) => {
    playSound('navigate', { forceGesture: true });
    if (route === 'history') {
      openHistoryModal();
      return;
    }
    if (typeof window !== 'undefined' && route !== 'home') {
      try {
        window.localStorage.setItem(LAST_MODE_STORAGE_KEY, route);
      } catch {
        // Ignore storage errors
      }
    }
    onNavigate?.(route, param);
  };

  const openHistoryModal = async () => {
    setHistoryOpen(true);
    setHistoryError(null);
    setHistoryLoading(true);
    try {
      const { fetchCombinedDraftHistory } = await import('../services/roomService.js');
      const { items, remoteError } = await fetchCombinedDraftHistory({
        userId: user?.id || null,
        isRegistered,
        guestSession,
        limit: 20,
      });
      setHistoryRooms(Array.isArray(items) ? items : []);
      if (remoteError) setHistoryError(remoteError);
    } catch (err) {
      setHistoryError(err?.message || 'Unable to load draft history.');
    } finally {
      setHistoryLoading(false);
    }
  };

  const handleSaveCompanionSettings = (nextSettings) => {
    const saved = saveCompanionSettings(nextSettings);
    setCompanionSettings(saved);
  };

  const lastPlayed = readLastPlayedMode();

  return (
    <div
      data-testid="home-command-hub"
      className="home-command-hub relative w-full max-w-[1920px] mx-auto h-dvh min-h-dvh overflow-hidden flex flex-col justify-between px-3 sm:px-4 lg:px-6 pt-2.5 sm:pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] gap-2.5 sm:gap-3 text-slate-100 select-none bg-transparent"
    >
      {/* Locked Full-Bleed Static Kanto + Hoenn Starters & Mega Evolutions Homepage Background */}
      <div
        aria-hidden="true"
        data-testid="homepage-locked-background"
        className="fixed inset-0 -z-20 pointer-events-none select-none"
        style={{
          backgroundColor: '#070b14',
          backgroundImage: "url('/assets/homepage/homepage-starters-mega-bg.jpg')",
          backgroundSize: 'cover',
          backgroundPosition: 'center center',
          backgroundRepeat: 'no-repeat',
          backgroundAttachment: 'fixed',
          transform: 'none',
        }}
      />
      <div
        aria-hidden="true"
        className="fixed inset-0 -z-10 pointer-events-none select-none"
        style={{ backgroundColor: 'rgba(10, 15, 28, 0.56)' }}
      />

      {/* Interactive Cursor-Tracking Any-Pokémon Companion */}
      <PointerCompanion settings={companionSettings} />

      {/* 1 & 2. SCROLLABLE WORKSPACE (Header scrolls naturally — not frozen) */}
      <main
        className="home-command-hub-scroll flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-y-contain flex flex-col gap-y-5 md:gap-y-6 z-10 px-1 sm:px-2 md:px-4 pt-1 pb-28 md:pb-24"
        style={{ WebkitOverflowScrolling: 'touch' }}
      >
        {/* TOP COMMAND HEADER BAR */}
        <header className="shrink-0 relative z-30 w-full max-w-[1680px] mx-auto flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#0d1422]/75 backdrop-blur-xl border border-cyan-300/20 ring-1 ring-inset ring-white/10 px-4 py-2 shadow-[0_12px_40px_rgba(0,0,0,0.5)]">
          <button
            type="button"
            aria-label="Open settings"
            onClick={() => {
              playSfx('sfx-ui-select', { forceGesture: true });
              setSettingsOpen(true);
            }}
            className="absolute right-2.5 top-2.5 z-30 inline-flex h-9 w-9 items-center justify-center rounded-xl border border-amber-400/45 bg-slate-950/75 text-amber-300 shadow-[0_0_14px_rgba(251,191,36,0.16)] md:hidden"
          >
            <Settings className="h-4 w-4" />
          </button>

          {/* Left: Single-Row Trainer Identity + Inline Divider + 4 Compact Stat Pills */}
          <div className="flex flex-wrap items-center gap-3 min-w-0 pr-10 md:pr-0">
            <button
              type="button"
              data-testid="home-trainer-profile-btn"
              onClick={() => launch('profile')}
              title="Open Trainer Profile"
              aria-label="Open Trainer Profile"
              className="flex items-center gap-2.5 text-left group cursor-pointer shrink-0"
            >
              <PokeDropInCrest
                title="PokéDropIn"
                className="w-9 h-10 drop-shadow-[0_0_12px_rgba(34,211,238,0.4)] transition-transform duration-200 group-hover:scale-105 shrink-0"
              />
              <div className="min-w-0">
                <div className="text-[9px] font-black uppercase tracking-[0.22em] text-amber-300/90 leading-none">
                  POKÉDROPIN • WELCOME BACK
                </div>
                <div className="flex items-center gap-2 mt-0.5">
                  <span className="font-display text-sm sm:text-base font-black text-white group-hover:text-cyan-200 transition-colors truncate">
                    {trainerHandle}
                  </span>
                  <span className="font-mono-num text-[11px] font-black text-amber-300">
                    Lv.{trainerLevel}
                  </span>
                  <div className="hidden sm:block w-20 h-1.5 rounded-full bg-slate-800/90 overflow-hidden border border-white/10">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-amber-400 via-yellow-300 to-orange-400"
                      style={{ width: `${xpPct}%` }}
                    />
                  </div>
                </div>
              </div>
            </button>

            {/* Inline 4 Compact Stat Pills */}
            <div className="hidden md:flex items-center gap-1.5 pl-3 border-l border-white/10">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-950/75 border border-amber-400/40 text-xs">
                <Coins className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <span className="font-mono-num font-black text-amber-200">
                  {Number(pokecoins).toLocaleString()}
                </span>
              </div>

              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-950/75 border border-violet-400/40 text-xs">
                <Dna className="w-3.5 h-3.5 text-violet-300 shrink-0" />
                <span className="font-mono-num font-black text-violet-200">
                  {dnaCrystals.toLocaleString()}
                </span>
              </div>

              <button
                type="button"
                onClick={() => launch('squad')}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-950/75 hover:bg-slate-900 border border-blue-400/40 hover:border-blue-300/70 text-xs transition-colors cursor-pointer"
              >
                <span className="text-[10px] font-bold uppercase text-blue-300">SQUAD</span>
                <span className="font-mono-num font-black text-white">
                  {activeSquad.length}/6
                </span>
              </button>

              <button
                type="button"
                data-testid="home-dex-counter"
                onClick={() => launch('pokedex')}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-950/75 hover:bg-slate-900 border border-rose-400/40 hover:border-rose-300/70 text-xs transition-colors cursor-pointer"
              >
                <BookOpen className="w-3.5 h-3.5 text-rose-300 shrink-0" />
                <span className="font-mono-num font-black text-white">
                  {uniqueSpeciesCount.toLocaleString()}/{NATIONAL_DEX_MAX.toLocaleString()}
                </span>
              </button>
            </div>
          </div>

          {/* Right: Single-Row Vibrant 3-Button Cluster (DONATE • MUSIC & SFX • QUICK LAUNCH) */}
          <div className="hidden md:flex items-center gap-2 shrink-0">
            {isAdmin && (
              <button
                type="button"
                data-testid="home-admin-pill"
                onClick={() => launch('admin')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[38px] rounded-xl bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-500 hover:brightness-110 text-slate-950 font-display text-[11px] sm:text-xs font-black uppercase tracking-wider shadow-[0_0_20px_rgba(251,191,36,0.45)] flex-shrink-0 whitespace-nowrap cursor-pointer"
              >
                <Star className="w-3.5 h-3.5 fill-slate-950 shrink-0" />
                <span>ADMIN</span>
              </button>
            )}

            {/* Glowing Coral-to-Gold ♥ DONATE */}
            <button
              type="button"
              data-testid="home-donate-btn"
              onClick={() => launch('donate')}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 min-h-[38px] rounded-xl bg-gradient-to-r from-rose-500/90 via-amber-400 to-yellow-400 hover:brightness-110 text-slate-950 font-display text-[11px] sm:text-xs font-black uppercase tracking-wider shadow-[0_0_24px_rgba(251,191,36,0.45)] ring-1 ring-amber-200/70 flex-shrink-0 whitespace-nowrap transition-all cursor-pointer"
            >
              <Heart className="w-3.5 h-3.5 fill-slate-950 shrink-0" />
              <span>DONATE</span>
            </button>

            {/* Frosted Dark-Slate 🎵 MUSIC & SFX Dropdown */}
            <AudioControls variant="dropdown" />

            {/* Glowing Gold-to-Coral ⚡ QUICK LAUNCH */}
            <button
              type="button"
              data-testid="home-quick-launch-btn"
              onClick={() => setQuickLaunchOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 min-h-[38px] rounded-xl bg-gradient-to-r from-amber-400 via-orange-500 to-rose-500 hover:brightness-110 text-slate-950 font-display text-[11px] sm:text-xs font-black uppercase tracking-wider shadow-[0_0_22px_rgba(249,115,22,0.45)] flex-shrink-0 whitespace-nowrap transition-all cursor-pointer"
            >
              <Zap className="w-3.5 h-3.5 fill-slate-950 shrink-0" />
              <span>QUICK LAUNCH</span>
            </button>
          </div>
        </header>

        <div className="hidden md:flex md:flex-col md:gap-7 w-full max-w-[1680px] mx-auto">
          <DailyLoopStrip
            userId={user?.id || null}
            onLaunch={launch}
            onClaimBonus={handleClaimDailyLoopBonus}
          />
          <SplitHero onLaunch={launch} />
          <CategoryRow
            title="⚔ BATTLE ARENA & CO-OP RAIDS"
            ids={['draft-hub', 'raid', 'gauntlet', 'arena-3d']}
            onLaunch={launch}
            accent="cyan"
          />
          <CategoryRow
            title="🏪 MARKET, DRAFTS & TRADING"
            ids={['auction-hub', 'exchange', 'pokepacks', 'history']}
            onLaunch={launch}
            accent="amber"
          />
          <CategoryRow
            title="🗺 EXPLORATION & LABS"
            ids={['catch', 'pokedex', 'detail', 'fusion']}
            onLaunch={launch}
            accent="emerald"
          />
          <CategoryRow
            title="🧩 PUZZLES, LOGIC & TRIVIA"
            ids={['pokegrid', 'scale', 'pokequiz']}
            onLaunch={launch}
            accent="violet"
          />
        </div>
        {/* Mobile Daily Loop Strip */}
        <div className="md:hidden">
          <DailyLoopStrip
            userId={user?.id || null}
            onLaunch={launch}
            onClaimBonus={handleClaimDailyLoopBonus}
          />
        </div>

        {/* FEATURED SPOTLIGHT ROW (12 cols: 6 + 3 + 3) */}
        <section
          aria-label="Featured Modes"
          className="md:hidden grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 gap-y-8 md:gap-y-10 lg:min-h-[210px]"
        >
          {/* Card 1: PokéDraft Competitive Hero (6 cols) */}
          <div
            data-game-card="draft-hub"
            onClick={() => launch('draft-hub')}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => e.key === 'Enter' && launch('draft-hub')}
            className="group relative md:col-span-2 lg:col-span-2 min-h-[210px] rounded-2xl border border-cyan-300/45 hover:border-amber-300 bg-[#0d1422]/70 backdrop-blur-md p-4 flex flex-col justify-between overflow-visible shadow-[0_8px_32px_rgba(0,0,0,0.45)] transition-all hover:shadow-[0_0_32px_rgba(56,189,248,0.22)] cursor-pointer"
          >
            <div className="absolute inset-0 rounded-2xl overflow-hidden pointer-events-none">
              <img
                src="/images/card-draft-charizards.png"
                alt=""
                className="w-full h-full object-cover object-right opacity-100 brightness-105 saturate-150 contrast-[1.03] group-hover:scale-105 transition-transform duration-500"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/20 to-transparent" />
            </div>

            <div className="pointer-events-none absolute -top-10 -left-2 z-20 h-20 w-20 md:-top-7 md:-left-4 md:h-32 md:w-32">
              <MascotImage
                src="/assets/mascots/mega-charizard-y.png"
                fallbackSrc={art(6)}
                loading="eager"
                className="h-full w-full object-contain drop-shadow-[0_8px_18px_rgba(251,146,60,0.7)] motion-safe:transition-transform motion-safe:duration-300 group-hover:-translate-y-1"
              />
            </div>
            <div className="pointer-events-none absolute -top-10 -right-2 z-20 h-20 w-20 md:-top-7 md:-right-3 md:h-32 md:w-32">
              <MascotImage
                src="/assets/mascots/mega-charizard-x.png"
                fallbackSrc={art(6)}
                loading="eager"
                className="h-full w-full object-contain drop-shadow-[0_8px_18px_rgba(34,211,238,0.7)] motion-safe:transition-transform motion-safe:duration-300 group-hover:-translate-y-1"
              />
            </div>

            <div className="relative z-10 max-w-full space-y-1.5 pt-11 sm:max-w-[72%] sm:pt-0 sm:pl-28 md:pl-32 pr-20 md:pr-28">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-500/20 border border-red-300/65 text-[9px] font-black uppercase tracking-wider text-red-100">
                  <Swords className="w-2.5 h-2.5" /> STRATEGY
                </span>
                <span className="px-2 py-0.5 rounded-full bg-cyan-500/20 border border-cyan-300/45 text-[9px] font-bold uppercase tracking-wider text-cyan-100">
                  COMPETITIVE • LIVE
                </span>
              </div>
              <h1 className="font-display text-lg sm:text-xl xl:text-2xl font-black text-white leading-tight drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]">
                POKÉDRAFT // COMPETITIVE STRATEGY
              </h1>
              <p className="text-[11px] sm:text-xs text-slate-300 line-clamp-2 drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]">
                Draft squads turn-by-turn, counter-pick opponents, and battle live.
              </p>
            </div>

            <div className="relative z-10 flex flex-wrap items-center gap-2 pt-2 sm:pl-28 md:pl-32 pr-12 md:pr-20">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  playSfx('sfx-ui-select', { forceGesture: true });
                  launch('draft-hub');
                }}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-gradient-to-r from-amber-300 via-amber-400 to-orange-400 hover:brightness-110 text-slate-950 font-display text-xs font-black uppercase tracking-wider shadow-[0_0_20px_rgba(251,191,36,0.4)] cursor-pointer"
              >
                <Swords className="w-3.5 h-3.5" />
                ENTER DRAFT
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  launch('create-room', 'draft');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-950/75 hover:bg-slate-900 border border-white/20 text-xs font-bold text-slate-200 cursor-pointer"
              >
                <Settings className="w-3.5 h-3.5 text-slate-400" />
                Setup Lobby
              </button>
            </div>
          </div>

          {/* Card 2: Pokémon Catch // 3D Expedition (3 cols) */}
          <div
            data-game-card="catch"
            onClick={() => launch('catch')}
            onPointerEnter={() => prefetchRoute('catch')}
            onFocus={() => prefetchRoute('catch')}
            onTouchStart={() => prefetchRoute('catch')}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => e.key === 'Enter' && launch('catch')}
            className="order-3 group relative lg:col-span-1 min-h-[210px] rounded-2xl border border-emerald-400/45 hover:border-emerald-300 bg-[#0d1422]/70 backdrop-blur-md p-3.5 flex flex-col justify-between overflow-visible shadow-[0_8px_32px_rgba(0,0,0,0.45)] transition-all hover:shadow-[0_0_26px_rgba(52,211,153,0.28)] cursor-pointer"
          >
            <div className="absolute inset-0 rounded-2xl overflow-hidden pointer-events-none">
              <img
                src="/images/card-pokemon-catch.jpg"
                alt=""
                className="w-full h-full object-cover opacity-100 brightness-105 saturate-150 contrast-[1.03] group-hover:scale-105 transition-transform duration-500"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/20 to-transparent" />
            </div>

            <img
              src="/assets/mascots/pikachu-ash-cap-catch.png"
              alt=""
              aria-hidden="true"
              onError={(event) => { event.currentTarget.src = art(25); }}
              decoding="async"
              className="pointer-events-none select-none absolute -top-9 -right-3 z-20 h-[104px] w-[104px] object-contain drop-shadow-[0_4px_12px_rgba(250,204,21,0.38)] drop-shadow-[0_2px_8px_rgba(239,68,68,0.22)] motion-safe:transition-transform motion-safe:duration-300 group-hover:-translate-y-1.5 group-hover:scale-[1.05] md:h-[114px] md:w-[114px]"
            />

            <div className="relative z-10">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/25 border border-emerald-400/60 text-[9px] font-black uppercase tracking-wider text-emerald-200">
                <Compass className="w-2.5 h-2.5" /> 9 GENERATIONS
              </span>
            </div>

            <div className="relative z-10 space-y-1.5 pt-6">
              <h2 className="font-display text-sm xl:text-base font-black uppercase tracking-wide text-white leading-tight drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]">
                POKÉMON CATCH // 3D EXPEDITION
              </h2>
              <p className="text-[11px] text-slate-300 line-clamp-1 drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]">
                Catch across Generations 1–9 with seasons &amp; weather.
              </p>
              <span className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-emerald-400/20 border border-emerald-400/65 text-[10px] font-black uppercase tracking-wider text-emerald-200 group-hover:bg-emerald-400 group-hover:text-slate-950 transition-colors">
                🎯 CATCH NOW
              </span>
            </div>
          </div>

          {/* Card 3: PokéAuction // Live Bidding (3 cols) */}
          <div
            data-game-card="auction-hub"
            onClick={() => launch('auction-hub')}
            onPointerEnter={() => prefetchRoute('auction-hub')}
            onFocus={() => prefetchRoute('auction-hub')}
            onTouchStart={() => prefetchRoute('auction-hub')}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => e.key === 'Enter' && launch('auction-hub')}
            className="order-2 group relative lg:col-span-1 min-h-[210px] rounded-2xl border border-amber-400/45 hover:border-amber-300 bg-[#0d1422]/70 backdrop-blur-md p-3.5 flex flex-col justify-between overflow-visible shadow-[0_8px_32px_rgba(0,0,0,0.45)] transition-all hover:shadow-[0_0_26px_rgba(251,191,36,0.28)] cursor-pointer"
          >
            <div className="absolute inset-0 rounded-2xl overflow-hidden pointer-events-none">
              <img
                src="/images/card-auction-legendaries.jpg"
                alt=""
                className="w-full h-full object-cover opacity-100 brightness-105 saturate-150 contrast-[1.03] group-hover:scale-105 transition-transform duration-500"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/20 to-transparent" />
            </div>

            <MascotImage
              src={art(890)}
              fallbackSrc={art(890)}
              loading="eager"
              alt=""
              className="pointer-events-none select-none absolute -top-7 -right-3 z-20 h-24 w-24 object-contain drop-shadow-[0_8px_18px_rgba(244,63,94,0.65)] motion-safe:transition-transform motion-safe:duration-300 group-hover:-translate-y-1 md:h-[104px] md:w-[104px]"
            />

            <div className="relative z-10">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/25 border border-amber-400/60 text-[9px] font-black uppercase tracking-wider text-amber-200">
                <Coins className="w-2.5 h-2.5" /> LIVE BIDDING
              </span>
            </div>

            <div className="relative z-10 space-y-1.5 pt-6">
              <h2 className="font-display text-sm xl:text-base font-black uppercase tracking-wide text-white leading-tight">
                POKÉAUCTION // LIVE BIDDING
              </h2>
              <p className="text-[11px] text-slate-300 line-clamp-1">
                Bid, collect, and trade Pokémon in live auctions.
              </p>
              <span className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-amber-400/20 border border-amber-400/65 text-[10px] font-black uppercase tracking-wider text-amber-200 group-hover:bg-amber-400 group-hover:text-slate-950 transition-colors">
                💰 ENTER AUCTION
              </span>
            </div>
          </div>
        </section>

        {/* ROW 2: PokéRaid featured beside PokéFusion and PokéGrid */}
        <section aria-label="Featured co-op modes" className="md:hidden grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 gap-y-8 md:gap-y-10">
        <section aria-label="PokéRaid co-op mode" className="relative md:col-span-2 lg:col-span-2 h-[196px] md:h-[210px] overflow-visible rounded-2xl border border-cyan-300/35 bg-[#07101e]/80 shadow-[0_12px_42px_rgba(0,0,0,0.5)] ring-1 ring-inset ring-amber-300/15 transition-all duration-300 hover:border-amber-300/65 hover:shadow-[0_0_30px_rgba(56,189,248,0.2)] group">
          <div className="absolute inset-0 overflow-hidden rounded-2xl pointer-events-none">
            <img
              src="/assets/cards/pokeraid-stadium-bg.png"
              alt="Dawn Wings Necrozma above a championship Pokémon raid stadium"
              loading="eager"
              decoding="async"
              className="h-full w-full object-cover object-[center_42%] transition-transform duration-500 ease-out group-hover:scale-[1.035] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
              onError={(event) => {
                event.currentTarget.style.display = 'none';
              }}
            />
            <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(6,12,26,0.94)_0%,rgba(6,12,26,0.78)_42%,rgba(6,12,26,0.25)_72%,rgba(6,12,26,0.4)_100%)] md:bg-[linear-gradient(90deg,rgba(6,12,26,0.92)_0%,rgba(6,12,26,0.74)_42%,rgba(6,12,26,0.22)_72%,rgba(6,12,26,0.35)_100%)]" />
            <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-[#06101d]/70 to-transparent md:hidden" />
          </div>
          <img
            src={art(493)}
            alt="Arceus"
            loading="lazy"
            decoding="async"
            className="pointer-events-none absolute -top-7 -right-2 z-20 h-[112px] w-[112px] object-contain drop-shadow-[0_6px_14px_rgba(253,224,71,0.38)] motion-safe:transition-transform motion-safe:duration-300 group-hover:-translate-y-1.5 group-hover:scale-[1.06] motion-reduce:transition-none motion-reduce:group-hover:translate-y-0 motion-reduce:group-hover:scale-100 sm:right-0 sm:h-[120px] sm:w-[120px] md:h-32 md:w-32"
          />
          <button
            type="button"
            aria-label="Enter PokéRaid co-op boss mode"
            onClick={() => {
              playSfx('sfx-ui-select', { forceGesture: true });
              launch('raid');
            }}
            onPointerEnter={() => prefetchRoute('raid')}
            onFocus={() => prefetchRoute('raid')}
            onTouchStart={() => prefetchRoute('raid')}
            className="absolute inset-0 z-20 rounded-2xl text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
          >
            <span className="sr-only">Enter PokéRaid</span>
          </button>
          <div className="relative z-10 flex h-full flex-col justify-between p-4 sm:p-5 md:gap-2 md:px-6">
            <div className="min-w-0 max-w-3xl">
              <div className="flex flex-wrap items-center gap-1.5 pr-28 md:pr-32">
                <span className="rounded-full border border-cyan-300/60 bg-cyan-500/20 px-2 py-0.5 text-[9px] font-black uppercase tracking-wider text-cyan-100">CO-OP • 2–6P</span>
                <span className="rounded-full border border-amber-300/70 bg-amber-400/25 px-2 py-0.5 text-[9px] font-black uppercase tracking-wider text-amber-100">
                  {formatRaidSpotlightBadge(getDailySpotlightBoss().badgeText)}
                </span>
              </div>
              <h2 className="mt-1 font-display text-base font-black uppercase tracking-wide text-white sm:text-lg md:text-xl">POKÉRAID</h2>
              <p className="max-w-xl text-[11px] leading-snug text-slate-200 sm:text-xs">Team up 2–6 players vs. giant bosses &amp; catch at equal CP.</p>
            </div>
            <div className="relative z-30 flex shrink-0 flex-wrap items-center gap-2 pt-2 md:pt-0">
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  playSfx('sfx-ui-select', { forceGesture: true });
                  launch('raid');
                }}
                className="min-h-[44px] rounded-xl bg-gradient-to-r from-amber-300 via-yellow-400 to-cyan-300 px-4 text-[11px] font-black uppercase tracking-wider text-slate-950 shadow-[0_0_20px_rgba(250,204,21,0.35)] transition-transform hover:scale-[1.03]"
              >
                ENTER RAID
              </button>
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  playSfx('sfx-ui-select', { forceGesture: true });
                  launch('raid');
                }}
                className="min-h-[44px] rounded-xl border border-white/25 bg-slate-950/65 px-4 text-[11px] font-black uppercase tracking-wider text-slate-100 transition-colors hover:border-cyan-300/70 hover:bg-cyan-500/15"
              >
                SETUP LOBBY
              </button>
            </div>
          </div>
        </section>

        <ModeCard mode={FUSION_MODE} onLaunch={launch} loading="eager" />
        <ModeCard mode={GRID_MODES[0]} onLaunch={launch} loading="eager" />
        </section>

        {/* ROWS 3–5: Remaining modes */}
        <section
          aria-label="All Game Modes"
          data-testid="home-all-modes-grid"
          className="md:hidden flex-1 min-h-0 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 gap-y-8 md:gap-y-10"
        >
          {[
            GRID_MODES[1],
            GRID_MODES[2],
            GRID_MODES[3],
            GRID_MODES[4],
            GRID_MODES[5],
            GRID_MODES[6],
            GRID_MODES[7],
            GRID_MODES[10],
            GRID_MODES[11],
          ].map((mode) => (
            <ModeCard
              key={mode.id}
              mode={mode}
              onLaunch={launch}
              spanClass={mode.id === 'pokepacks' || mode.id === 'history' ? 'md:col-span-2 lg:col-span-2' : ''}
            />
          ))}
        </section>

        {/* Unofficial Fan-Project Legal Disclaimer & Legal Links (clear above desktop dock & mobile nav) */}
        <div className="w-full max-w-[1680px] mx-auto pt-3 pb-4 border-t border-white/10 space-y-1.5 text-center">
          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[11px] font-semibold text-slate-300">
            <a
              href="/about"
              onClick={(e) => {
                e.preventDefault();
                launch('about');
              }}
              className="hover:text-amber-300 transition-colors"
            >
              About Dev
            </a>
            <span aria-hidden="true" className="text-slate-600">•</span>
            <a
              href="/privacy"
              onClick={(e) => {
                e.preventDefault();
                launch('privacy');
              }}
              className="hover:text-cyan-300 transition-colors"
            >
              Privacy Policy
            </a>
            <span aria-hidden="true" className="text-slate-600">•</span>
            <a
              href="/terms"
              onClick={(e) => {
                e.preventDefault();
                launch('terms');
              }}
              className="hover:text-amber-300 transition-colors"
            >
              Terms of Service
            </a>
            <span aria-hidden="true" className="text-slate-600">•</span>
            <button
              type="button"
              data-testid="home-report-feedback-btn"
              onClick={() => openFeedbackModal()}
              className="text-cyan-300 hover:text-amber-300 transition-colors cursor-pointer"
            >
              Report Bug / Feedback
            </button>
          </div>
          <p
            data-testid="home-fan-project-disclaimer"
            className="text-[10px] sm:text-[11px] leading-relaxed text-slate-400/85"
          >
            Unofficial fan project. Pokémon and all related names/characters are trademarks of Nintendo, Game Freak, and The Pokémon Company.
          </p>
        </div>
      </main>

      {/* 3. BOTTOM TRAINER & COMMUNITY DOCK */}
      <footer className="fixed bottom-0 inset-x-0 z-40 hidden md:block bg-slate-950/92 backdrop-blur-xl border-t border-cyan-400/25 shadow-[0_-12px_40px_rgba(0,0,0,0.55)]">
        <div className="max-w-[1680px] mx-auto px-4 lg:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
        {/* Left: Trainer Mini-Avatar + Active Squad Strip + Daily Progress */}
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => launch('profile')}
            className="flex items-center gap-2 hover:opacity-90 cursor-pointer"
          >
            <img
              src={avatarSrc}
              alt={trainerHandle}
              className="w-8 h-8 rounded-full object-cover border border-amber-400/70 bg-slate-900"
            />
            <div className="text-left leading-tight">
              <div className="text-xs font-black text-white">
                {trainerHandle} <span className="text-amber-300 font-mono-num">• Lv.{trainerLevel}</span>
              </div>
              <div className="text-[10px] font-mono-num text-slate-400">
                XP {totalXp.toLocaleString()}
              </div>
            </div>
          </button>

          {/* Clickable Active Squad Sprite Strip */}
          <button
            type="button"
            onClick={() => launch('squad')}
            className="hidden sm:flex items-center gap-2 px-2.5 py-1 rounded-xl bg-slate-950/65 hover:bg-slate-900 border border-white/12 cursor-pointer"
          >
            <span className="text-[10px] font-black uppercase tracking-wider text-blue-300">
              ACTIVE SQUAD ({activeSquad.length}/6)
            </span>
            <div className="flex items-center -space-x-1">
              {activeSquad.slice(0, 6).map((p) => (
                <img
                  key={p.id}
                  src={p.artwork_url || art(p.species_id || p.pokemon_id || 25)}
                  alt={p.display_name || 'Pokémon'}
                  className="w-6 h-6 rounded-full bg-slate-900/90 border border-white/20 object-contain"
                />
              ))}
              {activeSquad.length === 0 && (
                <span className="text-[10px] text-slate-400">Add Pokémon</span>
              )}
            </div>
          </button>

          <div className="hidden xl:flex items-center gap-1.5 text-[11px] text-slate-300">
            <Flame className="w-3.5 h-3.5 text-orange-400" />
            <span>
              Daily Challenges:{' '}
              <strong className="text-amber-200 font-mono-num">
                {dailyDone}/{dailyTotal} Completed
              </strong>
            </span>
          </div>
        </div>

        {/* Right: Friends Hub, Friends Chat (with live unread dot) & Settings */}
        <div className="flex flex-wrap items-center justify-center sm:justify-end gap-2 w-full sm:w-auto">
          <button
            type="button"
            data-testid="dock-friends-hub-btn"
            onClick={() => launch('community')}
            onPointerEnter={() => prefetchRoute('community')}
            onFocus={() => prefetchRoute('community')}
            onTouchStart={() => prefetchRoute('community')}
            className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-4 min-h-[44px] rounded-xl bg-cyan-500/15 border border-cyan-400/45 text-cyan-200 hover:bg-cyan-500/25 text-[11px] sm:text-xs font-bold uppercase tracking-wider shadow-[0_0_16px_rgba(34,211,238,0.18)] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Users className="w-4 h-4 text-cyan-300 shrink-0" />
            <span>FRIENDS HUB</span>
          </button>

          <button
            type="button"
            data-testid="dock-friends-chat-btn"
            onClick={() => launch('friends-chat')}
            onPointerEnter={() => prefetchRoute('friends-chat')}
            onFocus={() => prefetchRoute('friends-chat')}
            onTouchStart={() => prefetchRoute('friends-chat')}
            aria-label={
              unreadChatCount > 0
                ? `Friends Chat (${unreadChatCount} unread messages)`
                : 'Friends Chat'
            }
            className="relative flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-4 min-h-[44px] rounded-xl bg-[#0d1422]/70 backdrop-blur-md border border-cyan-400/45 text-cyan-100 hover:bg-cyan-500/20 hover:border-cyan-300/70 text-[11px] sm:text-xs font-bold uppercase tracking-wider shadow-[0_0_16px_rgba(34,211,238,0.16)] transition-colors cursor-pointer whitespace-nowrap"
          >
            <MessageSquare className="w-4 h-4 text-cyan-300 shrink-0" />
            <span>FRIENDS CHAT</span>
            {unreadChatCount > 0 && (
              <span
                data-testid="dock-friends-chat-unread-badge"
                className="absolute -top-1.5 -right-1.5 min-w-[20px] h-[20px] px-1 rounded-full bg-rose-500 text-white font-mono-num text-[11px] font-black flex items-center justify-center ring-2 ring-[#070b14] shadow-[0_0_12px_rgba(244,63,94,0.65)] motion-safe:animate-pulse"
              >
                {unreadBadgeText}
              </span>
            )}
          </button>

          <button
            type="button"
            data-testid="home-settings-btn"
            onClick={() => {
              playSfx('sfx-ui-select', { forceGesture: true });
              setSettingsOpen(true);
            }}
            className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-4 min-h-[44px] rounded-xl bg-[#0d1422]/70 backdrop-blur-md border border-amber-400/40 text-amber-300 hover:bg-amber-400/15 text-[11px] sm:text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer whitespace-nowrap"
          >
            <Settings className="w-4 h-4 text-amber-300 shrink-0" />
            <span>SETTINGS</span>
          </button>
        </div>
        </div>
      </footer>

      {/* QUICK LAUNCH MODAL */}
      {quickLaunchOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md"
          onClick={() => setQuickLaunchOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-[#0d1422] border border-amber-400/55 p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Zap className="w-5 h-5 text-amber-300" />
                <h2 className="font-display text-base font-black uppercase tracking-wider text-white">
                  Quick Launch
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setQuickLaunchOpen(false)}
                className="p-1.5 rounded-lg bg-slate-900 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setQuickLaunchOpen(false);
                launch(lastPlayed);
              }}
              className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-amber-400 via-orange-500 to-rose-500 text-slate-950 font-display text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer"
            >
              <Play className="w-4 h-4 fill-slate-950" />
              Resume Last Played ({lastPlayed.toUpperCase()})
            </button>

            <div className="grid grid-cols-2 gap-2">
              {[
                { label: 'PokéCatch World', route: 'catch' },
                { label: 'PokéFusion Lab', route: 'fusion' },
                { label: 'PokéGrid Daily', route: 'pokegrid' },
                { label: 'PokéRaid • 2–6P Co-op Boss Raid', route: 'raid' },
                { label: 'Arena 3D', route: 'arena-3d' },
                { label: 'PokéExchange', route: 'exchange' },
              ].map((item) => (
                <button
                  key={item.route}
                  type="button"
                  onClick={() => {
                    setQuickLaunchOpen(false);
                    launch(item.route);
                  }}
                  className="py-2 px-3 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-white/10 text-xs font-bold text-slate-200 text-left cursor-pointer"
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => {
                  setQuickLaunchOpen(false);
                  launch('profile');
                }}
                className="flex-1 py-2 px-3 rounded-xl bg-slate-900/80 hover:bg-slate-800 border border-white/10 text-xs font-bold text-amber-200 inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <User className="w-3.5 h-3.5 text-amber-300" />
                <span>Trainer Profile</span>
              </button>
              <button
                type="button"
                data-testid="home-about-dev-btn"
                onClick={() => {
                  setQuickLaunchOpen(false);
                  launch('about');
                }}
                className="flex-1 py-2 px-3 rounded-xl bg-slate-900/80 hover:bg-slate-800 border border-white/10 text-xs font-bold text-cyan-200 inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Zap className="w-3.5 h-3.5 text-cyan-300" />
                <span>About Dev</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SETTINGS & ANY-POKÉMON COMPANION MODAL (Lazy-loaded on demand) */}
      {settingsOpen && (
        <Suspense fallback={null}>
          <HubSettingsCompanionModal
            open={settingsOpen}
            settings={companionSettings}
            onSave={handleSaveCompanionSettings}
            onClose={() => setSettingsOpen(false)}
          />
        </Suspense>
      )}

      {/* DRAFT HISTORY ARCHIVE MODAL */}
      {historyOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md"
          onClick={() => setHistoryOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl rounded-2xl bg-[#0d1422] border border-amber-400/50 p-5 space-y-4 shadow-2xl max-h-[82vh] flex flex-col"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <History className="w-5 h-5 text-amber-300" />
                <h2 className="font-display text-base font-black uppercase tracking-wider text-white">
                  Draft History Archive
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setHistoryOpen(false)}
                className="p-1.5 rounded-lg bg-slate-900 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2 pr-1">
              {historyLoading ? (
                <div className="py-10 flex items-center justify-center gap-2 text-xs text-slate-400">
                  <Loader2 className="w-4 h-4 animate-spin text-amber-300" />
                  Loading match archive...
                </div>
              ) : historyError ? (
                <div className="p-4 rounded-xl bg-rose-950/40 border border-rose-500/40 text-xs text-rose-200">
                  {historyError}
                </div>
              ) : historyRooms.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  No completed draft runs yet. Jump into PokéDraft or PokéAuction to record your first match!
                </div>
              ) : (
                historyRooms.map((room) => (
                  <div
                    key={room.id}
                    className="rounded-xl bg-slate-950/75 border border-white/10 p-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-black text-white truncate">
                        {room.room_name || room.name || 'Draft Match'}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {(room.game_mode || 'draft').toUpperCase()} • {room.status || 'completed'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setHistoryOpen(false);
                        launch('draft-hub');
                      }}
                      className="px-3 py-1 rounded-lg bg-amber-400/20 border border-amber-400/50 text-[11px] font-bold text-amber-200 cursor-pointer shrink-0"
                    >
                      <Swords className="w-3 h-3 inline mr-1" />
                      Play Again
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
