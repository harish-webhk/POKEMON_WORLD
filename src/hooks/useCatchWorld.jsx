import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_DESTINATION_ID,
  DESTINATIONS,
  LEGENDARY_COOLDOWN_MINUTES,
  RARITY_META,
} from '../catch/world/worldConfig.js';
import { getWorldState, periodDateString } from '../catch/world/worldClock.js';
import {
  createEmptyExplorationState,
  claimMilestone as claimMilestoneLocal,
  claimMission as claimMissionLocal,
  getExplorationStats,
  getMilestoneBoard,
  getMissionBoard,
  recordCaught as recordCaughtLocal,
  recordSeen as recordSeenLocal,
  recordVisit as recordVisitLocal,
  setLegendaryCooldown,
} from '../catch/world/explorationStore.js';
import {
  createEncounterIndex,
  getHabitatNativeSpecies,
} from '../catch/world/habitatEngine.js';
import { resolveCaptureLocally } from '../catch/world/captureEngine.js';
import {
  canUseRemote,
  fetchRemoteExplorationState,
  getCatalogSync,
  issueEncounters,
  loadCatchCatalog,
  readLocalExplorationState,
  rpcAttemptCatch,
  rpcClaimMilestone,
  rpcClaimMission,
  rpcMarkSeen,
  rpcMissionBoard,
  rpcSummary,
  syncServerClock,
  worldNow,
  writeLocalExplorationState,
} from '../services/catchWorldService.js';
import { useAuth } from './useAuth.jsx';
import { usePokemonStorage } from './usePokemonStorage.jsx';
import { isSupabaseConfigured, supabase } from '../services/supabaseClient.js';

/**
 * Merges historical catches from `caughtList` / `caughtDexRegistry` into `discoveries`
 * so existing players never lose prior Pokédex progress when upgrading to PokéCatch 2.0.
 */
function mergeExistingCatchesIntoState(state, caughtList, caughtDexRegistry) {
  const nextDisc = { ...(state.discoveries || {}) };
  let changed = false;

  Object.values(caughtDexRegistry || {}).forEach((rec) => {
    const pid = Number(rec?.species_id || rec?.pokemon_id || 0);
    if (!pid || pid <= 0) return;
    if (!nextDisc[pid]) {
      changed = true;
      nextDisc[pid] = {
        pokemon_id: pid,
        species_id: pid,
        name: rec.name || String(rec.display_name || pid).toLowerCase(),
        display_name: rec.display_name || `#${pid}`,
        primary_type: rec.primary_type || 'normal',
        secondary_type: rec.secondary_type || null,
        artwork_url:
          rec.artwork_url ||
          `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${pid}.png`,
        best_rarity: 'common',
        caught: true,
        times_seen: Math.max(1, Number(rec.times_caught || 1)),
        times_caught: Math.max(1, Number(rec.times_caught || 1)),
        first_seen_at: rec.first_caught_at ? new Date(rec.first_caught_at).getTime() : Date.now(),
        first_seen_destination: null,
        first_seen_conditions: null,
        first_caught_at: rec.first_caught_at ? new Date(rec.first_caught_at).getTime() : Date.now(),
        first_caught_destination: null,
      };
    } else if (!nextDisc[pid].caught) {
      changed = true;
      nextDisc[pid] = {
        ...nextDisc[pid],
        caught: true,
        times_caught: Math.max(1, Number(nextDisc[pid].times_caught || 0)),
        first_caught_at:
          nextDisc[pid].first_caught_at ||
          (rec.first_caught_at ? new Date(rec.first_caught_at).getTime() : Date.now()),
      };
    }
  });

  (caughtList || []).forEach((p) => {
    if (!p || p.is_fusion) return;
    const pid = Number(p.pokemon_id || p.species_id || 0);
    if (!pid || pid <= 0) return;
    if (!nextDisc[pid]) {
      changed = true;
      const ts = p.caught_at ? new Date(p.caught_at).getTime() : Date.now();
      nextDisc[pid] = {
        pokemon_id: pid,
        species_id: Number(p.species_id || pid),
        name: p.name || String(p.display_name || pid).toLowerCase(),
        display_name: String(p.display_name || `#${pid}`).replace(/^Shiny\s+/i, ''),
        primary_type: p.primary_type || 'normal',
        secondary_type: p.secondary_type || null,
        artwork_url:
          p.artwork_url ||
          `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${pid}.png`,
        best_rarity: 'common',
        caught: true,
        times_seen: 1,
        times_caught: 1,
        first_seen_at: ts,
        first_seen_destination: p.caught_biome || null,
        first_seen_conditions: null,
        first_caught_at: ts,
        first_caught_destination: p.caught_biome || null,
      };
    }
  });

  return changed ? { ...state, discoveries: nextDisc } : state;
}

export function useCatchWorld() {
  const { user, isRegistered } = useAuth();
  const userId = isRegistered && user?.id ? user.id : null;
  const {
    caughtList,
    caughtDexRegistry,
    isSpeciesCaught,
    adjustPokeCoins,
    registerPokedexCatchOnly,
  } = usePokemonStorage();

  const [destinationId, setDestinationId] = useState(DEFAULT_DESTINATION_ID);
  const [catalogState, setCatalogState] = useState(() => getCatalogSync());
  const [clockTick, setClockTick] = useState(() => worldNow());
  const [explorationState, setExplorationState] = useState(() =>
    mergeExistingCatchesIntoState(
      readLocalExplorationState(userId, createEmptyExplorationState),
      caughtList,
      caughtDexRegistry
    )
  );
  const [remoteMissions, setRemoteMissions] = useState(null);
  const [remoteMilestones, setRemoteMilestones] = useState(null);
  const [remoteCatalogueTotal, setRemoteCatalogueTotal] = useState(null);
  const [worldSource, setWorldSource] = useState('local');
  const [toast, setToast] = useState(null);

  const seenUidsRef = useRef(new Set());
  const stateRef = useRef(explorationState);
  useEffect(() => {
    stateRef.current = explorationState;
  }, [explorationState]);

  const showToast = useCallback((payload) => {
    setToast(payload);
    if (typeof window !== 'undefined') {
      window.setTimeout(() => {
        setToast((cur) => (cur === payload ? null : cur));
      }, 3600);
    }
  }, []);

  // Load full catalogue & sync server clock once
  useEffect(() => {
    let cancelled = false;
    loadCatchCatalog().then((res) => {
      if (!cancelled && res?.items?.length) setCatalogState(res);
    });
    syncServerClock().then(() => {
      if (!cancelled) setClockTick(worldNow());
    });
    const timer =
      typeof window !== 'undefined'
        ? window.setInterval(() => setClockTick(worldNow()), 30000)
        : null;
    return () => {
      cancelled = true;
      if (timer) window.clearInterval(timer);
    };
  }, []);

  // Keep existing caught Pokémon synced into discoveries
  useEffect(() => {
    setExplorationState((prev) => {
      const merged = mergeExistingCatchesIntoState(prev, caughtList, caughtDexRegistry);
      if (merged !== prev) writeLocalExplorationState(userId, merged);
      return merged;
    });
  }, [caughtList, caughtDexRegistry, userId]);

  const refreshRemoteProgress = useCallback(async () => {
    if (!canUseRemote(userId)) {
      setWorldSource('local');
      return;
    }
    try {
      const [remoteState, missionsRes, summaryRes] = await Promise.all([
        fetchRemoteExplorationState(userId),
        rpcMissionBoard().catch(() => null),
        rpcSummary().catch(() => null),
      ]);
      const merged = mergeExistingCatchesIntoState(remoteState, caughtList, caughtDexRegistry);
      setExplorationState(merged);
      writeLocalExplorationState(userId, merged);
      if (Array.isArray(missionsRes)) setRemoteMissions(missionsRes);
      if (summaryRes && Array.isArray(summaryRes.milestones)) {
        setRemoteMilestones(summaryRes.milestones);
      }
      if (summaryRes?.catalogue_total) {
        setRemoteCatalogueTotal(Number(summaryRes.catalogue_total));
      }
      setWorldSource('server');
    } catch {
      setWorldSource('local');
    }
  }, [userId, caughtList, caughtDexRegistry]);

  useEffect(() => {
    if (!userId) {
      setRemoteMissions(null);
      setRemoteMilestones(null);
      setWorldSource('local');
      return;
    }
    refreshRemoteProgress();
  }, [userId, refreshRemoteProgress]);

  const encounterIndex = useMemo(
    () => createEncounterIndex(catalogState.items),
    [catalogState.items]
  );

  // Live world state for active destination + all destinations
  const activeWorld = useMemo(
    () => getWorldState(destinationId, clockTick),
    [destinationId, clockTick]
  );

  const destinationWorlds = useMemo(() => {
    const map = {};
    DESTINATIONS.forEach((d) => {
      map[d.id] = getWorldState(d.id, clockTick);
    });
    return map;
  }, [clockTick]);

  const stats = useMemo(() => getExplorationStats(explorationState), [explorationState]);

  const missions = useMemo(() => {
    if (worldSource === 'server' && Array.isArray(remoteMissions)) {
      return remoteMissions.map((m) => ({
        ...m,
        claimKey: `${m.key}|${m.period_start}`,
      }));
    }
    return getMissionBoard(explorationState, clockTick);
  }, [worldSource, remoteMissions, explorationState, clockTick]);

  const milestones = useMemo(() => {
    if (worldSource === 'server' && Array.isArray(remoteMilestones)) {
      return remoteMilestones;
    }
    return getMilestoneBoard(explorationState);
  }, [worldSource, remoteMilestones, explorationState]);

  const habitatCompletion = useMemo(() => {
    const map = {};
    const disc = explorationState.discoveries || {};
    const caughtIds = new Set();
    Object.values(disc).forEach((rec) => {
      if (rec?.caught) {
        const sid = Number(rec.species_id || rec.pokemon_id || 0);
        if (sid > 0) caughtIds.add(sid);
      }
    });
    Object.keys(caughtDexRegistry || {}).forEach((k) => {
      const sid = Number(k);
      if (Number.isFinite(sid) && sid > 0) caughtIds.add(sid);
    });
    (caughtList || []).forEach((p) => {
      if (p?.is_fusion) return;
      const sid = Number(p?.species_id || p?.pokemon_id || 0);
      if (sid > 0) caughtIds.add(sid);
    });

    DESTINATIONS.forEach((d) => {
      if (d.minDex != null && d.maxDex != null) {
        const total = Number(d.totalSpecies || d.maxDex - d.minDex + 1);
        let seen = 0;
        let caught = 0;
        for (let dex = d.minDex; dex <= d.maxDex; dex += 1) {
          const isCaught = caughtIds.has(dex);
          if (isCaught) {
            caught += 1;
            seen += 1;
          } else if (disc[dex]) {
            seen += 1;
          }
        }
        const caughtPct = total > 0 ? Math.min(100, Math.round((caught / total) * 100)) : 0;
        map[d.id] = {
          total,
          seen,
          caught,
          pct: caughtPct,
          caughtPct,
          isComplete: caught >= total,
        };
        return;
      }

      let native = getHabitatNativeSpecies(encounterIndex, d.id, 3);
      if (native.length === 0) {
        native = getHabitatNativeSpecies(encounterIndex, d.id, 1.5);
      }
      if (native.length === 0) {
        native = getHabitatNativeSpecies(encounterIndex, d.id, 0.5);
      }
      const total = native.length > 0 ? native.length : 12;
      let seen = 0;
      let caught = 0;
      native.forEach((p) => {
        const rec = disc[p.id];
        if (rec) {
          seen += 1;
          if (rec.caught) caught += 1;
        }
      });
      map[d.id] = {
        total,
        seen,
        caught,
        pct: total > 0 ? Math.min(100, Math.round((seen / total) * 100)) : 0,
        caughtPct: total > 0 ? Math.min(100, Math.round((caught / total) * 100)) : 0,
        isComplete: caught >= total,
      };
    });
    return map;
  }, [encounterIndex, explorationState.discoveries, caughtDexRegistry, caughtList]);

  const pokedexStats = useMemo(() => {
    const actualTotal = Math.max(
      Number(remoteCatalogueTotal || 0),
      catalogState.items.length
    );
    return {
      totalSupported: actualTotal,
      discovered: stats.discovered,
      caught: stats.caught,
      seenNotCaught: stats.seenNotCaught,
      completionPct: actualTotal > 0 ? Math.round((stats.discovered / actualTotal) * 100) : 0,
      source: catalogState.source,
    };
  }, [remoteCatalogueTotal, catalogState.items.length, catalogState.source, stats]);

  const updateLocalState = useCallback(
    (updater) => {
      setExplorationState((prev) => {
        const next = updater(prev);
        writeLocalExplorationState(userId, next);
        return next;
      });
    },
    [userId]
  );

  /** Travel to a destination and issue habitat-specific wild encounters. */
  const travelToDestination = useCallback(
    async (nextDestId, count = 5) => {
      const targetId = nextDestId || destinationId;
      setDestinationId(targetId);
      const nowMs = worldNow();
      const caughtSpeciesIds = new Set();
      Object.keys(caughtDexRegistry || {}).forEach((k) => {
        const sid = Number(k);
        if (Number.isFinite(sid) && sid > 0) caughtSpeciesIds.add(sid);
      });
      (caughtList || []).forEach((p) => {
        if (p?.is_fusion) return;
        const sid = Number(p?.species_id || p?.pokemon_id || 0);
        if (sid > 0) caughtSpeciesIds.add(sid);
      });
      const res = await issueEncounters({
        destinationId: targetId,
        count,
        userId,
        explorationState: stateRef.current,
        caughtSpeciesIds,
      });

      const hasLegend = (res.encounters || []).some(
        (e) => e.rarity === 'legendary' || e.rarity === 'mythical'
      );

      if (res.source === 'server') {
        setWorldSource('server');
        if (res.visit?.newToday && res.visit.xp > 0) {
          showToast({
            tone: 'info',
            title: `Arrived at ${DESTINATIONS.find((d) => d.id === targetId)?.name || targetId}`,
            subtitle: `Daily exploration visit +${res.visit.xp} Exploration XP`,
          });
        }
        refreshRemoteProgress().catch(() => {});
      } else {
        const ctx = getWorldState(targetId, nowMs);
        let visitOut = null;
        updateLocalState((prev) => {
          visitOut = recordVisitLocal(prev, targetId, ctx, nowMs);
          let next = visitOut.state;
          if (hasLegend) {
            next = setLegendaryCooldown(next, nowMs, LEGENDARY_COOLDOWN_MINUTES);
          }
          return next;
        });
        if (visitOut?.isFirstVisitToday && visitOut.rewards.xp > 0) {
          showToast({
            tone: 'info',
            title: `Arrived at ${DESTINATIONS.find((d) => d.id === targetId)?.name || targetId}`,
            subtitle: `Daily exploration visit +${visitOut.rewards.xp} Exploration XP`,
          });
        }
      }

      return res;
    },
    [destinationId, userId, refreshRemoteProgress, updateLocalState, showToast]
  );

  /** Marks an encounter as SEEN (discovery) — idempotent per encounterUid. */
  const markEncounterSeen = useCallback(
    async (encounter) => {
      if (!encounter?.encounterUid || seenUidsRef.current.has(encounter.encounterUid)) {
        return null;
      }
      seenUidsRef.current.add(encounter.encounterUid);

      if (encounter.server_verified && encounter.server_encounter_id && canUseRemote(userId)) {
        try {
          const res = await rpcMarkSeen(encounter.server_encounter_id);
          if (res?.rewards?.coins > 0) adjustPokeCoins(Number(res.rewards.coins));
          if (res?.is_new) {
            showToast({
              tone: res.is_rare ? 'rare' : 'discovery',
              title: res.is_rare
                ? `Rare Discovery: ${encounter.base_display_name || encounter.display_name}!`
                : `New Discovery: ${encounter.base_display_name || encounter.display_name}!`,
              subtitle: `+${res.rewards?.xp || 0} XP · +${res.rewards?.coins || 0} PokéCoins`,
            });
          }
          refreshRemoteProgress().catch(() => {});
          return res;
        } catch {
          // Fall through to local update so UI stays responsive
        }
      }

      let out = null;
      updateLocalState((prev) => {
        out = recordSeenLocal(prev, encounter, worldNow());
        return out.state;
      });
      if (out?.rewards?.coins > 0) adjustPokeCoins(out.rewards.coins);
      if (out?.isNewDiscovery) {
        showToast({
          tone: out.isRare ? 'rare' : 'discovery',
          title: out.isRare
            ? `Rare Discovery: ${encounter.base_display_name || encounter.display_name}!`
            : `New Discovery: ${encounter.base_display_name || encounter.display_name}!`,
          subtitle: `+${out.rewards.xp} XP · +${out.rewards.coins} PokéCoins`,
        });
      }
      return out;
    },
    [userId, adjustPokeCoins, refreshRemoteProgress, updateLocalState, showToast]
  );

  /**
   * Authoritative catch resolution — called BEFORE ball shakes finish.
   * Strict separation: catching updates Pokédex discoveries, journal, XP, candy,
   * and PokéCoins ONLY — it NEVER auto-inserts into My Pokémon (`caught_pokemon`).
   * Moving into My Pokémon only happens when the trainer explicitly clicks
   * "Move to My Pokémon" on the GOTCHA! modal.
   */
  const resolveAuthoritativeCatch = useCallback(
    async ({ encounter, ballId, berryId, throwTier, ballName, curveMultiplier = 1.0, isCurveball = false }) => {
      if (!encounter) return { success: false, rewards: null, caughtRecord: null };

      const canonicalOriginKey = `catch:${String(
        encounter.server_encounter_id ||
          encounter.encounterUid ||
          `${encounter.species_id || encounter.pokemon_id}-${Date.now()}`
      )
        .trim()
        .toLowerCase()}`;

      if (encounter.server_verified && encounter.server_encounter_id && canUseRemote(userId)) {
        try {
          const res = await rpcAttemptCatch({
            serverEncounterId: encounter.server_encounter_id,
            ballId,
            berryId,
            throwTier,
          });
          if (res?.success) {
            const coins = Number(res.rewards?.coins || 0);
            const serverAutoRow =
              res.caught_pokemon && typeof res.caught_pokemon === 'object' ? res.caught_pokemon : null;

            // Backward-compatibility guard: if the remote DB still runs Migration 049's
            // catch_attempt (which auto-inserted into caught_pokemon), remove that
            // unrequested row so My Pokémon remains strictly Pokédex-only until explicit move.
            if (
              !res.pokedex_only &&
              !serverAutoRow?.pokedex_only &&
              serverAutoRow?.id &&
              isSupabaseConfigured() &&
              supabase
            ) {
              supabase
                .from('caught_pokemon')
                .delete()
                .eq('id', serverAutoRow.id)
                .eq('user_id', userId)
                .then(() => {})
                .catch(() => {});
            }

            const draftRecord = {
              pokemon_id: encounter.pokemon_id,
              species_id: encounter.species_id,
              name: encounter.name,
              display_name: encounter.display_name || encounter.base_display_name || encounter.name || 'Pokémon',
              primary_type: encounter.primary_type || 'normal',
              secondary_type: encounter.secondary_type || null,
              cp: encounter.cp,
              level: encounter.level,
              weight_kg: encounter.weight_kg ?? 6.0,
              height_m: encounter.height_m ?? 0.4,
              gender: encounter.gender || 'Male',
              artwork_url: encounter.artwork_url,
              caught_biome: encounter.biomeName || encounter.caught_biome || 'PokéCatch World',
              ball_used: ballName || 'Poké Ball',
              is_shiny: Boolean(encounter.isShiny),
              ...(serverAutoRow || {}),
              id: null,
              origin_key: canonicalOriginKey,
              source: 'caught',
              obtained_from: encounter.biomeName || encounter.caught_biome || 'PokéCatch World',
              inMyPokemon: false,
            };

            const registered = registerPokedexCatchOnly(draftRecord, { coinsEarned: coins });
            refreshRemoteProgress().catch(() => {});
            return {
              success: true,
              verified: true,
              chance: Number(res.chance || 0),
              rewards: {
                totalXp: Number(res.rewards?.xp || 0),
                throwXp: Number(res.rewards?.throwXp || 0),
                coins,
                candy: Number(res.rewards?.candy || 3),
                isNewSpecies: Boolean(res.is_new_species),
              },
              caughtRecord: { ...registered, id: null, origin_key: canonicalOriginKey, inMyPokemon: false },
            };
          }
          return {
            success: false,
            verified: true,
            chance: Number(res?.chance || 0),
            rewards: null,
            caughtRecord: null,
          };
        } catch {
          // If server RPC is unavailable, fall back cleanly to local engine
        }
      }

      const isNew = !isSpeciesCaught(encounter.species_id);
      const localRes = resolveCaptureLocally({
        encounter,
        ballId,
        berryId,
        throwTier,
        isNewSpecies: isNew,
        curveMultiplier,
        isCurveball,
      });

      if (!localRes.success) {
        return {
          success: false,
          verified: false,
          chance: localRes.chance,
          shakesBeforeBreak: localRes.shakesBeforeBreak || 2,
          fled: Boolean(localRes.fled),
          rewards: null,
          caughtRecord: null,
        };
      }

      let extraRewards = { xp: 0, coins: 0 };
      updateLocalState((prev) => {
        const rec = recordCaughtLocal(prev, encounter, worldNow());
        extraRewards = rec.rewards;
        return rec.state;
      });

      const totalCoins = Number(localRes.rewards.coins || 0) + Number(extraRewards.coins || 0);
      const totalXp = Number(localRes.rewards.xp || 0) + Number(extraRewards.xp || 0);
      const draftRecord = {
        ...encounter,
        id: null,
        pokemon_id: Number(encounter.pokemon_id || encounter.species_id || encounter.id || 25),
        species_id: Number(encounter.species_id || encounter.pokemon_id || encounter.id || 25),
        ball_used: ballName || 'Poké Ball',
        caught_biome: encounter.biomeName || encounter.caught_biome || 'PokéCatch World',
        origin_key: canonicalOriginKey,
        source: 'caught',
        obtained_from: encounter.biomeName || encounter.caught_biome || 'PokéCatch World',
        is_shiny: Boolean(encounter.is_shiny || encounter.isShiny),
        inMyPokemon: false,
      };
      const registered = registerPokedexCatchOnly(draftRecord, { coinsEarned: totalCoins });

      return {
        success: true,
        verified: false,
        chance: localRes.chance,
        shakesBeforeBreak: 3,
        fled: false,
        rewards: {
          totalXp,
          throwXp: localRes.rewards.throwXp,
          coins: totalCoins,
          candy: localRes.rewards.candy,
          isNewSpecies: isNew,
        },
        caughtRecord: { ...registered, id: null, origin_key: canonicalOriginKey, inMyPokemon: false },
      };
    },
    [
      userId,
      isSpeciesCaught,
      registerPokedexCatchOnly,
      refreshRemoteProgress,
      updateLocalState,
    ]
  );

  const claimResearchMission = useCallback(
    async (mission) => {
      if (!mission || mission.claimed || !mission.complete) return { ok: false };
      if (worldSource === 'server' && canUseRemote(userId)) {
        try {
          const pStart =
            mission.period_start || periodDateString(mission.periodStart || worldNow());
          const res = await rpcClaimMission(mission.key, pStart);
          if (res?.rewards?.coins > 0) adjustPokeCoins(Number(res.rewards.coins));
          showToast({
            tone: 'reward',
            title: `Mission Complete: ${mission.title}!`,
            subtitle: `+${res?.rewards?.coins || mission.coins} PokéCoins · +${res?.rewards?.xp || mission.xp} XP`,
          });
          refreshRemoteProgress().catch(() => {});
          return { ok: true, rewards: res?.rewards };
        } catch (err) {
          return { ok: false, error: err?.message || 'Unable to claim mission.' };
        }
      }

      let res = null;
      updateLocalState((prev) => {
        res = claimMissionLocal(prev, mission.claimKey, worldNow());
        return res.state;
      });
      if (res?.error) return { ok: false, error: res.error };
      if (res?.rewards?.coins > 0) adjustPokeCoins(res.rewards.coins);
      showToast({
        tone: 'reward',
        title: `Mission Complete: ${mission.title}!`,
        subtitle: `+${res.rewards.coins} PokéCoins · +${res.rewards.xp} XP`,
      });
      return { ok: true, rewards: res.rewards };
    },
    [worldSource, userId, adjustPokeCoins, refreshRemoteProgress, updateLocalState, showToast]
  );

  const claimExplorationMilestone = useCallback(
    async (milestone) => {
      if (!milestone || milestone.claimed || !milestone.reached) return { ok: false };
      if (worldSource === 'server' && canUseRemote(userId)) {
        try {
          const res = await rpcClaimMilestone(milestone.key);
          if (res?.rewards?.coins > 0) adjustPokeCoins(Number(res.rewards.coins));
          showToast({
            tone: 'reward',
            title: `Milestone Unlocked: ${milestone.title}!`,
            subtitle: `+${res?.rewards?.coins || milestone.coins} PokéCoins · +${res?.rewards?.xp || milestone.xp} XP`,
          });
          refreshRemoteProgress().catch(() => {});
          return { ok: true, rewards: res?.rewards };
        } catch (err) {
          return { ok: false, error: err?.message || 'Unable to claim milestone.' };
        }
      }

      let res = null;
      updateLocalState((prev) => {
        res = claimMilestoneLocal(prev, milestone.key, worldNow());
        return res.state;
      });
      if (res?.error) return { ok: false, error: res.error };
      if (res?.rewards?.coins > 0) adjustPokeCoins(res.rewards.coins);
      showToast({
        tone: 'reward',
        title: `Milestone Unlocked: ${milestone.title}!`,
        subtitle: `+${res.rewards.coins} PokéCoins · +${res.rewards.xp} XP`,
      });
      return { ok: true, rewards: res.rewards };
    },
    [worldSource, userId, adjustPokeCoins, refreshRemoteProgress, updateLocalState, showToast]
  );

  const claimableCount = useMemo(() => {
    const mCount = missions.filter((m) => m.complete && !m.claimed).length;
    const msCount = milestones.filter((m) => m.reached && !m.claimed).length;
    return mCount + msCount;
  }, [missions, milestones]);

  return {
    destinationId,
    setDestinationId,
    activeWorld,
    destinationWorlds,
    catalog: catalogState.items,
    catalogSource: catalogState.source,
    explorationState,
    stats,
    pokedexStats,
    habitatCompletion,
    missions,
    milestones,
    claimableCount,
    worldSource,
    toast,
    dismissToast: () => setToast(null),
    travelToDestination,
    markEncounterSeen,
    resolveAuthoritativeCatch,
    claimResearchMission,
    claimExplorationMilestone,
    refreshRemoteProgress,
    RARITY_META,
  };
}
