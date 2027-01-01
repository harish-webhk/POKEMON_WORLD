import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Check,
  Copy,
  Crown,
  Flame,
  Globe2,
  Heart,
  Loader2,
  MessageSquare,
  Play,
  RefreshCw,
  RotateCcw,
  Settings,
  Shield,
  Sparkles,
  Swords,
  Trophy,
  Users,
  Zap,
} from 'lucide-react';
import BackButton from '../components/BackButton.jsx';
import PrimaryActionDock from '../components/ui/PrimaryActionDock.tsx';
import HowItWorksButton from '../components/tutorials/HowItWorksButton.jsx';
import GauntletBackdrop from '../components/gauntlet/GauntletBackdrop.jsx';
import GauntletCheckpointView from '../components/gauntlet/GauntletCheckpointView.jsx';
import GymBadgeCase from '../components/gauntlet/GymBadgeCase.jsx';
import PokemonImage from '../components/PokemonImage.jsx';
import PokemonTypes from '../components/PokemonTypes.jsx';
import { useAuth } from '../hooks/useAuth.jsx';
import { useLocalInteractiveBattle } from '../hooks/useLocalInteractiveBattle.js';
import { usePokemonStorage } from '../hooks/usePokemonStorage.jsx';
import { computeBattleCrossModeRewards } from '../utils/crossModeEconomy.js';
import { useProgression } from '../hooks/useProgression.jsx';
import { caughtToGauntletEntry } from '../squad/squadBattleEngine.js';
import { extractDistinctTeamTypes } from '../progression/xpEngine.js';
import { GAUNTLET_STAGES } from '../gauntlet/gauntletConfig.js';
import { playSound } from '../services/soundManager.js';
import {
  applyCheckpointReward,
  clearActiveGauntletRun,
  computeGauntletScore,
  createGauntletRunState,
  createGauntletSeed,
  getStageMeta,
  loadActiveGauntletRun,
  pickSeededDraftCandidateIds,
  pickSeededScoutOfferIds,
  saveActiveGauntletRun,
  syncTeamAfterBattleVictory,
} from '../gauntlet/gauntletEngine.js';
import {
  createGauntletRaceRoom,
  fetchGauntletLeaderboard,
  fetchGauntletRaceRoom,
  fetchTrainerGymBadges,
  hydratePokemonEntriesByIds,
  joinGauntletRaceRoom,
  recordGauntletRunFailed,
  recordGauntletStageClear,
  subscribeGauntletRaceRoom,
} from '../services/gauntletService.js';
import BattlePreparationPage from './BattlePreparationPage.jsx';
import PokemonBattleArena from './PokemonBattleArena.jsx';

function GauntletBattleStage({
  run,
  stageMeta,
  playerName,
  opponentEntries,
  typeMatrix,
  onBattleFinished,
  onRetreatToMap,
}) {
  const teamAEntries = useMemo(
    () =>
      (run.team || []).map((m) => ({
        slot_number: m.slot_number,
        pokemon_id: m.pokemon_id,
        pokemon: m.pokemon,
        initialHp: m.currentHp,
        initialFainted: m.fainted,
      })),
    [run.team]
  );

  const playerA = useMemo(() => ({ id: 'gauntlet-player', name: playerName }), [playerName]);
  const playerB = useMemo(
    () => ({ id: `gauntlet-boss-${stageMeta.stageIndex}`, name: stageMeta.leaderName, isCpu: true }),
    [stageMeta.stageIndex, stageMeta.leaderName]
  );

  const battle = useLocalInteractiveBattle({
    matchKey: `gauntlet-${run.id}-stage-${stageMeta.stageIndex}`,
    teamAEntries,
    teamBEntries: opponentEntries,
    playerA,
    playerB,
    vsCpu: true,
    cpuDifficulty: stageMeta.difficulty || 'normal',
    typeMatrix,
  });

  const reportedRef = useRef(false);
  const bm = battle.battleMatch;

  useEffect(() => {
    if (!bm || bm.phase !== 'completed' || reportedRef.current) return;
    reportedRef.current = true;
    const won = bm.winner_side === 'A';
    onBattleFinished({
      won,
      teamASlots: battle.teamASlots || [],
    });
  }, [bm, battle.teamASlots, onBattleFinished]);

  const profileA = useMemo(() => ({ display_name: playerName, username: 'challenger' }), [playerName]);
  const profileB = useMemo(
    () => ({ display_name: stageMeta.leaderName, username: stageMeta.specialtyType }),
    [stageMeta.leaderName, stageMeta.specialtyType]
  );

  if (!bm) {
    return (
      <div className="max-w-5xl mx-auto p-12 text-center text-slate-300 flex items-center justify-center gap-2">
        <Loader2 className="w-5 h-5 animate-spin text-amber-400" /> Preparing {stageMeta.leaderName} Battle…
      </div>
    );
  }

  if (bm.phase === 'preparation' || bm.phase === 'lead_selection') {
    return (
      <BattlePreparationPage
        battle={battle}
        profileA={profileA}
        profileB={profileB}
        currentUserId={playerA.id}
        onNavigate={onRetreatToMap}
        onBack={onRetreatToMap}
        onExit={onRetreatToMap}
        backLabel="Back to Gauntlet Map"
        hideBackdrop
      />
    );
  }

  return (
    <PokemonBattleArena
      battle={battle}
      profileA={profileA}
      profileB={profileB}
      currentUserId={playerA.id}
      typeMatrix={typeMatrix}
      onNavigate={onRetreatToMap}
      onExit={onRetreatToMap}
      hideBackdrop
    />
  );
}

export default function GymGauntletPage({ typeMatrix = null, onNavigate }) {
  const { user, isRegistered, activeTrainer } = useAuth();
  const { bundle, submitMatchResult } = useProgression();
  const { activeSquad, squadPower, grantCrossModeReward } = usePokemonStorage();
  const [deployingActiveSquad, setDeployingActiveSquad] = useState(false);

  const playerName = activeTrainer?.displayName || 'Trainer';
  const [earnedBadges, setEarnedBadges] = useState([]);
  const [savedRun, setSavedRun] = useState(() => loadActiveGauntletRun());
  const [run, setRun] = useState(null);
  const [personalBest, setPersonalBest] = useState({ bestScore: 0, bestStage: 0 });

  // Draft / Squad Assembly state
  const [setupMode, setSetupMode] = useState(null); // null | 'draft'
  const [pendingSeed, setPendingSeed] = useState(null);
  const [pendingRaceRoom, setPendingRaceRoom] = useState(null);
  const [draftCandidates, setDraftCandidates] = useState([]);
  const [selectedDraftIds, setSelectedDraftIds] = useState([]);
  const [includeCollection, setIncludeCollection] = useState(true);
  const [loadingCandidates, setLoadingCandidates] = useState(false);

  // Online 1v1 Seed Race controls
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [raceRoom, setRaceRoom] = useState(null);
  const [raceBusy, setRaceBusy] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  // Active battle & checkpoint state
  const [opponentEntries, setOpponentEntries] = useState([]);
  const [loadingStageBattle, setLoadingStageBattle] = useState(false);
  const [scoutOffers, setScoutOffers] = useState([]);
  const [selectedScoutId, setSelectedScoutId] = useState(null);
  const [selectedSwapSlot, setSelectedSwapSlot] = useState(1);

  const [error, setError] = useState(null);

  // Load permanent earned badges + personal leaderboard record
  useEffect(() => {
    fetchTrainerGymBadges(isRegistered ? user?.id : null, { includeLocalFallback: true }).then(
      (rows) => setEarnedBadges(rows || [])
    );
    if (isRegistered && user?.id) {
      fetchGauntletLeaderboard(50)
        .then((res) => {
          const mine = (res?.entries || []).find((row) => row.trainerId === user.id);
          if (mine) {
            setPersonalBest({
              bestScore: Number(mine.bestScore || 0),
              bestStage: Number(mine.bestStage || 0),
            });
          }
        })
        .catch(() => {});
    }
  }, [isRegistered, user?.id]);

  // Subscribe to Realtime race room updates when racing
  const activeRaceRoomId = run?.raceRoomId || raceRoom?.id || null;
  useEffect(() => {
    if (!activeRaceRoomId) return undefined;
    fetchGauntletRaceRoom(activeRaceRoomId).then((r) => {
      if (r) setRaceRoom(r);
    });
    const unsub = subscribeGauntletRaceRoom(activeRaceRoomId, (updated) => {
      setRaceRoom(updated);
    });
    return () => unsub?.();
  }, [activeRaceRoomId]);

  // Persist active solo/race run across refreshes
  useEffect(() => {
    if (run && (run.phase === 'map' || run.phase === 'checkpoint')) {
      saveActiveGauntletRun(run);
      setSavedRun(run);
    }
  }, [run]);

  const openDraftAssembly = useCallback(
    async ({ seed, race = null, useCollection = includeCollection }) => {
      setError(null);
      setSetupMode('draft');
      setPendingSeed(seed);
      setPendingRaceRoom(race);
      setSelectedDraftIds([]);
      setLoadingCandidates(true);
      try {
        const collectionIds = useCollection
          ? (bundle?.collection || []).map((c) => Number(c.pokemon_id)).filter(Boolean).slice(0, 6)
          : [];
        const candidateIds = pickSeededDraftCandidateIds(seed, 12, race ? [] : collectionIds);
        const hydrated = await hydratePokemonEntriesByIds(candidateIds);
        setDraftCandidates(hydrated);
      } catch (err) {
        setError(err.message || 'Failed to load draft pool.');
      } finally {
        setLoadingCandidates(false);
      }
    },
    [bundle?.collection, includeCollection]
  );

  const handleStartSolo = () => {
    const seed = createGauntletSeed('solo');
    openDraftAssembly({ seed, race: null });
  };

  const handleDeployActiveSquadToGauntlet = async () => {
    if (!activeSquad || activeSquad.length === 0) {
      setError('Add at least 1 Pokémon to your Active Squad in My Squad before deploying.');
      return;
    }
    setDeployingActiveSquad(true);
    setError(null);
    try {
      const seed = pendingSeed || createGauntletSeed('squad');
      const squadSpeciesIds = activeSquad
        .slice(0, 6)
        .map((m) => Number(m.species_id || m.pokemon_id))
        .filter((id) => Number.isInteger(id) && id > 0);
      const hydratedList = await hydratePokemonEntriesByIds(squadSpeciesIds).catch(() => []);
      const hydratedById = new Map(
        (hydratedList || []).map((entry) => [Number(entry.pokemon_id || entry.pokemon?.id), entry.pokemon])
      );

      const squadEntries = activeSquad.slice(0, 6).map((caughtMon) => {
        const sid = Number(caughtMon.species_id || caughtMon.pokemon_id);
        return caughtToGauntletEntry(caughtMon, hydratedById.get(sid) || null);
      });

      // Pad with seeded Gauntlet recruits if player currently has fewer than 6 in Active Squad
      if (squadEntries.length < 6) {
        const needed = 6 - squadEntries.length;
        const usedIds = new Set(squadEntries.map((e) => Number(e.pokemon_id)));
        const fallbackIds = pickSeededDraftCandidateIds(seed, 12)
          .filter((id) => !usedIds.has(Number(id)))
          .slice(0, needed);
        const padded = await hydratePokemonEntriesByIds(fallbackIds).catch(() => []);
        squadEntries.push(...padded.slice(0, needed));
      }

      const newRun = createGauntletRunState({
        seed,
        mode: pendingRaceRoom ? 'race' : 'solo',
        raceRoomId: pendingRaceRoom?.id || null,
        raceInviteCode: pendingRaceRoom?.invite_code || null,
        teamEntries: squadEntries.slice(0, 6),
      });
      newRun.lastRewardApplied = `Deployed Active Squad (${activeSquad.length}/6 caught · CP ${squadPower.toLocaleString()}) into Gym 1!`;
      setRun(newRun);
      setSetupMode(null);
      saveActiveGauntletRun(newRun);
      setSavedRun(newRun);
    } catch (err) {
      setError(err?.message || 'Unable to deploy Active Squad into Gym Gauntlet.');
    } finally {
      setDeployingActiveSquad(false);
    }
  };

  const handleHostRace = async () => {
    if (!isRegistered) {
      setError('Sign in with a registered Trainer account to host an Online 1v1 Gauntlet Race.');
      return;
    }
    setRaceBusy(true);
    setError(null);
    try {
      const created = await createGauntletRaceRoom();
      setRaceRoom(created);
      await openDraftAssembly({ seed: created.seed, race: created, useCollection: false });
    } catch (err) {
      setError(err.message);
    } finally {
      setRaceBusy(false);
    }
  };

  const handleJoinRace = async (e) => {
    e.preventDefault();
    if (!isRegistered) {
      setError('Sign in with a registered Trainer account to join an Online 1v1 Gauntlet Race.');
      return;
    }
    if (!joinCodeInput.trim()) return;
    setRaceBusy(true);
    setError(null);
    try {
      const joined = await joinGauntletRaceRoom(joinCodeInput.trim());
      setRaceRoom(joined);
      await openDraftAssembly({ seed: joined.seed, race: joined, useCollection: false });
    } catch (err) {
      setError(err.message);
    } finally {
      setRaceBusy(false);
    }
  };

  const toggleDraftPick = (pokemonId) => {
    setSelectedDraftIds((prev) => {
      if (prev.includes(pokemonId)) return prev.filter((id) => id !== pokemonId);
      if (prev.length >= 6) return prev;
      return [...prev, pokemonId];
    });
  };

  const handleConfirmSquad = () => {
    if (selectedDraftIds.length !== 6) return;
    const pickedEntries = selectedDraftIds
      .map((id) => draftCandidates.find((c) => c.pokemon_id === id))
      .filter(Boolean);

    const newRun = createGauntletRunState({
      seed: pendingSeed,
      mode: pendingRaceRoom ? 'race' : 'solo',
      raceRoomId: pendingRaceRoom?.id || null,
      raceInviteCode: pendingRaceRoom?.invite_code || null,
      teamEntries: pickedEntries,
    });
    setRun(newRun);
    setSetupMode(null);
    saveActiveGauntletRun(newRun);
    setSavedRun(newRun);
  };

  const handleLaunchStageBattle = async () => {
    if (!run || run.phase !== 'map') return;
    const stageMeta = getStageMeta(run.currentStageIndex);
    setLoadingStageBattle(true);
    setError(null);
    try {
      const entries = await hydratePokemonEntriesByIds(stageMeta.pokemonIds);
      setOpponentEntries(entries);
      setRun((prev) => (prev ? { ...prev, phase: 'battle' } : prev));
    } catch (err) {
      setError(err.message || 'Unable to load Gym Leader roster.');
    } finally {
      setLoadingStageBattle(false);
    }
  };

  const handleBattleFinished = useCallback(
    async ({ won, teamASlots }) => {
      if (!run) return;
      const stageMeta = getStageMeta(run.currentStageIndex);
      const elapsedSeconds = Math.max(
        1,
        Math.round((Date.now() - (run.startedAtMs || Date.now())) / 1000)
      );

      if (won) {
        const syncedTeam = syncTeamAfterBattleVictory(run.team, teamASlots);
        const stagesCleared = stageMeta.stageIndex;
        const score = computeGauntletScore({
          stagesCleared,
          team: syncedTeam,
          elapsedSeconds,
        });
        const isChampion = stagesCleared >= 13;
        const badgesEarnedInRun = stageMeta.badgeKey
          ? Array.from(new Set([...(run.badgesEarnedInRun || []), stageMeta.badgeKey]))
          : run.badgesEarnedInRun || [];

        const nextRun = {
          ...run,
          team: syncedTeam,
          stagesCleared,
          currentStageIndex: isChampion ? 13 : stagesCleared + 1,
          score,
          elapsedSeconds,
          badgesEarnedInRun,
          phase: isChampion ? 'champion' : 'checkpoint',
        };
        setRun(nextRun);

        if (isChampion) {
          playSound('battle.victory');
          clearActiveGauntletRun();
          setSavedRun(null);
        } else {
          playSound('roundVictory');
          // Preload 3 seeded Scout & Swap offers for this checkpoint
          const currentIds = syncedTeam.map((m) => m.pokemon_id);
          const scoutIds = pickSeededScoutOfferIds(run.seed, stagesCleared, currentIds);
          hydratePokemonEntriesByIds(scoutIds).then((entries) => {
            setScoutOffers(entries);
            setSelectedScoutId(entries[0]?.pokemon_id || null);
            const firstFainted = syncedTeam.find((m) => m.fainted);
            setSelectedSwapSlot(firstFainted ? firstFainted.slot_number : 1);
          });
        }

        try {
          await recordGauntletStageClear({
            runId: run.id,
            seed: run.seed,
            stageIndex: stagesCleared,
            badgeKey: stageMeta.badgeKey,
            score,
            elapsedSeconds,
            isChampion,
            teamSnapshot: syncedTeam.map((m) => ({
              pokemon_id: m.pokemon_id,
              name: m.pokemon?.display_name,
              currentHp: m.currentHp,
              maxHp: m.maxHp,
              fainted: m.fainted,
            })),
            raceRoomId: run.raceRoomId,
            isRegistered,
          });
          const refreshedBadges = await fetchTrainerGymBadges(isRegistered ? user?.id : null, {
            includeLocalFallback: true,
          });
          setEarnedBadges(refreshedBadges);
        } catch {
          // Non-blocking persistence error
        }

        const stageReward = computeBattleCrossModeRewards({
          mode: 'gauntlet',
          didWin: true,
          stageBonus: stagesCleared * 15,
        });
        grantCrossModeReward({
          coins: stageReward.coins,
          items: stageReward.items,
          title: `Gauntlet Stage ${stagesCleared} Cleared!`,
          dailyStepId: 'step_3_battle',
        });

        submitMatchResult({
          mode: 'classic_battle',
          matchId: `gauntlet-${run.id}-stage-${stagesCleared}`,
          isCpu: true,
          isOneDevice: false,
          didWin: true,
          isDraw: false,
          typesUsed: extractDistinctTeamTypes(syncedTeam),
        });
      } else {
        const score = computeGauntletScore({
          stagesCleared: run.stagesCleared,
          team: run.team.map((m) => ({ ...m, currentHp: 0, fainted: true })),
          elapsedSeconds,
        });
        setRun((prev) =>
          prev
            ? {
                ...prev,
                score,
                elapsedSeconds,
                phase: 'failed',
              }
            : prev
        );
        clearActiveGauntletRun();
        setSavedRun(null);

        recordGauntletRunFailed({
          runId: run.id,
          stageIndex: stageMeta.stageIndex,
          score,
          elapsedSeconds,
          raceRoomId: run.raceRoomId,
          isRegistered,
        }).catch(() => {});

        const lossReward = computeBattleCrossModeRewards({
          mode: 'gauntlet',
          didWin: false,
          stageBonus: Number(run.stagesCleared || 0) * 10,
        });
        grantCrossModeReward({
          coins: lossReward.coins,
          title: 'Gauntlet Run Concluded',
          dailyStepId: 'step_3_battle',
        });

        submitMatchResult({
          mode: 'classic_battle',
          matchId: `gauntlet-${run.id}-stage-${stageMeta.stageIndex}-loss`,
          isCpu: true,
          isOneDevice: false,
          didWin: false,
          isDraw: false,
          typesUsed: extractDistinctTeamTypes(run.team),
        });
      }
    },
    [run, isRegistered, user?.id, submitMatchResult, grantCrossModeReward]
  );

  const handleApplyCheckpoint = (rewardType) => {
    if (!run || run.phase !== 'checkpoint') return;
    const swapEntry =
      rewardType === 'scout_swap'
        ? scoutOffers.find((o) => o.pokemon_id === selectedScoutId)
        : null;
    playSound(rewardType === 'scout_swap' ? 'pokemon.squad.add' : 'ui.success', {
      forceGesture: true,
    });
    const next = applyCheckpointReward(run, rewardType, {
      swapOutSlot: selectedSwapSlot,
      swapInPokemon: swapEntry?.pokemon || null,
    });
    setRun(next);
  };

  const isLiveBattlePhase = Boolean(run && run.phase === 'battle');
  const activeBattleStageMeta = isLiveBattlePhase
    ? getStageMeta(run.currentStageIndex)
    : null;

  const bestBadgeStage = earnedBadges.reduce(
    (maxSt, b) => Math.max(maxSt, Number(b?.stage_index || 0)),
    0
  );
  const displayHighScore = Math.max(
    Number(personalBest.bestScore || 0),
    Number(savedRun?.score || 0),
    Number(run?.score || 0)
  );
  const displayBestStage = Math.max(
    Number(personalBest.bestStage || 0),
    bestBadgeStage,
    Number(savedRun?.stagesCleared || 0),
    Number(run?.stagesCleared || 0)
  );
  const trainerHandle =
    bundle?.profile?.username ||
    activeTrainer?.username ||
    playerName.toLowerCase().replace(/\s+/g, '_');
  const trainerLevel = Number(bundle?.level ?? bundle?.profile?.level ?? 1);

  return (
    <main className="relative isolate min-h-dvh w-full flex-1 min-w-0 bg-transparent text-white overflow-x-clip">
      {/* Single Unified Route-Level Gauntlet Backdrop (persists across Lobby, Inspection, Lead Selection & Battles) */}
      <GauntletBackdrop />

      {isLiveBattlePhase ? (
        <div className="relative z-20 w-full">
          <GauntletBattleStage
            run={run}
            stageMeta={activeBattleStageMeta}
            playerName={playerName}
            opponentEntries={opponentEntries}
            typeMatrix={typeMatrix}
            onBattleFinished={handleBattleFinished}
            onRetreatToMap={() => setRun((prev) => (prev ? { ...prev, phase: 'map' } : prev))}
          />
        </div>
      ) : (
      <div className="relative z-20 w-full max-w-[1600px] mx-auto px-3 sm:px-4 lg:px-6 pt-3 sm:pt-4 pb-6 md:pl-dock-clearance space-y-4 sm:space-y-5">
        {/* Top Command Header Bar */}
        <header className="space-y-3 sm:space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3">
            <div className="hidden md:flex flex-wrap items-center gap-2.5">
              <div className="inline-flex items-center gap-2 rounded-full bg-[#0d1422]/65 backdrop-blur-md border border-white/15 px-3 py-1 shadow-[0_8px_24px_rgba(0,0,0,0.35)]">
                <BackButton fallbackRoute="home" onNavigate={onNavigate} />
                <span className="text-slate-500 text-xs">/</span>
                <span className="text-[11px] font-black uppercase tracking-widest text-amber-300 pr-1">
                  LEAGUE GAUNTLET
                </span>
              </div>
              <HowItWorksButton modeId="gauntlet" onNavigate={onNavigate} />
            </div>

            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2.5 text-[11px] sm:text-xs w-full md:w-auto">
              <div className="md:hidden">
                <HowItWorksButton modeId="gauntlet" onNavigate={onNavigate} />
              </div>

              <div className="inline-flex items-center gap-1.5 sm:gap-2 rounded-full bg-[#0d1422]/75 backdrop-blur-md border border-amber-400/35 px-2.5 py-1 sm:px-3.5 sm:py-1.5 shadow-[0_8px_24px_rgba(0,0,0,0.35)]">
                <Trophy className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-amber-300 shrink-0" />
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  HIGH:
                </span>
                <span className="font-mono-num font-black text-amber-200">
                  {displayHighScore.toLocaleString()}
                </span>
              </div>

              <div className="inline-flex items-center gap-1.5 sm:gap-2 rounded-full bg-[#0d1422]/75 backdrop-blur-md border border-orange-400/35 px-2.5 py-1 sm:px-3.5 sm:py-1.5 shadow-[0_8px_24px_rgba(0,0,0,0.35)]">
                <Flame className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-orange-400 shrink-0" />
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  BEST:
                </span>
                <span className="font-black text-orange-200">
                  {displayBestStage > 0 ? `Stage ${displayBestStage}` : 'None'}
                </span>
              </div>

              <div className="inline-flex items-center gap-1.5 sm:gap-2 rounded-full bg-[#0d1422]/75 backdrop-blur-md border border-white/15 px-2.5 py-1 sm:px-3.5 sm:py-1.5 shadow-[0_8px_24px_rgba(0,0,0,0.35)]">
                <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)] shrink-0" />
                <span className="font-bold text-slate-100 truncate max-w-[140px] sm:max-w-none">
                  @{trainerHandle} <span className="text-cyan-300">(Lv.{trainerLevel})</span>
                </span>
              </div>
            </div>
          </div>

          <div className="rounded-2xl bg-[#0d1422]/60 backdrop-blur-md border border-white/15 p-3.5 sm:p-5 shadow-[0_8px_32px_rgba(0,0,0,0.45)] space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 sm:gap-3">
              <h1 className="font-display text-lg sm:text-3xl font-black uppercase tracking-wide leading-tight">
                <span className="text-white">GYM LEADER &amp; ELITE FOUR</span>{' '}
                <span className="text-[#20E6F0]">GAUNTLET</span>
              </h1>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-400/15 border border-amber-400/45 text-[10px] font-black uppercase tracking-widest text-amber-300">
                <Trophy className="w-3 h-3" /> 13-STAGE ROGUELITE
              </span>
            </div>
            <p className="text-xs sm:text-sm text-slate-200/85 max-w-4xl">
              13-stage roguelite championship: 8 Gym Leaders, 4 Elite Four Masters, and the League Champion. Manage persistent HP, earn permanent Gym Badges, or race rivals on identical seeds.
            </p>
          </div>
        </header>

        {error && (
          <div
            role="alert"
            className="rounded-xl bg-rose-950/60 backdrop-blur-md border border-rose-500/45 px-4 py-3 text-xs text-rose-200"
          >
            {error}
          </div>
        )}

        {/* LIVE 1v1 ONLINE RACE HUD */}
        {raceRoom && (
          <section
            data-testid="gauntlet-race-hud"
            className="rounded-2xl bg-[#0d1422]/65 backdrop-blur-md border border-[#20E6F0]/45 p-4 flex flex-wrap items-center justify-between gap-4 shadow-[0_8px_32px_rgba(32,230,240,0.14)]"
          >
            <div className="flex items-center gap-3">
              <Users className="w-5 h-5 text-[#20E6F0]" />
              <div>
                <div className="text-[10px] font-black uppercase tracking-widest text-[#20E6F0]">
                  1v1 Seeded Gauntlet Race · {raceRoom.status.toUpperCase()}
                </div>
                <div className="text-sm font-black text-white flex items-center gap-2">
                  <span>Room #{raceRoom.invite_code}</span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(raceRoom.invite_code).catch(() => {});
                      setCopiedCode(true);
                      setTimeout(() => setCopiedCode(false), 1800);
                    }}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-bold text-cyan-200 cursor-pointer"
                  >
                    {copiedCode ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    {copiedCode ? 'Copied' : 'Copy Code'}
                  </button>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-6 text-xs">
              <div>
                <div className="text-[10px] uppercase text-slate-400 font-bold">Host Progress</div>
                <div className="font-black text-white">
                  Stage {raceRoom.host_stage}/13 · {raceRoom.host_score} PTS
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase text-slate-400 font-bold">Challenger Progress</div>
                <div className="font-black text-amber-300">
                  {raceRoom.guest_id
                    ? `Stage ${raceRoom.guest_stage}/13 · ${raceRoom.guest_score} PTS`
                    : 'Waiting for rival...'}
                </div>
              </div>
            </div>
          </section>
        )}

        {/* 1. ENTRY HUB */}
        {!run && !setupMode && (
          <div className="space-y-5">
            {savedRun && (
              <section className="rounded-2xl bg-[#0d1422]/60 backdrop-blur-md border border-amber-400/45 px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-[0_8px_32px_rgba(0,0,0,0.45)]">
                <div className="flex items-center gap-2.5 text-xs">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-400 animate-pulse shadow-[0_0_10px_rgba(251,191,36,0.9)]" />
                  <span className="font-black uppercase tracking-wider text-amber-300">
                    ACTIVE GAUNTLET RUN IN PROGRESS
                  </span>
                  <span className="text-slate-400">•</span>
                  <span className="font-mono-num text-slate-200">
                    Stage {savedRun.currentStageIndex} / 13 • {savedRun.stagesCleared} Cleared • Score{' '}
                    {Number(savedRun.score || 0).toLocaleString()}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setRun(savedRun)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black uppercase tracking-wider shadow-[0_4px_16px_rgba(251,191,36,0.3)] cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" fill="currentColor" /> RESUME RUN
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      clearActiveGauntletRun();
                      setSavedRun(null);
                    }}
                    className="px-3.5 py-2 rounded-xl bg-white/5 hover:bg-rose-500/20 border border-white/15 hover:border-rose-400/50 text-xs font-bold text-slate-200 hover:text-rose-200 transition-colors cursor-pointer"
                  >
                    Discard
                  </button>
                </div>
              </section>
            )}

            <GymBadgeCase earnedBadges={earnedBadges} />

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* Left Card: Solo League Gauntlet */}
              <section className="group rounded-2xl bg-[#0d1422]/75 backdrop-blur-md border border-amber-400/35 hover:border-amber-300/65 p-5 sm:p-6 flex flex-col justify-between gap-4 shadow-[0_8px_32px_rgba(0,0,0,0.45)] transition-all">
                <div className="space-y-4">
                  <div className="relative rounded-xl border border-amber-400/30 bg-gradient-to-br from-amber-500/18 via-[#0d1422]/80 to-[#070b14]/85 px-4 py-4 flex items-center justify-between gap-3 overflow-hidden">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#0d1422]/80 backdrop-blur-md border border-amber-400/50 text-[10px] font-black uppercase tracking-widest text-amber-300">
                      <Trophy className="w-3 h-3" /> SOLO ROGUELITE CAMPAIGN
                    </span>
                    <div className="w-10 h-10 rounded-xl bg-amber-400/15 border border-amber-400/40 flex items-center justify-center text-amber-300 shrink-0">
                      <Crown className="w-5 h-5" />
                    </div>
                  </div>

                  <div>
                    <h2 className="font-display text-xl font-black text-white">Solo League Gauntlet</h2>
                    <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">
                      Draft a 6-Pokémon squad (optionally mixing in your unlocked Trainer Collection), battle through all 8 Gyms, 4 Elite Four Masters, and Champion Cynthia with persistent HP and Pokémon Center checkpoints.
                    </p>
                  </div>

                  <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeCollection}
                      onChange={(e) => setIncludeCollection(e.target.checked)}
                      className="accent-amber-400 w-3.5 h-3.5"
                    />
                    <span>Include unlocked Pokémon from my Trainer Collection in the draft pool</span>
                  </label>
                </div>

                <div className="space-y-2.5 pt-1">
                  <div className="text-[11px] font-semibold text-amber-200/90 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                    <span>Launch below using the bottom Gauntlet Action Dock.</span>
                  </div>
                </div>
              </section>

              {/* Right Card: Online 1v1 Seed Race */}
              <section className="group rounded-2xl bg-[#0d1422]/75 backdrop-blur-md border border-[#20E6F0]/35 hover:border-cyan-300/65 p-5 sm:p-6 flex flex-col justify-between gap-4 shadow-[0_8px_32px_rgba(0,0,0,0.45)] transition-all">
                <div className="space-y-4">
                  <div className="relative rounded-xl border border-cyan-400/30 bg-gradient-to-br from-cyan-500/18 via-[#0d1422]/80 to-[#070b14]/85 px-4 py-4 flex items-center justify-between gap-3 overflow-hidden">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#0d1422]/80 backdrop-blur-md border border-[#20E6F0]/50 text-[10px] font-black uppercase tracking-widest text-[#20E6F0]">
                      <Zap className="w-3 h-3" /> ONLINE MULTIPLAYER • 1v1 RACE
                    </span>
                    <div className="w-10 h-10 rounded-xl bg-cyan-400/15 border border-cyan-400/40 flex items-center justify-center text-cyan-300 shrink-0">
                      <Users className="w-5 h-5" />
                    </div>
                  </div>

                  <div>
                    <h2 className="font-display text-xl font-black text-white">Online 1v1 Seed Race</h2>
                    <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">
                      Challenge a friend on the exact same seeded draft pool and checkpoint scout offers. Track each other&apos;s stage progress and score live via Realtime!
                    </p>
                  </div>
                </div>

                <div className="space-y-2.5 pt-1">
                  <button
                    type="button"
                    disabled={raceBusy}
                    onClick={handleHostRace}
                    className="w-full py-3.5 px-4 rounded-xl bg-gradient-to-r from-[#20E6F0] to-cyan-400 hover:brightness-105 text-slate-950 text-xs font-black uppercase tracking-widest inline-flex items-center justify-center gap-2 shadow-[0_8px_24px_rgba(32,230,240,0.28)] cursor-pointer disabled:opacity-50"
                  >
                    <Users className="w-4 h-4" />
                    <span>{raceBusy ? 'Creating Room...' : 'HOST RACE ROOM'}</span>
                  </button>

                  <form onSubmit={handleJoinRace} className="flex gap-2">
                    <input
                      type="text"
                      value={joinCodeInput}
                      onChange={(e) => setJoinCodeInput(e.target.value)}
                      placeholder="ENTER ROOM CODE (GYM-XXXXXX)"
                      className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl bg-[#070b14]/65 backdrop-blur-sm border border-white/15 text-xs text-white placeholder:text-slate-400 uppercase outline-none focus:border-[#20E6F0]"
                    />
                    <button
                      type="submit"
                      disabled={raceBusy || !joinCodeInput.trim()}
                      className="px-5 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/20 text-xs font-black text-white cursor-pointer disabled:opacity-45"
                    >
                      Join
                    </button>
                  </form>
                </div>
              </section>
            </div>

            <PrimaryActionDock
              dockTestId="gauntlet-hub-action-dock"
              testId={savedRun ? 'resume-gauntlet-run-btn' : 'start-solo-gauntlet-btn'}
              variant="amber"
              label={savedRun ? 'RESUME RUN' : 'START SOLO GAUNTLET RUN'}
              sublabel={
                savedRun
                  ? `Stage ${savedRun.currentStageIndex}/13 • ${savedRun.stagesCleared} Cleared • Score ${Number(savedRun.score || 0).toLocaleString()}`
                  : '8 Gyms · 4 Elite Four · Champion Cynthia'
              }
              icon={savedRun ? <Play className="w-4 h-4 fill-current" /> : <Swords className="w-4 h-4" />}
              onClick={savedRun ? () => setRun(savedRun) : handleStartSolo}
              secondaryActions={
                <>
                  {savedRun && (
                    <button
                      type="button"
                      data-testid="start-solo-gauntlet-btn"
                      onClick={handleStartSolo}
                      className="min-h-[46px] px-4 rounded-xl bg-white/10 hover:bg-white/15 border border-white/20 text-xs font-extrabold uppercase tracking-wider text-amber-200 cursor-pointer transition-colors"
                    >
                      START SOLO GAUNTLET RUN
                    </button>
                  )}
                  {activeSquad.length > 0 && (
                    <button
                      type="button"
                      data-testid="deploy-active-squad-gauntlet-btn"
                      disabled={deployingActiveSquad}
                      onClick={handleDeployActiveSquadToGauntlet}
                      className="min-h-[46px] px-3.5 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/55 text-cyan-100 text-xs font-extrabold uppercase tracking-wider inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <span className="truncate">
                        {deployingActiveSquad
                          ? 'Deploying...'
                          : `Deploy My Active Squad (${activeSquad.length}/6)`}
                      </span>
                      <span className="font-mono-num text-[10px] text-amber-300 shrink-0">
                        CP {squadPower.toLocaleString()}
                      </span>
                    </button>
                  )}
                </>
              }
            />
          </div>
        )}

        {/* 2. SQUAD ASSEMBLY (PICK 6 FROM 12 SEEDED CANDIDATES) */}
        {!run && setupMode === 'draft' && (
          <section
            data-testid="gauntlet-squad-draft"
            className="rounded-2xl bg-[#0d1422]/60 backdrop-blur-md border border-[#20E6F0]/35 p-3.5 sm:p-6 space-y-4 sm:space-y-5 shadow-[0_8px_32px_rgba(0,0,0,0.45)]"
          >
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div>
                <h2 className="text-base sm:text-lg font-black uppercase tracking-wide text-white">
                  Assemble Your 6-Pokémon Gauntlet Squad
                </h2>
                <p className="text-xs text-slate-400">
                  Seed: <code className="text-[#20E6F0]">{pendingSeed}</code> · Pick 6 Pokémon to enter Gym 1 ({selectedDraftIds.length}/6 selected)
                </p>
              </div>
              <div className="hidden md:flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSetupMode(null)}
                  className="px-3.5 py-2 rounded-xl bg-slate-900/90 border border-slate-700 text-xs font-bold text-slate-300 hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>

            {loadingCandidates ? (
              <div className="py-12 flex items-center justify-center gap-2 text-xs text-cyan-200">
                <Loader2 className="w-5 h-5 animate-spin text-[#20E6F0]" /> Loading seeded Pokédex candidates…
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                {draftCandidates.map((entry) => {
                  const p = entry.pokemon;
                  const picked = selectedDraftIds.includes(entry.pokemon_id);
                  return (
                    <button
                      key={entry.pokemon_id}
                      type="button"
                      onClick={() => toggleDraftPick(entry.pokemon_id)}
                      className={`rounded-xl border p-3 flex flex-col items-center text-center gap-2 transition-all cursor-pointer ${
                        picked
                          ? 'bg-[#20E6F0]/15 border-[#20E6F0] ring-2 ring-[#20E6F0]/30 -translate-y-0.5'
                          : 'bg-[#0F1828] border-slate-800 hover:border-slate-600'
                      }`}
                    >
                      <PokemonImage
                        officialArtworkUrl={p.official_artwork_url}
                        frontSpriteUrl={p.front_default_sprite}
                        alt={p.display_name}
                        className="w-16 h-16 object-contain"
                      />
                      <div className="text-xs font-black text-white truncate w-full">
                        {p.display_name}
                      </div>
                      <PokemonTypes primaryType={p.primary_type} secondaryType={p.secondary_type} size="xs" />
                      <div className="text-[10px] font-bold text-amber-300">
                        BST {p.base_stat_total || p.pokemon_stats?.base_stat_total || '—'}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            <PrimaryActionDock
              dockTestId="gauntlet-draft-action-dock"
              testId="gauntlet-enter-gym-1-btn"
              variant="amber"
              disabled={selectedDraftIds.length !== 6}
              label={`ENTER GYM 1 (${selectedDraftIds.length}/6)`}
              disabledLabel={`SELECT 6 POKÉMON TO ENTER GYM 1 (${selectedDraftIds.length}/6)`}
              icon={<Swords className="w-4 h-4" />}
              onClick={handleConfirmSquad}
              secondaryActions={
                <>
                  <button
                    type="button"
                    onClick={() => setSetupMode(null)}
                    className="min-h-[46px] px-4 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-white/15 text-xs font-bold uppercase tracking-wider text-slate-200 cursor-pointer"
                  >
                    Cancel
                  </button>
                  {activeSquad.length > 0 && !pendingRaceRoom && (
                    <button
                      type="button"
                      disabled={deployingActiveSquad}
                      onClick={handleDeployActiveSquadToGauntlet}
                      className="min-h-[46px] px-4 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/55 text-xs font-extrabold uppercase tracking-wider text-cyan-200 cursor-pointer disabled:opacity-50"
                    >
                      {deployingActiveSquad
                        ? 'Deploying...'
                        : `Deploy Active Squad (${activeSquad.length}/6)`}
                    </button>
                  )}
                </>
              }
            />
          </section>
        )}

        {/* 3. GAUNTLET MAP & CURRENT STAGE CHALLENGER */}
        {run && run.phase === 'map' && (() => {
          const currentStage = getStageMeta(run.currentStageIndex);
          return (
            <div className="space-y-4 sm:space-y-5 pt-2 sm:pt-4 md:pl-dock-clearance">
              {run.lastRewardApplied && (
                <div className="rounded-xl bg-emerald-950/40 border border-emerald-500/45 px-4 py-2.5 text-xs text-emerald-200 font-semibold">
                  {run.lastRewardApplied}
                </div>
              )}

              {/* Active Stage Spotlight */}
              <section className="rounded-2xl bg-[#0d1422]/60 backdrop-blur-md border border-amber-400/45 p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5 shadow-[0_8px_32px_rgba(0,0,0,0.45)]">
                <div className="space-y-2 max-w-2xl">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-full bg-amber-400/15 border border-amber-400/50 text-[10px] font-black uppercase tracking-widest text-amber-300">
                      Stage {currentStage.stageIndex} / 13 · {currentStage.tier.replace('_', ' ')}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-[10px] font-bold uppercase text-cyan-200">
                      Specialty: {currentStage.specialtyType} · AI: {currentStage.difficulty}
                    </span>
                    {currentStage.badgeName && (
                      <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/45 text-[10px] font-bold text-emerald-300">
                        Reward: {currentStage.badgeName}
                      </span>
                    )}
                  </div>
                  <h2 className="text-2xl font-black text-white">{currentStage.leaderName}</h2>
                  <p className="text-xs text-slate-300 italic">&ldquo;{currentStage.quote}&rdquo;</p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      clearActiveGauntletRun();
                      setSavedRun(null);
                      setRun(null);
                    }}
                    className="px-3.5 py-2.5 rounded-xl bg-slate-900 hover:bg-rose-950/60 border border-slate-700 hover:border-rose-500/50 text-xs font-bold text-slate-300 cursor-pointer"
                  >
                    Abandon Run
                  </button>
                </div>
              </section>

              {/* Persistent Squad HP Strip */}
              <section className="rounded-2xl bg-[#0d1422]/60 backdrop-blur-md border border-white/15 p-4 space-y-3 shadow-[0_8px_32px_rgba(0,0,0,0.45)]">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-black uppercase tracking-wider text-white">
                    Your Gauntlet Squad (Persistent HP)
                  </span>
                  <span className="text-amber-300 font-bold">Score: {run.score} PTS</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                  {run.team.map((m) => {
                    const pct = Math.round((m.currentHp / Math.max(1, m.maxHp)) * 100);
                    return (
                      <div
                        key={m.slot_number}
                        className={`rounded-xl border p-2.5 space-y-1.5 ${
                          m.fainted
                            ? 'bg-rose-950/20 border-rose-500/35 opacity-60'
                            : 'bg-[#0F1828] border-slate-800'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <PokemonImage
                            officialArtworkUrl={m.pokemon?.official_artwork_url}
                            frontSpriteUrl={m.pokemon?.front_default_sprite}
                            alt={m.pokemon?.display_name || 'Pokémon'}
                            className="w-10 h-10 object-contain shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="text-[11px] font-black text-white truncate">
                              {m.pokemon?.display_name}
                            </div>
                            <div className="text-[10px] text-slate-400">
                              {m.fainted ? 'FAINTED' : `${m.currentHp}/${m.maxHp} HP`}
                            </div>
                          </div>
                        </div>
                        <div className="h-1.5 rounded-full bg-slate-900 overflow-hidden">
                          <div
                            className={`h-full transition-all ${
                              pct > 50 ? 'bg-emerald-400' : pct > 20 ? 'bg-amber-400' : 'bg-rose-500'
                            }`}
                            style={{ width: `${m.fainted ? 0 : pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* 13-Stage League Ladder */}
              <section className="rounded-2xl bg-[#0d1422]/60 backdrop-blur-md border border-white/15 p-4 space-y-3 shadow-[0_8px_32px_rgba(0,0,0,0.45)]">
                <div className="text-xs font-black uppercase tracking-wider text-slate-300">
                  13-Stage League Progression
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
                  {GAUNTLET_STAGES.map((st) => {
                    const cleared = st.stageIndex <= run.stagesCleared;
                    const active = st.stageIndex === run.currentStageIndex;
                    return (
                      <div
                        key={st.stageIndex}
                        className={`rounded-xl border p-2.5 text-center space-y-1 ${
                          cleared
                            ? 'bg-emerald-500/12 border-emerald-400/45 text-emerald-200'
                            : active
                              ? 'bg-amber-400/15 border-amber-400 text-amber-200 shadow-[0_0_15px_rgba(250,204,21,0.2)]'
                              : 'bg-[#090F1B] border-slate-800/80 text-slate-500'
                        }`}
                      >
                        <div className="text-[10px] font-black uppercase">
                          {st.stageIndex <= 8
                            ? `Gym ${st.stageIndex}`
                            : st.stageIndex <= 12
                              ? `E4 #${st.stageIndex - 8}`
                              : 'Champion'}
                        </div>
                        <div className="text-[11px] font-bold truncate">
                          {st.leaderName.replace('Gym Leader ', '').replace('Elite Four ', '').replace('League Champion ', '')}
                        </div>
                        <div className="text-[9px] uppercase opacity-80">{st.specialtyType}</div>
                      </div>
                    );
                  })}
                </div>
              </section>

              <PrimaryActionDock
                dockTestId="gauntlet-stage-action-dock"
                testId="gauntlet-challenge-leader-btn"
                variant="amber"
                disabled={loadingStageBattle}
                loading={loadingStageBattle}
                loadingLabel="ENTERING STADIUM..."
                label={`CHALLENGE ${currentStage.leaderName.toUpperCase()}`}
                sublabel={`Stage ${currentStage.stageIndex}/13 · ${currentStage.specialtyType} Specialty · AI: ${currentStage.difficulty}`}
                icon={<Swords className="w-4 h-4" />}
                onClick={handleLaunchStageBattle}
              />
            </div>
          );
        })()}

        {/* 4. POKÉMON CENTER CHECKPOINT BETWEEN STAGES */}
        {run && run.phase === 'checkpoint' && (
          <GauntletCheckpointView
            run={run}
            scoutOffers={scoutOffers}
            selectedScoutId={selectedScoutId}
            onSelectScoutId={setSelectedScoutId}
            selectedSwapSlot={selectedSwapSlot}
            onChangeSwapSlot={setSelectedSwapSlot}
            onApplyReward={handleApplyCheckpoint}
          />
        )}

        {/* 5. CHAMPION VICTORY OR RUN FAILED SCREEN */}
        {run && (run.phase === 'champion' || run.phase === 'failed') && (
          <section className="rounded-3xl bg-[#0d1422]/70 backdrop-blur-xl border border-amber-400/50 p-8 text-center space-y-5 max-w-2xl mx-auto shadow-[0_20px_60px_rgba(0,0,0,0.65)]">
            {run.phase === 'champion' && (
              <div className="inline-flex items-center gap-2 px-4 py-1 rounded-full bg-gradient-to-r from-amber-500/30 via-emerald-500/25 to-amber-500/30 border border-amber-300/65 text-[11px] font-black uppercase tracking-widest text-amber-200">
                <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                STAGE 13 CLEARED • GRAND CHAMPIONSHIP VICTORY!
              </div>
            )}
            <div
              className={`w-16 h-16 rounded-2xl mx-auto flex items-center justify-center border ${
                run.phase === 'champion'
                  ? 'bg-amber-400/20 border-amber-400 text-amber-300'
                  : 'bg-rose-500/15 border-rose-500/45 text-rose-400'
              }`}
            >
              {run.phase === 'champion' ? (
                <Crown className="w-8 h-8" />
              ) : (
                <Shield className="w-8 h-8" />
              )}
            </div>
            <div className="space-y-1">
              <h2 className="text-3xl font-black uppercase text-white">
                {run.phase === 'champion' ? 'League Champion!' : 'Gauntlet Run Ended'}
              </h2>
              <p className="text-sm text-slate-300">
                {run.phase === 'champion'
                  ? 'You conquered all 8 Gym Leaders, the Elite Four, and Champion Cynthia!'
                  : `Defeated at Stage ${run.currentStageIndex} (${getStageMeta(run.currentStageIndex).leaderName}). All earned Gym Badges and Trainer XP have been permanently saved!`}
              </p>
            </div>
            <div className="grid grid-cols-3 gap-3 text-xs">
              <div className="rounded-xl bg-[#0F1828] border border-slate-800 p-3">
                <div className="text-slate-400 uppercase text-[10px] font-bold">Stages Cleared</div>
                <div className="text-xl font-black text-[#20E6F0]">{run.stagesCleared} / 13</div>
              </div>
              <div className="rounded-xl bg-[#0F1828] border border-slate-800 p-3">
                <div className="text-slate-400 uppercase text-[10px] font-bold">Run Score</div>
                <div className="text-xl font-black text-amber-400">{run.score}</div>
              </div>
              <div className="rounded-xl bg-[#0F1828] border border-slate-800 p-3">
                <div className="text-slate-400 uppercase text-[10px] font-bold">Badges Earned</div>
                <div className="text-xl font-black text-emerald-400">
                  {run.badgesEarnedInRun?.length || 0}
                </div>
              </div>
            </div>
            <div className="flex flex-wrap justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  setRun(null);
                  setRaceRoom(null);
                }}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black uppercase cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" /> New Gauntlet Run
              </button>
              <button
                type="button"
                onClick={() => onNavigate?.('profile')}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-bold text-white cursor-pointer"
              >
                <Award className="w-4 h-4 text-amber-400" /> View Badge Case
              </button>
            </div>
          </section>
        )}

        {/* Shared Bottom Community Dock */}
        <footer className="rounded-2xl bg-[#0d1422]/60 backdrop-blur-md border border-white/15 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs shadow-[0_8px_32px_rgba(0,0,0,0.45)]">
          <div className="flex flex-wrap items-center gap-2.5 text-slate-200 font-semibold">
            <span className="inline-flex items-center gap-1.5 text-amber-300 font-black">
              <Flame className="w-3.5 h-3.5" />
              Badges: {earnedBadges.length} / 8
            </span>
            <span className="text-slate-500">•</span>
            <span className="text-slate-300">
              Trainer XP: {Number(bundle?.profile?.xp || bundle?.xp || 0).toLocaleString()} XP
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate?.('community')}
              className="px-5 min-h-[44px] rounded-xl bg-cyan-500/15 border border-cyan-400/45 text-cyan-200 hover:bg-cyan-500/25 font-bold uppercase tracking-wider shadow-[0_0_16px_rgba(34,211,238,0.18)] inline-flex items-center gap-2 cursor-pointer transition-colors"
            >
              <Users className="w-4 h-4 text-cyan-300" />
              FRIENDS HUB
            </button>
            <button
              type="button"
              onClick={() => onNavigate?.('home')}
              className="px-5 min-h-[44px] rounded-xl bg-[#0d1422]/70 backdrop-blur-md border border-amber-400/40 text-amber-300 hover:bg-amber-400/15 font-bold uppercase tracking-wider inline-flex items-center gap-2 cursor-pointer transition-colors"
            >
              <Settings className="w-4 h-4 text-amber-300" />
              SETTINGS
            </button>
          </div>
        </footer>
      </div>
      )}
    </main>
  );
}
