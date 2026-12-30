import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Award, CheckCircle2, Lock, Sparkles, Trophy, X } from 'lucide-react';
import AchievementMedal, {
  MedalTier,
  TIER_ORDER,
  TIER_RIM_PALETTES,
  normalizeMedalTier,
  resolveAchievementMedalVisual,
} from './AchievementMedal.tsx';
import { playSfx } from '../../lib/audioEngine.ts';

export interface AchievementItem {
  id: string;
  name: string;
  description?: string;
  condition_label?: string;
  conditionLabel?: string;
  tier?: string;
  category?: string;
  progress?: number;
  target?: number;
  xp_reward?: number;
  xpReward?: number;
  is_unlocked?: boolean;
  unlocked?: boolean;
  unlocked_at?: string | null;
}

export interface AchievementsTrophyCaseProps {
  achievements: AchievementItem[];
  className?: string;
}

type FilterKey = 'all' | 'unlocked' | 'locked' | MedalTier;

function normalizeAch(raw: AchievementItem) {
  const unlocked = Boolean(raw.is_unlocked ?? raw.unlocked);
  const target = Math.max(1, Number(raw.target || 1));
  const rawProgress = Number(raw.progress ?? (unlocked ? target : 0));
  const progress = Math.max(0, Math.min(target, unlocked ? target : rawProgress));
  const pct = Math.min(100, Math.round((progress / target) * 100));
  const tier = normalizeMedalTier(raw.tier);
  const xpReward = Number(raw.xp_reward ?? raw.xpReward ?? 0);
  const conditionText = raw.condition_label || raw.conditionLabel || raw.description || '';
  return {
    ...raw,
    unlocked,
    target,
    progress,
    pct,
    tier,
    xpReward,
    conditionText,
  };
}

function getTierRank(tier: MedalTier): number {
  const idx = TIER_ORDER.indexOf(tier);
  return idx === -1 ? 99 : idx;
}

/**
 * Cyan-to-Gold Frosted Glassmorphism Collectible Medal & Gym-Badge Trophy Case
 * for the Trainer Profile Achievements tab.
 */
export default function AchievementsTrophyCase({
  achievements = [],
  className = '',
}: AchievementsTrophyCaseProps) {
  const [activeFilter, setActiveFilter] = useState<FilterKey>('all');
  const [inspected, setInspected] = useState<ReturnType<typeof normalizeAch> | null>(null);

  const normalizedList = useMemo(
    () => (Array.isArray(achievements) ? achievements.map(normalizeAch) : []),
    [achievements]
  );

  const unlockedList = useMemo(
    () =>
      normalizedList
        .filter((a) => a.unlocked)
        .sort((a, b) => getTierRank(a.tier) - getTierRank(b.tier) || b.xpReward - a.xpReward),
    [normalizedList]
  );

  const lockedList = useMemo(
    () =>
      normalizedList
        .filter((a) => !a.unlocked)
        .sort(
          (a, b) =>
            b.pct - a.pct ||
            getTierRank(a.tier) - getTierRank(b.tier) ||
            a.target - b.target
        ),
    [normalizedList]
  );

  const earnedXpTotal = useMemo(
    () => unlockedList.reduce((sum, a) => sum + a.xpReward, 0),
    [unlockedList]
  );

  // Dynamically derive tier filter pills strictly from tiers present in the real dataset
  const tierPills = useMemo(() => {
    const counts = new Map<MedalTier, number>();
    for (const a of normalizedList) {
      counts.set(a.tier, (counts.get(a.tier) || 0) + 1);
    }
    const orderDisplay: MedalTier[] = ['bronze', 'silver', 'gold', 'platinum', 'mythic', 'legendary'];
    return orderDisplay
      .filter((t) => (counts.get(t) || 0) > 0)
      .map((t) => ({
        key: t as FilterKey,
        label: TIER_RIM_PALETTES[t].label,
        count: counts.get(t) || 0,
      }));
  }, [normalizedList]);

  const filterPills = useMemo(
    () => [
      { key: 'all' as FilterKey, label: 'All', count: normalizedList.length },
      { key: 'unlocked' as FilterKey, label: 'Unlocked', count: unlockedList.length },
      { key: 'locked' as FilterKey, label: 'Locked', count: lockedList.length },
      ...tierPills,
    ],
    [normalizedList.length, unlockedList.length, lockedList.length, tierPills]
  );

  const filteredItems = useMemo(() => {
    if (activeFilter === 'all') return [...unlockedList, ...lockedList];
    if (activeFilter === 'unlocked') return unlockedList;
    if (activeFilter === 'locked') return lockedList;
    return [...unlockedList, ...lockedList].filter((a) => a.tier === activeFilter);
  }, [activeFilter, unlockedList, lockedList]);

  const closeModal = useCallback(() => {
    playSfx('sfx-popup-close', { forceGesture: true });
    setInspected(null);
  }, []);

  const handleOpenInspect = useCallback((item: ReturnType<typeof normalizeAch>) => {
    playSfx('sfx-char-pick', { forceGesture: true });
    setInspected(item);
  }, []);

  const handleSelectFilter = useCallback((key: FilterKey) => {
    playSfx('sfx-ui-select', { forceGesture: true });
    setActiveFilter(key);
  }, []);

  // Close Inspection Modal on Escape key
  useEffect(() => {
    if (!inspected || typeof window === 'undefined') return undefined;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeModal();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [inspected, closeModal]);

  const showTrophyShelfSplit = activeFilter === 'all' && unlockedList.length > 0;

  const renderMedalCard = (ach: ReturnType<typeof normalizeAch>, onShelf = false) => {
    const visual = resolveAchievementMedalVisual({
      id: ach.id,
      tier: ach.tier,
      category: ach.category,
    });
    const rimPalette = TIER_RIM_PALETTES[ach.tier];
    const isPrismatic = ach.tier === 'mythic' || ach.tier === 'legendary';

    if (ach.unlocked) {
      return (
        <button
          key={ach.id}
          type="button"
          data-testid={`achievement-card-${ach.id}`}
          data-achievement-unlocked="true"
          onClick={() => handleOpenInspect(ach)}
          style={{ backgroundImage: visual.cardTintStyle }}
          className={`group relative overflow-hidden rounded-2xl border p-3.5 sm:p-4 text-center flex flex-col items-center justify-between gap-2.5 min-h-[196px] sm:min-h-[220px] shadow-[0_12px_32px_rgba(0,0,0,0.45)] transition-transform duration-200 hover:-translate-y-1 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 ${visual.cardBorderClass}`}
        >
          {/* Subtle overhead showcase spotlight dot on Trophy Shelf */}
          {onShelf && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 w-16 h-1.5 rounded-b-full bg-white/80 shadow-[0_0_20px_6px_rgba(255,255,255,0.45)]"
            />
          )}

          {/* Subtle diagonal specular sheen on hover (GPU transform only, reduced-motion safe) */}
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute inset-0 opacity-0 group-hover:opacity-100 motion-reduce:hidden transition-opacity duration-300 ${
              isPrismatic ? 'bg-gradient-to-tr from-transparent via-amber-200/18 to-cyan-200/15' : 'bg-gradient-to-tr from-transparent via-white/10 to-transparent'
            }`}
          />

          <div className="relative z-10 w-full flex items-center justify-between gap-1">
            <span
              className={`px-2 py-0.5 rounded-full border text-[9px] font-black uppercase tracking-wider ${visual.pillClass}`}
            >
              {visual.tierLabel}
            </span>
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
          </div>

          <AchievementMedal
            id={ach.id}
            tier={ach.tier}
            category={ach.category}
            unlocked
            size="md"
            showGlow
            title={ach.name}
          />

          <div className="relative z-10 w-full space-y-1">
            <div className="font-display text-xs sm:text-sm font-black text-white leading-tight line-clamp-2">
              {ach.name}
            </div>
            {ach.description && (
              <p className="hidden sm:block text-[10px] text-slate-300/90 line-clamp-1">
                {ach.description}
              </p>
            )}
          </div>

          <div className="relative z-10 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-300/55 text-[10px] font-mono-num font-black text-emerald-200 shadow-[0_0_12px_rgba(16,185,129,0.22)]">
            <Sparkles className="w-2.5 h-2.5 text-amber-300 shrink-0" />
            <span>+{ach.xpReward} XP • UNLOCKED</span>
          </div>
        </button>
      );
    }

    return (
      <button
        key={ach.id}
        type="button"
        data-testid={`achievement-card-${ach.id}`}
        data-achievement-unlocked="false"
        onClick={() => handleOpenInspect(ach)}
        style={{
          borderTopColor: rimPalette.lockedStroke,
        }}
        className="group relative overflow-hidden rounded-2xl bg-[#070d1c]/74 hover:bg-[#0d172e]/85 border border-white/12 border-t-2 p-3.5 sm:p-4 text-center flex flex-col items-center justify-between gap-2.5 min-h-[192px] sm:min-h-[214px] shadow-[0_10px_28px_rgba(0,0,0,0.4)] transition-transform duration-200 hover:-translate-y-0.5 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
      >
        <div className="w-full flex items-center justify-between gap-1">
          <span className="px-2 py-0.5 rounded-full bg-white/[0.05] border border-white/12 text-[9px] font-black uppercase tracking-wider text-slate-300">
            {visual.tierLabel}
          </span>
          <span className="font-mono-num text-[10px] font-bold text-amber-300/80">
            +{ach.xpReward} XP
          </span>
        </div>

        <AchievementMedal
          id={ach.id}
          tier={ach.tier}
          category={ach.category}
          unlocked={false}
          size="md"
          showGlow={false}
          title={`${ach.name} (Locked)`}
        />

        <div className="w-full space-y-1.5">
          <div className="font-display text-xs sm:text-[13px] font-extrabold text-slate-200 group-hover:text-white leading-tight line-clamp-2">
            {ach.name}
          </div>

          <div className="space-y-1">
            <div className="h-1.5 rounded-full bg-slate-950/90 border border-white/10 overflow-hidden">
              <div
                className={`h-full rounded-full bg-gradient-to-r ${visual.progressGradient} transition-all duration-300`}
                style={{ width: `${Math.max(ach.pct > 0 ? 6 : 0, ach.pct)}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[10px] font-mono-num text-slate-400">
              <span>
                {ach.progress} / {ach.target}
              </span>
              <span className="text-slate-300 font-bold">{ach.pct}%</span>
            </div>
          </div>
        </div>
      </button>
    );
  };

  return (
    <div
      data-testid="achievements-trophy-case"
      className={`rounded-3xl p-[1px] bg-gradient-to-br from-cyan-400/55 via-white/15 to-amber-300/55 shadow-[0_24px_64px_rgba(0,0,0,0.58)] ${className}`}
    >
      <div className="relative rounded-[23px] bg-[rgba(10,18,38,0.56)] backdrop-blur-xl p-4 sm:p-6 space-y-5 overflow-hidden">
        {/* Soft top rim specular sheen */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 inset-x-8 h-px bg-gradient-to-r from-transparent via-cyan-200/70 to-transparent"
        />

        {/* Header & Completion Telemetry */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Trophy className="w-5 h-5 text-amber-300 shrink-0" />
              <h2 className="font-display text-lg sm:text-xl font-black uppercase tracking-wide bg-gradient-to-r from-white via-cyan-100 to-amber-200 bg-clip-text text-transparent">
                Trainer Achievements &amp; Badges
              </h2>
              <span
                data-testid="achievements-completion-pill"
                className="px-2.5 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-300/45 font-mono-num text-[11px] font-black text-cyan-100"
              >
                {unlockedList.length} / {normalizedList.length}
              </span>
              {earnedXpTotal > 0 && (
                <span className="px-2.5 py-0.5 rounded-full bg-amber-400/15 border border-amber-300/45 font-mono-num text-[11px] font-black text-amber-200">
                  +{earnedXpTotal.toLocaleString()} XP Earned
                </span>
              )}
            </div>
            <p className="text-xs text-slate-300/90">
              Tap any crest to inspect unlock criteria, real-time progress, and XP rewards.
            </p>
          </div>

          {/* Interactive Frosted Filter Pills (swipeable on 360x800 mobile) */}
          <div
            role="tablist"
            aria-label="Filter achievements"
            className="flex items-center gap-1.5 overflow-x-auto pb-1 -mx-1 px-1"
          >
            {filterPills.map((pill) => {
              const active = activeFilter === pill.key;
              return (
                <button
                  key={pill.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-testid={`achievement-filter-${pill.key}`}
                  onClick={() => handleSelectFilter(pill.key)}
                  className={`inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-1.5 rounded-full border text-[11px] font-black uppercase tracking-wider whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'bg-gradient-to-r from-cyan-400/25 via-sky-400/20 to-amber-300/25 border-cyan-300/70 text-white shadow-[0_0_16px_rgba(34,211,238,0.24)]'
                      : 'bg-[#070d1c]/70 border-white/12 text-slate-300 hover:text-white hover:border-white/25'
                  }`}
                >
                  <span>{pill.label}</span>
                  <span className="font-mono-num text-[10px] opacity-80">({pill.count})</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Trophy Case Content */}
        {normalizedList.length === 0 ? (
          <div className="rounded-2xl bg-[#070d1c]/70 border border-white/10 p-8 text-center space-y-2">
            <Award className="w-8 h-8 text-slate-500 mx-auto" />
            <p className="text-xs text-slate-400">No achievements available yet.</p>
          </div>
        ) : showTrophyShelfSplit ? (
          <div className="space-y-6">
            {/* Highlighted Illuminated Top Trophy Shelf (Unlocked Medals) */}
            <div data-testid="achievements-trophy-shelf" className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-[0.18em] text-amber-200">
                  <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                  Unlocked Trophy Shelf ({unlockedList.length})
                </span>
              </div>

              <div className="relative pb-3">
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 sm:gap-4">
                  {unlockedList.map((ach) => renderMedalCard(ach, true))}
                </div>
                {/* Illuminated frosted metallic shelf ledge */}
                <div
                  aria-hidden="true"
                  className="mt-4 h-2 rounded-full bg-gradient-to-r from-cyan-400/20 via-white/30 to-amber-300/25 border-y border-white/20 shadow-[0_8px_24px_rgba(34,211,238,0.2)]"
                />
              </div>
            </div>

            {/* Locked Medals Grid (sorted by closest completion %) */}
            {lockedList.length > 0 && (
              <div data-testid="achievements-locked-grid" className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-[0.18em] text-slate-300">
                    <Lock className="w-3.5 h-3.5 text-cyan-300" />
                    Locked Medals — Closest To Unlock ({lockedList.length})
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 sm:gap-4">
                  {lockedList.map((ach) => renderMedalCard(ach, false))}
                </div>
              </div>
            )}
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="rounded-2xl bg-[#070d1c]/70 border border-white/10 p-8 text-center space-y-2">
            <Award className="w-8 h-8 text-slate-500 mx-auto" />
            <p className="text-xs text-slate-300">
              No medals match this filter yet. Play matches and explore Poké Legends to unlock more crests!
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 sm:gap-4">
            {filteredItems.map((ach) => renderMedalCard(ach, ach.unlocked))}
          </div>
        )}
      </div>

      {/* Interactive Trophy Inspection Modal */}
      {inspected && (() => {
        const visual = resolveAchievementMedalVisual({
          id: inspected.id,
          tier: inspected.tier,
          category: inspected.category,
        });
        return (
          <div
            data-testid="achievement-inspect-modal"
            role="dialog"
            aria-modal="true"
            aria-label={`${inspected.name} Medal Details`}
            onClick={closeModal}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/78 backdrop-blur-md"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-3xl p-[1px] bg-gradient-to-br from-cyan-400/70 via-white/25 to-amber-300/70 shadow-[0_28px_80px_rgba(0,0,0,0.85)]"
            >
              <div
                style={{ backgroundImage: inspected.unlocked ? visual.cardTintStyle : undefined }}
                className="relative rounded-[23px] bg-[#0a1226]/95 backdrop-blur-xl p-6 text-center space-y-4"
              >
                <button
                  type="button"
                  data-testid="achievement-inspect-close-btn"
                  aria-label="Close medal inspection modal"
                  onClick={closeModal}
                  className="absolute top-3.5 right-3.5 min-w-[44px] min-h-[44px] rounded-full bg-white/[0.08] hover:bg-white/[0.16] border border-white/15 flex items-center justify-center text-slate-200 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>

                <div className="flex items-center justify-center gap-2 pt-1">
                  <span
                    className={`px-3 py-0.5 rounded-full border text-[10px] font-black uppercase tracking-[0.18em] ${visual.pillClass}`}
                  >
                    {visual.tierLabel} Tier
                  </span>
                  <span
                    className={`px-3 py-0.5 rounded-full border text-[10px] font-black uppercase tracking-[0.16em] ${
                      inspected.unlocked
                        ? 'bg-emerald-500/20 border-emerald-400/55 text-emerald-200'
                        : 'bg-slate-800/90 border-white/15 text-slate-300'
                    }`}
                  >
                    {inspected.unlocked ? 'Unlocked' : 'Locked'}
                  </span>
                </div>

                <div className="flex justify-center py-1">
                  <AchievementMedal
                    id={inspected.id}
                    tier={inspected.tier}
                    category={inspected.category}
                    unlocked={inspected.unlocked}
                    size="lg"
                    showGlow={inspected.unlocked}
                    title={inspected.name}
                  />
                </div>

                <div className="space-y-1.5">
                  <h3 className="font-display text-2xl font-black text-white">
                    {inspected.name}
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-200/95 leading-relaxed">
                    {inspected.description || inspected.conditionText}
                  </p>
                  {inspected.conditionText && inspected.conditionText !== inspected.description && (
                    <div className="text-[11px] font-bold uppercase tracking-wider text-cyan-200/90">
                      Goal: {inspected.conditionText}
                    </div>
                  )}
                </div>

                {/* Progress Bar & Real Numbers */}
                <div className="rounded-2xl bg-[#060b16]/85 border border-white/10 p-3.5 space-y-2 text-left">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-300">Progress</span>
                    <span className="font-mono-num font-black text-white">
                      {inspected.progress} / {inspected.target} ({inspected.pct}%)
                    </span>
                  </div>
                  <div className="h-2.5 rounded-full bg-slate-900 overflow-hidden">
                    <div
                      className={`h-full rounded-full bg-gradient-to-r ${visual.progressGradient}`}
                      style={{ width: `${inspected.pct}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] pt-1">
                    <span className="font-bold text-amber-300">
                      Reward: +{inspected.xpReward} XP
                    </span>
                    {inspected.unlocked && inspected.unlocked_at && (
                      <span className="text-slate-400">
                        Unlocked {new Date(inspected.unlocked_at).toLocaleDateString()}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
