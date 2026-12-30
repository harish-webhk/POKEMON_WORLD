import { useEffect, useState } from 'react';
import {
  Check,
  Coins,
  Eye,
  Gift,
  Layers,
  Loader2,
  PackageOpen,
  Sparkles,
  Ticket,
  X,
  Zap,
} from 'lucide-react';
import {
  BOOSTER_PACKS,
  getCardArtworkUrl,
  getRarityMeta,
  isDailyFreePackAvailable,
} from '../../pokepacks/pokepacksCatalog.js';
import { playSound } from '../../services/soundManager.js';
import PrimaryActionDock, { CursorGlowButton } from '../ui/PrimaryActionDock.tsx';
import PokeTradingCard from './PokeTradingCard.jsx';

const SIM_PACK_CARD_THEMES = {
  amber: {
    base: 'border-amber-500/55 bg-gradient-to-br from-[#1C150F]/92 via-[#111625]/95 to-[#0B1120]/96 hover:border-amber-400/85',
    active:
      'border-amber-400 bg-gradient-to-br from-[#241910]/95 via-[#13192B]/96 to-[#0B1120]/98 shadow-[0_0_28px_rgba(245,158,11,0.28)]',
    badge: 'bg-amber-400 text-slate-950',
    aura: 'rgba(245, 158, 11, 0.28)',
    pedestalGlow: 'rgba(251, 191, 36, 0.35)',
  },
  cyan: {
    base: 'border-cyan-400/55 bg-gradient-to-br from-[#0B1E2A]/92 via-[#0F1727]/95 to-[#0B1120]/96 hover:border-cyan-300/85',
    active:
      'border-cyan-300 bg-gradient-to-br from-[#0D2736]/95 via-[#101B2E]/96 to-[#0B1120]/98 shadow-[0_0_28px_rgba(34,211,238,0.28)]',
    badge: 'bg-cyan-400 text-slate-950 shadow-[0_0_12px_rgba(34,211,238,0.5)]',
    aura: 'rgba(34, 211, 238, 0.28)',
    pedestalGlow: 'rgba(34, 211, 238, 0.42)',
  },
  purple: {
    base: 'border-fuchsia-500/55 bg-gradient-to-br from-[#1D112B]/92 via-[#121527]/95 to-[#0B1120]/96 hover:border-fuchsia-400/85',
    active:
      'border-fuchsia-400 bg-gradient-to-br from-[#27133A]/95 via-[#15172E]/96 to-[#0B1120]/98 shadow-[0_0_28px_rgba(217,70,239,0.28)]',
    badge: 'bg-fuchsia-500 text-white shadow-[0_0_12px_rgba(217,70,239,0.5)]',
    aura: 'rgba(217, 70, 239, 0.28)',
    pedestalGlow: 'rgba(192, 132, 252, 0.42)',
  },
};

function getActivityTone(rarityKey) {
  switch (rarityKey) {
    case 'secret_rare':
      return {
        row: 'bg-amber-950/35 border-amber-400/45',
        dot: 'bg-amber-400',
        accent: 'text-amber-300',
      };
    case 'shiny_vault':
    case 'promo':
      return {
        row: 'bg-fuchsia-950/35 border-fuchsia-400/45',
        dot: 'bg-fuchsia-400',
        accent: 'text-fuchsia-300',
      };
    case 'holo_rare':
      return {
        row: 'bg-sky-950/40 border-sky-400/45',
        dot: 'bg-sky-400',
        accent: 'text-sky-300',
      };
    case 'rare':
      return {
        row: 'bg-violet-950/40 border-violet-400/45',
        dot: 'bg-violet-400',
        accent: 'text-violet-300',
      };
    case 'uncommon':
      return {
        row: 'bg-emerald-950/35 border-emerald-400/40',
        dot: 'bg-emerald-400',
        accent: 'text-emerald-300',
      };
    default:
      return {
        row: 'bg-slate-900/70 border-slate-700/70',
        dot: 'bg-slate-400',
        accent: 'text-slate-200',
      };
  }
}

export default function BoosterPackSimulatorView({
  initialPackSlug = 'legendary-clash',
  dailyTriggerNonce = 0,
  wallet,
  collection,
  metrics,
  activity,
  onOpenPack,
  onInspectCard,
  onGoToBinder,
  onAddFeaturedToBinder,
  openingBusy,
  error,
  onClaimPull,
  onClaimPullToSquad,
  onClaimAll,
}) {
  const [selectedPackSlug, setSelectedPackSlug] = useState(initialPackSlug || 'legendary-clash');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState('coins'); // 'coins' | 'ticket' | 'daily_free'
  const [ripPhase, setRipPhase] = useState('ready'); // 'ready' | 'ripping' | 'revealed'
  const [currentPulls, setCurrentPulls] = useState([]);
  const [flippedIndices, setFlippedIndices] = useState(new Set());
  const [addedToBinderMsg, setAddedToBinderMsg] = useState(false);
  const [claimedPullIds, setClaimedPullIds] = useState(() => new Set());
  const [squadClaimedIds, setSquadClaimedIds] = useState(() => new Set());

  const handleClaimSinglePull = (entry) => {
    if (!entry?.id || claimedPullIds.has(entry.id)) return;
    setClaimedPullIds((prev) => new Set([...prev, entry.id]));
    void onClaimPull?.(entry);
  };

  const handleClaimPullSquad = (entry) => {
    if (!entry?.id || squadClaimedIds.has(entry.id)) return;
    setClaimedPullIds((prev) => new Set([...prev, entry.id]));
    setSquadClaimedIds((prev) => new Set([...prev, entry.id]));
    void onClaimPullToSquad?.(entry);
  };

  const handleClaimAllPulls = () => {
    if (!currentPulls.length) return;
    const unclaimed = currentPulls.filter((p) => !claimedPullIds.has(p.id));
    if (unclaimed.length === 0) return;
    setClaimedPullIds((prev) => new Set([...prev, ...unclaimed.map((p) => p.id)]));
    void onClaimAll?.(unclaimed);
  };

  useEffect(() => {
    if (initialPackSlug) {
      setSelectedPackSlug(initialPackSlug);
    }
  }, [initialPackSlug]);

  const selectedPack =
    BOOSTER_PACKS.find((p) => p.slug === selectedPackSlug) || BOOSTER_PACKS[1];
  const selectedTheme =
    SIM_PACK_CARD_THEMES[selectedPack.accent_theme] || SIM_PACK_CARD_THEMES.cyan;
  const dailyReady = isDailyFreePackAvailable(wallet?.daily_free_pack_claimed_at);

  useEffect(() => {
    if (dailyTriggerNonce > 0 && dailyReady && !openingBusy) {
      setPaymentMethod('daily_free');
      setConfirmOpen(true);
    }
  }, [dailyTriggerNonce, dailyReady, openingBusy]);

  const recentRarePulls = (collection || [])
    .filter((entry) => getRarityMeta(entry.card?.rarity).rank >= 4)
    .slice(0, 3);

  // Order the 5 revealed pulls so the highest-rarity pull sits prominently in the center slot (index 2)!
  const fannedPulls = (() => {
    if (currentPulls.length === 0) return [];
    const sorted = [...currentPulls].sort(
      (a, b) => getRarityMeta(b.card?.rarity).rank - getRarityMeta(a.card?.rarity).rank
    );
    if (sorted.length < 5) return sorted;
    return [sorted[3], sorted[1], sorted[0], sorted[2], sorted[4]];
  })();

  const topPull = fannedPulls[2] || fannedPulls[0] || null;
  const topRarityMeta = topPull ? getRarityMeta(topPull.card?.rarity) : null;

  const initiatePackConfirm = (packSlug, forcedPayment = null) => {
    setSelectedPackSlug(packSlug);
    const targetPack = BOOSTER_PACKS.find((p) => p.slug === packSlug) || selectedPack;
    if (forcedPayment) {
      setPaymentMethod(forcedPayment);
    } else if (dailyReady && (wallet?.pokecoins || 0) < targetPack.price_coins) {
      setPaymentMethod('daily_free');
    } else if ((wallet?.pokecoins || 0) < targetPack.price_coins && (wallet?.pack_tickets || 0) > 0) {
      setPaymentMethod('ticket');
    } else {
      setPaymentMethod('coins');
    }
    setConfirmOpen(true);
  };

  const executeOpenPack = async () => {
    setConfirmOpen(false);
    setAddedToBinderMsg(false);
    setRipPhase('ripping');
    setFlippedIndices(new Set());
    setClaimedPullIds(new Set());
    setSquadClaimedIds(new Set());

    try {
      const result = await onOpenPack({
        packSlug: selectedPack.slug,
        paymentMethod,
      });
      playSound('pack.open', { forceGesture: true });

      const sortedPulls = [...(result.pulls || [])].sort(
        (a, b) => getRarityMeta(b.card?.rarity).rank - getRarityMeta(a.card?.rarity).rank
      );
      const arranged =
        sortedPulls.length >= 5
          ? [sortedPulls[3], sortedPulls[1], sortedPulls[0], sortedPulls[2], sortedPulls[4]]
          : sortedPulls;

      window.setTimeout(() => {
        setCurrentPulls(result.pulls || []);
        setRipPhase('revealed');
        // Staggered dramatic reveal of all 5 cards (flanks first, center spotlight last!)
        const revealOrder = [0, 4, 1, 3, 2];
        revealOrder.forEach((slotIdx, step) => {
          window.setTimeout(() => {
            setFlippedIndices((prev) => new Set([...prev, slotIdx]));
            const revealedCard = arranged[slotIdx]?.card;
            const rank = getRarityMeta(revealedCard?.rarity).rank;
            if (revealedCard?.rarity === 'secret_shiny' || revealedCard?.is_shiny) {
              playSound('pack.shiny.reveal');
            } else if (rank >= 5) {
              playSound('pack.legendary.reveal');
            } else if (rank >= 4) {
              playSound('pack.rare.reveal');
            } else {
              playSound('pack.card.flip');
            }
          }, 180 + step * 210);
        });
      }, 680);
    } catch {
      playSound('ui.error');
      setRipPhase('ready');
    }
  };

  const handleRevealAll = () => {
    setFlippedIndices(new Set([0, 1, 2, 3, 4]));
  };

  const handleAddTopToBinder = async () => {
    if (!topPull) return;
    await onAddFeaturedToBinder?.(topPull.id);
    setAddedToBinderMsg(true);
    window.setTimeout(() => setAddedToBinderMsg(false), 2000);
  };

  const ringRadius = 24;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset =
    ringCircumference - (ringCircumference * Math.min(100, metrics.completionPct)) / 100;

  return (
    <div className="space-y-4">
      {/* Breadcrumb & Clean Header (Matches Reference Image 1) */}
      <div>
        <div className="text-[11px] text-slate-400 font-medium">
          Home <span className="mx-1 text-slate-600">&gt;</span> PokéPacks{' '}
          <span className="mx-1 text-slate-600">&gt;</span> Booster Pack Simulator
        </div>
        <h1 className="font-display text-2xl sm:text-[26px] font-black tracking-tight text-white mt-0.5">
          PokéPacks <span className="text-amber-400">•</span> Booster Pack Simulator
        </h1>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/50 bg-rose-950/75 px-4 py-2.5 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* Main 2-Column Layout (Matches Reference Image 1) */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_316px] gap-5 items-start">
        {/* LEFT COLUMN: Holographic Rip Stage + Centered Action Buttons + Select Pack Shelf */}
        <div className="space-y-4">
          {/* Interactive Pack-Opening Stage */}
          <div className="relative rounded-2xl border border-white/15 bg-[#0d1422]/60 backdrop-blur-md overflow-hidden px-5 sm:px-8 py-6 sm:py-8 min-h-[388px] flex flex-col justify-center shadow-[0_8px_32px_rgba(0,0,0,0.45)]">
            {/* Subtle Floor Grid Glow */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-44 opacity-25"
              style={{
                backgroundImage:
                  'linear-gradient(rgba(56,189,248,0.22) 1px, transparent 1px), linear-gradient(90deg, rgba(56,189,248,0.22) 1px, transparent 1px)',
                backgroundSize: '34px 34px',
                maskImage: 'linear-gradient(to top, rgba(0,0,0,0.9), transparent)',
                WebkitMaskImage: 'linear-gradient(to top, rgba(0,0,0,0.9), transparent)',
              }}
            />

            {/* Ambient Stage Lighting */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  ripPhase === 'revealed' && topRarityMeta
                    ? `radial-gradient(circle at 58% 45%, ${topRarityMeta.glowColor} 0%, transparent 56%)`
                    : `radial-gradient(circle at 26% 52%, ${selectedTheme.aura} 0%, transparent 48%), radial-gradient(circle at 72% 62%, rgba(245,158,11,0.12) 0%, transparent 46%)`,
              }}
            />

            {/* Foil Booster Pouch on Holographic Pedestal + Right Prompt / Revealed Cards */}
            <div className="relative z-10 flex flex-col lg:flex-row items-center justify-center gap-8 lg:gap-10">
              {/* Left: Floating Foil Booster Pouch + Circular Glowing Pedestal */}
              <div className="relative flex flex-col items-center shrink-0 pt-1 pb-4">
                {/* Ambient Vertical Beam from Pedestal */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute bottom-6 w-44 h-56 rounded-full blur-2xl opacity-55"
                  style={{
                    background: `radial-gradient(circle, ${selectedTheme.pedestalGlow} 0%, transparent 72%)`,
                  }}
                />

                <button
                  type="button"
                  disabled={openingBusy}
                  onClick={() => initiatePackConfirm(selectedPack.slug)}
                  className={`relative z-10 w-[158px] sm:w-[174px] h-[242px] sm:h-[264px] rounded-xl p-[5px] bg-gradient-to-br ${selectedPack.foilGradient} shadow-[0_18px_40px_rgba(0,0,0,0.6),0_0_32px_rgba(34,211,238,0.24)] transition-all duration-300 cursor-pointer group ${
                    ripPhase === 'ripping'
                      ? 'scale-108 -rotate-3 animate-pulse'
                      : 'hover:-translate-y-1.5 hover:scale-[1.03]'
                  }`}
                >
                  {/* Realistic Metallic Top Crimp Seal */}
                  <div
                    className={`h-4 w-full rounded-t-[7px] bg-gradient-to-r from-slate-900/75 via-white/25 to-slate-900/75 border-b border-white/35 transition-transform duration-500 ${
                      ripPhase === 'revealed' ? '-translate-y-3 -rotate-6 opacity-35' : ''
                    }`}
                  />

                  <div className="relative flex flex-col items-center justify-between h-[calc(100%-28px)] bg-gradient-to-b from-slate-950/75 via-slate-900/65 to-slate-950/85 px-2.5 py-2.5 border-x border-white/20 overflow-hidden">
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 opacity-30 bg-gradient-to-tr from-transparent via-white/30 to-transparent"
                    />

                    <div className="relative z-10 text-[9px] font-black uppercase tracking-[0.24em] text-amber-200/95">
                      POKÉPACKS
                    </div>

                    <img
                      src={getCardArtworkUrl({
                        pokemon_id: selectedPack.coverPokemonId,
                        is_shiny: selectedPack.slug === 'shiny-vault',
                      })}
                      alt={selectedPack.name}
                      className="relative z-10 w-28 h-28 sm:w-32 sm:h-32 object-contain drop-shadow-[0_0_20px_rgba(255,255,255,0.45)] group-hover:scale-105 transition-transform"
                    />

                    <div className="relative z-10 text-center">
                      <div className="font-display text-sm font-black uppercase tracking-tight text-white leading-tight drop-shadow">
                        {selectedPack.name}
                      </div>
                      <div className="text-[8px] font-mono uppercase tracking-[0.16em] text-slate-200/85 mt-0.5">
                        {selectedPack.cards_per_pack} CUSTOM HOLO CARDS
                      </div>
                    </div>
                  </div>

                  {/* Bottom Crimp Seal */}
                  <div className="h-3 w-full rounded-b-[7px] bg-gradient-to-r from-slate-900/75 via-white/25 to-slate-900/75 border-t border-white/30" />
                </button>

                {/* Glowing Cyan Holographic Pedestal (Matches Reference Image 1) */}
                <div
                  aria-hidden="true"
                  className="relative -mt-2 w-48 h-12 flex items-center justify-center pointer-events-none"
                >
                  <div className="absolute inset-x-0 bottom-0 h-11 rounded-[50%] bg-gradient-to-b from-cyan-400/20 to-slate-950/90 border border-cyan-400/50 shadow-[0_0_28px_rgba(34,211,238,0.35)]" />
                  <div className="absolute inset-x-5 bottom-1.5 h-7 rounded-[50%] bg-gradient-to-r from-cyan-500/25 via-sky-300/35 to-cyan-500/25 border border-cyan-300/70 shadow-[inset_0_0_16px_rgba(34,211,238,0.5)]" />
                  <div className="absolute inset-x-12 bottom-3 h-3.5 rounded-[50%] bg-cyan-300/55 blur-[2px]" />
                </div>
              </div>

              {/* Right / Center Reveal Zone */}
              <div className="flex-1 flex flex-col items-center justify-center min-h-[250px] w-full">
                {ripPhase === 'ready' && (
                  <div className="text-center space-y-4 max-w-lg px-2">
                    <div className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-amber-950/60 border border-amber-400/60 text-[10px] font-black uppercase tracking-[0.16em] text-amber-200 shadow-[0_0_16px_rgba(245,158,11,0.18)]">
                      <Zap className="w-3.5 h-3.5 text-amber-300" />
                      <span>{selectedPack.name} Ready To Rip</span>
                    </div>

                    <h2 className="font-display text-2xl sm:text-[28px] font-black tracking-tight text-white leading-tight">
                      Click the Booster Pack to Rip Open!
                    </h2>

                    <p className="text-xs sm:text-sm text-slate-300/90 leading-relaxed max-w-md mx-auto">
                      {selectedPack.description}
                    </p>

                    <div className="pt-1">
                      <button
                        type="button"
                        disabled={openingBusy}
                        onClick={() => initiatePackConfirm(selectedPack.slug)}
                        className="relative inline-flex items-center gap-2.5 px-7 py-3.5 rounded-xl bg-gradient-to-r from-amber-400 via-amber-500 to-orange-500 hover:from-amber-300 hover:to-orange-400 text-slate-950 font-black text-xs sm:text-sm uppercase tracking-wider ring-2 ring-amber-300/50 ring-offset-2 ring-offset-[#0B1424] shadow-[0_0_34px_rgba(245,158,11,0.5)] transition-all cursor-pointer disabled:opacity-50"
                      >
                        <PackageOpen className="w-4 h-4" />
                        <span>
                          Open {selectedPack.name} ({selectedPack.price_coins} 🪙)
                        </span>
                      </button>
                    </div>
                  </div>
                )}

                {ripPhase === 'ripping' && (
                  <div className="flex flex-col items-center justify-center gap-3 py-10">
                    <Loader2 className="w-10 h-10 animate-spin text-amber-400" />
                    <div className="text-sm font-black uppercase tracking-widest text-amber-200 animate-pulse">
                      Ripping Foil Seal &amp; Rolling Odds...
                    </div>
                  </div>
                )}

                {ripPhase === 'revealed' && fannedPulls.length > 0 && (
                  <div className="w-full space-y-4">
                    {/* 5-Card Fanned Display */}
                    <div className="flex flex-wrap sm:flex-nowrap items-center justify-center gap-2 sm:-space-x-4 pt-2">
                      {fannedPulls.map((entry, idx) => {
                        const isCenter = idx === 2;
                        const isFlipped = flippedIndices.has(idx);
                        const rot =
                          idx === 0
                            ? '-rotate-6 translate-y-2'
                            : idx === 1
                              ? '-rotate-3 translate-y-1'
                              : idx === 2
                                ? 'z-20 -translate-y-2 scale-105'
                                : idx === 3
                                  ? 'rotate-3 translate-y-1'
                                  : 'rotate-6 translate-y-2';

                        return (
                          <div
                            key={entry.id}
                            className={`transition-all duration-300 hover:z-30 ${rot}`}
                          >
                            <PokeTradingCard
                              card={entry.card}
                              size={isCenter ? 'md' : 'sm'}
                              faceDown={!isFlipped}
                              onClick={() => {
                                if (!isFlipped) {
                                  setFlippedIndices((prev) => new Set([...prev, idx]));
                                } else {
                                  onInspectCard?.(entry);
                                }
                              }}
                            />
                          </div>
                        );
                      })}
                    </div>

                    {/* Top Pull Rarity Callout */}
                    {topPull && topRarityMeta && (
                      <div className="flex flex-col items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full border text-[11px] font-black uppercase tracking-widest ${topRarityMeta.badgeClass}`}
                        >
                          <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                          {topRarityMeta.label} • NEW PULL: {topPull.card.name}
                        </span>

                        {flippedIndices.size < fannedPulls.length && (
                          <button
                            type="button"
                            onClick={handleRevealAll}
                            className="text-[11px] font-bold text-cyan-300 hover:text-cyan-200 underline cursor-pointer"
                          >
                            Reveal All Cards
                          </button>
                        )}
                      </div>
                    )}
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      {fannedPulls.map((entry) => {
                        const isClaimed = claimedPullIds.has(entry.id);
                        const isInSquad = squadClaimedIds.has(entry.id);
                        return (
                          <div
                            key={`claim-${entry.id}`}
                            className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-[#0a1324]/75 backdrop-blur-md p-1 shadow-[0_6px_18px_rgba(0,0,0,0.35)]"
                          >
                            <button
                              type="button"
                              onClick={() => handleClaimSinglePull(entry)}
                              className={`min-h-[34px] rounded-lg border px-2.5 py-1 text-[10px] font-black uppercase transition-colors cursor-pointer ${
                                isClaimed
                                  ? 'border-emerald-400/60 bg-emerald-500/25 text-emerald-200'
                                  : 'border-emerald-400/45 bg-emerald-500/15 text-emerald-100 hover:bg-emerald-500/25'
                              }`}
                            >
                              {isClaimed ? `✓ ${entry.card?.name || 'Claimed'}` : `Claim ${entry.card?.name || 'Card'}`}
                            </button>
                            {onClaimPullToSquad && (
                              <button
                                type="button"
                                onClick={() => handleClaimPullSquad(entry)}
                                className={`min-h-[34px] rounded-lg border px-2 py-1 text-[10px] font-black uppercase transition-colors cursor-pointer ${
                                  isInSquad
                                    ? 'border-cyan-300/70 bg-cyan-400/25 text-cyan-100'
                                    : 'border-cyan-400/45 bg-cyan-500/15 text-cyan-200 hover:bg-cyan-500/25'
                                }`}
                              >
                                {isInSquad ? '✓ Squad' : '+ Squad'}
                              </button>
                            )}
                          </div>
                        );
                      })}
                      <button
                        type="button"
                        onClick={handleClaimAllPulls}
                        className={`min-h-[42px] rounded-xl border px-3.5 py-1.5 text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer ${
                          currentPulls.length > 0 && currentPulls.every((p) => claimedPullIds.has(p.id))
                            ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                            : 'border-amber-400/65 bg-amber-500/20 text-amber-100 hover:bg-amber-500/30 shadow-[0_0_16px_rgba(250,204,21,0.2)]'
                        }`}
                      >
                        {currentPulls.length > 0 && currentPulls.every((p) => claimedPullIds.has(p.id))
                          ? '✓ All Claimed'
                          : 'Claim All'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* 3 Centered Action Buttons Directly Below Stage (Matches Reference Image 1) */}
          <div className="flex flex-wrap items-center justify-center gap-2.5 py-0.5">
            <button
              type="button"
              disabled={openingBusy}
              onClick={() => initiatePackConfirm(selectedPack.slug)}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 hover:from-amber-300 hover:to-orange-400 text-slate-950 font-black text-xs uppercase tracking-wider shadow-[0_0_22px_rgba(245,158,11,0.32)] cursor-pointer disabled:opacity-50 transition-all"
            >
              <Coins className="w-4 h-4" />
              <span>OPEN ANOTHER PACK ({selectedPack.price_coins})</span>
            </button>

            <button
              type="button"
              disabled={!topPull}
              onClick={handleAddTopToBinder}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-sky-400 to-cyan-400 hover:from-sky-300 hover:to-cyan-300 text-slate-950 font-black text-xs uppercase tracking-wider shadow-[0_0_20px_rgba(34,211,238,0.28)] cursor-pointer disabled:opacity-50 transition-all"
            >
              {addedToBinderMsg ? <Check className="w-4 h-4" /> : <Layers className="w-4 h-4" />}
              <span>{addedToBinderMsg ? 'FEATURED IN BINDER!' : 'ADD TO SHOWCASE BINDER'}</span>
            </button>

            <button
              type="button"
              onClick={onGoToBinder}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#0D1628]/95 hover:bg-slate-800/95 border border-slate-700/90 text-xs font-bold uppercase tracking-wider text-slate-200 cursor-pointer transition-all"
            >
              <Eye className="w-3.5 h-3.5 text-slate-300" />
              <span>VIEW ALL PULLS</span>
            </button>
          </div>

          {/* Bottom Pack Selector: Select Pack To Open (Matches Reference Image 1) */}
          <div className="space-y-2.5 pt-1">
            <h2 className="font-display text-xs sm:text-[13px] font-extrabold uppercase tracking-[0.14em] text-slate-300">
              Select Pack To Open
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {BOOSTER_PACKS.map((pack) => {
                const active = pack.slug === selectedPackSlug;
                const theme = SIM_PACK_CARD_THEMES[pack.accent_theme] || SIM_PACK_CARD_THEMES.amber;
                return (
                  <button
                    key={pack.slug}
                    type="button"
                    onClick={() => {
                      setSelectedPackSlug(pack.slug);
                      setRipPhase('ready');
                    }}
                    className={`relative rounded-2xl border p-3.5 text-left transition-all duration-200 cursor-pointer flex items-center gap-3.5 ${
                      active ? theme.active : theme.base
                    }`}
                  >
                    {pack.badge_label && (
                      <span
                        className={`absolute -top-2.5 right-3 px-2.5 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider ${theme.badge}`}
                      >
                        {pack.badge_label}
                      </span>
                    )}

                    <div
                      className={`w-[58px] h-[82px] rounded-lg bg-gradient-to-br ${pack.foilGradient} p-1 shadow-md flex flex-col items-center justify-between shrink-0`}
                    >
                      <div className="w-full h-1 rounded-t bg-slate-950/45" />
                      <div className="flex-1 w-full rounded bg-slate-950/65 border border-white/20 flex items-center justify-center p-0.5">
                        <img
                          src={getCardArtworkUrl({
                            pokemon_id: pack.coverPokemonId,
                            is_shiny: pack.slug === 'shiny-vault',
                          })}
                          alt={pack.name}
                          className="w-10 h-10 object-contain drop-shadow"
                        />
                      </div>
                      <div className="w-full h-1 rounded-b bg-slate-950/45" />
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="font-display text-sm sm:text-base font-black text-white truncate">
                        {pack.name}
                      </div>
                      <div className="text-[11px] text-slate-300/80 line-clamp-2 mt-0.5">
                        {pack.tagline}
                      </div>
                      <div className="inline-flex items-center gap-1.5 mt-2 font-mono-num text-xs font-black text-amber-300">
                        <Coins className="w-3.5 h-3.5 text-amber-400" />
                        <span>{pack.price_coins}</span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* RIGHT SIDEBAR: Your Binder & Stats (Matches Reference Image 1) */}
        <aside className="rounded-2xl border border-white/15 bg-[#0d1422]/60 backdrop-blur-md p-4 space-y-5 shadow-[0_8px_32px_rgba(0,0,0,0.45)]">
          <div className="flex items-center justify-between border-b border-slate-800/90 pb-3">
            <h2 className="font-display text-sm font-black text-white">Your Binder &amp; Stats</h2>
            <button
              type="button"
              onClick={onGoToBinder}
              className="px-2.5 py-1 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-700/80 text-[10px] font-bold text-slate-200 hover:text-cyan-200 transition-colors cursor-pointer"
            >
              Open Binder →
            </button>
          </div>

          {/* Recent Rare Pulls */}
          <div className="space-y-2.5">
            <div className="text-xs font-bold text-slate-300">Recent Rare Pulls</div>
            {recentRarePulls.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-700/80 bg-slate-950/50 p-4 text-center text-[11px] text-slate-400">
                Open packs to pull Holo, Shiny Vault &amp; Secret Rares!
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                {recentRarePulls.map((entry) => {
                  const rMeta = getRarityMeta(entry.card?.rarity);
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() => onInspectCard?.(entry)}
                      className={`group rounded-xl border ${rMeta.borderClass} bg-gradient-to-b from-slate-900/95 to-slate-950/95 p-1.5 text-center hover:scale-[1.03] transition-all cursor-pointer shadow-md`}
                    >
                      <div className="aspect-[2.5/3.1] rounded-lg bg-slate-950/90 border border-white/10 flex flex-col items-center justify-between p-1">
                        <span className="w-full text-[7px] font-bold text-slate-300 truncate text-left">
                          {entry.card.name}
                        </span>
                        <img
                          src={getCardArtworkUrl(entry.card)}
                          alt={entry.card.name}
                          className="w-12 h-12 object-contain drop-shadow"
                        />
                        <span className="text-[7px] font-mono uppercase text-amber-300/90 truncate w-full">
                          {rMeta.label}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Collection Progress Donut Ring */}
          <div className="rounded-xl border border-white/15 bg-white/[0.04] p-3.5 space-y-2">
            <div className="text-xs font-bold text-slate-300">Collection Progress</div>
            <div className="flex items-center gap-3.5">
              <svg viewBox="0 0 64 64" className="w-14 h-14 -rotate-90 shrink-0">
                <circle cx="32" cy="32" r={ringRadius} fill="none" stroke="#1E293B" strokeWidth="6.5" />
                <circle
                  cx="32"
                  cy="32"
                  r={ringRadius}
                  fill="none"
                  stroke="#F59E0B"
                  strokeWidth="6.5"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringOffset}
                />
              </svg>
              <div className="min-w-0">
                <div className="flex items-baseline gap-1.5 flex-wrap">
                  <span className="font-mono-num text-2xl font-black text-white leading-none">
                    {metrics.completionPct}%
                  </span>
                  <span className="text-[11px] font-medium text-slate-400">• Set Completion</span>
                </div>
                <div className="text-xs text-slate-400 font-mono-num mt-1">
                  {metrics.uniqueCardsOwned} / {metrics.totalCatalog} Unique
                </div>
              </div>
            </div>
          </div>

          {/* Latest Activity Feed (Color-Coded Rarity Pills matching Image 1) */}
          <div className="space-y-2.5">
            <div className="text-xs font-bold text-slate-300">Latest Activity</div>
            <div className="space-y-2 max-h-48 overflow-y-auto pr-0.5">
              {(activity || []).length === 0 ? (
                <div className="rounded-lg bg-slate-950/60 border border-slate-800/80 px-3 py-2.5 text-[11px] text-slate-500">
                  No packs opened yet this session.
                </div>
              ) : (
                activity.slice(0, 6).map((act) => {
                  const tone = getActivityTone(act.highest_rarity);
                  return (
                    <div
                      key={act.id}
                      className={`rounded-lg border px-3 py-2 text-[11px] text-slate-200 flex items-center gap-2 ${tone.row}`}
                    >
                      <span className={`w-2 h-2 rounded-full shrink-0 ${tone.dot}`} />
                      <span className="truncate">
                        <strong className="text-slate-100">{act.isOwn ? 'You' : 'Trainer'}</strong> pulled{' '}
                        <strong className={tone.accent}>
                          {getRarityMeta(act.highest_rarity).label} {act.cardName}!
                        </strong>
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </aside>
      </div>

      {/* Purchase / Payment Confirmation Modal (Preserved 100%) */}
      {confirmOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirm Booster Pack Opening"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-md p-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-amber-400/50 bg-[#0B1222] p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <div className="text-[10px] font-black uppercase tracking-widest text-amber-300">
                  Confirm Pack Opening
                </div>
                <h3 className="font-display text-lg font-black text-white">
                  {selectedPack.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                className="p-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Payment Method Selector */}
            <div className="space-y-2">
              <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                Choose Payment Method
              </div>
              <div className="grid grid-cols-1 gap-2">
                <button
                  type="button"
                  onClick={() => setPaymentMethod('coins')}
                  className={`rounded-xl border px-3 py-2.5 flex items-center justify-between text-xs font-bold cursor-pointer ${
                    paymentMethod === 'coins'
                      ? 'bg-amber-500/15 border-amber-400 text-white'
                      : 'bg-slate-950 border-slate-800 text-slate-300'
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <Coins className="w-4 h-4 text-amber-400" />
                    Pay with PokéCoins
                  </span>
                  <span className="font-mono-num text-amber-300">
                    {selectedPack.price_coins} 🪙 (Bal: {wallet?.pokecoins ?? 0})
                  </span>
                </button>

                <button
                  type="button"
                  disabled={(wallet?.pack_tickets || 0) < 1}
                  onClick={() => setPaymentMethod('ticket')}
                  className={`rounded-xl border px-3 py-2.5 flex items-center justify-between text-xs font-bold cursor-pointer disabled:opacity-40 ${
                    paymentMethod === 'ticket'
                      ? 'bg-cyan-500/15 border-cyan-400 text-white'
                      : 'bg-slate-950 border-slate-800 text-slate-300'
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <Ticket className="w-4 h-4 text-cyan-300" />
                    Redeem 1 Pack Ticket
                  </span>
                  <span className="font-mono-num text-cyan-300">
                    {wallet?.pack_tickets ?? 0} available
                  </span>
                </button>

                {dailyReady && (
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('daily_free')}
                    className={`rounded-xl border px-3 py-2.5 flex items-center justify-between text-xs font-bold cursor-pointer ${
                      paymentMethod === 'daily_free'
                        ? 'bg-emerald-500/15 border-emerald-400 text-white'
                        : 'bg-slate-950 border-slate-800 text-slate-300'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2">
                      <Gift className="w-4 h-4 text-emerald-400" />
                      Claim Daily Free Pack
                    </span>
                    <span className="text-emerald-300">FREE</span>
                  </button>
                )}
              </div>
            </div>

            {/* Pull Odds Preview */}
            <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-3 space-y-1.5">
              <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                Drop Probabilities ({selectedPack.cards_per_pack} Cards)
              </div>
              <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-[10px]">
                {Object.entries(selectedPack.rarity_weights).map(([rKey, pct]) => (
                  <div key={rKey} className="flex items-center justify-between">
                    <span className="text-slate-300">{getRarityMeta(rKey).label}</span>
                    <span className="font-mono-num font-bold text-amber-300">{pct}%</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                className="flex-1 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-xs font-bold text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
              <CursorGlowButton
                variant="amber"
                disabled={
                  openingBusy ||
                  (paymentMethod === 'coins' && (wallet?.pokecoins || 0) < selectedPack.price_coins)
                }
                loading={openingBusy}
                loadingLabel="RIPPING PACK..."
                label="CONFIRM & RIP PACK"
                disabledLabel="INSUFFICIENT POKÉCOINS"
                onClick={executeOpenPack}
                className="flex-1 !min-w-0 !min-h-[46px] !text-xs"
              />
            </div>
          </div>
        </div>
      )}

      {!confirmOpen && ripPhase !== 'ripping' && (
        <PrimaryActionDock
          dockTestId="pokepacks-open-pack-dock"
          testId="pokepacks-open-pack-btn"
          variant="amber"
          disabled={openingBusy}
          loading={openingBusy}
          loadingLabel="OPENING PACK..."
          label={`OPEN PACK · ${selectedPack.name.toUpperCase()}`}
          sublabel={
            dailyReady
              ? 'Daily Free Pack Ready • Or use PokéCoins / Tickets'
              : `${selectedPack.price_coins} PokéCoins • ${selectedPack.cards_per_pack} Collectible Cards`
          }
          icon={<PackageOpen className="w-4 h-4" />}
          onClick={() => initiatePackConfirm(selectedPack.slug)}
        />
      )}
      <div className="h-24" aria-hidden="true" />
    </div>
  );
}
