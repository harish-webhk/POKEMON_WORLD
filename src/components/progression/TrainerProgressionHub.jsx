import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Clock,
  Crown,
  ExternalLink,
  Flame,
  Gift,
  HelpCircle,
  History,
  Layers,
  Lock,
  Search,
  Sparkles,
  Target,
  Trophy,
} from 'lucide-react';
import { ALL_TYPES } from '../../data/pokemonMeta.js';
import {
  COLLECTION_REWARD_SCHEDULE,
  LEVEL_1_STARTERS,
  MILESTONE_SCHEDULE,
  RARITY_TIER_META,
  STARTER_EVOLUTION_MILESTONES,
} from '../../progression/progressionConfig.js';
import {
  formatDurationRemaining,
  getRarityWeight,
  getTrainerRankMeta,
  getUpcomingMilestone,
  getUtcDayRemainingMs,
  getUtcWeekRemainingMs,
} from '../../progression/xpEngine.js';
import { useProgression } from '../../hooks/useProgression.jsx';
import { usePokemonStorage } from '../../hooks/usePokemonStorage.jsx';
import PokemonTypes from '../PokemonTypes.jsx';
import AchievementMedal, {
  TIER_ORDER,
  normalizeMedalTier,
} from '../achievements/AchievementMedal.tsx';
import AchievementsTrophyCase from '../achievements/AchievementsTrophyCase.tsx';
import MilestoneRewardRoad from '../milestones/MilestoneRewardRoad.tsx';
import {
  getOriginBadgeMeta,
  getSpriteFallbackUrl,
  mergeUnifiedCollectionEntries,
} from '../../utils/unifiedCollection.js';
import { playSfx } from '../../lib/audioEngine.ts';

const TABS = [
  { id: 'missions', label: 'Missions', icon: Target },
  { id: 'collection', label: 'Collection', icon: Layers },
  { id: 'milestones', label: 'Milestones', icon: Gift },
  { id: 'achievements', label: 'Achievements', icon: Award },
  { id: 'history', label: 'XP Ledger', icon: History },
];

export default function TrainerProgressionHub({
  onNavigate,
  activeAvatarKey = null,
}) {
  const { caughtList, uniqueSpeciesCount } = usePokemonStorage();
  const {
    bundle,
    loading,
    busyAction,
    isClaimingKey,
    starterPending,
    pendingMilestones,
    pendingMysteryMilestones,
    level100RewardEntry,
    arceusUnlocked,
    setStarterModalOpen,
    setActiveMilestoneLevel,
    setActiveMysteryLevel,
    setArceusRevealOpen,
    equipAvatar,
    claimDailyMission,
    claimWeeklyChallenge,
    claimAllReadyMissions,
  } = useProgression();

  const [activeTab, setActiveTab] = useState('missions');
  const [collectionSearch, setCollectionSearch] = useState('');
  const [collectionTypeFilter, setCollectionTypeFilter] = useState('all');
  const [collectionStateFilter, setCollectionStateFilter] = useState('all');
  const [collectionSort, setCollectionSort] = useState('unlock_level_asc');
  const [showLockedTargets, setShowLockedTargets] = useState(true);
  const [countdownTick, setCountdownTick] = useState(0);
  const [levelUpBanner, setLevelUpBanner] = useState(null);
  const [recentlyClaimedMap, setRecentlyClaimedMap] = useState({});
  const prevLevelRef = useRef(null);

  const triggerClaimFeedback = (key, xpReward) => {
    setRecentlyClaimedMap((prev) => ({
      ...prev,
      [key]: { xp: xpReward, ts: Date.now() },
    }));
    setTimeout(() => {
      setRecentlyClaimedMap((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }, 1350);
  };

  const handleClaimDailyMission = (mission) => {
    const lockKey = `daily:${mission.mission_key}`;
    if (isClaimingKey?.(lockKey)) return;
    // Frame 1: trigger burst pop immediately before network round-trip
    triggerClaimFeedback(lockKey, mission.xp_reward);
    void claimDailyMission(mission.mission_key);
  };

  const handleClaimWeeklyChallenge = (challenge) => {
    const lockKey = `weekly:${challenge.challenge_key}`;
    if (isClaimingKey?.(lockKey)) return;
    // Frame 1: trigger burst pop immediately before network round-trip
    triggerClaimFeedback(lockKey, challenge.xp_reward);
    void claimWeeklyChallenge(challenge.challenge_key);
  };

  const handleClaimAllDaily = () => {
    const ready = (bundle?.dailyMissions || []).filter((m) => m.is_completed && !m.claimed_at);
    if (ready.length < 2) return;
    ready.forEach((m) => triggerClaimFeedback(`daily:${m.mission_key}`, m.xp_reward));
    void claimAllReadyMissions('daily');
  };

  const handleClaimAllWeekly = () => {
    const ready = (bundle?.weeklyChallenges || []).filter((c) => c.is_completed && !c.claimed_at);
    if (ready.length < 2) return;
    ready.forEach((c) => triggerClaimFeedback(`weekly:${c.challenge_key}`, c.xp_reward));
    void claimAllReadyMissions('weekly');
  };

  useEffect(() => {
    const timer = setInterval(() => setCountdownTick((t) => t + 1), 30000);
    return () => clearInterval(timer);
  }, []);

  const dayResetLabel = useMemo(
    () => formatDurationRemaining(getUtcDayRemainingMs(new Date())),
    [countdownTick]
  );
  const weekResetLabel = useMemo(
    () => formatDurationRemaining(getUtcWeekRemainingMs(new Date())),
    [countdownTick]
  );

  const prog = bundle?.progression || {};
  const level = Number(prog.level || 1);
  const totalXp = Number(prog.total_xp || 0);
  const xpIntoLevel = Number(prog.xpIntoLevel || 0);
  const xpForNextLevel = Number(prog.xpForNextLevel || 75);
  const xpToNextLevel = Number(prog.xpToNextLevel || 0);
  const progressPercent = Number(prog.progressPercent || 0);
  const rankMeta = getTrainerRankMeta(level);

  useEffect(() => {
    if (!bundle?.progression) return;
    if (prevLevelRef.current !== null && level > prevLevelRef.current) {
      setLevelUpBanner({ level, rankTitle: rankMeta.title });
      const t = setTimeout(() => setLevelUpBanner(null), 7000);
      prevLevelRef.current = level;
      return () => clearTimeout(t);
    }
    prevLevelRef.current = level;
  }, [bundle?.progression, level, rankMeta.title]);

  const collection = bundle?.collection || [];
  const milestones = bundle?.milestones || [];
  const dailyMissions = bundle?.dailyMissions || [];
  const weeklyChallenges = bundle?.weeklyChallenges || [];
  const readyDailyMissions = dailyMissions.filter((m) => m.is_completed && !m.claimed_at);
  const readyWeeklyChallenges = weeklyChallenges.filter((c) => c.is_completed && !c.claimed_at);
  const achievements = bundle?.achievements || [];
  const recentLedger = bundle?.recentLedger || [];

  const wins = Number(prog.wins || 0);
  const losses = Number(prog.losses || 0);
  const draws = Number(prog.draws || 0);
  const matchesPlayed = Number(prog.matches_played || 0);
  const winRate = matchesPlayed > 0 ? Math.round((wins / matchesPlayed) * 100) : 0;
  const unlockedAchievementCount = achievements.filter((a) => a.is_unlocked).length;

  const topUnlockedBadges = useMemo(() => {
    return achievements
      .filter((a) => a.is_unlocked)
      .slice()
      .sort((a, b) => {
        const ra = TIER_ORDER.indexOf(normalizeMedalTier(a.tier));
        const rb = TIER_ORDER.indexOf(normalizeMedalTier(b.tier));
        return (ra === -1 ? 99 : ra) - (rb === -1 ? 99 : rb) || Number(b.xp_reward || 0) - Number(a.xp_reward || 0);
      })
      .slice(0, 5);
  }, [achievements]);

  const claimedLevelsSet = useMemo(
    () => new Set(milestones.filter((m) => m.status === 'claimed').map((m) => m.milestone_level)),
    [milestones]
  );
  const upcomingMilestone = getUpcomingMilestone(level, claimedLevelsSet);

  const starterId = Number(prog.starter_pokemon_id || 0);
  const starterInfo = LEVEL_1_STARTERS.find((s) => s.id === starterId) || null;
  const starterFamily = starterId ? STARTER_EVOLUTION_MILESTONES[starterId] || [] : [];
  const ownedIdSet = useMemo(
    () => new Set(collection.map((c) => Number(c.pokemon_id))),
    [collection]
  );

  const collectionEntries = useMemo(() => {
    const ownedById = new Map(collection.map((c) => [Number(c.pokemon_id), c]));

    // 1. Normalize 67-entry progression roadmap (visible + strictly masked mystery)
    const rawRoadmap =
      Array.isArray(bundle?.collectionRoadmap) && bundle.collectionRoadmap.length > 0
        ? bundle.collectionRoadmap
        : COLLECTION_REWARD_SCHEDULE.map((item) => {
            if (!item.isMystery) {
              return {
                reward_id: item.rewardId,
                required_level: item.requiredLevel,
                reward_category: item.category,
                rarity_tier: item.rarityTier,
                is_mystery: false,
                is_ultimate_mystery: false,
                pokemon_id: item.pokemonId,
                species_id: item.speciesId,
                name: item.name,
                display_name: item.displayName,
                primary_type: item.primaryType,
                secondary_type: item.secondaryType,
                base_stat_total: item.bst,
                form_classification: item.formClassification || 'default',
                official_artwork_url: item.artworkUrl,
                is_legendary: Boolean(item.isLegendary),
                is_mythical: Boolean(item.isMythical),
                is_owned: ownedById.has(Number(item.pokemonId)),
                level_reached: level >= item.requiredLevel,
              };
            }
            return {
              reward_id: item.rewardId,
              required_level: item.requiredLevel,
              reward_category: item.category,
              rarity_tier: 'mystery',
              is_mystery: true,
              is_ultimate_mystery: Boolean(item.isUltimateMystery),
              mystery_label: item.mysteryLabel,
              mystery_subtitle: item.mysterySubtitle,
              pokemon_id: null,
              name: null,
              display_name: item.mysteryLabel,
              primary_type: null,
              secondary_type: null,
              base_stat_total: null,
              official_artwork_url: null,
              is_owned: false,
              level_reached: level >= item.requiredLevel,
            };
          });

    return mergeUnifiedCollectionEntries({
      caughtList,
      progressionCollection: collection,
      roadmapEntries: rawRoadmap,
      starterFamily,
      starterInfo,
      level,
      activeAvatarKey,
    });
  }, [bundle?.collectionRoadmap, caughtList, collection, starterFamily, starterInfo, level, activeAvatarKey]);

  const totalCollectionTargets = collectionEntries.length;
  const unlockedCollectionCount = useMemo(
    () => collectionEntries.filter((e) => e.isOwned).length,
    [collectionEntries]
  );
  const collectionPercent =
    totalCollectionTargets > 0 ? Math.round((unlockedCollectionCount / totalCollectionTargets) * 100) : 0;

  const filteredCollection = useMemo(() => {
    const q = collectionSearch.trim().toLowerCase();
    return collectionEntries
      .filter((item) => {
        if (!showLockedTargets && !item.isOwned) return false;
        if (collectionStateFilter === 'unlocked' && !item.isOwned) return false;
        if (collectionStateFilter === 'locked' && item.isOwned) return false;
        if (collectionStateFilter === 'mystery' && !item.isMystery) return false;
        if (collectionStateFilter === 'equipped' && !item.isEquipped) return false;
        if (
          ['caught', 'traded', 'milestone', 'gift', 'fusion'].includes(collectionStateFilter) &&
          (!item.isOwned || item.originSource !== collectionStateFilter)
        ) {
          return false;
        }

        if (q) {
          if (item.isLockedMystery) {
            const labelMatch =
              String(item.display_name || '').toLowerCase().includes(q) ||
              `lv.${item.requiredLevel}`.includes(q) ||
              String(item.requiredLevel) === q ||
              'mystery'.includes(q);
            if (!labelMatch) return false;
          } else {
            const nameMatch = String(item.display_name || '').toLowerCase().includes(q);
            const idMatch = item.id && String(item.id).includes(q);
            const lvlMatch = `lv.${item.requiredLevel}`.includes(q);
            const originMatch = String(item.obtainedFrom || item.originSource || '').toLowerCase().includes(q);
            if (!nameMatch && !idMatch && !lvlMatch && !originMatch) return false;
          }
        }

        if (collectionTypeFilter !== 'all') {
          if (item.isLockedMystery) return false;
          const p = String(item.primary_type || '').toLowerCase();
          const s = String(item.secondary_type || '').toLowerCase();
          if (p !== collectionTypeFilter && s !== collectionTypeFilter) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (collectionSort === 'unlocked_desc') {
          if (a.isOwned !== b.isOwned) return a.isOwned ? -1 : 1;
          const tDiff = new Date(b.unlocked_at || 0).getTime() - new Date(a.unlocked_at || 0).getTime();
          if (tDiff !== 0) return tDiff;
          return a.requiredLevel - b.requiredLevel;
        }
        if (collectionSort === 'unlock_level_asc') {
          return a.requiredLevel - b.requiredLevel || (a.isOwned ? -1 : 1);
        }
        if (collectionSort === 'dex_asc') {
          const aId = a.isLockedMystery || !a.id ? 999999 + a.requiredLevel : Number(a.id);
          const bId = b.isLockedMystery || !b.id ? 999999 + b.requiredLevel : Number(b.id);
          return aId - bId;
        }
        if (collectionSort === 'power_desc') {
          const aBst = a.isLockedMystery ? -1 : Number(a.base_stat_total || 0);
          const bBst = b.isLockedMystery ? -1 : Number(b.base_stat_total || 0);
          return bBst - aBst || a.requiredLevel - b.requiredLevel;
        }
        if (collectionSort === 'rarity_desc') {
          const rDiff = getRarityWeight(b.rarityTier) - getRarityWeight(a.rarityTier);
          if (rDiff !== 0) return rDiff;
          return a.requiredLevel - b.requiredLevel;
        }
        return a.requiredLevel - b.requiredLevel;
      });
  }, [
    collectionEntries,
    collectionSearch,
    collectionTypeFilter,
    collectionStateFilter,
    collectionSort,
    showLockedTargets,
  ]);

  if (loading && !bundle) {
    return (
      <section aria-label="Trainer Level & Progression" className="space-y-5">
        <div className="rounded-3xl bg-gradient-to-br from-[#0F1729] via-[#0C121E] to-[#13101D] border border-amber-400/35 p-5 sm:p-6 shadow-xl flex items-center gap-4 animate-pulse">
          <div className="w-20 h-20 rounded-2xl bg-amber-400/15 border-2 border-amber-400/40 shrink-0" />
          <div className="space-y-2 flex-1">
            <div className="text-[11px] font-black uppercase tracking-[0.2em] text-amber-300">
              TRAINER LEVEL &amp; XP
            </div>
            <div className="text-xs text-slate-400">Syncing Trainer Level, Rank, and XP progress...</div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section aria-label="Trainer Level & Progression" className="space-y-5">
      {/* Prominent Trainer Level, XP Bar & Trainer Code Card (always visible outside tabs) */}
      <div
        data-testid="trainer-level-card"
        className={`rounded-3xl bg-gradient-to-br from-[#0F1729] via-[#0C121E] to-[#13101D] border p-5 sm:p-6 shadow-[0_14px_40px_rgba(245,158,11,0.08)] space-y-5 transition-all ${
          levelUpBanner
            ? 'border-amber-300 ring-2 ring-amber-400/45 shadow-[0_0_45px_rgba(251,191,36,0.25)]'
            : 'border-amber-400/40'
        }`}
      >
        {levelUpBanner && (
          <div
            role="status"
            className="animate-reward-reveal rounded-2xl bg-gradient-to-r from-amber-400/20 via-yellow-400/15 to-[#20E6F0]/15 border border-amber-300/60 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
          >
            <span className="inline-flex items-center gap-2 font-black uppercase tracking-wider text-amber-200">
              <Crown className="w-4 h-4 text-amber-300" />
              LEVEL UP! Reached LV {levelUpBanner.level} · {levelUpBanner.rankTitle}
            </span>
            <span className="font-mono-num font-bold text-[#20E6F0]">
              XP &amp; Milestone progress updated
            </span>
          </div>
        )}

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-4">
            <div
              className={`w-20 h-20 sm:w-24 sm:h-24 rounded-2xl bg-gradient-to-br from-amber-400/30 via-amber-500/10 to-[#070B14] border-2 border-amber-400/80 shadow-[0_0_28px_rgba(251,191,36,0.22)] flex flex-col items-center justify-center shrink-0 transition-transform ${
                levelUpBanner ? 'scale-105' : ''
              }`}
            >
              <span className="text-[10px] font-black uppercase tracking-[0.22em] text-amber-300">LV</span>
              <span className="font-mono-num text-3xl sm:text-4xl font-black text-white leading-none">
                {level}
              </span>
            </div>

            <div className="space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[10px] font-black uppercase tracking-[0.2em] text-amber-300">
                  TRAINER LEVEL {level}
                </span>
                <span className={`px-2.5 py-0.5 rounded-full border text-[10px] font-black uppercase tracking-wider ${rankMeta.badgeColor}`}>
                  {rankMeta.title}
                </span>
                <span className="px-2.5 py-0.5 rounded-lg bg-slate-900 border border-slate-700 font-mono-num text-[11px] font-bold text-slate-300">
                  ID: {prog.trainer_code || 'TRN-000001'}
                </span>
                {topUnlockedBadges.length > 0 && (
                  <button
                    type="button"
                    data-testid="trainer-header-mini-badges"
                    onClick={() => {
                      playSfx('sfx-ui-select', { forceGesture: true });
                      setActiveTab('achievements');
                    }}
                    title="View Achievements & Badges Trophy Case"
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#070d1c]/80 border border-amber-300/35 hover:border-cyan-300/60 transition-colors cursor-pointer"
                  >
                    {topUnlockedBadges.map((ach) => (
                      <AchievementMedal
                        key={ach.id}
                        id={ach.id}
                        tier={ach.tier}
                        unlocked
                        size="xs"
                        showGlow={false}
                        title={ach.name}
                      />
                    ))}
                  </button>
                )}
              </div>
              <div className="text-xs sm:text-sm text-slate-300 flex flex-wrap items-center gap-x-2.5 gap-y-1">
                <span>
                  Total Lifetime XP:{' '}
                  <strong className="font-mono-num font-black text-[#20E6F0]">
                    {totalXp.toLocaleString()} XP
                  </strong>
                </span>
                {upcomingMilestone && level < 100 && (
                  <span>
                    <span className="text-slate-500 mr-2">·</span>
                    Next Milestone:{' '}
                    <strong className="text-amber-300">
                      Lv.{upcomingMilestone.level} ({upcomingMilestone.title})
                    </strong>
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {starterPending && (
              <button
                type="button"
                onClick={() => setStarterModalOpen(true)}
                className="px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs uppercase tracking-wider inline-flex items-center gap-1.5 shadow-lg cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                Choose Level 1 Starter
              </button>
            )}

            {pendingMilestones.map((pm) => (
              <button
                key={pm.milestone_level}
                type="button"
                onClick={() => setActiveMilestoneLevel(pm.milestone_level)}
                className="px-4 py-2.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-black text-xs uppercase tracking-wider inline-flex items-center gap-1.5 shadow-lg cursor-pointer"
              >
                <Gift className="w-4 h-4" />
                Claim Lv.{pm.milestone_level} Reward
              </button>
            ))}

            {pendingMysteryMilestones.map((pm) => (
              <button
                key={`mystery-${pm.milestone_level}`}
                type="button"
                onClick={() => setActiveMysteryLevel(pm.milestone_level)}
                className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#20E6F0] to-cyan-300 hover:brightness-110 text-slate-950 font-black text-xs uppercase tracking-wider inline-flex items-center gap-1.5 shadow-lg cursor-pointer"
              >
                <HelpCircle className="w-4 h-4" />
                Reveal Lv.{pm.milestone_level} Mystery
              </button>
            ))}

            {level >= 100 && level100RewardEntry && (
              <button
                type="button"
                onClick={() => setArceusRevealOpen(true)}
                className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-300 to-yellow-400 text-slate-950 font-black text-xs uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Crown className="w-4 h-4" />
                {level100RewardEntry.display_name} Lv.100 Showcase
              </button>
            )}
          </div>
        </div>

        {/* Smooth XP Progress Bar */}
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-extrabold uppercase tracking-wider text-slate-200">
              {level >= 100 ? 'Maximum Trainer Level Achieved (100 / 100)' : `LEVEL ${level} → LEVEL ${level + 1}`}
            </span>
            <span className="font-mono-num font-bold text-[#20E6F0]">
              {level >= 100
                ? 'MAX LEVEL'
                : `${xpIntoLevel.toLocaleString()} / ${xpForNextLevel.toLocaleString()} XP (${xpToNextLevel.toLocaleString()} XP needed)`}
            </span>
          </div>
          <div
            role="progressbar"
            aria-label="Trainer XP progress"
            aria-valuenow={xpIntoLevel}
            aria-valuemin={0}
            aria-valuemax={xpForNextLevel}
            className="h-3.5 rounded-full bg-[#070B14] border border-slate-800 overflow-hidden p-0.5"
          >
            <div
              className="h-full rounded-full bg-gradient-to-r from-amber-400 via-yellow-300 to-[#20E6F0] transition-all duration-700"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>

        {/* Combat & Progression Stats Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 pt-1">
          {[
            { label: 'Matches', value: matchesPlayed, tone: 'text-slate-100' },
            { label: 'Wins', value: wins, tone: 'text-emerald-300' },
            { label: 'Losses', value: losses, tone: 'text-rose-300' },
            { label: 'Draws', value: draws, tone: 'text-sky-300' },
            { label: 'Win Rate', value: `${winRate}%`, tone: 'text-amber-300' },
            {
              label: 'Pokémon',
              value: Math.max(caughtList.length, collection.length),
              sublabel: `Unique: ${uniqueSpeciesCount || collection.length}`,
              tone: 'text-cyan-300',
            },
            { label: 'Badges', value: `${unlockedAchievementCount}/${achievements.length}`, tone: 'text-violet-300' },
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-xl bg-[#070B14]/90 border border-slate-800/90 px-3 py-2.5 text-center"
            >
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                {stat.label}
              </div>
              <div className={`mt-0.5 font-mono-num text-lg sm:text-xl font-black ${stat.tone}`}>
                {stat.value}
              </div>
              {stat.sublabel && (
                <div className="text-[9px] font-bold text-slate-400 mt-0.5">
                  {stat.sublabel}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {bundle?.serverMigrationMissing && (
        <div className="rounded-2xl bg-amber-500/12 border border-amber-400/40 px-4 py-3 text-xs text-amber-100">
          <strong>Progression SQL Migration Pending:</strong> Run{' '}
          <code className="px-1.5 py-0.5 rounded bg-slate-900 text-amber-300">
            supabase/migrations/028_trainer_progression_system.sql
          </code>{' '}
          and{' '}
          <code className="px-1.5 py-0.5 rounded bg-slate-900 text-amber-300">
            supabase/migrations/029_100_level_collection_and_mystery_rewards.sql
          </code>{' '}
          in your Supabase SQL Editor to persist registered account XP, missions, and secret vault rewards on the server. Using local progression fallback until applied.
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border text-xs font-extrabold uppercase tracking-wider whitespace-nowrap transition-all cursor-pointer ${
                active
                  ? 'bg-gradient-to-r from-amber-400 to-amber-500 text-slate-950 border-amber-300 shadow-[0_0_20px_rgba(245,158,11,0.32)]'
                  : 'bg-[#0B121F]/90 text-slate-300 border-slate-800 hover:border-slate-600 hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: DAILY MISSIONS & WEEKLY CHALLENGES */}
      {activeTab === 'missions' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* DAILY TRAINER MISSIONS */}
          <div className="relative overflow-hidden rounded-2xl bg-[#0A101B]/95 border border-amber-500/30 p-5 space-y-4 shadow-[0_0_30px_rgba(245,158,11,0.08)]">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(245,158,11,0.14),transparent_60%)]"
            />
            <span aria-hidden="true" className="pointer-events-none absolute top-2 left-2 w-3 h-3 border-t-2 border-l-2 border-amber-400/75 rounded-tl-sm" />
            <span aria-hidden="true" className="pointer-events-none absolute top-2 right-2 w-3 h-3 border-t-2 border-r-2 border-amber-400/75 rounded-tr-sm" />
            <span aria-hidden="true" className="pointer-events-none absolute bottom-2 left-2 w-3 h-3 border-b-2 border-l-2 border-amber-400/45 rounded-bl-sm" />
            <span aria-hidden="true" className="pointer-events-none absolute bottom-2 right-2 w-3 h-3 border-b-2 border-r-2 border-amber-400/45 rounded-br-sm" />

            <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-lg font-black text-white flex items-center gap-2">
                  <Flame className="w-4 h-4 text-amber-400 drop-shadow-[0_0_8px_rgba(251,191,36,0.6)]" />
                  Daily Trainer Missions
                </h2>
                <p className="text-[11px] text-slate-400">Three rotating daily goals</p>
              </div>
              <div className="flex items-center gap-2">
                {readyDailyMissions.length >= 2 && (
                  <button
                    type="button"
                    data-testid="claim-all-daily-btn"
                    onClick={handleClaimAllDaily}
                    className="min-h-[44px] sm:min-h-[32px] px-3 py-1.5 rounded-xl bg-gradient-to-r from-amber-400/95 to-yellow-300/95 hover:brightness-110 border border-amber-200/70 text-slate-950 font-esports-num font-black text-[11px] uppercase tracking-wider shadow-[0_0_16px_rgba(251,191,36,0.4)] cursor-pointer transition-transform active:scale-95"
                  >
                    CLAIM ALL ({readyDailyMissions.length})
                  </button>
                )}
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900/90 border border-cyan-500/35 text-[10px] font-esports-num font-bold text-cyan-300 shadow-[0_0_12px_rgba(32,230,240,0.12)]">
                  <Clock className="w-3 h-3" /> Resets {dayResetLabel} UTC
                </span>
              </div>
            </div>

            <div className="relative z-10 space-y-3">
              {dailyMissions.map((m) => {
                const pct = Math.min(100, Math.round((m.progress / Math.max(1, m.target)) * 100));
                const canClaim = m.is_completed && !m.claimed_at;
                const isDone = Boolean(m.is_completed || m.claimed_at);
                const burst = recentlyClaimedMap[`daily:${m.mission_key}`];

                return (
                  <div
                    key={m.mission_key}
                    data-testid={`daily-mission-${m.mission_key}`}
                    className={`mission-card-sweep relative overflow-hidden rounded-xl p-3.5 backdrop-blur-md border transition-all duration-300 hover:-translate-y-0.5 space-y-2.5 ${
                      burst ? 'animate-mission-claim-burst' : ''
                    } ${
                      isDone
                        ? 'border-emerald-400/50 bg-emerald-950/25 shadow-[0_0_20px_rgba(16,185,129,0.15)] hover:border-emerald-300/75'
                        : 'bg-slate-900/75 border-slate-700/60 hover:border-amber-400/50'
                    }`}
                  >
                    {/* Subtle Corner HUD Brackets */}
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none absolute top-1.5 left-1.5 w-2 h-2 border-t border-l ${
                        isDone ? 'border-emerald-300/80' : 'border-amber-300/55'
                      }`}
                    />
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none absolute top-1.5 right-1.5 w-2 h-2 border-t border-r ${
                        isDone ? 'border-emerald-300/80' : 'border-amber-300/55'
                      }`}
                    />
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none absolute bottom-1.5 left-1.5 w-2 h-2 border-b border-l ${
                        isDone ? 'border-emerald-300/80' : 'border-amber-300/55'
                      }`}
                    />
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none absolute bottom-1.5 right-1.5 w-2 h-2 border-b border-r ${
                        isDone ? 'border-emerald-300/80' : 'border-amber-300/55'
                      }`}
                    />

                    {burst && (
                      <div className="animate-mission-xp-float pointer-events-none absolute right-6 top-2 z-20 px-2.5 py-0.5 rounded-full bg-emerald-400 text-slate-950 font-esports-num text-xs font-black shadow-[0_0_16px_rgba(52,211,153,0.85)]">
                        +{burst.xp} XP
                      </div>
                    )}

                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-bold text-sm text-white tracking-tight">{m.title}</div>
                        <div className="text-[11px] text-slate-400">{m.description}</div>
                      </div>
                      <span
                        className={`px-2.5 py-0.5 rounded-lg border font-esports-num text-[11px] font-black shrink-0 ${
                          isDone
                            ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200 shadow-[0_0_12px_rgba(16,185,129,0.28)]'
                            : 'bg-gradient-to-r from-amber-500/20 to-yellow-500/10 border-amber-400/45 text-amber-300 shadow-[0_0_10px_rgba(245,158,11,0.16)]'
                        }`}
                      >
                        +{m.xp_reward} XP
                      </span>
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="flex-1 h-2 rounded-full bg-slate-950/90 border border-slate-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-700 ease-out ${
                            isDone
                              ? 'mission-shimmer-bar bg-gradient-to-r from-teal-400 via-emerald-400 to-cyan-300 shadow-[0_0_12px_rgba(52,211,153,0.6)]'
                              : pct > 0
                                ? 'mission-shimmer-bar bg-gradient-to-r from-amber-500 to-yellow-300'
                                : 'bg-amber-400/75'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="font-esports-num text-[11px] font-bold text-slate-200">
                        {m.progress}/{m.target}
                      </span>
                      {canClaim ? (
                        <button
                          type="button"
                          disabled={isClaimingKey?.(`daily:${m.mission_key}`)}
                          onClick={() => handleClaimDailyMission(m)}
                          className="min-h-[44px] sm:min-h-[30px] px-3.5 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-slate-950 font-esports-num font-black text-[11px] uppercase shadow-[0_0_14px_rgba(251,191,36,0.35)] cursor-pointer transition-transform active:scale-95"
                        >
                          Claim
                        </button>
                      ) : m.claimed_at ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-300">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Claimed
                        </span>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* WEEKLY CHALLENGES */}
          <div className="relative overflow-hidden rounded-2xl bg-[#0A101B]/95 border border-violet-500/35 p-5 space-y-4 shadow-[0_0_30px_rgba(139,92,246,0.1)]">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(139,92,246,0.16),transparent_60%)]"
            />
            <span aria-hidden="true" className="pointer-events-none absolute top-2 left-2 w-3 h-3 border-t-2 border-l-2 border-violet-400/75 rounded-tl-sm" />
            <span aria-hidden="true" className="pointer-events-none absolute top-2 right-2 w-3 h-3 border-t-2 border-r-2 border-violet-400/75 rounded-tr-sm" />
            <span aria-hidden="true" className="pointer-events-none absolute bottom-2 left-2 w-3 h-3 border-b-2 border-l-2 border-violet-400/45 rounded-bl-sm" />
            <span aria-hidden="true" className="pointer-events-none absolute bottom-2 right-2 w-3 h-3 border-b-2 border-r-2 border-violet-400/45 rounded-br-sm" />

            <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-lg font-black text-white flex items-center gap-2">
                  <Trophy className="w-4 h-4 text-violet-300 drop-shadow-[0_0_8px_rgba(167,139,250,0.6)]" />
                  Weekly Challenges
                </h2>
                <p className="text-[11px] text-slate-400">High-value weekly objectives (100–250 XP)</p>
              </div>
              <div className="flex items-center gap-2">
                {readyWeeklyChallenges.length >= 2 && (
                  <button
                    type="button"
                    data-testid="claim-all-weekly-btn"
                    onClick={handleClaimAllWeekly}
                    className="min-h-[44px] sm:min-h-[32px] px-3 py-1.5 rounded-xl bg-gradient-to-r from-amber-400/95 to-yellow-300/95 hover:brightness-110 border border-amber-200/70 text-slate-950 font-esports-num font-black text-[11px] uppercase tracking-wider shadow-[0_0_16px_rgba(251,191,36,0.4)] cursor-pointer transition-transform active:scale-95"
                  >
                    CLAIM ALL ({readyWeeklyChallenges.length})
                  </button>
                )}
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900/90 border border-violet-500/40 text-[10px] font-esports-num font-bold text-violet-200 shadow-[0_0_12px_rgba(139,92,246,0.15)]">
                  <Clock className="w-3 h-3" /> {weekResetLabel} UTC
                </span>
              </div>
            </div>

            <div className="relative z-10 space-y-3">
              {weeklyChallenges.map((c) => {
                const pct = Math.min(100, Math.round((c.progress / Math.max(1, c.target)) * 100));
                const canClaim = c.is_completed && !c.claimed_at;
                const isDone = Boolean(c.is_completed || c.claimed_at);
                const burst = recentlyClaimedMap[`weekly:${c.challenge_key}`];

                return (
                  <div
                    key={c.challenge_key}
                    data-testid={`weekly-challenge-${c.challenge_key}`}
                    className={`mission-card-sweep relative overflow-hidden rounded-xl p-3.5 backdrop-blur-md border transition-all duration-300 hover:-translate-y-0.5 space-y-2.5 ${
                      burst ? 'animate-mission-claim-burst' : ''
                    } ${
                      isDone
                        ? 'border-emerald-400/50 bg-emerald-950/25 shadow-[0_0_20px_rgba(16,185,129,0.15)] hover:border-emerald-300/75'
                        : 'bg-slate-900/75 border-slate-700/60 hover:border-violet-400/50'
                    }`}
                  >
                    {/* Subtle Corner HUD Brackets */}
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none absolute top-1.5 left-1.5 w-2 h-2 border-t border-l ${
                        isDone ? 'border-emerald-300/80' : 'border-violet-300/55'
                      }`}
                    />
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none absolute top-1.5 right-1.5 w-2 h-2 border-t border-r ${
                        isDone ? 'border-emerald-300/80' : 'border-violet-300/55'
                      }`}
                    />
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none absolute bottom-1.5 left-1.5 w-2 h-2 border-b border-l ${
                        isDone ? 'border-emerald-300/80' : 'border-violet-300/55'
                      }`}
                    />
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none absolute bottom-1.5 right-1.5 w-2 h-2 border-b border-r ${
                        isDone ? 'border-emerald-300/80' : 'border-violet-300/55'
                      }`}
                    />

                    {burst && (
                      <div className="animate-mission-xp-float pointer-events-none absolute right-6 top-2 z-20 px-2.5 py-0.5 rounded-full bg-emerald-400 text-slate-950 font-esports-num text-xs font-black shadow-[0_0_16px_rgba(52,211,153,0.85)]">
                        +{burst.xp} XP
                      </div>
                    )}

                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-bold text-sm text-white tracking-tight">{c.title}</div>
                        <div className="text-[11px] text-slate-400">{c.description}</div>
                      </div>
                      <span
                        className={`px-2.5 py-0.5 rounded-lg border font-esports-num text-[11px] font-black shrink-0 ${
                          isDone
                            ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200 shadow-[0_0_12px_rgba(16,185,129,0.28)]'
                            : 'bg-gradient-to-r from-violet-500/25 to-indigo-500/15 border-violet-400/50 text-violet-200 shadow-[0_0_12px_rgba(139,92,246,0.22)]'
                        }`}
                      >
                        +{c.xp_reward} XP
                      </span>
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="flex-1 h-2 rounded-full bg-slate-950/90 border border-slate-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-700 ease-out ${
                            isDone
                              ? 'mission-shimmer-bar bg-gradient-to-r from-teal-400 via-emerald-400 to-cyan-300 shadow-[0_0_12px_rgba(52,211,153,0.6)]'
                              : pct > 0
                                ? 'mission-shimmer-bar bg-gradient-to-r from-violet-500 to-indigo-400'
                                : 'bg-violet-400/75'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="font-esports-num text-[11px] font-bold text-slate-200">
                        {c.progress}/{c.target}
                      </span>
                      {canClaim ? (
                        <button
                          type="button"
                          disabled={isClaimingKey?.(`weekly:${c.challenge_key}`)}
                          onClick={() => handleClaimWeeklyChallenge(c)}
                          className="min-h-[44px] sm:min-h-[30px] px-3.5 py-1 rounded-lg bg-violet-400 hover:bg-violet-300 disabled:opacity-60 text-slate-950 font-esports-num font-black text-[11px] uppercase shadow-[0_0_14px_rgba(167,139,250,0.4)] cursor-pointer transition-transform active:scale-95"
                        >
                          Claim
                        </button>
                      ) : c.claimed_at ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-300">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Claimed
                        </span>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: POKÉMON COLLECTION & 100-LEVEL PROGRESSION */}
      {activeTab === 'collection' && (
        <div className="rounded-2xl bg-[#0C121E]/95 border border-slate-800 p-5 space-y-5">
          {/* Collection Progress Header */}
          <div className="rounded-2xl bg-gradient-to-r from-[#0A1324] via-[#0C121E] to-[#131024] border border-cyan-500/30 p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="text-[11px] font-black uppercase tracking-[0.2em] text-[#20E6F0]">
                  TRAINER LEVEL {level}
                </div>
                <div className="text-xs sm:text-sm font-mono-num font-bold text-amber-300">
                  {level >= 100
                    ? `MAX XP (${totalXp.toLocaleString()} TOTAL XP)`
                    : `XP: ${xpIntoLevel.toLocaleString()} / ${xpForNextLevel.toLocaleString()}`}
                </div>
              </div>

              <div className="text-right space-y-0.5">
                <div className="text-[11px] font-black uppercase tracking-[0.18em] text-slate-400">
                  COLLECTION PROGRESS
                </div>
                <div className="font-mono-num text-sm sm:text-base font-black text-white">
                  COLLECTION:{' '}
                  <span className="text-emerald-300">
                    {unlockedCollectionCount} / {totalCollectionTargets}
                  </span>{' '}
                  UNLOCKED{' '}
                  <span className="text-xs text-[#20E6F0]">({collectionPercent}%)</span>
                </div>
              </div>
            </div>

            <div className="h-2.5 rounded-full bg-[#070B14] border border-slate-800 overflow-hidden p-0.5">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#20E6F0] via-emerald-400 to-amber-400 transition-all duration-500"
                style={{ width: `${collectionPercent}%` }}
              />
            </div>
          </div>

          {starterFamily.length > 0 && (
            <div className="rounded-2xl bg-[#070B14] border border-slate-800 p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-black uppercase tracking-wider text-amber-300">
                  Starter Evolution Family Progression ({starterInfo?.displayName})
                </div>
                <div className="text-[11px] text-slate-400">
                  Canonical Pokédex stages &amp; forms unlock at level milestones
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                {starterFamily.map((st, idx) => {
                  const unlocked = ownedIdSet.has(st.pokemonId);
                  return (
                    <div key={st.pokemonId} className="flex items-center gap-2">
                      {idx > 0 && <span className="text-slate-600 font-bold">→</span>}
                      <div
                        className={`px-3 py-2 rounded-xl border flex items-center gap-2 text-xs ${
                          unlocked
                            ? 'bg-emerald-500/12 border-emerald-400/45 text-emerald-200'
                            : 'bg-slate-900/80 border-slate-800 text-slate-400 opacity-75'
                        }`}
                      >
                        <img
                          src={`https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${st.pokemonId}.png`}
                          alt={st.displayName}
                          className={`w-8 h-8 object-contain ${unlocked ? '' : 'grayscale opacity-50'}`}
                        />
                        <div>
                          <div className="font-bold">{st.displayName}</div>
                          <div className="text-[10px]">
                            {unlocked ? 'Owned ✓' : `Unlocks Lv.${st.unlockLevel}`}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Category & Origin Status Filters */}
          <div className="flex flex-wrap items-center gap-2">
            {[
              { id: 'all', label: 'All Pokémon' },
              { id: 'unlocked', label: `Owned (${unlockedCollectionCount})` },
              { id: 'caught', label: 'Caught' },
              { id: 'traded', label: 'Traded' },
              { id: 'milestone', label: 'Milestone' },
              { id: 'gift', label: 'Gift' },
              { id: 'fusion', label: 'Fusions' },
              { id: 'locked', label: 'Locked' },
              { id: 'mystery', label: 'Mystery Rewards' },
              { id: 'equipped', label: 'Equipped' },
            ].map((pill) => {
              const active = collectionStateFilter === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setCollectionStateFilter(pill.id)}
                  className={`min-h-[36px] px-3 py-1.5 rounded-lg border text-[11px] font-extrabold uppercase tracking-wider cursor-pointer transition-colors ${
                    active
                      ? 'bg-[#20E6F0]/20 border-[#20E6F0]/70 text-[#20E6F0]'
                      : 'bg-[#070B14] border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {pill.label}
                </button>
              );
            })}
          </div>

          {/* Search, Type, Sort & Toggle Filters */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={collectionSearch}
                onChange={(e) => setCollectionSearch(e.target.value)}
                placeholder="Search collection..."
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#070B14] border border-slate-800 text-xs text-slate-100 focus:outline-none focus:border-amber-400"
              />
            </div>

            <select
              value={collectionTypeFilter}
              onChange={(e) => setCollectionTypeFilter(e.target.value)}
              className="px-3 py-2 rounded-xl bg-[#070B14] border border-slate-800 text-xs text-slate-200"
            >
              <option value="all">All Types</option>
              {ALL_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t.toUpperCase()}
                </option>
              ))}
            </select>

            <select
              value={collectionSort}
              onChange={(e) => setCollectionSort(e.target.value)}
              className="px-3 py-2 rounded-xl bg-[#070B14] border border-slate-800 text-xs text-slate-200"
            >
              <option value="unlock_level_asc">Unlock Level</option>
              <option value="unlocked_desc">Newest Unlocked</option>
              <option value="dex_asc">Pokédex Number</option>
              <option value="power_desc">Pokémon Power</option>
              <option value="rarity_desc">Rarity</option>
            </select>

            <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-[#070B14] border border-slate-800 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={showLockedTargets}
                onChange={(e) => setShowLockedTargets(e.target.checked)}
              />
              Show Unowned Targets
            </label>
          </div>

          {filteredCollection.length === 0 ? (
            <div className="rounded-xl bg-[#070B14] border border-slate-800 p-8 text-center space-y-3">
              <p className="text-sm text-slate-300">
                No collection entries match your current filter.
              </p>
              {starterPending && (
                <button
                  type="button"
                  onClick={() => setStarterModalOpen(true)}
                  className="px-5 py-2.5 rounded-xl bg-amber-400 text-slate-950 font-black text-xs uppercase cursor-pointer"
                >
                  Choose Starter Pokémon
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              {filteredCollection.map((mon) => {
                // CARD STATE 1: LOCKED / UNREVEALED MYSTERY CARD (ZERO SPOILERS)
                if (mon.isLockedMystery) {
                  const canRevealNow = mon.levelReached && !mon.isUltimateMystery;
                  return (
                    <div
                      key={mon.key}
                      className={`rounded-2xl border p-4 flex flex-col justify-between space-y-3 transition-all ${
                        mon.isUltimateMystery
                          ? 'bg-gradient-to-b from-[#171108] via-[#0B101D] to-[#070B14] border-amber-400/55 shadow-[0_0_24px_rgba(251,191,36,0.12)]'
                          : 'bg-gradient-to-b from-[#0D1629] to-[#070B14] border-[#20E6F0]/40'
                      }`}
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between text-[10px] font-bold">
                          <span className="font-mono-num px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-cyan-300">
                            LEVEL {mon.requiredLevel}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded uppercase tracking-wider border ${
                              canRevealNow
                                ? 'bg-[#20E6F0]/20 text-[#20E6F0] border-[#20E6F0]/55 animate-pulse'
                                : 'bg-slate-900 text-slate-400 border-slate-700'
                            }`}
                          >
                            {canRevealNow ? 'READY TO REVEAL' : 'LOCKED'}
                          </span>
                        </div>

                        <div className="h-24 flex items-center justify-center">
                          <div
                            className={`w-20 h-20 rounded-full border-2 border-dashed flex flex-col items-center justify-center ${
                              mon.isUltimateMystery
                                ? 'bg-amber-400/10 border-amber-300/60 text-amber-300'
                                : 'bg-[#20E6F0]/10 border-[#20E6F0]/50 text-[#20E6F0]'
                            }`}
                          >
                            <HelpCircle className="w-8 h-8" />
                            <span className="font-mono-num text-[10px] font-black tracking-widest">
                              ???
                            </span>
                          </div>
                        </div>

                        <div className="space-y-1 text-center">
                          <div className="font-display text-sm font-black uppercase tracking-wide text-white">
                            {mon.display_name}
                          </div>
                          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                            {mon.mysterySubtitle}
                          </div>
                        </div>
                      </div>

                      <div className="pt-2 border-t border-slate-800/80">
                        {canRevealNow ? (
                          <button
                            type="button"
                            disabled={isClaimingKey?.(`mystery:${mon.requiredLevel}`)}
                            onClick={() => setActiveMysteryLevel(mon.requiredLevel)}
                            className="w-full min-h-[44px] sm:min-h-[34px] py-1.5 rounded-lg bg-[#20E6F0] hover:bg-cyan-300 disabled:opacity-60 text-slate-950 font-black text-[11px] uppercase tracking-wider cursor-pointer"
                          >
                            Reveal Mystery
                          </button>
                        ) : (
                          <span className="w-full inline-flex items-center justify-center gap-1 py-1.5 rounded-lg bg-slate-900/90 text-slate-400 text-[11px] font-bold">
                            <Lock className="w-3 h-3" /> LOCKED
                          </span>
                        )}
                      </div>
                    </div>
                  );
                }

                // CARD STATE 2 & 3: UNLOCKED vs ORDINARY LOCKED TARGET
                const rarityMeta = RARITY_TIER_META[mon.rarityTier] || RARITY_TIER_META.basic;
                const originMeta = mon.isOwned && mon.originSource ? getOriginBadgeMeta(mon.originSource) : null;
                return (
                  <div
                    key={mon.key}
                    className={`rounded-2xl border p-4 flex flex-col justify-between space-y-3 transition-all ${
                      mon.isOwned
                        ? mon.isShiny
                          ? 'animate-reward-reveal bg-amber-950/25 border-amber-400/60 shadow-[0_0_22px_rgba(250,204,21,0.16)]'
                          : 'animate-reward-reveal bg-[#070B14] border-slate-700/90 hover:border-[#20E6F0]/45'
                        : 'bg-[#070B14]/65 border-slate-800/75 opacity-80'
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-1 text-[10px] font-bold flex-wrap">
                        <span className="font-mono-num text-slate-400">
                          {mon.isFusion ? 'FUSION' : `#${mon.id}`}
                        </span>
                        <div className="flex items-center gap-1 flex-wrap justify-end">
                          {originMeta && (
                            <span
                              title={mon.obtainedFrom || originMeta.label}
                              className={`px-1.5 py-0.5 rounded border text-[9px] font-black uppercase tracking-wider ${originMeta.pillClass}`}
                            >
                              {originMeta.label}
                            </span>
                          )}
                          <span className={`px-2 py-0.5 rounded border uppercase tracking-wider ${rarityMeta.badgeClass}`}>
                            {mon.isOwned && mon.pokemonLevel
                              ? `LV.${mon.pokemonLevel}`
                              : `LV.${mon.requiredLevel || 1}`}
                          </span>
                        </div>
                      </div>

                      <div className="relative h-24 flex items-center justify-center">
                        {mon.isShiny && (
                          <span
                            title="Shiny Pokémon"
                            className="absolute top-0 right-1 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-amber-400/20 border border-amber-300/60 text-[9px] font-black text-amber-200"
                          >
                            <Sparkles className="w-2.5 h-2.5" /> SHINY
                          </span>
                        )}
                        <img
                          src={mon.official_artwork_url}
                          alt={mon.display_name}
                          loading="lazy"
                          decoding="async"
                          onError={(e) => {
                            const fallback = getSpriteFallbackUrl(mon.id);
                            if (e.currentTarget.src !== fallback) {
                              e.currentTarget.src = fallback;
                            }
                          }}
                          className={`w-20 h-20 object-contain transition-transform duration-200 ${
                            mon.isOwned ? 'hover:scale-105' : 'grayscale opacity-50'
                          }`}
                        />
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <div className="font-display text-base font-black text-white truncate">
                          {mon.display_name}
                        </div>
                        {mon.cp ? (
                          <span className="font-mono-num text-[10px] font-black text-amber-300 shrink-0">
                            CP {Number(mon.cp).toLocaleString()}
                          </span>
                        ) : mon.base_stat_total ? (
                          <span className="font-mono-num text-[10px] font-bold text-amber-300 shrink-0">
                            BST {mon.base_stat_total}
                          </span>
                        ) : null}
                      </div>
                      <PokemonTypes
                        primaryType={mon.primary_type}
                        secondaryType={mon.secondary_type}
                        size="xs"
                      />
                    </div>

                    <div className="flex items-center gap-2 pt-2 border-t border-slate-800/80">
                      {mon.isOwned ? (
                        mon.canEquipAvatar ? (
                          <button
                            type="button"
                            disabled={busyAction || mon.isEquipped}
                            onClick={() => equipAvatar(mon)}
                            className={`flex-1 py-1.5 rounded-lg text-[11px] font-black uppercase cursor-pointer transition-colors ${
                              mon.isEquipped
                                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 cursor-default'
                                : 'bg-amber-400 hover:bg-amber-300 text-slate-950'
                            }`}
                          >
                            {mon.isEquipped ? 'Equipped ✓' : 'Equip Avatar'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onNavigate?.('squad')}
                            className="flex-1 py-1.5 rounded-lg text-[11px] font-black uppercase bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/45 text-cyan-200 cursor-pointer transition-colors"
                          >
                            Open in Squad
                          </button>
                        )
                      ) : (
                        <span className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 rounded-lg bg-slate-900 text-slate-400 text-[11px] font-bold">
                          <Lock className="w-3 h-3" /> Unlocks Lv.{mon.requiredLevel}
                        </span>
                      )}
                      {onNavigate && mon.id && !mon.isFusion && (
                        <button
                          type="button"
                          onClick={() => onNavigate('detail', mon.id)}
                          title="Inspect Pokédex profile"
                          className="p-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-300 hover:text-white cursor-pointer"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: LEVEL 1-100 CONNECTED MILESTONE REWARD ROAD */}
      {activeTab === 'milestones' && (
        <MilestoneRewardRoad
          level={level}
          totalXp={totalXp}
          milestones={milestones}
          collection={collection}
          starterPending={starterPending}
          arceusUnlocked={arceusUnlocked}
          isClaimingKey={isClaimingKey}
          onOpenStarterModal={() => setStarterModalOpen(true)}
          onOpenMilestoneModal={(lvl) => setActiveMilestoneLevel(lvl)}
          onOpenMysteryModal={(lvl) => setActiveMysteryLevel(lvl)}
          onOpenUltimateModal={() => setArceusRevealOpen(true)}
        />
      )}

      {/* TAB 4: COLLECTIBLE MEDAL & GYM-BADGE TROPHY CASE */}
      {activeTab === 'achievements' && (
        <AchievementsTrophyCase achievements={achievements} />
      )}

      {/* TAB 5: IMMUTABLE XP & REWARD LEDGER */}
      {activeTab === 'history' && (
        <div className="rounded-2xl bg-[#0C121E]/95 border border-slate-800 p-5 space-y-3">
          <h2 className="font-display text-lg font-black text-white">XP &amp; Reward Ledger</h2>
          {recentLedger.length === 0 ? (
            <p className="text-xs text-slate-400">
              Complete matches, missions, or achievements to record verified XP grants here.
            </p>
          ) : (
            <div className="divide-y divide-slate-800/80">
              {recentLedger.map((entry) => (
                <div key={entry.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2.5">
                    <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-[10px] font-black uppercase text-cyan-300">
                      {entry.source_mode || entry.event_type}
                    </span>
                    <span className="text-slate-200 font-semibold">
                      Lv.{entry.level_before} → Lv.{entry.level_after}
                    </span>
                    {entry.metadata?.note && (
                      <span className="text-[11px] text-amber-300">({entry.metadata.note})</span>
                    )}
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono-num font-black text-amber-300">
                      +{entry.xp_amount} XP
                    </span>
                    <span className="text-[10px] text-slate-500">
                      {entry.created_at ? new Date(entry.created_at).toLocaleString() : ''}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
