import { useState } from 'react';
import {
  Award,
  Check,
  Coins,
  Eye,
  Flame,
  Gavel,
  Globe,
  Lock,
  PackageOpen,
  Share2,
  Sparkles,
  Star,
  Trash2,
  Trophy,
  UserCheck,
} from 'lucide-react';
import { getRarityMeta } from '../../pokepacks/pokepacksCatalog.js';
import PokeTradingCard from './PokeTradingCard.jsx';
import ActiveBattleSquadBar from './ActiveBattleSquadBar.jsx';

const FILTER_TABS = [
  { id: 'all', label: 'ALL' },
  { id: 'secret_rare', label: 'SECRET RARE' },
  { id: 'holo_rare', label: 'HOLO RARE' },
  { id: 'shiny_vault', label: 'SHINY VAULT' },
  { id: 'promo', label: 'PROMOS' },
];

export default function ShowcaseBinderView({
  ownerLabel = '@trainer',
  isReadOnly = false,
  wallet,
  collection = [],
  binder,
  metrics,
  backControl = null,
  tabControl = null,
  onOpenMorePacks,
  onInspectCard,
  onOpenListingModal,
  onRequestDeleteCard,
  onSetFeatured,
  onToggleProfileShowcase,
  onTogglePublicBinder,
  onShareBinder,
  sharedNotice = false,
  onOpenSquadPicker,
  onAddCardToSquad,
  onRemoveFromSquad,
  squad = [],
}) {
  const [activeFilter, setActiveFilter] = useState('all');

  const featuredEntry =
    collection.find((e) => e.id === binder?.featured_collection_id) ||
    [...collection].sort(
      (a, b) => getRarityMeta(b.card?.rarity).rank - getRarityMeta(a.card?.rarity).rank
    )[0] ||
    null;

  const filteredCards = collection.filter((entry) => {
    if (activeFilter === 'all') return true;
    return entry.card?.rarity === activeFilter;
  });

  const featuredRarity = featuredEntry ? getRarityMeta(featuredEntry.card?.rarity) : null;

  return (
    <div className="space-y-5">
      {/* Top Binder Header (Matches Reference Image 2) */}
      <div className="space-y-3">
        <div>
          <div className="text-[11px] text-slate-400 font-medium">
            Home <span className="mx-1 text-slate-600">&gt;</span> PokéPacks{' '}
            <span className="mx-1 text-slate-600">&gt;</span> Showcase Binder
          </div>
          <h1 className="font-display text-2xl sm:text-[28px] font-black tracking-tight text-white mt-0.5">
            Showcase Binder <span className="text-slate-400">•</span>{' '}
            <span className="text-cyan-300 drop-shadow-[0_0_14px_rgba(34,211,238,0.28)]">
              {ownerLabel}
            </span>
          </h1>
        </div>
        {!isReadOnly && <ActiveBattleSquadBar squad={squad} onOpenPicker={onOpenSquadPicker} onRemove={onRemoveFromSquad} />}

        {/* Navigation Row + Metrics & Primary Actions Strip (Matches Reference Image 2) */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            {backControl}
            {tabControl}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!isReadOnly && (
              <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#101829]/90 border border-amber-400/45 text-xs font-bold">
                <Coins className="w-3.5 h-3.5 text-amber-400" />
                <span className="font-mono-num font-black text-amber-100">
                  {Number(wallet?.pokecoins || 0).toLocaleString()}
                </span>
                <span className="text-[11px] text-slate-300 font-medium">PokéCoins</span>
              </div>
            )}

            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#101829]/90 border border-slate-700/80 text-xs font-bold">
              <Star className="w-3.5 h-3.5 text-amber-300" />
              <span className="text-[11px] text-slate-400 font-medium">Binder Value:</span>
              <span className="font-mono-num font-black text-amber-200">
                {metrics.binderValue.toLocaleString()}
              </span>
              <span className="text-[10px] text-slate-400 font-medium">PokéCoins</span>
            </div>

            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#101829]/90 border border-slate-700/80 text-xs font-bold">
              <span className="text-[11px] text-slate-400 font-medium">Completion:</span>
              <span className="font-mono-num font-black text-white">
                {metrics.uniqueCardsOwned} / {metrics.totalCatalog} ({metrics.completionPct}%)
              </span>
            </div>

            {!isReadOnly && (
              <button
                type="button"
                onClick={onOpenMorePacks}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-black text-[11px] uppercase tracking-wider cursor-pointer shadow-[0_0_20px_rgba(245,158,11,0.3)] transition-all"
              >
                <PackageOpen className="w-3.5 h-3.5" />
                <span>OPEN MORE PACKS</span>
              </button>
            )}

            <button
              type="button"
              onClick={onShareBinder}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-sky-500/18 hover:bg-sky-500/28 border border-sky-400/70 text-[11px] font-black uppercase tracking-wider text-sky-100 cursor-pointer shadow-[0_0_16px_rgba(56,189,248,0.18)] transition-all"
            >
              {sharedNotice ? (
                <Check className="w-3.5 h-3.5 text-emerald-300" />
              ) : (
                <Share2 className="w-3.5 h-3.5 text-sky-300" />
              )}
              <span>{sharedNotice ? 'LINK COPIED!' : 'SHARE BINDER'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main 2-Column Binder Workspace (Matches Reference Image 2) */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_292px] gap-5 items-start">
        {/* LEFT MAIN COLUMN: Featured Newest Card Banner + My Rare Collection Grid */}
        <div className="space-y-5">
          {/* Featured Newest Card Hero Panel (Matches Reference Image 2) */}
          <section className="relative rounded-2xl border border-amber-400/55 bg-[#0d1422]/60 backdrop-blur-md overflow-hidden shadow-[0_8px_32px_rgba(0,0,0,0.45),0_0_32px_rgba(245,158,11,0.12)]">
            {!featuredEntry ? (
              <div className="relative z-10 py-12 px-6 text-center space-y-3">
                <Sparkles className="w-9 h-9 text-amber-300 mx-auto" />
                <h2 className="font-display text-lg font-black text-white">
                  Your Showcase Binder Is Empty
                </h2>
                <p className="text-xs text-slate-400 max-w-md mx-auto">
                  Rip open your first PokéPacks booster to start collecting holographic, Shiny Vault, and Secret Rare cards!
                </p>
                {!isReadOnly && (
                  <button
                    type="button"
                    onClick={onOpenMorePacks}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 hover:from-amber-300 hover:to-orange-400 text-slate-950 font-black text-xs uppercase cursor-pointer"
                  >
                    <PackageOpen className="w-4 h-4" />
                    Open Your First Pack
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_272px]">
                {/* Left Holographic Pedestal Stage */}
                <div className="relative min-h-[300px] sm:min-h-[330px] p-5 flex flex-col items-center justify-center overflow-hidden bg-gradient-to-br from-[#0A1830] via-[#0C1C38] to-[#081224]">
                  {/* Cosmic Blue Lighting & Energy Aura */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0"
                    style={{
                      background:
                        'radial-gradient(circle at 50% 48%, rgba(56,189,248,0.28) 0%, rgba(30,64,175,0.16) 44%, transparent 72%)',
                    }}
                  />
                  {/* Subtle Perspective Floor Grid */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 bottom-0 h-28 opacity-25"
                    style={{
                      backgroundImage:
                        'linear-gradient(rgba(56,189,248,0.25) 1px, transparent 1px), linear-gradient(90deg, rgba(56,189,248,0.25) 1px, transparent 1px)',
                      backgroundSize: '28px 28px',
                      maskImage: 'linear-gradient(to top, rgba(0,0,0,0.9), transparent)',
                      WebkitMaskImage: 'linear-gradient(to top, rgba(0,0,0,0.9), transparent)',
                    }}
                  />

                  {/* Top-Left Solid Gold Badge */}
                  <div className="absolute top-4 left-4 z-20">
                    <span className="inline-block px-3 py-1 rounded-md bg-gradient-to-r from-amber-300 to-amber-400 text-slate-950 text-[10px] font-black uppercase tracking-[0.14em] shadow-[0_0_16px_rgba(251,191,36,0.35)]">
                      NEWEST ADDITION • FEATURED CARD
                    </span>
                  </div>

                  {/* Floating Featured Card + Circular Holographic Pedestal */}
                  <div className="relative z-10 flex flex-col items-center pt-7 pb-1">
                    <div className="relative z-10 transition-transform duration-300 hover:-translate-y-1">
                      <PokeTradingCard
                        card={featuredEntry.card}
                        size="md"
                        onClick={() => onInspectCard?.(featuredEntry)}
                        className="w-[178px] sm:w-[196px]"
                      />
                    </div>

                    {/* Glowing Cyan Pedestal Ring beneath Featured Card */}
                    <div
                      aria-hidden="true"
                      className="relative -mt-2 w-56 h-12 flex items-center justify-center pointer-events-none"
                    >
                      <div className="absolute inset-x-0 bottom-0 h-11 rounded-[50%] bg-gradient-to-b from-cyan-400/20 to-slate-950/90 border border-cyan-400/55 shadow-[0_0_30px_rgba(34,211,238,0.4)]" />
                      <div className="absolute inset-x-6 bottom-1.5 h-7 rounded-[50%] bg-gradient-to-r from-cyan-500/25 via-sky-300/40 to-cyan-500/25 border border-cyan-300/75 shadow-[inset_0_0_16px_rgba(34,211,238,0.55)]" />
                      <div className="absolute inset-x-14 bottom-3 h-3 rounded-[50%] bg-cyan-200/65 blur-[2px]" />
                    </div>
                  </div>

                  {/* Bottom-Left Rarity Badge */}
                  {featuredRarity && (
                    <div className="absolute bottom-4 left-4 z-20">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[10px] font-black uppercase tracking-wider backdrop-blur-md ${featuredRarity.badgeClass}`}
                      >
                        <Sparkles className="w-3 h-3 text-cyan-300" />
                        {featuredRarity.label}
                      </span>
                    </div>
                  )}
                </div>

                {/* Right Metadata & Actions Panel (Matches Reference Image 2) */}
                <div className="border-t md:border-t-0 md:border-l border-slate-700/60 bg-[#0D1628]/95 p-5 flex flex-col justify-between gap-4">
                  <div className="space-y-3">
                    <div>
                      <h2 className="font-display text-2xl font-black text-white leading-tight">
                        {featuredEntry.card.name}
                      </h2>
                      <div className="text-xs text-slate-300 font-semibold mt-1">
                        {featuredEntry.card.card_number} • {featuredRarity?.label}
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        Pulled: {new Date(featuredEntry.pulled_at).toLocaleDateString()}
                      </div>
                    </div>

                    <div className="pt-1">
                      <div className="text-[11px] text-slate-400">Current Market Value:</div>
                      <div className="flex items-baseline gap-1.5 mt-0.5">
                        <span className="font-mono-num text-2xl font-black text-amber-300 leading-none">
                          {Number(featuredEntry.card.market_value || 0).toLocaleString()}
                        </span>
                        <span className="text-xs font-bold text-amber-200/85">PokéCoins</span>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() => onInspectCard?.(featuredEntry)}
                      className="w-full py-2.5 px-3.5 rounded-lg bg-[#121D33] hover:bg-slate-800 border border-slate-700/90 hover:border-cyan-400/60 text-xs font-bold text-slate-100 flex items-center gap-2.5 transition-colors cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5 text-cyan-300" />
                      <span>Inspect Full Art</span>
                    </button>

                    {!isReadOnly && (
                      <>
                        <button
                          type="button"
                          disabled={featuredEntry.is_listed}
                          onClick={() => onOpenListingModal?.(featuredEntry, 'auction')}
                          className="w-full py-2.5 px-3.5 rounded-lg bg-[#121D33] hover:bg-slate-800 border border-slate-700/90 hover:border-amber-400/60 text-xs font-bold text-slate-100 flex items-center gap-2.5 transition-colors cursor-pointer disabled:opacity-50"
                        >
                          <Gavel className="w-3.5 h-3.5 text-amber-300" />
                          <span>
                            {featuredEntry.is_listed ? 'Listed on PokéAuction' : 'List on PokéAuction'}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => onSetFeatured?.(featuredEntry.id)}
                          className="w-full py-2.5 px-3.5 rounded-lg bg-[#121D33] hover:bg-slate-800 border border-slate-700/90 hover:border-amber-300/60 text-xs font-bold text-slate-100 flex items-center gap-2.5 transition-colors cursor-pointer"
                        >
                          <Star className="w-3.5 h-3.5 text-amber-300" />
                          <span>Set as Profile Showcase</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => onRequestDeleteCard?.(featuredEntry)}
                          className="w-full py-2 px-3.5 rounded-lg bg-rose-950/55 hover:bg-rose-600 border border-rose-500/50 text-xs font-bold text-rose-200 hover:text-white flex items-center gap-2.5 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Delete Card</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* My Rare Collection + Rarity Filter Tabs + 6-Column Card Grid */}
          <section className="space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-base font-black text-white">My Rare Collection</h2>
              <span className="text-[11px] text-slate-400 font-mono-num">
                Showing {filteredCards.length} of {collection.length} cards
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {FILTER_TABS.map((tab) => {
                const active = activeFilter === tab.id;
                const count = metrics.counts[tab.id] ?? 0;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveFilter(tab.id)}
                    className={`px-3 py-1.5 rounded-lg border text-[11px] font-black uppercase tracking-wider transition-all cursor-pointer ${
                      active
                        ? 'bg-amber-500/20 border-amber-400/80 text-amber-200 shadow-[0_0_16px_rgba(251,191,36,0.18)]'
                        : 'bg-[#0C1526]/90 border-slate-700/80 text-slate-300 hover:border-slate-500 hover:text-white'
                    }`}
                  >
                    {tab.label} ({count})
                  </button>
                );
              })}
            </div>

            {filteredCards.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-700/80 bg-[#0C1526]/65 p-10 text-center text-xs text-slate-400">
                No cards match this filter yet. Open more booster packs to expand your binder!
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">
                {filteredCards.map((entry) => {
                  const rMeta = getRarityMeta(entry.card?.rarity);
                  return (
                    <div
                      key={entry.id}
                      className="rounded-xl border border-white/15 bg-[#0d1422]/60 backdrop-blur-md p-2 flex flex-col justify-between gap-2 hover:border-cyan-400/60 hover:shadow-[0_0_20px_rgba(34,211,238,0.12)] transition-all"
                    >
                      <PokeTradingCard
                        card={entry.card}
                        size="md"
                        onClick={() => onInspectCard?.(entry)}
                      />

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-1">
                          <span
                            className={`px-1.5 py-0.5 rounded border text-[8px] font-black uppercase truncate ${rMeta.badgeClass}`}
                          >
                            {rMeta.label}
                          </span>
                          <span className="text-[9px] font-mono-num text-slate-400 shrink-0">
                            {entry.card.card_number}
                          </span>
                        </div>

                        <div className="space-y-1">
                          <div className="grid grid-cols-3 gap-1">
                            <button
                              type="button"
                              onClick={() => onInspectCard?.(entry)}
                              className="py-1 rounded-md bg-slate-900/95 border border-slate-700/85 hover:border-cyan-400/75 text-[9px] font-bold text-slate-200 transition-colors cursor-pointer"
                            >
                              Inspect
                            </button>
                            {!isReadOnly ? (
                              <>
                                <button
                                  type="button"
                                  disabled={entry.is_listed}
                                  onClick={() => onOpenListingModal?.(entry, 'trade')}
                                  className="py-1 rounded-md bg-slate-900/95 border border-slate-700/85 hover:border-fuchsia-400/75 text-[9px] font-bold text-slate-200 transition-colors cursor-pointer disabled:opacity-40"
                                >
                                  Trade
                                </button>
                                <button
                                  type="button"
                                  disabled={entry.is_listed}
                                  onClick={() => onOpenListingModal?.(entry, 'auction')}
                                  className="py-1 rounded-md bg-slate-900/95 border border-slate-700/85 hover:border-amber-400/75 text-[9px] font-bold text-slate-200 transition-colors cursor-pointer disabled:opacity-40"
                                >
                                  Auction
                                </button>
                              </>
                            ) : (
                              <span className="col-span-2 py-1 text-center text-[9px] font-mono-num text-amber-300">
                                {entry.card.market_value} 🪙
                              </span>
                            )}
                          </div>
                          {!isReadOnly && (
                            <button
                              type="button"
                              onClick={() => onRequestDeleteCard?.(entry)}
                              aria-label={`Delete ${entry.card.name}`}
                              className="w-full py-1 rounded-md bg-rose-950/55 hover:bg-rose-600 border border-rose-500/45 text-[9px] font-bold text-rose-200 hover:text-white inline-flex items-center justify-center gap-1 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-2.5 h-2.5" />
                              Delete
                            </button>
                          )}
                          {!isReadOnly && (() => {
                            const inSquad = squad.some(
                              (pokemon) => Number(pokemon.species_id) === Number(entry.card?.pokemon_id)
                            );
                            return (
                              <button
                                type="button"
                                onClick={() => onAddCardToSquad?.(entry)}
                                className={`w-full rounded-md border py-1 text-[9px] font-black uppercase tracking-wider transition-colors cursor-pointer ${
                                  inSquad
                                    ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
                                    : 'border-cyan-400/45 bg-cyan-950/45 text-cyan-100 hover:bg-cyan-500/25'
                                }`}
                              >
                                {inSquad ? '✓ In Squad' : '+ Squad'}
                              </button>
                            );
                          })()}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* RIGHT SIDEBAR: Binder Metrics & Achievements (Matches Reference Image 2) */}
        <aside className="rounded-2xl border border-white/15 bg-[#0d1422]/60 backdrop-blur-md p-4 space-y-5 shadow-[0_8px_32px_rgba(0,0,0,0.45)]">
          <h2 className="font-display text-sm font-black text-white border-b border-slate-800/90 pb-3">
            Binder Metrics &amp; Achievements
          </h2>

          {/* Rarity Progress Bars */}
          <div className="space-y-3.5">
            {[
              {
                key: 'secret_rare',
                label: 'Secret Rare',
                barClass: 'from-amber-400 via-yellow-300 to-amber-500 shadow-[0_0_12px_rgba(251,191,36,0.45)]',
              },
              {
                key: 'holo_rare',
                label: 'Holo Rare',
                barClass: 'from-cyan-400 via-sky-300 to-blue-400 shadow-[0_0_12px_rgba(34,211,238,0.45)]',
              },
              {
                key: 'shiny_vault',
                label: 'Shiny Vault',
                barClass: 'from-violet-400 via-fuchsia-400 to-purple-500 shadow-[0_0_12px_rgba(192,132,252,0.45)]',
              },
            ].map((row) => {
              const prog = metrics.rarityProgress[row.key] || { owned: 0, total: 1 };
              const pct = Math.min(100, Math.round((prog.owned / Math.max(1, prog.total)) * 100));
              return (
                <div key={row.key} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-200">{row.label}</span>
                    <span className="font-mono-num text-[11px] font-bold text-slate-400">
                      {prog.owned}/{prog.total}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-800/95 overflow-hidden">
                    <div
                      className={`h-full rounded-full bg-gradient-to-r transition-all duration-500 ${row.barClass}`}
                      style={{ width: `${Math.max(pct, prog.owned > 0 ? 6 : 0)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Active Showcase Flex & Privacy Controls */}
          {!isReadOnly && (
            <div className="rounded-xl border border-slate-800/90 bg-[#091120]/85 p-3.5 space-y-2.5">
              <div className="text-[10px] font-black uppercase tracking-[0.14em] text-slate-400">
                Active Showcase Flex
              </div>

              <button
                type="button"
                onClick={() => onToggleProfileShowcase?.(!binder?.show_on_profile)}
                className="w-full flex items-center justify-between gap-2 text-left text-xs cursor-pointer hover:opacity-90"
              >
                <span className="inline-flex items-center gap-1.5 text-slate-300">
                  <UserCheck className="w-3.5 h-3.5 text-emerald-400" />
                  Showcase on Profile:
                </span>
                <span
                  className={`font-black text-[10px] uppercase tracking-wider ${
                    binder?.show_on_profile ? 'text-emerald-400' : 'text-slate-500'
                  }`}
                >
                  {binder?.show_on_profile ? 'ENABLED' : 'OFF'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => onTogglePublicBinder?.(!binder?.is_public)}
                className="w-full flex items-center justify-between gap-2 text-left text-xs pt-2.5 border-t border-slate-800/80 cursor-pointer hover:opacity-90"
              >
                <span className="inline-flex items-center gap-1.5 text-slate-300">
                  {binder?.is_public ? (
                    <Globe className="w-3.5 h-3.5 text-cyan-400" />
                  ) : (
                    <Lock className="w-3.5 h-3.5 text-slate-400" />
                  )}
                  Community Binder:
                </span>
                <span
                  className={`font-black text-[10px] uppercase tracking-wider ${
                    binder?.is_public ? 'text-cyan-300' : 'text-slate-500'
                  }`}
                >
                  {binder?.is_public ? 'PUBLIC' : 'PRIVATE'}
                </span>
              </button>
            </div>
          )}

          {/* Recent Achievements */}
          <div className="space-y-2.5">
            <div className="text-[10px] font-black uppercase tracking-[0.14em] text-slate-400">
              Recent Achievements
            </div>
            <div className="space-y-2">
              {metrics.achievements.map((ach) => (
                <div
                  key={ach.key}
                  className={`rounded-xl border px-3 py-2.5 flex items-center justify-between gap-2 transition-colors ${
                    ach.unlocked
                      ? 'bg-gradient-to-r from-amber-950/35 via-[#13192A] to-amber-950/25 border-amber-400/50'
                      : 'bg-[#091120]/80 border-slate-800/90'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`w-7 h-7 rounded-full border flex items-center justify-center shrink-0 ${
                        ach.unlocked
                          ? 'bg-amber-500/15 border-amber-400/50 text-amber-300'
                          : 'bg-slate-900 border-slate-700 text-slate-500'
                      }`}
                    >
                      {ach.key === 'fire_starter' ? (
                        <Flame className="w-3.5 h-3.5 text-orange-400" />
                      ) : ach.key === 'master_collector' ? (
                        <Trophy className="w-3.5 h-3.5 text-amber-300" />
                      ) : (
                        <Award className="w-3.5 h-3.5" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white truncate">{ach.title}</div>
                      <div className="text-[10px] text-slate-400 truncate">{ach.description}</div>
                    </div>
                  </div>
                  <span
                    className={`text-[9px] font-black uppercase tracking-wider shrink-0 ${
                      ach.unlocked ? 'text-amber-300' : 'text-slate-400 font-mono-num'
                    }`}
                  >
                    {ach.unlocked ? 'UNLOCKED' : `${ach.progressPct}%`}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
