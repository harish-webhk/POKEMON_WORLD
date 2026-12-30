/**
 * Pokémon Arena 3D — Twilight Colosseum & Cinematic Battle Scene Entrypoint
 * Exposes the unified WebGL Three.js colosseum battlefield, selective UnrealBloomPass
 * post-processing chain, custom GLSL elemental shaders, interactive runic rings,
 * and the 3-phase Slow-Mo KO Finisher & Cinema Letterbox Overlay.
 */
import Arena3DBattlefield from './arena3d/Arena3DBattlefield.jsx';
import Arena3DFinisherOverlay from './Arena3DFinisherOverlay.tsx';

export { createArenaRenderChain, BLOOM_LAYER, enableBloomLayer } from '../lib/renderChain.ts';
export { buildArena3DEnvironment } from '../three/arena3d/Arena3DEnvironment.js';
export { Arena3DCombatEffects } from '../three/arena3d/Arena3DCombatEffects.js';
export {
  MATCH_END_KO_TIMING,
  MID_SQUAD_KO_TIMING,
  createKoFinisherState,
  advanceKoFinisherState,
  beginKoFinisherSkipFade,
} from '../three/arena3d/Arena3DKoFinisher.ts';
export {
  createTwilightSkyboxMaterial,
  createAudienceCrowdMaterial,
  createVolumetricBeamMaterial,
  createRunicRingMaterial,
  createWindVortexMaterial,
  createPsychicPlasmaMaterial,
  createBrazierFlameMaterial,
  createRecallVortexMaterial,
} from '../three/arena3d/Arena3DShaders.ts';
export { Arena3DFinisherOverlay };

export default Arena3DBattlefield;
