import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  ARENA_TERRAIN_ZONES,
  worldToMinimapPercent,
} from '../../arena2d/arena2dConfig.js';
import { getArena3DQualityConfig } from '../../arena2d/arena3dSettings.js';
import { prefersReducedMotionSafe } from '../battle/animations/typeEffectConfig.js';
import { Arena3DCameraController } from '../../three/arena3d/Arena3DCameraController.js';
import { Arena3DCombatEffects } from '../../three/arena3d/Arena3DCombatEffects.js';
import { world2DTo3D } from '../../three/arena3d/Arena3DCoordinateMap.js';
import { buildArena3DEnvironment } from '../../three/arena3d/Arena3DEnvironment.js';
import { Arena3DFighterRig } from '../../three/arena3d/Arena3DPokemonManager.js';
import { createArenaRenderChain } from '../../lib/renderChain.ts';
import { disposeThreeHierarchy } from '../../three/materialHelpers.js';
import Arena3DFinisherOverlay from '../Arena3DFinisherOverlay.tsx';

function getPopupToneClasses(tone) {
  if (tone === 'crit') return 'text-amber-300 border-amber-400/70 bg-amber-950/90 text-sm scale-110';
  if (tone === 'super') return 'text-orange-200 border-orange-400/70 bg-orange-950/90';
  if (tone === 'guard') return 'text-cyan-200 border-cyan-400/70 bg-cyan-950/90';
  if (tone === 'heal') return 'text-emerald-200 border-emerald-400/70 bg-emerald-950/90';
  if (tone === 'ult') return 'text-sky-200 border-sky-400/70 bg-sky-950/90 text-[10px]';
  if (tone === 'faint') return 'text-rose-200 border-rose-500/80 bg-rose-950/95 text-sm';
  if (tone === 'status') return 'text-fuchsia-200 border-fuchsia-400/70 bg-fuchsia-950/90';
  return 'text-white border-white/25 bg-slate-950/85';
}

export default function Arena3DBattlefield({
  fighterA = null,
  fighterB = null,
  environment = null,
  projectiles = [],
  effects = [],
  popups = [],
  cameraShakeMs = 0,
  cameraShakeIntensity = 0,
  weather = null,
  quality = 'medium',
  cameraMode = 'broadcast',
  environmentEffectsEnabled = true,
  phase = 'battle',
  winnerSide = null,
  comboCount = 0,
  matchLabel = 'ARENA 3D',
  roundNumber = 1,
  finisher = null,
  onSkipFinisher = null,
  showMinimap = true,
  pressedKeys = null,
  onFieldClick = null,
  onAssetCoverageChange = null,
}) {
  const mountRef = useRef(null);
  const engineRef = useRef(null);
  const [webglStatus, setWebglStatus] = useState('initializing'); // 'initializing' | 'ready' | 'fallback'
  const [projectedPopups, setProjectedPopups] = useState([]);
  const [coverageState, setCoverageState] = useState({ A: null, B: null });

  const latestRef = useRef({
    fighterA,
    fighterB,
    environment,
    projectiles,
    effects,
    popups,
    cameraShakeMs,
    cameraShakeIntensity,
    weather,
    quality,
    cameraMode,
    environmentEffectsEnabled,
    phase,
    winnerSide,
    matchLabel,
    roundNumber,
    finisher,
    onAssetCoverageChange,
  });

  latestRef.current = {
    fighterA,
    fighterB,
    environment,
    projectiles,
    effects,
    popups,
    cameraShakeMs,
    cameraShakeIntensity,
    weather,
    quality,
    cameraMode,
    environmentEffectsEnabled,
    phase,
    winnerSide,
    matchLabel,
    roundNumber,
    finisher,
    onAssetCoverageChange,
  };

  // Initialize Three.js WebGL stage once on mount (Browser only)
  useEffect(() => {
    const container = mountRef.current;
    if (!container || typeof window === 'undefined') return undefined;

    // Enable Three.js internal asset cache so textures & GLB buffers reuse cached copies
    if (THREE.Cache) {
      THREE.Cache.enabled = true;
    }

    const qualityCfg = getArena3DQualityConfig(latestRef.current.quality);
    const width = Math.max(320, container.clientWidth || 960);
    const height = Math.max(260, container.clientHeight || 520);

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: qualityCfg.antialias,
        alpha: false,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglStatus('fallback');
      return undefined;
    }

    const isMobileViewport = window.innerWidth < 768;
    const cappedDpr = Math.min(
      window.devicePixelRatio || 1,
      isMobileViewport
        ? 1.5
        : qualityCfg.key === 'ultra'
          ? 2
          : Math.min(1.5, qualityCfg.maxPixelRatio || 1.5)
    );
    renderer.setPixelRatio(cappedDpr);
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = qualityCfg.toneMappingExposure;
    renderer.shadowMap.enabled = Boolean(qualityCfg.shadows) && !isMobileViewport;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.touchAction = 'none';
    renderer.domElement.style.display = 'block';

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const cameraCtrl = new Arena3DCameraController(width / height);
    const combatVfx = new Arena3DCombatEffects(scene, qualityCfg);
    const renderChain = createArenaRenderChain({
      renderer,
      scene,
      camera: cameraCtrl.camera,
      width,
      height,
      qualityCfg,
    });
    const rigA = new Arena3DFighterRig('A');
    const rigB = new Arena3DFighterRig('B');
    scene.add(rigA.root, rigB.root);

    let pmremGen = null;
    let envRenderTarget = null;
    import('three/examples/jsm/environments/RoomEnvironment.js')
      .then((mod) => {
        if (!engineRef.current || engineRef.current.disposed) return;
        pmremGen = new THREE.PMREMGenerator(renderer);
        envRenderTarget = pmremGen.fromScene(new mod.RoomEnvironment(), 0.04);
        scene.environment = envRenderTarget.texture;
        scene.environmentIntensity = 0.26;
      })
      .catch(() => {});

    let currentEnvKey = null;
    let envInstance = buildArena3DEnvironment(
      scene,
      latestRef.current.environment || 'grass',
      qualityCfg
    );
    currentEnvKey = `${envInstance.envKey}:${qualityCfg.key}`;

    const handleCoverage = (side, info) => {
      setCoverageState((prev) => {
        const next = { ...prev, [side]: info };
        latestRef.current.onAssetCoverageChange?.(next);
        return next;
      });
    };

    const prevPosA = { x: null, y: null };
    const prevPosB = { x: null, y: null };
    let rafId = 0;
    let lastTime = performance.now();
    const startTime = lastTime;
    const reducedMotion = prefersReducedMotionSafe();

    const engineState = {
      disposed: false,
      renderer,
      scene,
      cameraCtrl,
      combatVfx,
      rigA,
      rigB,
      rebuildEnv(envObj, qCfg) {
        envInstance?.dispose?.();
        disposeThreeHierarchy(envInstance?.root);
        envInstance = buildArena3DEnvironment(scene, envObj || 'grass', qCfg);
        currentEnvKey = `${envInstance.envKey}:${qCfg.key}`;
      },
      applyQuality(qKey) {
        const qCfg = getArena3DQualityConfig(qKey);
        const nextDpr = Math.min(
          window.devicePixelRatio || 1,
          qCfg.key === 'ultra' ? 2 : Math.min(1.5, qCfg.maxPixelRatio || 1.5)
        );
        renderer.setPixelRatio(nextDpr);
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = qCfg.toneMappingExposure;
        renderer.shadowMap.enabled = Boolean(qCfg.shadows);
        renderChain.setQuality(qCfg);
        combatVfx.setQuality(qCfg);
        this.rebuildEnv(latestRef.current.environment || 'grass', qCfg);
      },
    };
    engineRef.current = engineState;
    setWebglStatus('ready');

    let popupSyncCounter = 0;
    // Hoisted scratch Vector3 outside RAF loop to avoid per-frame GC allocations
    const popupScratchVec = new THREE.Vector3();
    let tabHidden = typeof document !== 'undefined' ? Boolean(document.hidden) : false;

    const animate = (now) => {
      if (engineState.disposed || tabHidden) {
        rafId = 0;
        return;
      }
      rafId = window.requestAnimationFrame(animate);
      const rawDtSec = Math.min(0.05, Math.max(0.004, (now - lastTime) / 1000));
      const elapsedSec = (now - startTime) / 1000;
      lastTime = now;

      const cur = latestRef.current;
      const activeFinisher =
        cur.finisher && cur.finisher.phase && cur.finisher.phase !== 'none' && !cur.finisher.completed
          ? cur.finisher
          : null;
      const worldTimeScale = activeFinisher ? Math.max(0.01, activeFinisher.timeScale ?? 1) : 1;
      const worldDtSec = rawDtSec * worldTimeScale;

      const qCfg = getArena3DQualityConfig(cur.quality);
      const desiredEnvKey = `${cur.environment?.key === 'random' ? 'grass' : cur.environment?.key || 'grass'}:${qCfg.key}`;
      if (desiredEnvKey !== currentEnvKey) {
        engineState.rebuildEnv(cur.environment || 'grass', qCfg);
      }

      // Sync loaded Pokémon GLBs whenever active fighter changes
      if (cur.fighterA) rigA.syncSpecies(cur.fighterA, handleCoverage);
      if (cur.fighterB) rigB.syncSpecies(cur.fighterB, handleCoverage);

      // Camera choreography always uses unscaled rawDtSec so dolly/orbit stays silky 60 FPS in slow-mo
      const clashShake = combatVfx.getClashCameraShake();
      const effectiveShakeMs = Math.max(cur.cameraShakeMs || 0, clashShake.shakeMs || 0);
      const effectiveShakeIntensity = Math.max(
        cur.cameraShakeIntensity || 0,
        clashShake.shakeIntensity || 0
      );

      cameraCtrl.update({
        fighterA: cur.fighterA,
        fighterB: cur.fighterB,
        cameraMode: cur.cameraMode,
        cameraCue: combatVfx.getCameraCue(),
        shakeMs: effectiveShakeMs,
        shakeIntensity: effectiveShakeIntensity,
        phase: cur.phase,
        winnerSide: cur.winnerSide,
        finisher: activeFinisher,
        dtSec: rawDtSec,
        elapsedSec,
      });

      const posA = cur.fighterA?.position || { x: 240, y: 290 };
      const posB = cur.fighterB?.position || { x: 760, y: 290 };
      const movingA =
        prevPosA.x != null && Math.hypot(posA.x - prevPosA.x, posA.y - prevPosA.y) > 0.4;
      const movingB =
        prevPosB.x != null && Math.hypot(posB.x - prevPosB.x, posB.y - prevPosB.y) > 0.4;
      prevPosA.x = posA.x;
      prevPosA.y = posA.y;
      prevPosB.x = posB.x;
      prevPosB.y = posB.y;

      // World fighter animations & combat particles scale cleanly by worldDtSec = rawDtSec * timeScale
      rigA.update({
        unit: cur.fighterA,
        opponentUnit: cur.fighterB,
        worldPos: world2DTo3D(posA.x, posA.y, 0),
        dtSec: worldDtSec,
        elapsedSec,
        isMoving: movingA,
        reducedMotion,
        cameraQuaternion: cameraCtrl.camera.quaternion,
        finisher: activeFinisher,
      });
      rigB.update({
        unit: cur.fighterB,
        opponentUnit: cur.fighterA,
        worldPos: world2DTo3D(posB.x, posB.y, 0),
        dtSec: worldDtSec,
        elapsedSec,
        isMoving: movingB,
        reducedMotion,
        cameraQuaternion: cameraCtrl.camera.quaternion,
        finisher: activeFinisher,
      });

      envInstance?.update?.(
        elapsedSec,
        worldDtSec,
        Boolean(cur.environmentEffectsEnabled && !reducedMotion),
        {
          fighterA: cur.fighterA,
          fighterB: cur.fighterB,
          matchLabel: cur.matchLabel,
          roundNumber: cur.roundNumber,
          finisher: activeFinisher,
          cameraPosition: cameraCtrl.camera.position,
        }
      );

      combatVfx.sync({
        projectiles: cur.projectiles,
        effects: cur.effects,
        fighterA: cur.fighterA,
        fighterB: cur.fighterB,
        midHeightA: rigA.getMidHeight(),
        midHeightB: rigB.getMidHeight(),
        elapsedSec,
        dtSec: worldDtSec,
      });

      renderChain.render();

      // Throttle React state sync for 3D->2D floating combat popups (~20Hz)
      popupSyncCounter += 1;
      if (popupSyncCounter % 3 === 0) {
        const avgPopupY = Math.max(
          1.25,
          ((rigA.getHeadHeight() + rigB.getHeadHeight()) / 2) + 0.35
        );
        const list = (cur.popups || []).slice(0, 8).map((p) => {
          const distA = cur.fighterA?.position
            ? Math.hypot((p.x || 0) - cur.fighterA.position.x, (p.y || 0) - cur.fighterA.position.y)
            : 999;
          const distB = cur.fighterB?.position
            ? Math.hypot((p.x || 0) - cur.fighterB.position.x, (p.y || 0) - cur.fighterB.position.y)
            : 999;
          const anchorHead =
            distA < 90
              ? rigA.getHeadHeight() + 0.35
              : distB < 90
                ? rigB.getHeadHeight() + 0.35
                : avgPopupY;
          const p3 = world2DTo3D(p.x, p.y, Math.max(1.15, anchorHead));
          popupScratchVec.set(p3.x, p3.y, p3.z).project(cameraCtrl.camera);
          return {
            id: p.id,
            text: p.text,
            tone: p.tone,
            leftPct: Math.max(8, Math.min(92, (popupScratchVec.x * 0.5 + 0.5) * 100)),
            topPct: Math.max(10, Math.min(82, (-popupScratchVec.y * 0.5 + 0.5) * 100)),
          };
        });
        setProjectedPopups(list);
      }
    };
    if (!tabHidden) {
      rafId = window.requestAnimationFrame(animate);
    }

    const handleVisibilityChange = () => {
      if (engineState.disposed) return;
      tabHidden = Boolean(document.hidden);
      if (tabHidden) {
        if (rafId) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
        }
      } else if (!rafId) {
        lastTime = performance.now();
        rafId = window.requestAnimationFrame(animate);
      }
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver((entries) => {
            const rect = entries?.[0]?.contentRect;
            if (!rect || !rect.width || !rect.height) return;
            cameraCtrl.resize(rect.width, rect.height);
            renderChain.resize(rect.width, rect.height);
          })
        : null;
    resizeObserver?.observe(container);

    return () => {
      engineState.disposed = true;
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
      if (rafId) window.cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
      renderChain.dispose();
      envInstance?.dispose?.();
      combatVfx.dispose();
      disposeThreeHierarchy(scene);
      envRenderTarget?.dispose?.();
      pmremGen?.dispose?.();
      renderer.dispose();
      engineRef.current = null;
    };
  }, []);

  // Re-configure renderer quality immediately when user changes preset
  useEffect(() => {
    engineRef.current?.applyQuality?.(quality);
  }, [quality]);

  const handleCanvasClick = (event) => {
    if (!onFieldClick || !mountRef.current || !engineRef.current?.cameraCtrl) return;
    const rect = mountRef.current.getBoundingClientRect();
    const mapped = engineRef.current.cameraCtrl.screenToArena2D(event.clientX, event.clientY, rect);
    if (mapped) onFieldClick(mapped);
  };

  const posA = worldToMinimapPercent(fighterA?.position || { x: 245, y: 315 });
  const posB = worldToMinimapPercent(fighterB?.position || { x: 755, y: 265 });

  const isFinisherActive = Boolean(
    finisher && finisher.phase && finisher.phase !== 'none' && !finisher.completed
  );

  return (
    <div
      data-testid="arena-3d-battlefield"
      className="relative w-full h-[36dvh] min-h-[210px] sm:h-[460px] lg:h-[530px] rounded-2xl sm:rounded-3xl overflow-hidden border border-cyan-400/35 bg-[#050a14] shadow-[0_0_40px_rgba(6,182,212,0.18)] select-none"
    >
      {/* Live WebGL 3D Stadium Canvas */}
      <div
        ref={mountRef}
        onClick={isFinisherActive ? undefined : handleCanvasClick}
        className={`w-full h-full ${isFinisherActive ? 'cursor-default' : 'cursor-crosshair'}`}
        aria-label="Pokémon 3D Arena Stadium"
      />

      {/* Graceful fallback surface when running in Node/non-WebGL context */}
      {webglStatus === 'fallback' && (
        <div
          className="absolute inset-0 flex flex-col items-center justify-center text-center px-6 pointer-events-none"
          style={{
            background: `radial-gradient(circle at center, ${environment?.bgGradStart || '#184f2b'} 0%, #050a14 80%)`,
          }}
        >
          <span className="text-xs font-black uppercase tracking-widest text-amber-300">
            WebGL Fallback Surface
          </span>
          <p className="text-xs text-slate-300 mt-1 max-w-sm">
            {fighterA?.displayName || 'Player'} vs {fighterB?.displayName || 'Opponent'}
          </p>
        </div>
      )}

      {/* 3D->2D Projected Combat Damage, Crit & Protect Popups (faded cleanly during KO finisher) */}
      <div
        className={`absolute inset-0 pointer-events-none overflow-hidden z-20 transition-opacity duration-300 ${
          isFinisherActive ? 'opacity-0' : 'opacity-100'
        }`}
      >
        {projectedPopups.map((p) => (
          <div
            key={p.id}
            style={{ left: `${p.leftPct}%`, top: `${p.topPct}%` }}
            className={`absolute -translate-x-1/2 -translate-y-1/2 px-2 py-0.5 rounded-lg border font-display text-xs font-black tracking-wide shadow-lg whitespace-nowrap ${getPopupToneClasses(
              p.tone
            )}`}
          >
            {p.text}
          </div>
        ))}
      </div>

      {/* Bottom-Left Stadium Overlay: Translucent WASD Pad + Circular Tactical Radar + Combo */}
      <div
        className={`absolute bottom-3 left-3 z-20 flex items-end gap-2.5 pointer-events-none transition-opacity duration-300 ${
          isFinisherActive ? 'opacity-0' : 'opacity-100'
        }`}
      >
        {showMinimap && (
          <div
            className="relative w-24 h-24 sm:w-28 sm:h-28 rounded-full bg-slate-950/75 border-2 border-cyan-400/50 backdrop-blur-md shadow-[0_0_24px_rgba(34,211,238,0.22)] overflow-hidden"
            title="Arena Tactical Radar"
          >
            <div className="absolute inset-3 rounded-full border border-cyan-400/20" />
            <div className="absolute inset-x-0 top-1/2 h-px bg-cyan-400/20" />
            <div className="absolute inset-y-0 left-1/2 w-px bg-cyan-400/20" />

            {ARENA_TERRAIN_ZONES.map((z) => {
              const p = worldToMinimapPercent({ x: z.x, y: z.y });
              return (
                <span
                  key={z.id}
                  style={{ left: `${p.leftPct}%`, top: `${p.topPct}%` }}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full ${
                    z.type === 'stone_outcrop'
                      ? 'w-2.5 h-2.5 bg-slate-400/90 border border-slate-200/70'
                      : 'w-4 h-2.5 bg-emerald-400/45'
                  }`}
                />
              );
            })}

            <span
              style={{ left: `${posA.leftPct}%`, top: `${posA.topPct}%` }}
              className="absolute -translate-x-1/2 -translate-y-1/2 w-3 h-3 rounded-full bg-sky-400 border-2 border-white shadow-[0_0_8px_#38bdf8]"
            />
            <span
              style={{ left: `${posB.leftPct}%`, top: `${posB.topPct}%` }}
              className="absolute -translate-x-1/2 -translate-y-1/2 w-3 h-3 rounded-full bg-rose-500 border-2 border-white shadow-[0_0_8px_#f43f5e]"
            />
          </div>
        )}

        <div className="hidden sm:flex flex-col gap-1.5">
          {comboCount >= 2 && (
            <div className="px-2.5 py-0.5 rounded-lg bg-slate-950/80 border border-cyan-400/50 text-left backdrop-blur-sm">
              <div className="text-[9px] font-black uppercase tracking-widest text-cyan-300">
                COMBO
              </div>
              <div className="font-display text-lg leading-none font-black text-white">
                {comboCount}x
              </div>
            </div>
          )}

          {/* Compact Visual WASD Keycap Indicator */}
          <div className="grid grid-cols-3 gap-0.5 w-[74px] bg-slate-950/65 border border-white/15 rounded-xl p-1 backdrop-blur-sm">
            <span />
            <span
              className={`h-5 rounded text-[10px] font-black flex items-center justify-center border ${
                pressedKeys?.has?.('w')
                  ? 'bg-emerald-400 text-slate-950 border-white'
                  : 'bg-white/10 text-slate-200 border-white/20'
              }`}
            >
              W
            </span>
            <span />
            {['a', 's', 'd'].map((k) => (
              <span
                key={k}
                className={`h-5 rounded text-[10px] font-black flex items-center justify-center border ${
                  pressedKeys?.has?.(k)
                    ? 'bg-emerald-400 text-slate-950 border-white'
                    : 'bg-white/10 text-slate-200 border-white/20'
                }`}
              >
                {k.toUpperCase()}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Cinema Letterbox, Final Hit Badge, K.O.! Stamp, Winner Spotlight Banner & Exit Fade */}
      {isFinisherActive && (
        <Arena3DFinisherOverlay
          phase={finisher.phase}
          cinematicMode={finisher.cinematicMode || 'full'}
          reducedMotion={Boolean(finisher.reducedMotion)}
          isMatchEnd={Boolean(finisher.isMatchEnd)}
          canSkip={Boolean(finisher.canSkip)}
          winnerName={finisher.winner?.displayName || 'Pokémon'}
          winnerPokemonId={finisher.winner?.pokemonId}
          winnerBaseSpeciesId={finisher.winner?.baseSpeciesId}
          winnerHpPct={finisher.winnerHpPct ?? null}
          loserName={finisher.loser?.displayName || ''}
          finishingMoveName={finisher.finishingMoveName || null}
          finishingMoveType={finisher.finishingMoveType || 'normal'}
          scoreLabel={finisher.scoreLabel || null}
          eyebrowLabel={finisher.eyebrowLabel || null}
          calloutTag={finisher.calloutTag || null}
          impactFlashActive={Boolean(finisher.impactFlashActive)}
          recallProgress={finisher.recallProgress || 0}
          exitFadeProgress={finisher.exitFadeProgress || 0}
          isPlayerWinner={Boolean(finisher.isPlayerWinner)}
          winnerSide={finisher.winner?.side || 'A'}
          onSkip={onSkipFinisher}
        />
      )}

      {/* Bottom-Right Subtle Model Coverage Indicator (Honest GLB vs Fallback disclosure) */}
      {(coverageState.A?.status === 'missing_glb' ||
        coverageState.B?.status === 'missing_glb' ||
        coverageState.A?.status === 'failed' ||
        coverageState.B?.status === 'failed') && (
        <div className="absolute bottom-3 right-3 z-20 px-2.5 py-1 rounded-lg bg-slate-950/80 border border-amber-400/40 text-[10px] font-semibold text-amber-200 pointer-events-none">
          2D Fallback Active for species without verified GLB
        </div>
      )}
    </div>
  );
}
