import { useState } from 'react';
import {
  ArrowRight,
  Backpack,
  BarChart3,
  BookOpen,
  ClipboardList,
  Compass,
  Sparkles,
  Star,
} from 'lucide-react';
import BackButton from '../BackButton.jsx';
import PokeCatchBackdrop from './PokeCatchBackdrop.jsx';
import HowItWorksButton from '../tutorials/HowItWorksButton.jsx';
import { useAuth } from '../../hooks/useAuth.jsx';
import { DESTINATIONS } from '../../catch/world/worldConfig.js';
import { playSfx } from '../../lib/audioEngine.ts';
import ExplorationJournalPanel from './ExplorationJournalPanel.jsx';
import ResearchMissionsPanel from './ResearchMissionsPanel.jsx';
import CatchPokedexDrawer from './CatchPokedexDrawer.jsx';

const BAG_DISPLAY_CAP = 100;

/**
 * Exact 9-Generation card visual registry matching the 3x3 Generation Expeditions UI:
 * starter trio artwork, exact region display title, Dex bounds, and CTA label.
 */
const GENERATION_CARD_META = {
  'gen-1': {
    title: 'Gen 1 — Kanto',
    subtitle: '#0001 – #0151 · Kanto Region',
    ctaLabel: 'EXPLORE KANTO',
    starters: [1, 4, 7, 25],
    thumbBg: 'from-amber-400/20 via-slate-700/75 to-slate-800/90',
  },
  'gen-2': {
    title: 'Gen 2 — Johto',
    subtitle: '#0152 – #0251 · Johto Region',
    ctaLabel: 'EXPLORE JOHTO',
    starters: [152, 155, 158],
    thumbBg: 'from-emerald-400/20 via-slate-700/75 to-slate-800/90',
  },
  'gen-3': {
    title: 'Gen 3 — Hoenn',
    subtitle: '#0252 – #0386 · Hoenn Region',
    ctaLabel: 'EXPLORE HOENN',
    starters: [252, 255, 258],
    thumbBg: 'from-teal-400/20 via-slate-700/75 to-slate-800/90',
  },
  'gen-4': {
    title: 'Gen 4 — Sinnoh',
    subtitle: '#0387 – #0493 · Sinnoh Region',
    ctaLabel: 'EXPLORE SINNOH',
    starters: [387, 390, 393],
    thumbBg: 'from-sky-400/20 via-slate-700/75 to-slate-800/90',
  },
  'gen-5': {
    title: 'Gen 5 — Unova',
    subtitle: '#0494 – #0649 · Unova Region',
    ctaLabel: 'EXPLORE UNOVA',
    starters: [495, 498, 501],
    thumbBg: 'from-orange-400/20 via-slate-700/75 to-slate-800/90',
  },
  'gen-6': {
    title: 'Gen 6 — Kalos',
    subtitle: '#0650 – #0721 · Kalos Region',
    ctaLabel: 'EXPLORE KALOS',
    starters: [650, 653, 656],
    thumbBg: 'from-pink-400/20 via-slate-700/75 to-slate-800/90',
  },
  'gen-7': {
    title: 'Gen 7 — Alola',
    subtitle: '#0722 – #0809 · Alola Region',
    ctaLabel: 'EXPLORE ALOLA',
    starters: [722, 725, 728],
    thumbBg: 'from-amber-400/20 via-slate-700/75 to-slate-800/90',
  },
  'gen-8': {
    title: 'Gen 8 — Galar & Hisui',
    subtitle: '#0810 – #0905 · Galar & Hisui Region',
    ctaLabel: 'EXPLORE GALAR',
    starters: [810, 813, 816],
    thumbBg: 'from-violet-400/20 via-slate-700/75 to-slate-800/90',
  },
  'gen-9': {
    title: 'Gen 9 — Paldea',
    subtitle: '#0906 – #1025 · Paldea Region',
    ctaLabel: 'EXPLORE PALDEA',
    starters: [906, 909, 912],
    thumbBg: 'from-cyan-400/20 via-slate-700/75 to-slate-800/90',
  },
};

function artUrl(id) {
  return `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${id}.png`;
}

function StarterTrioThumbnail({ starters = [], thumbBg }) {
  const [leftId, topCenterId, rightId, extraId] = starters;
  return (
    <div
      className={`relative w-24 h-24 sm:w-28 sm:h-28 shrink-0 rounded-xl bg-gradient-to-br ${thumbBg} border border-white/12 overflow-hidden shadow-inner flex items-center justify-center`}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_35%,rgba(255,255,255,0.16),transparent_70%)]"
      />
      {topCenterId && (
        <img
          src={artUrl(topCenterId)}
          alt=""
          loading="lazy"
          className="absolute top-1 left-1/2 -translate-x-1/2 w-14 h-14 sm:w-16 sm:h-16 object-contain drop-shadow-[0_4px_8px_rgba(0,0,0,0.65)] z-10 group-hover:scale-105 transition-transform duration-300"
        />
      )}
      {leftId && (
        <img
          src={artUrl(leftId)}
          alt=""
          loading="lazy"
          className="absolute bottom-1 left-0.5 w-12 h-12 sm:w-14 sm:h-14 object-contain drop-shadow-[0_4px_8px_rgba(0,0,0,0.75)] z-20 group-hover:scale-105 transition-transform duration-300"
        />
      )}
      {rightId && (
        <img
          src={artUrl(rightId)}
          alt=""
          loading="lazy"
          className="absolute bottom-1 right-0.5 w-12 h-12 sm:w-14 sm:h-14 object-contain drop-shadow-[0_4px_8px_rgba(0,0,0,0.75)] z-20 group-hover:scale-105 transition-transform duration-300"
        />
      )}
      {extraId && (
        <img
          src={artUrl(extraId)}
          alt=""
          loading="lazy"
          className="absolute top-3 left-0.5 w-10 h-10 object-contain drop-shadow-[0_3px_6px_rgba(0,0,0,0.7)] z-15"
        />
      )}
    </div>
  );
}

export default function CatchWorldHub({
  activeDestinationId,
  stats,
  pokedexStats,
  habitatCompletion = {},
  explorationState,
  missions = [],
  milestones = [],
  claimableCount = 0,
  catalog = [],
  initialTab = 'destinations',
  busyDestinationId = null,
  totalBagItems = 0,
  onOpenBag,
  onSelectDestination,
  onClaimMission,
  onClaimMilestone,
  onNavigate,
}) {
  const { user, profile } = useAuth();
  const [activeTab, setActiveTab] = useState(initialTab);

  const trainerHandle =
    profile?.username ||
    profile?.display_name ||
    user?.email?.split('@')[0] ||
    'Trainer';
  const trainerLevel = Number(profile?.level || stats?.level || 1);
  const totalCaughtAcrossGens = DESTINATIONS.reduce(
    (sum, d) => sum + Number(habitatCompletion[d.id]?.caught ?? 0),
    0
  );
  const dexDisplayCount = Math.max(totalCaughtAcrossGens, Number(pokedexStats?.caught || pokedexStats?.discovered || 0));
  const bagDisplayCount = Math.max(0, Number(totalBagItems || 0));
  const bagCapacity = Math.max(BAG_DISPLAY_CAP, bagDisplayCount);

  return (
    <main
      className="relative isolate min-h-dvh w-full flex-1 min-w-0 bg-transparent text-white px-3.5 sm:px-6 pt-3.5 pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:pb-24 flex flex-col"
      data-testid="catch-world-hub"
    >
      <PokeCatchBackdrop />

      <div className="relative z-10 w-full max-w-[1320px] mx-auto space-y-5 flex-1">
        {/* 1. COMPACT TOP HUD BAR (z-20) */}
        <header className="relative z-20 flex flex-wrap items-center justify-between gap-2.5">
          {/* Left: Back to Hub + How It Works */}
          <div className="flex flex-wrap items-center gap-2">
            <BackButton
              label="Back to Hub"
              onNavigate={onNavigate}
              fallbackRoute="home"
              className="!rounded-lg !bg-[#0b1220]/85 !backdrop-blur-md !border-white/15 hover:!border-cyan-400/60 !text-xs !py-1.5"
            />
            <HowItWorksButton modeId="catch" onNavigate={onNavigate} />
          </div>

          {/* Right: BAG, ★ X / 1,025 DEX, My Squad & Box, @trainer */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="catch-hub-bag-btn"
              onClick={() => {
                playSfx('sfx-ui-select');
                onOpenBag?.();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#11192b]/90 hover:bg-[#19243d] backdrop-blur-md border border-amber-400/65 text-xs font-mono-num font-black text-amber-100 shadow-[0_0_16px_rgba(251,191,36,0.18)] transition-all active:scale-[0.97] cursor-pointer"
            >
              <Backpack className="w-3.5 h-3.5 text-amber-300" />
              <span>BAG ({bagDisplayCount}/{bagCapacity})</span>
            </button>

            <button
              type="button"
              onClick={() => {
                playSfx('sfx-ui-select');
                setActiveTab('pokedex');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0b1220]/88 hover:bg-[#131d33] backdrop-blur-md border border-white/15 text-xs font-mono-num font-bold text-slate-100 transition-colors cursor-pointer"
            >
              <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
              <span>{dexDisplayCount} / 1,025 DEX</span>
            </button>

            <button
              type="button"
              onClick={() => {
                playSfx('sfx-ui-select');
                onNavigate?.('squad');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0b1220]/88 hover:bg-[#131d33] backdrop-blur-md border border-white/15 text-xs font-bold text-slate-100 transition-colors cursor-pointer"
            >
              <span>My Squad &amp; Box</span>
            </button>

            <button
              type="button"
              onClick={() => {
                playSfx('sfx-ui-select');
                onNavigate?.('profile');
              }}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0b1220]/88 hover:bg-[#131d33] backdrop-blur-md border border-white/15 text-xs font-bold text-slate-100 transition-colors cursor-pointer"
            >
              <span>@{trainerHandle} (Lv. {trainerLevel})</span>
            </button>
          </div>
        </header>

        {/* 2. CENTERED HERO TITLE BLOCK */}
        <section className="text-center space-y-1.5 pt-1">
          <h1
            data-testid="catch-generations-badge"
            className="font-display text-2xl sm:text-3xl lg:text-[34px] font-black uppercase tracking-wider text-white drop-shadow-[0_4px_18px_rgba(0,0,0,0.85)] leading-tight"
          >
            POKÉCATCH WORLD <span className="text-cyan-300">//</span> 9 GENERATIONS
          </h1>
          <p className="text-xs sm:text-sm text-slate-100/90 drop-shadow-[0_2px_8px_rgba(0,0,0,0.8)] max-w-2xl mx-auto">
            Explore regional expeditions and catch all 1,025 Pokémon across every generation!
          </p>
        </section>

        {/* 3. CENTERED SUB-NAVIGATION PILL BAR */}
        <div className="flex justify-center">
          <nav
            aria-label="PokéCatch World Views"
            className="inline-flex flex-wrap items-center justify-center gap-1 rounded-xl bg-[#0b1220]/88 backdrop-blur-md border border-white/15 p-1 shadow-[0_8px_28px_rgba(0,0,0,0.5)]"
          >
            {[
              { id: 'destinations', label: 'GENERATION EXPEDITIONS', icon: Compass },
              { id: 'missions', label: 'RESEARCH MISSIONS', icon: ClipboardList, badge: claimableCount },
              { id: 'journal', label: 'EXPLORATION JOURNAL', icon: BookOpen },
              { id: 'pokedex', label: 'POKÉDEX PROGRESS', icon: BarChart3 },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  data-testid={`catch-tab-${tab.id}`}
                  onClick={() => {
                    playSfx('sfx-ui-select');
                    setActiveTab(tab.id);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 sm:px-4 py-1.5 rounded-lg text-[11px] font-display font-black uppercase tracking-wider transition-all cursor-pointer border ${
                    active
                      ? 'bg-[#1d3557]/90 border-cyan-400/70 text-white shadow-[0_0_16px_rgba(56,189,248,0.22)]'
                      : 'bg-transparent border-transparent text-slate-300 hover:bg-white/8 hover:text-white'
                  }`}
                >
                  <Icon className={`w-3.5 h-3.5 ${active ? 'text-cyan-300' : 'text-slate-400'}`} />
                  <span>{tab.label}</span>
                  {tab.badge > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black leading-none">
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* 4. 3x3 GENERATION EXPEDITIONS GRID (STRICT ORDER GEN 1 -> GEN 9) */}
        {activeTab === 'destinations' && (
          <div
            className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4"
            data-testid="destinations-grid"
          >
            {DESTINATIONS.map((dest) => {
              const meta = GENERATION_CARD_META[dest.id] || {
                title: dest.name,
                subtitle: `${dest.dexRangeLabel} · ${dest.region} Region`,
                ctaLabel: `EXPLORE ${String(dest.region || '').toUpperCase()}`,
                starters: [25, 1, 4],
                thumbBg: 'from-slate-700/80 to-slate-800/90',
              };
              const comp = habitatCompletion[dest.id] || {
                caught: 0,
                total: dest.totalSpecies,
                isComplete: false,
              };
              const caughtCount = Number(comp.caught ?? 0);
              const totalCount = Number(comp.total || dest.totalSpecies);
              const pct =
                totalCount > 0 ? Math.min(100, Math.round((caughtCount / totalCount) * 100)) : 0;
              const isComplete = Boolean(comp.isComplete || caughtCount >= totalCount);
              const isCurrent = dest.id === activeDestinationId;
              const isLoading = busyDestinationId === dest.id;

              return (
                <article
                  key={dest.id}
                  data-testid={`destination-card-${dest.id}`}
                  className={`group relative rounded-2xl bg-[#0f172a]/86 backdrop-blur-md border p-3.5 flex items-center gap-3.5 shadow-[0_12px_34px_rgba(0,0,0,0.52)] transition-all duration-200 hover:-translate-y-0.5 ${
                    isComplete
                      ? 'border-amber-400/75 shadow-[0_0_24px_rgba(251,191,36,0.2)]'
                      : isCurrent
                        ? 'border-emerald-400/65 shadow-[0_0_22px_rgba(52,211,153,0.16)]'
                        : 'border-white/12 hover:border-cyan-300/45'
                  }`}
                >
                  {/* Left Rounded-XL Starter Trio Thumbnail */}
                  <StarterTrioThumbnail starters={meta.starters} thumbBg={meta.thumbBg} />

                  {/* Right Compact Info + Progress + Mint CTA */}
                  <div className="min-w-0 flex-1 flex flex-col justify-between gap-2">
                    <div>
                      <div className="flex items-center justify-between gap-1.5">
                        <h2 className="font-display text-sm sm:text-[15px] font-black text-white leading-tight truncate">
                          {meta.title}
                        </h2>
                        {isComplete && (
                          <span
                            data-testid={`gen-complete-badge-${dest.id}`}
                            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-amber-400 text-slate-950 font-black text-[9px] uppercase tracking-wider shrink-0"
                          >
                            <Sparkles className="w-2.5 h-2.5" />
                            COMPLETE ★
                          </span>
                        )}
                      </div>
                      <p className="font-mono-num text-[11px] text-slate-400 mt-0.5 truncate">
                        {meta.subtitle}
                      </p>
                    </div>

                    <div className="space-y-1.5">
                      <div className="font-mono-num text-[11px] font-bold text-slate-100">
                        {caughtCount} / {totalCount} Caught ({pct}%)
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-slate-800/95 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            isComplete
                              ? 'bg-gradient-to-r from-amber-300 to-yellow-400'
                              : 'bg-gradient-to-r from-cyan-400 to-emerald-400'
                          }`}
                          style={{ width: `${Math.max(pct, caughtCount > 0 ? 4 : 0)}%` }}
                        />
                      </div>
                    </div>

                    <button
                      type="button"
                      data-testid={`explore-gen-btn-${dest.id}`}
                      disabled={Boolean(busyDestinationId)}
                      onClick={() => {
                        playSfx('sfx-ui-select');
                        onSelectDestination?.(dest.id);
                      }}
                      className="w-full py-2 px-3 rounded-xl bg-gradient-to-r from-[#34d399] via-[#2dd4bf] to-[#5eead4] hover:brightness-105 text-slate-950 font-display text-[11px] font-black uppercase tracking-wider inline-flex items-center justify-center gap-1.5 shadow-[0_6px_18px_rgba(45,212,191,0.28)] transition-all active:scale-[0.98] cursor-pointer disabled:opacity-60"
                    >
                      <span>{isLoading ? 'ENTERING...' : meta.ctaLabel}</span>
                      {!isLoading && <ArrowRight className="w-3.5 h-3.5 stroke-[2.6]" />}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {/* TAB 2: RESEARCH MISSIONS */}
        {activeTab === 'missions' && (
          <ResearchMissionsPanel
            missions={missions}
            onClaimMission={onClaimMission}
          />
        )}

        {/* TAB 3: EXPLORATION JOURNAL */}
        {activeTab === 'journal' && (
          <ExplorationJournalPanel
            explorationState={explorationState}
            stats={stats}
            milestones={milestones}
            onClaimMilestone={onClaimMilestone}
          />
        )}

        {/* TAB 4: POKÉDEX PROGRESS */}
        {activeTab === 'pokedex' && (
          <CatchPokedexDrawer
            catalog={catalog}
            discoveries={explorationState?.discoveries || {}}
            pokedexStats={pokedexStats}
            habitatCompletion={habitatCompletion}
            onOpenPokemonDetail={(id) => onNavigate?.('detail', id)}
          />
        )}
      </div>
    </main>
  );
}
