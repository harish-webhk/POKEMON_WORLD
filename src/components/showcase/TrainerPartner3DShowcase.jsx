import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import {
  Droplets,
  Flame,
  Leaf,
  Loader2,
  RotateCcw,
  Snowflake,
  Sparkles,
  Zap,
} from 'lucide-react';
import * as THREE from 'three';
import { summarizeTrainerOutfit } from '../../character/characterValidation.js';
import { fetchPokemonDetail } from '../../services/pokemonService.js';
import { isSupabaseConfigured } from '../../services/supabaseClient.js';
import {
  preloadEnvironmentBackgrounds,
  resolvePokemonEnvironment,
} from '../../three/pokemonBackgroundSelector.js';
import { resolvePartnerPokemonMeta } from '../../three/pokemon3dRegistry.js';
import TrainerCharacterPreview from '../character/TrainerCharacterPreview.jsx';
import {
  PokemonEnvironmentEffects,
  PokemonEnvironmentManager,
} from './PokemonEnvironmentEffects.jsx';
import {
  GhostAuraEffect,
  HolographicPedestal,
  PartnerPokemonR3FModel,
  ShowcaseLightingAndCamera,
  ShowcaseParticles,
  VrmTrainerR3FModel,
} from './R3FShowcaseElements.jsx';

const QUALITY_STORAGE_KEY = 'pda_3d_quality';

const SHOWCASE_QUALITY_MAP = {
  low: { dpr: 1, shadows: false, shadowSize: 512, particles: 0, antialias: false },
  medium: { dpr: 1.5, shadows: true, shadowSize: 1024, particles: 18, antialias: true },
  high: { dpr: 2, shadows: true, shadowSize: 1536, particles: 38, antialias: true },
};

function readShowcaseQuality() {
  const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
  const fallback = isMobile ? 'low' : 'high';
  if (typeof window === 'undefined' || !window.localStorage) return fallback;
  try {
    const val = window.localStorage.getItem(QUALITY_STORAGE_KEY);
    return SHOWCASE_QUALITY_MAP[val] ? val : fallback;
  } catch {
    return fallback;
  }
}

export function supportsWebGL() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext('webgl2') ||
          canvas.getContext('webgl') ||
          canvas.getContext('experimental-webgl'))
    );
  } catch {
    return false;
  }
}

function prefersReducedMotionShowcase() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  try {
    return Boolean(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  } catch {
    return false;
  }
}

export default function TrainerPartner3DShowcase({
  characterConfig,
  avatarKey = 'pikachu',
  avatarUrl = null,
  collection = [],
  trainerDisplayName = 'Trainer',
  trainerUsername = null,
  trainerCode = null,
  trainerLevel = 1,
  rankTitle = 'Rookie Trainer',
  onOpenCharacterCreator = null,
  onForceFallbackTest = false,
  embedded = false,
}) {
  const [webglAvailable] = useState(() => !onForceFallbackTest && supportsWebGL());
  const [renderFailed, setRenderFailed] = useState(false);
  const [quality, setQuality] = useState(readShowcaseQuality);
  const [resetTick, setResetTick] = useState(0);
  const [trainerLoading, setTrainerLoading] = useState(false);
  const [trainerModelReady, setTrainerModelReady] = useState(false);
  const [trainerRigKind, setTrainerRigKind] = useState('vrm');
  const [partnerLoading, setPartnerLoading] = useState(false);
  const [partnerRenderMeta, setPartnerRenderMeta] = useState({
    isTrue3DModel: true,
    modelKind: 'glb',
  });
  const [partnerGenus, setPartnerGenus] = useState(null);
  const [partnerDetailTypes, setPartnerDetailTypes] = useState({
    primaryType: null,
    secondaryType: null,
  });

  useEffect(() => {
    preloadEnvironmentBackgrounds();
  }, []);

  const partnerMeta = useMemo(
    () =>
      resolvePartnerPokemonMeta({
        avatarKey,
        avatarUrl,
        collection,
      }),
    [avatarKey, avatarUrl, collection]
  );

  useEffect(() => {
    let cancelled = false;
    setPartnerGenus(null);
    setPartnerDetailTypes({ primaryType: null, secondaryType: null });
    if (!partnerMeta.hasEquippedPartner || !isSupabaseConfigured()) {
      return undefined;
    }
    const lookupId = partnerMeta.pokemonId || partnerMeta.dexId;
    if (!lookupId) return undefined;

    fetchPokemonDetail(lookupId)
      .then((detail) => {
        if (cancelled || !detail) return;
        if (detail?.pokemon_species?.genus) {
          setPartnerGenus(detail.pokemon_species.genus);
        }
        if (detail?.primary_type || detail?.secondary_type) {
          setPartnerDetailTypes({
            primaryType: detail.primary_type || null,
            secondaryType: detail.secondary_type || null,
          });
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [partnerMeta.hasEquippedPartner, partnerMeta.pokemonId, partnerMeta.dexId]);

  const resolvedPrimaryType =
    partnerDetailTypes.primaryType || partnerMeta.primaryType || 'normal';
  const resolvedSecondaryType =
    partnerDetailTypes.secondaryType || partnerMeta.secondaryType || null;

  const pokemonEnvironment = useMemo(
    () =>
      resolvePokemonEnvironment({
        primaryType: resolvedPrimaryType,
        secondaryType: resolvedSecondaryType,
      }),
    [resolvedPrimaryType, resolvedSecondaryType]
  );

  const partnerSubLabel = useMemo(() => {
    if (!partnerMeta.hasEquippedPartner) return 'No Partner Equipped';
    const dexLabel = partnerMeta.dexId
      ? `#${String(partnerMeta.dexId).padStart(4, '0')}`
      : null;
    const genusLabel = partnerGenus
      ? partnerGenus
      : `${partnerMeta.primaryType.charAt(0).toUpperCase() + partnerMeta.primaryType.slice(1)} Pokémon`;
    return dexLabel ? `${dexLabel} · ${genusLabel}` : genusLabel;
  }, [partnerMeta, partnerGenus]);

  const PartnerTypeIcon = useMemo(() => {
    switch (partnerMeta.primaryType) {
      case 'electric':
        return Zap;
      case 'fire':
        return Flame;
      case 'water':
        return Droplets;
      case 'grass':
        return Leaf;
      case 'ice':
        return Snowflake;
      default:
        return Sparkles;
    }
  }, [partnerMeta.primaryType]);

  const outfitSummary = useMemo(
    () => summarizeTrainerOutfit(characterConfig),
    [characterConfig]
  );

  const reducedMotion = prefersReducedMotionShowcase();
  const qSpec = SHOWCASE_QUALITY_MAP[quality] || SHOWCASE_QUALITY_MAP.high;
  const isGhostPartner = resolvedPrimaryType === 'ghost';
  const partnerRimHex = isGhostPartner ? '#A855F7' : pokemonEnvironment.primaryColor || '#F59E0B';

  const handleQualityChange = (nextQuality) => {
    setQuality(nextQuality);
    try {
      window.localStorage?.setItem(QUALITY_STORAGE_KEY, nextQuality);
    } catch {
      // ignore storage errors
    }
  };

  const handleTrainerStatus = useCallback((st) => {
    if (typeof st.loading === 'boolean') setTrainerLoading(st.loading);
    if (typeof st.ready === 'boolean') setTrainerModelReady(st.ready);
    if (st.rigKind) setTrainerRigKind(st.rigKind);
  }, []);

  const handlePartnerMeta = useCallback((meta) => {
    if (typeof meta.loading === 'boolean') setPartnerLoading(meta.loading);
    if (typeof meta.isTrue3DModel === 'boolean' || meta.modelKind) {
      setPartnerRenderMeta({
        isTrue3DModel: Boolean(meta.isTrue3DModel),
        modelKind: meta.modelKind || 'hologram-fallback',
      });
    }
  }, []);

  const usingFallbackRenderer = !webglAvailable || renderFailed;

  const effectiveDpr =
    typeof window !== 'undefined' && window.innerWidth < 768
      ? Math.min(qSpec.dpr, window.devicePixelRatio || 1, 1.5)
      : qSpec.dpr;

  return (
    <section
      data-testid="trainer-partner-3d-showcase"
      aria-label="3D Trainer and Partner Pokémon Showcase"
      className={`relative rounded-2xl sm:rounded-3xl overflow-hidden flex flex-col ${
        embedded
          ? 'h-full min-h-[340px] sm:min-h-[460px] lg:min-h-[540px] bg-transparent border border-slate-800/70'
          : 'bg-[#070C17] border border-[#20E6F0]/35 shadow-[0_24px_64px_rgba(0,0,0,0.75)]'
      }`}
    >
      {/* Top Showcase HUD */}
      <div className="relative z-10 flex flex-col gap-2 px-3 sm:px-5 pt-2.5 sm:pt-3.5 pb-2 sm:pb-3 border-b border-slate-800/60 bg-[#080E1B]/75 backdrop-blur-md">
        {/* Row 1: Trainer Identity (Left) + Equipped Partner Pokémon (Right) */}
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-black uppercase tracking-wide text-white drop-shadow-[0_0_12px_rgba(32,230,240,0.45)] leading-tight truncate">
              {trainerDisplayName || 'Trainer'}
            </h2>
            <div className="mt-0.5 flex items-center gap-1.5 text-xs font-semibold text-cyan-200/80">
              <span
                aria-hidden="true"
                className="w-2 h-2 rounded-full bg-[#20E6F0] shadow-[0_0_8px_rgba(32,230,240,0.85)] shrink-0"
              />
              <span className="truncate">
                {trainerUsername
                  ? `@${trainerUsername.replace(/^@/, '')}`
                  : trainerCode || `LV.${trainerLevel} ${rankTitle}`}
              </span>
            </div>
          </div>

          <div
            data-testid="showcase-partner-model-badge"
            className="text-right shrink-0"
          >
            <div
              className={`text-base sm:text-lg font-black uppercase tracking-wide leading-tight ${
                !partnerMeta.hasEquippedPartner
                  ? 'text-slate-400'
                  : 'text-amber-400 drop-shadow-[0_0_12px_rgba(245,158,11,0.35)]'
              }`}
            >
              {!partnerMeta.hasEquippedPartner
                ? 'No Partner'
                : `${partnerMeta.displayName}${partnerMeta.isShiny ? ' ★' : ''}`}
            </div>
            <div className="mt-0.5 flex items-center justify-end gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-300/85">
              <PartnerTypeIcon
                aria-hidden="true"
                className={`w-3 h-3 shrink-0 ${
                  partnerMeta.hasEquippedPartner ? 'text-amber-400/90' : 'text-slate-500'
                }`}
              />
              <span>{partnerSubLabel}</span>
            </div>
          </div>
        </div>

        {/* Row 2: Quality Controls, Reset View & Customize Character */}
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          {!usingFallbackRenderer && (
            <>
              <div
                role="group"
                aria-label="Graphics Quality"
                className="inline-flex items-center rounded-lg bg-slate-900/90 border border-slate-700 p-0.5"
              >
                {['low', 'medium', 'high'].map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => handleQualityChange(q)}
                    className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase transition-colors cursor-pointer ${
                      quality === q
                        ? 'bg-[#20E6F0] text-slate-950'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {q}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setResetTick((t) => t + 1)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900/90 border border-slate-700 hover:border-[#20E6F0]/55 text-[11px] font-bold text-slate-200 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3 text-[#20E6F0]" />
                Reset View
              </button>
            </>
          )}
          {typeof onOpenCharacterCreator === 'function' && (
            <button
              type="button"
              onClick={onOpenCharacterCreator}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#20E6F0]/15 border border-[#20E6F0]/55 hover:bg-[#20E6F0]/25 text-[11px] font-black uppercase tracking-wider text-[#20E6F0] cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Customize Character
            </button>
          )}
        </div>
      </div>

      {/* Full-Height Transparent React Three Fiber Canvas OR Graceful Fallback */}
      <div className="relative flex-1 h-[38dvh] min-h-[240px] max-h-[340px] sm:h-auto sm:min-h-[440px] sm:max-h-none overflow-hidden touch-none">
        <PokemonEnvironmentManager
          environment={pokemonEnvironment}
          reducedMotion={reducedMotion}
          quality={quality}
        />
        {!usingFallbackRenderer ? (
          <div className="absolute inset-0 z-10">
            <Canvas
              shadows={qSpec.shadows}
              dpr={effectiveDpr}
              camera={{ position: [0.02, 1.08, 3.68], fov: 32, near: 0.1, far: 40 }}
              gl={{
                alpha: true,
                antialias: qSpec.antialias,
                powerPreference: 'high-performance',
                preserveDrawingBuffer: true,
                toneMapping: THREE.ACESFilmicToneMapping,
                outputColorSpace: THREE.SRGBColorSpace,
              }}
              onCreated={({ gl }) => {
                gl.domElement.addEventListener(
                  'webglcontextlost',
                  (ev) => {
                    ev.preventDefault();
                    setRenderFailed(true);
                  },
                  false
                );
              }}
              style={{ width: '100%', height: '100%', display: 'block', background: 'transparent' }}
            >
              <ShowcaseLightingAndCamera
                shadows={qSpec.shadows}
                shadowSize={qSpec.shadowSize}
                partnerAccentHex={partnerRimHex}
                resetTick={resetTick}
              />

              {/* Cyan Holographic Pedestal beneath Trainer */}
              <HolographicPedestal
                position={[partnerMeta.hasEquippedPartner ? -0.66 : 0, 0, 0.04]}
                color="#20E6F0"
                radius={0.5}
                reducedMotion={reducedMotion}
              />

              {/* Gold / Amber Holographic Pedestal beneath Partner Pokémon */}
              {partnerMeta.hasEquippedPartner && (
                <HolographicPedestal
                  position={[0.68, 0, 0.14]}
                  color="#F59E0B"
                  radius={0.52}
                  reducedMotion={reducedMotion}
                />
              )}

              {/* Soft purple translucent wisp aura around Ghost-type partners (e.g., Gengar) */}
              {partnerMeta.hasEquippedPartner && isGhostPartner && (
                <GhostAuraEffect
                  position={[0.68, 0, 0.14]}
                  radius={0.52}
                  height={1.3}
                  reducedMotion={reducedMotion}
                />
              )}

              <ShowcaseParticles
                count={reducedMotion ? 0 : qSpec.particles}
                isGhost={isGhostPartner}
                reducedMotion={reducedMotion}
              />

              <PokemonEnvironmentEffects
                environment={pokemonEnvironment}
                particleCount={reducedMotion ? 0 : qSpec.particles}
                reducedMotion={reducedMotion}
              />

              <Suspense fallback={null}>
                <VrmTrainerR3FModel
                  characterConfig={characterConfig}
                  hasPartner={partnerMeta.hasEquippedPartner}
                  reducedMotion={reducedMotion}
                  onReadyState={handleTrainerStatus}
                />
                <PartnerPokemonR3FModel
                  partnerMeta={partnerMeta}
                  reducedMotion={reducedMotion}
                  onMetaUpdate={handlePartnerMeta}
                />
              </Suspense>
            </Canvas>
          </div>
        ) : (
          <div
            data-testid="showcase-webgl-fallback"
            className="relative z-10 w-full h-full flex flex-col items-center justify-center px-4 py-4"
          >
            <div className="flex items-end justify-center gap-3 sm:gap-8 max-w-xl w-full h-[300px] sm:h-[340px]">
              <div className="h-full w-44 sm:w-56 flex items-end justify-center">
                <TrainerCharacterPreview
                  config={characterConfig}
                  variant="full"
                  enable3D={false}
                  showPedestal={false}
                  className="w-full h-full"
                />
              </div>
              {partnerMeta.hasEquippedPartner && (
                <div className="flex flex-col items-center justify-end pb-4 gap-2">
                  <img
                    src={partnerMeta.artworkUrl}
                    alt={partnerMeta.displayName}
                    className="w-28 h-28 sm:w-40 sm:h-40 object-contain drop-shadow-[0_14px_24px_rgba(0,0,0,0.75)]"
                  />
                  <span className="px-2.5 py-0.5 rounded-full bg-slate-900/90 border border-amber-400/40 text-[10px] font-bold uppercase text-amber-200 text-center">
                    2D Layered Fallback (WebGL Unavailable)
                  </span>
                </div>
              )}
            </div>
            <div className="w-72 sm:w-96 h-6 rounded-full bg-cyan-500/15 border border-[#20E6F0]/45 blur-[0.5px]" />
          </div>
        )}

        {!usingFallbackRenderer && !partnerMeta.hasEquippedPartner && !partnerLoading && (
          <div className="pointer-events-none absolute right-5 bottom-12 z-10 max-w-[230px] rounded-2xl bg-slate-950/88 border border-slate-700/80 px-3.5 py-2.5 text-center backdrop-blur-sm">
            <div className="text-[11px] font-black uppercase tracking-wider text-amber-300">
              No Partner Pokémon Equipped
            </div>
            <p className="text-[10px] text-slate-300 mt-0.5">
              Equip an unlocked Pokémon from your Collection tab to summon its 3D model beside your Trainer.
            </p>
          </div>
        )}

        {(trainerLoading || partnerLoading) && !usingFallbackRenderer && (
          <div className="absolute top-3 right-3 z-20 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-950/90 border border-cyan-400/40 text-[11px] font-bold text-cyan-200 backdrop-blur-sm">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            {trainerLoading ? 'Loading 3D VRM Trainer...' : 'Loading 3D Partner...'}
          </div>
        )}
      </div>

      {/* Bottom Showcase Identity & Outfit Strip */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-t border-slate-800/70 bg-[#090F1D]/80 backdrop-blur-sm text-[11px] text-slate-300">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="font-black text-white">{trainerDisplayName}</span>
          <span className="text-amber-300 font-bold font-mono-num">
            LV {trainerLevel} · {rankTitle}
          </span>
          {trainerCode && <span className="font-mono-num text-cyan-300">ID: {trainerCode}</span>}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-slate-400">
          <span>
            {outfitSummary.genderLabel} · <strong className="text-slate-200">{outfitSummary.summaryLine}</strong>
          </span>
          {!usingFallbackRenderer && (
            <span className="hidden sm:inline text-slate-500">· Drag to rotate · Scroll to zoom</span>
          )}
        </div>
      </div>
    </section>
  );
}
