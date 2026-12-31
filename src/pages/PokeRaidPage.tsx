import React, { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Bot,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Crown,
  Flame,
  History,
  KeyRound,
  Loader2,
  Play,
  Search,
  Shield,
  Sparkles,
  Swords,
  Trophy,
  Users,
  X,
  Zap,
} from 'lucide-react';
import AudioControls from '../components/AudioControls.tsx';
import PrimaryActionDock from '../components/ui/PrimaryActionDock.tsx';
import RaidBackdrop from '../components/raid/RaidBackdrop.tsx';
import RaidResultsView from '../components/raid/RaidResultsView.tsx';
import { useAuth } from '../hooks/useAuth.jsx';
import { usePokemonStorage } from '../hooks/usePokemonStorage.jsx';
import { computeBattleCrossModeRewards } from '../utils/crossModeEconomy.js';
import { useRaidRoom, type RaidBroadcastEventName } from '../hooks/useRaidRoom.ts';
import {
  enterBattleMode,
  exitBattleMode,
  playSfx,
} from '../lib/audioEngine.ts';
import {
  ALL_18_TYPES,
  getBossWeaknessesAndResistances,
  getPlayableRaidBosses,
  getRaidBoss,
  getRaidScalingForMode,
  isCounterPokemonForBoss,
  RAID_ARENA_THEMES,
  RAID_BOSSES,
  RAID_TIER_META,
  type RaidArenaThemeId,
  type RaidScaleMode,
  type RaidTierNumber,
} from '../data/raidBosses.ts';
import {
  computeStreakBonusPct,
  getDailyFeaturedBossIds,
  getTimeUntilUtcReset,
  isBossDailyFeatured,
  type DailyRaidTier,
} from '../data/dailyRaidBoard.ts';
import {
  buildCpuCompanionSlots,
  type RaidCpuSlotConfig,
} from '../components/raid/raidAiCompanion.ts';
import {
  buildRaidSquadSnapshotFromOwned,
  completeRaidBattleRpc,
  createRaidRoom,
  createSoloPracticeSession,
  fetchRaidHistoryAndStreak,
  joinRaidRoomByCode,
  persistLocalOrPracticeRaidGrant,
  persistRaidDefeatConsolation,
  setRaidParticipantReady,
  startRaidBattleRpc,
  updateRaidLobbySettings,
  updateRaidParticipantSquad,
  type RaidHistoryEntry,
  type RaidParticipantRecord,
  type RaidRoomRecord,
  type RaidStreakStats,
} from '../services/raidService.ts';
import { getOriginBadgeMeta, getSpriteFallbackUrl } from '../utils/unifiedCollection.js';
import type { RaidBattleCompletionPayload } from '../components/raid/RaidBattleScene.tsx';

// Lazy-load Three.js RaidBattleScene strictly when battle begins (keeps Three.js off Homepage & Lobby!)
const RaidBattleScene = lazy(() => import('../components/raid/RaidBattleScene.tsx'));

interface PokeRaidPageProps {
  param?: string | null;
  typeMatrix?: any;
  onNavigate?: (route: string, param?: any) => void;
}

function parseRaidParam(param?: string | null): {
  subView: 'landing' | 'lobby' | 'battle' | 'results';
  roomKey: string | null;
} {
  const raw = String(param || '').trim().replace(/^\/+|\/+$/g, '');
  if (!raw) return { subView: 'landing', roomKey: null };
  const parts = raw.split('/').filter(Boolean);
  if (parts[0] === 'lobby' && parts[1]) return { subView: 'lobby', roomKey: parts[1] };
  if (parts[0] === 'battle' && parts[1]) return { subView: 'battle', roomKey: parts[1] };
  if (parts[0] === 'results' && parts[1]) return { subView: 'results', roomKey: parts[1] };
  return { subView: 'lobby', roomKey: parts[0] };
}

export default function PokeRaidPage({
  param = null,
  typeMatrix = null,
  onNavigate,
}: PokeRaidPageProps) {
  const { user, profile, activeTrainer, isRegistered } = useAuth();
  const { caughtList, refreshStorage, grantCrossModeReward } = usePokemonStorage();

  const currentUserId = user?.id || activeTrainer?.id || 'guest-raid-trainer';
  const displayName =
    profile?.display_name ||
    profile?.username ||
    activeTrainer?.displayName ||
    'Trainer';

  const parsed = useMemo(() => parseRaidParam(param), [param]);

  // Keep BGM suppressed across all /raid/* routes
  useEffect(() => {
    enterBattleMode('pokeraid:page');
    return () => exitBattleMode('pokeraid:page');
  }, []);

  // Selected 3-Pokémon Raid Squad IDs from unified PokéBox Storage
  const [selectedOwnedIds, setSelectedOwnedIds] = useState<string[]>(() =>
    (caughtList || []).slice(0, 3).map((p: any) => String(p.id))
  );
  const [squadSearch, setSquadSearch] = useState('');
  const [bestCountersFirst, setBestCountersFirst] = useState(true);
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [selectedBossId, setSelectedBossId] = useState<string>('solgaleo');
  const [tierFilter, setTierFilter] = useState<'all' | RaidTierNumber>('all');
  const [bossSearch, setBossSearch] = useState<string>('');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [bossPage, setBossPage] = useState<number>(1);
  const [showAllBosses, setShowAllBosses] = useState<boolean>(false);
  const [scaleMode, setScaleMode] = useState<RaidScaleMode>('auto');
  const [selectedTheme, setSelectedTheme] = useState<RaidArenaThemeId>('grass');
  const [aiTargetSize, setAiTargetSize] = useState<number>(4);
  const [utcResetClock, setUtcResetClock] = useState(() => getTimeUntilUtcReset().formatted);
  const [raidHistory, setRaidHistory] = useState<RaidHistoryEntry[]>([]);
  const [raidStreak, setRaidStreak] = useState<RaidStreakStats>({
    current_streak: 0,
    best_streak: 0,
    last_clear_utc_date: null,
    total_clears: 0,
    total_shield_breaks: 0,
    total_revives: 0,
    total_perfect_dodges: 0,
    tier6_clears: 0,
    fastest_clear_ms: null,
  });
  const [historyOpen, setHistoryOpen] = useState(false);
  const [teammateFxMode, setTeammateFxMode] = useState<'soft' | 'full'>('soft');
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Solo Practice local state (explicitly labeled, zero DB writes, zero rewards)
  const [practiceSession, setPracticeSession] = useState<{
    room: RaidRoomRecord;
    participants: RaidParticipantRecord[];
    view: 'battle' | 'results';
    outcome?: 'victory' | 'defeat';
  } | null>(null);

  // Ensure initial squad selection populates once caughtList hydrates
  useEffect(() => {
    if (selectedOwnedIds.length === 0 && Array.isArray(caughtList) && caughtList.length > 0) {
      setSelectedOwnedIds(caughtList.slice(0, 3).map((p: any) => String(p.id)));
    }
  }, [caughtList, selectedOwnedIds.length]);

  const selectedOwnedEntries = useMemo(() => {
    const byId = new Map((caughtList || []).map((p: any) => [String(p.id), p]));
    return selectedOwnedIds.map((id) => byId.get(id)).filter(Boolean);
  }, [caughtList, selectedOwnedIds]);

  const selectedRaidSquad = useMemo(
    () => buildRaidSquadSnapshotFromOwned(selectedOwnedEntries),
    [selectedOwnedEntries]
  );

  // Broadcast relay ref so RaidBattleScene receives live combat broadcasts cleanly
  const battleBroadcastHandlerRef = useRef<
    ((event: RaidBroadcastEventName, payload: any) => void) | null
  >(null);

  const handleRoomBroadcast = useCallback((event: RaidBroadcastEventName, payload: any) => {
    battleBroadcastHandlerRef.current?.(event, payload);
  }, []);

  const registerBroadcastHandler = useCallback(
    (fn: ((event: RaidBroadcastEventName, payload: any) => void) | null) => {
      battleBroadcastHandlerRef.current = fn;
    },
    []
  );

  const activeRaidId = practiceSession ? null : parsed.roomKey;
  const {
    room,
    setRoom,
    participants,
    setParticipants,
    onlineUserIdSet,
    connectionState,
    loading: roomLoading,
    error: roomError,
    isEffectiveAuthority,
    sendBroadcast,
    updateLobbyPresenceReady,
    syncSnapshot,
  } = useRaidRoom({
    raidId: activeRaidId,
    userId: currentUserId,
    displayName,
    isPractice: Boolean(practiceSession),
    onBroadcastEvent: handleRoomBroadcast,
  });

  // Live UTC midnight countdown (1s interval outside rAF)
  useEffect(() => {
    const id = window.setInterval(() => {
      setUtcResetClock(getTimeUntilUtcReset().formatted);
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  // Load confirmed Raid History & Daily Streak from Supabase
  useEffect(() => {
    let active = true;
    if (!isRegistered || !user?.id) return undefined;
    void fetchRaidHistoryAndStreak(user.id).then((res) => {
      if (!active) return;
      setRaidStreak(res.streak);
      setRaidHistory(res.history);
    });
    return () => {
      active = false;
    };
  }, [isRegistered, user?.id, parsed.subView]);

  const dailyFeaturedIds = useMemo(() => getDailyFeaturedBossIds(), []);
  const streakBonusPct = useMemo(
    () => computeStreakBonusPct(raidStreak.current_streak),
    [raidStreak.current_streak]
  );

  const activeBossId = room?.boss_id || selectedBossId;
  const activeScaleMode: RaidScaleMode = room?.scale_mode || scaleMode;
  const boss = useMemo(() => getRaidBoss(activeBossId), [activeBossId]);
  const aiSlots: RaidCpuSlotConfig[] = useMemo(() => {
    if (!room?.ai_fill_enabled) return [];
    return Array.isArray(room.ai_slots_json) ? (room.ai_slots_json as RaidCpuSlotConfig[]) : [];
  }, [room?.ai_fill_enabled, room?.ai_slots_json]);
  const livePartyCount = Math.max(2, Math.min(6, participants.length + aiSlots.length || 2));
  const liveScaling = useMemo(
    () => getRaidScalingForMode(livePartyCount, boss.baseTier, activeScaleMode),
    [livePartyCount, boss.baseTier, activeScaleMode]
  );
  const bossMatchup = useMemo(
    () => getBossWeaknessesAndResistances(boss, typeMatrix),
    [boss, typeMatrix]
  );
  const BOSSES_PER_PAGE = 16;
  const galleryBosses = useMemo(
    () => getPlayableRaidBosses(tierFilter, bossSearch, typeFilter),
    [tierFilter, bossSearch, typeFilter]
  );
  const totalBossPages = Math.max(1, Math.ceil(galleryBosses.length / BOSSES_PER_PAGE));
  const safeBossPage = Math.min(bossPage, totalBossPages);
  const visibleBosses = useMemo(
    () =>
      showAllBosses
        ? galleryBosses
        : galleryBosses.slice((safeBossPage - 1) * BOSSES_PER_PAGE, safeBossPage * BOSSES_PER_PAGE),
    [galleryBosses, showAllBosses, safeBossPage]
  );

  // Reset pagination whenever filters or search change
  useEffect(() => {
    setBossPage(1);
  }, [tierFilter, bossSearch, typeFilter]);

  // Default Teammate FX: Soft when partySize >= 4
  useEffect(() => {
    if (livePartyCount >= 4) setTeammateFxMode('soft');
  }, [livePartyCount]);

  // Auto-navigate lobby -> battle when room.status transitions via Realtime
  // (Battle stays mounted during shrinking -> victory/defeat so the live 3D stadium stays behind the Victory/Defeat modal!)
  useEffect(() => {
    if (!room || practiceSession) return;
    if (room.status === 'active' && parsed.subView === 'lobby') {
      onNavigate?.('raid', `battle/${room.id}`);
    }
  }, [room, practiceSession, parsed.subView, onNavigate]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2600);
  }, []);

  const handleToggleSquadMon = async (ownedId: string) => {
    playSfx('sfx-char-pick');
    let nextIds: string[];
    if (selectedOwnedIds.includes(ownedId)) {
      if (selectedOwnedIds.length <= 1) return; // Always keep at least 1 Pokémon
      nextIds = selectedOwnedIds.filter((id) => id !== ownedId);
    } else if (selectedOwnedIds.length >= 3) {
      nextIds = [...selectedOwnedIds.slice(1), ownedId];
    } else {
      nextIds = [...selectedOwnedIds, ownedId];
    }
    setSelectedOwnedIds(nextIds);

    if (room && room.status === 'waiting' && isRegistered && user?.id) {
      const byId = new Map((caughtList || []).map((p: any) => [String(p.id), p]));
      const nextSquad = buildRaidSquadSnapshotFromOwned(nextIds.map((id) => byId.get(id)).filter(Boolean));
      try {
        await updateRaidParticipantSquad({ raidId: room.id, userId: user.id, squad: nextSquad });
      } catch {
        // Non-blocking
      }
    }
  };

  const handleCreateRoom = async () => {
    if (!isRegistered || !user?.id) {
      setErrorMsg('Sign in to create an online 2–6P Co-op PokéRaid room, or try Solo Practice below.');
      return;
    }
    if (selectedRaidSquad.length === 0) {
      setErrorMsg('Select at least 1 Pokémon from your PokéBox first.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    playSfx('sfx-ui-select');
    try {
      const res = await createRaidRoom({
        hostId: user.id,
        displayName,
        squad: selectedRaidSquad,
        bossId: selectedBossId,
        arenaTheme: selectedTheme,
        scaleMode,
      });
      setRoom(res.room);
      setParticipants([res.participant]);
      onNavigate?.('raid', `lobby/${res.room.id}`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not create PokéRaid room.');
    } finally {
      setBusy(false);
    }
  };

  const handleJoinByCode = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!isRegistered || !user?.id) {
      setErrorMsg('Sign in to join an online PokéRaid room.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    playSfx('sfx-ui-select');
    try {
      const res = await joinRaidRoomByCode({
        roomCode: joinCodeInput,
        displayName,
        squad: selectedRaidSquad,
      });
      setRoom(res.room);
      onNavigate?.('raid', `lobby/${res.room.id}`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to join PokéRaid room.');
    } finally {
      setBusy(false);
    }
  };

  const handleStartSoloPractice = () => {
    playSfx('sfx-match-start');
    const session = createSoloPracticeSession({
      userId: currentUserId,
      displayName,
      squad: selectedRaidSquad,
      bossId: activeBossId,
      arenaTheme: selectedTheme,
      scaleMode: activeScaleMode,
    });
    setPracticeSession({ ...session, view: 'battle' });
  };

  const handleSelectBoss = async (nextBossId: string) => {
    const nextBoss = getRaidBoss(nextBossId);
    playSfx('sfx-char-pick');
    setSelectedBossId(nextBoss.id);
    setSelectedTheme(nextBoss.defaultArenaTheme);
    if (room && room.status === 'waiting' && isHost) {
      const nextScaling = getRaidScalingForMode(livePartyCount, nextBoss.baseTier, activeScaleMode);
      setRoom((prev) =>
        prev
          ? {
              ...prev,
              boss_id: nextBoss.id,
              arena_theme: nextBoss.defaultArenaTheme,
              boss_tier: nextScaling.effectiveTier,
            }
          : prev
      );
      await updateRaidLobbySettings({
        raidId: room.id,
        bossId: nextBoss.id,
        arenaTheme: nextBoss.defaultArenaTheme,
        bossTier: nextScaling.effectiveTier,
      });
    }
  };

  const handleSelectScaleMode = async (nextMode: RaidScaleMode) => {
    playSfx('sfx-ui-select');
    setScaleMode(nextMode);
    if (room && room.status === 'waiting' && isHost) {
      const nextScaling = getRaidScalingForMode(livePartyCount, boss.baseTier, nextMode);
      setRoom((prev) =>
        prev ? { ...prev, scale_mode: nextMode, boss_tier: nextScaling.effectiveTier } : prev
      );
      await updateRaidLobbySettings({
        raidId: room.id,
        scaleMode: nextMode,
        bossTier: nextScaling.effectiveTier,
      });
    }
  };

  const myParticipant = useMemo(
    () => participants.find((p) => String(p.user_id) === String(currentUserId)) || null,
    [participants, currentUserId]
  );

  const isHost = Boolean(room && String(room.host_id) === String(currentUserId));
  const totalSquadSlots = participants.length + aiSlots.length;
  const allReady =
    (room?.ai_fill_enabled ? totalSquadSlots >= 2 : participants.length >= 2) &&
    participants.every((p) => Boolean(p.is_ready || p.user_id === room?.host_id));

  // Auto-Yield Priority: whenever real players join while ai_fill_enabled is ON,
  // recompute AI slots on the Host so real humans immediately displace [CPU] slots!
  useEffect(() => {
    if (!room || room.status !== 'waiting' || !isHost || !room.ai_fill_enabled) return;
    const occupiedSlots = participants.map((p) => p.slot_index);
    const desiredTotal = Math.max(2, Math.min(6, Math.max(participants.length, aiTargetSize)));
    const nextAi = buildCpuCompanionSlots(occupiedSlots, desiredTotal, boss);
    const curKeys = aiSlots.map((c) => `${c.slotIndex}:${c.cpuId}`).join(',');
    const nextKeys = nextAi.map((c) => `${c.slotIndex}:${c.cpuId}`).join(',');
    if (curKeys !== nextKeys) {
      setRoom((prev) => (prev ? { ...prev, ai_slots_json: nextAi } : prev));
      void updateRaidLobbySettings({
        raidId: room.id,
        aiFillEnabled: true,
        aiSlotsJson: nextAi,
      });
    }
  }, [room, isHost, participants, aiTargetSize, boss, aiSlots, setRoom]);

  const handleToggleAiFill = async (enabled: boolean, targetSize = aiTargetSize) => {
    if (!room || !isHost) return;
    playSfx('sfx-ui-select');
    const clampedTarget = Math.max(2, Math.min(6, targetSize));
    setAiTargetSize(clampedTarget);
    const nextAi = enabled
      ? buildCpuCompanionSlots(
          participants.map((p) => p.slot_index),
          clampedTarget,
          boss
        )
      : [];
    setRoom((prev) =>
      prev ? { ...prev, ai_fill_enabled: enabled, ai_slots_json: nextAi } : prev
    );
    await updateRaidLobbySettings({
      raidId: room.id,
      aiFillEnabled: enabled,
      aiSlotsJson: nextAi,
    });
  };

  const handleHostDailyBoss = async (bossId: string) => {
    const b = getRaidBoss(bossId);
    setSelectedBossId(b.id);
    setSelectedTheme(b.defaultArenaTheme);
    if (!isRegistered || !user?.id) {
      setErrorMsg('Sign in to host a Daily Featured PokéRaid room, or try Solo Practice below.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    playSfx('sfx-match-start');
    try {
      const res = await createRaidRoom({
        hostId: user.id,
        displayName,
        squad: selectedRaidSquad,
        bossId: b.id,
        arenaTheme: b.defaultArenaTheme,
        scaleMode,
      });
      setRoom(res.room);
      setParticipants([res.participant]);
      onNavigate?.('raid', `lobby/${res.room.id}`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not create Daily Raid room.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleReady = async () => {
    if (!room || !myParticipant || !user?.id) return;
    const nextReady = !myParticipant.is_ready;
    playSfx('sfx-role-lock');
    try {
      await setRaidParticipantReady({ raidId: room.id, userId: user.id, isReady: nextReady });
      await updateLobbyPresenceReady(nextReady);
      await syncSnapshot();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not update Ready status.');
    }
  };

  const handleStartOnlineRaid = async () => {
    if (!room || !isHost) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const started = await startRaidBattleRpc(room.id);
      playSfx('sfx-match-start');
      setRoom(started.room);
      setParticipants(started.participants);
      onNavigate?.('raid', `battle/${started.room.id}`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not start raid.');
    } finally {
      setBusy(false);
    }
  };

  const handleCopyCode = () => {
    const code = room?.room_code || '';
    if (!code) return;
    navigator.clipboard?.writeText(code).catch(() => {});
    playSfx('sfx-ui-select');
    showToast(`Copied Raid Code: ${code}`);
  };

  const handleBattleComplete = useCallback(
    async (payload: RaidBattleCompletionPayload) => {
      if (practiceSession) {
        if (payload.outcome === 'victory') {
          await persistLocalOrPracticeRaidGrant({
            raidRunId: payload.raidRunId,
            userId: currentUserId,
            bossId: practiceSession.room.boss_id,
            rewardCp: Number(practiceSession.room.reward_cp || 2350),
            rewardLevel: Number(practiceSession.room.reward_level || 50),
            isPractice: true,
            isRegistered,
          });
          await refreshStorage?.();
          const raidWinDrop = computeBattleCrossModeRewards({
            mode: 'pokeraid',
            didWin: true,
            isOnline: false,
          });
          grantCrossModeReward({
            coins: raidWinDrop.coins,
            items: raidWinDrop.items,
            title: raidWinDrop.title,
            dailyStepId: 'step_3_battle',
          });
        } else {
          await persistRaidDefeatConsolation({
            raidRunId: payload.raidRunId,
            userId: currentUserId,
            isRegistered,
          });
          const raidLossDrop = computeBattleCrossModeRewards({
            mode: 'pokeraid',
            didWin: false,
            isOnline: false,
          });
          grantCrossModeReward({
            coins: raidLossDrop.coins,
            title: 'PokéRaid Consolation Reward',
            dailyStepId: 'step_3_battle',
          });
        }
        return;
      }

      if (!room) return;
      if (payload.outcome === 'defeat') {
        await persistRaidDefeatConsolation({
          raidRunId: payload.raidRunId,
          userId: currentUserId,
          isRegistered,
        });
      }
      try {
        const finalized = await completeRaidBattleRpc({
          raidId: room.id,
          outcome: payload.outcome,
          lastHitUserId: payload.lastHitUserId,
          stats: payload.stats,
          clearDurationMs: payload.durationSec * 1000,
          currentUserId,
        });
        setRoom(finalized.room);
        setParticipants(finalized.participants);
        if (payload.outcome === 'victory') {
          await refreshStorage?.();
        }
        const liveRaidDrop = computeBattleCrossModeRewards({
          mode: 'pokeraid',
          didWin: payload.outcome === 'victory',
          isOnline: true,
        });
        grantCrossModeReward({
          coins: liveRaidDrop.coins,
          items: liveRaidDrop.items,
          title: liveRaidDrop.title,
          dailyStepId: 'step_3_battle',
        });
      } catch (err: any) {
        console.error('[PokeRaid] Finalize failed:', err);
        if (payload.outcome === 'victory') {
          await persistLocalOrPracticeRaidGrant({
            raidRunId: payload.raidRunId,
            userId: currentUserId,
            bossId: room.boss_id,
            rewardCp: Number(room.reward_cp || 2350),
            rewardLevel: Number(room.reward_level || 50),
            isPractice: false,
            isRegistered,
          });
          await refreshStorage?.();
        }
      }
    },
    [practiceSession, room, currentUserId, isRegistered, setRoom, setParticipants, refreshStorage, grantCrossModeReward]
  );

  // Filtered & sorted PokéBox Storage list for 3-Pokémon Squad Picker
  const sortedBoxPokemon = useMemo(() => {
    const q = squadSearch.trim().toLowerCase();
    const list = (caughtList || []).filter((p: any) => {
      if (!q) return true;
      return (
        String(p.display_name || '').toLowerCase().includes(q) ||
        String(p.nickname || '').toLowerCase().includes(q) ||
        String(p.primary_type || '').toLowerCase().includes(q) ||
        String(p.secondary_type || '').toLowerCase().includes(q)
      );
    });

    return list.sort((a: any, b: any) => {
      if (bestCountersFirst) {
        const ca = isCounterPokemonForBoss(a, boss, typeMatrix).bestMultiplier;
        const cb = isCounterPokemonForBoss(b, boss, typeMatrix).bestMultiplier;
        if (cb !== ca) return cb - ca;
      }
      return Number(b.cp || 0) - Number(a.cp || 0);
    });
  }, [caughtList, squadSearch, bestCountersFirst, boss, typeMatrix]);

  // ---------------------------------------------------------------------------
  // VIEW A: ACTIVE 3D BATTLE (Solo Practice OR Online 2–6P Co-op)
  // ---------------------------------------------------------------------------
  if (practiceSession?.view === 'battle') {
    return (
      <Suspense
        fallback={
          <div className="relative isolate min-h-dvh flex items-center justify-center bg-[#070b14] text-cyan-200 gap-2 text-sm font-bold">
            <RaidBackdrop />
            <div className="relative z-20 inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-[#0d1422]/80 backdrop-blur-md border border-white/15">
              <Loader2 className="w-5 h-5 animate-spin text-amber-300" />
              Entering 3D PokéRaid Colosseum...
            </div>
          </div>
        }
      >
        <RaidBattleScene
          key={practiceSession.room.id}
          room={practiceSession.room}
          participants={practiceSession.participants}
          currentUserId={currentUserId}
          typeMatrix={typeMatrix}
          isEffectiveAuthority={true}
          connectionState="connected"
          onlineUserIds={new Set([currentUserId])}
          teammateFxMode={teammateFxMode}
          onToggleTeammateFx={() => setTeammateFxMode((m) => (m === 'soft' ? 'full' : 'soft'))}
          sendBroadcast={async () => false}
          registerBroadcastHandler={registerBroadcastHandler}
          onBattleComplete={handleBattleComplete}
          onSendToSquad={() => {
            setPracticeSession(null);
            onNavigate?.('squad');
          }}
          onReplayRaid={() => handleStartSoloPractice()}
          onEditSquad={() => {
            setPracticeSession(null);
            onNavigate?.('squad');
          }}
          onExit={() => setPracticeSession(null)}
        />
      </Suspense>
    );
  }

  if (practiceSession?.view === 'results') {
    return (
      <RaidResultsView
        room={practiceSession.room}
        participants={practiceSession.participants}
        currentUserId={currentUserId}
        outcome={practiceSession.outcome || 'victory'}
        onViewSquad={() => onNavigate?.('squad')}
        onViewProfile={() => onNavigate?.('profile')}
        onRematch={() => handleStartSoloPractice()}
        onChangeBoss={() => setPracticeSession(null)}
        onCopyCode={handleCopyCode}
        onHome={() => {
          setPracticeSession(null);
          onNavigate?.('home');
        }}
      />
    );
  }

  if (parsed.subView === 'battle' && room) {
    return (
      <Suspense
        fallback={
          <div className="relative isolate min-h-dvh flex items-center justify-center bg-[#070b14] text-cyan-200 gap-2 text-sm font-bold">
            <RaidBackdrop />
            <div className="relative z-20 inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-[#0d1422]/80 backdrop-blur-md border border-white/15">
              <Loader2 className="w-5 h-5 animate-spin text-amber-300" />
              Synchronizing 3D PokéRaid Colosseum...
            </div>
          </div>
        }
      >
        <RaidBattleScene
          key={room.id}
          room={room}
          participants={participants}
          currentUserId={currentUserId}
          typeMatrix={typeMatrix}
          isEffectiveAuthority={isEffectiveAuthority}
          connectionState={connectionState}
          onlineUserIds={onlineUserIdSet}
          teammateFxMode={teammateFxMode}
          onToggleTeammateFx={() => setTeammateFxMode((m) => (m === 'soft' ? 'full' : 'soft'))}
          sendBroadcast={sendBroadcast}
          registerBroadcastHandler={registerBroadcastHandler}
          onBattleComplete={handleBattleComplete}
          onSendToSquad={() => onNavigate?.('squad')}
          onReplayRaid={() => onNavigate?.('raid')}
          onEditSquad={() => onNavigate?.('squad')}
          onExit={() => onNavigate?.('raid')}
        />
      </Suspense>
    );
  }

  // ---------------------------------------------------------------------------
  // VIEW B: ONLINE RAID RESULTS
  // ---------------------------------------------------------------------------
  if (parsed.subView === 'results' && room) {
    return (
      <RaidResultsView
        room={room}
        participants={participants}
        currentUserId={currentUserId}
        outcome={room.status === 'completed' ? 'victory' : 'defeat'}
        onViewSquad={() => onNavigate?.('squad')}
        onViewProfile={() => onNavigate?.('profile')}
        onRematch={() => onNavigate?.('raid')}
        onChangeBoss={() => onNavigate?.('raid')}
        onCopyCode={handleCopyCode}
        onHome={() => onNavigate?.('home')}
      />
    );
  }

  // ---------------------------------------------------------------------------
  // VIEW C: LANDING (/raid) & ACTIVE LOBBY (/raid/lobby/:roomId)
  // ---------------------------------------------------------------------------
  const isLobby = parsed.subView === 'lobby' && Boolean(room);

  return (
    <main className="relative isolate min-h-dvh w-full overflow-x-clip bg-[#070b14] px-3.5 sm:px-6 py-4 sm:py-7 pl-dock-clearance">
      <RaidBackdrop />
      <div className="relative z-20 max-w-7xl mx-auto space-y-5">
        {/* Top Command Bar with inline AudioControls */}
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => (isLobby ? onNavigate?.('raid') : onNavigate?.('home'))}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#0d1422]/75 backdrop-blur-md border border-white/15 hover:border-cyan-400/50 text-xs font-bold text-slate-100 inline-flex items-center gap-2 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4 text-cyan-300" />
              {isLobby ? 'Raid Hub' : 'Back to Home'}
            </button>
            <span className="px-3 py-1.5 rounded-xl bg-amber-400/15 border border-amber-300/50 text-[11px] font-black uppercase tracking-widest text-amber-200 inline-flex items-center gap-1.5">
              <Flame className="w-3.5 h-3.5 text-amber-300" />
              POKÉRAID • 2–6P CO-OP
            </span>
          </div>

          <div className="flex items-center gap-2">
            {isLobby && room && (
              <button
                type="button"
                onClick={handleCopyCode}
                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/50 text-cyan-100 font-mono-num text-xs font-black inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                CODE: {room.room_code}
              </button>
            )}
            <div className="hidden md:block">
              <AudioControls variant="compact" />
            </div>
          </div>
        </header>

        {toast && (
          <div className="rounded-xl bg-emerald-500/18 border border-emerald-400/55 px-4 py-2.5 text-xs font-bold text-emerald-100">
            {toast}
          </div>
        )}

        {(errorMsg || roomError) && (
          <div role="alert" className="rounded-xl bg-rose-500/18 border border-rose-400/55 px-4 py-2.5 text-xs font-bold text-rose-100">
            {errorMsg || roomError}
          </div>
        )}

        {/* Daily UTC Rotating Raid Board + Streak Pill (Landing /raid) */}
        {!isLobby && (
          <section className="rounded-2xl bg-[#0b1326]/75 backdrop-blur-xl border border-cyan-400/35 p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-sm sm:text-base font-black text-white uppercase tracking-wider flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-cyan-300" />
                  Daily UTC Raid Board
                </h2>
                <span className="px-2.5 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-300/45 font-mono-num text-[10px] font-black text-cyan-200 inline-flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  RESETS IN {utcResetClock}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="px-3 py-1 rounded-full bg-amber-400/18 border border-amber-300/55 text-[10px] font-black text-amber-200 inline-flex items-center gap-1">
                  <Flame className="w-3 h-3 text-amber-300" />
                  {raidStreak.current_streak}-Day Raid Streak
                  {streakBonusPct > 0 ? ` • +${streakBonusPct}% Coins` : ''}
                </span>
                <button
                  type="button"
                  onClick={() => setHistoryOpen((v) => !v)}
                  className="min-h-[36px] px-3 py-1 rounded-xl bg-white/8 hover:bg-white/15 border border-white/15 text-[10px] font-black uppercase text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <History className="w-3.5 h-3.5 text-cyan-300" />
                  Raid History ({raidStreak.total_clears})
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
              {([2, 3, 4, 5, 6] as DailyRaidTier[]).map((t) => {
                const b = getRaidBoss(dailyFeaturedIds[t]);
                const sc = getRaidScalingForMode(t, b.baseTier, 'auto');
                return (
                  <div
                    key={t}
                    className="rounded-2xl bg-[#070b14]/78 border border-amber-300/35 hover:border-cyan-300/65 p-3 flex flex-col justify-between gap-2 transition-all"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="px-1.5 py-0.5 rounded bg-amber-400/20 border border-amber-300/45 font-mono-num text-[9px] font-black text-amber-200">
                        TIER {t}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/45 text-[9px] font-black text-emerald-200">
                        +25% XP/COINS
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <img src={b.artworkUrl} alt={b.displayName} loading="lazy" className="w-12 h-12 object-contain shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-black text-white truncate">{b.displayName}</div>
                        <div className="font-mono-num text-[10px] text-cyan-300">
                          {sc.bossRaidCp.toLocaleString()} CP
                        </div>
                        <div className="font-mono-num text-[9px] text-amber-200">
                          Catch: {sc.rewardCp.toLocaleString()} CP
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleHostDailyBoss(b.id)}
                      className="w-full min-h-[36px] px-2.5 py-1.5 rounded-xl bg-gradient-to-r from-cyan-400/90 to-amber-300/90 hover:brightness-110 text-slate-950 font-black text-[10px] uppercase tracking-wider cursor-pointer"
                    >
                      Host This Boss →
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Collapsible Personal Raid History & Lifetime Stats */}
            {historyOpen && (
              <div className="border-t border-white/12 pt-3 space-y-3">
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center">
                  <div className="rounded-xl bg-[#070b14]/75 border border-white/10 p-2.5">
                    <div className="text-[9px] font-bold uppercase text-slate-400">Raids Cleared</div>
                    <div className="font-mono-num text-base font-black text-white">{raidStreak.total_clears}</div>
                  </div>
                  <div className="rounded-xl bg-[#070b14]/75 border border-white/10 p-2.5">
                    <div className="text-[9px] font-bold uppercase text-slate-400">Best Streak</div>
                    <div className="font-mono-num text-base font-black text-amber-300">{raidStreak.best_streak}d</div>
                  </div>
                  <div className="rounded-xl bg-[#070b14]/75 border border-white/10 p-2.5">
                    <div className="text-[9px] font-bold uppercase text-slate-400">Fastest Clear</div>
                    <div className="font-mono-num text-base font-black text-cyan-300">
                      {raidStreak.fastest_clear_ms
                        ? `${Math.floor(raidStreak.fastest_clear_ms / 60000)}:${String(Math.floor((raidStreak.fastest_clear_ms % 60000) / 1000)).padStart(2, '0')}`
                        : '—'}
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#070b14]/75 border border-white/10 p-2.5">
                    <div className="text-[9px] font-bold uppercase text-slate-400">Shields Broken</div>
                    <div className="font-mono-num text-base font-black text-emerald-300">{raidStreak.total_shield_breaks}</div>
                  </div>
                  <div className="rounded-xl bg-[#070b14]/75 border border-white/10 p-2.5">
                    <div className="text-[9px] font-bold uppercase text-slate-400">Team Revives</div>
                    <div className="font-mono-num text-base font-black text-rose-300">{raidStreak.total_revives}</div>
                  </div>
                </div>

                {raidHistory.length === 0 ? (
                  <p className="text-xs text-slate-400 text-center py-2">
                    No completed co-op raids recorded yet. Clear your first PokéRaid to build your history & unlock Raid Achievement Medals!
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {raidHistory.map((h) => {
                      const hb = getRaidBoss(h.bossId);
                      const dur = h.clearDurationMs
                        ? `${Math.floor(h.clearDurationMs / 60000)}:${String(Math.floor((h.clearDurationMs % 60000) / 1000)).padStart(2, '0')}`
                        : '—';
                      return (
                        <div
                          key={h.raidId}
                          className="rounded-xl bg-[#070b14]/75 border border-white/12 p-2.5 flex items-center justify-between gap-2"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <img src={hb.artworkUrl} alt={hb.displayName} className="w-10 h-10 object-contain shrink-0" />
                            <div className="min-w-0">
                              <div className="text-xs font-black text-white truncate flex items-center gap-1">
                                <span>{hb.displayName}</span>
                                {h.rewardIsShiny && <Sparkles className="w-3 h-3 text-amber-300" />}
                              </div>
                              <div className="text-[10px] font-mono-num text-slate-400">
                                T{h.bossTier} • {h.partySize}P {h.aiAssisted ? '• [CPU]' : ''} • {dur}
                              </div>
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <span
                              className={`px-2 py-0.5 rounded text-[9px] font-black uppercase ${
                                h.status === 'completed'
                                  ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/40'
                                  : 'bg-rose-500/20 text-rose-200 border border-rose-400/40'
                              }`}
                            >
                              {h.status === 'completed' ? `VICTORY • ${h.rewardCp} CP` : 'DEFEAT'}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </section>
        )}

        {/* Boss Hero Spotlight Banner */}
        <section className="rounded-3xl p-[1px] bg-gradient-to-br from-cyan-400/55 via-white/15 to-amber-400/60 shadow-[0_18px_55px_rgba(0,0,0,0.5)]">
          <div className="rounded-[calc(1.5rem-1px)] bg-[#0b1326]/78 backdrop-blur-xl p-5 sm:p-6 flex flex-col lg:flex-row items-center gap-6">
            {/* Solgaleo Hovering Inside Solar Ring */}
            <div className="relative w-36 h-36 sm:w-44 sm:h-44 shrink-0 flex items-center justify-center">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 rounded-full border-2 border-amber-300/65 bg-gradient-to-br from-amber-400/25 via-cyan-400/10 to-orange-500/20 shadow-[0_0_38px_rgba(250,204,21,0.3)]"
              />
              <img
                src={boss.artworkUrl}
                alt={boss.displayName}
                className="relative z-10 w-32 h-32 sm:w-40 sm:h-40 object-contain drop-shadow-[0_12px_22px_rgba(0,0,0,0.75)]"
              />
            </div>

            <div className="flex-1 min-w-0 text-center lg:text-left space-y-2.5">
              <div className="flex flex-wrap items-center justify-center lg:justify-start gap-2">
                <span className="px-3 py-1 rounded-full bg-amber-400/20 border border-amber-300/60 text-[10px] font-black uppercase tracking-widest text-amber-200">
                  {liveScaling.tierLabel}
                </span>
                <span className="px-3 py-1 rounded-full bg-cyan-500/15 border border-cyan-300/50 font-mono-num text-[11px] font-black text-cyan-200">
                  RAID BOSS: {liveScaling.bossRaidCp.toLocaleString()} CP • {liveScaling.scaleMultiplier}× GIANT
                </span>
                <span className="px-3 py-1 rounded-full bg-emerald-500/18 border border-emerald-400/55 font-mono-num text-[11px] font-black text-emerald-200">
                  CATCH REWARD: {boss.displayName.toUpperCase()} • {liveScaling.rewardCp.toLocaleString()} CP (SAME FOR ALL PLAYERS)
                </span>
              </div>

              <h1 className="font-display text-2xl sm:text-4xl font-black text-white">
                {boss.displayName} <span className="text-amber-300">• {boss.title}</span>
              </h1>
              <p className="text-xs sm:text-sm text-slate-300 max-w-2xl">
                Team up with 2–6 real trainers in a 3D free-move Colosseum raid. Dodge telegraphed solar beams, swap your 3-Pokémon squad with [Q], and capture equal-CP {boss.displayName} together!
              </p>

              <div className="flex flex-wrap items-center justify-center lg:justify-start gap-2 pt-1 text-[11px]">
                <span className="font-black uppercase text-slate-400">Weaknesses:</span>
                {bossMatchup.weaknesses4x.map((t) => (
                  <span
                    key={`4x-${t}`}
                    className="px-2.5 py-0.5 rounded-lg bg-amber-400/25 border border-amber-300/65 text-amber-200 font-black uppercase"
                  >
                    {t} 4×
                  </span>
                ))}
                {bossMatchup.weaknesses2x.map((t) => (
                  <span
                    key={t}
                    className="px-2.5 py-0.5 rounded-lg bg-rose-500/20 border border-rose-400/50 text-rose-200 font-black uppercase"
                  >
                    {t} 2×
                  </span>
                ))}
                <span className="text-slate-400 font-mono-num ml-1">
                  Timer: {Math.floor(liveScaling.timerSeconds / 60)}:{String(liveScaling.timerSeconds % 60).padStart(2, '0')}
                </span>
              </div>

              {liveScaling.isHardChallenge && (
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-rose-500/20 border border-rose-400/60 text-rose-200 text-[11px] font-black uppercase">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-300" />
                  HARD CHALLENGE • RECOMMENDED {boss.baseTier}P+ (FIXED TIER {boss.baseTier})
                </div>
              )}
            </div>

            {/* Primary ENTER RAID / READY launch is anchored in the bottom PrimaryActionDock */}
            <div className="w-full lg:w-72 shrink-0 space-y-2.5">
              {!isLobby ? (
                <form onSubmit={handleJoinByCode} className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <KeyRound className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      maxLength={8}
                      value={joinCodeInput}
                      onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                      placeholder="ROOM CODE"
                      className="w-full min-h-[44px] pl-9 pr-3 rounded-xl bg-[#070b14]/85 border border-white/15 text-xs font-mono-num font-bold text-white uppercase outline-none focus:border-cyan-400"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy || joinCodeInput.trim().length < 4}
                    className="min-h-[44px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 font-black text-xs uppercase cursor-pointer"
                  >
                    Join
                  </button>
                </form>
              ) : (
                !allReady && (
                  <p className="text-[11px] text-slate-300 text-center rounded-xl bg-[#070b14]/70 border border-white/10 p-3">
                    {participants.length < 2
                      ? 'Waiting for at least 1 more real trainer to join (no bots).'
                      : 'Waiting for all connected trainers to mark Ready.'}
                  </p>
                )
              )}
            </div>
          </div>
        </section>

        {/* 100-Boss Tiered Raid Gallery + Search, Type Filter, Pagination & Auto-Scale Toggle */}
        {(!isLobby || isHost) && (
          <section className="rounded-2xl bg-[#0b1326]/72 backdrop-blur-xl border border-white/15 p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-sm sm:text-base font-black text-white uppercase tracking-wider flex items-center gap-2">
                  <Flame className="w-4 h-4 text-amber-300" />
                  Select Giant Raid Boss ({RAID_BOSSES.length} Tier 2–6 Bosses)
                </h2>
                <p className="text-[11px] text-slate-400">
                  Switching bosses live recalculates your 2×/4× squad counters and syncs to your party.
                </p>
              </div>

              {/* Host Scaling Mode Toggle: Auto-Scale vs Fixed Challenge Tier */}
              <div className="inline-flex items-center rounded-xl bg-[#070b14]/85 border border-white/15 p-1 gap-1">
                <button
                  type="button"
                  onClick={() => handleSelectScaleMode('auto')}
                  className={`min-h-[36px] px-3 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider cursor-pointer transition-all ${
                    activeScaleMode === 'auto'
                      ? 'bg-cyan-400 text-slate-950 shadow'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Auto-Scale (Recommended)
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectScaleMode('fixed')}
                  className={`min-h-[36px] px-3 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider cursor-pointer transition-all ${
                    activeScaleMode === 'fixed'
                      ? 'bg-amber-400 text-slate-950 shadow'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Fixed Tier Challenge
                </button>
              </div>
            </div>

            {/* Tier Filter Tabs */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  playSfx('sfx-ui-select');
                  setTierFilter('all');
                }}
                className={`min-h-[36px] px-3 py-1 rounded-xl border text-[11px] font-black uppercase cursor-pointer ${
                  tierFilter === 'all'
                    ? 'bg-cyan-500/25 border-cyan-300 text-cyan-100'
                    : 'bg-[#070b14]/70 border-white/12 text-slate-300 hover:border-white/30'
                }`}
              >
                All ({RAID_BOSSES.length})
              </button>
              {([2, 3, 4, 5, 6] as RaidTierNumber[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    playSfx('sfx-ui-select');
                    setTierFilter(t);
                  }}
                  className={`min-h-[36px] px-3 py-1 rounded-xl border text-[11px] font-black uppercase cursor-pointer ${
                    tierFilter === t
                      ? 'bg-amber-400/25 border-amber-300 text-amber-100'
                      : 'bg-[#070b14]/70 border-white/12 text-slate-300 hover:border-white/30'
                  }`}
                >
                  {RAID_TIER_META[t].shortLabel} ({t}P)
                </button>
              ))}
            </div>

            {/* Compact Search + Type Filter + Pagination Mode Bar */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 text-cyan-300/80 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={bossSearch}
                  onChange={(e) => setBossSearch(e.target.value)}
                  placeholder="Search 100 bosses (e.g. Charizard, Primal, Hoopa, Dragon)..."
                  aria-label="Search raid bosses"
                  className="w-full min-h-[44px] pl-9 pr-9 rounded-xl bg-[#070b14]/80 border border-white/15 text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-cyan-400/70"
                />
                {bossSearch && (
                  <button
                    type="button"
                    onClick={() => setBossSearch('')}
                    aria-label="Clear boss search"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-slate-400 hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={typeFilter}
                  onChange={(e) => {
                    playSfx('sfx-ui-select');
                    setTypeFilter(e.target.value);
                  }}
                  aria-label="Filter raid bosses by type"
                  className="min-h-[44px] px-3 rounded-xl bg-[#070b14]/85 border border-white/15 text-xs font-bold text-slate-100 focus:outline-none focus:border-cyan-400/70 cursor-pointer"
                >
                  <option value="all">All Types (18)</option>
                  {ALL_18_TYPES.map((tp) => (
                    <option key={tp} value={tp}>
                      {tp.charAt(0).toUpperCase() + tp.slice(1)}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={() => {
                    playSfx('sfx-ui-select');
                    setShowAllBosses((prev) => !prev);
                  }}
                  className={`min-h-[44px] px-3 rounded-xl border text-[11px] font-black uppercase tracking-wider cursor-pointer transition-all ${
                    showAllBosses
                      ? 'bg-cyan-500/20 border-cyan-300/60 text-cyan-100'
                      : 'bg-[#070b14]/75 border-white/15 text-slate-200 hover:border-cyan-400/50'
                  }`}
                >
                  {showAllBosses ? `Paginate (${BOSSES_PER_PAGE}/pg)` : `Show All (${galleryBosses.length})`}
                </button>

                {(bossSearch || typeFilter !== 'all' || tierFilter !== 'all') && (
                  <button
                    type="button"
                    onClick={() => {
                      playSfx('sfx-ui-select');
                      setBossSearch('');
                      setTypeFilter('all');
                      setTierFilter('all');
                    }}
                    className="min-h-[44px] px-3 rounded-xl bg-rose-500/15 border border-rose-400/35 text-[11px] font-black uppercase text-rose-200 hover:bg-rose-500/25 cursor-pointer"
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>

            {/* Boss Cards Grid */}
            {visibleBosses.length === 0 ? (
              <div className="rounded-2xl bg-[#070b14]/65 border border-white/12 p-6 text-center space-y-2">
                <p className="text-sm font-bold text-slate-200">
                  No raid bosses matched your current filter.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    playSfx('sfx-ui-select');
                    setBossSearch('');
                    setTypeFilter('all');
                    setTierFilter('all');
                  }}
                  className="min-h-[44px] px-4 rounded-xl bg-cyan-500/20 border border-cyan-300/50 text-xs font-black uppercase text-cyan-100 cursor-pointer"
                >
                  Show All {RAID_BOSSES.length} Bosses
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
                {visibleBosses.map((b) => {
                  const selected = b.id === boss.id;
                  const bScaling = getRaidScalingForMode(livePartyCount, b.baseTier, activeScaleMode);
                  const speciesFallback = `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${b.speciesId}.png`;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => handleSelectBoss(b.id)}
                      className={`rounded-2xl border p-3 text-left transition-all cursor-pointer flex items-center gap-2.5 ${
                        selected
                          ? 'bg-gradient-to-br from-cyan-500/22 via-slate-900/80 to-amber-500/20 border-amber-300 shadow-[0_0_20px_rgba(250,204,21,0.22)]'
                          : 'bg-[#070b14]/72 border-white/12 hover:border-cyan-400/50'
                      }`}
                    >
                      <img
                        src={b.artworkUrl}
                        alt={b.displayName}
                        loading="lazy"
                        decoding="async"
                        onError={(e) => {
                          const img = e.currentTarget;
                          if (img.dataset.fbStep !== '1' && img.src !== speciesFallback) {
                            img.dataset.fbStep = '1';
                            img.src = speciesFallback;
                          } else if (img.dataset.fbStep !== '2') {
                            img.dataset.fbStep = '2';
                            img.src = getSpriteFallbackUrl(b.speciesId);
                          }
                        }}
                        className="w-12 h-12 sm:w-14 sm:h-14 object-contain shrink-0 drop-shadow"
                      />
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="px-1.5 py-0.5 rounded bg-amber-400/20 border border-amber-300/40 text-[9px] font-mono-num font-black text-amber-200">
                            T{b.baseTier}
                          </span>
                          <span className="font-mono-num text-[9px] font-bold text-cyan-300 truncate">
                            {bScaling.bossRaidCp.toLocaleString()} CP
                          </span>
                        </div>
                        <div className="text-xs font-black text-white truncate">{b.displayName}</div>
                        <div className="text-[10px] text-slate-400 truncate" title={`${b.title} • ${b.signatureMove}`}>
                          {b.signatureMove}
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {b.types.map((tp) => (
                            <span
                              key={tp}
                              className="px-1.5 py-0.5 rounded bg-white/10 text-[9px] font-bold uppercase text-slate-200"
                            >
                              {tp}
                            </span>
                          ))}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Pagination Footer */}
            {!showAllBosses && galleryBosses.length > BOSSES_PER_PAGE && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10">
                <span className="text-[11px] font-mono-num text-slate-300">
                  Showing {(safeBossPage - 1) * BOSSES_PER_PAGE + 1}–
                  {Math.min(safeBossPage * BOSSES_PER_PAGE, galleryBosses.length)} of{' '}
                  {galleryBosses.length} bosses
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safeBossPage <= 1}
                    onClick={() => {
                      playSfx('sfx-ui-select');
                      setBossPage((p) => Math.max(1, p - 1));
                    }}
                    className="min-h-[44px] px-3 rounded-xl bg-[#070b14]/80 border border-white/15 text-xs font-black text-slate-200 hover:border-cyan-400/60 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer inline-flex items-center gap-1"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    Prev
                  </button>
                  <span className="px-2.5 text-xs font-mono-num font-black text-cyan-200">
                    Page {safeBossPage} / {totalBossPages}
                  </span>
                  <button
                    type="button"
                    disabled={safeBossPage >= totalBossPages}
                    onClick={() => {
                      playSfx('sfx-ui-select');
                      setBossPage((p) => Math.min(totalBossPages, p + 1));
                    }}
                    className="min-h-[44px] px-3 rounded-xl bg-[#070b14]/80 border border-white/15 text-xs font-black text-slate-200 hover:border-cyan-400/60 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer inline-flex items-center gap-1"
                  >
                    Next
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </section>
        )}

        {/* Lobby 6-Player Real Slots (NO Fake Bot Avatars!) */}
        {isLobby && (
          <section className="rounded-2xl bg-[#0b1326]/72 backdrop-blur-xl border border-white/15 p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-sm sm:text-base font-black text-white uppercase tracking-wider flex items-center gap-2">
                <Users className="w-4 h-4 text-cyan-300" />
                Co-op Raid Party ({participants.length} / 6 Real Trainers)
              </h2>
              <button
                type="button"
                onClick={() => onNavigate?.('friends-chat')}
                className="min-h-[36px] px-3 py-1 rounded-lg bg-cyan-500/15 border border-cyan-400/45 text-cyan-200 text-[11px] font-black uppercase cursor-pointer"
              >
                Invite via Friends Chat
              </button>
            </div>

            {roomLoading ? (
              <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-300">
                <Loader2 className="w-4 h-4 animate-spin text-cyan-300" /> Loading lobby slots...
              </div>
            ) : (
              <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
                {[0, 1, 2, 3, 4, 5].map((slotIdx) => {
                  const p = participants.find((row) => row.slot_index === slotIdx);
                  const cpu = !p ? aiSlots.find((c) => c.slotIndex === slotIdx) : null;
                  if (!p && cpu) {
                    return (
                      <div
                        key={slotIdx}
                        className="rounded-2xl border border-cyan-400/35 bg-cyan-950/20 p-3.5 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="font-bold text-xs sm:text-sm text-cyan-100 truncate flex items-center gap-1.5">
                            <Bot className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
                            <span className="truncate">{cpu.displayName}</span>
                          </div>
                          <span className="px-2 py-0.5 rounded bg-cyan-500/20 border border-cyan-300/45 text-[9px] font-black text-cyan-200 uppercase">
                            [CPU]
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {(cpu.squad || []).slice(0, 3).map((mon, i) => (
                            <img
                              key={`${mon.ownedId}-${i}`}
                              src={mon.artworkUrl}
                              alt={mon.displayName}
                              className="w-9 h-9 rounded-lg bg-slate-900/90 border border-cyan-400/25 p-0.5 object-contain opacity-90"
                            />
                          ))}
                        </div>
                      </div>
                    );
                  }
                  if (!p) {
                    return (
                      <div
                        key={slotIdx}
                        className="rounded-2xl border border-dashed border-white/15 bg-[#070b14]/50 p-4 flex flex-col items-center justify-center text-center min-h-[104px] text-xs text-slate-400"
                      >
                        <span className="font-bold">+ Waiting for Trainer...</span>
                        <span className="text-[10px] text-slate-500 mt-0.5">Slot {slotIdx + 1}</span>
                      </div>
                    );
                  }
                  const online = onlineUserIdSet.has(String(p.user_id));
                  return (
                    <div
                      key={slotIdx}
                      className={`rounded-2xl border p-3.5 space-y-2 ${
                        p.is_ready || p.user_id === room?.host_id
                          ? 'bg-emerald-950/25 border-emerald-400/50'
                          : 'bg-[#070b14]/75 border-white/15'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="font-bold text-xs sm:text-sm text-white truncate flex items-center gap-1.5">
                          {p.user_id === room?.host_id && <Crown className="w-3.5 h-3.5 text-amber-300 shrink-0" />}
                          <span className="truncate">{p.display_name}</span>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded text-[9px] font-black uppercase ${
                            p.is_ready || p.user_id === room?.host_id
                              ? 'bg-amber-400/20 text-amber-200 border border-amber-300/50'
                              : online
                                ? 'bg-emerald-500/20 text-emerald-200'
                                : 'bg-slate-800 text-slate-400'
                          }`}
                        >
                          {p.is_ready || p.user_id === room?.host_id ? 'READY ✓' : online ? 'LIVE' : 'OFFLINE'}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {(p.squad_json || []).slice(0, 3).map((mon, i) => (
                          <img
                            key={`${mon.ownedId}-${i}`}
                            src={mon.artworkUrl}
                            alt={mon.displayName}
                            title={`${mon.displayName} (CP ${mon.cp})`}
                            className="w-9 h-9 rounded-lg bg-slate-900/90 border border-white/10 p-0.5 object-contain"
                          />
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Explicit Opt-In Host Toggle: Fill Empty Slots with AI (OFF by default!) */}
            {isHost && (
              <div className="rounded-2xl bg-[#070b14]/70 border border-white/12 p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5 min-w-0">
                  <div className="flex items-center gap-2 text-xs font-black text-white">
                    <Bot className="w-4 h-4 text-cyan-300" />
                    Fill Empty Slots with AI
                    <span className="px-2 py-0.5 rounded bg-slate-800 text-[9px] font-black uppercase text-slate-300">
                      {room?.ai_fill_enabled ? 'ON' : 'OFF (DEFAULT)'}
                    </span>
                  </div>
                  <p className="text-[11px] text-amber-200/85">
                    Off by default. Real friends always take priority — joining players automatically displace [CPU] slots.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {room?.ai_fill_enabled && (
                    <div className="inline-flex items-center gap-1 rounded-xl bg-slate-900/90 border border-white/15 p-1">
                      {[2, 3, 4, 5, 6].map((sz) => (
                        <button
                          key={sz}
                          type="button"
                          onClick={() => handleToggleAiFill(true, sz)}
                          className={`min-h-[32px] px-2.5 rounded-lg text-[10px] font-mono-num font-black cursor-pointer ${
                            aiTargetSize === sz
                              ? 'bg-cyan-400 text-slate-950'
                              : 'text-slate-300 hover:text-white'
                          }`}
                        >
                          {sz}P
                        </button>
                      ))}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => handleToggleAiFill(!room?.ai_fill_enabled)}
                    className={`min-h-[40px] px-4 py-1.5 rounded-xl border text-[11px] font-black uppercase tracking-wider cursor-pointer ${
                      room?.ai_fill_enabled
                        ? 'bg-cyan-500/25 border-cyan-300 text-cyan-100'
                        : 'bg-slate-900/85 border-white/20 text-slate-200 hover:border-cyan-400/50'
                    }`}
                  >
                    {room?.ai_fill_enabled ? 'AI Fill: ON' : 'AI Fill: OFF'}
                  </button>
                </div>
              </div>
            )}
          </section>
        )}

        {/* Arena Theme + Teammate FX Controls */}
        <section className="rounded-2xl bg-[#0b1326]/72 backdrop-blur-xl border border-white/15 p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-sm font-black text-white uppercase tracking-wider">
              3D Colosseum Arena Theme
            </h2>
            <button
              type="button"
              onClick={() => {
                playSfx('sfx-ui-select');
                setTeammateFxMode((m) => (m === 'soft' ? 'full' : 'soft'));
              }}
              className="min-h-[36px] px-3 py-1 rounded-lg bg-[#070b14]/80 border border-cyan-400/45 text-[11px] font-black uppercase text-cyan-200 cursor-pointer"
            >
              Teammate FX: {teammateFxMode === 'soft' ? 'Soft (30%)' : 'Full (100%)'}
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            {RAID_ARENA_THEMES.map((theme) => {
              const active = (room?.arena_theme || selectedTheme) === theme.id;
              return (
                <button
                  key={theme.id}
                  type="button"
                  disabled={isLobby && !isHost}
                  onClick={() => {
                    playSfx('sfx-ui-select');
                    setSelectedTheme(theme.id);
                    if (isLobby && isHost && room) {
                      void updateRaidLobbySettings({ raidId: room.id, arenaTheme: theme.id });
                    }
                  }}
                  className={`min-h-[60px] rounded-xl p-2.5 border text-left bg-gradient-to-br ${theme.gradientClass} transition-all cursor-pointer disabled:cursor-default ${
                    active
                      ? 'border-amber-300 ring-1 ring-amber-300/60 shadow-[0_0_16px_rgba(250,204,21,0.25)]'
                      : 'border-white/15 opacity-80 hover:opacity-100'
                  }`}
                >
                  <div className="font-display text-xs font-black text-white">{theme.label}</div>
                  <div className="text-[10px] text-slate-300">{theme.subtitle}</div>
                </button>
              );
            })}
          </div>
        </section>

        {/* My 3-Pokémon Raid Squad Selector (Unified /squad PokéBox Storage) */}
        <section className="rounded-2xl bg-[#0b1326]/72 backdrop-blur-xl border border-white/15 p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-sm sm:text-base font-black text-white uppercase tracking-wider flex items-center gap-2">
                <Shield className="w-4 h-4 text-amber-300" />
                My 3-Pokémon Raid Squad ({selectedRaidSquad.length}/3 Locked)
              </h2>
              <p className="text-[11px] text-slate-400">
                Loaded directly from your unified /squad PokéBox Storage (Caught, Traded, Gifted, Milestone &amp; Fused).
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={squadSearch}
                  onChange={(e) => setSquadSearch(e.target.value)}
                  placeholder="Search PokéBox..."
                  className="min-h-[40px] pl-9 pr-3 rounded-xl bg-[#070b14]/85 border border-white/15 text-xs text-white outline-none focus:border-cyan-400"
                />
              </div>

              <button
                type="button"
                onClick={() => {
                  playSfx('sfx-ui-select');
                  setBestCountersFirst((v) => !v);
                }}
                className={`min-h-[40px] px-3 rounded-xl border text-[11px] font-black uppercase cursor-pointer ${
                  bestCountersFirst
                    ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                    : 'bg-[#070b14]/80 border-white/15 text-slate-300'
                }`}
              >
                <Zap className="w-3.5 h-3.5 inline mr-1" />
                Best Counters First
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 max-h-[380px] overflow-y-auto pr-1">
            {sortedBoxPokemon.map((mon: any) => {
              const idStr = String(mon.id);
              const slotNum = selectedOwnedIds.indexOf(idStr);
              const isSelected = slotNum >= 0;
              const { isCounter } = isCounterPokemonForBoss(mon, boss, typeMatrix);
              const origin = getOriginBadgeMeta(mon);

              return (
                <button
                  key={idStr}
                  type="button"
                  onClick={() => handleToggleSquadMon(idStr)}
                  className={`relative rounded-2xl border p-3 text-left flex flex-col justify-between gap-2 transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-cyan-500/18 border-cyan-300 shadow-[0_0_20px_rgba(34,211,238,0.25)]'
                      : mon.is_shiny
                        ? 'bg-amber-950/25 border-amber-400/45 hover:border-amber-300'
                        : 'bg-[#070b14]/75 border-white/12 hover:border-cyan-400/45'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    {isSelected ? (
                      <span className="px-2 py-0.5 rounded-md bg-cyan-400 text-slate-950 font-mono-num text-[9px] font-black uppercase">
                        SLOT {slotNum + 1}
                      </span>
                    ) : (
                      <span className={`px-1.5 py-0.5 rounded text-[8px] font-black uppercase border ${origin.pillClass}`}>
                        {origin.label}
                      </span>
                    )}
                    {isCounter && (
                      <span className="px-1.5 py-0.5 rounded bg-emerald-500/25 border border-emerald-400/60 text-emerald-200 font-mono-num text-[9px] font-black">
                        2× EFFECTIVE
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <img
                      src={mon.artwork_url}
                      alt={mon.display_name}
                      loading="lazy"
                      decoding="async"
                      onError={(e) => {
                        const fb = getSpriteFallbackUrl(mon.species_id || mon.pokemon_id);
                        if (e.currentTarget.src !== fb) e.currentTarget.src = fb;
                      }}
                      className="w-12 h-12 object-contain shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="font-display text-xs font-black text-white truncate flex items-center gap-1">
                        {mon.is_shiny && <Sparkles className="w-3 h-3 text-amber-300 shrink-0" />}
                        <span className="truncate">{mon.nickname || mon.display_name}</span>
                      </div>
                      <div className="font-mono-num text-[10px] font-bold text-amber-300">
                        CP {Number(mon.cp || 0).toLocaleString()} • Lv.{mon.level || 1}
                      </div>
                      <div className="text-[9px] uppercase text-slate-400 font-bold">
                        {[mon.primary_type, mon.secondary_type].filter(Boolean).join(' / ')}
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      </div>

      {!isLobby ? (
        <PrimaryActionDock
          dockTestId="raid-entry-action-dock"
          testId="raid-enter-btn"
          variant="cyan"
          disabled={busy}
          loading={busy}
          loadingLabel="CREATING RAID ROOM..."
          label={`ENTER RAID · ${boss.displayName.toUpperCase()}`}
          sublabel="Create Raid Room (2–6P Co-op)"
          icon={<Users className="w-4 h-4" />}
          onClick={handleCreateRoom}
          secondaryActions={
            <button
              type="button"
              onClick={handleStartSoloPractice}
              className="min-h-[46px] px-4 rounded-xl bg-[#070b14]/85 hover:bg-slate-900 border border-white/15 text-slate-200 font-bold text-xs uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 text-cyan-300" />
              Solo Practice
            </button>
          }
        />
      ) : isHost ? (
        <PrimaryActionDock
          dockTestId="raid-lobby-action-dock"
          testId="raid-start-btn"
          variant="cyan"
          disabled={busy || !allReady}
          loading={busy}
          loadingLabel="LAUNCHING RAID..."
          label={`ENTER RAID (${participants.length}/6)`}
          disabledLabel={
            participants.length < 2
              ? `WAITING FOR TRAINERS TO JOIN (${participants.length}/2 MIN)`
              : `WAITING FOR ALL TRAINERS TO READY (${participants.length}/6)`
          }
          icon={<Swords className="w-4 h-4" />}
          onClick={handleStartOnlineRaid}
          secondaryActions={
            <button
              type="button"
              onClick={handleToggleReady}
              className={`min-h-[46px] px-4 rounded-xl border font-black text-xs uppercase tracking-wider inline-flex items-center gap-2 cursor-pointer ${
                myParticipant?.is_ready
                  ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
                  : 'bg-amber-400/20 border-amber-300 text-amber-200 hover:bg-amber-400/30'
              }`}
            >
              <CheckCircle2 className="w-4 h-4" />
              {myParticipant?.is_ready ? 'READY ✓' : 'MARK READY'}
            </button>
          }
        />
      ) : (
        <PrimaryActionDock
          dockTestId="raid-lobby-action-dock"
          testId="raid-ready-btn"
          variant={myParticipant?.is_ready ? 'emerald' : 'amber'}
          label={myParticipant?.is_ready ? 'READY ✓' : 'MARK READY'}
          sublabel="Waiting for Host to launch raid"
          icon={<CheckCircle2 className="w-4 h-4" />}
          onClick={handleToggleReady}
        />
      )}
    </main>
  );
}
