import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Castle,
  Cpu,
  Crosshair,
  Globe,
  HelpCircle,
  LogOut,
  Play,
  Settings,
  Sparkles,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  getArena2DBackLabel,
  loadArena2DNavSession,
  resolveArena2DParamFromScreen,
  resolveArena2DParentScreen,
  resolveArena2DScreenFromParam,
  saveArena2DNavSession,
} from '../arena2d/arena2dNavigation.js';
import {
  getStarterPokemonRoster,
  getTowerFloorConfig,
  loadSavedArenaTeams,
  loadTowerProgress,
  recordStoryStageVictory,
  saveTowerProgress,
} from '../arena2d/arena2dProgression.js';
import {
  ARENA_3D_QUALITY_PRESETS,
  loadArena3DSettings,
  saveArena3DSettings,
} from '../arena2d/arena3dSettings.js';
import { selectCompetitiveMoveset } from '../battle/battleDamageCalculator.js';
import Arena3DHubBackdrop from '../components/arena2d/Arena3DHubBackdrop.jsx';
import BackButton from '../components/BackButton.jsx';
import HowItWorksButton from '../components/tutorials/HowItWorksButton.jsx';
import ArenaBackButton from '../components/arena2d/ArenaBackButton.jsx';
import ArenaContinueButton from '../components/arena2d/ArenaContinueButton.jsx';
import PrimaryActionDock from '../components/ui/PrimaryActionDock.tsx';
import Arena2DBattlePrep from '../components/arena2d/Arena2DBattlePrep.jsx';
import Arena2DLiveBattle from '../components/arena2d/Arena2DLiveBattle.jsx';
import Arena2DMatchResults from '../components/arena2d/Arena2DMatchResults.jsx';
import {
  EndlessTowerView,
  OnlineAndLocalHubView,
  StoryModeView,
  YourTeamsView,
} from '../components/arena2d/Arena2DModesHub.jsx';
import Arena2DTeamBuilder from '../components/arena2d/Arena2DTeamBuilder.jsx';
import AudioControls from '../components/AudioControls.tsx';
import PokemonImage from '../components/PokemonImage.jsx';
import { useAuth } from '../hooks/useAuth.jsx';
import { useNavigationHistory } from '../hooks/useNavigationHistory.jsx';
import { usePokemonStorage } from '../hooks/usePokemonStorage.jsx';
import { computeBattleCrossModeRewards } from '../utils/crossModeEconomy.js';
import { useProgression } from '../hooks/useProgression.jsx';
import { caughtToArena2DSlot, BOSS_SQUAD_PRESETS } from '../squad/squadBattleEngine.js';
import {
  buildSquadChallenge3DPayload,
  clearSquadChallenge3DPayload,
  computeSquadChallenge3DRewards,
  formatOpponentCpuDisplayLabel,
  hasSquadChallengeBeenSettled,
  loadSquadChallenge3DPayload,
  markSquadChallengeSettled,
  preloadSquadChallengeSprites,
  readSquadChallengeQueryParams,
  saveSquadChallenge3DPayload,
} from '../squad/squadChallenge3DHandoff.ts';
import {
  fetchPublicTrainerActiveSquad,
  recordSquadChallengeResult,
} from '../services/squadChallengeService.js';
import { SQUAD_TACTICAL_DIFFICULTY } from '../arena2d/squadTacticalAI.ts';
import {
  cpuConfigToBattleTeam,
  loadCpuSquadConfig,
  normalizeCpuSquadConfig,
  persistCpuSquadConfig,
} from '../arena2d/cpuSquadSelection.js';
import { extractDistinctTeamTypes } from '../progression/xpEngine.js';
import {
  getSoundSettings,
  playSound,
  setMasterVolume,
  setMusicEnabled,
  setMusicVolume,
  setSfxVolume,
  setSoundEnabled,
} from '../services/soundManager.js';
import { playPokemonCry, playSfx } from '../lib/audioEngine.ts';
import { isSupabaseConfigured } from '../services/supabaseClient.js';

const HOME_MENU_ITEMS = [
  { key: 'quick', label: 'Quick Battle', subtitle: 'Pick squad & fight fast.', icon: Crosshair },
  { key: 'cpu', label: 'VS CPU', subtitle: 'Easy • Normal • Hard • Expert', icon: Cpu },
  { key: 'story', label: 'Story Mode', subtitle: '5 Arena Guardian chapters.', icon: BookOpen },
  { key: 'tower', label: 'Endless Tower', subtitle: 'Climb ascending floors.', icon: Castle },
  { key: 'teams', label: 'Your Teams', subtitle: 'Build, edit & save squads.', icon: Users },
  { key: 'online', label: 'Online', subtitle: 'Private Rooms • Invite Codes', icon: Globe },
];

const TYPE_GLOW_MAP = {
  fire: 'rgba(249, 115, 22, 0.36)',
  water: 'rgba(56, 189, 248, 0.36)',
  grass: 'rgba(16, 185, 129, 0.36)',
  electric: 'rgba(250, 204, 21, 0.38)',
  psychic: 'rgba(236, 72, 153, 0.36)',
  dragon: 'rgba(99, 102, 241, 0.36)',
  ghost: 'rgba(168, 85, 247, 0.36)',
  fighting: 'rgba(244, 63, 94, 0.34)',
  normal: 'rgba(226, 232, 240, 0.25)',
  ice: 'rgba(32, 230, 240, 0.36)',
};

function generateCpuOpponentTeam(teamSize = 3, excludeIds = []) {
  const starters = getStarterPokemonRoster();
  const excluded = new Set(excludeIds);
  const candidates = starters.filter((m) => !excluded.has(m.id));
  const pool = candidates.length >= teamSize ? candidates : starters;
  const shuffled = [...pool].sort(() => Math.random() - 0.5);
  return shuffled.slice(0, teamSize).map((mon) => ({
    pokemon_id: mon.id,
    pokemon: mon,
    customMoves: selectCompetitiveMoveset(mon).slice(0, 4),
    selectedAbilityName: mon.pokemon_abilities?.[0]?.abilities?.name || null,
  }));
}

function buildSavedPlayerRoster(teamSize = 3) {
  const saved = loadSavedArenaTeams()?.[0];
  const baseList = saved?.roster?.length
    ? saved.roster
    : getStarterPokemonRoster().slice(0, teamSize);
  return baseList
    .slice(0, teamSize)
    .map((slot) => {
      const p = slot?.pokemon || slot;
      if (!p?.id) return null;
      return {
        pokemon_id: p.id,
        pokemon: p,
        customMoves: slot?.customMoves || selectCompetitiveMoveset(p).slice(0, 4),
        selectedAbilityName: slot?.selectedAbilityName || p.pokemon_abilities?.[0]?.abilities?.name || null,
      };
    })
    .filter(Boolean);
}

export default function PokemonArena2DPage({
  param = null,
  typeMatrix = [],
  onNavigate,
}) {
  const { activeTrainer, isRegistered, user } = useAuth();
  const navHistory = useNavigationHistory();
  const { submitMatchResult } = useProgression();
  const {
    activeSquad = [],
    squadPower = 0,
    adjustPokeCoins,
    grantCrossModeReward,
    pendingArenaDeployPokemon,
    setPendingArenaDeployPokemon,
  } = usePokemonStorage() || {};

  const initialRestored = useMemo(() => loadArena2DNavSession(), []);
  const initialFromParam = useMemo(() => resolveArena2DScreenFromParam(param), [param]);

  const [screen, setScreen] = useState(initialFromParam.screen);
  const [onlineRoomId, setOnlineRoomId] = useState(initialFromParam.onlineRoomId || null);
  const [screenStack, setScreenStack] = useState(() =>
    Array.isArray(initialRestored?.screenStack) ? initialRestored.screenStack : []
  );
  const [builderMode, setBuilderMode] = useState(
    initialFromParam.builderMode || initialRestored?.builderMode || 'quick'
  );
  const [builderInitialTeam, setBuilderInitialTeam] = useState(
    initialRestored?.builderInitialTeam || null
  );
  const [builderDraft, setBuilderDraft] = useState(initialRestored?.builderDraft || null);
  const [builderSaveOnly, setBuilderSaveOnly] = useState(false);

  // Active Match, Battle Prep & Preserved Results state
  const [matchConfig, setMatchConfig] = useState(() => {
    const initialChallenge = initialFromParam.screen === 'battle' ? loadSquadChallenge3DPayload() : null;
    if (initialChallenge) {
      return {
        teamA: initialChallenge.teamA,
        teamB: initialChallenge.teamB,
        playerA: {
          id: initialChallenge.playerMeta?.id || 'p1',
          name: initialChallenge.playerMeta?.squadName || initialChallenge.playerMeta?.name || 'Your Squad',
          avatarKey: initialChallenge.playerMeta?.avatarKey || 'pikachu',
        },
        playerB: {
          id: initialChallenge.opponentMeta?.id || 'rival',
          name: formatOpponentCpuDisplayLabel(initialChallenge.opponentMeta || {}),
          avatarKey: initialChallenge.opponentMeta?.avatarKey || 'charizard',
        },
        arenaKey: initialChallenge.arenaKey || 'grass',
        environmentEffectsEnabled: true,
        vsCpu: true,
        cpuDifficulty: SQUAD_TACTICAL_DIFFICULTY,
        mode: 'squad-challenge',
        challengeId: initialChallenge.challengeId,
        sourceRoute: initialChallenge.sourceRoute || 'community',
        playerMeta: initialChallenge.playerMeta,
        opponentMeta: initialChallenge.opponentMeta,
      };
    }
    return initialRestored?.matchConfig || null;
  });
  const [hydratingSquadChallenge, setHydratingSquadChallenge] = useState(false);
  const [prepIntent, setPrepIntent] = useState(initialRestored?.prepIntent || 'prep');
  const [rematchNonce, setRematchNonce] = useState(0);
  const [completedBattle, setCompletedBattle] = useState(initialRestored?.completedBattle || null);

  // Story / Tower active context
  const [activeStoryChapter, setActiveStoryChapter] = useState(
    initialRestored?.activeStoryChapter || null
  );
  const [activeTowerFloor, setActiveTowerFloor] = useState(
    initialRestored?.activeTowerFloor || null
  );
  const [towerFloorClearedPrompt, setTowerFloorClearedPrompt] = useState(
    initialRestored?.towerFloorClearedPrompt || null
  );

  // Modals, Settings & Selected Menu Highlight
  const [soundState, setSoundState] = useState(() => getSoundSettings());
  const [arena3dCfg, setArena3dCfg] = useState(() => loadArena3DSettings());
  const [showSettings, setShowSettings] = useState(false);
  const [showHowToPlay, setShowHowToPlay] = useState(false);
  const [selectedMenuKey, setSelectedMenuKey] = useState(() => {
    const saved = initialRestored?.selectedMenuKey || 'quick';
    return HOME_MENU_ITEMS.some((item) => item.key === saved) ? saved : 'quick';
  });

  const screenRef = useRef(screen);
  screenRef.current = screen;
  const builderModeRef = useRef(builderMode);
  builderModeRef.current = builderMode;
  const lastPushedParamRef = useRef(param);

  const ringRoster = useMemo(() => getStarterPokemonRoster().slice(0, 10), []);
  const isConnected = isSupabaseConfigured();

  // Sync external URL param changes (browser Back / Forward or Sidebar link)
  useEffect(() => {
    if (param === lastPushedParamRef.current) return;
    lastPushedParamRef.current = param;
    const mapped = resolveArena2DScreenFromParam(param);
    if (mapped.builderMode) setBuilderMode(mapped.builderMode);
    setOnlineRoomId(mapped.onlineRoomId || null);
    setScreen(mapped.screen);
    if (mapped.screen === 'home') {
      setScreenStack([]);
    }
  }, [param]);

  // Hydrate 6v6 Squad Challenge from sessionStorage or URL query params (recovers cleanly on browser refresh)
  useEffect(() => {
    if (screen !== 'battle') return undefined;
    const stored = loadSquadChallenge3DPayload();
    const qs = readSquadChallengeQueryParams();

    if (stored && (!matchConfig || matchConfig.challengeId !== stored.challengeId)) {
      preloadSquadChallengeSprites(stored.teamA, stored.teamB);
      setMatchConfig({
        teamA: stored.teamA,
        teamB: stored.teamB,
        playerA: {
          id: stored.playerMeta?.id || user?.id || 'p1',
          name: stored.playerMeta?.squadName || stored.playerMeta?.name || activeTrainer?.displayName || 'Your Squad',
          avatarKey: stored.playerMeta?.avatarKey || activeTrainer?.avatarKey || 'pikachu',
        },
        playerB: {
          id: stored.opponentMeta?.id || 'rival',
          name: formatOpponentCpuDisplayLabel(stored.opponentMeta || {}),
          avatarKey: stored.opponentMeta?.avatarKey || 'charizard',
        },
        arenaKey: stored.arenaKey || 'grass',
        environmentEffectsEnabled: true,
        vsCpu: true,
        cpuDifficulty: SQUAD_TACTICAL_DIFFICULTY,
        mode: 'squad-challenge',
        challengeId: stored.challengeId,
        sourceRoute: stored.sourceRoute || 'community',
        playerMeta: stored.playerMeta,
        opponentMeta: stored.opponentMeta,
      });
      return undefined;
    }

    // Reload recovery when sessionStorage was cleared but ?mode=squad-challenge&opponentId=... is in URL
    if (!stored && qs.isSquadChallenge && qs.opponentId && activeSquad.length > 0 && !matchConfig) {
      let cancelled = false;
      setHydratingSquadChallenge(true);
      const bossPreset = BOSS_SQUAD_PRESETS.find((b) => b.id === qs.opponentId || b.key === qs.opponentId);
      const loadOpponent = bossPreset
        ? Promise.resolve({
            squad: bossPreset.squad,
            squadPower: bossPreset.squadPower,
            meta: {
              id: bossPreset.id,
              key: bossPreset.key || bossPreset.id,
              type: 'boss',
              name: bossPreset.name,
              squadName: bossPreset.name,
              avatarKey: 'charizard',
              squadPower: bossPreset.squadPower,
              rewardCoins: bossPreset.rewardCoins,
              rewardXp: bossPreset.rewardXp,
            },
          })
        : fetchPublicTrainerActiveSquad(qs.opponentId).then((res) => ({
            squad: res?.squad || [],
            squadPower: res?.squadPower || 0,
            meta: {
              id: qs.opponentId,
              key: `trainer:${qs.opponentId}`,
              userId: qs.opponentId,
              type: 'trainer',
              name: 'Rival Trainer',
              squadName: 'Active Squad',
              avatarKey: 'charizard',
              squadPower: res?.squadPower || 0,
            },
          }));

      loadOpponent
        .then((opp) => {
          if (cancelled || !opp.squad.length) return;
          const rebuilt = buildSquadChallenge3DPayload({
            playerSquad: activeSquad,
            opponentSquad: opp.squad,
            playerMeta: {
              id: user?.id || 'p1',
              name: activeTrainer?.displayName || 'Your Squad',
              squadName: activeTrainer?.displayName || 'Your Squad',
              avatarKey: activeTrainer?.avatarKey || 'pikachu',
              squadPower,
            },
            opponentMeta: opp.meta,
            arenaKey: qs.arenaKey || 'grass',
            sourceRoute: 'community',
          });
          saveSquadChallenge3DPayload(rebuilt);
          preloadSquadChallengeSprites(rebuilt.teamA, rebuilt.teamB);
          setMatchConfig({
            teamA: rebuilt.teamA,
            teamB: rebuilt.teamB,
            playerA: {
              id: rebuilt.playerMeta.id,
              name: rebuilt.playerMeta.squadName || rebuilt.playerMeta.name,
              avatarKey: rebuilt.playerMeta.avatarKey || 'pikachu',
            },
            playerB: {
              id: rebuilt.opponentMeta.id,
              name: formatOpponentCpuDisplayLabel(rebuilt.opponentMeta),
              avatarKey: rebuilt.opponentMeta.avatarKey || 'charizard',
            },
            arenaKey: rebuilt.arenaKey,
            environmentEffectsEnabled: true,
            vsCpu: true,
            cpuDifficulty: SQUAD_TACTICAL_DIFFICULTY,
            mode: 'squad-challenge',
            challengeId: rebuilt.challengeId,
            sourceRoute: rebuilt.sourceRoute,
            playerMeta: rebuilt.playerMeta,
            opponentMeta: rebuilt.opponentMeta,
          });
        })
        .finally(() => {
          if (!cancelled) setHydratingSquadChallenge(false);
        });

      return () => {
        cancelled = true;
      };
    }
    return undefined;
  }, [screen, activeSquad, squadPower, user?.id, activeTrainer?.displayName, activeTrainer?.avatarKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Persist Arena 3D workflow draft & completed results across refresh/back/forward
  useEffect(() => {
    saveArena2DNavSession({
      screenStack: screenStack.slice(-15),
      builderMode,
      builderInitialTeam,
      builderDraft,
      matchConfig,
      prepIntent,
      completedBattle,
      activeStoryChapter,
      activeTowerFloor,
      towerFloorClearedPrompt,
      selectedMenuKey,
    });
  }, [
    screenStack,
    builderMode,
    builderInitialTeam,
    builderDraft,
    matchConfig,
    prepIntent,
    completedBattle,
    activeStoryChapter,
    activeTowerFloor,
    towerFloorClearedPrompt,
    selectedMenuKey,
  ]);

  const pushArenaScreen = useCallback(
    (nextScreen, { modeOverride = null, replace = false, recordStack = true, fromBack = false } = {}) => {
      const current = screenRef.current;
      const effectiveMode = modeOverride ?? builderModeRef.current;
      if (recordStack && !fromBack && current !== nextScreen) {
        setScreenStack((stk) => [...stk.slice(-15), current]);
      }
      setScreen(nextScreen);
      const nextParam = resolveArena2DParamFromScreen(nextScreen, effectiveMode);
      lastPushedParamRef.current = nextParam;
      onNavigate?.('arena-3d', nextParam, { replace, fromBack });
    },
    [onNavigate]
  );
  const navigateArenaScreen = pushArenaScreen;

  const goBackArenaScreen = useCallback(() => {
    const current = screenRef.current;
    if (screenStack.length > 0) {
      const previous = screenStack[screenStack.length - 1];
      setScreenStack((stk) => stk.slice(0, -1));
      navigateArenaScreen(previous, { recordStack: false, fromBack: true });
      return;
    }

    if (current !== 'home') {
      const parentScreen =
        resolveArena2DParentScreen(current, {
          builderMode: builderModeRef.current,
          mode: matchConfig?.mode,
        }) || 'home';
      navigateArenaScreen(parentScreen, { recordStack: false, fromBack: true });
      return;
    }

    if (navHistory?.goBack) {
      navHistory.goBack('home');
    } else {
      onNavigate?.('home');
    }
  }, [screenStack, matchConfig?.mode, navigateArenaScreen, navHistory, onNavigate]);

  const exitToArenaHome = useCallback(() => {
    setScreenStack([]);
    setPrepIntent('prep');
    navigateArenaScreen('home', { recordStack: false });
  }, [navigateArenaScreen]);

  const handleToggleSound = () => {
    const next = !soundState.enabled;
    setSoundEnabled(next);
    setSoundState(getSoundSettings());
  };

  const openMenuDestination = (key) => {
    setSelectedMenuKey(key);
    playSound('click', { forceGesture: true });
    setActiveStoryChapter(null);
    setActiveTowerFloor(null);
    setTowerFloorClearedPrompt(null);

    if (key === 'quick' || key === 'cpu') {
      setBuilderMode(key);
      if (builderDraft && builderDraft.mode === key) {
        setBuilderInitialTeam({
          name: builderDraft.teamName,
          teamSize: builderDraft.teamSize,
          roster: builderDraft.team,
        });
      } else {
        setBuilderInitialTeam(null);
      }
      setBuilderSaveOnly(false);
      navigateArenaScreen('builder', { modeOverride: key });
      return;
    }
    navigateArenaScreen(key);
  };

  const buildMatchConfigFromBuilderCfg = useCallback(
    (cfg, modeOverride = builderMode) => {
      const cpuSquadConfig = normalizeCpuSquadConfig(
        cfg.cpuSquadConfig,
        cfg.team,
        modeOverride === 'cpu' ? cfg.cpuDifficulty || 'normal' : 'normal',
        Math.min(3, cfg.team.length || 3)
      );
      persistCpuSquadConfig(modeOverride, Math.min(3, cfg.team.length || 3), cpuSquadConfig);
      return {
        teamA: cfg.team,
        teamB: cpuConfigToBattleTeam(cpuSquadConfig),
        playerA: {
          id: 'p1',
          name: activeTrainer?.displayName || cfg.teamName || 'Trainer',
          avatarKey: activeTrainer?.avatarKey || 'pikachu',
        },
        playerB: {
          id: 'cpu',
          name:
            modeOverride === 'cpu'
              ? `PokéBot (${String(cfg.cpuDifficulty || 'normal').toUpperCase()})`
              : 'Arena Rival',
          avatarKey: 'charizard',
        },
        arenaKey: cfg.arenaKey || 'grass',
        environmentEffectsEnabled: cfg.environmentEffectsEnabled ?? true,
        vsCpu: true,
        cpuDifficulty: modeOverride === 'cpu' ? cfg.cpuDifficulty || 'normal' : 'normal',
        cpuSquadConfig,
        mode: modeOverride,
      };
    },
    [activeTrainer?.avatarKey, activeTrainer?.displayName, builderMode]
  );

  const handleDeployActiveSquad = useCallback(
    (leadPokemon = null, { instantBattle = false } = {}) => {
      const ordered = [];
      const seenIds = new Set();
      if (leadPokemon) {
        ordered.push(leadPokemon);
        if (leadPokemon.id) seenIds.add(leadPokemon.id);
      }
      for (const mon of activeSquad || []) {
        if (ordered.length >= 6) break;
        if (mon?.id && seenIds.has(mon.id)) continue;
        ordered.push(mon);
        if (mon?.id) seenIds.add(mon.id);
      }
      if (ordered.length === 0) return;

      const roster = ordered.map((m) => caughtToArena2DSlot(m));
      const cfg = {
        team: roster,
        teamName: leadPokemon
          ? `${leadPokemon.nickname || leadPokemon.display_name}’s Squad`
          : 'My Active Squad',
        teamSize: roster.length,
        arenaKey: builderDraft?.arenaKey || 'grass',
        environmentEffectsEnabled: true,
        allowDuplicates: true,
        cpuDifficulty: 'normal',
        mode: 'quick',
      };

      playSound('battleStart', { forceGesture: true });
      const leadId = roster[0]?.species_id || roster[0]?.pokemon_id;
      if (leadId) playPokemonCry(leadId, 0.9);
      setActiveStoryChapter(null);
      setActiveTowerFloor(null);
      setTowerFloorClearedPrompt(null);
      setBuilderMode('quick');
      setBuilderDraft(cfg);
      setBuilderInitialTeam({
        name: cfg.teamName,
        teamSize: cfg.teamSize,
        roster: cfg.team,
      });

      if (instantBattle) {
        setMatchConfig(buildMatchConfigFromBuilderCfg(cfg, 'quick'));
        setRematchNonce((n) => n + 1);
        navigateArenaScreen('battle', { modeOverride: 'quick' });
      } else {
        setPrepIntent('prep');
        navigateArenaScreen('prep', { modeOverride: 'quick' });
      }
    },
    [
      activeSquad,
      builderDraft?.arenaKey,
      buildMatchConfigFromBuilderCfg,
      navigateArenaScreen,
    ]
  );

  // Consume 1-click "Arena 3D" deploy trigger from /squad cards
  useEffect(() => {
    if (!pendingArenaDeployPokemon) return;
    const target = pendingArenaDeployPokemon;
    setPendingArenaDeployPokemon(null);
    handleDeployActiveSquad(target, { instantBattle: true });
  }, [pendingArenaDeployPokemon, setPendingArenaDeployPokemon, handleDeployActiveSquad]);

  const handleContinueFromBuilder = (cfg) => {
    const savedDraft = { ...cfg, mode: builderMode };
    setBuilderDraft(savedDraft);
    setBuilderInitialTeam({
      name: cfg.teamName,
      teamSize: cfg.teamSize,
      roster: cfg.team,
    });
    setPrepIntent('prep');
    navigateArenaScreen('prep', { modeOverride: builderMode });
  };

  const launchBattleFromBuilder = (cfg) => {
    const savedDraft = { ...cfg, mode: builderMode };
    setBuilderDraft(savedDraft);
    setBuilderInitialTeam({
      name: cfg.teamName,
      teamSize: cfg.teamSize,
      roster: cfg.team,
    });
    setMatchConfig(buildMatchConfigFromBuilderCfg(cfg, builderMode));
    setRematchNonce((n) => n + 1);
    navigateArenaScreen('battle', { modeOverride: builderMode });
  };

  const buildStoryMatchConfig = (chapter, chapterTeam) => {
    const playerRoster = buildSavedPlayerRoster(3);
    const enemyRoster = chapterTeam.map((p) => ({
      pokemon_id: p.id,
      pokemon: p,
      customMoves: selectCompetitiveMoveset(p).slice(0, 4),
      selectedAbilityName: p.pokemon_abilities?.[0]?.abilities?.name || null,
    }));
    return {
      teamA: playerRoster,
      teamB: enemyRoster,
      playerA: { id: 'p1', name: activeTrainer?.displayName || 'Trainer', avatarKey: activeTrainer?.avatarKey || 'pikachu' },
      playerB: { id: 'story-cpu', name: chapter.trainerName, avatarKey: 'charizard' },
      arenaKey: chapter.arenaKey,
      environmentEffectsEnabled: true,
      vsCpu: true,
      cpuDifficulty: chapter.difficulty,
      mode: 'story',
    };
  };

  const handleLaunchStoryChapter = (chapter, chapterTeam) => {
    playSound('battleStart', { forceGesture: true });
    setActiveStoryChapter(chapter);
    setActiveTowerFloor(null);
    setTowerFloorClearedPrompt(null);
    setMatchConfig(buildStoryMatchConfig(chapter, chapterTeam));
    setRematchNonce((n) => n + 1);
    navigateArenaScreen('battle');
  };

  const handlePrepareStoryChapter = (chapter, chapterTeam) => {
    const cfg = buildStoryMatchConfig(chapter, chapterTeam);
    setActiveStoryChapter(chapter);
    setActiveTowerFloor(null);
    setTowerFloorClearedPrompt(null);
    setMatchConfig(cfg);
    setPrepIntent('prep');
    navigateArenaScreen('prep');
  };

  const buildTowerMatchConfig = (floorCfg) => {
    const playerRoster = buildSavedPlayerRoster(3);
    const enemyRoster = generateCpuOpponentTeam(3);
    return {
      teamA: playerRoster,
      teamB: enemyRoster,
      playerA: { id: 'p1', name: activeTrainer?.displayName || 'Trainer', avatarKey: activeTrainer?.avatarKey || 'pikachu' },
      playerB: { id: 'tower-cpu', name: floorCfg.opponentName, avatarKey: 'charizard' },
      arenaKey: floorCfg.arenaKey,
      environmentEffectsEnabled: true,
      vsCpu: true,
      cpuDifficulty: floorCfg.difficulty,
      mode: 'tower',
    };
  };

  const handleLaunchTowerFloor = (floorCfg) => {
    playSound('battleStart', { forceGesture: true });
    setActiveTowerFloor(floorCfg);
    setActiveStoryChapter(null);
    setTowerFloorClearedPrompt(null);
    setMatchConfig(buildTowerMatchConfig(floorCfg));
    setRematchNonce((n) => n + 1);
    navigateArenaScreen('battle');
  };

  const handlePrepareTowerFloor = (floorCfg) => {
    const cfg = buildTowerMatchConfig(floorCfg);
    setActiveTowerFloor(floorCfg);
    setActiveStoryChapter(null);
    setTowerFloorClearedPrompt(null);
    setMatchConfig(cfg);
    setPrepIntent('prep');
    navigateArenaScreen('prep');
  };

  const handleBattleComplete = useCallback(
    (report) => {
      const isOnlineBattle = Boolean(matchConfig?.onlineRoomId || matchConfig?.mode === 'online');
      const isOneDeviceBattle =
        matchConfig?.mode === 'local' ||
        matchConfig?.mode === 'local-2p' ||
        (!matchConfig?.vsCpu && !isOnlineBattle);
      const matchId = matchConfig?.onlineRoomId
        ? `arena2d-online:${matchConfig.onlineRoomId}`
        : `arena2d-local:${matchConfig?.mode || 'quick'}:${Date.now()}-${Math.round(report?.durationSeconds || 0)}`;

      const isSquadChallenge = matchConfig?.mode === 'squad-challenge';
      const didPlayerWin = report?.winnerSide === (matchConfig?.localSide || 'A');
      const challengeId = matchConfig?.challengeId || null;
      const alreadySettled = isSquadChallenge && hasSquadChallengeBeenSettled(challengeId);

      const squadChallengeRewards = isSquadChallenge
        ? computeSquadChallenge3DRewards({
            didWin: didPlayerWin,
            playerRemaining: report?.teamA?.aliveCount || 0,
            opponentSquadPower: matchConfig?.opponentMeta?.squadPower || 0,
            opponentType: matchConfig?.opponentMeta?.type || 'trainer',
            rewardCoins: matchConfig?.opponentMeta?.rewardCoins ?? null,
            rewardXp: matchConfig?.opponentMeta?.rewardXp ?? null,
          })
        : null;

      if (!alreadySettled) {
        submitMatchResult({
          mode: isSquadChallenge ? 'classic_battle' : 'arena_2d',
          matchId,
          roomId: matchConfig?.onlineRoomId || null,
          isOnline: isOnlineBattle,
          isCpu: isSquadChallenge
            ? (matchConfig?.opponentMeta?.type || 'trainer') === 'boss'
            : Boolean(matchConfig?.vsCpu),
          isOneDevice: isOneDeviceBattle,
          didWin: didPlayerWin,
          typesUsed: extractDistinctTeamTypes(matchConfig?.teamA || []),
        });

        if (isSquadChallenge) {
          markSquadChallengeSettled(challengeId);
          if (didPlayerWin && squadChallengeRewards?.coinsEarned > 0) {
            grantCrossModeReward?.({
              coins: squadChallengeRewards.coinsEarned,
              xp: squadChallengeRewards.xpEarned || 0,
              title: 'Squad Challenge Victory!',
              dailyStepId: 'step_3_battle',
            });
          } else {
            grantCrossModeReward?.({
              coins: 45,
              title: 'Squad Challenge Complete',
              dailyStepId: 'step_3_battle',
            });
          }
          recordSquadChallengeResult({
            userId: user?.id || null,
            isRegistered,
            opponentUserId: matchConfig?.opponentMeta?.userId || null,
            result: {
              opponentKey: matchConfig?.opponentMeta?.key || matchConfig?.opponentMeta?.id || 'rival',
              opponentName: matchConfig?.opponentMeta?.name || matchConfig?.playerB?.name || 'Rival Squad',
              opponentType: matchConfig?.opponentMeta?.type || 'trainer',
              playerSquadPower: matchConfig?.playerMeta?.squadPower || squadPower || 0,
              opponentSquadPower: matchConfig?.opponentMeta?.squadPower || 0,
              playerRemaining: report?.teamA?.aliveCount || 0,
              opponentRemaining: report?.teamB?.aliveCount || 0,
              winner: didPlayerWin ? 'player' : 'opponent',
              coinsEarned: squadChallengeRewards?.coinsEarned || 0,
              xpEarned: squadChallengeRewards?.xpEarned || 0,
              turns: [],
            },
          }).catch(() => {});
        } else {
          const arenaDrop = computeBattleCrossModeRewards({
            mode: 'arena-3d',
            didWin: didPlayerWin,
            isOnline: isOnlineBattle,
          });
          grantCrossModeReward?.({
            coins: arenaDrop.coins,
            items: arenaDrop.items,
            title: arenaDrop.title,
            dailyStepId: 'step_3_battle',
          });
        }
      }

      let nextTowerPrompt = null;
      if (activeStoryChapter && report.winnerSide === 'A') {
        recordStoryStageVictory(activeStoryChapter.stage, {
          stars: Math.min(3, Math.max(1, report.teamA.aliveCount)),
          rewardTokens: activeStoryChapter.rewardTokens,
        });
      }
      if (activeTowerFloor) {
        const prev = loadTowerProgress();
        if (report.winnerSide === 'A') {
          const nextFloor = activeTowerFloor.floor + 1;
          const nextScore = (prev.currentScore || 0) + 100 + report.teamA.totalDamage;
          saveTowerProgress({
            bestFloor: Math.max(prev.bestFloor || 1, nextFloor),
            bestScore: Math.max(prev.bestScore || 0, nextScore),
            currentFloor: nextFloor,
            currentScore: nextScore,
            activeRunTeam: prev.activeRunTeam,
          });
          nextTowerPrompt = { nextFloor, rewardTokens: activeTowerFloor.rewardTokens };
          setTowerFloorClearedPrompt(nextTowerPrompt);
        } else {
          saveTowerProgress({
            ...prev,
            currentFloor: 1,
            currentScore: 0,
          });
        }
      }

      setCompletedBattle({
        celebrationKey: `${matchId}:${report.winnerSide}`,
        report,
        matchConfig,
        squadChallengeRewards,
        storyChapter: activeStoryChapter,
        towerFloor: activeTowerFloor,
        towerFloorClearedPrompt: nextTowerPrompt,
      });
    },
    [activeStoryChapter, activeTowerFloor, matchConfig, submitMatchResult, adjustPokeCoins, grantCrossModeReward, user?.id, isRegistered, squadPower]
  );

  const handleResultsReady = useCallback(() => {
    navigateArenaScreen('results', { replace: true, recordStack: false });
  }, [navigateArenaScreen]);

  const handleLeaveSquadChallenge = useCallback(
    (destination = 'community') => {
      clearSquadChallenge3DPayload();
      setCompletedBattle(null);
      setMatchConfig(null);
      onNavigate?.(destination);
    },
    [onNavigate]
  );

  const handleResultsRematch = useCallback(() => {
    const baseCfg = completedBattle?.matchConfig || matchConfig;
    if (!baseCfg) return;
    if (baseCfg.mode === 'squad-challenge') {
      const freshChallengeId = `sc3d:${baseCfg.opponentMeta?.key || baseCfg.opponentMeta?.id || 'rival'}:${Date.now()}`;
      const refreshed = { ...baseCfg, challengeId: freshChallengeId };
      const existingStored = loadSquadChallenge3DPayload();
      if (existingStored) {
        saveSquadChallenge3DPayload({ ...existingStored, challengeId: freshChallengeId });
      }
      setMatchConfig(refreshed);
    } else {
      setMatchConfig({ ...baseCfg });
    }
    setTowerFloorClearedPrompt(null);
    setRematchNonce((n) => n + 1);
    navigateArenaScreen('battle', { replace: screenRef.current === 'results', recordStack: false });
  }, [completedBattle?.matchConfig, matchConfig, navigateArenaScreen]);

  const handleResultsChangeTeam = useCallback(() => {
    const baseCfg = completedBattle?.matchConfig || matchConfig;
    const nextBuilderMode =
      baseCfg?.mode === 'cpu'
        ? 'cpu'
        : baseCfg?.mode === 'local'
          ? 'local-p1'
          : 'quick';
    setBuilderMode(nextBuilderMode);
    setBuilderSaveOnly(false);
    if (baseCfg?.teamA?.length) {
      setBuilderInitialTeam({
        name: baseCfg.playerA?.name || builderDraft?.teamName || 'Squad Alpha',
        teamSize: baseCfg.teamA.length,
        roster: baseCfg.teamA,
      });
      setBuilderDraft({
        team: baseCfg.teamA,
        teamName: baseCfg.playerA?.name || builderDraft?.teamName || 'Squad Alpha',
        teamSize: baseCfg.teamA.length,
        arenaKey: baseCfg.arenaKey || 'grass',
        environmentEffectsEnabled: baseCfg.environmentEffectsEnabled ?? true,
        allowDuplicates: builderDraft?.allowDuplicates ?? false,
        cpuDifficulty: baseCfg.cpuDifficulty || 'normal',
        mode: nextBuilderMode,
      });
    }
    navigateArenaScreen('builder', { modeOverride: nextBuilderMode });
  }, [builderDraft?.allowDuplicates, builderDraft?.teamName, completedBattle?.matchConfig, matchConfig, navigateArenaScreen]);

  const handleResultsChangeArena = useCallback(() => {
    const baseCfg = completedBattle?.matchConfig || matchConfig;
    if (baseCfg && !builderDraft) {
      setBuilderDraft({
        team: baseCfg.teamA,
        teamName: baseCfg.playerA?.name || 'Squad Alpha',
        teamSize: baseCfg.teamA?.length || 3,
        arenaKey: baseCfg.arenaKey || 'grass',
        environmentEffectsEnabled: baseCfg.environmentEffectsEnabled ?? true,
        allowDuplicates: false,
        cpuDifficulty: baseCfg.cpuDifficulty || 'normal',
        mode: baseCfg.mode || 'quick',
      });
    }
    setPrepIntent('change-arena');
    navigateArenaScreen('prep');
  }, [builderDraft, completedBattle?.matchConfig, matchConfig, navigateArenaScreen]);

  const handleResultsContinue = useCallback(
    (action) => {
      if (!action) {
        exitToArenaHome();
        return;
      }
      if (action.type === 'next-story-stage' && action.chapter) {
        const starters = getStarterPokemonRoster();
        const chTeam = action.chapter.pokemonIds.map(
          (pid) => starters.find((s) => s.id === pid) || starters[0]
        );
        handlePrepareStoryChapter(action.chapter, chTeam);
        return;
      }
      if (action.type === 'story-hub') {
        navigateArenaScreen('story');
        return;
      }
      if (action.type === 'next-tower-floor' && action.nextFloor) {
        handlePrepareTowerFloor(getTowerFloorConfig(action.nextFloor));
        return;
      }
      if (action.type === 'tower-hub') {
        navigateArenaScreen('tower');
        return;
      }
      if (action.type === 'online-hub') {
        navigateArenaScreen('online');
        return;
      }
      setPrepIntent('prep');
      navigateArenaScreen('prep');
    },
    [exitToArenaHome, navigateArenaScreen] // eslint-disable-line react-hooks/exhaustive-deps
  );

  const subScreenAudioBar = (
    <div className="hidden md:block hide-mobile-landscape fixed top-[max(0.75rem,env(safe-area-inset-top))] right-3 sm:right-4 z-[66] pointer-events-auto">
      <AudioControls variant="compact" />
    </div>
  );

  // RENDER SUB-VIEWS
  if (screen === 'builder') {
    const prevScreen = screenStack[screenStack.length - 1] || resolveArena2DParentScreen('builder', { builderMode });
    return (
      <div className="min-h-dvh bg-transparent">
        {subScreenAudioBar}
        <Arena2DTeamBuilder
          mode={builderMode}
          initialTeam={
            builderInitialTeam ||
            (builderDraft?.team?.length
              ? { name: builderDraft.teamName, teamSize: builderDraft.teamSize, roster: builderDraft.team }
              : null)
          }
          initialArenaKey={builderDraft?.arenaKey || 'grass'}
          initialCpuDifficulty={builderDraft?.cpuDifficulty || 'normal'}
          initialAllowDuplicates={builderDraft?.allowDuplicates ?? false}
          initialEnvEffects={builderDraft?.environmentEffectsEnabled ?? true}
          backLabel={getArena2DBackLabel(prevScreen, { mode: builderMode })}
          saveOnly={builderSaveOnly}
          onBack={goBackArenaScreen}
          onContinue={handleContinueFromBuilder}
          onStartMatch={launchBattleFromBuilder}
          onTeamSaved={() => {
            if (builderSaveOnly) goBackArenaScreen();
          }}
        />
      </div>
    );
  }

  if (screen === 'prep') {
    const activeCfg = prepIntent === 'change-arena' ? (completedBattle?.matchConfig || matchConfig) : matchConfig;
    const isStoryOrTowerPrep =
      prepIntent === 'prep' && (activeCfg?.mode === 'story' || activeCfg?.mode === 'tower') && Boolean(activeStoryChapter || activeTowerFloor);
    const prepTeamA = isStoryOrTowerPrep
      ? activeCfg.teamA
      : prepIntent === 'change-arena' && activeCfg?.teamA?.length
        ? activeCfg.teamA
        : builderDraft?.team?.length
          ? builderDraft.team
          : buildSavedPlayerRoster(3);
    const prepTeamB = isStoryOrTowerPrep || prepIntent === 'change-arena' ? activeCfg?.teamB || [] : [];
    const prepMode = isStoryOrTowerPrep
      ? activeCfg.mode
      : prepIntent === 'change-arena'
        ? activeCfg?.mode || builderMode
        : builderMode;
    const prepTeamName = isStoryOrTowerPrep
      ? activeCfg?.playerA?.name || 'Trainer'
      : builderDraft?.teamName || activeCfg?.playerA?.name || 'Squad Alpha';
    const prepOpponentName = isStoryOrTowerPrep
      ? activeCfg?.playerB?.name || 'Arena Guardian'
      : activeCfg?.playerB?.name || 'PokéBot';
    const prepArenaKey =
      (prepIntent === 'change-arena' ? activeCfg?.arenaKey : null) ||
      (isStoryOrTowerPrep ? activeCfg?.arenaKey : null) ||
      builderDraft?.arenaKey ||
      'grass';
    const prepDifficulty =
      (prepIntent === 'change-arena' ? activeCfg?.cpuDifficulty : null) ||
      (isStoryOrTowerPrep ? activeCfg?.cpuDifficulty : null) ||
      builderDraft?.cpuDifficulty ||
      'normal';
    const prepEnvFx =
      (prepIntent === 'change-arena' ? activeCfg?.environmentEffectsEnabled : null) ??
      builderDraft?.environmentEffectsEnabled ??
      true;
    const prepCpuConfig = normalizeCpuSquadConfig(
      builderDraft?.cpuSquadConfig || loadCpuSquadConfig(prepMode, 3, prepTeamA, prepDifficulty),
      prepTeamA,
      prepDifficulty,
      3
    );

    const prevScreen =
      screenStack[screenStack.length - 1] ||
      resolveArena2DParentScreen('prep', { builderMode: prepMode, mode: prepMode });

    return (
      <div className="min-h-dvh bg-transparent">
        {subScreenAudioBar}
        <Arena2DBattlePrep
          mode={prepMode}
          teamA={prepTeamA}
          teamBPreview={prepTeamB}
          teamName={prepTeamName}
          opponentName={prepOpponentName}
          initialArenaKey={prepArenaKey}
          initialCpuDifficulty={prepDifficulty}
          cpuSquadConfig={prepCpuConfig}
          playerSquad={prepTeamA}
          onCpuSquadChange={(nextConfig) => {
            const normalized = normalizeCpuSquadConfig(nextConfig, prepTeamA, prepDifficulty, 3);
            persistCpuSquadConfig(prepMode, 3, normalized);
            setBuilderDraft((prev) => ({
              ...(prev || { team: prepTeamA, teamName: prepTeamName, teamSize: prepTeamA.length }),
              cpuSquadConfig: normalized,
            }));
          }}
          initialEnvEffects={prepEnvFx}
          backLabel={getArena2DBackLabel(prevScreen, { mode: prepMode })}
          intent={prepIntent}
          hasLastResult={Boolean(completedBattle?.report)}
          lastResultWon={
            Boolean(
              completedBattle?.report &&
                completedBattle.report.winnerSide === (completedBattle.matchConfig?.localSide || 'A')
            )
          }
          onViewLastResult={() => navigateArenaScreen('results')}
          onBack={goBackArenaScreen}
          onReturnHome={exitToArenaHome}
          onStartBattle={({ arenaKey, cpuDifficulty, environmentEffectsEnabled, cpuSquadConfig }) => {
            if (isStoryOrTowerPrep && activeCfg) {
              setMatchConfig({
                ...activeCfg,
                arenaKey,
                cpuDifficulty,
                environmentEffectsEnabled,
                cpuSquadConfig,
              });
            } else if (prepIntent === 'change-arena' && activeCfg) {
              setMatchConfig({
                ...activeCfg,
                arenaKey,
                cpuDifficulty,
                environmentEffectsEnabled,
                cpuSquadConfig,
              });
            } else {
              const cfgForLaunch = {
                ...(builderDraft || {
                  team: prepTeamA,
                  teamName: prepTeamName,
                  teamSize: prepTeamA.length,
                  allowDuplicates: false,
                }),
                arenaKey,
                cpuDifficulty,
                environmentEffectsEnabled,
                cpuSquadConfig,
              };
              setBuilderDraft({ ...cfgForLaunch, mode: prepMode });
              setMatchConfig(buildMatchConfigFromBuilderCfg(cfgForLaunch, prepMode));
            }
            setRematchNonce((n) => n + 1);
            navigateArenaScreen('battle', { modeOverride: prepMode });
          }}
        />
      </div>
    );
  }

  if (screen === 'story') {
    return (
      <div className="min-h-dvh bg-transparent">
        {subScreenAudioBar}
        <StoryModeView
          onBack={goBackArenaScreen}
          onContinueNextStage={handlePrepareStoryChapter}
          onLaunchChapter={handleLaunchStoryChapter}
        />
      </div>
    );
  }

  if (screen === 'tower') {
    return (
      <div className="min-h-dvh bg-transparent">
        {subScreenAudioBar}
        <EndlessTowerView
          onBack={goBackArenaScreen}
          onLaunchTowerFloor={handleLaunchTowerFloor}
        />
      </div>
    );
  }

  if (screen === 'teams') {
    return (
      <div className="min-h-dvh bg-transparent">
        {subScreenAudioBar}
        <YourTeamsView
          onBack={goBackArenaScreen}
          onEditTeam={(teamObj) => {
            setBuilderMode('quick');
            setBuilderInitialTeam(teamObj);
            setBuilderSaveOnly(true);
            navigateArenaScreen('builder', { modeOverride: 'quick' });
          }}
          onBattleWithTeam={(teamObj) => {
            setBuilderMode('quick');
            setBuilderInitialTeam(teamObj);
            setBuilderSaveOnly(false);
            navigateArenaScreen('builder', { modeOverride: 'quick' });
          }}
        />
      </div>
    );
  }

  if (screen === 'online') {
    return (
      <div className="min-h-dvh bg-transparent">
        {subScreenAudioBar}
        <OnlineAndLocalHubView
          onBack={goBackArenaScreen}
          onExit={() => {
            playSound('navigate', { forceGesture: true });
            onNavigate('home');
          }}
          initialRoomId={onlineRoomId}
          isRegistered={isRegistered}
          currentUserId={user?.id || activeTrainer?.id || null}
          activeSquad={activeSquad}
          onNavigateAuth={() => onNavigate('login')}
          onLaunchOnlineBattle={(onlineConfig) => {
            setMatchConfig(onlineConfig);
            setRematchNonce((n) => n + 1);
            navigateArenaScreen('battle');
          }}
        />
      </div>
    );
  }

  if (screen === 'results') {
    const activeRes = completedBattle;
    if (!activeRes?.report) {
      return (
        <div className="min-h-dvh bg-transparent flex items-center justify-center p-4">
          <div className="max-w-md w-full rounded-2xl bg-[#0D1422] border border-slate-800 p-6 text-center space-y-4">
            <h1 className="font-display text-xl font-black text-white">NO RECENT MATCH RESULT</h1>
            <p className="text-xs text-slate-400">
              Your previous Arena 3D match result is not active in this browser session. Return to setup or Arena Home to play.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <ArenaBackButton label="Back" onClick={goBackArenaScreen} />
              <ArenaContinueButton
                label="Continue to Setup"
                onClick={() => navigateArenaScreen('builder', { modeOverride: 'quick' })}
              />
            </div>
          </div>
        </div>
      );
    }
    const cfg = activeRes.matchConfig || matchConfig || {};
    return (
      <div className="min-h-dvh bg-transparent">
        <Arena2DMatchResults
          report={activeRes.report}
          celebrationKey={activeRes.celebrationKey}
          playerAName={cfg.playerA?.name}
          playerBName={cfg.playerB?.name}
          arenaKey={cfg.arenaKey || 'grass'}
          vsCpu={cfg.vsCpu ?? true}
          cpuDifficulty={cfg.cpuDifficulty || 'normal'}
          mode={cfg.mode || 'quick'}
          localSide={cfg.localSide || 'A'}
          storyChapter={activeRes.storyChapter}
          towerFloorClearedPrompt={activeRes.towerFloorClearedPrompt}
          squadChallengeRewards={activeRes.squadChallengeRewards || null}
          onChooseOpponent={
            cfg.mode === 'squad-challenge'
              ? () => handleLeaveSquadChallenge(cfg.sourceRoute || 'community')
              : null
          }
          onBackToHub={
            cfg.mode === 'squad-challenge'
              ? () => handleLeaveSquadChallenge('home')
              : null
          }
          onRematch={handleResultsRematch}
          onContinue={handleResultsContinue}
          onBack={
            cfg.mode === 'squad-challenge'
              ? () => handleLeaveSquadChallenge(cfg.sourceRoute || 'community')
              : goBackArenaScreen
          }
          onChangeTeam={handleResultsChangeTeam}
          onChangeArena={handleResultsChangeArena}
          onReturnHome={
            cfg.mode === 'squad-challenge'
              ? () => handleLeaveSquadChallenge(cfg.sourceRoute || 'community')
              : exitToArenaHome
          }
        />
      </div>
    );
  }

  if (screen === 'battle') {
    if (hydratingSquadChallenge && !matchConfig) {
      return (
        <div className="min-h-dvh bg-transparent flex items-center justify-center p-4">
          <div className="max-w-md w-full rounded-2xl bg-[#0d1422]/75 backdrop-blur-md border border-cyan-400/40 p-6 text-center space-y-3">
            <div className="font-display text-lg font-black text-cyan-200 uppercase tracking-wider">
              Loading 6v6 Squad Challenge...
            </div>
            <p className="text-xs text-slate-300">
              Hydrating both trainer Active Squads into the 3D Arena.
            </p>
          </div>
        </div>
      );
    }

    if (!matchConfig) {
      return (
        <div className="min-h-dvh bg-transparent flex items-center justify-center p-4">
          <div className="max-w-md w-full rounded-2xl bg-[#0D1422] border border-slate-800 p-6 text-center space-y-4">
            <h1 className="font-display text-xl font-black text-white">ARENA SESSION NOT READY</h1>
            <p className="text-xs text-slate-400">
              Select or confirm a team before entering the live 3D Arena.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <ArenaBackButton label="Back" onClick={goBackArenaScreen} />
              <ArenaContinueButton
                label="Continue to Battle Prep"
                onClick={() => navigateArenaScreen('prep')}
              />
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="min-h-dvh bg-transparent">
        <Arena2DLiveBattle
          {...matchConfig}
          rematchNonce={rematchNonce}
          storyChapter={activeStoryChapter}
          towerFloorClearedPrompt={towerFloorClearedPrompt}
          squadChallengeRewards={completedBattle?.squadChallengeRewards || null}
          typeMatrix={typeMatrix}
          onBattleComplete={handleBattleComplete}
          onResultsReady={handleResultsReady}
          onRematch={handleResultsRematch}
          onContinue={handleResultsContinue}
          onChangeTeam={handleResultsChangeTeam}
          onChangeArena={handleResultsChangeArena}
          onChooseOpponent={
            matchConfig.mode === 'squad-challenge'
              ? () => handleLeaveSquadChallenge(matchConfig.sourceRoute || 'community')
              : null
          }
          onBackToHub={
            matchConfig.mode === 'squad-challenge'
              ? () => handleLeaveSquadChallenge('home')
              : null
          }
          onBack={
            matchConfig.mode === 'squad-challenge'
              ? () => handleLeaveSquadChallenge(matchConfig.sourceRoute || 'community')
              : goBackArenaScreen
          }
          onReturnHome={
            matchConfig.mode === 'squad-challenge'
              ? () => handleLeaveSquadChallenge(matchConfig.sourceRoute || 'community')
              : exitToArenaHome
          }
        />
      </div>
    );
  }

  const activeMenuObj =
    HOME_MENU_ITEMS.find((item) => item.key === selectedMenuKey) || HOME_MENU_ITEMS[0];

  // ARENA 3D FUTURISTIC HOLOGRAPHIC MAIN MENU
  return (
    <div className="relative isolate min-h-dvh overflow-x-clip bg-[#070b14] text-slate-100">
      <Arena3DHubBackdrop />

      {/* Top Category Pill & Control Bar */}
      <div className="relative z-30 max-w-[1520px] mx-auto px-4 sm:px-6 lg:px-8 pt-4 sm:pt-5 space-y-2.5">
        <div>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-slate-900/90 border border-cyan-400/35 text-[10px] font-black uppercase tracking-[0.2em] text-cyan-300">
            <Sparkles className="w-3 h-3 text-amber-300" />
            POKÉDROPIN · REAL-TIME 3D ARENA
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <BackButton
            label="Back to Main App"
            fallbackRoute="home"
            onNavigate={onNavigate}
          />

          <div className="flex flex-wrap items-center gap-2">
            <div className="hidden md:block">
              <AudioControls variant="compact" />
            </div>

            <HowItWorksButton modeId="arena2d" onNavigate={onNavigate} />

            <button
              type="button"
              onClick={() => setShowHowToPlay(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0D1422]/90 backdrop-blur border border-slate-700/75 hover:border-cyan-400/55 text-xs font-bold text-slate-200 hover:text-white transition-colors cursor-pointer"
            >
              <HelpCircle className="w-3.5 h-3.5 text-[#20E6F0]" />
              <span>How to Play</span>
            </button>

            <button
              type="button"
              onClick={() => setShowSettings(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0D1422]/90 backdrop-blur border border-slate-700/75 hover:border-amber-400/55 text-xs font-bold text-slate-200 hover:text-white transition-colors cursor-pointer"
            >
              <Settings className="w-3.5 h-3.5 text-amber-300" />
              <span>Settings</span>
            </button>

            {isConnected ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-950/75 border border-emerald-400/45 text-[10px] font-black uppercase tracking-wider text-emerald-300">
                <span className="online-dot" /> LIVE DATA
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-950/70 border border-amber-400/45 text-[10px] font-black uppercase tracking-wider text-amber-300">
                Offline
              </span>
            )}

            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[10px] font-bold uppercase tracking-wider ${
                isConnected
                  ? 'bg-sky-950/75 border-cyan-400/40 text-cyan-200'
                  : 'bg-slate-900 border-slate-700 text-slate-400'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  isConnected ? 'bg-[#20E6F0]' : 'bg-slate-500'
                }`}
              />
              {isConnected ? 'Connected' : 'Disconnected'}
            </span>

            <button
              type="button"
              onClick={() => {
                playSound('navigate', { forceGesture: true });
                onNavigate('home');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/15 border border-[#F02B9B]/55 text-xs font-bold text-rose-200 hover:bg-rose-500/25 hover:border-[#F02B9B] transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Exit
            </button>
          </div>
        </div>
      </div>

      {/* Main Split Stage: Circular Holographic Showcase (Left ~55%) | Select Mode Panel (Right ~42%) */}
      <div className="relative z-20 max-w-[1520px] mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8 pl-dock-clearance grid grid-cols-1 xl:grid-cols-12 gap-8 items-center min-h-[580px]">
        {/* LEFT: Circular Holographic Pokémon Showcase */}
        <section
          aria-label="Circular Holographic Pokémon Showcase"
          className="xl:col-span-7 flex items-center justify-center"
        >
          <div className="relative w-[310px] h-[310px] sm:w-[460px] sm:h-[460px] lg:w-[510px] lg:h-[510px] flex items-center justify-center">
            {/* Ambient Radial Hologram Glow */}
            <div
              aria-hidden="true"
              className="absolute inset-8 rounded-full bg-[radial-gradient(circle_at_50%_50%,rgba(32,230,240,0.16),rgba(139,92,246,0.09)_46%,transparent_72%)]"
            />

            {/* Main Holographic Neon Ring */}
            <div
              aria-hidden="true"
              className="absolute inset-6 sm:inset-7 rounded-full border-2 border-[#20E6F0]/45 shadow-[0_0_40px_rgba(32,230,240,0.2),inset_0_0_40px_rgba(32,230,240,0.12)]"
            />

            {/* Secondary Slowly Rotating Dashed Ring + Radial Ticks */}
            <div
              aria-hidden="true"
              className="arena2d-holo-spin absolute inset-11 sm:inset-14 rounded-full border border-dashed border-cyan-300/30"
            />
            <div
              aria-hidden="true"
              className="absolute inset-y-4 left-1/2 -translate-x-1/2 w-px bg-gradient-to-b from-cyan-400/35 via-transparent to-cyan-400/35"
            />
            <div
              aria-hidden="true"
              className="absolute inset-x-4 top-1/2 -translate-y-1/2 h-px bg-gradient-to-r from-cyan-400/35 via-transparent to-cyan-400/35"
            />

            {/* Circling Valid Pokémon Artwork around Ring */}
            {ringRoster.map((mon, idx) => {
              const angleRad = (idx / ringRoster.length) * Math.PI * 2 - Math.PI / 2;
              const radiusPct = 42;
              const leftPct = 50 + Math.cos(angleRad) * radiusPct;
              const topPct = 50 + Math.sin(angleRad) * radiusPct;
              const typeGlow = TYPE_GLOW_MAP[mon.primary_type] || 'rgba(32, 230, 240, 0.32)';
              return (
                <div
                  key={mon.id}
                  style={{
                    left: `${leftPct}%`,
                    top: `${topPct}%`,
                    animationDelay: `${idx * 0.28}s`,
                    filter: `drop-shadow(0 0 14px ${typeGlow})`,
                  }}
                  className="arena2d-float absolute z-10 w-13 h-13 sm:w-18 sm:h-18 lg:w-20 lg:h-20 flex items-center justify-center"
                  title={mon.display_name}
                >
                  <PokemonImage
                    officialArtworkUrl={mon.official_artwork_url}
                    frontSpriteUrl={mon.front_default_sprite}
                    alt={mon.display_name}
                    className="w-full h-full object-contain"
                    eager
                  />
                </div>
              );
            })}

            {/* Central Holographic Plaque */}
            <div className="relative z-20 text-center px-5 py-4 sm:px-7 sm:py-5 rounded-2xl bg-[#070B14]/92 backdrop-blur-md border border-[#20E6F0]/60 shadow-[0_0_46px_rgba(32,230,240,0.2),0_18px_38px_rgba(0,0,0,0.85)] max-w-[205px] sm:max-w-[265px]">
              <div className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-400/15 border border-amber-400/45 text-[9px] font-black uppercase tracking-[0.18em] text-amber-300 mb-1.5">
                REAL-TIME 3D ARENA
              </div>
              <h1 className="font-display text-2xl sm:text-[2.1rem] font-black tracking-tight text-white leading-[0.95]">
                POKÉMON
                <span className="block text-amber-400 text-2xl sm:text-[2rem] mt-1 drop-shadow-[0_0_16px_rgba(251,191,36,0.35)]">
                  ARENA 3D
                </span>
              </h1>
              <p className="text-[10px] sm:text-[11px] text-slate-300 mt-2 font-medium leading-snug">
                Real-Time Movement • Typed Skillshots • Tactical Teams
              </p>
            </div>
          </div>
        </section>

        {/* RIGHT: Futuristic Tall Select Mode Panel */}
        <section
          aria-label="Arena 3D Game Modes"
          className="xl:col-span-5 flex justify-center xl:justify-end"
        >
          <div className="relative w-full max-w-[440px] rounded-2xl bg-[#09101e]/82 backdrop-blur-md border border-[#20E6F0]/45 p-4 sm:p-5 space-y-3 shadow-[0_0_38px_rgba(32,230,240,0.14),0_24px_60px_rgba(0,0,0,0.78)] ring-1 ring-inset ring-white/10">
            <span className="esports-corner-tl" aria-hidden="true" />
            <span className="esports-corner-tr" aria-hidden="true" />
            <span className="esports-corner-bl" aria-hidden="true" />
            <span className="esports-corner-br" aria-hidden="true" />

            <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-800/90">
              <span className="text-[11px] font-black uppercase tracking-[0.2em] text-slate-300">
                SELECT MODE
              </span>
              <span className="px-2.5 py-0.5 rounded-md bg-amber-400/15 border border-amber-400/45 text-[10px] font-black uppercase tracking-wider text-amber-300">
                KING OF MONSTERS
              </span>
            </div>

            {Array.isArray(activeSquad) && activeSquad.length > 0 && (
              <button
                type="button"
                data-testid="deploy-active-squad-arena-btn"
                onClick={() => handleDeployActiveSquad(null, { instantBattle: false })}
                className="w-full rounded-xl border border-cyan-400/65 bg-gradient-to-r from-cyan-500/20 via-sky-500/18 to-fuchsia-500/20 hover:from-cyan-500/30 hover:to-fuchsia-500/30 px-3.5 py-2.5 flex items-center justify-between gap-2.5 shadow-[0_0_24px_rgba(34,211,238,0.18)] transition-all cursor-pointer group"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="flex -space-x-2 shrink-0">
                    {activeSquad.slice(0, 3).map((mon, idx) => (
                      <img
                        key={mon?.id || idx}
                        src={mon?.artwork_url || mon?.front_default_sprite || ''}
                        alt={mon?.nickname || mon?.display_name || 'Pokémon'}
                        className="w-7 h-7 rounded-full object-contain bg-[#091224] border border-cyan-400/55 p-0.5"
                      />
                    ))}
                  </div>
                  <div className="text-left min-w-0">
                    <div className="text-[11px] font-black uppercase tracking-wider text-cyan-200 truncate">
                      Deploy My Active Squad ({activeSquad.length}/6)
                    </div>
                    <div className="text-[10px] font-mono-num text-amber-300 truncate">
                      CP {Number(squadPower || 0).toLocaleString()} · Caught &amp; Leveled Roster
                    </div>
                  </div>
                </div>
                <Play className="w-4 h-4 text-cyan-300 shrink-0 group-hover:translate-x-0.5 transition-transform" />
              </button>
            )}

            <div className="space-y-2">
              {HOME_MENU_ITEMS.map((item) => {
                const Icon = item.icon;
                const isSelected = selectedMenuKey === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onMouseEnter={() => setSelectedMenuKey(item.key)}
                    onClick={() => openMenuDestination(item.key)}
                    aria-current={isSelected ? 'true' : undefined}
                    className={`w-full rounded-xl border px-4 py-2.5 flex items-center justify-between gap-3 transition-colors duration-200 cursor-pointer group ${
                      isSelected
                        ? 'bg-gradient-to-r from-amber-400 via-amber-400 to-amber-500 border-amber-300 text-slate-950 shadow-[0_0_24px_rgba(251,191,36,0.34)]'
                        : 'bg-[#070B13]/82 border-slate-700/75 text-white hover:border-[#20E6F0]/60 hover:bg-[#0E1728]/90 hover:shadow-[0_0_16px_rgba(32,230,240,0.14)]'
                    }`}
                  >
                    <div className="flex items-center gap-3 text-left min-w-0">
                      <span
                        className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                          isSelected
                            ? 'bg-slate-950/15 text-slate-950'
                            : 'bg-cyan-500/10 border border-cyan-400/25 text-[#20E6F0] group-hover:border-[#20E6F0]/55'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                      </span>
                      <div className="min-w-0">
                        <div className="font-display text-sm font-black uppercase tracking-wider leading-tight truncate">
                          {item.label}
                        </div>
                        <div
                          className={`text-[11px] truncate ${
                            isSelected ? 'text-slate-900 font-semibold' : 'text-slate-400'
                          }`}
                        >
                          {item.subtitle}
                        </div>
                      </div>
                    </div>
                    <Play
                      className={`w-3.5 h-3.5 shrink-0 transition-transform group-hover:translate-x-0.5 ${
                        isSelected ? 'text-slate-950' : 'text-slate-400 group-hover:text-[#20E6F0]'
                      }`}
                    />
                  </button>
                );
              })}
            </div>

            <div className="pt-2.5 border-t border-slate-800/90 flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono-num font-bold text-slate-400">
              <span>FORMAT: 3 VS 3 + WASD + IJKL + H</span>
              <span className="px-2 py-0.5 rounded bg-amber-400/12 border border-amber-400/40 text-amber-300">
                REAL-TIME
              </span>
            </div>
          </div>
        </section>
      </div>

      <PrimaryActionDock
        dockTestId="arena3d-hub-action-dock"
        testId="arena3d-continue-cta"
        variant="cyan"
        label={`CONTINUE · ${activeMenuObj.label}`}
        ariaLabel={`Continue into ${activeMenuObj.label}`}
        sublabel={activeMenuObj.subtitle}
        icon={<Play className="w-4 h-4 fill-current" />}
        onClick={() => openMenuDestination(activeMenuObj.key)}
      />

      {/* How To Play Modal */}
      {showHowToPlay && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="max-w-md w-full rounded-2xl bg-[#0D1422] border-2 border-cyan-400/50 p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-black text-white">HOW TO PLAY ARENA 3D</h2>
              <button type="button" onClick={() => setShowHowToPlay(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <ul className="space-y-2 text-xs text-slate-300">
              <li><strong className="text-emerald-300">W / A / S / D (or Touch Pad):</strong> Move Up (W), Left (A), Down (S), Right (D) or diagonally across the 3D arena to dodge projectiles and hide in Tall Grass (+10% Evasion).</li>
              <li><strong className="text-amber-300">I / J / K / L (or Click):</strong> Fire Attacks 1–4 from your currently active Pokémon’s moveset.</li>
              <li><strong className="text-cyan-300">H:</strong> Raise a timed Protect / Shield barrier to block incoming hits.</li>
              <li><strong className="text-emerald-300">Q (or Switch Panel):</strong> Swap cleanly to your next healthy bench Pokémon whenever switching is off cooldown.</li>
              <li><strong className="text-slate-100">SPACE:</strong> Pause or resume the battle at any time.</li>
            </ul>
            <button
              type="button"
              onClick={() => setShowHowToPlay(false)}
              className="w-full py-2.5 rounded-xl bg-cyan-400 text-slate-950 font-black text-xs uppercase cursor-pointer"
            >
              Got It!
            </button>
          </div>
        </div>
      )}

      {/* Settings Modal */}
      {showSettings && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="max-w-sm w-full rounded-2xl bg-[#0d1422]/90 backdrop-blur-xl border border-white/15 p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-black text-white">ARENA 3D SETTINGS</h2>
              <button type="button" onClick={() => setShowSettings(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3 text-xs text-slate-200">
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <span>Master Volume</span>
                  <span className="font-mono-num font-bold text-cyan-300">
                    {Math.round((soundState.masterVolume ?? 1) * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  aria-label="Master Volume"
                  value={Math.round((soundState.masterVolume ?? 1) * 100)}
                  onChange={(e) => {
                    setMasterVolume(Number(e.target.value) / 100);
                    setSoundState(getSoundSettings());
                  }}
                  className="w-full accent-cyan-400 cursor-pointer"
                />
              </div>
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <span>Background Music</span>
                  <div className="flex items-center gap-2">
                    <span className="font-mono-num font-bold text-amber-300">
                      {Math.round((soundState.musicVolume ?? 0.45) * 100)}%
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setMusicEnabled(!soundState.musicEnabled);
                        setSoundState(getSoundSettings());
                      }}
                      className={`px-2.5 py-0.5 rounded-lg font-bold cursor-pointer ${soundState.musicEnabled ? 'bg-amber-400 text-slate-950' : 'bg-slate-800 text-slate-400'}`}
                    >
                      {soundState.musicEnabled ? 'ON' : 'OFF'}
                    </button>
                  </div>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  aria-label="Background Music Volume"
                  disabled={!soundState.musicEnabled}
                  value={Math.round((soundState.musicVolume ?? 0.45) * 100)}
                  onChange={(e) => {
                    setMusicVolume(Number(e.target.value) / 100);
                    setSoundState(getSoundSettings());
                  }}
                  className="w-full accent-amber-400 cursor-pointer disabled:opacity-40"
                />
              </div>
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <span>Sound Effects &amp; Cries</span>
                  <div className="flex items-center gap-2">
                    <span className="font-mono-num font-bold text-cyan-300">
                      {Math.round((soundState.sfxVolume ?? 0.8) * 100)}%
                    </span>
                    <button
                      type="button"
                      onClick={handleToggleSound}
                      className={`px-2.5 py-0.5 rounded-lg font-bold cursor-pointer ${soundState.enabled ? 'bg-emerald-400 text-slate-950' : 'bg-slate-800 text-slate-400'}`}
                    >
                      {soundState.enabled ? 'ON' : 'OFF'}
                    </button>
                  </div>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  aria-label="Sound Effects & Cries Volume"
                  disabled={!soundState.enabled}
                  value={Math.round((soundState.sfxVolume ?? 0.8) * 100)}
                  onChange={(e) => {
                    setSfxVolume(Number(e.target.value) / 100);
                    setSoundState(getSoundSettings());
                    playSfx('uiClick', { forceGesture: true });
                  }}
                  className="w-full accent-cyan-400 cursor-pointer disabled:opacity-40"
                />
              </div>
              <div className="pt-2 border-t border-slate-800 space-y-2">
                <div className="text-[10px] font-black uppercase tracking-wider text-amber-300">
                  3D Graphics Quality
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {Object.values(ARENA_3D_QUALITY_PRESETS).map((preset) => (
                    <button
                      key={preset.key}
                      type="button"
                      onClick={() => setArena3dCfg(saveArena3DSettings({ quality: preset.key }))}
                      className={`py-1.5 rounded-lg text-[10px] font-black border cursor-pointer transition-all ${
                        arena3dCfg.quality === preset.key
                          ? 'bg-cyan-400 text-slate-950 border-cyan-200'
                          : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-cyan-500/50'
                      }`}
                    >
                      {preset.shortLabel}
                    </button>
                  ))}
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-300">3D Camera Angle</span>
                  <div className="flex gap-1">
                    {[
                      { key: 'broadcast', label: 'Stadium' },
                      { key: 'tactical', label: 'Top' },
                    ].map((opt) => (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => setArena3dCfg(saveArena3DSettings({ cameraMode: opt.key }))}
                        className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border cursor-pointer ${
                          arena3dCfg.cameraMode === opt.key
                            ? 'bg-amber-400 text-slate-950 border-amber-200'
                            : 'bg-slate-900 text-slate-300 border-slate-700'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              <div className="pt-2 border-t border-slate-800 space-y-1.5">
                <div className="text-[10px] font-black uppercase tracking-wider text-cyan-300">
                  Keyboard Controls
                </div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-400">Move (Up/Left/Down/Right)</span>
                  <kbd className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 font-mono-num text-emerald-300">W A S D</kbd>
                </div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-400">Attacks 1 – 4</span>
                  <kbd className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 font-mono-num text-amber-300">I J K L</kbd>
                </div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-400">Protect / Shield</span>
                  <kbd className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 font-mono-num text-cyan-300">H</kbd>
                </div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-400">Switch / Pause</span>
                  <kbd className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 font-mono-num text-slate-200">Q / SPACE</kbd>
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowSettings(false)}
              className="w-full py-2.5 rounded-xl bg-amber-400 text-slate-950 font-black text-xs uppercase cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
