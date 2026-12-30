import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Compass,
  Crown,
  Gift,
  Lock,
  Sparkles,
  X,
} from 'lucide-react';
import { MILESTONE_SCHEDULE } from '../../progression/progressionConfig.js';
import { getCumulativeXpForLevel } from '../../progression/xpEngine.js';
import { playSfx } from '../../lib/audioEngine.ts';
import MilestoneEmblem, {
  resolveMilestoneEmblemKind,
  type MilestoneEmblemKind,
} from './MilestoneEmblem.tsx';

type MilestoneStatus = 'claimed' | 'claimable' | 'next_up' | 'locked';
type FilterMode = 'all' | 'claimed' | 'upcoming';

interface MilestoneNode {
  sched: any;
  row: any;
  level: number;
  status: MilestoneStatus;
  emblemKind: MilestoneEmblemKind;
  artworkPokemonId: number | null;
  targetXp: number;
  xpRemaining: number;
  levelsAway: number;
  isUltimate: boolean;
}

interface MilestoneRewardRoadProps {
  level: number;
  totalXp: number;
  milestones: any[];
  collection: any[];
  starterPending: boolean;
  arceusUnlocked: boolean;
  isClaimingKey?: (key: string) => boolean;
  onOpenStarterModal: () => void;
  onOpenMilestoneModal: (milestoneLevel: number) => void;
  onOpenMysteryModal: (milestoneLevel: number) => void;
  onOpenUltimateModal?: () => void;
}

function getLockedTierBorderClass(sched: any): string {
  if (sched?.isUltimateMystery || Number(sched?.level) === 100) {
    return 'border-amber-300/70 shadow-[0_0_28px_rgba(250,204,21,0.28)] bg-gradient-to-br from-amber-500/18 via-fuchsia-500/14 to-cyan-500/18';
  }
  if (sched?.isMystery) {
    return Number(sched?.level) >= 75
      ? 'border-violet-400/40 bg-[#0B1224]/75 hover:border-violet-300/65'
      : 'border-amber-400/35 bg-[#0D1322]/75 hover:border-amber-300/60';
  }
  if (sched?.tier === 'rare' || sched?.tier === 'ultimate_form') {
    return 'border-fuchsia-400/40 bg-[#0D1224]/75 hover:border-fuchsia-300/65';
  }
  if (sched?.tier === 'mega_evolution' || sched?.tier === 'elite_legendary' || sched?.tier === 'pseudo_legendary') {
    return 'border-orange-400/40 bg-[#121120]/75 hover:border-amber-300/65';
  }
  if (sched?.kind === 'three_choice') {
    return 'border-cyan-400/35 bg-[#0A1424]/75 hover:border-cyan-300/60';
  }
  return 'border-white/15 bg-[#0A1224]/70 hover:border-cyan-400/45';
}

export default function MilestoneRewardRoad({
  level = 1,
  totalXp = 0,
  milestones = [],
  collection = [],
  starterPending = false,
  arceusUnlocked = false,
  isClaimingKey,
  onOpenStarterModal,
  onOpenMilestoneModal,
  onOpenMysteryModal,
  onOpenUltimateModal,
}: MilestoneRewardRoadProps) {
  const [filterMode, setFilterMode] = useState<FilterMode>('all');
  const [inspectedNode, setInspectedNode] = useState<MilestoneNode | null>(null);
  const currentAnchorRef = useRef<HTMLDivElement | null>(null);

  const ownedIdSet = useMemo(
    () => new Set((collection || []).map((c: any) => Number(c?.pokemon_id ?? c?.id ?? 0))),
    [collection]
  );

  const rowByLevel = useMemo(() => {
    const map = new Map<number, any>();
    (milestones || []).forEach((m: any) => {
      map.set(Number(m.milestone_level), m);
    });
    return map;
  }, [milestones]);

  const nodes: MilestoneNode[] = useMemo(() => {
    let foundNextUp = false;

    return MILESTONE_SCHEDULE.map((sched: any) => {
      const mLvl = Number(sched.level);
      const row = rowByLevel.get(mLvl) || null;
      const directPokemonId =
        sched.kind === 'direct_collection' && Array.isArray(sched.fallbackIds) && sched.fallbackIds.length > 0
          ? Number(sched.fallbackIds[0])
          : null;

      const isClaimed =
        row?.status === 'claimed' ||
        (mLvl === 1 && !starterPending) ||
        (sched.kind === 'direct_collection' && (level >= mLvl || (directPokemonId !== null && ownedIdSet.has(directPokemonId)))) ||
        (mLvl === 100 && arceusUnlocked);

      const isClaimable =
        !isClaimed &&
        ((mLvl === 1 && starterPending) ||
          row?.status === 'pending' ||
          (Boolean(sched.isMystery) && !sched.isUltimateMystery && level >= mLvl));

      let status: MilestoneStatus = 'locked';
      if (isClaimed) {
        status = 'claimed';
      } else if (isClaimable) {
        status = 'claimable';
      } else if (!foundNextUp && mLvl > level) {
        status = 'next_up';
        foundNextUp = true;
      }

      const emblemKind = resolveMilestoneEmblemKind(sched);
      const targetXp = getCumulativeXpForLevel(mLvl);
      const xpRemaining = Math.max(0, targetXp - Number(totalXp || 0));
      const levelsAway = Math.max(0, mLvl - Number(level || 1));

      // Respect strict no-spoiler guardrail for mystery nodes!
      let artworkPokemonId: number | null = null;
      if (!sched.isMystery) {
        if (row?.selected_pokemon_id) {
          artworkPokemonId = Number(row.selected_pokemon_id);
        } else if (directPokemonId && (isClaimed || isClaimable)) {
          artworkPokemonId = directPokemonId;
        }
      }

      return {
        sched,
        row,
        level: mLvl,
        status,
        emblemKind,
        artworkPokemonId,
        targetXp,
        xpRemaining,
        levelsAway,
        isUltimate: Boolean(sched.isUltimateMystery || mLvl === 100),
      };
    });
  }, [rowByLevel, starterPending, level, totalXp, ownedIdSet, arceusUnlocked]);

  // Spotlight target: first claimable unclaimed milestone, otherwise first next_up locked milestone
  const spotlightNode = useMemo(() => {
    const firstClaimable = nodes.find((n) => n.status === 'claimable');
    if (firstClaimable) return firstClaimable;
    const firstNext = nodes.find((n) => n.status === 'next_up' || n.status === 'locked');
    return firstNext || null;
  }, [nodes]);

  const allRoadComplete = useMemo(
    () => nodes.length > 0 && nodes.every((n) => n.status === 'claimed'),
    [nodes]
  );

  const counts = useMemo(() => {
    const claimed = nodes.filter((n) => n.status === 'claimed').length;
    const upcoming = nodes.length - claimed;
    return { all: nodes.length, claimed, upcoming };
  }, [nodes]);

  const filteredNodes = useMemo(() => {
    if (filterMode === 'claimed') return nodes.filter((n) => n.status === 'claimed');
    if (filterMode === 'upcoming') return nodes.filter((n) => n.status !== 'claimed');
    return nodes;
  }, [nodes, filterMode]);

  // Close inspection modal cleanly on Escape
  useEffect(() => {
    if (!inspectedNode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        playSfx('sfx-popup-close');
        setInspectedNode(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [inspectedNode]);

  const triggerClaimForNode = (node: MilestoneNode) => {
    if (node.level === 1) {
      onOpenStarterModal();
    } else if (node.isUltimate && onOpenUltimateModal) {
      onOpenUltimateModal();
    } else if (node.sched?.isMystery) {
      onOpenMysteryModal(node.level);
    } else {
      onOpenMilestoneModal(node.level);
    }
  };

  const handleOpenInspect = (node: MilestoneNode) => {
    playSfx('sfx-char-pick');
    setInspectedNode(node);
  };

  const handleCloseInspect = () => {
    playSfx('sfx-popup-close');
    setInspectedNode(null);
  };

  const handleFilterChange = (next: FilterMode) => {
    if (next === filterMode) return;
    playSfx('sfx-ui-select');
    setFilterMode(next);
  };

  const handleJumpToCurrent = () => {
    playSfx('sfx-ui-select');
    if (filterMode !== 'all') setFilterMode('all');
    window.requestAnimationFrame(() => {
      currentAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  };

  const spotlightPct = useMemo(() => {
    if (!spotlightNode) return 100;
    if (spotlightNode.status === 'claimable') return 100;
    if (spotlightNode.targetXp <= 0) return 100;
    return Math.min(100, Math.max(0, Math.round((Number(totalXp || 0) / spotlightNode.targetXp) * 100)));
  }, [spotlightNode, totalXp]);

  // Determine Spotlight visual artwork (silhouette if upcoming named encounter/pokemon; vivid if claimable; sealed emblem if mystery)
  const spotlightArtworkId = useMemo(() => {
    if (!spotlightNode || spotlightNode.sched?.isMystery) return null;
    if (spotlightNode.artworkPokemonId) return spotlightNode.artworkPokemonId;
    if (Array.isArray(spotlightNode.row?.option_pokemon_ids) && spotlightNode.row.option_pokemon_ids.length > 0) {
      return Number(spotlightNode.row.option_pokemon_ids[0]);
    }
    if (Array.isArray(spotlightNode.sched?.fallbackIds) && spotlightNode.sched.fallbackIds.length > 0) {
      return Number(spotlightNode.sched.fallbackIds[0]);
    }
    return null;
  }, [spotlightNode]);

  return (
    <div
      data-testid="milestone-reward-road"
      className="relative rounded-3xl p-[1px] bg-gradient-to-br from-cyan-400/50 via-white/15 to-amber-400/55 shadow-[0_18px_50px_rgba(0,0,0,0.48)]"
    >
      <div className="rounded-[calc(1.5rem-1px)] bg-[rgba(10,18,38,0.62)] backdrop-blur-xl p-4 sm:p-6 space-y-5 overflow-x-hidden">
        {/* PART 2: NEXT MILESTONE HERO SPOTLIGHT CARD */}
        {allRoadComplete ? (
          <div
            data-testid="milestone-spotlight-complete"
            className="relative overflow-hidden rounded-2xl border border-amber-300/65 bg-gradient-to-r from-amber-500/20 via-cyan-500/15 to-fuchsia-500/20 p-5 sm:p-6 flex flex-col sm:flex-row items-center justify-between gap-4 shadow-[0_0_40px_rgba(250,204,21,0.22)]"
          >
            <div className="flex items-center gap-4">
              <MilestoneEmblem emblemKind="ultimate_chest" size="lg" />
              <div className="space-y-1">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-400/25 border border-amber-300/65 text-[10px] font-black uppercase tracking-widest text-amber-200">
                  <Crown className="w-3.5 h-3.5" /> ROAD COMPLETE • LV. 100 CHAMPION
                </span>
                <h2 className="font-display text-xl sm:text-2xl font-black text-white">
                  All Level 1–100 Trainer Milestones Mastered!
                </h2>
                <p className="text-xs text-slate-200">
                  Every signature partner, encounter, and mystery vault across the entire road is claimed.
                </p>
              </div>
            </div>
          </div>
        ) : spotlightNode ? (
          <div
            data-testid="milestone-spotlight-card"
            className={`relative overflow-hidden rounded-2xl border p-4 sm:p-5 flex flex-col md:flex-row items-center gap-5 transition-colors ${
              spotlightNode.status === 'claimable'
                ? 'border-amber-300/75 bg-gradient-to-r from-emerald-950/55 via-[#0d192f]/80 to-amber-950/45 shadow-[0_0_36px_rgba(250,204,21,0.22)]'
                : 'border-cyan-400/45 bg-gradient-to-r from-[#0a1b33]/85 via-[#0d172c]/78 to-[#1a1829]/75 shadow-[0_0_32px_rgba(34,211,238,0.16)]'
            }`}
          >
            {/* Left: Glowing Holographic Energy Orb */}
            <div className="relative w-28 h-28 sm:w-32 sm:h-32 shrink-0 flex items-center justify-center">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 rounded-full border-2 border-cyan-300/60 bg-gradient-to-br from-cyan-400/25 via-sky-500/10 to-amber-300/25 shadow-[0_0_34px_rgba(34,211,238,0.35)]"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -inset-1.5 rounded-full border border-dashed border-amber-300/60 animate-spin motion-reduce:animate-none"
                style={{ animationDuration: '22s' }}
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-2 rounded-full border border-cyan-200/35"
              />
              <MilestoneEmblem
                emblemKind={spotlightNode.emblemKind}
                size="xl"
                artworkPokemonId={spotlightArtworkId}
                artworkAlt={spotlightNode.sched.title}
                silhouette={Boolean(spotlightArtworkId && spotlightNode.status !== 'claimable')}
              />
            </div>

            {/* Right: Spotlight Details + Real Progress Bar + Action */}
            <div className="flex-1 min-w-0 w-full space-y-2.5 text-center md:text-left">
              <div className="flex flex-wrap items-center justify-center md:justify-between gap-2">
                <div className="flex flex-wrap items-center justify-center md:justify-start gap-2">
                  {spotlightNode.status === 'claimable' ? (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-gradient-to-r from-emerald-400/25 to-amber-400/25 border border-amber-300/70 text-[10px] font-black uppercase tracking-widest text-amber-200 animate-pulse motion-reduce:animate-none">
                      <Sparkles className="w-3.5 h-3.5 text-amber-300" /> READY TO CLAIM!
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-cyan-500/15 border border-cyan-400/45 text-[10px] font-black uppercase tracking-widest text-cyan-200">
                      NEXT MILESTONE • LV. {spotlightNode.level}
                    </span>
                  )}

                  <span className="px-2.5 py-1 rounded-full bg-[#070b14]/75 border border-white/15 font-mono-num text-[11px] font-bold text-slate-200">
                    {spotlightNode.status === 'claimable'
                      ? `LV. ${spotlightNode.level} UNLOCKED`
                      : `${Number(totalXp || 0).toLocaleString()} / ${spotlightNode.targetXp.toLocaleString()} XP • ${spotlightNode.xpRemaining.toLocaleString()} XP to unlock`}
                  </span>
                </div>

                {spotlightNode.status === 'claimable' ? (
                  <button
                    type="button"
                    data-testid="spotlight-claim-btn"
                    disabled={isClaimingKey?.(`milestone:${spotlightNode.level}`)}
                    onClick={() => triggerClaimForNode(spotlightNode)}
                    className="min-h-[44px] px-5 py-2 rounded-xl bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-400 hover:brightness-110 disabled:opacity-60 text-slate-950 font-black text-xs uppercase tracking-wider inline-flex items-center gap-1.5 shadow-[0_0_24px_rgba(250,204,21,0.45)] cursor-pointer transition-transform active:scale-95"
                  >
                    <Gift className="w-4 h-4" />
                    {spotlightNode.sched.isMystery ? 'REVEAL REWARD' : 'CLAIM REWARD'}
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900/75 border border-white/15 text-[11px] font-black uppercase tracking-wider text-slate-300">
                    <Lock className="w-3.5 h-3.5 text-amber-300/80" />
                    LOCKED • {spotlightNode.levelsAway} {spotlightNode.levelsAway === 1 ? 'LVL' : 'LVLS'} AWAY
                  </span>
                )}
              </div>

              <div>
                <h2 className="font-display text-xl sm:text-2xl font-black text-white tracking-tight">
                  {spotlightNode.sched.title}
                </h2>
                <p className="text-xs sm:text-sm text-slate-300 mt-0.5">
                  {spotlightNode.sched.description}
                </p>
              </div>

              {/* Smooth Glowing Cyan-to-Gold Progress Bar */}
              <div className="space-y-1">
                <div className="h-3 rounded-full bg-[#070b14]/90 border border-white/15 overflow-hidden p-0.5">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-teal-300 to-amber-300 shadow-[0_0_16px_rgba(34,211,238,0.55)] transition-all duration-500"
                    style={{ width: `${spotlightPct}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[10px] font-mono-num font-bold text-slate-400">
                  <span>ROAD PROGRESS: {counts.claimed} / {counts.all} MILESTONES</span>
                  <span className="text-cyan-300">{spotlightPct}% TO LV. {spotlightNode.level}</span>
                </div>
              </div>
            </div>
          </div>
        ) : null}

        {/* ROAD HEADER + FILTER STRIP + JUMP TO CURRENT */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div>
            <h3 className="font-display text-base sm:text-lg font-black text-white flex items-center gap-2">
              Level 1–100 Trainer Milestone Reward Road
            </h3>
            <p className="text-[11px] text-slate-400">
              Click any milestone node to inspect rewards, XP requirements, or claim unlocked encounters.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'all', label: `All (${counts.all})` },
                { id: 'claimed', label: `Claimed (${counts.claimed})` },
                { id: 'upcoming', label: `Upcoming (${counts.upcoming})` },
              ] as const
            ).map((pill) => {
              const active = filterMode === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => handleFilterChange(pill.id)}
                  className={`min-h-[44px] sm:min-h-[34px] px-3 py-1.5 rounded-xl border text-[11px] font-black uppercase tracking-wider cursor-pointer transition-colors ${
                    active
                      ? 'bg-gradient-to-r from-cyan-400/25 to-amber-400/20 border-cyan-300/70 text-white shadow-[0_0_14px_rgba(34,211,238,0.2)]'
                      : 'bg-[#070b14]/70 border-white/15 text-slate-300 hover:border-cyan-400/45 hover:text-white'
                  }`}
                >
                  {pill.label}
                </button>
              );
            })}

            <button
              type="button"
              onClick={handleJumpToCurrent}
              className="min-h-[44px] sm:min-h-[34px] px-3 py-1.5 rounded-xl bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/45 text-amber-200 text-[11px] font-black uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Compass className="w-3.5 h-3.5" />
              Jump to Lv. {level}
            </button>
          </div>
        </div>

        {/* PART 3B: CONNECTED REWARD ROAD */}
        {filteredNodes.length === 0 ? (
          <div className="rounded-2xl bg-[#070b14]/65 border border-white/10 p-8 text-center text-xs text-slate-300">
            No milestones match this filter yet.
          </div>
        ) : (
          <div
            data-testid="milestone-road-grid"
            className="relative flex flex-col gap-3 sm:grid sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5 sm:gap-4"
          >
            {filteredNodes.map((node, idx) => {
              const nextNode = filteredNodes[idx + 1] || null;
              const isSpotlightAnchor = spotlightNode?.level === node.level;
              const isClaimed = node.status === 'claimed';
              const isClaimable = node.status === 'claimable';
              const isNextUp = node.status === 'next_up';

              // Connector line color bridging this node -> nextNode
              const connectorTone =
                isClaimed && nextNode?.status === 'claimed'
                  ? 'from-emerald-400 to-cyan-400 shadow-[0_0_10px_rgba(34,211,238,0.65)]'
                  : isClaimed && (nextNode?.status === 'next_up' || nextNode?.status === 'claimable')
                    ? 'from-cyan-400 via-amber-300 to-yellow-300 animate-pulse motion-reduce:animate-none shadow-[0_0_12px_rgba(250,204,21,0.65)]'
                    : isClaimable
                      ? 'from-amber-400 to-cyan-400/60'
                      : 'from-slate-600/55 to-slate-700/45';

              const cardSurface = isClaimed
                ? 'border-emerald-400/50 bg-gradient-to-b from-emerald-950/35 via-[#0b182a]/80 to-[#091222]/85 hover:border-emerald-300/75 shadow-[0_8px_24px_rgba(16,185,129,0.14)]'
                : isClaimable
                  ? 'border-amber-300/85 bg-gradient-to-b from-amber-500/20 via-[#121a30]/85 to-[#0b1224]/90 shadow-[0_0_28px_rgba(250,204,21,0.28)] ring-1 ring-amber-300/50'
                  : isNextUp
                    ? 'border-cyan-300/80 bg-gradient-to-b from-cyan-500/18 via-[#0d192f]/85 to-[#0b1224]/90 shadow-[0_0_26px_rgba(34,211,238,0.24)] ring-1 ring-cyan-300/40'
                    : getLockedTierBorderClass(node.sched);

              return (
                <div
                  key={node.level}
                  ref={isSpotlightAnchor ? currentAnchorRef : undefined}
                  className="relative flex items-stretch gap-3 sm:block"
                >
                  {/* Mobile Vertical Connected Timeline Rail (<640px) */}
                  <div className="flex flex-col items-center sm:hidden shrink-0 pt-5">
                    <span
                      className={`w-3.5 h-3.5 rounded-full border-2 ${
                        isClaimed
                          ? 'bg-emerald-400 border-cyan-200 shadow-[0_0_10px_rgba(52,211,153,0.8)]'
                          : isClaimable
                            ? 'bg-amber-300 border-white shadow-[0_0_12px_rgba(250,204,21,0.9)]'
                            : isNextUp
                              ? 'bg-cyan-300 border-amber-200 shadow-[0_0_10px_rgba(34,211,238,0.85)]'
                              : 'bg-slate-800 border-slate-500'
                      }`}
                    />
                    {nextNode && (
                      <span
                        aria-hidden="true"
                        className={`w-0.5 flex-1 mt-1 rounded-full bg-gradient-to-b ${connectorTone}`}
                      />
                    )}
                  </div>

                  {/* Desktop Horizontal Connector Pipe bridging to the next card */}
                  {nextNode && (
                    <span
                      aria-hidden="true"
                      className={`hidden sm:block pointer-events-none absolute top-1/2 -right-4 w-4 h-[3px] -translate-y-1/2 z-0 rounded-full bg-gradient-to-r ${connectorTone}`}
                    />
                  )}

                  {/* Milestone Road Node Card */}
                  <div
                    role="button"
                    tabIndex={0}
                    data-testid={`milestone-node-${node.level}`}
                    onClick={() => handleOpenInspect(node)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleOpenInspect(node);
                      }
                    }}
                    className={`relative z-10 flex-1 rounded-2xl border p-3.5 sm:p-4 flex flex-row sm:flex-col items-center sm:justify-between gap-3 text-left sm:text-center cursor-pointer transition-transform duration-200 hover:-translate-y-0.5 focus:outline-none focus:ring-2 focus:ring-cyan-300/80 ${cardSurface}`}
                  >
                    {/* Top-right Lock / Ultimate Badge */}
                    {node.status === 'locked' && (
                      <span
                        aria-label="Locked"
                        className="absolute top-2.5 right-2.5 w-6 h-6 rounded-lg bg-[#070b14]/80 border border-white/15 flex items-center justify-center text-slate-400"
                      >
                        <Lock className="w-3 h-3" />
                      </span>
                    )}

                    {/* Emblem / Official Artwork */}
                    <div className="relative flex items-center justify-center shrink-0 sm:pt-1">
                      <MilestoneEmblem
                        emblemKind={node.emblemKind}
                        size={node.isUltimate ? 'lg' : 'md'}
                        locked={node.status === 'locked'}
                        artworkPokemonId={node.artworkPokemonId}
                        artworkAlt={node.sched.title}
                      />
                    </div>

                    {/* Level Badge + Title */}
                    <div className="min-w-0 flex-1 sm:flex-initial space-y-1">
                      <div className="flex items-center sm:justify-center gap-1.5 flex-wrap">
                        <span
                          className={`px-2 py-0.5 rounded-md font-mono-num text-[10px] font-black uppercase border ${
                            node.isUltimate
                              ? 'bg-gradient-to-r from-amber-400/30 to-fuchsia-400/30 border-amber-300/75 text-yellow-100'
                              : isClaimed
                                ? 'bg-emerald-500/20 border-emerald-400/45 text-emerald-200'
                                : isClaimable
                                  ? 'bg-amber-400/25 border-amber-300/70 text-amber-200'
                                  : isNextUp
                                    ? 'bg-cyan-500/20 border-cyan-300/60 text-cyan-200'
                                    : 'bg-slate-900/85 border-slate-700 text-amber-300/90'
                          }`}
                        >
                          LV. {node.level}
                        </span>
                        {node.isUltimate && (
                          <span className="px-2 py-0.5 rounded-full bg-gradient-to-r from-amber-400 to-yellow-300 text-slate-950 text-[9px] font-black uppercase tracking-wider">
                            FINAL ULTIMATE REWARD
                          </span>
                        )}
                      </div>

                      <div className="font-display text-xs sm:text-[13px] font-black text-white leading-snug line-clamp-2">
                        {node.sched.title}
                      </div>
                    </div>

                    {/* Bottom Status Pill / Action Button */}
                    <div className="shrink-0 sm:w-full sm:pt-1 flex justify-end sm:justify-center">
                      {isClaimed ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 text-[10px] font-black uppercase tracking-wider">
                          <CheckCircle2 className="w-3.5 h-3.5" /> CLAIMED
                        </span>
                      ) : isClaimable ? (
                        <button
                          type="button"
                          disabled={isClaimingKey?.(`milestone:${node.level}`)}
                          onClick={(e) => {
                            e.stopPropagation();
                            triggerClaimForNode(node);
                          }}
                          className="min-h-[44px] sm:min-h-[32px] px-3.5 py-1 rounded-xl bg-gradient-to-r from-amber-400 to-yellow-300 hover:brightness-110 disabled:opacity-60 text-slate-950 font-black text-[11px] uppercase tracking-wider shadow-[0_0_16px_rgba(250,204,21,0.45)] cursor-pointer transition-transform active:scale-95"
                        >
                          {node.sched.isMystery ? 'REVEAL' : 'CLAIM'}
                        </button>
                      ) : isNextUp ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cyan-500/20 border border-cyan-300/55 text-cyan-200 font-mono-num text-[10px] font-black uppercase">
                          {node.xpRemaining.toLocaleString()} XP LEFT
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#070b14]/75 border border-white/10 text-slate-400 font-mono-num text-[10px] font-bold">
                          Lv. {node.level}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* PART 3D: INTERACTIVE MILESTONE INSPECTION / CLAIM MODAL */}
      {inspectedNode && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="milestone-inspect-title"
          onClick={handleCloseInspect}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl p-[1px] bg-gradient-to-br from-cyan-400/60 via-white/20 to-amber-400/60 shadow-[0_24px_70px_rgba(0,0,0,0.75)]"
          >
            <div className="rounded-[calc(1.5rem-1px)] bg-[#0b1326]/95 backdrop-blur-xl p-6 space-y-5 relative text-center">
              <button
                type="button"
                onClick={handleCloseInspect}
                aria-label="Close milestone inspection modal"
                className="absolute top-4 right-4 min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl bg-slate-900/85 border border-white/15 text-slate-300 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>

              <div className="flex flex-col items-center gap-3 pt-2">
                <span className="px-3 py-1 rounded-full bg-cyan-500/15 border border-cyan-300/45 font-mono-num text-[11px] font-black uppercase tracking-widest text-cyan-200">
                  MILESTONE • LV. {inspectedNode.level}
                </span>

                <div className="w-28 h-28 rounded-full bg-gradient-to-br from-cyan-400/18 via-slate-900/60 to-amber-400/20 border border-white/20 flex items-center justify-center shadow-[0_0_32px_rgba(34,211,238,0.22)]">
                  <MilestoneEmblem
                    emblemKind={inspectedNode.emblemKind}
                    size="xl"
                    locked={inspectedNode.status === 'locked'}
                    artworkPokemonId={inspectedNode.artworkPokemonId}
                    artworkAlt={inspectedNode.sched.title}
                  />
                </div>

                <h3 id="milestone-inspect-title" className="font-display text-xl font-black text-white">
                  {inspectedNode.sched.title}
                </h3>
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                  {inspectedNode.sched.description}
                </p>
              </div>

              {/* XP & Status Box */}
              <div className="rounded-2xl bg-[#070b14]/80 border border-white/12 p-3.5 space-y-2 text-xs">
                <div className="flex items-center justify-between font-bold">
                  <span className="text-slate-400">Status</span>
                  <span
                    className={
                      inspectedNode.status === 'claimed'
                        ? 'text-emerald-300 uppercase'
                        : inspectedNode.status === 'claimable'
                          ? 'text-amber-300 uppercase'
                          : 'text-cyan-200 uppercase'
                    }
                  >
                    {inspectedNode.status === 'claimed'
                      ? 'Claimed ✓'
                      : inspectedNode.status === 'claimable'
                        ? 'Ready to Claim!'
                        : `Unlocks at Lv. ${inspectedNode.level}`}
                  </span>
                </div>
                <div className="flex items-center justify-between font-mono-num">
                  <span className="text-slate-400">XP Requirement</span>
                  <span className="text-slate-100 font-bold">
                    {Number(totalXp || 0).toLocaleString()} / {inspectedNode.targetXp.toLocaleString()} XP
                  </span>
                </div>
                {inspectedNode.xpRemaining > 0 && inspectedNode.status !== 'claimed' && (
                  <div className="text-[11px] text-amber-300 font-mono-num font-bold">
                    {inspectedNode.xpRemaining.toLocaleString()} XP remaining ({inspectedNode.levelsAway}{' '}
                    {inspectedNode.levelsAway === 1 ? 'level' : 'levels'} away)
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2.5">
                {inspectedNode.status === 'claimable' && (
                  <button
                    type="button"
                    disabled={isClaimingKey?.(`milestone:${inspectedNode.level}`)}
                    onClick={() => {
                      const target = inspectedNode;
                      setInspectedNode(null);
                      triggerClaimForNode(target);
                    }}
                    className="min-h-[44px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-400 to-yellow-300 hover:brightness-110 text-slate-950 font-black text-xs uppercase tracking-wider inline-flex items-center gap-1.5 shadow-[0_0_20px_rgba(250,204,21,0.4)] cursor-pointer"
                  >
                    <Gift className="w-4 h-4" />
                    {inspectedNode.sched.isMystery ? 'Reveal Reward' : 'Claim Reward'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleCloseInspect}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-white/15 text-slate-200 font-bold text-xs uppercase tracking-wider cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
