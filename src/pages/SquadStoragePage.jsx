import { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  BookOpen,
  Compass,
  Dna,
  Eye,
  Flame,
  FlaskConical,
  LayoutGrid,
  Lock,
  MessageSquare,
  Pencil,
  Plus,
  Search,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Star,
  Swords,
  Trash2,
  User,
  Users,
  X,
  Zap,
} from 'lucide-react';
import BackButton from '../components/BackButton.jsx';
import HowItWorksButton from '../components/tutorials/HowItWorksButton.jsx';
import PokeDropInCrest from '../components/PokeDropInCrest.tsx';
import CatchMiniPokedex from '../components/squad/CatchMiniPokedex.jsx';
import PokemonModifyModal from '../components/squad/PokemonModifyModal.jsx';
import SquadVsSquadModal from '../components/squad/SquadVsSquadModal.jsx';
import { ACTIVE_SQUAD_LIMIT, STORAGE_MAX_CAPACITY } from '../catch/catchEngine.js';
import { TYPE_STYLES } from '../data/pokemonMeta.js';
import {
  calculateReleaseReward,
  getTradeEligibility,
} from '../exchange/pokeexchangeEngine.js';
import { useAuth } from '../hooks/useAuth.jsx';
import { usePokemonStorage } from '../hooks/usePokemonStorage.jsx';
import { useProgression } from '../hooks/useProgression.jsx';
import {
  getOriginBadgeMeta,
  getSpriteFallbackUrl,
  inferObtainedFromLabel,
  inferPokemonSource,
} from '../utils/unifiedCollection.js';
import { playSound } from '../services/soundManager.js';

const SQUAD_BORDER_BY_TYPE = {
  electric: 'border-amber-400/65 shadow-[0_0_24px_rgba(250,204,21,0.16)]',
  fire: 'border-orange-500/65 shadow-[0_0_24px_rgba(249,115,22,0.16)]',
  water: 'border-sky-400/65 shadow-[0_0_24px_rgba(56,189,248,0.16)]',
  ghost: 'border-purple-400/65 shadow-[0_0_24px_rgba(168,85,247,0.18)]',
  fighting: 'border-rose-500/65 shadow-[0_0_24px_rgba(244,63,94,0.16)]',
  ice: 'border-cyan-300/65 shadow-[0_0_24px_rgba(34,211,238,0.16)]',
  grass: 'border-emerald-400/65 shadow-[0_0_24px_rgba(16,185,129,0.16)]',
  dragon: 'border-indigo-400/65 shadow-[0_0_24px_rgba(129,140,248,0.18)]',
  psychic: 'border-pink-400/65 shadow-[0_0_24px_rgba(244,114,182,0.18)]',
  dark: 'border-slate-400/60 shadow-[0_0_20px_rgba(148,163,184,0.14)]',
  rock: 'border-amber-500/60 shadow-[0_0_20px_rgba(245,158,11,0.15)]',
  steel: 'border-slate-300/55 shadow-[0_0_20px_rgba(203,213,225,0.14)]',
  default: 'border-cyan-400/55 shadow-[0_0_20px_rgba(34,211,238,0.14)]',
};

const ALL_TYPE_OPTIONS = [
  'all',
  'fire',
  'water',
  'electric',
  'grass',
  'ice',
  'fighting',
  'poison',
  'ground',
  'flying',
  'psychic',
  'bug',
  'rock',
  'ghost',
  'dragon',
  'dark',
  'steel',
  'fairy',
  'normal',
];

function readDnaCrystals() {
  if (typeof window === 'undefined') return 1445;
  try {
    const val = Number(window.localStorage.getItem('pda_fusion_dna_crystals_v1'));
    return Number.isFinite(val) && val > 0 ? val : 1445;
  } catch {
    return 1445;
  }
}

export default function SquadStoragePage({ onNavigate }) {
  const { profile, activeTrainer } = useAuth();
  const { bundle } = useProgression();
  const {
    caughtList,
    caughtDexRegistry,
    registeredSpeciesCount,
    isSpeciesCaught,
    getSpeciesBoxCount,
    activeSquad,
    squadPower,
    pokecoins,
    addToSquad,
    removeFromSquad,
    toggleFavorite,
    updatePokemonDetails,
    powerUpPokemon,
    releasePokemon,
    deletePokemon,
    refreshStorage,
    reconcileTradedPokemonFromHistory,
    setPendingFusionHeadId,
    setPendingArenaDeployPokemon,
    setPendingTradePokemonId,
  } = usePokemonStorage();

  // Pull fresh authoritative storage + reconcile any newly completed trades on mount
  useEffect(() => {
    let active = true;
    (async () => {
      await refreshStorage?.();
      if (active) {
        await reconcileTradedPokemonFromHistory?.();
      }
    })();
    return () => {
      active = false;
    };
  }, [refreshStorage, reconcileTradedPokemonFromHistory]);

  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState('cp'); // 'cp' | 'recent' | 'level' | 'alpha'
  const [typeFilter, setTypeFilter] = useState('all');
  const [activeTab, setActiveTab] = useState('all'); // 'all' | 'favorite' | 'recent' | 'fusions'
  const [originFilter, setOriginFilter] = useState('all'); // 'all' | 'caught' | 'traded' | 'milestone' | 'gift' | 'fusion'
  const [shinyOnly, setShinyOnly] = useState(false);
  const [tradeableOnly, setTradeableOnly] = useState(false);
  const [biomeFilter, setBiomeFilter] = useState('all');
  const [editingPokemonId, setEditingPokemonId] = useState(null);
  const [mobileActionPokemon, setMobileActionPokemon] = useState(null);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [confirmDeleteTarget, setConfirmDeleteTarget] = useState(null);
  const [squadBattleOpen, setSquadBattleOpen] = useState(false);
  const [toast, setToast] = useState(null);

  const dnaCrystals = useMemo(() => readDnaCrystals(), []);
  const trainerHandle = useMemo(() => {
    const raw =
      profile?.username ||
      activeTrainer?.username ||
      activeTrainer?.displayName ||
      'mango_brave';
    return raw.startsWith('@') ? raw : `@${raw}`;
  }, [profile?.username, activeTrainer?.username, activeTrainer?.displayName]);
  const trainerLevel = Number(bundle?.progression?.level || 1);
  const dailyMissions = Array.isArray(bundle?.dailyMissions) ? bundle.dailyMissions : [];
  const dailyDone = dailyMissions.filter((m) => m?.completed || m?.claimed).length;
  const dailyTotal = Math.max(3, dailyMissions.length || 3);

  const showToast = (msg) => {
    if (!msg) return;
    setToast(msg);
    window.setTimeout(() => setToast(null), 2600);
  };

  const editingPokemon = useMemo(
    () => caughtList.find((p) => p.id === editingPokemonId) || null,
    [caughtList, editingPokemonId]
  );

  const availableBiomes = useMemo(() => {
    const set = new Set();
    caughtList.forEach((p) => {
      if (p.caught_biome) set.add(p.caught_biome);
    });
    return ['all', ...Array.from(set).sort()];
  }, [caughtList]);

  const tabCounts = useMemo(() => {
    const fav = caughtList.filter((p) => p.is_favorite).length;
    const fusions = caughtList.filter((p) => p.is_fusion).length;
    const recent = Math.min(caughtList.length, 10);
    return { all: caughtList.length, fav, recent, fusions };
  }, [caughtList]);

  const filteredStorage = useMemo(() => {
    let items = [...caughtList];

    if (activeTab === 'favorite') {
      items = items.filter((p) => Boolean(p.is_favorite));
    } else if (activeTab === 'fusions') {
      items = items.filter((p) => Boolean(p.is_fusion));
    } else if (activeTab === 'recent') {
      items = items
        .sort((a, b) => new Date(b.caught_at || 0).getTime() - new Date(a.caught_at || 0).getTime())
        .slice(0, 10);
    }

    if (typeFilter !== 'all') {
      items = items.filter(
        (p) => p.primary_type === typeFilter || p.secondary_type === typeFilter
      );
    }

    if (shinyOnly) {
      items = items.filter((p) => Boolean(p.is_shiny));
    }

    if (tradeableOnly) {
      items = items.filter((p) => getTradeEligibility(p).eligible);
    }

    if (originFilter !== 'all') {
      items = items.filter((p) => inferPokemonSource(p) === originFilter);
    }

    if (biomeFilter !== 'all') {
      items = items.filter((p) => p.caught_biome === biomeFilter);
    }

    const q = search.trim().toLowerCase();
    if (q) {
      items = items.filter(
        (p) =>
          String(p.display_name || '').toLowerCase().includes(q) ||
          String(p.nickname || '').toLowerCase().includes(q) ||
          String(p.primary_type || '').toLowerCase().includes(q) ||
          String(p.secondary_type || '').toLowerCase().includes(q) ||
          String(p.ability || '').toLowerCase().includes(q) ||
          String(p.caught_biome || '').toLowerCase().includes(q) ||
          String(inferObtainedFromLabel(p)).toLowerCase().includes(q) ||
          String(inferPokemonSource(p)).toLowerCase().includes(q) ||
          String(p.original_trainer || '').toLowerCase().includes(q) ||
          String(p.notes || '').toLowerCase().includes(q) ||
          (Array.isArray(p.tags) && p.tags.some((t) => String(t).toLowerCase().includes(q))) ||
          String(p.species_id || p.pokemon_id).includes(q.replace(/^#/, ''))
      );
    }

    if (sortBy === 'cp') {
      items.sort((a, b) => Number(b.cp || 0) - Number(a.cp || 0));
    } else if (sortBy === 'level') {
      items.sort((a, b) => Number(b.level || 0) - Number(a.level || 0));
    } else if (sortBy === 'alpha') {
      items.sort((a, b) =>
        String(a.nickname || a.display_name || '').localeCompare(
          String(b.nickname || b.display_name || '')
        )
      );
    } else {
      items.sort((a, b) => new Date(b.caught_at || 0).getTime() - new Date(a.caught_at || 0).getTime());
    }

    return items;
  }, [caughtList, activeTab, originFilter, typeFilter, shinyOnly, tradeableOnly, biomeFilter, search, sortBy]);

  const handleSendToFusion = (entry) => {
    setPendingFusionHeadId(entry.species_id || entry.pokemon_id);
    onNavigate?.('fusion');
  };

  const handleDeployArena2D = (entry) => {
    setPendingArenaDeployPokemon(entry);
    onNavigate?.('arena-3d');
  };

  const handleSendToExchange = (entry) => {
    setPendingTradePokemonId?.(entry.id);
    setEditingPokemonId(null);
    onNavigate?.('exchange');
  };

  const handleAddToSquad = async (entry) => {
    if (activeSquad.length >= ACTIVE_SQUAD_LIMIT) {
      playSound('ui.warning', { forceGesture: true });
      showToast('Active Squad is full (6/6). Remove a Pokémon first.');
      return;
    }
    const ok = await addToSquad(entry.id);
    if (ok) {
      playSound('pokemon.squad.add', { forceGesture: true });
      showToast(`${entry.nickname || entry.display_name} added to Active Squad!`);
    }
  };

  const handleConfirmDeletePokemon = async () => {
    if (!confirmDeleteTarget) return;
    const target = confirmDeleteTarget;
    const res = await deletePokemon(target.id);
    setConfirmDeleteTarget(null);
    if (res?.ok) {
      playSound('reward.coins', { forceGesture: true });
      showToast(
        `Released ${target.nickname || target.display_name} (+${res.coinsEarned} PokéCoins). Still registered as Caught ✓ in your Catch Pokédex!`
      );
    }
  };

  const emptySquadSlots = Math.max(0, ACTIVE_SQUAD_LIMIT - activeSquad.length);
  const activeFilterCount =
    (typeFilter !== 'all' ? 1 : 0) +
    (biomeFilter !== 'all' ? 1 : 0) +
    (originFilter !== 'all' ? 1 : 0) +
    (shinyOnly ? 1 : 0) +
    (tradeableOnly ? 1 : 0) +
    (sortBy !== 'cp' ? 1 : 0);

  return (
    <main className="relative min-h-dvh w-full bg-transparent text-slate-100 overflow-x-clip">
      <div className="w-full max-w-[1920px] mx-auto px-3 sm:px-4 lg:px-6 pt-2 md:py-4 pb-6 space-y-4 sm:space-y-5">
        {/* 1A. TOP NAVIGATION & UTILITY BAR (Desktop only — MobileTopBar handles mobile) */}
        <div className="hidden md:flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <BackButton
              label="Back to Hub"
              onNavigate={onNavigate}
              fallbackRoute="home"
              className="!bg-[#0d1422]/80 !border-white/15 backdrop-blur-md"
            />
            <HowItWorksButton modeId="squad" onNavigate={onNavigate} />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate?.('exchange')}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-gradient-to-r from-cyan-400 via-sky-400 to-fuchsia-500 hover:brightness-110 text-slate-950 text-xs font-black uppercase tracking-wider shadow-[0_0_24px_rgba(34,211,238,0.35)] transition-all cursor-pointer"
            >
              <Plus className="w-4 h-4 stroke-[2.6]" />
              <span>Open PokéExchange</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate?.('community')}
              aria-label="Community Notifications"
              className="p-2 rounded-xl bg-[#0d1422]/78 hover:bg-slate-900 border border-white/15 backdrop-blur-md text-slate-200 cursor-pointer"
            >
              <Bell className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => onNavigate?.('profile')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#0d1422]/78 hover:bg-slate-900 border border-white/15 backdrop-blur-md text-xs font-bold text-slate-100 cursor-pointer"
            >
              <User className="w-3.5 h-3.5 text-amber-300" />
              <span>
                {trainerHandle} (Lv. {trainerLevel})
              </span>
            </button>
          </div>
        </div>

        {/* 1B. FROSTED GLASS HEADER & LIVE TELEMETRY BAR */}
        <header className="relative overflow-hidden rounded-2xl border border-white/15 bg-[#0d1422]/55 backdrop-blur-md p-3 sm:px-5 sm:py-3.5 shadow-[0_8px_32px_rgba(0,0,0,0.4)]">
          <div className="relative z-10 flex flex-col xl:flex-row xl:items-center justify-between gap-2.5 sm:gap-4">
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
              <img
                src="/pokedropin-favicon.png"
                alt="PokéDropIn"
                className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl object-contain select-none pointer-events-none drop-shadow-[0_0_12px_rgba(34,211,238,0.35)] shrink-0"
              />
              <div className="min-w-0">
                <h1
                  aria-label="My Pokémon Squad & Storage"
                  className="font-display text-base sm:text-2xl font-black tracking-tight leading-tight text-white truncate"
                >
                  <span className="sm:hidden">My Pokémon</span>
                  <span className="hidden sm:inline">My Pokémon Squad &amp; Storage</span>
                </h1>
                <p className="text-[11px] sm:text-xs text-slate-300/85 mt-0.5 truncate sm:whitespace-normal">
                  <span className="text-cyan-200 font-bold">{caughtList.length} stored</span> • Power up, fuse &amp; deploy
                </p>
              </div>
            </div>

            {/* Live Telemetry Pills: Compact 3-col micro-grid on mobile, inline flex on desktop */}
            <div className="grid grid-cols-3 sm:flex sm:flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
              <span className="inline-flex items-center justify-center sm:justify-start gap-1 sm:gap-1.5 px-2 sm:px-3 py-1 sm:py-1.5 rounded-lg sm:rounded-xl bg-slate-950/65 border border-white/15 text-[10px] sm:text-xs font-mono-num font-bold text-cyan-200 truncate">
                <LayoutGrid className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-cyan-300 shrink-0" />
                <span className="hidden sm:inline">Capacity:</span> {caughtList.length}/{STORAGE_MAX_CAPACITY}
              </span>
              <span className="inline-flex items-center justify-center sm:justify-start gap-1 sm:gap-1.5 px-2 sm:px-3 py-1 sm:py-1.5 rounded-lg sm:rounded-xl bg-slate-950/65 border border-purple-400/35 text-[10px] sm:text-xs font-mono-num font-bold text-purple-200 truncate">
                <Dna className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-purple-300 shrink-0" />
                <span className="hidden sm:inline">DNA:</span> {dnaCrystals.toLocaleString()}
              </span>
              <span className="inline-flex items-center justify-center sm:justify-start gap-1 sm:gap-1.5 px-2 sm:px-3 py-1 sm:py-1.5 rounded-lg sm:rounded-xl bg-slate-950/65 border border-amber-400/35 text-[10px] sm:text-xs font-mono-num font-bold text-amber-200 truncate">
                <Zap className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-amber-300 shrink-0" />
                <span className="hidden sm:inline">Power:</span> {squadPower.toLocaleString()}
              </span>
              <span className="inline-flex items-center justify-center sm:justify-start gap-1 sm:gap-1.5 px-2 sm:px-3 py-1 sm:py-1.5 rounded-lg sm:rounded-xl bg-slate-950/65 border border-emerald-400/40 text-[10px] sm:text-xs font-mono-num font-bold text-emerald-200 truncate">
                <BookOpen className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-emerald-300 shrink-0" />
                {registeredSpeciesCount} <span className="hidden sm:inline">Caught</span>
              </span>
              <span className="col-span-2 sm:col-span-1 inline-flex items-center justify-center sm:justify-start gap-1 sm:gap-1.5 px-2 sm:px-3 py-1 sm:py-1.5 rounded-lg sm:rounded-xl bg-slate-950/65 border border-sky-400/40 text-[10px] sm:text-xs font-mono-num font-bold text-sky-200 truncate">
                <Users className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-sky-300 shrink-0" />
                Squad: {activeSquad.length}/{ACTIVE_SQUAD_LIMIT}
              </span>
            </div>
          </div>
        </header>

        {toast && (
          <div className="rounded-xl border border-emerald-400/50 bg-emerald-950/55 px-4 py-2 text-xs font-bold text-emerald-200">
            {toast}
          </div>
        )}

        {/* 2. ACTIVE SQUAD (6 / 6) HOLOGRAPHIC PODIUM SHOWCASE CARDS */}
        <section aria-label="Active Squad" className="space-y-2.5 sm:space-y-3">
          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2">
            <h2 className="font-display text-xs sm:text-sm font-black uppercase tracking-[0.18em] text-slate-200">
              ACTIVE SQUAD ({activeSquad.length} / {ACTIVE_SQUAD_LIMIT})
            </h2>
            <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5 sm:gap-2">
              {activeSquad.length > 0 && (
                <>
                  <button
                    type="button"
                    data-testid="open-squad-vs-squad-btn"
                    onClick={() => setSquadBattleOpen(true)}
                    className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 sm:py-1.5 min-h-[40px] sm:min-h-0 rounded-xl sm:rounded-lg bg-gradient-to-r from-amber-400 via-orange-400 to-rose-500 hover:brightness-110 text-slate-950 text-xs font-black uppercase tracking-wider shadow-[0_0_20px_rgba(251,146,60,0.32)] transition-all cursor-pointer"
                  >
                    <Swords className="w-3.5 h-3.5" />
                    Squad vs. Squad Battle
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPendingArenaDeployPokemon(activeSquad[0]);
                      onNavigate?.('arena-3d');
                    }}
                    className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-2 sm:py-1.5 min-h-[38px] sm:min-h-0 rounded-xl sm:rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/55 text-[11px] sm:text-xs font-extrabold text-cyan-200 transition-colors cursor-pointer"
                  >
                    <Zap className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">Deploy Arena 3D</span>
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => onNavigate?.('catch')}
                className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-2 sm:py-1.5 min-h-[38px] sm:min-h-0 rounded-xl sm:rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/55 text-[11px] sm:text-xs font-extrabold text-emerald-200 transition-colors cursor-pointer"
              >
                <Compass className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Catch in 3D</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-2.5 sm:gap-3.5">
            {activeSquad.map((p) => {
              const t1 = TYPE_STYLES[p.primary_type] || TYPE_STYLES.normal;
              const t2 = p.secondary_type ? TYPE_STYLES[p.secondary_type] || TYPE_STYLES.normal : null;
              const glowHex = p.is_shiny ? '#FACC15' : t1.hex || '#22D3EE';
              const borderCls = p.is_shiny
                ? 'border-amber-400/55 bg-amber-950/25 backdrop-blur-md shadow-[0_0_26px_rgba(250,204,21,0.18)]'
                : 'border-white/15 hover:border-amber-400/50 bg-[#0f172a]/55 backdrop-blur-md shadow-[0_8px_28px_rgba(0,0,0,0.35)]';

              return (
                <article
                  key={p.id}
                  data-squad-card={p.id}
                  className={`relative overflow-hidden rounded-2xl border p-3.5 flex flex-col justify-between gap-2.5 transition-all ${borderCls}`}
                >
                  {/* Top Row: Name + Types Left | CP + Level Right */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="font-display text-sm sm:text-[15px] font-black text-white truncate leading-tight">
                        {p.nickname || p.display_name}
                      </h3>
                      <div className="flex items-center gap-1 flex-wrap mt-1">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[8px] font-black uppercase border ${t1.bg} ${t1.text} ${t1.border}`}
                        >
                          {t1.label}
                        </span>
                        {t2 && (
                          <span
                            className={`px-1.5 py-0.5 rounded text-[8px] font-black uppercase border ${t2.bg} ${t2.text} ${t2.border}`}
                          >
                            {t2.label}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="text-right shrink-0 leading-tight">
                      <div className="font-mono-num text-xs font-black text-amber-300">
                        CP {Number(p.cp).toLocaleString()}
                      </div>
                      <div className="font-mono-num text-[10px] font-bold text-slate-400 mt-0.5">
                        Level {p.level}
                      </div>
                    </div>
                  </div>

                  {/* Center Large Holographic Circular Podium */}
                  <div className="relative flex flex-col items-center justify-center py-2">
                    {/* Vertical Volumetric Light Beam */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-4 top-0 bottom-3 rounded-full blur-2xl opacity-35"
                      style={{
                        background: `radial-gradient(circle at 50% 60%, ${glowHex} 0%, transparent 72%)`,
                      }}
                    />

                    {/* Shiny Sparkle Particles */}
                    {p.is_shiny && (
                      <>
                        <Sparkles
                          aria-hidden="true"
                          className="pointer-events-none absolute top-1 left-3 w-3.5 h-3.5 text-amber-300 animate-pulse"
                        />
                        <Sparkles
                          aria-hidden="true"
                          className="pointer-events-none absolute top-4 right-3 w-3 h-3 text-amber-200 animate-pulse"
                        />
                      </>
                    )}

                    <img
                      src={p.artwork_url}
                      alt={p.display_name}
                      className="relative z-10 w-20 h-20 sm:w-24 sm:h-24 object-contain drop-shadow-[0_10px_16px_rgba(0,0,0,0.7)]"
                    />

                    {/* Concentric Glowing Holographic Circular Podium */}
                    <div
                      aria-hidden="true"
                      className="relative -mt-3 w-32 h-7 flex items-center justify-center pointer-events-none"
                    >
                      <div
                        className="absolute inset-0 rounded-[50%] border opacity-85"
                        style={{
                          borderColor: glowHex,
                          background: `radial-gradient(ellipse at center, ${glowHex}48 0%, transparent 76%)`,
                          boxShadow: `0 0 22px ${glowHex}66`,
                        }}
                      />
                      <div
                        className="absolute inset-x-6 inset-y-1.5 rounded-[50%] opacity-80"
                        style={{ backgroundColor: `${glowHex}66` }}
                      />
                    </div>
                  </div>

                  {/* Caught Location Footer */}
                  <div className="hidden md:block text-[10px] text-slate-400 truncate border-t border-slate-800/80 pt-1.5">
                    Caught: <span className="text-slate-200 font-semibold">{p.caught_biome}</span>
                  </div>

                  {/* Mobile Compact 2-Button Row (opens full thumb-friendly Bottom Sheet) */}
                  <div className="md:hidden grid grid-cols-2 gap-1.5 text-[11px] font-bold">
                    <button
                      type="button"
                      onClick={() => setEditingPokemonId(p.id)}
                      className="min-h-[38px] px-2 rounded-xl bg-cyan-500/15 border border-cyan-400/50 text-cyan-100 inline-flex items-center justify-center gap-1 cursor-pointer active:scale-95"
                    >
                      <Pencil className="w-3 h-3 text-cyan-300 shrink-0" />
                      <span>Power Up</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setMobileActionPokemon(p)}
                      className="min-h-[38px] px-2 rounded-xl bg-slate-900/95 border border-white/15 text-slate-100 inline-flex items-center justify-center gap-1 cursor-pointer active:scale-95"
                    >
                      <span>Manage</span>
                    </button>
                  </div>

                  {/* Desktop Clean 2-Row Non-Truncated Action Buttons */}
                  <div className="hidden md:block space-y-1.5 text-[10px] font-bold">
                    <div className="grid grid-cols-[1.4fr_1fr] gap-1.5">
                      <button
                        type="button"
                        onClick={() => setEditingPokemonId(p.id)}
                        className="py-1.5 px-2 rounded-lg bg-slate-900/95 hover:bg-cyan-950/70 border border-slate-700/90 hover:border-cyan-400/60 text-slate-100 inline-flex items-center justify-center gap-1 whitespace-nowrap transition-colors cursor-pointer"
                      >
                        <Pencil className="w-3 h-3 text-cyan-300 shrink-0" />
                        <span>Modify / Power Up</span>
                      </button>
                      <button
                        type="button"
                        aria-label="Inspect Details"
                        onClick={() => onNavigate?.('detail', p.species_id || p.pokemon_id)}
                        className="py-1.5 px-2 rounded-lg bg-slate-900/95 hover:bg-slate-800 border border-slate-700/90 text-slate-200 inline-flex items-center justify-center gap-1 whitespace-nowrap transition-colors cursor-pointer"
                      >
                        <Eye className="w-3 h-3 text-cyan-300 shrink-0" />
                        <span>Details</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-3 gap-1">
                      <button
                        type="button"
                        aria-label="Deploy in Arena 3D"
                        onClick={() => handleDeployArena2D(p)}
                        className="py-1.5 px-1.5 rounded-lg bg-slate-900/95 hover:bg-emerald-950/60 border border-slate-700/90 hover:border-emerald-400/50 text-slate-200 inline-flex items-center justify-center gap-1 whitespace-nowrap transition-colors cursor-pointer"
                      >
                        <Swords className="w-3 h-3 text-emerald-300 shrink-0" />
                        <span>Arena 3D</span>
                      </button>
                      <button
                        type="button"
                        aria-label="Select for Fusion"
                        onClick={() => handleSendToFusion(p)}
                        className="py-1.5 px-1.5 rounded-lg bg-purple-950/45 hover:bg-purple-900/60 border border-purple-500/40 text-purple-200 inline-flex items-center justify-center gap-1 whitespace-nowrap transition-colors cursor-pointer"
                      >
                        <FlaskConical className="w-3 h-3 text-purple-300 shrink-0" />
                        <span>Fusion Lab</span>
                      </button>
                      <button
                        type="button"
                        aria-label="Remove from Squad"
                        onClick={() => removeFromSquad(p.id)}
                        className="py-1.5 px-1.5 rounded-lg bg-rose-950/55 hover:bg-rose-700/80 border border-rose-500/50 text-rose-200 hover:text-white inline-flex items-center justify-center gap-1 whitespace-nowrap transition-colors cursor-pointer"
                      >
                        <span>Remove</span>
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}

            {Array.from({ length: emptySquadSlots }).map((_, idx) => (
              <button
                key={`empty-slot-${idx}`}
                type="button"
                onClick={() => {
                  const boxEl = document.getElementById('pokebox-storage');
                  if (boxEl && caughtList.length > activeSquad.length) {
                    boxEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  } else {
                    onNavigate?.('catch');
                  }
                }}
                className="rounded-2xl border-2 border-dashed border-white/20 bg-[#0f172a]/35 backdrop-blur-sm hover:border-amber-400/50 hover:bg-[#0f172a]/50 p-4 flex flex-col items-center justify-center text-center gap-2 min-h-[260px] transition-all cursor-pointer"
              >
                <div className="w-10 h-10 rounded-full bg-slate-950/80 border border-white/15 flex items-center justify-center text-slate-300">
                  <Plus className="w-4 h-4" />
                </div>
                <span className="text-xs font-bold text-slate-200">Empty Squad Slot</span>
                <span className="text-[10px] text-slate-400">
                  Add from PokéBox below or catch in 3D
                </span>
              </button>
            ))}
          </div>
        </section>

        {/* 3. POKÉBOX / CAUGHT STORAGE */}
        <section id="pokebox-storage" aria-label="PokéBox Caught Storage" className="space-y-3 sm:space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-xs sm:text-sm font-black uppercase tracking-[0.18em] text-slate-200">
              POKÉBOX / CAUGHT STORAGE ({filteredStorage.length} POKÉMON)
            </h2>
            <button
              type="button"
              onClick={() => onNavigate?.('exchange')}
              className="md:hidden inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cyan-500/15 border border-cyan-400/45 text-[11px] font-black text-cyan-200 cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              <span>Exchange</span>
            </button>
          </div>

          {/* Frosted Glass Filter Bar (Compact collapsible on mobile, full inline on desktop) */}
          <div className="rounded-xl border border-white/15 bg-[#0d1422]/65 backdrop-blur-md p-2.5 sm:px-3.5 sm:py-2.5 flex flex-col md:flex-row md:flex-wrap md:items-center justify-between gap-2.5 sm:gap-3 shadow-[0_8px_32px_rgba(0,0,0,0.4)]">
            {/* Mobile Row 1: Search + Collapsible Filters Button */}
            <div className="flex md:hidden items-center gap-2 w-full">
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search Pokémon..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#070D19] border border-slate-700/90 text-base text-white placeholder-slate-500 outline-none focus:border-cyan-400"
                />
              </div>
              <button
                type="button"
                data-testid="mobile-box-filters-toggle"
                onClick={() => setMobileFiltersOpen((v) => !v)}
                className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-2 min-h-[42px] rounded-xl border text-xs font-black uppercase tracking-wider cursor-pointer ${
                  mobileFiltersOpen || activeFilterCount > 0
                    ? 'bg-cyan-500/20 border-cyan-400/70 text-cyan-100'
                    : 'bg-[#070D19] border-slate-700/90 text-slate-200'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Filters</span>
                {activeFilterCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-cyan-400 text-slate-950 text-[10px] font-black leading-none">
                    {activeFilterCount}
                  </span>
                )}
              </button>
            </div>

            {/* View Tabs (Horizontal scrollable strip on mobile, wrapped on desktop) */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 md:pb-0 md:flex-wrap no-scrollbar">
              {[
                { id: 'all', label: `All (${tabCounts.all})`, desktopLabel: `All Caught (${tabCounts.all})`, icon: LayoutGrid },
                { id: 'favorite', label: `Favs (${tabCounts.fav})`, desktopLabel: `Favorites (${tabCounts.fav})`, icon: Star },
                { id: 'recent', label: `Recent (${tabCounts.recent})`, desktopLabel: `Recent (${tabCounts.recent})`, icon: Compass },
                { id: 'fusions', label: `Fusions (${tabCounts.fusions})`, desktopLabel: `Fusions (${tabCounts.fusions})`, icon: Dna },
              ].map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-bold border inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                      active
                        ? 'bg-cyan-500/18 border-cyan-400/75 text-white shadow-[0_0_16px_rgba(34,211,238,0.18)]'
                        : 'bg-[#070D19] border-slate-800 text-slate-400 hover:border-slate-600 hover:text-white'
                    }`}
                  >
                    <Icon
                      className={`w-3.5 h-3.5 ${
                        tab.id === 'favorite'
                          ? 'text-amber-300'
                          : active
                            ? 'text-cyan-300'
                            : 'text-slate-500'
                      }`}
                    />
                    <span className="md:hidden">{tab.label}</span>
                    <span className="hidden md:inline">{tab.desktopLabel}</span>
                  </button>
                );
              })}
            </div>

            {/* Advanced Filters: Always visible on desktop, collapsible on mobile */}
            <div className={`${mobileFiltersOpen ? 'flex' : 'hidden'} md:flex flex-wrap items-center gap-2 flex-1 xl:flex-initial md:justify-end pt-1 md:pt-0 border-t border-white/10 md:border-none`}>
              <div className="hidden md:block relative min-w-[210px] flex-1 sm:flex-initial sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search Pokémon by name, type, ability..."
                  className="w-full pl-9 pr-3 py-1.5 rounded-lg bg-[#070D19] border border-slate-700/90 text-xs text-white placeholder-slate-500 outline-none focus:border-cyan-400"
                />
              </div>

              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                aria-label="Filter storage by type"
                className="flex-1 md:flex-initial px-2.5 py-2 md:py-1.5 rounded-lg bg-[#070D19] border border-slate-700/90 text-base md:text-[11px] font-bold text-slate-200 uppercase outline-none focus:border-cyan-400 cursor-pointer"
              >
                {ALL_TYPE_OPTIONS.map((t) => (
                  <option key={t} value={t}>
                    {t === 'all' ? 'ALL TYPES' : t.toUpperCase()}
                  </option>
                ))}
              </select>

              <select
                value={biomeFilter}
                onChange={(e) => setBiomeFilter(e.target.value)}
                aria-label="Filter storage by biome"
                className="flex-1 md:flex-initial px-2.5 py-2 md:py-1.5 rounded-lg bg-[#070D19] border border-slate-700/90 text-base md:text-[11px] font-bold text-slate-200 uppercase outline-none focus:border-cyan-400 cursor-pointer"
              >
                {availableBiomes.map((b) => (
                  <option key={b} value={b}>
                    {b === 'all' ? 'ALL BIOMES' : b}
                  </option>
                ))}
              </select>

              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                aria-label="Sort caught Pokémon"
                className="flex-1 md:flex-initial px-2.5 py-2 md:py-1.5 rounded-lg bg-[#070D19] border border-slate-700/90 text-base md:text-[11px] font-bold text-slate-200 uppercase outline-none focus:border-cyan-400 cursor-pointer"
              >
                <option value="cp">SORT BY CP</option>
                <option value="recent">RECENT CAUGHT</option>
                <option value="level">LEVEL HIGH–LOW</option>
                <option value="alpha">NAME A–Z</option>
              </select>

              <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#070D19] border border-slate-800 hover:border-amber-400/55 text-[11px] font-bold text-slate-200 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={shinyOnly}
                  onChange={(e) => setShinyOnly(e.target.checked)}
                  className="accent-cyan-400 w-3.5 h-3.5 rounded cursor-pointer"
                />
                <span>Show Shinies</span>
              </label>

              <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#070D19] border border-slate-800 hover:border-violet-400/55 text-[11px] font-bold text-slate-200 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={tradeableOnly}
                  onChange={(e) => setTradeableOnly(e.target.checked)}
                  className="accent-cyan-400 w-3.5 h-3.5 rounded cursor-pointer"
                />
                <span>Tradeable Only</span>
              </label>
            </div>
          </div>

          {/* Compact Origin Filter Chips (Desktop always visible; mobile inside expanded filters) */}
          <div className={`${mobileFiltersOpen ? 'flex' : 'hidden'} md:flex flex-wrap items-center gap-1.5`}>
            {[
              { id: 'all', label: 'All Origins' },
              { id: 'caught', label: 'Caught' },
              { id: 'traded', label: 'Traded' },
              { id: 'milestone', label: 'Milestone' },
              { id: 'gift', label: 'Gift' },
              { id: 'fusion', label: 'Fusion' },
            ].map((chip) => {
              const active = originFilter === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  data-testid={`squad-origin-filter-${chip.id}`}
                  onClick={() => setOriginFilter(chip.id)}
                  className={`min-h-[34px] px-3 py-1 rounded-lg border text-[11px] font-extrabold uppercase tracking-wider cursor-pointer transition-colors ${
                    active
                      ? 'bg-cyan-500/20 border-cyan-300/70 text-cyan-100 shadow-[0_0_12px_rgba(34,211,238,0.2)]'
                      : 'bg-[#0d1422]/60 border-white/12 text-slate-300 hover:border-cyan-400/40 hover:text-white'
                  }`}
                >
                  {chip.label}
                </button>
              );
            })}
          </div>

          {/* 4-Column Spacious PokéBox Grid */}
          {filteredStorage.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-800 bg-[#0A1120]/70 py-14 text-center space-y-2.5">
              <Sparkles className="w-8 h-8 text-cyan-400/70 mx-auto" />
              <p className="text-sm font-bold text-slate-300">No Pokémon match your current filter.</p>
              <button
                type="button"
                onClick={() => onNavigate?.('catch')}
                className="px-4 py-2 rounded-xl bg-emerald-500 text-slate-950 text-xs font-black cursor-pointer"
              >
                Launch 3D Catch Expedition
              </button>
            </div>
          ) : (
            <div
              data-testid="pokebox-4col-grid"
              className="grid grid-cols-2 md:grid-cols-2 lg:grid-cols-4 gap-2.5 md:gap-4"
            >
              {filteredStorage.map((p) => {
                const t1 = TYPE_STYLES[p.primary_type] || TYPE_STYLES.normal;
                const t2 = p.secondary_type ? TYPE_STYLES[p.secondary_type] || TYPE_STYLES.normal : null;
                const glowHex = p.is_shiny ? '#FACC15' : t1.hex || '#22D3EE';
                const origin = getOriginBadgeMeta(p);
                const obtainedFrom = inferObtainedFromLabel(p);

                return (
                  <article
                    key={p.id}
                    className={`rounded-2xl border p-2.5 md:p-3.5 flex flex-col md:flex-row md:items-center gap-2 md:gap-3.5 transition-all ${
                      p.is_shiny
                        ? 'border-amber-400/55 bg-amber-950/25 backdrop-blur-md shadow-[0_0_24px_rgba(250,204,21,0.16)]'
                        : 'border-white/12 bg-[#0f172a]/55 backdrop-blur-md hover:bg-[#162038]/65 hover:border-white/25 shadow-[0_8px_24px_rgba(0,0,0,0.32)]'
                    }`}
                  >
                    {/* MOBILE COMPACT POKÉMON GO-STYLE VERTICAL CARD (< 768px) */}
                    <div className="md:hidden flex flex-col gap-2 h-full">
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-mono-num text-[11px] font-black text-amber-300 truncate">
                          CP {Number(p.cp).toLocaleString()}
                        </span>
                        <button
                          type="button"
                          onClick={() => toggleFavorite(p.id)}
                          aria-label={`Toggle favorite for ${p.display_name}`}
                          className={`p-1 rounded-lg cursor-pointer ${
                            p.is_favorite ? 'text-amber-300' : 'text-slate-500'
                          }`}
                        >
                          <Star className={`w-3.5 h-3.5 ${p.is_favorite ? 'fill-amber-300' : ''}`} />
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => setMobileActionPokemon(p)}
                        className="flex flex-col items-center text-center gap-1 cursor-pointer active:scale-[0.98]"
                      >
                        <div className="relative w-20 h-20 flex items-center justify-center">
                          <div
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-1 rounded-full blur-lg opacity-35"
                            style={{ background: `radial-gradient(circle, ${glowHex} 0%, transparent 72%)` }}
                          />
                          {p.is_shiny && (
                            <Sparkles aria-hidden="true" className="absolute top-0 right-0 w-3.5 h-3.5 text-amber-300 z-20" />
                          )}
                          <img
                            src={p.artwork_url}
                            alt={p.display_name}
                            loading="lazy"
                            decoding="async"
                            onError={(e) => {
                              const fallback = getSpriteFallbackUrl(p.species_id || p.pokemon_id);
                              if (e.currentTarget.src !== fallback) e.currentTarget.src = fallback;
                            }}
                            className="relative z-10 w-16 h-16 object-contain drop-shadow-[0_6px_12px_rgba(0,0,0,0.7)]"
                          />
                        </div>
                        <h3 className="font-display text-xs font-black text-white truncate w-full">
                          {p.nickname || p.display_name}
                        </h3>
                        <div className="flex items-center justify-center gap-1 flex-wrap">
                          <span className={`px-1.5 py-0.5 rounded text-[8px] font-black uppercase border ${t1.bg} ${t1.text} ${t1.border}`}>
                            {t1.label}
                          </span>
                          {t2 && (
                            <span className={`px-1.5 py-0.5 rounded text-[8px] font-black uppercase border ${t2.bg} ${t2.text} ${t2.border}`}>
                              {t2.label}
                            </span>
                          )}
                          <span className="text-[10px] font-mono-num text-slate-400 font-bold">Lv.{p.level}</span>
                        </div>
                      </button>

                      <div className="grid grid-cols-2 gap-1.5 mt-auto pt-1">
                        <button
                          type="button"
                          onClick={() => (p.in_squad ? removeFromSquad(p.id) : handleAddToSquad(p))}
                          className={`min-h-[36px] px-1.5 rounded-xl border text-[11px] font-bold transition-colors cursor-pointer active:scale-95 ${
                            p.in_squad
                              ? 'bg-emerald-950/70 border-emerald-400/50 text-emerald-200'
                              : 'bg-cyan-500/15 border-cyan-400/50 text-cyan-100'
                          }`}
                        >
                          {p.in_squad ? '✓ Squad' : '+ Squad'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setMobileActionPokemon(p)}
                          className="min-h-[36px] px-1.5 rounded-xl bg-slate-900/95 border border-white/15 text-[11px] font-bold text-slate-100 cursor-pointer active:scale-95"
                        >
                          Manage
                        </button>
                      </div>
                    </div>

                    {/* DESKTOP LEFT: Glowing Circular Holographic Pad (>= 768px) */}
                    <div className="hidden md:flex relative w-[84px] h-[94px] flex-col items-center justify-center shrink-0">
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-1 rounded-full blur-xl opacity-38"
                        style={{
                          background: `radial-gradient(circle, ${glowHex} 0%, transparent 72%)`,
                        }}
                      />

                      {p.is_shiny && (
                        <Sparkles
                          aria-hidden="true"
                          className="pointer-events-none absolute top-0 right-1 w-3.5 h-3.5 text-amber-300 z-20"
                        />
                      )}

                      <img
                        src={p.artwork_url}
                        alt={p.display_name}
                        loading="lazy"
                        decoding="async"
                        onError={(e) => {
                          const fallback = getSpriteFallbackUrl(p.species_id || p.pokemon_id);
                          if (e.currentTarget.src !== fallback) {
                            e.currentTarget.src = fallback;
                          }
                        }}
                        className="relative z-10 w-[72px] h-[72px] object-contain drop-shadow-[0_6px_12px_rgba(0,0,0,0.7)]"
                      />

                      {/* Concentric Holo-Pad Ring Base */}
                      <div
                        aria-hidden="true"
                        className="relative -mt-2 w-20 h-5 flex items-center justify-center pointer-events-none"
                      >
                        <div
                          className="absolute inset-0 rounded-[50%] border opacity-85"
                          style={{
                            borderColor: glowHex,
                            background: `radial-gradient(ellipse at center, ${glowHex}44 0%, transparent 75%)`,
                            boxShadow: `0 0 16px ${glowHex}55`,
                          }}
                        />
                        <div
                          className="absolute inset-x-4 inset-y-1 rounded-[50%] opacity-75"
                          style={{ backgroundColor: `${glowHex}55` }}
                        />
                      </div>
                    </div>

                    {/* DESKTOP RIGHT: Name, CP, Level, Types & 5 Clean Action Buttons (>= 768px) */}
                    <div className="hidden md:block min-w-0 flex-1 space-y-2">
                      <div>
                        <div className="flex items-baseline justify-between gap-2">
                          <h3 className="font-display text-sm sm:text-[15px] font-black text-white truncate">
                            {p.nickname || p.display_name}
                          </h3>
                          <span className="font-mono-num text-xs sm:text-sm font-black text-amber-300 shrink-0">
                            CP {Number(p.cp).toLocaleString()}
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-2 mt-1">
                          <div className="flex items-center gap-1 flex-wrap">
                            <span
                              className={`px-1.5 py-0.5 rounded text-[8px] font-black uppercase border ${t1.bg} ${t1.text} ${t1.border}`}
                            >
                              {t1.label}
                            </span>
                            {t2 && (
                              <span
                                className={`px-1.5 py-0.5 rounded text-[8px] font-black uppercase border ${t2.bg} ${t2.text} ${t2.border}`}
                              >
                                {t2.label}
                              </span>
                            )}
                            {p.trade_locked && (
                              <Lock className="w-3 h-3 text-rose-400 shrink-0" title="Trade Locked" />
                            )}
                            <span
                              title={`Origin: ${obtainedFrom}`}
                              className={`px-1.5 py-0.5 rounded text-[8px] font-black uppercase border ${origin.pillClass}`}
                            >
                              {origin.label}
                            </span>
                          </div>

                          <button
                            type="button"
                            onClick={() => toggleFavorite(p.id)}
                            aria-label={`Toggle favorite for ${p.display_name}`}
                            className={`inline-flex items-center gap-1 font-mono-num text-[11px] font-bold shrink-0 cursor-pointer ${
                              p.is_favorite ? 'text-amber-300' : 'text-slate-400 hover:text-amber-200'
                            }`}
                          >
                            <Star className={`w-3 h-3 ${p.is_favorite ? 'fill-amber-300' : ''}`} />
                            <span>Level {p.level}</span>
                          </button>
                        </div>
                      </div>

                      {/* 5 Clean Action Buttons: Row 1 (+ Squad, Modify, Details) | Row 2 (Send to Lab, Release) */}
                      <div className="space-y-1.5 text-[10px] font-bold">
                        <div className="grid grid-cols-3 gap-1">
                          <button
                            type="button"
                            disabled={p.in_squad}
                            onClick={() => handleAddToSquad(p)}
                            className={`py-1 px-1.5 rounded-lg border whitespace-nowrap transition-colors cursor-pointer ${
                              p.in_squad
                                ? 'bg-emerald-950/60 border-emerald-500/45 text-emerald-300 cursor-default'
                                : 'bg-cyan-500/15 hover:bg-cyan-500/25 border-cyan-400/50 text-cyan-100'
                            }`}
                          >
                            {p.in_squad ? 'In Squad' : '+ Squad'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingPokemonId(p.id)}
                            className="py-1 px-1.5 rounded-lg bg-slate-900/95 hover:bg-cyan-950/60 border border-slate-700/90 hover:border-cyan-400/50 text-slate-200 inline-flex items-center justify-center gap-1 whitespace-nowrap transition-colors cursor-pointer"
                          >
                            <Pencil className="w-2.5 h-2.5 text-cyan-300 shrink-0" />
                            <span>Modify</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onNavigate?.('detail', p.species_id || p.pokemon_id)}
                            className="py-1 px-1.5 rounded-lg bg-slate-900/95 hover:bg-slate-800 border border-slate-700/90 text-slate-200 inline-flex items-center justify-center gap-1 whitespace-nowrap transition-colors cursor-pointer"
                          >
                            <Eye className="w-2.5 h-2.5 text-slate-300 shrink-0" />
                            <span>Details</span>
                          </button>
                        </div>

                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleSendToFusion(p)}
                            className="py-1 px-2 rounded-lg bg-slate-900/95 hover:bg-purple-950/60 border border-slate-700/90 hover:border-purple-400/50 text-slate-200 hover:text-purple-100 inline-flex items-center justify-center gap-1 whitespace-nowrap transition-colors cursor-pointer"
                          >
                            <FlaskConical className="w-2.5 h-2.5 text-purple-300 shrink-0" />
                            <span>Send to Lab</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteTarget(p)}
                            aria-label={`Delete Pokémon ${p.nickname || p.display_name}`}
                            className="py-1 px-2 rounded-lg bg-rose-950/55 hover:bg-rose-600 border border-rose-500/50 text-rose-200 hover:text-white inline-flex items-center justify-center gap-1 whitespace-nowrap transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-2.5 h-2.5 shrink-0" />
                            <span>Release</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* 4. FULL-WIDTH BOTTOM CATCH POKÉDEX TRACKER */}
        <CatchMiniPokedex
          caughtDexRegistry={caughtDexRegistry}
          isSpeciesCaught={isSpeciesCaught}
          getSpeciesBoxCount={getSpeciesBoxCount}
          onSelectSpecies={(speciesId) => onNavigate?.('detail', speciesId)}
        />

        {/* 5. COMPACT BOTTOM STATUS & COMMUNITY DOCK (Desktop only — MobileBottomNav already provides Friends & Profile) */}
        <footer className="hidden md:flex rounded-2xl border border-white/15 bg-[#0d1422]/55 backdrop-blur-md px-4 py-2.5 flex-wrap items-center justify-between gap-3 shadow-[0_8px_32px_rgba(0,0,0,0.4)]">
          <div className="flex items-center gap-2 text-xs text-slate-300">
            <Flame className="w-4 h-4 text-orange-400 shrink-0" />
            <span>
              Daily Challenges:{' '}
              <strong className="text-amber-200 font-mono-num">
                {dailyDone}/{dailyTotal} Completed
              </strong>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate?.('community')}
              className="inline-flex items-center gap-2 px-5 min-h-[44px] rounded-xl bg-cyan-500/15 border border-cyan-400/45 text-cyan-200 hover:bg-cyan-500/25 text-xs font-bold uppercase tracking-wider shadow-[0_0_16px_rgba(34,211,238,0.18)] transition-colors cursor-pointer"
            >
              <Users className="w-4 h-4 text-cyan-300" />
              <span>FRIENDS HUB</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate?.('profile')}
              className="inline-flex items-center gap-2 px-5 min-h-[44px] rounded-xl bg-[#0d1422]/70 backdrop-blur-md border border-amber-400/40 text-amber-300 hover:bg-amber-400/15 text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer"
            >
              <Settings className="w-4 h-4 text-amber-300" />
              <span>SETTINGS</span>
            </button>
          </div>
        </footer>
      </div>

      {/* Confirm Release / Delete Pokémon Modal */}
      {confirmDeleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm Release Pokémon"
          onClick={(e) => {
            if (e.target === e.currentTarget) setConfirmDeleteTarget(null);
          }}
        >
          <div className="w-full max-w-md rounded-2xl border border-rose-500/55 bg-[#0A1120] p-5 space-y-4 shadow-[0_0_45px_rgba(244,63,94,0.22)]">
            <div className="flex items-center gap-3">
              <img
                src={confirmDeleteTarget.artwork_url}
                alt={confirmDeleteTarget.display_name}
                className="w-14 h-14 rounded-xl bg-slate-950 p-1 object-contain border border-slate-800 shrink-0"
              />
              <div>
                <h3 className="font-display text-lg font-black text-white">
                  Release {confirmDeleteTarget.nickname || confirmDeleteTarget.display_name}?
                </h3>
                <p className="text-xs text-slate-400">
                  CP {Number(confirmDeleteTarget.cp).toLocaleString()} • Level {confirmDeleteTarget.level}
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-emerald-400/35 bg-emerald-950/30 p-3 text-xs text-emerald-200">
              <strong>Pokédex Safe:</strong> Releasing this Pokémon removes it from your{' '}
              {confirmDeleteTarget.in_squad ? 'Active Squad & PokéBox' : 'PokéBox'} and grants{' '}
              <strong className="text-amber-300">
                +{calculateReleaseReward(confirmDeleteTarget)} PokéCoins
              </strong>
              , while keeping <strong>{confirmDeleteTarget.display_name}</strong> permanently marked as{' '}
              <strong>Caught ✓</strong> in your Catch Pokédex!
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteTarget(null)}
                className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDeletePokemon}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Yes, Release (+{calculateReleaseReward(confirmDeleteTarget)} 🪙)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Pokémon Modify / Care Inspector Modal */}
      {editingPokemon && (
        <PokemonModifyModal
          pokemon={editingPokemon}
          pokecoins={pokecoins}
          onClose={(msg) => {
            setEditingPokemonId(null);
            if (typeof msg === 'string') showToast(msg);
          }}
          onSaveDetails={updatePokemonDetails}
          onPowerUp={powerUpPokemon}
          onRelease={releasePokemon}
          onSendToExchange={handleSendToExchange}
        />
      )}

      {/* Mobile Pokémon Quick Actions Bottom Sheet (Active Squad + PokéBox) */}
      {mobileActionPokemon && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Actions for ${mobileActionPokemon.display_name}`}
          onClick={() => setMobileActionPokemon(null)}
          className="md:hidden fixed inset-0 z-[65] flex items-end bg-slate-950/80 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full rounded-t-3xl bg-[#0b1222]/98 border-t border-cyan-400/35 p-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] space-y-3 text-slate-100"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src={mobileActionPokemon.artwork_url}
                  alt={mobileActionPokemon.display_name}
                  className="w-12 h-12 object-contain rounded-xl bg-slate-900 border border-white/10 p-1 shrink-0"
                />
                <div className="min-w-0">
                  <div className="font-display text-sm font-black text-white truncate">
                    {mobileActionPokemon.nickname || mobileActionPokemon.display_name}
                  </div>
                  <div className="text-[11px] font-mono-num text-amber-300 font-bold">
                    CP {Number(mobileActionPokemon.cp).toLocaleString()} · Lv.{mobileActionPokemon.level}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileActionPokemon(null)}
                aria-label="Close actions"
                className="w-9 h-9 rounded-xl bg-slate-900 border border-white/15 flex items-center justify-center text-slate-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs font-bold">
              <button
                type="button"
                onClick={() => {
                  const id = mobileActionPokemon.id;
                  setMobileActionPokemon(null);
                  setEditingPokemonId(id);
                }}
                className="col-span-2 min-h-[44px] rounded-xl bg-gradient-to-r from-cyan-400 to-amber-300 text-slate-950 font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Pencil className="w-4 h-4" />
                <span>Modify / Power Up</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = mobileActionPokemon;
                  setMobileActionPokemon(null);
                  if (target.in_squad) removeFromSquad(target.id);
                  else handleAddToSquad(target);
                }}
                className={`min-h-[42px] rounded-xl border inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                  mobileActionPokemon.in_squad
                    ? 'bg-amber-500/15 border-amber-400/50 text-amber-200'
                    : 'bg-cyan-500/15 border-cyan-400/50 text-cyan-100'
                }`}
              >
                <Users className="w-4 h-4" />
                <span>{mobileActionPokemon.in_squad ? 'Remove Squad' : 'Add to Squad'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const speciesId = mobileActionPokemon.species_id || mobileActionPokemon.pokemon_id;
                  setMobileActionPokemon(null);
                  onNavigate?.('detail', speciesId);
                }}
                className="min-h-[42px] rounded-xl bg-slate-900 border border-white/15 text-slate-100 inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Eye className="w-4 h-4 text-cyan-300" />
                <span>Details</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = mobileActionPokemon;
                  setMobileActionPokemon(null);
                  handleDeployArena2D(target);
                }}
                className="min-h-[42px] rounded-xl bg-emerald-950/60 border border-emerald-400/45 text-emerald-200 inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Swords className="w-4 h-4 text-emerald-300" />
                <span>Arena 3D</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = mobileActionPokemon;
                  setMobileActionPokemon(null);
                  handleSendToFusion(target);
                }}
                className="min-h-[42px] rounded-xl bg-purple-950/50 border border-purple-400/45 text-purple-200 inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <FlaskConical className="w-4 h-4 text-purple-300" />
                <span>Fusion Lab</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = mobileActionPokemon;
                  setMobileActionPokemon(null);
                  setConfirmDeleteTarget(target);
                }}
                className="col-span-2 min-h-[42px] rounded-xl bg-rose-950/60 border border-rose-500/50 text-rose-200 inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>Release Pokémon (+{calculateReleaseReward(mobileActionPokemon)} 🪙)</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Squad vs. Squad 6v6 Challenge Arena Modal */}
      <SquadVsSquadModal
        open={squadBattleOpen}
        onClose={() => setSquadBattleOpen(false)}
      />
    </main>
  );
}
