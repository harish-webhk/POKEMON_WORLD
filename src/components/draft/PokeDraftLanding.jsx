import { useCallback, useEffect, useState } from 'react';
import {
  Bot,
  Check,
  ChevronLeft,
  ChevronRight,
  Cpu,
  DoorOpen,
  Globe,
  History,
  KeyRound,
  Loader2,
  LogOut,
  Monitor,
  Play,
  RefreshCw,
  Sparkles,
  Swords,
  XCircle,
  Zap,
} from 'lucide-react';
import { CPU_DIFFICULTIES, getRoomStageLabel } from '../../battle/cpuDecisionEngine.js';
import { FORM_BADGE_STYLES, formatDexNumber } from '../../data/pokemonMeta.js';
import { fetchPokemonCatalogue } from '../../services/pokemonService.js';
import { normalizeInviteCode } from '../../services/roomService.js';
import { isSupabaseConfigured } from '../../services/supabaseClient.js';
import { playSound } from '../../services/soundManager.js';
import PokeDraftBackdrop from './PokeDraftBackdrop.jsx';
import DraftHistoryPanel from './DraftHistoryPanel.jsx';
import BackButton from '../BackButton.jsx';
import HowItWorksButton from '../tutorials/HowItWorksButton.jsx';
import AudioControls from '../AudioControls.tsx';
import PrimaryActionDock from '../ui/PrimaryActionDock.tsx';
import PokemonImage from '../PokemonImage.jsx';
import PokemonTypes from '../PokemonTypes.jsx';

const OFFICIAL_ARTWORK = (id) =>
  `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${id}.png`;
const FRONT_SPRITE = (id) =>
  `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${id}.png`;

export const FALLBACK_FEATURED_POKEMON = [
  {
    id: 384,
    species_id: 384,
    display_name: 'Rayquaza',
    primary_type: 'dragon',
    secondary_type: 'flying',
    form_classification: 'default',
    official_artwork_url: OFFICIAL_ARTWORK(384),
    front_default_sprite: FRONT_SPRITE(384),
    base_stat_total: 680,
    pokemon_stats: { hp: 105, attack: 150, defense: 90, special_attack: 150, special_defense: 90, speed: 95 },
  },
  {
    id: 150,
    species_id: 150,
    display_name: 'Mewtwo',
    primary_type: 'psychic',
    secondary_type: null,
    form_classification: 'default',
    official_artwork_url: OFFICIAL_ARTWORK(150),
    front_default_sprite: FRONT_SPRITE(150),
    base_stat_total: 680,
    pokemon_stats: { hp: 106, attack: 110, defense: 90, special_attack: 154, special_defense: 90, speed: 130 },
  },
  {
    id: 6,
    species_id: 6,
    display_name: 'Charizard',
    primary_type: 'fire',
    secondary_type: 'flying',
    form_classification: 'default',
    official_artwork_url: OFFICIAL_ARTWORK(6),
    front_default_sprite: FRONT_SPRITE(6),
    base_stat_total: 534,
    pokemon_stats: { hp: 78, attack: 84, defense: 78, special_attack: 109, special_defense: 85, speed: 100 },
  },
  {
    id: 445,
    species_id: 445,
    display_name: 'Garchomp',
    primary_type: 'dragon',
    secondary_type: 'ground',
    form_classification: 'default',
    official_artwork_url: OFFICIAL_ARTWORK(445),
    front_default_sprite: FRONT_SPRITE(445),
    base_stat_total: 600,
    pokemon_stats: { hp: 108, attack: 130, defense: 95, special_attack: 80, special_defense: 85, speed: 102 },
  },
  {
    id: 448,
    species_id: 448,
    display_name: 'Lucario',
    primary_type: 'fighting',
    secondary_type: 'steel',
    form_classification: 'default',
    official_artwork_url: OFFICIAL_ARTWORK(448),
    front_default_sprite: FRONT_SPRITE(448),
    base_stat_total: 525,
    pokemon_stats: { hp: 70, attack: 110, defense: 70, special_attack: 115, special_defense: 70, speed: 90 },
  },
  {
    id: 149,
    species_id: 149,
    display_name: 'Dragonite',
    primary_type: 'dragon',
    secondary_type: 'flying',
    form_classification: 'default',
    official_artwork_url: OFFICIAL_ARTWORK(149),
    front_default_sprite: FRONT_SPRITE(149),
    base_stat_total: 600,
    pokemon_stats: { hp: 91, attack: 134, defense: 95, special_attack: 100, special_defense: 100, speed: 80 },
  },
  {
    id: 658,
    species_id: 658,
    display_name: 'Greninja',
    primary_type: 'water',
    secondary_type: 'dark',
    form_classification: 'default',
    official_artwork_url: OFFICIAL_ARTWORK(658),
    front_default_sprite: FRONT_SPRITE(658),
    base_stat_total: 530,
    pokemon_stats: { hp: 72, attack: 95, defense: 67, special_attack: 103, special_defense: 71, speed: 122 },
  },
  {
    id: 94,
    species_id: 94,
    display_name: 'Gengar',
    primary_type: 'ghost',
    secondary_type: 'poison',
    form_classification: 'default',
    official_artwork_url: OFFICIAL_ARTWORK(94),
    front_default_sprite: FRONT_SPRITE(94),
    base_stat_total: 500,
    pokemon_stats: { hp: 60, attack: 65, defense: 60, special_attack: 130, special_defense: 75, speed: 110 },
  },
];

const FEATURED_FETCH_TIMEOUT_MS = 3500;

const HOW_TO_PLAY_STEPS = [
  {
    step: '01',
    title: 'Create or join a game',
    detail: 'Pick Online, Local Same-Device, or Player vs CPU.',
  },
  {
    step: '02',
    title: 'Take turns selecting Pokémon',
    detail: 'Draft strategically with real Pokédex stats, types, and filters.',
  },
  {
    step: '03',
    title: 'Complete your team and battle',
    detail: 'Complete your team and enter the supported battle or tournament flow.',
  },
];

const CPU_STRATEGY_HINTS = {
  easy: 'Casual AI · keeps most reveals with forgiving type balance.',
  normal: 'Balanced AI · filters weak draws and builds rounded type coverage.',
  hard: 'Tactical AI · enforces 455+ BST floor and avoids redundant primary types.',
  expert: 'Championship AI · targets 490+ BST, role synergy & strict type diversity.',
};

function HudCornerBrackets({ accent = 'cyan' }) {
  const colorClass =
    accent === 'amber'
      ? 'border-amber-400/85 drop-shadow-[0_0_8px_rgba(251,191,36,0.45)]'
      : 'border-[#20E6F0]/85 drop-shadow-[0_0_8px_rgba(32,230,240,0.45)]';
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-2xl overflow-hidden">
      <span className={`absolute top-0 left-0 w-4 h-4 border-t-2 border-l-2 rounded-tl-2xl ${colorClass}`} />
      <span className={`absolute top-0 right-0 w-4 h-4 border-t-2 border-r-2 rounded-tr-2xl ${colorClass}`} />
      <span className={`absolute bottom-0 left-0 w-4 h-4 border-b-2 border-l-2 rounded-bl-2xl ${colorClass}`} />
      <span className={`absolute bottom-0 right-0 w-4 h-4 border-b-2 border-r-2 rounded-br-2xl ${colorClass}`} />
    </div>
  );
}

function computeAccurateBst(statsObj, fallbackTotal) {
  if (!statsObj) return Number(fallbackTotal || 0);
  const parts = [
    statsObj.hp,
    statsObj.attack,
    statsObj.defense,
    statsObj.special_attack,
    statsObj.special_defense,
    statsObj.speed,
  ];
  if (parts.every((val) => val !== undefined && val !== null)) {
    return parts.reduce((sum, val) => sum + Number(val || 0), 0);
  }
  return Number(statsObj.base_stat_total ?? fallbackTotal ?? 0);
}

export default function PokeDraftLanding({
  onNavigate,
  queueState,
  queueSeconds,
  queueError,
  inviteCode,
  onInviteCodeChange,
  joining,
  joinError,
  onJoinSubmit,
  onFindHumanMatch,
  onCancelMatchmaking,
  cpuDifficulty = 'normal',
  onCpuDifficultyChange,
  startingCpu,
  cpuError,
  onStartCpuMatch,
  savedLocalDraft = null,
  activeOnlineRooms = [],
  onResumeActiveRoom = null,
  initialFeaturedList = null,
}) {
  const hasPreloadedFeatured = Array.isArray(initialFeaturedList) && initialFeaturedList.length > 0;
  const [featuredList, setFeaturedList] = useState(() =>
    hasPreloadedFeatured ? initialFeaturedList : FALLBACK_FEATURED_POKEMON
  );
  const [featuredIdx, setFeaturedIdx] = useState(0);
  const [featuredLoading, setFeaturedLoading] = useState(false);
  const [featuredError, setFeaturedError] = useState(null);
  const [featuredSource, setFeaturedSource] = useState(() =>
    hasPreloadedFeatured ? 'live' : 'fallback'
  );
  const [featuredRetryNonce, setFeaturedRetryNonce] = useState(0);
  const [localPlayerCount, setLocalPlayerCount] = useState(2);
  const [selectedMode, setSelectedMode] = useState('local'); // 'online' | 'local' | 'cpu'
  const [historyModalOpen, setHistoryModalOpen] = useState(false);

  const handleRetryFeatured = useCallback(() => {
    playSound('select', { forceGesture: true });
    setFeaturedRetryNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    if (hasPreloadedFeatured) {
      setFeaturedList(initialFeaturedList);
      setFeaturedSource('live');
      setFeaturedLoading(false);
      return undefined;
    }

    if (!isSupabaseConfigured()) {
      setFeaturedList(FALLBACK_FEATURED_POKEMON);
      setFeaturedSource('fallback');
      setFeaturedLoading(false);
      return undefined;
    }

    let cancelled = false;
    let timeoutId = null;
    setFeaturedLoading(true);
    setFeaturedError(null);

    const timeoutPromise = new Promise((_, reject) => {
      timeoutId = setTimeout(() => {
        reject(new Error('Catalogue request timed out'));
      }, FEATURED_FETCH_TIMEOUT_MS);
    });

    // Fetch real default-form catalogue entries with deterministic timeout + curated fallback
    Promise.race([
      fetchPokemonCatalogue({
        page: 1,
        pageSize: 36,
        sortBy: 'bst',
        sortDirection: 'desc',
        formClassification: 'default',
      }),
      timeoutPromise,
    ])
      .then((res) => {
        if (cancelled) return;
        const items = (res?.items || []).filter(
          (p) =>
            p &&
            p.form_classification === 'default' &&
            Boolean(p.official_artwork_url || p.front_default_sprite)
        );
        const fallbackItems = (res?.items || []).filter(
          (p) => p && Boolean(p.official_artwork_url || p.front_default_sprite)
        );
        const source = items.length > 0 ? items : fallbackItems;
        if (source.length > 0) {
          setFeaturedList(source.slice(0, 12));
          setFeaturedSource('live');
          setFeaturedIdx(0);
        } else {
          setFeaturedList(FALLBACK_FEATURED_POKEMON);
          setFeaturedSource('fallback');
          setFeaturedIdx(0);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setFeaturedError(err?.message || 'Catalogue unavailable');
          setFeaturedList(FALLBACK_FEATURED_POKEMON);
          setFeaturedSource('fallback');
          setFeaturedIdx(0);
        }
      })
      .finally(() => {
        if (timeoutId) clearTimeout(timeoutId);
        if (!cancelled) setFeaturedLoading(false);
      });

    return () => {
      cancelled = true;
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, [hasPreloadedFeatured, initialFeaturedList, featuredRetryNonce]);

  useEffect(() => {
    if (featuredList.length <= 1) return undefined;
    const timer = setInterval(() => {
      setFeaturedIdx((prev) => (prev + 1) % featuredList.length);
    }, 9000);
    return () => clearInterval(timer);
  }, [featuredList.length]);

  const configured = isSupabaseConfigured();
  const isConnected = Boolean(configured && !featuredError);
  const resumableDraft =
    savedLocalDraft && savedLocalDraft.phase !== 'results' ? savedLocalDraft : null;

  const featured = featuredList[featuredIdx] || null;
  const featuredStats = featured?.pokemon_stats || featured || {};
  const featuredBst = featured
    ? computeAccurateBst(featuredStats, featured?.base_stat_total)
    : null;
  const featuredFormBadge =
    featured?.form_classification && featured.form_classification !== 'default'
      ? FORM_BADGE_STYLES[featured.form_classification] || FORM_BADGE_STYLES.default
      : null;

  const goPrevFeatured = () => {
    if (featuredList.length <= 1) return;
    playSound('select', { forceGesture: true });
    setFeaturedIdx((prev) => (prev - 1 + featuredList.length) % featuredList.length);
  };

  const goNextFeatured = () => {
    if (featuredList.length <= 1) return;
    playSound('select', { forceGesture: true });
    setFeaturedIdx((prev) => (prev + 1) % featuredList.length);
  };

  return (
    <div className="lobby-page relative isolate min-h-dvh overflow-x-clip bg-[#070b14] text-slate-100">
      <PokeDraftBackdrop />

      <main className="relative z-20 max-w-[1520px] mx-auto px-3.5 sm:px-6 lg:px-8 py-4 sm:py-6 space-y-4 sm:space-y-5 pl-dock-clearance">
        {/* HERO HEADER */}
        <header className="space-y-3">
          <div className="flex flex-wrap items-start sm:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <BackButton fallbackRoute="home" onNavigate={onNavigate} />
                <HowItWorksButton modeId="pokedraft" onNavigate={onNavigate} />
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#0d1422]/75 backdrop-blur-md border border-white/15 text-[10px] font-black uppercase tracking-[0.2em] text-cyan-300">
                  <Swords className="w-3 h-3 text-amber-300" />
                  POKÉDROPIN · POKÉDRAFT
                </span>
              </div>
              <h1 className="font-display text-3xl sm:text-4xl lg:text-[2.6rem] font-black uppercase tracking-tight leading-none drop-shadow-[0_2px_14px_rgba(0,0,0,0.85)]">
                <span className="text-white">BUILD YOUR </span>
                <span className="text-amber-400 drop-shadow-[0_0_20px_rgba(251,191,36,0.35)]">
                  DREAM TEAM
                </span>
              </h1>
              <p className="text-xs sm:text-sm text-slate-200 drop-shadow-[0_1px_10px_rgba(0,0,0,0.9)]">
                Choose your Pokémon. Challenge your friends. Become the Champion.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {isConnected ? (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#0d1422]/60 backdrop-blur-md border border-emerald-400/45 text-[10px] font-black uppercase tracking-wider text-emerald-300">
                  <span className="online-dot" /> LIVE DATA
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#0d1422]/60 backdrop-blur-md border border-amber-400/45 text-[10px] font-black uppercase tracking-wider text-amber-300">
                  Offline
                </span>
              )}

              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full backdrop-blur-md border text-[10px] font-bold uppercase tracking-wider ${
                  isConnected
                    ? 'bg-[#0d1422]/60 border-cyan-400/40 text-cyan-200'
                    : 'bg-[#0d1422]/60 border-white/15 text-slate-300'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    isConnected ? 'bg-[#20E6F0]' : 'bg-slate-500'
                  }`}
                />
                {isConnected ? 'Connected' : 'Disconnected'}
              </span>

              <button
                type="button"
                data-testid="pokedraft-history-btn"
                onClick={() => {
                  playSound('select', { forceGesture: true });
                  setHistoryModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0d1422]/75 backdrop-blur-md border border-cyan-400/45 text-xs font-bold text-cyan-200 hover:bg-cyan-500/20 hover:border-cyan-300 transition-colors cursor-pointer"
              >
                <History className="w-3.5 h-3.5" />
                Draft History
              </button>

              <div className="hidden md:block">
                <AudioControls variant="compact" />
              </div>

              <button
                type="button"
                onClick={() => {
                  playSound('navigate', { forceGesture: true });
                  onNavigate('home');
                }}
                className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0d1422]/60 backdrop-blur-md border border-rose-400/45 text-xs font-bold text-rose-200 hover:bg-rose-500/20 hover:border-rose-400 transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Exit
              </button>
            </div>
          </div>

          <div className="relative h-px w-full bg-slate-800/90">
            <div
              aria-hidden="true"
              className="absolute left-0 top-0 h-[2px] w-48 rounded-full bg-gradient-to-r from-[#20E6F0] via-amber-400 to-[#F02B9B] shadow-[0_0_12px_rgba(32,230,240,0.45)]"
            />
          </div>
        </header>

        {/* SAVED LOCAL GAME BANNER (ONLY WHEN RESUMABLE — NO DUPLICATE TOP START BUTTONS) */}
        {resumableDraft && (
          <section aria-label="Saved Draft" className="flex items-stretch">
            <div className="relative flex-1 rounded-2xl bg-[#0d1422]/60 backdrop-blur-md border border-amber-400/35 ring-1 ring-inset ring-white/10 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 shadow-[0_12px_36px_rgba(0,0,0,0.4)]">
              <HudCornerBrackets accent="amber" />
              <div className="relative z-10 space-y-0.5">
                <div className="text-[11px] font-black uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  SAVED LOCAL GAME IN PROGRESS
                </div>
                <div className="text-xs text-slate-300 font-mono-num">
                  {resumableDraft.players?.length || 2} Players · Round{' '}
                  {resumableDraft.currentRound || 1} ({resumableDraft.picksCount || 0}/
                  {resumableDraft.totalPicks || 0} picks)
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  playSound('confirm', { forceGesture: true });
                  onNavigate('draft-local', 'resume');
                }}
                className="relative z-10 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-gradient-to-b from-amber-300 to-amber-400 hover:from-amber-200 hover:to-amber-300 text-slate-950 font-black text-[11px] uppercase tracking-wider shadow-[0_0_20px_rgba(251,191,36,0.32)] transition-all cursor-pointer shrink-0"
              >
                <Play className="w-3 h-3" fill="currentColor" />
                CONTINUE LOCAL GAME
              </button>
            </div>
          </section>
        )}

        {/* CENTRAL TWO-COLUMN WORKSPACE: MODE PANELS (LEFT) + FEATURED POKÉMON (RIGHT) */}
        <section
          aria-label="Draft Game Modes and Featured Showcase"
          className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch"
        >
          {/* LEFT COLUMN: 3 MODE PANELS */}
          <div className="xl:col-span-7 flex flex-col gap-4">
            {Array.isArray(activeOnlineRooms) && activeOnlineRooms.length > 0 && (
              <div className="rounded-xl bg-[#0d1422]/60 backdrop-blur-md border border-emerald-400/40 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5 shadow-lg">
                <div className="flex items-center gap-2 text-xs">
                  <DoorOpen className="w-4 h-4 text-emerald-300 shrink-0" />
                  <span className="font-bold text-emerald-200">
                    Active Online Match: {activeOnlineRooms[0].room_name || activeOnlineRooms[0].invite_code}
                  </span>
                  <span className="text-[11px] text-slate-300">
                    · {getRoomStageLabel(activeOnlineRooms[0])}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onResumeActiveRoom?.(activeOnlineRooms[0])}
                  className="px-3 py-1 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-black text-[11px] uppercase tracking-wider cursor-pointer transition-colors"
                >
                  Rejoin Room
                </button>
              </div>
            )}

            {/* 1. ONLINE MULTIPLAYER */}
            <div
              onClick={() => setSelectedMode('online')}
              data-testid="pokedraft-mode-online"
              data-selected={selectedMode === 'online' ? 'true' : 'false'}
              className={`relative rounded-2xl bg-[#0d1422]/60 backdrop-blur-md border transition-all p-5 space-y-3.5 shadow-[0_12px_36px_rgba(0,0,0,0.4)] cursor-pointer ${
                selectedMode === 'online'
                  ? 'border-[#20E6F0] ring-2 ring-[#20E6F0]/35 shadow-[0_0_28px_rgba(32,230,240,0.22)]'
                  : 'border-cyan-400/25 hover:border-cyan-400/55 ring-1 ring-inset ring-white/10'
              }`}
            >
              <HudCornerBrackets accent="cyan" />
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="w-9 h-9 rounded-full bg-cyan-500/15 border border-cyan-400/40 flex items-center justify-center text-[#20E6F0] shrink-0">
                    <Globe className="w-4 h-4" />
                  </span>
                  <div>
                    <h2 className="font-display text-base sm:text-lg font-black uppercase tracking-wide text-white leading-tight">
                      ONLINE MULTIPLAYER
                    </h2>
                    <p className="text-xs text-slate-300 mt-0.5">
                      Play with friends remotely via invite codes or pair in live human matchmaking.
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {selectedMode === 'online' && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#20E6F0]/20 border border-[#20E6F0]/70 text-[10px] font-black uppercase tracking-wider text-cyan-100">
                      <Check className="w-3 h-3" /> Selected
                    </span>
                  )}
                  <span className="px-2.5 py-0.5 rounded-full bg-[#070b14]/55 backdrop-blur-sm border border-cyan-400/35 text-[10px] font-bold text-cyan-200 whitespace-nowrap">
                    Remote 1v1
                  </span>
                </div>
              </div>

              {queueState === 'searching' ? (
                <div className="rounded-xl bg-cyan-500/10 border border-cyan-400/40 p-3 space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="inline-flex items-center gap-2 font-bold text-cyan-200">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Searching opponent...
                    </span>
                    <span className="font-mono-num font-bold text-cyan-300">{queueSeconds}s</span>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      playSound('click', { forceGesture: true });
                      onCancelMatchmaking?.();
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/15 border border-rose-500/40 text-[11px] font-bold text-rose-200 hover:bg-rose-500/25 cursor-pointer"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    Cancel Matchmaking
                  </button>
                </div>
              ) : (
                <div className="flex flex-col md:flex-row md:items-center gap-2.5">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedMode('online');
                      playSound('click', { forceGesture: true });
                      onFindHumanMatch?.();
                    }}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#070b14]/55 backdrop-blur-sm border border-[#20E6F0]/45 hover:border-[#20E6F0] text-cyan-200 hover:text-white font-bold text-xs hover:bg-cyan-500/15 transition-all cursor-pointer shrink-0"
                  >
                    <Zap className="w-3.5 h-3.5 text-[#20E6F0]" />
                    Quick Matchmaking
                  </button>

                  <form
                    onClick={(e) => e.stopPropagation()}
                    onSubmit={(e) => {
                      setSelectedMode('online');
                      playSound('click', { forceGesture: true });
                      onJoinSubmit?.(e);
                    }}
                    className="flex items-center gap-2 flex-1 min-w-0"
                  >
                    <div className="relative flex-1 min-w-0">
                      <KeyRound className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={inviteCode || ''}
                        onFocus={() => setSelectedMode('online')}
                        onChange={(e) => onInviteCodeChange?.(normalizeInviteCode(e.target.value))}
                        placeholder="Enter Invite Code..."
                        aria-label="Room invitation code"
                        className="w-full pl-8 pr-3 py-2.5 rounded-xl bg-[#070b14]/55 backdrop-blur-sm border border-white/10 font-mono-num text-xs tracking-wider uppercase text-amber-200 placeholder:text-slate-400 placeholder:normal-case placeholder:tracking-normal focus:outline-none focus:border-[#20E6F0] focus:ring-2 focus:ring-[#20E6F0]/20 transition-all"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={joining}
                      className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-white text-slate-950 font-black text-xs uppercase tracking-wider disabled:opacity-50 transition-colors cursor-pointer shrink-0"
                    >
                      {joining ? '...' : 'JOIN'}
                    </button>
                  </form>
                </div>
              )}

              {queueError && (
                <div role="alert" className="text-xs text-amber-300">
                  {queueError}
                </div>
              )}
              {joinError && (
                <div role="alert" className="text-xs text-rose-300">
                  {joinError}
                </div>
              )}
            </div>

            {/* 2. LOCAL MULTIPLAYER */}
            <div
              onClick={() => setSelectedMode('local')}
              data-testid="pokedraft-mode-local"
              data-selected={selectedMode === 'local' ? 'true' : 'false'}
              className={`relative rounded-2xl bg-[#0d1422]/60 backdrop-blur-md border transition-all p-5 space-y-3.5 shadow-[0_12px_36px_rgba(0,0,0,0.4)] cursor-pointer ${
                selectedMode === 'local'
                  ? 'border-amber-400 ring-2 ring-amber-400/35 shadow-[0_0_28px_rgba(251,191,36,0.22)]'
                  : 'border-amber-400/25 hover:border-amber-400/60 ring-1 ring-inset ring-white/10'
              }`}
            >
              <HudCornerBrackets accent="amber" />
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="w-9 h-9 rounded-full bg-amber-400/15 border border-amber-400/45 flex items-center justify-center text-amber-300 shrink-0">
                    <Monitor className="w-4 h-4" />
                  </span>
                  <div>
                    <h2 className="font-display text-base sm:text-lg font-black uppercase tracking-wide text-white leading-tight">
                      LOCAL MULTIPLAYER
                    </h2>
                    <p className="text-xs text-slate-300 mt-0.5">
                      Play together with 2–4 players on one screen. No second device or account required.
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {selectedMode === 'local' && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-400/20 border border-amber-400/70 text-[10px] font-black uppercase tracking-wider text-amber-100">
                      <Check className="w-3 h-3" /> Selected
                    </span>
                  )}
                  <span className="px-2.5 py-0.5 rounded-full bg-[#070b14]/55 backdrop-blur-sm border border-amber-400/35 text-[10px] font-bold text-amber-200 whitespace-nowrap">
                    Game Device: Pass &amp; Play
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="space-y-1.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-300">
                    Player Count
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {[2, 3, 4].map((cnt) => {
                      const active = localPlayerCount === cnt;
                      return (
                        <button
                          key={cnt}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            playSound('select', { forceGesture: true });
                            setLocalPlayerCount(cnt);
                            setSelectedMode('local');
                          }}
                          aria-pressed={active}
                          className={`px-3.5 py-2 rounded-xl text-xs font-extrabold border transition-all cursor-pointer ${
                            active
                              ? 'bg-amber-400 text-slate-950 border-amber-300 shadow-[0_0_18px_rgba(251,191,36,0.3)]'
                              : 'bg-[#070b14]/55 backdrop-blur-sm text-slate-200 border-white/10 hover:border-amber-400/50'
                          }`}
                        >
                          {cnt} Players
                        </button>
                      );
                    })}
                  </div>
                </div>

                <span className="text-[11px] font-semibold text-amber-200/85">
                  {selectedMode === 'local'
                    ? `Ready in bottom dock · ${localPlayerCount} Players`
                    : 'Click card to select Local Draft'}
                </span>
              </div>
            </div>

            {/* 3. PLAYER VS CPU */}
            <div
              onClick={() => setSelectedMode('cpu')}
              data-testid="pokedraft-mode-cpu"
              data-selected={selectedMode === 'cpu' ? 'true' : 'false'}
              className={`relative rounded-2xl bg-[#0d1422]/60 backdrop-blur-md border transition-all p-5 space-y-3.5 shadow-[0_12px_36px_rgba(0,0,0,0.4)] cursor-pointer ${
                selectedMode === 'cpu'
                  ? 'border-[#20E6F0] ring-2 ring-[#20E6F0]/35 shadow-[0_0_28px_rgba(32,230,240,0.22)]'
                  : 'border-cyan-400/25 hover:border-[#20E6F0]/60 ring-1 ring-inset ring-white/10'
              }`}
            >
              <HudCornerBrackets accent="cyan" />
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="w-9 h-9 rounded-full bg-cyan-500/15 border border-cyan-400/40 flex items-center justify-center text-[#20E6F0] shrink-0">
                    <Cpu className="w-4 h-4" />
                  </span>
                  <div>
                    <h2 className="font-display text-base sm:text-lg font-black uppercase tracking-wide text-white leading-tight">
                      PLAYER VS CPU
                    </h2>
                    <p className="text-xs text-slate-300 mt-0.5">
                      Choose your difficulty and challenge PokéBot in a tactical solo PokéDraft match.
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {selectedMode === 'cpu' && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#20E6F0]/20 border border-[#20E6F0]/70 text-[10px] font-black uppercase tracking-wider text-cyan-100">
                      <Check className="w-3 h-3" /> Selected
                    </span>
                  )}
                  <span className="px-2.5 py-0.5 rounded-full bg-[#070b14]/55 backdrop-blur-sm border border-cyan-400/35 text-[10px] font-bold text-cyan-200 whitespace-nowrap">
                    Solo Arena AI
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-end justify-between gap-3 pt-1">
                <div className="space-y-1.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-300">
                    CPU Difficulty
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {CPU_DIFFICULTIES.map((diff) => {
                      const active = cpuDifficulty === diff;
                      return (
                        <button
                          key={diff}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            playSound('select', { forceGesture: true });
                            onCpuDifficultyChange?.(diff);
                            setSelectedMode('cpu');
                          }}
                          aria-pressed={active}
                          className={`px-3 py-2 rounded-xl text-[11px] font-extrabold uppercase tracking-wider border transition-all cursor-pointer ${
                            active
                              ? 'bg-[#20E6F0]/20 text-white border-[#20E6F0] shadow-[0_0_16px_rgba(32,230,240,0.3)]'
                              : 'bg-[#070b14]/55 backdrop-blur-sm text-slate-200 border-white/10 hover:border-cyan-400/45'
                          }`}
                        >
                          {diff.toUpperCase()}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <span className="text-[11px] font-semibold text-cyan-200/85">
                  {selectedMode === 'cpu'
                    ? `Ready in bottom dock · ${String(cpuDifficulty).toUpperCase()} AI`
                    : 'Click card to select VS CPU'}
                </span>
              </div>

              {cpuError ? (
                <div role="alert" className="text-xs text-rose-300">
                  {cpuError}
                </div>
              ) : (
                <div className="text-[11px] text-slate-400/90">
                  {CPU_STRATEGY_HINTS[cpuDifficulty] || CPU_STRATEGY_HINTS.normal}
                </div>
              )}
            </div>
          </div>

          {/* RIGHT COLUMN: FEATURED POKÉMON SHOWCASE */}
          <aside
            aria-label="Featured Pokémon"
            className="relative xl:col-span-5 rounded-2xl bg-[#0d1422]/60 backdrop-blur-md border border-cyan-400/25 ring-1 ring-inset ring-white/10 p-5 flex flex-col justify-between gap-4 shadow-[0_12px_36px_rgba(0,0,0,0.4)]"
          >
            <HudCornerBrackets accent="cyan" />
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-[0.18em] text-cyan-200">
                <Sparkles className="w-3.5 h-3.5 text-[#20E6F0]" />
                FEATURED POKÉMON
              </div>

              <div className="flex items-center gap-1.5">
                {featured?.species_id && (
                  <span className="font-mono-num text-[10px] font-bold text-slate-300 mr-1">
                    {formatDexNumber(featured.species_id)}
                  </span>
                )}
                {featuredSource === 'fallback' && configured && (
                  <button
                    type="button"
                    onClick={handleRetryFeatured}
                    disabled={featuredLoading}
                    aria-label="Retry live featured Pokémon catalogue"
                    title="Retry live catalogue"
                    className="inline-flex items-center gap-1 px-2 h-7 rounded-lg bg-[#070b14]/55 backdrop-blur-sm border border-amber-400/40 hover:border-amber-300 text-[10px] font-bold text-amber-200 disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    <RefreshCw className={`w-3 h-3 ${featuredLoading ? 'animate-spin' : ''}`} />
                    <span>Retry</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={goPrevFeatured}
                  disabled={featuredList.length <= 1}
                  aria-label="Previous featured Pokémon"
                  className="w-7 h-7 rounded-lg bg-[#070b14]/55 backdrop-blur-sm border border-white/10 hover:border-[#20E6F0] flex items-center justify-center text-slate-200 hover:text-white disabled:opacity-40 transition-colors cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={goNextFeatured}
                  disabled={featuredList.length <= 1}
                  aria-label="Next featured Pokémon"
                  className="w-7 h-7 rounded-lg bg-[#070b14]/55 backdrop-blur-sm border border-white/10 hover:border-[#20E6F0] flex items-center justify-center text-slate-200 hover:text-white disabled:opacity-40 transition-colors cursor-pointer"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {featured ? (
              <div className="flex-1 flex flex-col justify-between gap-4">
                <div className="relative flex-1 min-h-[290px] rounded-2xl bg-[#070b14]/45 backdrop-blur-sm border border-cyan-400/20 p-5 flex flex-col items-center justify-center text-center overflow-hidden">
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_62%,rgba(251,191,36,0.18),rgba(32,230,240,0.14)_38%,transparent_72%)]"
                  />
                  {/* Holographic vertical stage light cone */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-12 bottom-20 top-4 bg-gradient-to-t from-amber-400/18 via-[#20E6F0]/10 to-transparent blur-xl"
                  />

                  <div className="relative z-10 flex flex-col items-center">
                    <div className="relative flex items-center justify-center pb-3">
                      {/* Glowing concentric holographic rings anchored directly under Pokémon artwork */}
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute bottom-0 left-1/2 -translate-x-1/2 w-56 h-12 rounded-[100%] border border-[#20E6F0]/60 bg-[#20E6F0]/10 shadow-[0_0_26px_rgba(32,230,240,0.35)]"
                      />
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute bottom-1.5 left-1/2 -translate-x-1/2 w-40 h-8 rounded-[100%] border border-amber-400/70 bg-amber-400/10 shadow-[0_0_20px_rgba(251,191,36,0.35)]"
                      />
                      <PokemonImage
                        key={featured.species_id || featured.id || featured.display_name}
                        officialArtworkUrl={
                          featured.official_artwork_url ||
                          (featured.species_id ? OFFICIAL_ARTWORK(featured.species_id) : null)
                        }
                        frontSpriteUrl={
                          featured.front_default_sprite ||
                          (featured.species_id ? FRONT_SPRITE(featured.species_id) : null)
                        }
                        alt={featured.display_name}
                        className="relative z-10 w-44 h-44 sm:w-52 sm:h-52 object-contain drop-shadow-[0_18px_32px_rgba(32,230,240,0.28)] transition-transform duration-300"
                        eager
                      />
                    </div>

                    <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
                      <h2 className="font-display text-2xl sm:text-[1.7rem] font-black text-white leading-tight drop-shadow-[0_2px_10px_rgba(0,0,0,0.75)]">
                        {featured.display_name}
                      </h2>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                          featuredFormBadge
                            ? featuredFormBadge.className
                            : FORM_BADGE_STYLES.default.className
                        }`}
                      >
                        {featuredFormBadge ? featuredFormBadge.label : 'Base Form'}
                      </span>
                    </div>

                    <PokemonTypes
                      primaryType={featured.primary_type}
                      secondaryType={featured.secondary_type}
                      size="sm"
                      className="mt-2.5 justify-center"
                    />
                  </div>
                </div>

                {/* All 6 Base Stats (HP, ATK, DEF, SPA, SPD, SPE) + Highlighted BST */}
                <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5">
                  {[
                    { label: 'HP', value: Number(featuredStats.hp ?? 0), max: 255, isBst: false },
                    { label: 'ATK', value: Number(featuredStats.attack ?? 0), max: 200, isBst: false },
                    { label: 'DEF', value: Number(featuredStats.defense ?? 0), max: 230, isBst: false },
                    { label: 'SPA', value: Number(featuredStats.special_attack ?? 0), max: 200, isBst: false },
                    { label: 'SPD', value: Number(featuredStats.special_defense ?? 0), max: 230, isBst: false },
                    { label: 'SPE', value: Number(featuredStats.speed ?? 0), max: 200, isBst: false },
                    { label: 'BST', value: Number(featuredBst ?? 0), max: 780, isBst: true },
                  ].map((stat) => {
                    const pct = Math.max(8, Math.min(100, Math.round((stat.value / stat.max) * 100)));
                    return (
                      <div
                        key={stat.label}
                        className={`rounded-xl p-2 text-center space-y-1 border backdrop-blur-sm ${
                          stat.isBst
                            ? 'col-span-2 sm:col-span-1 bg-amber-400/15 border-amber-400/65 shadow-[0_0_20px_rgba(251,191,36,0.22)]'
                            : 'bg-[#070b14]/55 border-white/10'
                        }`}
                      >
                        <div
                          className={`text-[10px] font-bold uppercase tracking-wider ${
                            stat.isBst ? 'text-amber-300' : 'text-slate-300'
                          }`}
                        >
                          {stat.label}
                        </div>
                        <div className="font-mono-num text-sm sm:text-base font-black text-white leading-none">
                          {stat.value}
                        </div>
                        <div className="h-1 w-full rounded-full bg-white/10 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${
                              stat.isBst ? 'bg-amber-400' : 'bg-[#20E6F0]'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </aside>
        </section>

        {/* BOTTOM HOW-TO-PLAY INFORMATIONAL CARDS */}
        <section
          aria-label="How to play"
          className="grid grid-cols-1 md:grid-cols-3 gap-4"
        >
          {HOW_TO_PLAY_STEPS.map((item) => (
            <div
              key={item.step}
              className="rounded-xl bg-[#0d1422]/60 backdrop-blur-md border border-white/15 hover:border-cyan-400/35 ring-1 ring-inset ring-white/10 transition-colors p-4 flex items-start gap-3 shadow-[0_8px_24px_rgba(0,0,0,0.3)]"
            >
              <span className="font-mono-num text-xs font-black px-2 py-1 rounded-lg bg-amber-400/15 text-amber-300 border border-amber-400/30 shrink-0">
                {item.step}
              </span>
              <div className="space-y-0.5 min-w-0">
                <h3 className="text-xs font-extrabold text-white">{item.title}</h3>
                <p className="text-[11px] text-slate-300 leading-relaxed">{item.detail}</p>
              </div>
            </div>
          ))}
        </section>
      </main>

      {/* UNIFIED ARENA-3D MASTER CTA DOCK (SYNCED TO SELECTED MODE) */}
      <PrimaryActionDock
        dockTestId="pokedraft-master-dock"
        testId="pokedraft-start-draft-btn"
        variant={selectedMode === 'local' ? 'amber' : 'cyan'}
        disabled={selectedMode === 'cpu' ? startingCpu : false}
        loading={selectedMode === 'cpu' ? startingCpu : false}
        loadingLabel="STARTING CPU MATCH..."
        label={
          selectedMode === 'online'
            ? 'START DRAFT · ONLINE MULTIPLAYER'
            : selectedMode === 'cpu'
              ? 'START DRAFT · PLAYER VS CPU'
              : 'START DRAFT · LOCAL MULTIPLAYER'
        }
        sublabel={
          selectedMode === 'online'
            ? 'Create Private Room & invite friends via code'
            : selectedMode === 'cpu'
              ? `Challenge PokéBot (${String(cpuDifficulty).toUpperCase()}) in Solo Arena`
              : `Setup ${localPlayerCount}-Player Same-Device Pass & Play Draft`
        }
        icon={
          selectedMode === 'cpu' ? (
            <Bot className="w-4 h-4" />
          ) : (
            <Play className="w-4 h-4 fill-current" />
          )
        }
        onClick={() => {
          if (selectedMode === 'online') {
            onNavigate('create-room', 'draft');
          } else if (selectedMode === 'cpu') {
            onStartCpuMatch?.();
          } else {
            onNavigate('draft-local', String(localPlayerCount));
          }
        }}
      />
      {historyModalOpen && (
        <div
          className="fixed inset-0 z-[80] bg-slate-950/80 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setHistoryModalOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Draft History"
        >
          <div
            className="w-full sm:max-w-2xl max-h-[86dvh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-[#0B1221] border border-cyan-400/35 shadow-2xl overflow-hidden pb-[env(safe-area-inset-bottom)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 border-b border-white/10">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-cyan-300" />
                <h2 className="font-display text-sm sm:text-base font-black uppercase tracking-wider text-white">
                  Draft History
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setHistoryModalOpen(false)}
                className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-xs font-bold text-slate-300 hover:text-white cursor-pointer"
              >
                Close
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 sm:p-5">
              <DraftHistoryPanel
                onNavigate={(route, param) => {
                  setHistoryModalOpen(false);
                  onNavigate?.(route, param);
                }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
