/**
 * Battle Audio Facade for PokéDraft // Classic Battle (`/comparison/*`).
 * Delegates duel strike, defeat, and round-win cues to `src/audio/comparisonSfx.ts`
 * (`playAttackHit`, `playDefeatCue`, `playRoundWinCue`) while keeping header `SFX`
 * mute synchronization, gain cap (`<= 0.35`), and cooldown safety (`>= 90ms`).
 */
import {
  playAttackHit,
  playDefeatCue,
  playRoundWinCue,
  resetComparisonSfxCooldownForTests,
} from '../audio/comparisonSfx.ts';
import { audioEngine, playSfx } from './audioEngine.ts';

export const CLASSIC_SFX_GAIN_CAP = 0.35;
export const CLASSIC_SFX_COOLDOWN_MS = 90;

let localMuted = false;
let lastUiClickMs = 0;

export function resetClassicAudioCooldownsForTests(): void {
  lastUiClickMs = 0;
  resetComparisonSfxCooldownForTests();
}

export function isBattleAudioMuted(): boolean {
  try {
    const globalSettings = audioEngine.getSettings();
    if (globalSettings && (globalSettings.muted || !globalSettings.sfxEnabled)) {
      return true;
    }
  } catch {
    // Ignore settings read errors in isolated test runs
  }
  return localMuted;
}

export function setBattleAudioMuted(muted: boolean): boolean {
  localMuted = Boolean(muted);
  audioEngine.setSfxEnabled(!localMuted);
  return localMuted;
}

export function toggleBattleAudioMuted(): boolean {
  const next = !isBattleAudioMuted();
  return setBattleAudioMuted(next);
}

/**
 * Duel strike / stat comparison reveal (`ATTACK` / `DEFENSE` / `SPEED`):
 * clean game-style hit tone (`playAttackHit(0.22)`).
 */
export function playClassicCardReveal(): boolean {
  if (isBattleAudioMuted()) return false;
  return playAttackHit(0.22);
}

/**
 * `CLASH VICTOR` / `ROUND WON`: clean two-note ascending chime (`playRoundWinCue(0.18)`).
 */
export function playClassicRoundWin(): boolean {
  if (isBattleAudioMuted()) return false;
  return playRoundWinCue(0.18);
}

/**
 * `SHATTERED` / `ROUND LOST`: soft low-pass defeat cue (`playDefeatCue(0.2)`), zero noise/boom.
 */
export function playClassicRoundLoss(): boolean {
  if (isBattleAudioMuted()) return false;
  return playDefeatCue(0.2);
}

/**
 * Subtle UI click for `> NEXT ROUND ->`, `Auto`, `1x/2x/3x`, `Skip All`, `Watch Battle`.
 */
export function playClassicUiClick(): boolean {
  if (isBattleAudioMuted()) return false;
  const now = Date.now();
  if (now - lastUiClickMs < CLASSIC_SFX_COOLDOWN_MS) return false;
  lastUiClickMs = now;
  audioEngine.unlock();
  return playSfx('sfx-ui-select', {
    volumeScale: Math.min(CLASSIC_SFX_GAIN_CAP, 0.28),
    forceGesture: true,
  });
}

/**
 * Legacy compatibility exports — strictly routed to zero-blast comparisonSfx cues.
 */
export function playChargeWhoosh(_speedMultiplier = 1, _elementalType = 'normal'): boolean {
  return playClassicCardReveal();
}

export function playBeamImpactCrash(_intensity = 1): boolean {
  return playClassicRoundLoss();
}

export function playVictoryFanfare(): boolean {
  return playClassicRoundWin();
}

export function playDefeatSting(): boolean {
  return playClassicRoundLoss();
}

export function playRoundGong(): boolean {
  return playClassicCardReveal();
}

export function playRoundResultChime(won: boolean): boolean {
  return won ? playClassicRoundWin() : playClassicRoundLoss();
}
