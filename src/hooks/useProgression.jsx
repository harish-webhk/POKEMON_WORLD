import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { getCachedSync, PROFILE_CACHE_KEY, setCachedValue } from '../lib/fastCache.ts';
import { playSfx } from '../lib/audioEngine.ts';
import {
  claimAllReadyMissionsReward,
  claimDailyMissionReward,
  claimMilestoneReward,
  claimWeeklyChallengeReward,
  equipCollectionAvatar,
  fetchTrainerProgressionBundle,
  hydratePokemonSummary,
  recordPokedexInspectionEvent,
  revealMysteryMilestoneReward,
  selectStarterPokemon,
  submitProgressionMatchEvent,
} from '../services/progressionService.js';
import {
  applyOptimisticDailyClaims,
  applyOptimisticMilestoneClaim,
  applyOptimisticWeeklyClaims,
  isAlreadyClaimedError,
  reconcileFastMilestoneDelta,
  reconcileFastMissionDelta,
  revertOptimisticMilestoneClaim,
  revertOptimisticMissionClaims,
} from '../utils/optimisticClaimEngine.js';
import { LEVEL_1_STARTERS } from '../progression/progressionConfig.js';
import { getCrossedMilestoneLevels } from '../progression/xpEngine.js';
import { playSound } from '../services/soundManager.js';
import { useAuth } from './useAuth.jsx';

const ProgressionContext = createContext(null);

export function ProgressionProvider({ children }) {
  const {
    user,
    isAuthenticated,
    isRegistered,
    guestSession,
    loading: authLoading,
    refreshProfile,
    updateGuestIdentity,
  } = useAuth();

  const cacheKey = `progression:${isAuthenticated && user?.id ? user.id : guestSession?.id || 'guest'}`;
  const [bundle, setBundle] = useState(() => getCachedSync(cacheKey, 1000 * 60 * 60 * 24));
  const [loading, setLoading] = useState(() => !getCachedSync(cacheKey, 1000 * 60 * 60 * 24));
  const [busyAction, setBusyAction] = useState(false);
  const [claimingIds, setClaimingIds] = useState(() => new Set());
  const [error, setError] = useState(null);
  const [toasts, setToasts] = useState([]);
  const [starterModalOpen, setStarterModalOpen] = useState(false);
  const [activeMilestoneLevel, setActiveMilestoneLevel] = useState(null);
  const [activeMysteryLevel, setActiveMysteryLevel] = useState(null);
  const [revealedMysteryPokemon, setRevealedMysteryPokemon] = useState(null);
  const [arceusRevealOpen, setArceusRevealOpen] = useState(false);
  const reportedMatchesRef = useRef(new Set());
  const claimingIdsRef = useRef(new Set());
  const bundleRef = useRef(bundle);
  const confirmedServerXpRef = useRef(Number(bundle?.progression?.total_xp || 0));
  const pendingOptimisticXpMapRef = useRef(new Map());
  const backgroundSyncTimerRef = useRef(null);

  useEffect(() => {
    bundleRef.current = bundle;
  }, [bundle]);

  useEffect(() => {
    return () => {
      if (backgroundSyncTimerRef.current) {
        clearTimeout(backgroundSyncTimerRef.current);
      }
    };
  }, []);

  const persistBundleToCache = useCallback(
    (nextBundle) => {
      if (!nextBundle) return;
      setCachedValue(cacheKey, nextBundle, 'local');
      // Also keep pl_profile_cache_v1 XP/level warm if cached
      try {
        const cachedProfile = getCachedSync(PROFILE_CACHE_KEY, 1000 * 60 * 60 * 24);
        if (cachedProfile && typeof cachedProfile === 'object' && nextBundle.progression) {
          setCachedValue(
            PROFILE_CACHE_KEY,
            {
              ...cachedProfile,
              level: nextBundle.progression.level,
              total_xp: nextBundle.progression.total_xp,
            },
            'local'
          );
        }
      } catch {
        // Ignore optional profile cache sync errors
      }
    },
    [cacheKey]
  );

  const commitBundle = useCallback(
    (updater) => {
      setBundle((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        bundleRef.current = next;
        if (next) persistBundleToCache(next);
        return next;
      });
    },
    [persistBundleToCache]
  );

  const getEffectiveTotalXp = useCallback(() => {
    let pendingSum = 0;
    for (const val of pendingOptimisticXpMapRef.current.values()) {
      pendingSum += Number(val || 0);
    }
    return Math.max(0, Number(confirmedServerXpRef.current || 0) + pendingSum);
  }, []);

  const lockClaimKeys = useCallback((keys) => {
    const arr = Array.isArray(keys) ? keys : [keys];
    let addedAny = false;
    for (const k of arr) {
      if (!claimingIdsRef.current.has(k)) {
        claimingIdsRef.current.add(k);
        addedAny = true;
      }
    }
    if (addedAny) {
      setClaimingIds(new Set(claimingIdsRef.current));
    }
  }, []);

  const unlockClaimKeys = useCallback((keys) => {
    const arr = Array.isArray(keys) ? keys : [keys];
    let removedAny = false;
    for (const k of arr) {
      if (claimingIdsRef.current.delete(k)) {
        removedAny = true;
      }
    }
    if (removedAny) {
      setClaimingIds(new Set(claimingIdsRef.current));
    }
  }, []);

  const isClaimingKey = useCallback(
    (key) => claimingIds.has(key),
    [claimingIds]
  );

  const pushToast = useCallback((toast) => {
    const id = `pt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const entry = { id, createdAt: Date.now(), ...toast };
    setToasts((prev) => [entry, ...prev].slice(0, 4));
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 6500);
  }, []);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const refreshProgression = useCallback(async ({ silent = false } = {}) => {
    const cached = getCachedSync(cacheKey, 1000 * 60 * 60 * 24);
    if (!silent) {
      if (cached) {
        setBundle((prev) => prev || cached);
        setLoading(false);
      } else {
        setLoading(true);
      }
      setError(null);
    }
    try {
      const next = await fetchTrainerProgressionBundle({ isAuthenticated });
      if (next) {
        // Never overwrite an active in-flight optimistic claim during a background sync
        if (claimingIdsRef.current.size === 0 && pendingOptimisticXpMapRef.current.size === 0) {
          confirmedServerXpRef.current = Number(next?.progression?.total_xp || 0);
          commitBundle(next);
        }
      }
      return next;
    } catch (err) {
      if (!silent) setError(err.message);
      return cached || null;
    } finally {
      if (!silent) setLoading(false);
    }
  }, [cacheKey, isAuthenticated, commitBundle]);

  /**
   * Trailing-edge debounced quiet background refresh (450ms) so rapid claims of
   * 2-5 missions trigger at most ONE quiet ledger/achievement reconciliation
   * after all in-flight claims settle — zero overlapping waterfalls.
   */
  const scheduleBackgroundProgressionSync = useCallback(() => {
    if (backgroundSyncTimerRef.current) {
      clearTimeout(backgroundSyncTimerRef.current);
    }
    backgroundSyncTimerRef.current = setTimeout(() => {
      backgroundSyncTimerRef.current = null;
      if (claimingIdsRef.current.size > 0 || pendingOptimisticXpMapRef.current.size > 0) {
        scheduleBackgroundProgressionSync();
        return;
      }
      const runSync = () => {
        void refreshProgression({ silent: true });
      };
      if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
        window.requestIdleCallback(runSync, { timeout: 1200 });
      } else {
        runSync();
      }
    }, 450);
  }, [refreshProgression]);

  useEffect(() => {
    if (authLoading) return;
    refreshProgression();
  }, [authLoading, isAuthenticated, isRegistered, guestSession?.id, refreshProgression]);

  const handleGrantSideEffects = useCallback(
    (res, fallbackLabel = null) => {
      if (!res) return;
      const grant = res.grant || {};
      const xpAwarded = Number(res.xp_awarded ?? grant.xp_awarded ?? 0);
      const lvlBefore = Number(grant.level_before ?? bundle?.progression?.level ?? 1);
      const lvlAfter = Number(grant.level_after ?? res.bundle?.progression?.level ?? lvlBefore);

      if (xpAwarded > 0) {
        if (lvlAfter <= lvlBefore) {
          playSound('reward.xp');
        }
        pushToast({
          kind: 'xp',
          title: fallbackLabel ? `+${xpAwarded} XP · ${fallbackLabel}` : `+${xpAwarded} XP Earned`,
          subtitle: res.anti_abuse_note || null,
        });
      } else if (res.anti_abuse_note) {
        pushToast({
          kind: 'info',
          title: 'Match Recorded',
          subtitle: res.anti_abuse_note,
        });
      }

      if (lvlAfter > lvlBefore) {
        playSound('reward.level_up', { forceGesture: false });
        const crossed = getCrossedMilestoneLevels(lvlBefore, lvlAfter);
        pushToast({
          kind: 'level_up',
          title: `Level Up! Trainer Lv.${lvlAfter}`,
          subtitle:
            crossed.length > 0
              ? `Milestone reward unlocked at Level ${crossed.join(', ')}!`
              : 'Your Trainer Rank increased.',
        });
        if (crossed.includes(100)) {
          setArceusRevealOpen(true);
        }
      }

      const achList = Array.isArray(res.achievements_unlocked) ? res.achievements_unlocked : [];
      if (achList.length > 0) {
        playSound('achievement.unlocked');
      }
      for (const a of achList) {
        pushToast({
          kind: 'achievement',
          title: `Achievement: ${a.name}`,
          subtitle: `+${a.xp_reward} Bonus XP unlocked`,
        });
      }
    },
    [bundle?.progression?.level, pushToast]
  );

  const selectStarter = useCallback(
    async (pokemonId) => {
      setBusyAction(true);
      setError(null);
      try {
        const next = await selectStarterPokemon({ pokemonId, isAuthenticated });
        setBundle(next);
        setStarterModalOpen(false);
        playSound('matchVictory', { forceGesture: true });
        if (isAuthenticated) {
          await refreshProfile();
        } else {
          const starter = LEVEL_1_STARTERS.find((s) => s.id === Number(pokemonId));
          if (starter) {
            updateGuestIdentity({
              avatarKey: starter.avatarKey,
              avatarUrl: starter.artworkUrl,
            });
          }
        }
        pushToast({
          kind: 'reward',
          title: 'Partner Starter Joined Collection!',
          subtitle: 'Equipped as your Trainer avatar and unlocked starter evolution line.',
        });
        return next;
      } catch (err) {
        setError(err.message);
        throw err;
      } finally {
        setBusyAction(false);
      }
    },
    [isAuthenticated, refreshProfile, updateGuestIdentity, pushToast]
  );

  const claimMilestone = useCallback(
    async (milestoneLevel, chosenPokemonId) => {
      const mLvl = Number(milestoneLevel);
      const pid = Number(chosenPokemonId);
      const lockKey = `milestone:${mLvl}`;
      if (claimingIdsRef.current.has(lockKey)) {
        return null;
      }

      lockClaimKeys(lockKey);
      setError(null);

      // Frame 1: instant optimistic update + audio + modal close (<16ms)
      const currentBundle = bundleRef.current;
      const msRow = (currentBundle?.milestones || []).find(
        (m) => Number(m.milestone_level) === mLvl
      );
      const optionMeta =
        (msRow?.options_detail || []).find((o) => Number(o.id) === pid) ||
        hydratePokemonSummary(pid);

      const nowIso = new Date().toISOString();
      let existedInCollectionBefore = false;

      if (currentBundle) {
        const applied = applyOptimisticMilestoneClaim(currentBundle, mLvl, pid, {
          chosenMeta: optionMeta,
          nowIso,
        });
        existedInCollectionBefore = applied.existedInCollectionBefore;
        commitBundle(applied.nextBundle);
      }

      setActiveMilestoneLevel(null);
      playSfx('sfx-reward-coins');
      pushToast({
        kind: 'reward',
        title: `Level ${mLvl} Milestone Claimed!`,
        subtitle: `${optionMeta?.display_name || 'New Pokémon'} added to your Collection & PokéBox.`,
      });

      try {
        const res = await claimMilestoneReward({
          milestoneLevel: mLvl,
          chosenPokemonId: pid,
          isAuthenticated,
        });

        if (res?.fastDelta) {
          commitBundle((prev) =>
            reconcileFastMilestoneDelta(prev, {
              milestoneLevel: res.milestone_level ?? mLvl,
              selectedPokemonId: res.selected_pokemon_id ?? pid,
              claimedAt: res.claimed_at || nowIso,
              unlockedPokemon: res.unlocked_pokemon || null,
            })
          );
          scheduleBackgroundProgressionSync();
        } else if (res?.progression) {
          confirmedServerXpRef.current = Number(res.progression.total_xp || confirmedServerXpRef.current);
          commitBundle(res);
        }

        return res;
      } catch (err) {
        if (isAlreadyClaimedError(err)) {
          scheduleBackgroundProgressionSync();
          return null;
        }
        // Atomic rollback of ONLY this milestone
        console.error('[Claim]', { kind: 'milestone', id: mLvl, chosenPokemonId: pid, error: err });
        commitBundle((prev) =>
          revertOptimisticMilestoneClaim(prev, mLvl, pid, existedInCollectionBefore)
        );
        setError(err.message);
        pushToast({
          kind: 'error',
          title: 'Could not claim — please retry',
          subtitle: err?.message || `Level ${mLvl} milestone could not be saved.`,
          actionLabel: 'Retry',
          onAction: () => {
            void claimMilestone(mLvl, pid);
          },
        });
        throw err;
      } finally {
        unlockClaimKeys(lockKey);
      }
    },
    [
      isAuthenticated,
      lockClaimKeys,
      unlockClaimKeys,
      commitBundle,
      pushToast,
      scheduleBackgroundProgressionSync,
    ]
  );

  const revealMysteryMilestone = useCallback(
    async (milestoneLevel) => {
      const mLvl = Number(milestoneLevel);
      const lockKey = `mystery:${mLvl}`;
      if (claimingIdsRef.current.has(lockKey)) return null;

      lockClaimKeys(lockKey);
      setError(null);
      try {
        const res = await revealMysteryMilestoneReward({
          milestoneLevel: mLvl,
          isAuthenticated,
        });
        if (res?.bundle) {
          confirmedServerXpRef.current = Number(
            res.bundle?.progression?.total_xp || confirmedServerXpRef.current
          );
          commitBundle(res.bundle);
        }
        if (res?.revealed_pokemon) {
          setRevealedMysteryPokemon(res.revealed_pokemon);
          playSfx('sfx-reward-coins');
          pushToast({
            kind: 'reward',
            title: `Mystery Revealed: ${res.revealed_pokemon.display_name}!`,
            subtitle: `Level ${mLvl} Mystery Reward permanently added to your collection.`,
          });
        }
        return res;
      } catch (err) {
        console.error('[Claim]', { kind: 'mystery', id: mLvl, error: err });
        setError(err.message);
        throw err;
      } finally {
        unlockClaimKeys(lockKey);
      }
    },
    [isAuthenticated, lockClaimKeys, unlockClaimKeys, commitBundle, pushToast]
  );

  const equipAvatar = useCallback(
    async (pokemon) => {
      setBusyAction(true);
      setError(null);
      try {
        await equipCollectionAvatar({
          pokemonId: pokemon.pokemon_id || pokemon.id,
          pokemonName: pokemon.name,
          isAuthenticated,
        });
        if (isAuthenticated) {
          await refreshProfile();
        } else {
          updateGuestIdentity({
            avatarKey: pokemon.name || 'pikachu',
            avatarUrl: pokemon.official_artwork_url,
          });
        }
        await refreshProgression();
        pushToast({
          kind: 'reward',
          title: `${pokemon.display_name || 'Pokémon'} Equipped`,
          subtitle: 'Updated your active Trainer profile avatar.',
        });
      } catch (err) {
        setError(err.message);
        throw err;
      } finally {
        setBusyAction(false);
      }
    },
    [isAuthenticated, refreshProfile, updateGuestIdentity, refreshProgression, pushToast]
  );

  const claimDailyMission = useCallback(
    async (missionKey) => {
      const lockKey = `daily:${missionKey}`;
      if (claimingIdsRef.current.has(lockKey)) {
        return null;
      }

      const currentBundle = bundleRef.current;
      const targetMission = (currentBundle?.dailyMissions || []).find(
        (m) => m.mission_key === missionKey
      );
      if (targetMission && (!targetMission.is_completed || targetMission.claimed_at)) {
        return null;
      }

      lockClaimKeys(lockKey);
      setError(null);

      // Frame 1: Instant optimistic update + sfx-reward-coins BEFORE await (<16ms)
      const nowIso = new Date().toISOString();
      const prevLevel = Number(currentBundle?.progression?.level || 1);
      if (pendingOptimisticXpMapRef.current.size === 0 && currentBundle?.progression) {
        confirmedServerXpRef.current = Number(currentBundle.progression.total_xp || 0);
      }
      const optimisticReward = Math.max(0, Number(targetMission?.xp_reward || 0));
      pendingOptimisticXpMapRef.current.set(lockKey, optimisticReward);
      const nextDisplayedXp = getEffectiveTotalXp();

      if (currentBundle) {
        const { nextBundle } = applyOptimisticDailyClaims(currentBundle, [missionKey], {
          nowIso,
          effectiveTotalXp: nextDisplayedXp,
        });
        commitBundle(nextBundle);
      }

      playSfx('sfx-reward-coins');

      try {
        const res = await claimDailyMissionReward({ missionKey, isAuthenticated });
        pendingOptimisticXpMapRef.current.delete(lockKey);

        const grant = res?.grant || {};
        const serverTotalXp = Number(
          grant.total_xp ?? res?.bundle?.progression?.total_xp ?? NaN
        );
        if (Number.isFinite(serverTotalXp) && serverTotalXp >= 0) {
          confirmedServerXpRef.current = Math.max(confirmedServerXpRef.current, serverTotalXp);
        }
        const reconciledXp = getEffectiveTotalXp();

        if (res?.fastDelta || !res?.bundle) {
          commitBundle((prev) =>
            reconcileFastMissionDelta(prev, {
              dailyKeys: [missionKey],
              claimedAt: res?.claimed_at || nowIso,
              effectiveTotalXp: reconciledXp,
            })
          );
        } else if (pendingOptimisticXpMapRef.current.size === 0) {
          commitBundle(res.bundle);
        } else {
          commitBundle((prev) =>
            reconcileFastMissionDelta(prev, {
              dailyKeys: [missionKey],
              claimedAt: res?.claimed_at || nowIso,
              effectiveTotalXp: reconciledXp,
            })
          );
        }

        const xpAwarded = Number(grant.xp_awarded ?? (res?.duplicate ? 0 : optimisticReward));
        const lvlAfter = Number(
          grant.level_after ?? bundleRef.current?.progression?.level ?? prevLevel
        );
        if (xpAwarded > 0) {
          pushToast({
            kind: 'xp',
            title: `+${xpAwarded} XP · Daily Mission`,
            subtitle: targetMission?.title || null,
          });
        }
        if (lvlAfter > prevLevel) {
          handleGrantSideEffects(
            {
              xp_awarded: 0,
              grant: { level_before: prevLevel, level_after: lvlAfter },
              achievements_unlocked: res?.achievements_unlocked,
            },
            'Daily Mission'
          );
        }

        scheduleBackgroundProgressionSync();
        return res;
      } catch (err) {
        pendingOptimisticXpMapRef.current.delete(lockKey);
        if (isAlreadyClaimedError(err)) {
          scheduleBackgroundProgressionSync();
          return { duplicate: true };
        }
        console.error('[Claim]', { kind: 'daily_mission', id: missionKey, error: err });
        const revertedXp = getEffectiveTotalXp();
        commitBundle((prev) =>
          revertOptimisticMissionClaims(prev, {
            dailyKeys: [missionKey],
            effectiveTotalXp: revertedXp,
          })
        );
        setError(err.message);
        pushToast({
          kind: 'error',
          title: 'Could not claim — please retry',
          subtitle: err?.message || 'Daily mission claim did not reach the server.',
          actionLabel: 'Retry',
          onAction: () => {
            void claimDailyMission(missionKey);
          },
        });
        return null;
      } finally {
        unlockClaimKeys(lockKey);
      }
    },
    [
      isAuthenticated,
      lockClaimKeys,
      unlockClaimKeys,
      getEffectiveTotalXp,
      commitBundle,
      pushToast,
      handleGrantSideEffects,
      scheduleBackgroundProgressionSync,
    ]
  );

  const claimWeeklyChallenge = useCallback(
    async (challengeKey) => {
      const lockKey = `weekly:${challengeKey}`;
      if (claimingIdsRef.current.has(lockKey)) {
        return null;
      }

      const currentBundle = bundleRef.current;
      const targetChallenge = (currentBundle?.weeklyChallenges || []).find(
        (c) => c.challenge_key === challengeKey
      );
      if (targetChallenge && (!targetChallenge.is_completed || targetChallenge.claimed_at)) {
        return null;
      }

      lockClaimKeys(lockKey);
      setError(null);

      // Frame 1: Instant optimistic update + sfx-reward-coins BEFORE await (<16ms)
      const nowIso = new Date().toISOString();
      const prevLevel = Number(currentBundle?.progression?.level || 1);
      if (pendingOptimisticXpMapRef.current.size === 0 && currentBundle?.progression) {
        confirmedServerXpRef.current = Number(currentBundle.progression.total_xp || 0);
      }
      const optimisticReward = Math.max(0, Number(targetChallenge?.xp_reward || 0));
      pendingOptimisticXpMapRef.current.set(lockKey, optimisticReward);
      const nextDisplayedXp = getEffectiveTotalXp();

      if (currentBundle) {
        const { nextBundle } = applyOptimisticWeeklyClaims(currentBundle, [challengeKey], {
          nowIso,
          effectiveTotalXp: nextDisplayedXp,
        });
        commitBundle(nextBundle);
      }

      playSfx('sfx-reward-coins');

      try {
        const res = await claimWeeklyChallengeReward({ challengeKey, isAuthenticated });
        pendingOptimisticXpMapRef.current.delete(lockKey);

        const grant = res?.grant || {};
        const serverTotalXp = Number(
          grant.total_xp ?? res?.bundle?.progression?.total_xp ?? NaN
        );
        if (Number.isFinite(serverTotalXp) && serverTotalXp >= 0) {
          confirmedServerXpRef.current = Math.max(confirmedServerXpRef.current, serverTotalXp);
        }
        const reconciledXp = getEffectiveTotalXp();

        if (res?.fastDelta || !res?.bundle) {
          commitBundle((prev) =>
            reconcileFastMissionDelta(prev, {
              weeklyKeys: [challengeKey],
              claimedAt: res?.claimed_at || nowIso,
              effectiveTotalXp: reconciledXp,
            })
          );
        } else if (pendingOptimisticXpMapRef.current.size === 0) {
          commitBundle(res.bundle);
        } else {
          commitBundle((prev) =>
            reconcileFastMissionDelta(prev, {
              weeklyKeys: [challengeKey],
              claimedAt: res?.claimed_at || nowIso,
              effectiveTotalXp: reconciledXp,
            })
          );
        }

        const xpAwarded = Number(grant.xp_awarded ?? (res?.duplicate ? 0 : optimisticReward));
        const lvlAfter = Number(
          grant.level_after ?? bundleRef.current?.progression?.level ?? prevLevel
        );
        if (xpAwarded > 0) {
          pushToast({
            kind: 'xp',
            title: `+${xpAwarded} XP · Weekly Challenge`,
            subtitle: targetChallenge?.title || null,
          });
        }
        if (lvlAfter > prevLevel) {
          handleGrantSideEffects(
            {
              xp_awarded: 0,
              grant: { level_before: prevLevel, level_after: lvlAfter },
              achievements_unlocked: res?.achievements_unlocked,
            },
            'Weekly Challenge'
          );
        }

        scheduleBackgroundProgressionSync();
        return res;
      } catch (err) {
        pendingOptimisticXpMapRef.current.delete(lockKey);
        if (isAlreadyClaimedError(err)) {
          scheduleBackgroundProgressionSync();
          return { duplicate: true };
        }
        console.error('[Claim]', { kind: 'weekly_challenge', id: challengeKey, error: err });
        const revertedXp = getEffectiveTotalXp();
        commitBundle((prev) =>
          revertOptimisticMissionClaims(prev, {
            weeklyKeys: [challengeKey],
            effectiveTotalXp: revertedXp,
          })
        );
        setError(err.message);
        pushToast({
          kind: 'error',
          title: 'Could not claim — please retry',
          subtitle: err?.message || 'Weekly challenge claim did not reach the server.',
          actionLabel: 'Retry',
          onAction: () => {
            void claimWeeklyChallenge(challengeKey);
          },
        });
        return null;
      } finally {
        unlockClaimKeys(lockKey);
      }
    },
    [
      isAuthenticated,
      lockClaimKeys,
      unlockClaimKeys,
      getEffectiveTotalXp,
      commitBundle,
      pushToast,
      handleGrantSideEffects,
      scheduleBackgroundProgressionSync,
    ]
  );

  const claimAllReadyMissions = useCallback(
    async (scope = 'all') => {
      const normalizedScope = ['daily', 'weekly', 'all'].includes(scope) ? scope : 'all';
      const currentBundle = bundleRef.current;
      if (!currentBundle) return null;

      const readyDaily =
        normalizedScope === 'all' || normalizedScope === 'daily'
          ? (currentBundle.dailyMissions || []).filter(
              (m) => m.is_completed && !m.claimed_at && !claimingIdsRef.current.has(`daily:${m.mission_key}`)
            )
          : [];
      const readyWeekly =
        normalizedScope === 'all' || normalizedScope === 'weekly'
          ? (currentBundle.weeklyChallenges || []).filter(
              (c) => c.is_completed && !c.claimed_at && !claimingIdsRef.current.has(`weekly:${c.challenge_key}`)
            )
          : [];

      const dailyKeys = readyDaily.map((m) => m.mission_key);
      const weeklyKeys = readyWeekly.map((c) => c.challenge_key);
      if (dailyKeys.length === 0 && weeklyKeys.length === 0) return null;

      const batchLockKey = `batch:${normalizedScope}:${Date.now()}`;
      const lockKeys = [
        batchLockKey,
        ...dailyKeys.map((k) => `daily:${k}`),
        ...weeklyKeys.map((k) => `weekly:${k}`),
      ];
      lockClaimKeys(lockKeys);
      setError(null);

      // Frame 1: optimistically flip all ready cards + bump total XP + single sfx-reward-coins
      const nowIso = new Date().toISOString();
      const prevLevel = Number(currentBundle?.progression?.level || 1);
      if (pendingOptimisticXpMapRef.current.size === 0 && currentBundle?.progression) {
        confirmedServerXpRef.current = Number(currentBundle.progression.total_xp || 0);
      }
      const combinedReward =
        readyDaily.reduce((sum, m) => sum + Math.max(0, Number(m.xp_reward || 0)), 0) +
        readyWeekly.reduce((sum, c) => sum + Math.max(0, Number(c.xp_reward || 0)), 0);

      pendingOptimisticXpMapRef.current.set(batchLockKey, combinedReward);
      const nextDisplayedXp = getEffectiveTotalXp();

      commitBundle((prev) => {
        let updated = prev;
        if (dailyKeys.length > 0) {
          updated = applyOptimisticDailyClaims(updated, dailyKeys, {
            nowIso,
            effectiveTotalXp: nextDisplayedXp,
          }).nextBundle;
        }
        if (weeklyKeys.length > 0) {
          updated = applyOptimisticWeeklyClaims(updated, weeklyKeys, {
            nowIso,
            effectiveTotalXp: nextDisplayedXp,
          }).nextBundle;
        }
        return updated;
      });

      playSfx('sfx-reward-coins');

      try {
        const res = await claimAllReadyMissionsReward({
          scope: normalizedScope,
          dailyKeys,
          weeklyKeys,
          isAuthenticated,
        });
        pendingOptimisticXpMapRef.current.delete(batchLockKey);

        const grant = res?.grant || {};
        const serverTotalXp = Number(
          grant.total_xp ?? res?.bundle?.progression?.total_xp ?? NaN
        );
        if (Number.isFinite(serverTotalXp) && serverTotalXp >= 0) {
          confirmedServerXpRef.current = Math.max(confirmedServerXpRef.current, serverTotalXp);
        }
        const reconciledXp = getEffectiveTotalXp();

        commitBundle((prev) =>
          reconcileFastMissionDelta(prev, {
            dailyKeys,
            weeklyKeys,
            claimedAt: res?.claimed_at || nowIso,
            effectiveTotalXp: reconciledXp,
          })
        );

        const totalAwarded = Number(grant.xp_awarded ?? combinedReward);
        const totalCount = dailyKeys.length + weeklyKeys.length;
        const lvlAfter = Number(
          grant.level_after ?? bundleRef.current?.progression?.level ?? prevLevel
        );
        if (totalAwarded > 0) {
          pushToast({
            kind: 'xp',
            title: `+${totalAwarded} XP · Claimed ${totalCount} Rewards`,
            subtitle:
              normalizedScope === 'daily'
                ? 'All completed Daily Missions claimed.'
                : normalizedScope === 'weekly'
                  ? 'All completed Weekly Challenges claimed.'
                  : 'All completed missions claimed.',
          });
        }
        if (lvlAfter > prevLevel) {
          handleGrantSideEffects({
            xp_awarded: 0,
            grant: { level_before: prevLevel, level_after: lvlAfter },
          });
        }

        scheduleBackgroundProgressionSync();
        return res;
      } catch (err) {
        pendingOptimisticXpMapRef.current.delete(batchLockKey);
        if (isAlreadyClaimedError(err)) {
          scheduleBackgroundProgressionSync();
          return { duplicate: true };
        }
        console.error('[Claim]', { kind: `claim_all_${normalizedScope}`, id: batchLockKey, error: err });
        const revertedXp = getEffectiveTotalXp();
        commitBundle((prev) =>
          revertOptimisticMissionClaims(prev, {
            dailyKeys,
            weeklyKeys,
            effectiveTotalXp: revertedXp,
          })
        );
        setError(err.message);
        pushToast({
          kind: 'error',
          title: 'Could not claim — please retry',
          subtitle: err?.message || 'Batch claim could not reach the server.',
          actionLabel: 'Retry',
          onAction: () => {
            void claimAllReadyMissions(normalizedScope);
          },
        });
        return null;
      } finally {
        unlockClaimKeys(lockKeys);
      }
    },
    [
      isAuthenticated,
      lockClaimKeys,
      unlockClaimKeys,
      getEffectiveTotalXp,
      commitBundle,
      pushToast,
      handleGrantSideEffects,
      scheduleBackgroundProgressionSync,
    ]
  );

  const submitMatchResult = useCallback(
    async (payload) => {
      const dedupeKey = `${payload?.mode || 'unknown'}:${payload?.matchId || ''}`;
      if (!payload?.matchId || reportedMatchesRef.current.has(dedupeKey)) {
        return null;
      }
      reportedMatchesRef.current.add(dedupeKey);
      try {
        const res = await submitProgressionMatchEvent({
          ...payload,
          isAuthenticated,
        });
        if (res?.bundle) setBundle(res.bundle);
        if (!res?.duplicate) {
          handleGrantSideEffects(res);
        }
        return res;
      } catch {
        // Non-blocking: allow gameplay to continue smoothly if offline/unmigrated
        return null;
      }
    },
    [isAuthenticated, handleGrantSideEffects]
  );

  const recordPokedexInspection = useCallback(
    async (pokemonId) => {
      try {
        const res = await recordPokedexInspectionEvent({ pokemonId, isAuthenticated });
        if (res?.recorded) {
          refreshProgression();
        }
        return res;
      } catch {
        return null;
      }
    },
    [isAuthenticated, refreshProgression]
  );

  const pendingMilestones = useMemo(
    () =>
      (bundle?.milestones || []).filter(
        (m) => m.status === 'pending' && m.tier_key !== 'mystery' && m.tier_key !== 'ultimate_mystery'
      ),
    [bundle?.milestones]
  );

  const pendingMysteryMilestones = useMemo(
    () =>
      (bundle?.milestones || []).filter(
        (m) => m.status === 'pending' && m.tier_key === 'mystery'
      ),
    [bundle?.milestones]
  );

  const starterPending = useMemo(
    () => Boolean(bundle && !bundle.progression?.starter_pokemon_id),
    [bundle]
  );

  const level100RewardEntry = useMemo(
    () =>
      Number(bundle?.progression?.level || 1) >= 100
        ? (bundle?.collection || []).find(
            (c) => Number(c.milestone_level) === 100 || c.unlock_source === 'level_100'
          ) || null
        : null,
    [bundle?.collection, bundle?.progression?.level]
  );

  const arceusUnlocked = useMemo(
    () => Boolean(level100RewardEntry),
    [level100RewardEntry]
  );

  return (
    <ProgressionContext.Provider
      value={{
        bundle,
        loading,
        busyAction,
        claimingIds,
        isClaimingKey,
        error,
        toasts,
        starterPending,
        pendingMilestones,
        pendingMysteryMilestones,
        level100RewardEntry,
        arceusUnlocked,
        starterModalOpen,
        setStarterModalOpen,
        activeMilestoneLevel,
        setActiveMilestoneLevel,
        activeMysteryLevel,
        setActiveMysteryLevel,
        revealedMysteryPokemon,
        setRevealedMysteryPokemon,
        arceusRevealOpen,
        setArceusRevealOpen,
        refreshProgression,
        selectStarter,
        claimMilestone,
        revealMysteryMilestone,
        equipAvatar,
        claimDailyMission,
        claimWeeklyChallenge,
        claimAllReadyMissions,
        submitMatchResult,
        recordPokedexInspection,
        pushToast,
        dismissToast,
      }}
    >
      {children}
    </ProgressionContext.Provider>
  );
}

const FALLBACK_PROGRESSION_CTX = {
  bundle: null,
  loading: false,
  busyAction: false,
  claimingIds: new Set(),
  isClaimingKey: () => false,
  error: null,
  toasts: [],
  starterPending: false,
  pendingMilestones: [],
  pendingMysteryMilestones: [],
  level100RewardEntry: null,
  arceusUnlocked: false,
  starterModalOpen: false,
  setStarterModalOpen: () => {},
  activeMilestoneLevel: null,
  setActiveMilestoneLevel: () => {},
  activeMysteryLevel: null,
  setActiveMysteryLevel: () => {},
  revealedMysteryPokemon: null,
  setRevealedMysteryPokemon: () => {},
  arceusRevealOpen: false,
  setArceusRevealOpen: () => {},
  refreshProgression: async () => null,
  selectStarter: async () => null,
  claimMilestone: async () => null,
  revealMysteryMilestone: async () => null,
  equipAvatar: async () => null,
  claimDailyMission: async () => null,
  claimWeeklyChallenge: async () => null,
  claimAllReadyMissions: async () => null,
  submitMatchResult: async () => null,
  recordPokedexInspection: async () => null,
  pushToast: () => {},
  dismissToast: () => {},
};

export function useProgression() {
  const ctx = useContext(ProgressionContext);
  return ctx || FALLBACK_PROGRESSION_CTX;
}
