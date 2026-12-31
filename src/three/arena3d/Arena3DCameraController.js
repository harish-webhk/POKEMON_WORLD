import * as THREE from 'three';
import { world2DTo3D, world3DTo2D } from './Arena3DCoordinateMap.js';

/**
 * Dynamic 3D Stadium Broadcast / Tactical Camera Controller
 * Frames both active Pokémon cleanly, adapts distance to separation,
 * applies impact shake on crits/KOs, and raycasts clicks onto the arena floor.
 */
export class Arena3DCameraController {
  constructor(aspect = 16 / 9) {
    // Extended far plane (850m) cleanly encompasses the 420m twilight skybox dome & distant floating islands
    const adaptiveFov = aspect < 1 ? Math.min(62, 42 + (1 - aspect) * 32) : 42;
    this.camera = new THREE.PerspectiveCamera(adaptiveFov, aspect, 0.2, 850);
    this.camera.position.set(0, 7.2, 13.4);
    this.camera.lookAt(0, 1.0, 0);

    this.targetLookAt = new THREE.Vector3(0, 1.0, 0);
    this.currentLookAt = new THREE.Vector3(0, 1.0, 0);
    this.desiredPos = new THREE.Vector3(0, 7.2, 13.4);

    // Saved pre-finisher gameplay framing for seamless zero-jump return on mid-squad KOs
    this.finisherActive = false;
    this.savedPos = new THREE.Vector3(0, 7.2, 13.4);
    this.savedLookAt = new THREE.Vector3(0, 1.0, 0);

    this.raycaster = new THREE.Raycaster();
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  }

  resize(width, height) {
    if (!width || !height) return;
    const aspect = width / height;
    this.camera.aspect = aspect;
    this.camera.fov = aspect < 1 ? Math.min(62, 42 + (1 - aspect) * 32) : 42;
    this.camera.updateProjectionMatrix();
  }

  update({
    fighterA,
    fighterB,
    cameraMode = 'broadcast',
    cameraCue = 'standard',
    shakeMs = 0,
    shakeIntensity = 0,
    phase = 'battle',
    winnerSide = null,
    finisher = null,
    ballFocus = null,
    dtSec = 0.016,
    elapsedSec = 0,
  }) {
    const posA = fighterA?.position
      ? world2DTo3D(fighterA.position.x, fighterA.position.y, 0.9)
      : { x: -4.2, y: 0.9, z: 0 };
    const posB = fighterB?.position
      ? world2DTo3D(fighterB.position.x, fighterB.position.y, 0.9)
      : { x: 4.2, y: 0.9, z: 0 };

    const clampInsideColosseum = (v) => {
      v.x = Math.max(-12.4, Math.min(12.4, v.x));
      v.y = Math.max(1.55, Math.min(14.5, v.y));
      v.z = Math.max(-10.2, Math.min(13.8, v.z));
      return v;
    };

    const isFinisherRunning = Boolean(finisher && finisher.phase && finisher.phase !== 'none' && !finisher.completed);

    if (isFinisherRunning && !this.finisherActive) {
      this.finisherActive = true;
      this.savedPos.copy(this.camera.position);
      this.savedLookAt.copy(this.currentLookAt);
    } else if (!isFinisherRunning && this.finisherActive) {
      this.finisherActive = false;
    }

    if (isFinisherRunning) {
      const wPos = finisher.winner?.side === 'B' ? posB : posA;
      const lPos = finisher.loser?.side === 'B' ? posB : posA;
      const impact3d = finisher.impactPos
        ? world2DTo3D(finisher.impactPos.x, finisher.impactPos.y, 1.05)
        : { x: lPos.x, y: 1.05, z: lPos.z };

      const dirX = lPos.x - wPos.x;
      const dirZ = lPos.z - wPos.z;
      const len = Math.max(0.5, Math.hypot(dirX, dirZ));
      const nx = dirX / len;
      const nz = dirZ / len;
      // Side perpendicular vector for low 3/4 shoulder angle
      const sideSign = finisher.winner?.side === 'A' ? 1 : -1;
      const perpX = -nz * sideSign;
      const perpZ = nx * sideSign;

      if (
        finisher.phase === 'anticipation_cutin' ||
        finisher.phase === 'hitstop_impact' ||
        finisher.phase === 'slowmo_impact'
      ) {
        // Dramatic low side-3/4 dolly looking across winner's shoulder toward loser's impact burst
        this.targetLookAt.set(
          impact3d.x * 0.72 + wPos.x * 0.28,
          1.15,
          impact3d.z * 0.72 + wPos.z * 0.28
        );
        this.desiredPos.set(
          wPos.x - nx * 2.4 + perpX * 4.2,
          2.35,
          wPos.z - nz * 2.4 + perpZ * 4.2 + 2.6
        );
        clampInsideColosseum(this.desiredPos);
      } else if (
        finisher.phase === 'ko_recall' ||
        finisher.phase === 'dramatic_breath' ||
        finisher.phase === 'round_settle'
      ) {
        if (
          !finisher.isMatchEnd &&
          ((finisher.cameraReturnProgress || 0) > 0 || finisher.phase === 'round_settle')
        ) {
          // Smooth return back to saved pre-KO gameplay framing on mid-squad KOs
          const rt = Math.min(1, finisher.settleProgress || finisher.cameraReturnProgress || 0.5);
          this.desiredPos.copy(this.desiredPos).lerp(this.savedPos, rt);
          this.targetLookAt.copy(this.targetLookAt).lerp(this.savedLookAt, rt);
        } else {
          // Pull wide to cleanly frame BOTH defeated Pokémon AND the Trainer's podium + crimson-gold recall beam
          const midX = (wPos.x + lPos.x) * 0.35 + (finisher.loser?.side === 'B' ? 1.4 : -1.4);
          const midZ = (wPos.z + lPos.z) * 0.5;
          const sep = Math.max(5.5, len);
          this.targetLookAt.set(midX, 1.38, midZ);
          this.desiredPos.set(
            midX * 0.55,
            Math.max(4.9, 3.8 + sep * 0.24),
            midZ + Math.max(10.8, 8.2 + sep * 0.52)
          );
          clampInsideColosseum(this.desiredPos);
        }
      } else if (
        finisher.phase === 'winner_spotlight' ||
        finisher.phase === 'fade_out' ||
        finisher.phase === 'exit_fade'
      ) {
        // Heroic low close-up orbit around winning Pokémon, offset so banner sits in open sky
        const spotT = Math.max(0, finisher.elapsed - 3.3);
        const orbitAng = (finisher.winner?.side === 'A' ? -0.45 : 0.45) + spotT * 0.36;
        const offsetX = finisher.winner?.side === 'A' ? 0.95 : -0.95;
        this.targetLookAt.set(wPos.x + offsetX, 1.25, wPos.z);
        this.desiredPos.set(
          wPos.x + Math.sin(orbitAng) * 4.5,
          2.18 + Math.sin(spotT * 1.1) * 0.18,
          wPos.z + Math.cos(orbitAng) * 5.0
        );
        clampInsideColosseum(this.desiredPos);
      }

      const lerpRate = Math.min(1, dtSec * (finisher.phase === 'slowmo_impact' ? 7.5 : 4.8));
      this.currentLookAt.lerp(this.targetLookAt, lerpRate);
      this.camera.position.lerp(this.desiredPos, lerpRate);

      // Brief damped directional impact shake tapering cleanly over 0.45s
      if ((finisher.impactShake || 0) > 0.01) {
        const mag = finisher.impactShake * 0.34;
        this.camera.position.x += Math.sin(elapsedSec * 74) * mag;
        this.camera.position.y += Math.cos(elapsedSec * 61) * mag * 0.68;
      }

      this.camera.lookAt(this.currentLookAt);
      return;
    }

    // On victory/defeat finale (fallback when reducedMotion skips 3D finisher), focus toward winner
    if (phase === 'completed' && winnerSide) {
      const hero = winnerSide === 'A' ? posA : posB;
      this.targetLookAt.set(hero.x * 0.85, 1.05, hero.z * 0.85);
      const orbitAngle = Math.sin(elapsedSec * 0.55) * 0.35;
      this.desiredPos.set(
        hero.x + Math.sin(orbitAngle) * 5.2,
        3.5,
        hero.z + Math.cos(orbitAngle) * 6.4
      );
    } else if (ballFocus && ballFocus.active) {
      // Gentle camera lean toward Poké Ball send-out landing ring or wide recall podium framing
      const pull = 12.8 + (ballFocus.pullExtra || 0);
      this.targetLookAt.set(
        Math.max(-4.5, Math.min(4.5, ballFocus.focusX || 0)),
        ballFocus.focusY || 1.15,
        Math.max(-2.4, Math.min(2.4, ballFocus.focusZ || 0))
      );
      this.desiredPos.set(
        this.targetLookAt.x * 0.68,
        Math.max(4.9, pull * 0.46),
        this.targetLookAt.z + pull * 0.94
      );
      clampInsideColosseum(this.desiredPos);
    } else {
      const midX = (posA.x + posB.x) * 0.45;
      const midZ = (posA.z + posB.z) * 0.45;
      const sep = Math.hypot(posA.x - posB.x, posA.z - posB.z);

      this.targetLookAt.set(
        Math.max(-3.6, Math.min(3.6, midX)),
        0.92,
        Math.max(-2.2, Math.min(2.2, midZ))
      );

      if (cameraMode === 'tactical') {
        const pull = Math.max(10.5, Math.min(16.5, 9.2 + sep * 0.58));
        this.desiredPos.set(
          this.targetLookAt.x * 0.72,
          pull * 0.86,
          this.targetLookAt.z + pull * 0.76
        );
      } else {
        // Cinematic stadium broadcast perspective with dynamic move camera director cues
        const cuePullBonus =
          cameraCue === 'wide_arena' ? 2.1 : cameraCue === 'impact_focus' ? -0.9 : 0;
        const cueElevationMult = cameraCue === 'wide_arena' ? 0.54 : 0.46;
        const pull = Math.max(9.2, Math.min(16.6, 8.2 + sep * 0.52 + cuePullBonus));
        this.desiredPos.set(
          this.targetLookAt.x * 0.78,
          Math.max(4.6, pull * cueElevationMult),
          this.targetLookAt.z + pull * 0.96
        );
      }
    }

    const lerpRate = Math.min(1, dtSec * 5.5);
    this.currentLookAt.lerp(this.targetLookAt, lerpRate);
    this.camera.position.lerp(this.desiredPos, lerpRate);

    // Camera impact & beam-clash shake
    if (shakeMs > 0 && shakeIntensity > 0) {
      const mag = Math.min(0.48, (shakeIntensity / 7) * 0.34 * Math.min(1, shakeMs / 180));
      this.camera.position.x += Math.sin(elapsedSec * 52) * mag;
      this.camera.position.y += Math.cos(elapsedSec * 47) * mag * 0.65;
    }

    this.camera.lookAt(this.currentLookAt);
  }

  /**
   * Maps a client pointer click on the WebGL canvas back to Arena 3D engine coordinates.
   */
  screenToArena2D(clientX, clientY, canvasRect) {
    if (!canvasRect?.width || !canvasRect?.height) return null;
    const ndcX = ((clientX - canvasRect.left) / canvasRect.width) * 2 - 1;
    const ndcY = -((clientY - canvasRect.top) / canvasRect.height) * 2 + 1;
    this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
    const hitPoint = new THREE.Vector3();
    const ok = this.raycaster.ray.intersectPlane(this.groundPlane, hitPoint);
    if (!ok) return null;
    return world3DTo2D(hitPoint.x, hitPoint.z);
  }
}
