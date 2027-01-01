import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Bug,
  CircleDot,
  Cog,
  Crown,
  Dices,
  Droplets,
  Flame,
  Flower2,
  FolderOpen,
  Gem,
  Ghost,
  Leaf,
  LogOut,
  Maximize2,
  Moon,
  Mountain,
  Ruler,
  Skull,
  Snowflake,
  Sparkles,
  Swords,
  Weight,
  Wind,
  Zap,
  Brain,
} from 'lucide-react';
import { FORM_BADGE_STYLES, TYPE_STYLES, formatDexNumber } from '../data/pokemonMeta.js';
import { usePokemonDetail } from '../hooks/usePokemonDetail.js';
import { useNavigationHistory } from '../hooks/useNavigationHistory.jsx';
import { useProgression } from '../hooks/useProgression.jsx';
import { fetchPokemonCatalogue } from '../services/pokemonService.js';
import { isSupabaseConfigured } from '../services/supabaseClient.js';
import { playSound } from '../services/soundManager.js';
import BackButton from '../components/BackButton.jsx';
import AudioControls from '../components/AudioControls.tsx';
import { analyzePokemonBattleProfile } from '../utils/battleIntelligence.js';
import { applySeoToDocument, buildRouteSeo } from '../utils/seo.js';
import PokedexWorldBackdrop from '../components/PokedexWorldBackdrop.jsx';
import PokemonArtworkViewer from '../components/PokemonArtworkViewer.jsx';
import PokemonImage from '../components/PokemonImage.jsx';
import PokemonTypes, { TypeBadge } from '../components/PokemonTypes.jsx';
import PokemonStats from '../components/PokemonStats.jsx';
import PokemonAbilities from '../components/PokemonAbilities.jsx';
import PokemonWeaknesses from '../components/PokemonWeaknesses.jsx';
import PokemonEvolutionChain from '../components/PokemonEvolutionChain.jsx';
import PokemonMoves from '../components/PokemonMoves.jsx';
import PokemonSearchPicker from '../components/PokemonSearchPicker.jsx';
import PokemonCard from '../components/PokemonCard.jsx';

export default function PokemonDetailPage({
  pokemonId,
  typeMatrix,
  onNavigate,
  catalogue,
}) {
  const { detail, loading, error } = usePokemonDetail(pokemonId);
  const navHistory = useNavigationHistory();
  const { recordPokedexInspection } = useProgression();
  const [shiny, setShiny] = useState(false);
  const [selectedForm, setSelectedForm] = useState(null);
  const [artworkViewerOpen, setArtworkViewerOpen] = useState(false);

  const battleProfile = useMemo(
    () => (detail ? analyzePokemonBattleProfile(detail, typeMatrix) : null),
    [detail, typeMatrix]
  );

  useEffect(() => {
    setSelectedForm(null);
    setShiny(false);
    setArtworkViewerOpen(false);
  }, [pokemonId]);

  useEffect(() => {
    if (detail?.id) {
      recordPokedexInspection(detail.id);
    }
  }, [detail?.id, recordPokedexInspection]);

  useEffect(() => {
    if (detail && pokemonId) {
      applySeoToDocument(buildRouteSeo('detail', { pokemonId, pokemonDetail: detail }));
    }
  }, [detail, pokemonId]);

  const featuredPokemon = (catalogue?.items || []).slice(0, 6);
  const [pickingRandom, setPickingRandom] = useState(false);

  const typeCategories = [
    ['Fire', 'fire', Flame, 'from-orange-500/25 via-orange-950/60 to-[#0C121E] text-orange-200 border-orange-500/45 hover:border-orange-400 hover:shadow-[0_0_22px_rgba(249,115,22,0.28)]'],
    ['Water', 'water', Droplets, 'from-sky-500/25 via-sky-950/60 to-[#0C121E] text-sky-200 border-sky-500/45 hover:border-sky-400 hover:shadow-[0_0_22px_rgba(56,189,248,0.28)]'],
    ['Grass', 'grass', Leaf, 'from-emerald-500/25 via-emerald-950/60 to-[#0C121E] text-emerald-200 border-emerald-500/45 hover:border-emerald-400 hover:shadow-[0_0_22px_rgba(16,185,129,0.28)]'],
    ['Electric', 'electric', Zap, 'from-amber-400/25 via-amber-950/60 to-[#0C121E] text-amber-200 border-amber-400/45 hover:border-amber-300 hover:shadow-[0_0_22px_rgba(251,191,36,0.28)]'],
    ['Psychic', 'psychic', Brain, 'from-pink-500/25 via-pink-950/60 to-[#0C121E] text-pink-200 border-pink-500/45 hover:border-pink-400 hover:shadow-[0_0_22px_rgba(236,72,153,0.28)]'],
    ['Dragon', 'dragon', Swords, 'from-indigo-500/25 via-indigo-950/60 to-[#0C121E] text-indigo-200 border-indigo-500/45 hover:border-indigo-400 hover:shadow-[0_0_22px_rgba(99,102,241,0.28)]'],
    ['Dark', 'dark', Moon, 'from-slate-600/25 via-slate-900/70 to-[#0C121E] text-slate-200 border-slate-500/45 hover:border-slate-300 hover:shadow-[0_0_22px_rgba(148,163,184,0.24)]'],
    ['Ice', 'ice', Snowflake, 'from-cyan-400/25 via-cyan-950/60 to-[#0C121E] text-cyan-200 border-cyan-400/45 hover:border-[#20E6F0] hover:shadow-[0_0_22px_rgba(32,230,240,0.28)]'],
    ['Fighting', 'fighting', Swords, 'from-rose-500/25 via-rose-950/60 to-[#0C121E] text-rose-200 border-rose-500/45 hover:border-rose-400 hover:shadow-[0_0_22px_rgba(244,63,94,0.28)]'],
    ['Ghost', 'ghost', Ghost, 'from-violet-500/25 via-violet-950/60 to-[#0C121E] text-violet-200 border-violet-500/45 hover:border-violet-400 hover:shadow-[0_0_22px_rgba(139,92,246,0.28)]'],
    ['Ground', 'ground', Mountain, 'from-amber-600/25 via-yellow-950/60 to-[#0C121E] text-amber-200 border-amber-500/45 hover:border-amber-400 hover:shadow-[0_0_22px_rgba(217,119,6,0.28)]'],
    ['Flying', 'flying', Wind, 'from-blue-400/25 via-blue-950/60 to-[#0C121E] text-blue-200 border-blue-400/45 hover:border-blue-300 hover:shadow-[0_0_22px_rgba(96,165,250,0.28)]'],
    ['Normal', 'normal', CircleDot, 'from-stone-400/20 via-stone-900/65 to-[#0C121E] text-stone-200 border-stone-500/45 hover:border-stone-300 hover:shadow-[0_0_20px_rgba(168,162,158,0.24)]'],
    ['Poison', 'poison', Skull, 'from-purple-500/25 via-purple-950/60 to-[#0C121E] text-purple-200 border-purple-500/45 hover:border-purple-400 hover:shadow-[0_0_22px_rgba(168,85,247,0.28)]'],
    ['Bug', 'bug', Bug, 'from-lime-500/25 via-lime-950/60 to-[#0C121E] text-lime-200 border-lime-500/45 hover:border-lime-400 hover:shadow-[0_0_22px_rgba(132,204,22,0.28)]'],
    ['Rock', 'rock', Gem, 'from-yellow-700/25 via-stone-900/70 to-[#0C121E] text-amber-200 border-amber-700/50 hover:border-amber-500 hover:shadow-[0_0_22px_rgba(180,83,9,0.28)]'],
    ['Steel', 'steel', Cog, 'from-slate-400/25 via-slate-900/70 to-[#0C121E] text-slate-200 border-slate-400/45 hover:border-slate-300 hover:shadow-[0_0_22px_rgba(148,163,184,0.25)]'],
    ['Fairy', 'fairy', Flower2, 'from-fuchsia-400/25 via-rose-950/60 to-[#0C121E] text-pink-200 border-pink-400/45 hover:border-pink-300 hover:shadow-[0_0_22px_rgba(244,114,182,0.28)]'],
  ];

  const openRandomPokemon = async () => {
    if (pickingRandom) return;
    const localPool = (catalogue?.items || []).filter((p) => p?.id > 0);
    const total = Number(catalogue?.totalCount || localPool.length || 1351);
    if (isSupabaseConfigured()) {
      setPickingRandom(true);
      try {
        const totalPages = Math.max(1, Math.ceil(total / 24));
        const randomPage = Math.max(1, Math.floor(Math.random() * totalPages) + 1);
        let res = await fetchPokemonCatalogue({ page: randomPage, pageSize: 24 });
        let pool = (res?.items || []).filter((p) => p?.id > 0);
        if (pool.length === 0 && res?.totalPages > 0) {
          const safePage = Math.max(1, Math.floor(Math.random() * res.totalPages) + 1);
          res = await fetchPokemonCatalogue({ page: safePage, pageSize: 24 });
          pool = (res?.items || []).filter((p) => p?.id > 0);
        }
        if (pool.length > 0) {
          const picked = pool[Math.floor(Math.random() * pool.length)];
          onNavigate('detail', picked.id);
          return;
        }
      } catch {
        // Fallback to loaded catalogue pool
      } finally {
        setPickingRandom(false);
      }
    }
    if (localPool.length > 0) {
      const picked = localPool[Math.floor(Math.random() * localPool.length)];
      onNavigate('detail', picked.id);
    }
  };

  if (!pokemonId) {
    const configured = isSupabaseConfigured();
    const isConnected = Boolean(configured && !catalogue?.error);

    return (
      <div className="lobby-page relative isolate min-h-dvh overflow-x-clip bg-[#070b14]">
        <PokedexWorldBackdrop />

        <main className="esports-main space-y-6">
          {/* Header */}
          <header className="space-y-3">
            <div className="flex flex-wrap items-start sm:items-center justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2.5">
                  <BackButton fallbackRoute="home" onNavigate={onNavigate} />
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-slate-900/90 border border-slate-700/75 text-[10px] font-black uppercase tracking-[0.2em] text-amber-300">
                    <Sparkles className="w-3 h-3 text-[#20E6F0]" /> POKÉDROPIN · DISCOVERY LAB
                  </span>
                </div>
                <h1 className="font-display text-3xl sm:text-4xl lg:text-[2.6rem] font-black tracking-tight text-white leading-tight drop-shadow-[0_2px_14px_rgba(0,0,0,0.85)]">
                  Pokémon Profile <span className="text-amber-400">Inspector</span>
                </h1>
                <p className="text-xs sm:text-sm text-slate-200 drop-shadow-[0_1px_8px_rgba(0,0,0,0.85)]">
                  Discover, explore and analyze every Pokémon.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {isConnected ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-950/75 border border-emerald-400/45 text-[10px] font-black uppercase tracking-wider text-emerald-300">
                    <span className="online-dot" /> LIVE DATA
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-950/70 border border-amber-400/45 text-[10px] font-black uppercase tracking-wider text-amber-300">
                    Offline
                  </span>
                )}

                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[10px] font-bold uppercase tracking-wider ${
                    isConnected
                      ? 'bg-sky-950/75 border-cyan-400/40 text-cyan-200'
                      : 'bg-slate-900 border-slate-700 text-slate-400'
                  }`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${isConnected ? 'bg-[#20E6F0]' : 'bg-slate-500'}`} />
                  {isConnected ? 'Connected' : 'Disconnected'}
                </span>

                <div className="hidden lg:block">
                  <div className="hidden md:block">
            <AudioControls variant="compact" />
          </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    playSound('navigate', { forceGesture: true });
                    onNavigate('home');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/15 border border-[#F02B9B]/55 text-xs font-bold text-rose-200 hover:bg-rose-500/25 hover:border-[#F02B9B] transition-colors cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Exit
                </button>
              </div>
            </div>

            <div className="relative h-px w-full bg-slate-800/90">
              <div
                aria-hidden="true"
                className="absolute left-0 top-0 h-[2px] w-44 rounded-full bg-gradient-to-r from-amber-400 via-[#20E6F0] to-[#F02B9B] shadow-[0_0_12px_rgba(32,230,240,0.4)]"
              />
            </div>
          </header>

          {/* Search & Discovery Toolbar */}
          <section
            aria-label="Search and Discovery Toolbar"
            className="rounded-2xl bg-[#0d1422]/60 backdrop-blur-md border border-white/15 ring-1 ring-inset ring-white/10 p-3.5 shadow-[0_12px_36px_rgba(0,0,0,0.4)]"
          >
            <div className="flex flex-col lg:flex-row items-stretch lg:items-center gap-3">
              <div className="flex-1 min-w-0">
                <PokemonSearchPicker
                  onSelect={(p) => onNavigate('detail', p.id)}
                  placeholder="Search Pokémon by name, Pokédex number or form..."
                  actionLabel="Inspect"
                />
              </div>

              <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    playSound('select', { forceGesture: true });
                    openRandomPokemon();
                  }}
                  disabled={pickingRandom || ((catalogue?.items || []).length === 0 && !isConnected)}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 font-black text-xs uppercase tracking-wider shadow-[0_0_20px_rgba(251,191,36,0.28)] hover:-translate-y-0.5 transition-all cursor-pointer disabled:cursor-not-allowed"
                >
                  <Dices className="w-4 h-4" />
                  <span>{pickingRandom ? 'Picking...' : 'Random Pokémon'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    playSound('navigate', { forceGesture: true });
                    onNavigate('pokedex');
                  }}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#070B13] border border-[#20E6F0]/50 hover:border-[#20E6F0] text-cyan-200 hover:text-white font-bold text-xs uppercase tracking-wider shadow-[0_0_16px_rgba(32,230,240,0.14)] hover:-translate-y-0.5 transition-all cursor-pointer"
                >
                  <FolderOpen className="w-4 h-4 text-[#20E6F0]" />
                  <span>Browse Pokédex</span>
                  <ArrowRight className="w-3.5 h-3.5 text-[#20E6F0]" />
                </button>
              </div>
            </div>
          </section>

          {/* Curated 6-Card Horizontal Featured Pokémon Showcase */}
          <section className="space-y-3" aria-label="Featured Pokémon">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <p className="text-[10px] font-black uppercase tracking-[0.22em] text-amber-400">
                  CURATED FROM YOUR CATALOGUE
                </p>
                <h2 className="font-display text-xl sm:text-2xl font-black text-white tracking-tight">
                  Featured Pokémon
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('pokedex')}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-300 hover:text-amber-200 transition-colors cursor-pointer"
              >
                <span>View full catalogue</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {catalogue?.loading ? (
              <div className="flex xl:grid xl:grid-cols-6 gap-3.5 overflow-x-auto pb-2">
                {Array.from({ length: 6 }).map((_, index) => (
                  <div
                    key={index}
                    className="min-w-[225px] sm:min-w-[235px] xl:min-w-0 h-80 rounded-2xl bg-[#0D1422] border border-slate-800 animate-pulse shrink-0"
                  />
                ))}
              </div>
            ) : featuredPokemon.length > 0 ? (
              <div className="flex xl:grid xl:grid-cols-6 gap-3.5 overflow-x-auto pb-2 snap-x xl:overflow-visible">
                {featuredPokemon.map((pokemon) => (
                  <div
                    key={pokemon.id}
                    className="min-w-[225px] sm:min-w-[235px] xl:min-w-0 snap-start shrink-0 xl:shrink flex"
                  >
                    <div className="w-full flex [&>div]:w-full">
                      <PokemonCard pokemon={pokemon} onSelect={(p) => onNavigate('detail', p.id)} />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-2xl bg-[#0C121E]/85 border border-slate-800 p-6 text-xs text-slate-300 text-center">
                Connect the Supabase catalogue data to populate Featured Pokémon.
              </div>
            )}
          </section>

          {/* Lower Discovery Grid: Explore by Type (Left) + Knowledge Panel (Right) */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            {/* Left: All 18 Pokémon Types */}
            <section className="xl:col-span-8 space-y-3" aria-label="Explore by Type">
              <div>
                <p className="text-[10px] font-black uppercase tracking-[0.22em] text-[#20E6F0]">
                  FIND YOUR BATTLE STYLE
                </p>
                <h2 className="font-display text-xl sm:text-2xl font-black text-white tracking-tight">
                  Explore by Type
                </h2>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
                {typeCategories.map(([label, value, Icon, styleClasses]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => {
                      playSound('select', { forceGesture: true });
                      onNavigate('pokedex', value);
                    }}
                    className={`group rounded-2xl border bg-gradient-to-b p-3.5 text-center flex flex-col items-center justify-center gap-2 transition-all duration-200 hover:-translate-y-1 cursor-pointer ${styleClasses}`}
                  >
                    <span className="w-9 h-9 rounded-xl bg-black/30 border border-white/10 flex items-center justify-center group-hover:scale-110 transition-transform">
                      <Icon className="w-4 h-4" />
                    </span>
                    <div>
                      <div className="font-display text-sm font-extrabold text-white leading-tight">
                        {label}
                      </div>
                      <div className="text-[10px] text-slate-300/80 mt-0.5">
                        Browse type
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </section>

            {/* Right-Side Discovery & Knowledge Base Panel */}
            <aside className="xl:col-span-4 space-y-4" aria-label="Knowledge Base Panel">
              <div className="rounded-2xl bg-[#0C121E]/95 border border-indigo-400/30 p-5 space-y-3 shadow-xl">
                <p className="text-[10px] font-black uppercase tracking-[0.2em] text-amber-400">
                  THE WORLD OF POKÉMON IS WAITING
                </p>
                <h3 className="font-display text-xl font-black text-white leading-snug">
                  Every Pokémon Has a Story
                </h3>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Explore abilities, evolution chains, type matchups and competitive statistics.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('pokedex')}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs uppercase tracking-wider shadow-[0_0_20px_rgba(251,191,36,0.25)] transition-all cursor-pointer"
                >
                  <ArrowRight className="w-3.5 h-3.5" />
                  <span>Explore Pokémon</span>
                </button>
              </div>

              <div className="rounded-2xl bg-[#0C121E]/95 border border-slate-700/60 p-5 space-y-3.5 shadow-xl">
                <div>
                  <p className="text-[10px] font-black uppercase tracking-[0.2em] text-[#20E6F0]">
                    DISCOVER MORE
                  </p>
                  <h3 className="font-display text-lg font-black text-white">
                    Build your knowledge base
                  </h3>
                </div>

                <div className="space-y-2.5">
                  {[
                    {
                      tag: 'LEGENDARY',
                      subtitle: 'Chase the rarest power.',
                      preset: { legendaryStatus: 'legendary' },
                    },
                    {
                      tag: 'MYTHICAL',
                      subtitle: 'Uncover elusive legends.',
                      preset: { mythicalStatus: 'mythical' },
                    },
                    {
                      tag: 'MEGA FORMS',
                      subtitle: 'Study alternate power.',
                      preset: { formClassification: 'mega' },
                    },
                  ].map((item) => (
                    <button
                      key={item.tag}
                      type="button"
                      onClick={() => {
                        playSound('select', { forceGesture: true });
                        onNavigate('pokedex', item.preset);
                      }}
                      className="w-full rounded-xl bg-[#070B13] border border-slate-800 hover:border-amber-400/55 px-4 py-3 flex items-center justify-between gap-3 text-left transition-all hover:shadow-[0_0_18px_rgba(251,191,36,0.14)] cursor-pointer group"
                    >
                      <div>
                        <div className="text-[11px] font-black uppercase tracking-wider text-amber-300">
                          {item.tag}
                        </div>
                        <div className="text-xs text-slate-300 mt-0.5">
                          {item.subtitle}
                        </div>
                      </div>
                      <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-amber-300 group-hover:translate-x-0.5 transition-all shrink-0" />
                    </button>
                  ))}
                </div>
              </div>
            </aside>
          </div>
        </main>
      </div>
    );
  }

  const species = detail?.pokemon_species || {};
  const forms = detail?.pokemon_forms || [];
  const activeArt = selectedForm || detail;
  const activePrimaryType = activeArt?.primary_type || detail?.primary_type;
  const activeSecondaryType = activeArt?.secondary_type ?? detail?.secondary_type;
  const primaryHex = (TYPE_STYLES[activePrimaryType] || TYPE_STYLES.normal).hex;
  const formBadge =
    FORM_BADGE_STYLES[detail?.form_classification] || FORM_BADGE_STYLES.default;
  const activeArtworkFormLabel = selectedForm
    ? selectedForm.display_name
    : detail?.form_classification && detail.form_classification !== 'default'
      ? formBadge.label
      : null;

  const computedBst = useMemo(() => {
    const s = detail?.pokemon_stats;
    if (!s) return detail?.base_stat_total ?? 0;
    const sum =
      Number(s.hp || 0) +
      Number(s.attack || 0) +
      Number(s.defense || 0) +
      Number(s.special_attack || 0) +
      Number(s.special_defense || 0) +
      Number(s.speed || 0);
    return sum > 0 ? sum : Number(s.base_stat_total ?? detail?.base_stat_total ?? 0);
  }, [detail]);

  return (
    <div className="details-page relative isolate min-h-dvh overflow-x-clip bg-[#070b14] text-slate-100">
      <PokedexWorldBackdrop />
      <div className="w-full min-w-0">
      <div className="relative z-10 max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-7 space-y-5">
      {/* Top Quick Navigation & Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="w-full sm:w-80">
          <PokemonSearchPicker
            onSelect={(p) => onNavigate('detail', p.id)}
            placeholder="Switch Pokémon by name or #..."
            actionLabel="Inspect"
          />
        </div>

        <div className="flex items-center gap-2 ml-auto">
          <div className="hidden md:block">
            <AudioControls variant="compact" />
          </div>
          <button
            type="button"
            onClick={() => {
              playSound('navigate', { forceGesture: true });
              onNavigate('home');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-500/15 border border-[#F02B9B]/45 text-xs font-bold text-rose-200 hover:bg-rose-500/25 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Exit
          </button>
        </div>
      </div>

      {loading && (
        <div className="rounded-2xl bg-[#0d1422]/60 backdrop-blur-md border border-white/15 p-12 text-center text-slate-300">
          Loading Pokémon profile from Supabase...
        </div>
      )}

      {error && (
        <div className="rounded-2xl bg-rose-500/10 border border-rose-500/35 p-5 text-sm text-rose-300">
          {error}
        </div>
      )}

      {detail && !loading && (
        <div className="space-y-5">
          {/* Universal Dynamic Pokémon Header Bar */}
          <header className="rounded-2xl bg-[#0d1422]/60 backdrop-blur-md border border-white/15 ring-1 ring-inset ring-white/10 px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 shadow-[0_12px_36px_rgba(0,0,0,0.4)]">
            <div className="shrink-0">
              <BackButton
                label={navHistory?.canGoBack ? 'Back' : 'Back to Pokédex'}
                fallbackRoute="pokedex"
                onNavigate={onNavigate}
              />
            </div>

            <div className="flex-1 min-w-[200px] text-center space-y-1">
              <div className="flex flex-wrap items-center justify-center gap-2">
                <span className="font-mono-num text-base sm:text-lg font-black text-[#20E6F0]">
                  {formatDexNumber(detail.species_id)}
                </span>
                <h1 className="font-display text-xl sm:text-2xl font-black text-white tracking-tight">
                  {selectedForm?.display_name || detail.display_name}
                </h1>
                {detail.form_classification !== 'default' && (
                  <span
                    className={`px-2 py-0.5 rounded text-[11px] font-bold border ${formBadge.className}`}
                  >
                    {formBadge.label}
                  </span>
                )}
                {species.is_legendary && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold bg-amber-500/15 text-amber-300 border border-amber-500/35">
                    <Crown className="w-3 h-3" />
                    Legendary
                  </span>
                )}
                {species.is_mythical && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold bg-pink-500/15 text-pink-300 border border-pink-500/35">
                    <Sparkles className="w-3 h-3" />
                    Mythical
                  </span>
                )}
              </div>
              <div className="text-[11px] font-bold uppercase tracking-widest text-slate-400">
                {species.genus || 'Pokémon'} · GEN {species.generation_id || '—'}
                {selectedForm ? ` · ${selectedForm.display_name}` : ''}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  playSound('select', { forceGesture: true });
                  openRandomPokemon();
                }}
                disabled={pickingRandom}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#0F1B2E] border border-[#20E6F0]/45 hover:border-[#20E6F0] text-cyan-200 hover:text-white text-xs font-bold transition-all cursor-pointer disabled:opacity-50"
              >
                <Dices className="w-3.5 h-3.5 text-[#20E6F0]" />
                <span>{pickingRandom ? 'Picking...' : 'Random Pokémon'}</span>
              </button>
            </div>
          </header>

          {/* Artwork Card (Left) + Base Statistics & Abilities (Right) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            <div
              className="lg:col-span-5 rounded-2xl bg-[#0B1220]/92 backdrop-blur-md border p-5 flex flex-col justify-between shadow-xl overflow-hidden"
              style={{
                borderColor: `${primaryHex}55`,
                boxShadow: `0 18px 46px ${primaryHex}1C`,
              }}
            >
              <button
                type="button"
                onClick={() => setArtworkViewerOpen(true)}
                aria-label={`Expand ${activeArt?.display_name || detail.display_name}${shiny ? ' shiny' : ''} artwork`}
                className="group relative w-full min-h-[250px] flex items-center justify-center rounded-2xl border border-white/5 hover:border-[#20E6F0]/55 p-4 transition-all cursor-zoom-in focus:outline-none focus:ring-2 focus:ring-[#20E6F0]/70 overflow-hidden"
                style={{
                  background: `radial-gradient(circle at 50% 48%, ${primaryHex}2E 0%, rgba(11, 18, 32, 0.72) 66%, rgba(8, 12, 22, 0.96) 100%)`,
                }}
              >
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute w-48 h-48 rounded-full border opacity-35 transition-transform duration-300 group-hover:scale-105"
                  style={{ borderColor: primaryHex }}
                />
                <PokemonImage
                  officialArtworkUrl={activeArt?.official_artwork_url}
                  officialArtworkShinyUrl={activeArt?.official_artwork_shiny_url}
                  frontSpriteUrl={activeArt?.front_default_sprite}
                  frontShinySpriteUrl={activeArt?.front_shiny_sprite}
                  alt={activeArt?.display_name || detail.display_name}
                  shiny={shiny}
                  isArtworkFallback={detail.is_artwork_fallback}
                  showFallbackBadge
                  eager
                  className="relative z-10 w-36 h-36 sm:w-56 sm:h-56 transition-transform duration-200 group-hover:scale-[1.04]"
                />
                <span className="absolute top-2.5 right-2.5 inline-flex items-center gap-1 rounded-lg bg-[#070B13]/85 border border-slate-700/80 group-hover:border-[#20E6F0]/60 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-300 group-hover:text-[#20E6F0] transition-colors">
                  <Maximize2 className="w-3 h-3" />
                  Expand
                </span>
              </button>

              <div className="w-full mt-4 pt-4 border-t border-slate-800/90 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <PokemonTypes
                    primaryType={activePrimaryType}
                    secondaryType={activeSecondaryType}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      playSound('select', { forceGesture: true });
                      setShiny((prev) => !prev);
                    }}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer transition-colors ${
                      shiny
                        ? 'bg-amber-400/20 text-amber-300 border-amber-400/55 shadow-[0_0_14px_rgba(251,191,36,0.22)]'
                        : 'bg-slate-900/90 text-slate-300 border-slate-700 hover:border-amber-400/50'
                    }`}
                  >
                    <Sparkles className="w-3 h-3 text-amber-300" />
                    {shiny ? 'Shiny Artwork' : 'Normal Artwork'}
                  </button>
                </div>

                {species.flavor_text ? (
                  <p className="text-xs leading-relaxed text-slate-300/90">
                    {species.flavor_text}
                  </p>
                ) : (
                  <p className="text-xs leading-relaxed text-slate-500">
                    Pokédex field description is not recorded for this variant.
                  </p>
                )}

                <div className="grid grid-cols-2 gap-2.5 pt-1">
                  <div className="flex items-center gap-2.5 rounded-xl bg-[#070B14] border border-slate-800/90 px-3 py-2.5">
                    <Ruler className="w-4 h-4 text-[#20E6F0] shrink-0" />
                    <div>
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        Height
                      </div>
                      <div className="font-mono-num text-xs font-bold text-slate-100">
                        {detail.height != null ? `${(detail.height / 10).toFixed(1)} m` : '—'}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5 rounded-xl bg-[#070B14] border border-slate-800/90 px-3 py-2.5">
                    <Weight className="w-4 h-4 text-[#20E6F0] shrink-0" />
                    <div>
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        Weight
                      </div>
                      <div className="font-mono-num text-xs font-bold text-slate-100">
                        {detail.weight != null ? `${(detail.weight / 10).toFixed(1)} kg` : '—'}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-7 flex flex-col gap-5">
              <section className="rounded-2xl bg-[#0B1220]/92 backdrop-blur-md border border-slate-700/75 p-5 shadow-xl">
                <div className="flex items-center justify-between gap-2 mb-4">
                  <h2 className="font-display text-sm font-black uppercase tracking-wider text-slate-200 flex items-center gap-2">
                    <Activity className="w-4 h-4 text-[#20E6F0]" />
                    Base Statistics
                  </h2>
                  <span className="font-mono-num px-2.5 py-1 rounded-lg bg-amber-500/20 border border-amber-400/50 text-xs font-black text-amber-300">
                    BST: {computedBst}
                  </span>
                </div>
                <PokemonStats stats={detail.pokemon_stats} />
              </section>

              <section className="flex-1 rounded-2xl bg-[#0B1220]/92 backdrop-blur-md border border-slate-700/75 p-5 shadow-xl">
                <h2 className="font-display text-sm font-black uppercase tracking-wider text-slate-200 mb-3.5 flex items-center gap-2">
                  <Zap className="w-4 h-4 text-amber-300" />
                  Abilities
                </h2>
                <PokemonAbilities abilities={detail.pokemon_abilities} />
              </section>
            </div>
          </div>

          {/* Alternate Varieties & Cosmetic Forms */}
          {(detail.siblingVarieties?.length > 1 || forms.length > 1) && (
            <section className="rounded-2xl bg-[#0B1220]/92 backdrop-blur-md border border-slate-700/75 p-5 space-y-4 shadow-xl">
              {detail.siblingVarieties?.length > 1 && (
                <div>
                  <h2 className="font-display text-xs font-black uppercase tracking-wider text-slate-300 mb-3">
                    Alternate Battle Varieties ({detail.siblingVarieties.length})
                  </h2>
                  <div className="flex flex-wrap gap-2">
                    {detail.siblingVarieties.map((v) => {
                      const active = v.id === detail.id;
                      return (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => onNavigate('detail', v.id)}
                          className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer transition-all ${
                            active
                              ? 'bg-amber-400/20 text-amber-200 border-amber-400/60 shadow-[0_0_14px_rgba(251,191,36,0.2)]'
                              : 'bg-[#070B14] text-slate-300 border-slate-800 hover:border-[#20E6F0]/50'
                          }`}
                        >
                          {v.front_default_sprite && (
                            <img src={v.front_default_sprite} alt="" className="w-5 h-5 object-contain" />
                          )}
                          <span>{v.display_name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {forms.length > 1 && (
                <div>
                  <h2 className="font-display text-xs font-black uppercase tracking-wider text-slate-300 mb-3">
                    Cosmetic &amp; Registered Forms ({forms.length})
                  </h2>
                  <div className="flex flex-wrap gap-2">
                    {forms.map((f) => {
                      const active = selectedForm?.id === f.id;
                      return (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setSelectedForm(active ? null : f)}
                          className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer transition-all ${
                            active
                              ? 'bg-teal-500/20 text-teal-200 border-teal-400/55'
                              : 'bg-[#070B14] text-slate-300 border-slate-800 hover:border-slate-700'
                          }`}
                        >
                          {f.front_default_sprite && (
                            <img
                              src={f.front_default_sprite}
                              alt=""
                              className="w-5 h-5 object-contain"
                            />
                          )}
                          <span>{f.display_name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </section>
          )}

          {/* Type Effectiveness & Evolution Chain */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            <section className="lg:col-span-6 rounded-2xl bg-[#0B1220]/92 backdrop-blur-md border border-slate-700/75 p-5 shadow-xl">
              <div className="flex items-center justify-between gap-2 mb-3.5">
                <h2 className="font-display text-sm font-black uppercase tracking-wider text-slate-200 flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#20E6F0]" />
                  Type Effectiveness
                </h2>
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Type Matchups
                </span>
              </div>
              <PokemonWeaknesses
                primaryType={activePrimaryType}
                secondaryType={activeSecondaryType}
                typeMatrix={typeMatrix}
              />
            </section>

            <section className="lg:col-span-6 rounded-2xl bg-[#0B1220]/92 backdrop-blur-md border border-slate-700/75 p-5 space-y-3.5 shadow-xl flex flex-col justify-between">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-sm font-black uppercase tracking-wider text-slate-200">
                  Evolution Chain
                </h2>
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Click stage to inspect
                </span>
              </div>
              <div className="flex-1 flex items-center justify-center">
                <div className="w-full">
                  <PokemonEvolutionChain
                    species={species}
                    currentDisplayName={detail.display_name}
                    onSelectPokemon={(targetId) => onNavigate('detail', targetId)}
                  />
                </div>
              </div>
            </section>
          </div>

          {/* Battle Summary (Battle Intelligence) */}
          {battleProfile && (
            <section className="rounded-2xl bg-[#0B1220]/92 backdrop-blur-md border border-slate-700/75 p-5 space-y-4 shadow-xl">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-sm font-black uppercase tracking-wider text-slate-200 flex items-center gap-2">
                  <Swords className="w-4 h-4 text-[#20E6F0]" />
                  Battle Summary
                </h2>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-400/40 text-amber-200 font-bold">
                    {battleProfile.offensiveProfile.style} ({battleProfile.offensiveProfile.tier})
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-sky-500/15 border border-sky-400/35 text-sky-200 font-bold">
                    {battleProfile.defensiveProfile.tier} · {battleProfile.defensiveProfile.bulkBias}
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-400/35 text-emerald-200 font-bold">
                    {battleProfile.speedProfile.tier}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 text-xs">
                <div className="rounded-xl bg-[#070B14] border border-slate-800/90 p-3.5 space-y-1.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                    Key Strengths
                  </div>
                  <ul className="space-y-1 text-slate-300 list-disc list-inside">
                    {battleProfile.summary.strengths.slice(0, 3).map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>

                <div className="rounded-xl bg-[#070B14] border border-slate-800/90 p-3.5 space-y-1.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-rose-300">
                    Weaknesses &amp; Watchouts
                  </div>
                  <ul className="space-y-1 text-slate-300 list-disc list-inside">
                    {battleProfile.summary.weaknesses.slice(0, 3).map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>

                <div className="rounded-xl bg-[#070B14] border border-slate-800/90 p-3.5 space-y-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#20E6F0]">
                    STAB Type Advantages ({battleProfile.offensiveProfile.stabSuperEffectiveCount})
                  </div>
                  {battleProfile.offensiveProfile.stabSuperEffectiveTypes?.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {battleProfile.offensiveProfile.stabSuperEffectiveTypes.map((t) => (
                        <TypeBadge key={t} type={t} size="sm" />
                      ))}
                    </div>
                  ) : (
                    <p className="text-slate-400">
                      Relies on neutral STAB pressure or non-STAB coverage moves.
                    </p>
                  )}
                </div>

                <div className="rounded-xl bg-[#070B14] border border-slate-800/90 p-3.5 space-y-1.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                    Battle Role &amp; Abilities
                  </div>
                  <p className="text-slate-300">
                    <strong className="text-slate-100">Abilities:</strong>{' '}
                    {(detail.pokemon_abilities || [])
                      .map((a) => a.abilities?.display_name || a.display_name || a.name)
                      .filter(Boolean)
                      .join(', ') || 'None recorded'}
                  </p>
                  <p className="text-slate-400">
                    Moveset coverage: {battleProfile.moveCoverage.physicalCount} Physical ·{' '}
                    {battleProfile.moveCoverage.specialCount} Special ·{' '}
                    {battleProfile.moveCoverage.statusCount} Status
                    {battleProfile.speedProfile.priorityMoveCount > 0
                      ? ` · ${battleProfile.speedProfile.priorityMoveCount} Priority`
                      : ''}
                  </p>
                </div>
              </div>
            </section>
          )}

          {/* Complete Learnable Movepool */}
          <section className="rounded-2xl bg-[#0B1220]/92 backdrop-blur-md border border-slate-700/75 p-5 shadow-xl">
            <h2 className="font-display text-sm font-black uppercase tracking-wider text-slate-200 mb-3.5">
              Complete Learnable Movepool ({detail.pokemon_moves?.length || 0})
            </h2>
            <PokemonMoves moves={detail.pokemon_moves || []} />
          </section>
        </div>
      )}
      {detail && (
        <PokemonArtworkViewer
          open={artworkViewerOpen}
          onClose={() => setArtworkViewerOpen(false)}
          name={activeArt?.display_name || detail.display_name}
          dexNumber={formatDexNumber(detail.species_id)}
          formLabel={activeArtworkFormLabel}
          shiny={shiny}
          officialArtworkUrl={activeArt?.official_artwork_url}
          officialArtworkShinyUrl={activeArt?.official_artwork_shiny_url}
          frontSpriteUrl={activeArt?.front_default_sprite}
          frontShinySpriteUrl={activeArt?.front_shiny_sprite}
          isArtworkFallback={detail.is_artwork_fallback}
        />
      )}
      </div>
      </div>
    </div>
  );
}
