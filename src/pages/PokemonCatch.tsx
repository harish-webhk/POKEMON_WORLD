import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Backpack,
  BookOpen,
  Camera,
  ChevronLeft,
  ChevronRight,
  Coins,
  Compass,
  Footprints,
  Glasses,
  Radar,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Target,
  X,
  Zap,
} from 'lucide-react';
import HowItWorksButton from '../components/tutorials/HowItWorksButton.jsx';
import ARNearbyRadarHud from '../components/catch/ARNearbyRadarHud.jsx';
import CatchGotchaModal from '../components/catch/CatchGotchaModal.jsx';
import CatchTrainerBagModal, {
  BagBallSvg,
  BagBerrySvg,
} from '../components/catch/CatchTrainerBagModal.tsx';
import CatchWorldHub from '../components/catch/CatchWorldHub.jsx';
import PokemonCatchARStage from '../components/catch/PokemonCatchARStage.jsx';
import WorldAtmosphereOverlay from '../components/catch/WorldAtmosphereOverlay.jsx';
import {
  AR_RESPAWN_INTERVAL_MS,
  AR_RESPAWN_MOVE_THRESHOLD_M,
  computeDistanceMeters,
  enrichSpawnFromPokeApi,
  formatCompassCardinal,
  normalizeAngleDelta,
  normalizeHeading,
  offsetCoordinates,
  recalcSpawnsFromPosition,
} from '../catch/arRadarSpawner.js';
import {
  ACTIVE_SQUAD_LIMIT,
  CATCH_BALLS,
  CATCH_BERRIES,
} from '../catch/catchEngine.js';
import {
  CURVEBALL_SPIN_THRESHOLD,
  DEPTH_TARGET_PROFILES,
  computeSpinChargeFromSamples,
  computeThrowFromPointerSamples,
  evaluatePrecisionRing,
  evaluateThrowOutcome,
  getRingColorMeta,
} from '../catch/throwPhysicsEngine.js';
import { computeCaptureChance } from '../catch/world/captureEngine.js';
import {
  DESTINATION_MAP,
  SEASON_META,
  TIME_META,
  WEATHER_META,
} from '../catch/world/worldConfig.js';
import { formatInGameTime } from '../catch/world/worldClock.js';
import { placeEncountersOnRadar } from '../catch/world/worldSpawner.js';
import { TYPE_STYLES } from '../data/pokemonMeta.js';
import { useCatchWorld } from '../hooks/useCatchWorld.jsx';
import { usePokemonStorage } from '../hooks/usePokemonStorage.jsx';
import { useProgression } from '../hooks/useProgression.jsx';
import { playSound } from '../services/soundManager.js';
import { playSfx } from '../lib/audioEngine.ts';
import { findExistingOwnedMatch } from '../utils/pokemonDuplicateGuard.js';

interface PokemonCatchProps {
  onNavigate?: (route: string, param?: any) => void;
}

const safeUpper = (val?: unknown, fallback = 'UNKNOWN'): string =>
  typeof val === 'string' && val.trim().length > 0 ? val.trim().toUpperCase() : fallback;

function PokeballMiniIcon({ ballId, className = 'w-7 h-7' }: { ballId: string; className?: string }) {
  return <BagBallSvg ballId={ballId} className={className} />;
}

function BerryMiniIcon({ berryId, className = 'w-6 h-6' }: { berryId: string; className?: string }) {
  return <BagBerrySvg berryId={berryId} className={className} />;
}

export default function PokemonCatch({ onNavigate }: PokemonCatchProps) {
  const { bundle, submitMatchResult } = useProgression();
  const {
    caughtList,
    activeSquad,
    inventory,
    totalBallsCount,
    pokecoins,
    addCaughtPokemon,
    addToSquad,
    consumeCatchItem,
    restockFreeBalls,
    setPendingFusionHeadId,
  } = usePokemonStorage();

  const world = useCatchWorld();
  const activeDestination = DESTINATION_MAP.get(world.destinationId);

  // PokéCatch 2.0 Navigation Flow: Hub (Generations 1–9 / Journal / Missions / Pokédex) <-> Explore Stage
  const [viewMode, setViewMode] = useState<'hub' | 'explore'>('hub');
  const [hubInitialTab, setHubInitialTab] = useState<'destinations' | 'missions' | 'journal' | 'pokedex'>('destinations');
  const [busyDestinationId, setBusyDestinationId] = useState<string | null>(null);
  const [bagOpen, setBagOpen] = useState(false);
  const [mobileRadarOpen, setMobileRadarOpen] = useState(false);
  const [rareBanner, setRareBanner] = useState<any | null>(null);
  const announcedRareRef = useRef<Set<string>>(new Set());

  const totalBagItems = useMemo(() => {
    const ballTotal = CATCH_BALLS.reduce((sum, b) => sum + Number(inventory[b.id] || 0), 0);
    const berryTotal = CATCH_BERRIES.reduce((sum, b) => sum + Number(inventory[b.id] || 0), 0);
    return ballTotal + berryTotal;
  }, [inventory]);

  const trainerLevel = Number(bundle?.progression?.level || 1);

  // 1. LIVE CAMERA STREAMING ENGINE STATE (opt-in inside Explore so Habitat Atmosphere shines first)
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraStatus, setCameraStatus] = useState<'requesting' | 'live' | 'denied' | 'fallback'>('fallback');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraRetryNonce, setCameraRetryNonce] = useState(0);

  // Optional WebXR True Surface AR support
  const [webXrSupported, setWebXrSupported] = useState(false);
  const [webXrActive, setWebXrActive] = useState(false);
  const xrSessionRef = useRef<any>(null);

  // 2. REAL-WORLD GPS & RADAR RANDOM SPAWNER STATE
  const [coords, setCoords] = useState<{ lat: number; lng: number }>({
    lat: 37.7749,
    lng: -122.4194,
  });
  const [gpsStatus, setGpsStatus] = useState<'live' | 'simulated'>('simulated');
  const lastSpawnCoordsRef = useRef<{ lat: number; lng: number }>({
    lat: 37.7749,
    lng: -122.4194,
  });

  // 3. 360° GYROSCOPE / DRAG-TO-LOOK HEADING STATE
  const [headingDeg, setHeadingDeg] = useState<number>(0);
  const [pitchDeg, setPitchDeg] = useState<number>(0);
  const [gyroActive, setGyroActive] = useState(false);
  const [iosGyroNeedsPrompt, setIosGyroNeedsPrompt] = useState(false);
  const headingRef = useRef<number>(0);
  useEffect(() => {
    headingRef.current = headingDeg;
  }, [headingDeg]);

  // Spawned nearby wild Pokémon list + currently locked target
  const [nearbySpawns, setNearbySpawns] = useState<any[]>([]);
  const [activeSpawnUid, setActiveSpawnUid] = useState<string | null>(null);

  const encounter = useMemo(() => {
    if (!nearbySpawns.length) return null;
    return (
      nearbySpawns.find((s) => s.encounterUid === activeSpawnUid) ||
      nearbySpawns[0]
    );
  }, [nearbySpawns, activeSpawnUid]);

  // Catch gameplay & manual throw physics state
  const [selectedBallId, setSelectedBallId] = useState('poke-ball');
  const [activeBerryId, setActiveBerryId] = useState<string | null>(null);
  const [phase, setPhase] = useState<'aiming' | 'throwing' | 'missed' | 'absorbing' | 'shaking' | 'caught' | 'broke-free'>('aiming');
  const [throwVector, setThrowVector] = useState<any>({ aimX: 0, power: 1.0, outcome: 'hit', isCurveball: false, lateralCurve: 0 });
  const [grabState, setGrabState] = useState({ grabbing: false, offsetX: 0, offsetY: 0, spinCharge: 0 });
  const [pokemonAttacking, setPokemonAttacking] = useState(false);
  const [shakeStep, setShakeStep] = useState(0);
  const [calloutText, setCalloutText] = useState<string | null>(null);

  // GOTCHA celebration modal state
  const [caughtRecord, setCaughtRecord] = useState<any | null>(null);
  const [lastThrowResult, setLastThrowResult] = useState<any | null>(null);
  const [lastRewards, setLastRewards] = useState<any | null>(null);
  const [addedCaughtToSquad, setAddedCaughtToSquad] = useState(false);
  const [movedCaughtToMyPokemon, setMovedCaughtToMyPokemon] = useState(false);
  const [movingCaughtToMyPokemon, setMovingCaughtToMyPokemon] = useState(false);
  const [storedCaughtEntryId, setStoredCaughtEntryId] = useState<string | null>(null);
  const [catchDuplicateNotice, setCatchDuplicateNotice] = useState<{
    title: string;
    message: string;
  } | null>(null);

  // Pointer gestures (Background drag-to-look + Real Manual Ball Grab / Spin / Throw)
  const lookDragRef = useRef<{ startX: number; startHeading: number } | null>(null);
  const throwDragRef = useRef<{
    startPoint: { x: number; y: number; t: number };
    samples: Array<{ x: number; y: number; t: number }>;
    spinCharge: number;
    lastWhirMs: number;
  } | null>(null);
  const [dragDeltaY, setDragDeltaY] = useState(0);
  const ringRatioRef = useRef(0.55);
  const timersRef = useRef<number[]>([]);

  const clearPendingTimers = useCallback(() => {
    for (const t of timersRef.current) window.clearTimeout(t);
    timersRef.current = [];
  }, []);

  const scheduleTimer = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      timersRef.current = timersRef.current.filter((t) => t !== id);
      fn();
    }, ms);
    timersRef.current.push(id);
    return id;
  }, []);

  useEffect(() => () => clearPendingTimers(), [clearPendingTimers]);

  const handleExitFieldToGenerations = useCallback(() => {
    clearPendingTimers();
    playSfx('sfx-ui-select');
    setBagOpen(false);
    setCaughtRecord(null);
    setActiveBerryId(null);
    setPhase('aiming');
    setCalloutText(null);
    setHubInitialTab('destinations');
    setViewMode('hub');
  }, [clearPendingTimers]);

  // Helper to spawn fresh habitat-specific Pokémon for the active destination
  const refreshSpawnsAt = useCallback(
    async (lat: number, lng: number, announce = false, overrideDestId?: string) => {
      const targetDest = overrideDestId || world.destinationId;
      try {
        const issued = await world.travelToDestination(targetDest, 5);
        const fresh = placeEncountersOnRadar(issued.encounters || [], lat, lng, {
          currentHeadingDeg: headingRef.current,
        });
        lastSpawnCoordsRef.current = { lat, lng };
        setNearbySpawns(fresh);
        if (fresh[0]) {
          setActiveSpawnUid(fresh[0].encounterUid);
          setHeadingDeg(fresh[0].bearingDeg);
        }
        if (announce) {
          const destName = DESTINATION_MAP.get(targetDest)?.name || 'this region';
          setCalloutText(`Radar Sweep — ${fresh.length} Wild Pokémon Spotted in ${destName}!`);
          scheduleTimer(() => setCalloutText(null), 2600);
        }

        // Asynchronously enrich weight/height/metadata from PokéAPI without blocking
        fresh.forEach((sp) => {
          enrichSpawnFromPokeApi(sp).then((enriched) => {
            setNearbySpawns((prev) =>
              prev.map((item) => (item.encounterUid === enriched.encounterUid ? enriched : item))
            );
          });
        });
      } catch {
        setCalloutText('Unable to scan region right now. Please try again.');
        scheduleTimer(() => setCalloutText(null), 2600);
      }
    },
    [world, scheduleTimer]
  );

  // Enter a destination from the World Hub
  const handleSelectDestination = useCallback(
    async (destId: string) => {
      if (busyDestinationId) return;
      setBusyDestinationId(destId);
      try {
        playSound('navigate', { forceGesture: true });
        await refreshSpawnsAt(coords.lat, coords.lng, false, destId);
        setCaughtRecord(null);
        setActiveBerryId(null);
        setPhase('aiming');
        setViewMode('explore');
      } finally {
        setBusyDestinationId(null);
      }
    },
    [busyDestinationId, refreshSpawnsAt, coords.lat, coords.lng]
  );

  // Mark active encounter as SEEN & trigger Rare/Legendary/Mythical intro sequence
  useEffect(() => {
    if (viewMode !== 'explore' || !encounter) return;
    world.markEncounterSeen(encounter);

    if (
      (encounter.isSpecial || encounter.isRare || encounter.isShiny) &&
      !announcedRareRef.current.has(encounter.encounterUid)
    ) {
      announcedRareRef.current.add(encounter.encounterUid);
      setRareBanner(encounter);
      if (encounter.isSpecial) {
        playSound('pokemon.legendary.reveal', { forceGesture: true });
      } else if (encounter.isShiny) {
        playSound('pokemon.shiny.reveal', { forceGesture: true });
      } else {
        playSound('pack.rare.reveal', { forceGesture: true });
      }
      const t = window.setTimeout(() => {
        setRareBanner((cur: any) =>
          cur?.encounterUid === encounter.encounterUid ? null : cur
        );
      }, 4200);
      return () => window.clearTimeout(t);
    }
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewMode, encounter?.encounterUid]);

  // 1A. LIVE CAMERA STREAM LIFECYCLE (only active in Explore mode when user opts into Live Cam AR)
  useEffect(() => {
    if (viewMode !== 'explore' || cameraStatus === 'fallback') return undefined;
    let cancelled = false;

    const stopCurrentStream = () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((tr) => tr.stop());
        streamRef.current = null;
      }
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
    };

    (async () => {
      stopCurrentStream();
      setCameraStatus('requesting');
      setCameraError(null);

      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        if (!cancelled) {
          setCameraStatus('denied');
          setCameraError('Camera API is unavailable in this browser or requires HTTPS / localhost.');
        }
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facingMode },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        });

        if (cancelled) {
          stream.getTracks().forEach((tr) => tr.stop());
          return;
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setCameraStatus('live');
      } catch (err: any) {
        if (cancelled) return;
        setCameraStatus('denied');
        const msg =
          err?.name === 'NotAllowedError'
            ? 'Camera permission was blocked. Allow camera access in your browser bar and click Retry.'
            : err?.name === 'NotFoundError'
              ? 'No webcam or rear camera detected on this device.'
              : err?.message || 'Unable to start live camera feed.';
        setCameraError(msg);
      }
    })();

    return () => {
      cancelled = true;
      stopCurrentStream();
    };
  }, [viewMode, facingMode, cameraRetryNonce, cameraStatus === 'fallback']);

  // 1B. OPTIONAL WEBXR TRUE SURFACE AR SUPPORT CHECK
  useEffect(() => {
    const xr = (navigator as any)?.xr;
    if (!xr?.isSessionSupported) return;
    xr.isSessionSupported('immersive-ar')
      .then((supported: boolean) => setWebXrSupported(Boolean(supported)))
      .catch(() => setWebXrSupported(false));
  }, []);

  const handleToggleWebXR = async () => {
    const xr = (navigator as any)?.xr;
    if (!xr) return;
    if (webXrActive && xrSessionRef.current) {
      await xrSessionRef.current.end().catch(() => {});
      xrSessionRef.current = null;
      setWebXrActive(false);
      return;
    }
    try {
      const session = await xr.requestSession('immersive-ar', {
        optionalFeatures: ['hit-test', 'local-floor', 'dom-overlay'],
      });
      xrSessionRef.current = session;
      setWebXrActive(true);
      session.addEventListener('end', () => {
        xrSessionRef.current = null;
        setWebXrActive(false);
      });
    } catch {
      setCalloutText('WebXR True Surface AR requires an ARCore/ARKit capable mobile browser.');
      window.setTimeout(() => setCalloutText(null), 3000);
    }
  };

  // 2. REAL-WORLD GPS WATCHER + 30m MOVE & 60s AUTO-RESPAWN
  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation?.watchPosition) {
      setGpsStatus('simulated');
      return undefined;
    }

    let gotFirstFix = false;
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        setCoords({ lat, lng });
        setGpsStatus('live');

        if (!gotFirstFix) {
          gotFirstFix = true;
          refreshSpawnsAt(lat, lng, false);
          return;
        }

        const moved = computeDistanceMeters(
          lastSpawnCoordsRef.current.lat,
          lastSpawnCoordsRef.current.lng,
          lat,
          lng
        );
        if (moved >= AR_RESPAWN_MOVE_THRESHOLD_M) {
          refreshSpawnsAt(lat, lng, true);
        } else {
          setNearbySpawns((prev) => recalcSpawnsFromPosition(prev, lat, lng));
        }
      },
      () => {
        setGpsStatus('simulated');
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 }
    );

    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
  }, [refreshSpawnsAt]);

  // 60-second automatic radar spawn refresh while actively hunting (not mid-throw/modal)
  useEffect(() => {
    if (viewMode !== 'explore') return undefined;
    const id = window.setInterval(() => {
      if (phase === 'aiming' && !caughtRecord) {
        refreshSpawnsAt(coords.lat, coords.lng, true);
      }
    }, AR_RESPAWN_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [viewMode, phase, caughtRecord, coords.lat, coords.lng, refreshSpawnsAt]);

  // 3. MOBILE GYROSCOPE (deviceorientation) + DESKTOP KEYBOARD 360° PAN
  const attachGyroListener = useCallback(() => {
    const onOrient = (e: any) => {
      const compass =
        typeof e.webkitCompassHeading === 'number'
          ? e.webkitCompassHeading
          : typeof e.alpha === 'number'
            ? 360 - e.alpha
            : null;
      if (compass != null && Number.isFinite(compass)) {
        setHeadingDeg(normalizeHeading(compass));
        setGyroActive(true);
      }
      if (typeof e.beta === 'number' && Number.isFinite(e.beta)) {
        setPitchDeg(Math.max(-35, Math.min(35, e.beta - 72)));
      }
    };
    window.addEventListener('deviceorientation', onOrient, true);
    return () => window.removeEventListener('deviceorientation', onOrient, true);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) return undefined;
    const DOE: any = window.DeviceOrientationEvent;
    if (typeof DOE?.requestPermission === 'function') {
      setIosGyroNeedsPrompt(true);
      return undefined;
    }
    return attachGyroListener();
  }, [attachGyroListener]);

  const handleRequestIosGyro = async () => {
    const DOE: any = (window as any).DeviceOrientationEvent;
    if (typeof DOE?.requestPermission === 'function') {
      try {
        const res = await DOE.requestPermission();
        if (res === 'granted') {
          setIosGyroNeedsPrompt(false);
          attachGyroListener();
        }
      } catch {
        // Ignore denied gyro permission
      }
    }
  };

  // Current ball & catch math
  const currentBall = useMemo(
    () => CATCH_BALLS.find((b) => b.id === selectedBallId) || CATCH_BALLS[0],
    [selectedBallId]
  );

  const catchProb = useMemo(
    () =>
      computeCaptureChance({
        rarity: encounter?.rarity || 'common',
        ballId: selectedBallId,
        berryId: activeBerryId,
        throwTier: 'hit',
      }),
    [encounter?.rarity, selectedBallId, activeBerryId]
  );

  const difficultyMeta = useMemo(() => getRingColorMeta(catchProb), [catchProb]);

  // Occasional light telegraphed hop/attack animation when aiming (calmed by Nanab Berry)
  useEffect(() => {
    if (viewMode !== 'explore' || !encounter || phase !== 'aiming' || caughtRecord) {
      setPokemonAttacking(false);
      return undefined;
    }
    const intervalMs = activeBerryId === 'nanab-berry' ? 14000 : encounter.status === 'Aggressive' ? 6200 : 9200;
    const id = window.setInterval(() => {
      setPokemonAttacking(true);
      scheduleTimer(() => setPokemonAttacking(false), 820);
    }, intervalMs);
    return () => {
      window.clearInterval(id);
      setPokemonAttacking(false);
    };
  }, [viewMode, encounter?.encounterUid, encounter?.status, phase, caughtRecord, activeBerryId, scheduleTimer]);

  // Angular offset between player's current facing heading and active Pokémon's compass bearing
  const angularOffsetDeg = useMemo(() => {
    if (!encounter) return 0;
    return normalizeAngleDelta(encounter.bearingDeg, headingDeg);
  }, [encounter, headingDeg]);

  const isTargetInView = Math.abs(angularOffsetDeg) <= 32;

  const handleSelectRadarSpawn = useCallback((spawn: any) => {
    if (!spawn || phase !== 'aiming') return;
    setActiveSpawnUid(spawn.encounterUid);
    setHeadingDeg(spawn.bearingDeg);
    setActiveBerryId(null);
    playSound('click', { forceGesture: true });
    setCalloutText(`Locked onto Wild ${spawn.display_name} (${spawn.distanceMeters}m ${spawn.cardinal})`);
    window.setTimeout(() => setCalloutText(null), 2000);
  }, [phase]);

  const handleSimulateWalk = () => {
    const stepped = offsetCoordinates(coords.lat, coords.lng, 35, headingDeg);
    setCoords(stepped);
    playSound('navigate', { forceGesture: true });
    refreshSpawnsAt(stepped.lat, stepped.lng, true);
  };

  const handleUseBerry = useCallback(
    (berryId: string) => {
      if (phase !== 'aiming') return;
      if (activeBerryId) {
        setCalloutText('A Berry is already active on this Pokémon!');
        return;
      }
      if ((inventory[berryId] || 0) <= 0) {
        setCalloutText('Out of that Berry!');
        return;
      }
      consumeCatchItem(berryId);
      setActiveBerryId(berryId);
      playSound('click', { forceGesture: true });
      const berry = CATCH_BERRIES.find((b) => b.id === berryId);
      setCalloutText(`${berry?.name} used! ${berry?.effect}`);
    },
    [phase, activeBerryId, inventory, consumeCatchItem]
  );

  const handleCycleBall = useCallback(() => {
    const idx = CATCH_BALLS.findIndex((b) => b.id === selectedBallId);
    const next = CATCH_BALLS[(idx + 1) % CATCH_BALLS.length];
    setSelectedBallId(next.id);
    playSound('click', { forceGesture: true });
  }, [selectedBallId]);

  const handleQuickBerryKey = useCallback(() => {
    const preferred =
      (inventory['razz-berry'] || 0) > 0
        ? 'razz-berry'
        : (inventory['nanab-berry'] || 0) > 0
          ? 'nanab-berry'
          : null;
    if (preferred) handleUseBerry(preferred);
  }, [inventory, handleUseBerry]);

  // Keyboard controls: Q (Berry), E (Ball), ArrowLeft/ArrowRight (360° desktop pan)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (caughtRecord) return;
      if (['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName)) return;
      if (e.key.toLowerCase() === 'q') {
        handleQuickBerryKey();
      } else if (e.key.toLowerCase() === 'e') {
        handleCycleBall();
      } else if (e.key === 'ArrowLeft') {
        setHeadingDeg((h) => normalizeHeading(h - 10));
      } else if (e.key === 'ArrowRight') {
        setHeadingDeg((h) => normalizeHeading(h + 10));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [caughtRecord, handleQuickBerryKey, handleCycleBall]);

  // Background drag-to-look (Desktop 360° AR Pan)
  const handleViewfinderPointerDown = (e: any) => {
    if (caughtRecord) return;
    lookDragRef.current = { startX: e.clientX, startHeading: headingRef.current };
  };

  const handleViewfinderPointerMove = (e: any) => {
    if (!lookDragRef.current) return;
    const dx = e.clientX - lookDragRef.current.startX;
    setHeadingDeg(normalizeHeading(lookDragRef.current.startHeading - dx * 0.28));
  };

  const handleViewfinderPointerUp = () => {
    lookDragRef.current = null;
  };

  // Real Manual Poké Ball Throw Physics (NEVER auto-throws on click!)
  const launchManualBallThrow = useCallback(
    (throwInput: any) => {
      if (phase !== 'aiming' || !encounter) return;
      if ((inventory[selectedBallId] || 0) <= 0) {
        setCalloutText(`Out of ${currentBall.name}s! Open Bag or click Restock.`);
        scheduleTimer(() => setCalloutText(null), 2200);
        return;
      }

      const anchorX = Math.max(-3.6, Math.min(3.6, (angularOffsetDeg / 30) * 2.1));
      const outcome = evaluateThrowOutcome({
        throwInput,
        distanceTier: encounter.distanceTier || 'mid',
        anchorX,
        pokemonAttacking,
        isMasterBall: selectedBallId === 'master-ball',
      });

      consumeCatchItem(selectedBallId);
      playSound('catch.ball.throw', { forceGesture: true });
      setCalloutText(outcome.isCurveball && outcome.isHit ? 'CURVEBALL! (+1.7×)' : null);
      setThrowVector(outcome);
      setPhase('throwing');
    },
    [
      phase,
      encounter,
      inventory,
      selectedBallId,
      currentBall.name,
      angularOffsetDeg,
      pokemonAttacking,
      consumeCatchItem,
      scheduleTimer,
    ]
  );

  const handleBallImpact = useCallback(
    (resolvedThrow?: any) => {
      if (!encounter) return;
      const trajectory = resolvedThrow || throwVector;

      // Missed throw (short / over / wide / deflected): bounce off-screen, consume ball, reset cleanly!
      if (trajectory && trajectory.isHit === false) {
        setPhase('missed');
        playSfx('sfx-ui-error');
        setCalloutText(trajectory.feedback || 'Missed! Adjust your swipe angle & distance.');
        scheduleTimer(() => {
          setPhase('aiming');
          setCalloutText(null);
        }, 1050);
        return;
      }

      const throwAccuracy = evaluatePrecisionRing(
        ringRatioRef.current,
        trajectory?.hitOffsetNormalized ?? 0.25
      );
      const isCurveball = Boolean(trajectory?.isCurveball);
      const curveMultiplier = Number(trajectory?.curveMultiplier || 1.0);
      playSound('catch.ball.impact', { forceGesture: true });
      setLastThrowResult({ ...throwAccuracy, isCurveball, curveMultiplier });
      setCalloutText(
        isCurveball
          ? `${throwAccuracy.label} · CURVEBALL! (+1.7×)`
          : throwAccuracy.label
      );
      setPhase('absorbing');

      // Authoritative resolution happens BEFORE shakes finish
      const catchResolutionPromise = world.resolveAuthoritativeCatch({
        encounter,
        ballId: selectedBallId,
        berryId: activeBerryId,
        throwTier: throwAccuracy.tier,
        ballName: currentBall.name,
        curveMultiplier,
        isCurveball,
      });

      scheduleTimer(() => {
        setPhase('shaking');
        setShakeStep(1);
        playSound('catch.ball.shake');
      }, 520);

      scheduleTimer(async () => {
        const outcome = await catchResolutionPromise;
        const targetShakes = Math.max(1, Math.min(3, Number(outcome?.shakesBeforeBreak || 3)));

        const finalizeOutcome = () => {
          if (outcome?.success && outcome.caughtRecord) {
            setShakeStep(3);
            setCaughtRecord(outcome.caughtRecord);
            setLastRewards(outcome.rewards);
            setPhase('caught');
            setCalloutText(`GOTCHA! ${encounter.display_name} was caught!`);
            if (encounter.isSpecial) {
              playSound('pokemon.legendary.reveal', { forceGesture: true });
            } else if (encounter.isShiny) {
              playSound('pokemon.shiny.reveal', { forceGesture: true });
            } else if (throwAccuracy.multiplier >= 1.5 || isCurveball) {
              playSound('catch.critical', { forceGesture: true });
            } else {
              playSound('catch.success', { forceGesture: true });
            }

            if (typeof submitMatchResult === 'function') {
              submitMatchResult({
                mode: 'pokemon_catch',
                result: 'win',
                score: encounter.cp,
                metadata: {
                  pokemonId: encounter.pokemon_id,
                  biome: encounter.biomeName || activeDestination?.name || 'PokéCatch World',
                  isNew: Boolean(outcome.rewards?.isNewSpecies),
                  isShiny: Boolean(encounter.isShiny),
                  isCurveball,
                },
              }).catch(() => {});
            }
          } else if (outcome?.fled) {
            setPhase('broke-free');
            setShakeStep(0);
            setActiveBerryId(null);
            playSound('catch.escape');
            setCalloutText(`Wild ${encounter.display_name} broke free and fled!`);
            scheduleTimer(() => {
              const remaining = nearbySpawns.filter((s) => s.encounterUid !== encounter.encounterUid);
              setPhase('aiming');
              setCalloutText(null);
              if (remaining.length > 0) {
                setNearbySpawns(remaining);
                setActiveSpawnUid(remaining[0].encounterUid);
                setHeadingDeg(remaining[0].bearingDeg);
              } else {
                refreshSpawnsAt(coords.lat, coords.lng, true);
              }
            }, 1350);
          } else {
            setPhase('broke-free');
            setShakeStep(0);
            setActiveBerryId(null);
            playSound('catch.escape');
            setCalloutText(`Wild ${encounter.display_name} broke free! Feed a Berry or throw again!`);
            scheduleTimer(() => {
              setPhase('aiming');
              setCalloutText(null);
            }, 1050);
          }
        };

        if (targetShakes === 1) {
          finalizeOutcome();
        } else if (targetShakes === 2) {
          setShakeStep(2);
          playSound('catch.ball.shake');
          scheduleTimer(finalizeOutcome, 620);
        } else {
          setShakeStep(2);
          playSound('catch.ball.shake');
          scheduleTimer(() => {
            setShakeStep(3);
            playSound('catch.ball.shake');
            scheduleTimer(finalizeOutcome, 620);
          }, 620);
        }
      }, 1140);
    },
    [
      encounter,
      throwVector,
      selectedBallId,
      activeBerryId,
      world,
      currentBall.name,
      submitMatchResult,
      activeDestination?.name,
      nearbySpawns,
      coords.lat,
      coords.lng,
      refreshSpawnsAt,
      scheduleTimer,
    ]
  );

  const handleContinueAfterCatch = useCallback(() => {
    clearPendingTimers();
    const caughtUid = encounter?.encounterUid;
    const remaining = nearbySpawns.filter((s) => s.encounterUid !== caughtUid);
    setCaughtRecord(null);
    setLastThrowResult(null);
    setLastRewards(null);
    setAddedCaughtToSquad(false);
    setMovedCaughtToMyPokemon(false);
    setMovingCaughtToMyPokemon(false);
    setStoredCaughtEntryId(null);
    setCatchDuplicateNotice(null);
    setActiveBerryId(null);
    setShakeStep(0);
    setPhase('aiming');
    setCalloutText(null);

    if (remaining.length > 0) {
      setNearbySpawns(remaining);
      setActiveSpawnUid(remaining[0].encounterUid);
      setHeadingDeg(remaining[0].bearingDeg);
    } else {
      refreshSpawnsAt(coords.lat, coords.lng, true);
    }
  }, [clearPendingTimers, encounter?.encounterUid, nearbySpawns, refreshSpawnsAt, coords.lat, coords.lng]);

  const handleMoveCaughtToMyPokemon = useCallback(async () => {
    if (!caughtRecord || movedCaughtToMyPokemon || movingCaughtToMyPokemon) return null;
    const displayName =
      caughtRecord.display_name || caughtRecord.name || 'This Pokémon';

    // 1. Pre-mutation duplicate check (origin_key + species ownership)
    const dupCheck = findExistingOwnedMatch(caughtList, caughtRecord, activeSquad, {
      checkSpeciesOwnership: true,
    });
    if (dupCheck.duplicate) {
      playSfx('sfx-ui-error');
      setCatchDuplicateNotice({
        title: 'Not possible — already in My Pokémon',
        message: `${displayName} is already in your PokéBox / Active Squad.`,
      });
      return null;
    }

    setMovingCaughtToMyPokemon(true);
    setCatchDuplicateNotice(null);
    try {
      const saved = await addCaughtPokemon(caughtRecord, {
        ballName: currentBall.name,
        autoAddToSquad: false,
        coinsEarned: 0,
        suppressDuplicateToast: true,
        checkSpeciesOwnership: true,
      });

      if (saved?.__duplicate) {
        playSfx('sfx-ui-error');
        setCatchDuplicateNotice({
          title: 'Not possible — already in My Pokémon',
          message: `${displayName} is already in your PokéBox / Active Squad.`,
        });
        return null;
      }

      if (saved?.id) {
        playSfx('sfx-role-lock');
        setStoredCaughtEntryId(saved.id);
        setMovedCaughtToMyPokemon(true);
        setCaughtRecord((prev: any) => (prev ? { ...prev, id: saved.id, inMyPokemon: true } : prev));
        return saved;
      }
      return null;
    } finally {
      setMovingCaughtToMyPokemon(false);
    }
  }, [
    caughtRecord,
    movedCaughtToMyPokemon,
    movingCaughtToMyPokemon,
    caughtList,
    activeSquad,
    addCaughtPokemon,
    currentBall.name,
  ]);

  const handleLauncherPointerDown = (e: any) => {
    e.stopPropagation();
    if (phase !== 'aiming') return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const now = performance.now();
    const pt = { x: e.clientX, y: e.clientY, t: now };
    throwDragRef.current = {
      startPoint: pt,
      samples: [pt],
      spinCharge: 0,
      lastWhirMs: 0,
    };
    setDragDeltaY(0);
    setGrabState({ grabbing: true, offsetX: 0, offsetY: 0, spinCharge: 0 });
  };

  const handleLauncherPointerMove = (e: any) => {
    e.stopPropagation();
    const drag = throwDragRef.current;
    if (!drag || phase !== 'aiming') return;
    const now = performance.now();
    const pt = { x: e.clientX, y: e.clientY, t: now };
    drag.samples.push(pt);
    if (drag.samples.length > 36) drag.samples.shift();

    const spinCharge = computeSpinChargeFromSamples(drag.samples);
    drag.spinCharge = spinCharge;
    if (Math.abs(spinCharge) >= CURVEBALL_SPIN_THRESHOLD && now - drag.lastWhirMs > 420) {
      drag.lastWhirMs = now;
      playSfx('sfx-ui-select');
    }

    const dx = e.clientX - drag.startPoint.x;
    const dy = drag.startPoint.y - e.clientY;
    setDragDeltaY(Math.max(0, Math.min(180, dy)));
    setGrabState({
      grabbing: true,
      offsetX: Math.max(-1.5, Math.min(1.5, dx / 135)),
      offsetY: Math.max(-0.4, Math.min(1.25, dy / 135)),
      spinCharge,
    });
  };

  const handleLauncherPointerUp = (e: any) => {
    e.stopPropagation();
    const drag = throwDragRef.current;
    if (!drag || phase !== 'aiming') return;
    const endPoint = { x: e.clientX, y: e.clientY, t: performance.now() };
    const spinCharge = drag.spinCharge;
    const startPoint = drag.startPoint;
    const samples = drag.samples;
    throwDragRef.current = null;
    setDragDeltaY(0);
    setGrabState({ grabbing: false, offsetX: 0, offsetY: 0, spinCharge: 0 });

    const throwCheck = computeThrowFromPointerSamples({
      startPoint,
      endPoint,
      samples,
      spinCharge,
      viewportWidth: typeof window !== 'undefined' ? window.innerWidth : 1280,
      viewportHeight: typeof window !== 'undefined' ? window.innerHeight : 800,
    });

    if (!throwCheck.validThrow) {
      setCalloutText(throwCheck.hint || 'Drag upward to throw! Spin in circles for a Curveball!');
      scheduleTimer(() => setCalloutText(null), 2200);
      return;
    }

    launchManualBallThrow(throwCheck);
  };

  const primaryTypeStyle = encounter
    ? TYPE_STYLES[encounter.primary_type] || TYPE_STYLES.normal
    : TYPE_STYLES.normal;

  const seasonMeta = SEASON_META[world.activeWorld?.season] || SEASON_META.spring;
  const weatherMeta = WEATHER_META[world.activeWorld?.weather] || WEATHER_META.sunny;
  const timeMeta = TIME_META[world.activeWorld?.timeSlot] || TIME_META.afternoon;

  if (viewMode === 'hub') {
    return (
      <div className="relative">
        <CatchWorldHub
          activeDestinationId={world.destinationId}
          activeWorld={world.activeWorld}
          destinationWorlds={world.destinationWorlds}
          stats={world.stats}
          pokedexStats={world.pokedexStats}
          habitatCompletion={world.habitatCompletion}
          explorationState={world.explorationState}
          missions={world.missions}
          milestones={world.milestones}
          claimableCount={world.claimableCount}
          catalog={world.catalog}
          initialTab={hubInitialTab}
          busyDestinationId={busyDestinationId}
          totalBagItems={totalBagItems}
          onOpenBag={() => setBagOpen(true)}
          onSelectDestination={handleSelectDestination}
          onClaimMission={world.claimResearchMission}
          onClaimMilestone={world.claimExplorationMilestone}
          onNavigate={onNavigate}
        />
        <CatchTrainerBagModal
          open={bagOpen}
          onClose={() => setBagOpen(false)}
          inventory={inventory}
          selectedBallId={selectedBallId}
          activeBerryId={activeBerryId}
          inActiveEncounter={false}
          onSelectBall={(ballId) => setSelectedBallId(ballId)}
          onRestockItems={restockFreeBalls}
          onVisitMyPokemon={() => onNavigate?.('squad')}
        />
        {world.toast && (
          <div className="fixed bottom-[calc(88px+env(safe-area-inset-bottom,0px))] md:bottom-24 right-5 z-[60] max-w-sm rounded-2xl bg-[#0B162C]/95 border border-amber-400/70 px-4 py-3 shadow-2xl backdrop-blur-md">
            <div className="text-xs font-black text-amber-200">{world.toast.title}</div>
            {world.toast.subtitle && (
              <div className="text-[11px] text-slate-300 mt-0.5">{world.toast.subtitle}</div>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <main
      onPointerDown={handleViewfinderPointerDown}
      onPointerMove={handleViewfinderPointerMove}
      onPointerUp={handleViewfinderPointerUp}
      onPointerCancel={handleViewfinderPointerUp}
      className="relative w-full h-[calc(100dvh-3.25rem-env(safe-area-inset-top))] min-h-[420px] md:h-dvh bg-[#050912] text-white overflow-hidden select-none touch-none overscroll-contain cursor-grab active:cursor-grabbing"
    >
      {/* LAYER 1: FULL-SCREEN LIVE REAL CAMERA VIEWFINDER (when toggled on) */}
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-500 ${
          cameraStatus === 'live' ? 'opacity-100' : 'opacity-0'
        } ${facingMode === 'user' ? 'scale-x-[-1]' : ''}`}
      />

      {/* LAYER 1B: DESTINATION HABITAT, SEASON, WEATHER & TIME ATMOSPHERE */}
      <WorldAtmosphereOverlay
        destinationId={world.destinationId}
        world={world.activeWorld}
        cameraLive={cameraStatus === 'live'}
        rareBanner={rareBanner}
      />

      {/* Subtle Viewfinder Vignette */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[6]"
        style={{
          background:
            'radial-gradient(circle at 50% 50%, transparent 56%, rgba(4, 10, 20, 0.58) 100%)',
        }}
      />

      {/* LAYER 2: TRANSPARENT 3D AR THREE.JS OVERLAY */}
      <div className="absolute inset-0 z-10">
        <PokemonCatchARStage
          encounter={encounter}
          phase={phase}
          selectedBallId={selectedBallId}
          activeBerryId={activeBerryId}
          ringColor={difficultyMeta.ringHex}
          ringRatioRef={ringRatioRef}
          throwVector={throwVector}
          grabState={grabState}
          shakeStep={shakeStep}
          angularOffsetDeg={angularOffsetDeg}
          pitchDeg={pitchDeg}
          pokemonAttacking={pokemonAttacking}
          onBallImpact={handleBallImpact}
        />
      </div>

      {/* CAMERA PERMISSION RETRY OVERLAY (When blocked/denied) */}
      {cameraStatus === 'denied' && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute inset-0 z-40 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md"
        >
          <div className="w-full max-w-md rounded-2xl border border-cyan-400/55 bg-[#0A1324] p-6 text-center space-y-4 shadow-2xl">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-cyan-500/15 border border-cyan-400/50 flex items-center justify-center text-cyan-300">
              <Camera className="w-7 h-7" />
            </div>
            <div>
              <h2 className="font-display text-lg font-black uppercase text-white">
                Camera Access Required for Live AR
              </h2>
              <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">
                {cameraError || 'Grant camera permission so wild Pokémon can spawn inside your real room or outdoors.'}
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={() => setCameraRetryNonce((n) => n + 1)}
                className="flex-1 py-2.5 px-4 rounded-xl bg-gradient-to-r from-cyan-400 to-emerald-400 text-slate-950 text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Retry Camera
              </button>
              <button
                type="button"
                onClick={() => setCameraStatus('fallback')}
                className="flex-1 py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-slate-200 cursor-pointer"
              >
                Use Virtual Viewfinder
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TOP HUD BAR (Ultra-clean 1-row mobile strip + full desktop HUD — ZERO overlaps!) */}
      <header
        onPointerDown={(e) => e.stopPropagation()}
        className="relative z-20 flex flex-col gap-2 px-2.5 sm:px-6 pt-2 sm:pt-4 pointer-events-none"
      >
        {/* MOBILE SLIM SINGLE-ROW TOP BAR (< 768px) */}
        <div className="flex md:hidden items-center justify-between gap-1.5 w-full pointer-events-auto">
          <div className="flex items-center gap-1.5 min-w-0">
            <button
              type="button"
              data-testid="catch-field-back-btn-mobile"
              onClick={handleExitFieldToGenerations}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-950/88 border border-cyan-300/60 text-[11px] font-black text-white shrink-0 active:scale-95 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-cyan-300" />
              <span>Gens</span>
            </button>
            <div className="inline-flex items-center gap-1.5 rounded-xl bg-slate-950/80 border border-white/15 px-2.5 py-1.5 min-w-0">
              <span className="text-xs shrink-0">{activeDestination?.emoji || '🧭'}</span>
              <span className="font-display text-[11px] font-black uppercase tracking-wide text-white truncate">
                {activeDestination?.name || 'PokéCatch'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              data-testid="mobile-catch-radar-btn"
              onClick={() => {
                playSfx('sfx-ui-select');
                setMobileRadarOpen(true);
              }}
              aria-label="Open Nearby AR Radar"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-cyan-500/20 border border-cyan-400/55 text-[11px] font-black text-cyan-100 active:scale-95 cursor-pointer"
            >
              <Radar className="w-3.5 h-3.5 text-cyan-300" />
              <span>Nearby ({nearbySpawns.length})</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setHubInitialTab('pokedex');
                setViewMode('hub');
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-950/85 border border-cyan-400/45 text-[11px] font-mono-num font-black text-cyan-200 cursor-pointer"
            >
              <BookOpen className="w-3 h-3 text-rose-400" />
              <span>{world.pokedexStats.discovered}</span>
            </button>
          </div>
        </div>

        {/* DESKTOP FULL TOP BAR (>= 768px) */}
        <div className="hidden md:flex flex-wrap items-start justify-between gap-3 w-full">
          {/* Top-Left: Always-Accessible ← Back Button, How It Works, Camera Switcher, WebXR */}
          <div className="space-y-2 pointer-events-auto">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="catch-field-back-btn"
                onClick={handleExitFieldToGenerations}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-950/92 hover:bg-slate-900 border border-cyan-300/75 text-xs font-black text-white shadow-[0_6px_20px_rgba(0,0,0,0.55)] transition-all active:scale-[0.97] cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5 text-cyan-300" />
                <span>Back</span>
              </button>
              <HowItWorksButton modeId="catch" onNavigate={onNavigate} />
              <button
                type="button"
                onClick={() => {
                  if (cameraStatus === 'live') {
                    setCameraStatus('fallback');
                  } else {
                    setCameraStatus('requesting');
                    setCameraRetryNonce((n) => n + 1);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-950/80 hover:bg-slate-900 border border-cyan-400/60 text-xs font-black text-cyan-200 transition-colors cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5 text-cyan-300" />
                <span>{cameraStatus === 'live' ? 'Habitat View' : 'Live Cam AR'}</span>
              </button>
              {cameraStatus === 'live' && (
                <button
                  type="button"
                  onClick={() => {
                    setCameraStatus('requesting');
                    setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'));
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-950/80 hover:bg-slate-900 border border-slate-600 text-xs font-bold text-slate-200 cursor-pointer"
                >
                  {facingMode === 'environment' ? 'Front Cam' : 'Rear Cam'}
                </button>
              )}
              {webXrSupported && (
                <button
                  type="button"
                  onClick={handleToggleWebXR}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-purple-950/85 hover:bg-purple-900 border border-purple-400/65 text-xs font-black text-purple-200 cursor-pointer"
                >
                  <Glasses className="w-3.5 h-3.5" />
                  <span>{webXrActive ? 'Exit Surface AR' : 'True Surface AR'}</span>
                </button>
              )}
              {iosGyroNeedsPrompt && (
                <button
                  type="button"
                  onClick={handleRequestIosGyro}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-950/85 border border-amber-400/60 text-xs font-black text-amber-200 cursor-pointer"
                >
                  <Compass className="w-3.5 h-3.5" />
                  Enable Gyro
                </button>
              )}
            </div>

            <div className="flex items-center gap-2.5 rounded-xl bg-slate-950/85 border border-cyan-400/45 px-3.5 py-2 shadow-xl">
              <span className="w-9 h-9 rounded-lg bg-slate-900/90 border border-white/15 flex items-center justify-center text-xl shrink-0">
                {activeDestination?.emoji || '🧭'}
              </span>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-display text-sm sm:text-base font-black uppercase tracking-wide text-white leading-tight">
                    {activeDestination?.name || 'POKÉMON CATCH'}
                  </span>
                  <span
                    className="px-2 py-0.5 rounded-full bg-slate-900/90 border border-white/15 text-[10px] font-bold text-slate-100"
                    title={`${seasonMeta.blurb} ${weatherMeta.blurb} ${timeMeta.blurb}`}
                  >
                    {seasonMeta.icon} {seasonMeta.label} · {weatherMeta.icon} {weatherMeta.label} · {timeMeta.icon}{' '}
                    {timeMeta.label} ({formatInGameTime(world.activeWorld?.hour ?? 12)})
                  </span>
                </div>
                <div className="text-[10px] font-bold uppercase tracking-widest text-cyan-300 mt-0.5">
                  {formatCompassCardinal(headingDeg)} ({Math.round(headingDeg)}°) •{' '}
                  {gyroActive ? 'GYRO ACTIVE' : 'DRAG / ← → TO PAN 360°'} •{' '}
                  {cameraStatus === 'live' ? 'LIVE CAM AR' : 'HABITAT EXPLORATION'}
                </div>
              </div>
            </div>
          </div>

          {/* Top-Right: Trainer Telemetry */}
          <div className="flex flex-col items-end gap-2 pointer-events-auto">
            <div className="rounded-xl bg-slate-950/80 border border-slate-600/75 px-3.5 py-2 min-w-[180px] shadow-xl">
              <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-slate-300">
                <span>TRAINER LEVEL</span>
                <span className="font-mono-num text-amber-300 text-xs">{trainerLevel}</span>
              </div>
              <div className="h-1.5 rounded-full bg-slate-800 mt-1 overflow-hidden">
                <div className="h-full w-2/3 rounded-full bg-gradient-to-r from-amber-400 to-cyan-400" />
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap justify-end">
              <button
                type="button"
                data-testid="catch-field-bag-btn"
                onClick={() => {
                  playSfx('sfx-ui-select');
                  setBagOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-amber-400/25 via-pink-400/22 to-rose-400/25 hover:from-amber-400/35 hover:to-pink-400/35 border border-amber-300/70 text-xs font-black text-amber-100 shadow-[0_6px_18px_rgba(251,191,36,0.2)] transition-all active:scale-[0.97] cursor-pointer"
              >
                <Backpack className="w-3.5 h-3.5 text-amber-300" />
                <span>Bag</span>
                <span className="font-mono-num text-[10px] text-pink-200">({totalBagItems})</span>
              </button>
              <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-950/80 border border-slate-600/75 text-xs font-mono-num font-black text-white">
                <PokeballMiniIcon ballId={selectedBallId} className="w-4 h-4" />
                <span>{totalBallsCount}</span>
              </div>
              <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-950/80 border border-amber-400/50 text-xs font-mono-num font-black text-amber-300">
                <Coins className="w-3.5 h-3.5" />
                <span>{pokecoins.toLocaleString()}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setHubInitialTab('missions');
                  setViewMode('hub');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-950/80 hover:bg-slate-900 border border-violet-400/55 text-xs font-black text-violet-200 cursor-pointer"
              >
                <Target className="w-3.5 h-3.5 text-violet-300" />
                <span>Missions</span>
                {world.claimableCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black leading-none">
                    {world.claimableCount}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  setHubInitialTab('pokedex');
                  setViewMode('hub');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-950/80 hover:bg-slate-900 border border-cyan-400/55 text-xs font-mono-num font-black text-cyan-200 cursor-pointer"
              >
                <BookOpen className="w-3.5 h-3.5 text-rose-400" />
                <span>
                  {world.pokedexStats.discovered} / {world.pokedexStats.totalSupported.toLocaleString()}
                </span>
              </button>
            </div>
          </div>
        </div>

        {/* CENTERED WILD POKÉMON INFO CARD (In-flow directly below top bar — GUARANTEED ZERO OVERLAP!) */}
        {encounter && !caughtRecord && isTargetInView && (
          <div className="w-full flex justify-center">
            <div
              data-testid="wild-pokemon-info-card"
              className="pointer-events-none flex flex-col items-center gap-0.5 rounded-2xl bg-[#070e1d]/88 border border-cyan-300/50 px-3.5 py-1.5 shadow-[0_8px_22px_rgba(0,0,0,0.6)] max-w-[92vw]"
            >
              <div className="flex items-center gap-1.5 flex-wrap justify-center">
                <span className="font-display text-xs sm:text-sm font-black uppercase tracking-wider text-white">
                  {safeUpper(encounter.base_display_name || encounter.display_name || encounter.name, 'POKÉMON')}
                </span>
                <span className="font-mono-num text-[10px] font-bold text-cyan-300">
                  #{String(encounter.species_id || encounter.pokemon_id).padStart(4, '0')}
                </span>
                {encounter.isShiny && (
                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-amber-400/20 border border-amber-300/70 text-[9px] font-black text-amber-200">
                    <Sparkles className="w-2.5 h-2.5" /> SHINY
                  </span>
                )}
                <span
                  className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase border ${primaryTypeStyle.bg} ${primaryTypeStyle.text} ${primaryTypeStyle.border}`}
                >
                  {primaryTypeStyle.label}
                </span>
                {encounter.secondary_type && TYPE_STYLES[encounter.secondary_type] && (
                  <span
                    className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase border ${TYPE_STYLES[encounter.secondary_type].bg} ${TYPE_STYLES[encounter.secondary_type].text} ${TYPE_STYLES[encounter.secondary_type].border}`}
                  >
                    {TYPE_STYLES[encounter.secondary_type].label}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 font-mono-num text-[11px] font-bold">
                <span className="text-amber-300">CP {Number(encounter.cp || 0).toLocaleString()}</span>
                <span className="text-slate-500">·</span>
                <span className="text-slate-200">Lv.{encounter.level}</span>
                <span className="text-slate-500">·</span>
                <span className={difficultyMeta.colorClass}>{difficultyMeta.pct}% Catch</span>
              </div>
            </div>
          </div>
        )}

        {/* LIVE CALLOUT TOAST (In-flow directly below Wild Pokémon card — ZERO overlap!) */}
        {calloutText && !caughtRecord && (
          <div className="w-full flex justify-center">
            <div className="px-3.5 py-1 rounded-full bg-slate-950/92 border border-amber-300/80 text-xs font-black uppercase tracking-wider text-amber-200 shadow-[0_0_20px_rgba(251,191,36,0.35)]">
              {calloutText}
            </div>
          </div>
        )}
      </header>

      {/* DIRECTIONAL OFF-SCREEN EDGE GUIDANCE ARROWS */}
      {encounter && !caughtRecord && !isTargetInView && (
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => setHeadingDeg(encounter.bearingDeg)}
          className={`absolute top-1/2 -translate-y-1/2 z-25 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-slate-950/90 border-2 border-cyan-300/80 text-xs font-black text-cyan-100 shadow-[0_0_24px_rgba(34,211,238,0.45)] animate-pulse cursor-pointer ${
            angularOffsetDeg < 0 ? 'left-4 sm:left-6' : 'right-4 sm:right-6'
          }`}
        >
          {angularOffsetDeg < 0 && <ChevronLeft className="w-4 h-4 text-cyan-300" />}
          <span>
            {encounter.display_name} • {encounter.distanceMeters}m
          </span>
          {angularOffsetDeg >= 0 && <ChevronRight className="w-4 h-4 text-cyan-300" />}
        </button>
      )}

      {/* LEFT HUD COLUMN: TARGET CARD + LIVE AR RADAR */}
      {!caughtRecord && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute left-4 sm:left-6 bottom-4 z-20 hidden md:flex flex-col gap-2.5"
        >
          {encounter && (
            <div className="w-[238px] sm:w-[258px] rounded-2xl bg-[#081222]/85 backdrop-blur-md border border-cyan-300/55 p-3 shadow-xl space-y-1.5 text-xs">
              <div className="flex items-center justify-between gap-1.5 border-b border-cyan-400/25 pb-1.5">
                <span className="font-display font-black uppercase text-white truncate">
                  {encounter.display_name} #{String(encounter.species_id).padStart(3, '0')}
                </span>
                {encounter.rarityMeta && (
                  <span
                    className={`px-1.5 py-0.5 rounded text-[8px] font-black uppercase border ${encounter.rarityMeta.badgeClass}`}
                  >
                    {encounter.rarityMeta.label}
                  </span>
                )}
              </div>
              <div className="flex items-center justify-between">
                <span className="font-mono-num font-bold text-amber-300">
                  CP {encounter.cp.toLocaleString()} • Lv.{encounter.level}
                </span>
                <span
                  className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase border ${primaryTypeStyle.bg} ${primaryTypeStyle.text} ${primaryTypeStyle.border}`}
                >
                  {primaryTypeStyle.label}
                </span>
              </div>
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-400">Catch Rate:</span>
                <span className={`font-mono-num font-black ${difficultyMeta.colorClass}`}>
                  {difficultyMeta.label} • {difficultyMeta.pct}%
                </span>
              </div>
              {activeBerryId && (
                <div className="text-[10px] font-black text-pink-200">
                  ✦ {CATCH_BERRIES.find((b) => b.id === activeBerryId)?.name} Active
                </div>
              )}
            </div>
          )}

          <ARNearbyRadarHud
            spawns={nearbySpawns}
            activeSpawnUid={encounter?.encounterUid || null}
            headingDeg={headingDeg}
            gpsStatus={gpsStatus}
            coords={coords}
            onSelectSpawn={handleSelectRadarSpawn}
            onSimulateWalk={handleSimulateWalk}
            onRefreshSpawns={() => refreshSpawnsAt(coords.lat, coords.lng, true)}
          />
        </div>
      )}

      {/* BOTTOM CONTROLS: SWIPE-TO-THROW LAUNCHER + 5-SLOT INVENTORY */}
      {!caughtRecord && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute bottom-[max(0.75rem,env(safe-area-inset-bottom))] inset-x-2.5 sm:inset-x-6 z-20 flex flex-col lg:flex-row items-center lg:items-end justify-between gap-2.5 sm:gap-3 pointer-events-none"
        >
          <div className="hidden lg:block w-[260px]" />

          {/* Center Real Manual Grab-Spin-Throw Launcher (touch-action: none) */}
          <div className="flex flex-col items-center gap-2 pointer-events-auto">
            <div
              data-testid="catch-throw-hint"
              className="text-[10px] font-black uppercase tracking-[0.18em] text-cyan-200 drop-shadow"
            >
              {phase === 'shaking'
                ? `SHAKING... (${shakeStep}/3)`
                : !isTargetInView && encounter
                  ? `PAN TOWARD ${safeUpper(encounter.display_name || encounter.name, 'POKÉMON')} (${encounter.cardinal || 'N'})`
                  : grabState.grabbing && Math.abs(grabState.spinCharge) >= CURVEBALL_SPIN_THRESHOLD
                    ? '✦ CURVEBALL CHARGED! RELEASE TO THROW ✦'
                    : grabState.grabbing && dragDeltaY > 14
                      ? `POWER ${Math.round((dragDeltaY / 160) * 100)}% — RELEASE TO THROW`
                      : 'DRAG & THROW · SPIN FOR CURVEBALL'}
            </div>

            <div className="flex items-center gap-3 sm:gap-4">
              {/* Mobile Walk +35m button (Left of Poké Ball, thumb-reachable) */}
              <button
                type="button"
                data-testid="mobile-catch-walk-btn"
                disabled={phase !== 'aiming'}
                onClick={() => {
                  playSfx('sfx-ui-select');
                  handleSimulateWalk();
                }}
                className="md:hidden inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-slate-950/88 border border-emerald-400/55 text-[11px] font-black text-emerald-200 shadow-lg active:scale-95 cursor-pointer disabled:opacity-45"
              >
                <Footprints className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                <span>Walk +35m</span>
              </button>

              <button
                type="button"
                disabled={phase !== 'aiming'}
                onClick={handleQuickBerryKey}
                className="hidden md:flex flex-col items-center gap-1 group cursor-pointer disabled:opacity-50"
              >
                <div className="flex items-center gap-1.5">
                  <kbd className="px-1.5 py-0.5 rounded bg-slate-950/85 border border-slate-600 text-[10px] font-mono-num font-bold text-slate-200">
                    Q
                  </kbd>
                  <BerryMiniIcon berryId="razz-berry" className="w-10 h-10 text-lg group-hover:scale-105 transition-transform" />
                </div>
                <span className="text-[10px] font-bold text-slate-200 drop-shadow">
                  Razz ({inventory['razz-berry'] || 0})
                </span>
              </button>

              <button
                type="button"
                data-testid="catch-ball-launcher"
                disabled={phase !== 'aiming'}
                onPointerDown={handleLauncherPointerDown}
                onPointerMove={handleLauncherPointerMove}
                onPointerUp={handleLauncherPointerUp}
                onPointerCancel={() => {
                  throwDragRef.current = null;
                  setDragDeltaY(0);
                  setGrabState({ grabbing: false, offsetX: 0, offsetY: 0, spinCharge: 0 });
                }}
                aria-label={`Drag and throw ${currentBall.name}`}
                style={{
                  touchAction: 'none',
                  transform: grabState.grabbing
                    ? `translate3d(${(grabState.offsetX * 55).toFixed(1)}px, ${(-grabState.offsetY * 65).toFixed(1)}px, 0) scale(1.08)`
                    : undefined,
                }}
                className={`relative w-[68px] h-[68px] sm:w-[74px] sm:h-[74px] rounded-full bg-slate-950/80 border-2 flex items-center justify-center transition-shadow cursor-grab active:cursor-grabbing disabled:opacity-45 ${
                  grabState.grabbing && Math.abs(grabState.spinCharge) >= CURVEBALL_SPIN_THRESHOLD
                    ? 'border-amber-300 shadow-[0_0_28px_rgba(250,204,21,0.75)] ring-4 ring-amber-300/30'
                    : 'border-cyan-300/85 shadow-[0_0_22px_rgba(34,211,238,0.42)]'
                }`}
              >
                {grabState.grabbing && Math.abs(grabState.spinCharge) >= CURVEBALL_SPIN_THRESHOLD && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute -inset-2 rounded-full border-2 border-dashed border-amber-300/85 animate-spin"
                  />
                )}
                <PokeballMiniIcon
                  ballId={selectedBallId}
                  className={`w-12 h-12 sm:w-14 sm:h-14 ${
                    grabState.grabbing && Math.abs(grabState.spinCharge) >= CURVEBALL_SPIN_THRESHOLD
                      ? 'animate-spin'
                      : ''
                  }`}
                />
              </button>

              <button
                type="button"
                disabled={phase !== 'aiming'}
                onClick={handleCycleBall}
                className="hidden md:flex flex-col items-center gap-1 group cursor-pointer disabled:opacity-50"
              >
                <div className="flex items-center gap-1.5">
                  <div className="w-10 h-10 rounded-full bg-slate-950/80 border border-slate-600 flex items-center justify-center group-hover:border-cyan-300 transition-colors">
                    <PokeballMiniIcon
                      ballId={
                        CATCH_BALLS[
                          (CATCH_BALLS.findIndex((b) => b.id === selectedBallId) + 1) %
                            CATCH_BALLS.length
                        ].id
                      }
                      className="w-7 h-7"
                    />
                  </div>
                  <kbd className="px-1.5 py-0.5 rounded bg-slate-950/85 border border-slate-600 text-[10px] font-mono-num font-bold text-slate-200">
                    E
                  </kbd>
                </div>
                <span className="text-[10px] font-bold text-slate-200 drop-shadow">
                  Next Ball
                </span>
              </button>

              {/* Mobile Rescan button (Right of Poké Ball, thumb-reachable) */}
              <button
                type="button"
                data-testid="mobile-catch-rescan-btn"
                disabled={phase !== 'aiming'}
                onClick={() => {
                  playSfx('sfx-ui-select');
                  refreshSpawnsAt(coords.lat, coords.lng, true);
                }}
                className="md:hidden inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-slate-950/88 border border-cyan-400/55 text-[11px] font-black text-cyan-200 shadow-lg active:scale-95 cursor-pointer disabled:opacity-45"
              >
                <RefreshCw className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
                <span>Rescan</span>
              </button>
            </div>

            {totalBallsCount <= 0 && (
              <button
                type="button"
                onClick={restockFreeBalls}
                className="px-3.5 py-1.5 rounded-full bg-emerald-500 text-slate-950 text-xs font-black uppercase tracking-wider shadow-lg cursor-pointer"
              >
                Out of Balls · Tap to Restock +25
              </button>
            )}
          </div>

          {/* Bottom-Right Quick Item Pouch + Bag Trigger (Single clean row, no duplicates) */}
          <div className="pointer-events-auto rounded-2xl bg-[#0A1424]/92 border border-cyan-400/40 p-1.5 sm:p-2 flex items-center gap-1.5 shadow-2xl">
            {CATCH_BALLS.slice(0, 3).map((ball) => {
              const isSelected = selectedBallId === ball.id;
              const qty = inventory[ball.id] || 0;
              return (
                <button
                  key={ball.id}
                  type="button"
                  onClick={() => setSelectedBallId(ball.id)}
                  title={`${ball.name} (${ball.rateLabel || `${ball.multiplier}×`})`}
                  className={`relative w-12 h-14 rounded-xl border flex flex-col items-center justify-center gap-0.5 transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-cyan-500/20 border-cyan-300 shadow-[0_0_16px_rgba(34,211,238,0.35)]'
                      : 'bg-slate-900/85 border-slate-700/80 hover:border-slate-500'
                  }`}
                >
                  <PokeballMiniIcon ballId={ball.id} className="w-7 h-7" />
                  <span className="font-mono-num text-[9px] font-black text-slate-200">
                    {isSelected ? `Active • ${qty}` : qty}
                  </span>
                </button>
              );
            })}

            {CATCH_BERRIES.slice(0, 2).map((berry) => {
              const isActive = activeBerryId === berry.id;
              const qty = inventory[berry.id] || 0;
              return (
                <button
                  key={berry.id}
                  type="button"
                  onClick={() => handleUseBerry(berry.id)}
                  title={`${berry.name} — ${berry.effect}`}
                  className={`relative w-12 h-14 rounded-xl border flex flex-col items-center justify-center gap-0.5 transition-all cursor-pointer ${
                    isActive
                      ? 'bg-pink-500/25 border-pink-300 shadow-[0_0_16px_rgba(244,114,182,0.35)]'
                      : 'bg-slate-900/85 border-slate-700/80 hover:border-pink-400/60'
                  }`}
                >
                  <BerryMiniIcon berryId={berry.id} className="w-7 h-7" />
                  <span className="font-mono-num text-[9px] font-black text-slate-200">{qty}</span>
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => {
                playSfx('sfx-ui-select');
                setBagOpen(true);
              }}
              title="Open Trainer Bag (All Poké Balls & Berries)"
              className="relative w-12 h-14 rounded-xl border border-amber-300/65 bg-gradient-to-b from-amber-400/20 to-pink-500/20 hover:from-amber-400/30 hover:to-pink-500/30 flex flex-col items-center justify-center gap-0.5 transition-all active:scale-[0.96] cursor-pointer"
            >
              <Backpack className="w-5 h-5 text-amber-200" />
              <span className="font-mono-num text-[9px] font-black text-amber-100">Bag</span>
            </button>
          </div>
        </div>
      )}

      {/* MOBILE NEARBY AR RADAR BOTTOM SHEET */}
      {mobileRadarOpen && !caughtRecord && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Nearby AR Radar"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => setMobileRadarOpen(false)}
          className="md:hidden fixed inset-0 z-50 flex items-end justify-center bg-slate-950/75 backdrop-blur-sm p-3 pb-[calc(1rem+env(safe-area-inset-bottom))]"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm space-y-2"
          >
            <div className="flex items-center justify-between px-1">
              <span className="text-xs font-black uppercase tracking-wider text-cyan-200 inline-flex items-center gap-1.5">
                <Radar className="w-4 h-4 text-cyan-300" />
                Nearby Pokémon ({nearbySpawns.length})
              </span>
              <button
                type="button"
                onClick={() => setMobileRadarOpen(false)}
                aria-label="Close radar"
                className="w-8 h-8 rounded-xl bg-slate-900 border border-white/15 text-slate-200 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <ARNearbyRadarHud
              spawns={nearbySpawns}
              activeSpawnUid={encounter?.encounterUid || null}
              headingDeg={headingDeg}
              gpsStatus={gpsStatus}
              coords={coords}
              onSelectSpawn={(sp) => {
                handleSelectRadarSpawn(sp);
                setMobileRadarOpen(false);
              }}
              onSimulateWalk={handleSimulateWalk}
              onRefreshSpawns={() => refreshSpawnsAt(coords.lat, coords.lng, true)}
            />
          </div>
        </div>
      )}

      {/* ADORABLE ITEMS-ONLY TRAINER BAG MODAL (z-50) */}
      <CatchTrainerBagModal
        open={bagOpen}
        onClose={() => setBagOpen(false)}
        inventory={inventory}
        selectedBallId={selectedBallId}
        activeBerryId={activeBerryId}
        inActiveEncounter={Boolean(encounter && !caughtRecord && phase === 'aiming')}
        onSelectBall={(ballId) => setSelectedBallId(ballId)}
        onUseBerry={(berryId) => handleUseBerry(berryId)}
        onRestockItems={restockFreeBalls}
        onVisitMyPokemon={() => onNavigate?.('squad')}
      />

      {/* DISCOVERY / EXPLORATION TOAST */}
      {world.toast && !caughtRecord && (
        <div className="pointer-events-none fixed bottom-24 right-5 z-[60] max-w-xs rounded-2xl bg-[#0B162C]/95 border border-amber-400/70 px-4 py-2.5 shadow-2xl backdrop-blur-md">
          <div className="text-xs font-black text-amber-200">{world.toast.title}</div>
          {world.toast.subtitle && (
            <div className="text-[11px] text-slate-300 mt-0.5">{world.toast.subtitle}</div>
          )}
        </div>
      )}

      {/* GOTCHA! CAPTURE CELEBRATION MODAL */}
      <CatchGotchaModal
        caughtRecord={caughtRecord}
        throwResult={lastThrowResult}
        rewards={lastRewards}
        trainerLevel={trainerLevel}
        ballName={currentBall.name}
        movedToMyPokemon={movedCaughtToMyPokemon}
        movingToMyPokemon={movingCaughtToMyPokemon}
        duplicateNotice={catchDuplicateNotice}
        onDismissDuplicateNotice={() => setCatchDuplicateNotice(null)}
        addedToSquad={addedCaughtToSquad}
        squadFull={activeSquad.length >= ACTIVE_SQUAD_LIMIT}
        onMoveToMyPokemon={handleMoveCaughtToMyPokemon}
        onViewInPokedex={() => {
          if (caughtRecord) onNavigate?.('detail', caughtRecord.species_id || caughtRecord.pokemon_id);
        }}
        onContinueExpedition={handleContinueAfterCatch}
        onAddToSquad={async () => {
          if (!caughtRecord || addedCaughtToSquad || activeSquad.length >= ACTIVE_SQUAD_LIMIT) return;
          let targetId = storedCaughtEntryId;
          if (!targetId) {
            const moved = await handleMoveCaughtToMyPokemon();
            targetId = moved?.id || null;
          }
          if (!targetId) return;
          const ok = await addToSquad(targetId);
          if (ok) {
            playSfx('sfx-role-lock');
            setAddedCaughtToSquad(true);
          }
        }}
        onSendToLab={() => {
          if (!caughtRecord) return;
          setPendingFusionHeadId(caughtRecord.species_id || caughtRecord.pokemon_id);
          onNavigate?.('fusion');
        }}
      />
    </main>
  );
}
