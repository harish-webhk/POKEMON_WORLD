import * as THREE from 'three';
import { getMoveType3DEffect } from './MoveTypeEffectRegistry.js';
import { resolveMove3DAnimationProfile } from './MoveAnimationRegistry.js';
import { playMoveAnimationSound } from './Arena3DSoundController.js';

/**
 * Shared EnvironmentReactionController driving temporary battleground illumination
 * (fire glow, electric flash, ice chill, dragon aura, seismic vibration) that resets cleanly.
 */
export class BattleEnvironmentReactionDirector {
  constructor(scene) {
    this.scene = scene;
    this.flashLight = new THREE.PointLight(0xffffff, 0, 18, 1.5);
    this.flashLight.position.set(0, 3.6, 0);
    this.scene?.add(this.flashLight);
    this.activeFlashMs = 0;
    this.maxFlashMs = 400;
    this.peakIntensity = 0;
  }

  triggerReaction(moveProfile, worldCenter = { x: 0, z: 0 }) {
    if (!moveProfile || moveProfile.envReaction === 'none') return;
    const typeTheme = getMoveType3DEffect(moveProfile.type);
    this.flashLight.color.set(typeTheme.lightHex || typeTheme.primaryHex || '#ffffff');
    this.flashLight.position.set(worldCenter.x || 0, 3.4, worldCenter.z || 0);
    this.peakIntensity = (typeTheme.envFlashIntensity || 1.0) * 3.2;
    this.maxFlashMs = Math.max(260, Math.min(720, moveProfile.durationMs || 480));
    this.activeFlashMs = this.maxFlashMs;
    this.flashLight.intensity = this.peakIntensity * 0.35;
  }

  update(dtMs = 16) {
    if (this.activeFlashMs <= 0) {
      this.flashLight.intensity = 0;
      return;
    }
    this.activeFlashMs = Math.max(0, this.activeFlashMs - dtMs);
    const ratio = this.activeFlashMs / Math.max(1, this.maxFlashMs);
    this.flashLight.intensity = ratio > 0 ? this.peakIntensity * Math.max(0.18, Math.sin(ratio * Math.PI)) : 0;
  }

  dispose() {
    this.scene?.remove(this.flashLight);
  }
}

/**
 * Shared MoveAnimationDirector coordinating:
 * - MoveAnimationProfile resolution
 * - Synthesized move SFX (respecting mute state)
 * - Temporary EnvironmentReaction lighting flash
 * - Camera director hints (`wide_arena`, `beam_track`, `impact_focus`, etc.)
 */
export class SharedMoveAnimationDirector {
  constructor(scene = null) {
    this.envDirector = scene ? new BattleEnvironmentReactionDirector(scene) : null;
    this.lastSequenceIds = new Set();
    this.activeCameraCue = { cue: 'standard', ttlMs: 0, focusPos: null };
  }

  onMoveExecuted({ move, attacker, targetPos = null, sequenceId = null } = {}) {
    if (sequenceId && this.lastSequenceIds.has(sequenceId)) {
      return null;
    }
    if (sequenceId) {
      this.lastSequenceIds.add(sequenceId);
      if (this.lastSequenceIds.size > 120) {
        const first = this.lastSequenceIds.values().next().value;
        this.lastSequenceIds.delete(first);
      }
    }

    const profile = resolveMove3DAnimationProfile(move, attacker);
    playMoveAnimationSound(profile.soundPreset);
    this.envDirector?.triggerReaction(profile, targetPos || { x: 0, z: 0 });
    this.activeCameraCue = {
      cue: profile.cameraCue || 'standard',
      ttlMs: Math.min(800, profile.durationMs || 520),
      focusPos: targetPos,
    };
    return profile;
  }

  step(dtMs = 16) {
    this.envDirector?.update(dtMs);
    if (this.activeCameraCue.ttlMs > 0) {
      this.activeCameraCue.ttlMs = Math.max(0, this.activeCameraCue.ttlMs - dtMs);
      if (this.activeCameraCue.ttlMs === 0) {
        this.activeCameraCue.cue = 'standard';
      }
    }
  }

  dispose() {
    this.envDirector?.dispose?.();
    this.lastSequenceIds.clear();
  }
}
