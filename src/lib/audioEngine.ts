/**
 * Pokémon Legends — AAA Global Audio Engine
 * Single source of truth for:
 *  1. Real BGM track playback with smooth 800ms exponential crossfades, single-track
 *     guarantee, graceful fallback to bgm-hub.mp3, first-tap unlock, tab auto-pause,
 *     and 35% / 700ms auto-ducking.
 *  2. Organic, human-ear Web Audio Studio SFX with ±4% micro pitch-randomization,
 *     warm low-pass filtering, soft DynamicsCompressorNode master bus, subtle stereo
 *     room delay/reverb send, and optional public/audio/sfx/ file overrides.
 *  3. Cached authentic PokéAPI Pokémon cries with balanced loudness and BGM ducking.
 *  4. Independent Master / Background Music / SFX & Cries volumes persisted in localStorage.
 */

export type BgmTrackKey = 'hub' | 'draft' | 'battle' | 'victory';

export type CanonicalSfxKey =
  | 'sfx-ui-select'
  | 'sfx-role-lock'
  | 'sfx-ui-error'
  | 'sfx-move-slash'
  | 'sfx-move-elemental'
  | 'sfx-guard-clash'
  | 'sfx-win-sting'
  | 'sfx-defeat-sting'
  | 'sfx-card-intro'
  | 'sfx-card-flip'
  | 'sfx-popup-open'
  | 'sfx-popup-close'
  | 'sfx-chat-ping'
  | 'sfx-reward-coins'
  | 'sfx-gavel-sold'
  | 'sfx-ko-drop'
  | 'sfx-match-start'
  | 'sfx-char-pick'
  | 'sfx-slowmo-bass-drop'
  | 'sfx-pokeball-recall'
  | 'sfx-pokeball-throw'
  | 'sfx-pokeball-open'
  | 'sfx-crowd-swell'
  | 'sfx-raid-boss-spawn'
  | 'sfx-raid-dodge'
  | 'sfx-raid-perfect-dodge'
  | 'sfx-raid-telegraph'
  | 'sfx-raid-beam-charge'
  | 'sfx-raid-boss-enrage'
  | 'sfx-raid-shield-up'
  | 'sfx-raid-shield-break'
  | 'sfx-raid-revive-tick'
  | 'sfx-raid-revive-complete'
  | 'sfx-raid-cone-cleave'
  | 'sfx-raid-wipe-blast'
  | 'sfx-raid-sync-ready'
  | 'sfx-raid-sync-fire'
  | 'sfx-raid-ping'
  | 'sfx-raid-ball-release'
  | 'sfx-raid-ball-callback'
  | 'sfx-power-up'
  | 'sfx-power-up-error'
  | 'sfx-wonder-warp'
  | 'sfx-wonder-celebrate'
  | 'sfx-classic-reveal'
  | 'sfx-classic-win'
  | 'sfx-classic-loss';

export type MatchStartFile = 'sfx-match-start.wav' | 'sfx-match-start-snappy.wav';
export type CharPickFile = 'sfx-char-pick.wav' | 'sfx-char-pick-soft.wav';

export const MATCH_START_FILE: MatchStartFile = 'sfx-match-start.wav';
export const CHAR_PICK_FILE: CharPickFile = 'sfx-char-pick.wav';

export type StudioSfxName =
  | CanonicalSfxKey
  | 'uiHover'
  | 'uiClick'
  | 'uiBack'
  | 'modalClose'
  | 'modalOpen'
  | 'uiError'
  | 'draftLock'
  | 'auctionBid'
  | 'auctionSold'
  | 'timerTick'
  | 'roomCreated'
  | 'friendJoined'
  | 'matchFound'
  | 'roundIntro'
  | 'hitLight'
  | 'hitHeavy'
  | 'elementalSpecial'
  | 'protectGuard'
  | 'beamClash'
  | 'koDrop'
  | 'roundWon'
  | 'roundLost'
  | 'cardFlip'
  | 'rewardCoins'
  | 'chatPing'
  | 'matchStart'
  | 'charPick'
  | 'slowmoBassDrop'
  | 'pokeballRecall'
  | 'pokeballThrow'
  | 'pokeballOpen'
  | 'crowdSwell'
  | 'raidBossSpawn'
  | 'raidDodge'
  | 'raidPerfectDodge'
  | 'raidTelegraph'
  | 'raidBeamCharge'
  | 'raidBossEnrage'
  | 'raidShieldUp'
  | 'raidShieldBreak'
  | 'raidReviveTick'
  | 'raidReviveComplete'
  | 'raidConeCleave'
  | 'raidWipeBlast'
  | 'raidSyncReady'
  | 'raidSyncFire'
  | 'raidPing'
  | 'raidBallRelease'
  | 'raidBallCallback'
  | 'powerUp'
  | 'powerUpError'
  | 'wonderWarp'
  | 'wonderCelebrate';

export type UiClickPreset = 'hybrid' | 'octave';

/**
 * Single-line switch for global UI option clicks:
 *  - 'hybrid': Warm Triad Bounce (C4 -> E4 -> C5, pure sine through 1150 Hz Q=0.707 Butterworth LP)
 *  - 'octave': Warm Octave Bounce (B3 -> B4, pure sine through 1150 Hz Q=0.707 Butterworth LP)
 */
export const UI_CLICK_PRESET: UiClickPreset = 'hybrid';

export const UI_BUTTERWORTH_LP_HZ = 1150;
export const UI_BUTTERWORTH_LP_Q = 0.707;
export const UI_ATTACK_SEC = 0.0045;

export interface PureSineNoteSpec {
  freq: number;
  startMs: number;
  durMs: number;
  gain: number;
}

export const UI_CLICK_RECIPES: Readonly<Record<UiClickPreset, readonly PureSineNoteSpec[]>> =
  Object.freeze({
    hybrid: Object.freeze([
      { freq: 261.63, startMs: 0, durMs: 95, gain: 0.18 }, // C4
      { freq: 329.63, startMs: 38, durMs: 90, gain: 0.125 }, // E4
      { freq: 523.25, startMs: 76, durMs: 130, gain: 0.085 }, // C5
    ]),
    octave: Object.freeze([
      { freq: 246.94, startMs: 0, durMs: 110, gain: 0.18 }, // B3
      { freq: 493.88, startMs: 58, durMs: 135, gain: 0.11 }, // B4
    ]),
  });

export const UI_CONFIRM_RECIPE: readonly PureSineNoteSpec[] = Object.freeze([
  { freq: 261.63, startMs: 0, durMs: 110, gain: 0.18 }, // C4
  { freq: 329.63, startMs: 50, durMs: 110, gain: 0.15 }, // E4
  { freq: 392.0, startMs: 100, durMs: 150, gain: 0.105 }, // G4
]);

export interface SfxManifestEntry {
  url: string;
  proceduralOnly?: boolean;
  dryBus?: boolean;
  maxDurationSec: number;
  fadeOutSec: number;
  pitchJitter: number;
  cooldownMs: number;
  duckBgm: boolean;
  gain: number;
  synthFallback:
    | 'uiHover'
    | 'uiClick'
    | 'uiBack'
    | 'modalClose'
    | 'modalOpen'
    | 'uiError'
    | 'draftLock'
    | 'auctionBid'
    | 'auctionSold'
    | 'roomCreated'
    | 'friendJoined'
    | 'matchFound'
    | 'roundIntro'
    | 'hitLight'
    | 'hitHeavy'
    | 'elementalSpecial'
    | 'protectGuard'
    | 'beamClash'
    | 'koDrop'
    | 'roundWon'
    | 'roundLost'
    | 'matchStart'
    | 'charPick'
    | 'slowmoBassDrop'
    | 'pokeballRecall'
    | 'pokeballThrow'
    | 'pokeballOpen'
    | 'crowdSwell'
    | 'raidBossSpawn'
    | 'raidDodge'
    | 'raidPerfectDodge'
    | 'raidTelegraph'
    | 'raidBeamCharge'
    | 'raidBossEnrage'
    | 'raidShieldUp'
    | 'raidShieldBreak'
    | 'raidReviveTick'
    | 'raidReviveComplete'
    | 'raidConeCleave'
    | 'raidWipeBlast'
    | 'raidSyncReady'
    | 'raidSyncFire'
    | 'raidPing'
    | 'raidBallRelease'
    | 'raidBallCallback'
    | 'powerUp'
    | 'powerUpError'
    | 'wonderWarp'
    | 'wonderCelebrate'
    | 'classicReveal'
    | 'classicWin'
    | 'classicLoss';
}

export const SILENCE_TRIM_THRESHOLD = 0.008;
export const SILENCE_TRIM_PREROLL_SEC = 0.005;

export function resolveAssetUrl(relativePath: string): string {
  const clean = String(relativePath || '').replace(/^\/+/, '');
  let base = '/';
  try {
    const envBase = (import.meta as unknown as { env?: { BASE_URL?: string } })?.env?.BASE_URL;
    if (envBase && typeof envBase === 'string') {
      base = envBase.endsWith('/') ? envBase : `${envBase}/`;
    }
  } catch {
    base = '/';
  }
  return `${base}${clean}`;
}

export const SFX_MANIFEST: Readonly<Record<CanonicalSfxKey, SfxManifestEntry>> = Object.freeze({
  'sfx-ui-select': {
    url: '',
    proceduralOnly: true,
    maxDurationSec: 0.24,
    fadeOutSec: 0.08,
    pitchJitter: 0.03,
    cooldownMs: 55,
    duckBgm: false,
    gain: 1.0,
    synthFallback: 'uiClick',
  },
  'sfx-role-lock': {
    url: '',
    proceduralOnly: true,
    maxDurationSec: 0.28,
    fadeOutSec: 0.09,
    pitchJitter: 0.02,
    cooldownMs: 55,
    duckBgm: false,
    gain: 1.0,
    synthFallback: 'draftLock',
  },
  'sfx-ui-error': {
    url: '/audio/sfx/sfx-ui-error.mp3',
    maxDurationSec: 0.55,
    fadeOutSec: 0.14,
    pitchJitter: 0.03,
    cooldownMs: 60,
    duckBgm: false,
    gain: 0.78,
    synthFallback: 'uiError',
  },
  'sfx-move-slash': {
    url: '/audio/sfx/sfx-move-slash.mp3',
    maxDurationSec: 0.65,
    fadeOutSec: 0.14,
    pitchJitter: 0.04,
    cooldownMs: 45,
    duckBgm: false,
    gain: 0.84,
    synthFallback: 'hitLight',
  },
  'sfx-move-elemental': {
    url: '/audio/sfx/sfx-move-elemental.mp3',
    maxDurationSec: 1.55,
    fadeOutSec: 0.24,
    pitchJitter: 0.04,
    cooldownMs: 70,
    duckBgm: true,
    gain: 0.88,
    synthFallback: 'elementalSpecial',
  },
  'sfx-guard-clash': {
    url: '/audio/sfx/sfx-guard-clash.mp3',
    maxDurationSec: 1.05,
    fadeOutSec: 0.2,
    pitchJitter: 0.04,
    cooldownMs: 65,
    duckBgm: false,
    gain: 0.82,
    synthFallback: 'protectGuard',
  },
  'sfx-win-sting': {
    url: '/audio/sfx/sfx-win-sting.mp3',
    maxDurationSec: 2.6,
    fadeOutSec: 0.35,
    pitchJitter: 0,
    cooldownMs: 80,
    duckBgm: true,
    gain: 0.9,
    synthFallback: 'roundWon',
  },
  'sfx-defeat-sting': {
    url: '/audio/sfx/sfx-defeat-sting.mp3',
    maxDurationSec: 2.4,
    fadeOutSec: 0.35,
    pitchJitter: 0,
    cooldownMs: 80,
    duckBgm: true,
    gain: 0.88,
    synthFallback: 'roundLost',
  },
  'sfx-card-intro': {
    url: '/audio/sfx/sfx-card-intro.mp3',
    maxDurationSec: 1.55,
    fadeOutSec: 0.24,
    pitchJitter: 0.02,
    cooldownMs: 80,
    duckBgm: true,
    gain: 0.88,
    synthFallback: 'roundIntro',
  },
  'sfx-card-flip': {
    url: '/audio/sfx/sfx-card-flip.mp3',
    maxDurationSec: 0.65,
    fadeOutSec: 0.14,
    pitchJitter: 0.04,
    cooldownMs: 50,
    duckBgm: false,
    gain: 0.78,
    synthFallback: 'uiClick',
  },
  'sfx-popup-open': {
    url: '/audio/sfx/sfx-popup-open.mp3',
    maxDurationSec: 0.78,
    fadeOutSec: 0.18,
    pitchJitter: 0.03,
    cooldownMs: 60,
    duckBgm: false,
    gain: 0.74,
    synthFallback: 'modalOpen',
  },
  'sfx-popup-close': {
    url: '/audio/sfx/sfx-popup-close.mp3',
    maxDurationSec: 0.45,
    fadeOutSec: 0.1,
    pitchJitter: 0.03,
    cooldownMs: 55,
    duckBgm: false,
    gain: 0.72,
    synthFallback: 'modalClose',
  },
  'sfx-chat-ping': {
    url: '/audio/sfx/sfx-chat-ping.mp3',
    maxDurationSec: 0.75,
    fadeOutSec: 0.16,
    pitchJitter: 0.02,
    cooldownMs: 80,
    duckBgm: false,
    gain: 0.74,
    synthFallback: 'friendJoined',
  },
  'sfx-reward-coins': {
    url: '/audio/sfx/sfx-reward-coins.mp3',
    maxDurationSec: 1.65,
    fadeOutSec: 0.26,
    pitchJitter: 0.02,
    cooldownMs: 80,
    duckBgm: false,
    gain: 0.85,
    synthFallback: 'roundWon',
  },
  'sfx-gavel-sold': {
    url: '/audio/sfx/sfx-gavel-sold.mp3',
    maxDurationSec: 1.55,
    fadeOutSec: 0.26,
    pitchJitter: 0.02,
    cooldownMs: 80,
    duckBgm: true,
    gain: 0.9,
    synthFallback: 'auctionSold',
  },
  'sfx-ko-drop': {
    url: '/audio/sfx/sfx-ko-drop.mp3',
    maxDurationSec: 1.85,
    fadeOutSec: 0.28,
    pitchJitter: 0.03,
    cooldownMs: 80,
    duckBgm: true,
    gain: 0.92,
    synthFallback: 'koDrop',
  },
  'sfx-match-start': {
    url: `/audio/sfx/${MATCH_START_FILE}`,
    dryBus: true,
    maxDurationSec: 2.25,
    fadeOutSec: 0.1,
    pitchJitter: 0,
    cooldownMs: 250,
    duckBgm: true,
    gain: 0.92,
    synthFallback: 'matchStart',
  },
  'sfx-char-pick': {
    url: `/audio/sfx/${CHAR_PICK_FILE}`,
    dryBus: true,
    maxDurationSec: 0.24,
    fadeOutSec: 0.025,
    pitchJitter: 0.04,
    cooldownMs: 65,
    duckBgm: false,
    gain: 0.9,
    synthFallback: 'charPick',
  },
  'sfx-slowmo-bass-drop': {
    url: '',
    proceduralOnly: true,
    dryBus: true,
    maxDurationSec: 0.55,
    fadeOutSec: 0.14,
    pitchJitter: 0,
    cooldownMs: 80,
    duckBgm: false,
    gain: 0.9,
    synthFallback: 'slowmoBassDrop',
  },
  'sfx-pokeball-recall': {
    url: '',
    proceduralOnly: true,
    dryBus: true,
    maxDurationSec: 0.34,
    fadeOutSec: 0.08,
    pitchJitter: 0.02,
    cooldownMs: 80,
    duckBgm: false,
    gain: 0.85,
    synthFallback: 'pokeballRecall',
  },
  'sfx-pokeball-throw': {
    url: '',
    proceduralOnly: true,
    dryBus: true,
    maxDurationSec: 0.24,
    fadeOutSec: 0.06,
    pitchJitter: 0.03,
    cooldownMs: 70,
    duckBgm: false,
    gain: 0.86,
    synthFallback: 'pokeballThrow',
  },
  'sfx-pokeball-open': {
    url: '',
    proceduralOnly: true,
    dryBus: true,
    maxDurationSec: 0.34,
    fadeOutSec: 0.09,
    pitchJitter: 0.02,
    cooldownMs: 70,
    duckBgm: false,
    gain: 0.88,
    synthFallback: 'pokeballOpen',
  },
  'sfx-crowd-swell': {
    url: '',
    proceduralOnly: true,
    dryBus: true,
    maxDurationSec: 1.85,
    fadeOutSec: 0.35,
    pitchJitter: 0,
    cooldownMs: 300,
    duckBgm: false,
    gain: 0.8,
    synthFallback: 'crowdSwell',
  },
  'sfx-raid-boss-spawn': {
    url: '',
    proceduralOnly: true,
    dryBus: true,
    maxDurationSec: 0.85,
    fadeOutSec: 0.2,
    pitchJitter: 0,
    cooldownMs: 400,
    duckBgm: false,
    gain: 0.95,
    synthFallback: 'raidBossSpawn',
  },
  'sfx-raid-dodge': {
    url: '',
    proceduralOnly: true,
    dryBus: true,
    maxDurationSec: 0.2,
    fadeOutSec: 0.05,
    pitchJitter: 0.03,
    cooldownMs: 90,
    duckBgm: false,
    gain: 0.85,
    synthFallback: 'raidDodge',
  },
  'sfx-raid-perfect-dodge': {
    url: '',
    proceduralOnly: true,
    dryBus: true,
    maxDurationSec: 0.24,
    fadeOutSec: 0.07,
    pitchJitter: 0,
    cooldownMs: 120,
    duckBgm: false,
    gain: 0.9,
    synthFallback: 'raidPerfectDodge',
  },
  'sfx-raid-telegraph': {
    url: '',
    proceduralOnly: true,
    dryBus: true,
    maxDurationSec: 0.16,
    fadeOutSec: 0.05,
    pitchJitter: 0,
    cooldownMs: 140,
    duckBgm: false,
    gain: 0.8,
    synthFallback: 'raidTelegraph',
  },
  'sfx-raid-beam-charge': {
    url: '',
    proceduralOnly: true,
    dryBus: true,
    maxDurationSec: 0.85,
    fadeOutSec: 0.12,
    pitchJitter: 0,
    cooldownMs: 300,
    duckBgm: false,
    gain: 0.85,
    synthFallback: 'raidBeamCharge',
  },
  'sfx-raid-boss-enrage': {
    url: '',
    proceduralOnly: true,
    dryBus: true,
    maxDurationSec: 1.0,
    fadeOutSec: 0.2,
    pitchJitter: 0,
    cooldownMs: 800,
    duckBgm: false,
    gain: 0.95,
    synthFallback: 'raidBossEnrage',
  },
  'sfx-raid-shield-up': {
    url: '',
    proceduralOnly: true,
    dryBus: true,
    maxDurationSec: 0.9,
    fadeOutSec: 0.16,
    pitchJitter: 0,
    cooldownMs: 500,
    duckBgm: false,
    gain: 0.9,
    synthFallback: 'raidShieldUp',
  },
  'sfx-raid-shield-break': {
    url: '',
    proceduralOnly: true,
    dryBus: true,
    maxDurationSec: 1.1,
    fadeOutSec: 0.2,
    pitchJitter: 0,
    cooldownMs: 500,
    duckBgm: false,
    gain: 0.98,
    synthFallback: 'raidShieldBreak',
  },
  'sfx-raid-revive-tick': {
    url: '',
    proceduralOnly: true,
    dryBus: true,
    maxDurationSec: 0.24,
    fadeOutSec: 0.06,
    pitchJitter: 0.02,
    cooldownMs: 350,
    duckBgm: false,
    gain: 0.72,
    synthFallback: 'raidReviveTick',
  },
  'sfx-raid-revive-complete': {
    url: '',
    proceduralOnly: true,
    dryBus: true,
    maxDurationSec: 0.85,
    fadeOutSec: 0.18,
    pitchJitter: 0,
    cooldownMs: 400,
    duckBgm: false,
    gain: 0.92,
    synthFallback: 'raidReviveComplete',
  },
  'sfx-raid-cone-cleave': {
    url: '',
    proceduralOnly: true,
    dryBus: true,
    maxDurationSec: 0.6,
    fadeOutSec: 0.14,
    pitchJitter: 0.03,
    cooldownMs: 300,
    duckBgm: false,
    gain: 0.92,
    synthFallback: 'raidConeCleave',
  },
  'sfx-raid-wipe-blast': {
    url: '',
    proceduralOnly: true,
    dryBus: true,
    maxDurationSec: 1.25,
    fadeOutSec: 0.25,
    pitchJitter: 0,
    cooldownMs: 800,
    duckBgm: false,
    gain: 1.0,
    synthFallback: 'raidWipeBlast',
  },
  'sfx-raid-sync-ready': {
    url: '',
    proceduralOnly: true,
    dryBus: true,
    maxDurationSec: 0.55,
    fadeOutSec: 0.14,
    pitchJitter: 0,
    cooldownMs: 600,
    duckBgm: false,
    gain: 0.88,
    synthFallback: 'raidSyncReady',
  },
  'sfx-raid-sync-fire': {
    url: '',
    proceduralOnly: true,
    dryBus: true,
    maxDurationSec: 0.95,
    fadeOutSec: 0.2,
    pitchJitter: 0,
    cooldownMs: 800,
    duckBgm: false,
    gain: 0.98,
    synthFallback: 'raidSyncFire',
  },
  'sfx-raid-ping': {
    url: '',
    proceduralOnly: true,
    dryBus: true,
    maxDurationSec: 0.25,
    fadeOutSec: 0.05,
    pitchJitter: 0.02,
    cooldownMs: 250,
    duckBgm: false,
    gain: 0.65,
    synthFallback: 'raidPing',
  },
  'sfx-raid-ball-release': {
    url: '',
    proceduralOnly: true,
    dryBus: true,
    maxDurationSec: 0.5,
    fadeOutSec: 0.1,
    pitchJitter: 0,
    cooldownMs: 140,
    duckBgm: false,
    gain: 0.9,
    synthFallback: 'raidBallRelease',
  },
  'sfx-raid-ball-callback': {
    url: '',
    proceduralOnly: true,
    dryBus: true,
    maxDurationSec: 0.55,
    fadeOutSec: 0.1,
    pitchJitter: 0,
    cooldownMs: 140,
    duckBgm: false,
    gain: 0.85,
    synthFallback: 'raidBallCallback',
  },
  'sfx-power-up': {
    url: '',
    proceduralOnly: true,
    maxDurationSec: 0.72,
    fadeOutSec: 0.14,
    pitchJitter: 0.015,
    cooldownMs: 45,
    duckBgm: false,
    gain: 0.92,
    synthFallback: 'powerUp',
  },
  'sfx-power-up-error': {
    url: '',
    proceduralOnly: true,
    dryBus: true,
    maxDurationSec: 0.34,
    fadeOutSec: 0.08,
    pitchJitter: 0.02,
    cooldownMs: 85,
    duckBgm: false,
    gain: 0.78,
    synthFallback: 'powerUpError',
  },
  'sfx-wonder-warp': {
    url: '',
    proceduralOnly: true,
    maxDurationSec: 1.85,
    fadeOutSec: 0.18,
    pitchJitter: 0.01,
    cooldownMs: 120,
    duckBgm: true,
    gain: 0.88,
    synthFallback: 'wonderWarp',
  },
  'sfx-wonder-celebrate': {
    url: '',
    proceduralOnly: true,
    maxDurationSec: 1.05,
    fadeOutSec: 0.22,
    pitchJitter: 0.01,
    cooldownMs: 100,
    duckBgm: true,
    gain: 0.94,
    synthFallback: 'wonderCelebrate',
  },
  // Classic Battle (/comparison/*) — soft, familiar, zero-blast cues (gain <= 0.35, cooldown >= 95ms)
  'sfx-classic-reveal': {
    url: '',
    proceduralOnly: true,
    maxDurationSec: 0.09,
    fadeOutSec: 0.04,
    pitchJitter: 0.015,
    cooldownMs: 95,
    duckBgm: false,
    gain: 0.32,
    synthFallback: 'classicReveal',
  },
  'sfx-classic-win': {
    url: '',
    proceduralOnly: true,
    maxDurationSec: 0.42,
    fadeOutSec: 0.14,
    pitchJitter: 0.01,
    cooldownMs: 110,
    duckBgm: false,
    gain: 0.34,
    synthFallback: 'classicWin',
  },
  'sfx-classic-loss': {
    url: '',
    proceduralOnly: true,
    maxDurationSec: 0.18,
    fadeOutSec: 0.08,
    pitchJitter: 0.015,
    cooldownMs: 110,
    duckBgm: false,
    gain: 0.32,
    synthFallback: 'classicLoss',
  },
});

export const SFX_FILE_URLS: Readonly<Record<CanonicalSfxKey, string>> = Object.freeze(
  (Object.keys(SFX_MANIFEST) as CanonicalSfxKey[]).reduce(
    (acc, key) => {
      acc[key] = SFX_MANIFEST[key].url;
      return acc;
    },
    {} as Record<CanonicalSfxKey, string>
  )
);

const STUDIO_ALIAS_TO_CANONICAL_SFX: Readonly<Partial<Record<StudioSfxName, CanonicalSfxKey>>> =
  Object.freeze({
    uiClick: 'sfx-ui-select',
    draftLock: 'sfx-role-lock',
    auctionBid: 'sfx-role-lock',
    uiError: 'sfx-ui-error',
    hitLight: 'sfx-move-slash',
    hitHeavy: 'sfx-move-slash',
    elementalSpecial: 'sfx-move-elemental',
    beamClash: 'sfx-move-elemental',
    protectGuard: 'sfx-guard-clash',
    roundWon: 'sfx-win-sting',
    matchFound: 'sfx-win-sting',
    roundLost: 'sfx-defeat-sting',
    roundIntro: 'sfx-card-intro',
    cardFlip: 'sfx-card-flip',
    modalOpen: 'sfx-popup-open',
    modalClose: 'sfx-popup-close',
    uiBack: 'sfx-popup-close',
    friendJoined: 'sfx-chat-ping',
    roomCreated: 'sfx-chat-ping',
    chatPing: 'sfx-chat-ping',
    rewardCoins: 'sfx-reward-coins',
    auctionSold: 'sfx-gavel-sold',
    koDrop: 'sfx-ko-drop',
    matchStart: 'sfx-match-start',
    charPick: 'sfx-char-pick',
    slowmoBassDrop: 'sfx-slowmo-bass-drop',
    pokeballRecall: 'sfx-pokeball-recall',
    pokeballThrow: 'sfx-pokeball-throw',
    pokeballOpen: 'sfx-pokeball-open',
    crowdSwell: 'sfx-crowd-swell',
    raidBossSpawn: 'sfx-raid-boss-spawn',
    raidDodge: 'sfx-raid-dodge',
    raidPerfectDodge: 'sfx-raid-perfect-dodge',
    raidTelegraph: 'sfx-raid-telegraph',
    raidBeamCharge: 'sfx-raid-beam-charge',
    raidBossEnrage: 'sfx-raid-boss-enrage',
    raidShieldUp: 'sfx-raid-shield-up',
    raidShieldBreak: 'sfx-raid-shield-break',
    raidReviveTick: 'sfx-raid-revive-tick',
    raidReviveComplete: 'sfx-raid-revive-complete',
    raidConeCleave: 'sfx-raid-cone-cleave',
    raidWipeBlast: 'sfx-raid-wipe-blast',
    raidSyncReady: 'sfx-raid-sync-ready',
    raidSyncFire: 'sfx-raid-sync-fire',
    raidPing: 'sfx-raid-ping',
    raidBallRelease: 'sfx-raid-ball-release',
    raidBallCallback: 'sfx-raid-ball-callback',
    powerUp: 'sfx-power-up',
    powerUpError: 'sfx-power-up-error',
    wonderWarp: 'sfx-wonder-warp',
    wonderCelebrate: 'sfx-wonder-celebrate',
  });

export function resolveCanonicalSfxKey(name: StudioSfxName): CanonicalSfxKey | null {
  if (name in SFX_MANIFEST) {
    return name as CanonicalSfxKey;
  }
  return STUDIO_ALIAS_TO_CANONICAL_SFX[name] || null;
}

/**
 * Scan a decoded AudioBuffer once to find the first sample exceeding `threshold`
 * (default ~0.008 amplitude), stepping back `preRollSec` (~5ms) so attack transients
 * stay crisp with zero sluggish leading silence.
 */
export function detectLeadingSilenceOffset(
  buffer: AudioBuffer,
  threshold = SILENCE_TRIM_THRESHOLD,
  preRollSec = SILENCE_TRIM_PREROLL_SEC
): number {
  if (!buffer || !buffer.length || !buffer.sampleRate) return 0;
  const numChannels = Math.max(1, buffer.numberOfChannels || 1);
  const channels: Float32Array[] = [];
  for (let c = 0; c < numChannels; c += 1) {
    try {
      const ch = buffer.getChannelData(c);
      if (ch && ch.length > 0) channels.push(ch);
    } catch {
      // Ignore unavailable channel
    }
  }
  if (channels.length === 0) return 0;

  const length = buffer.length;
  let firstNonSilent = -1;
  for (let i = 0; i < length; i += 1) {
    for (let c = 0; c < channels.length; c += 1) {
      if (Math.abs(channels[c][i]) >= threshold) {
        firstNonSilent = i;
        break;
      }
    }
    if (firstNonSilent !== -1) break;
  }

  if (firstNonSilent <= 0) return 0;
  const rawSec = firstNonSilent / buffer.sampleRate;
  return Math.max(0, rawSec - Math.max(0, preRollSec));
}

export interface PlaySfxOptions {
  volumeScale?: number;
  type?: string;
  bidCount?: number;
  secondsLeft?: number;
  forceGesture?: boolean;
  pitchScale?: number;
  playbackRate?: number;
}

export interface AudioEngineSettings {
  muted: boolean;
  masterVolume: number; // 0..1 (default 1.0)
  musicVolume: number; // 0..1 (default 0.45)
  sfxVolume: number; // 0..1 (default 0.80)
  musicEnabled: boolean;
  sfxEnabled: boolean;
}

export const AUDIO_ENGINE_STORAGE_KEY = 'poke_legends_audio_settings_v2';
export const LEGACY_SOUND_STORAGE_KEY = 'pokedraft_sound_settings_v1';
export const MUSIC_ENABLED_STORAGE_KEY = 'pl_audio_music_enabled';
export const SFX_ENABLED_STORAGE_KEY = 'pl_audio_sfx_enabled';

export const DEFAULT_ENGINE_SETTINGS: Readonly<AudioEngineSettings> = Object.freeze({
  muted: false,
  masterVolume: 1.0,
  musicVolume: 0.45,
  sfxVolume: 0.8,
  musicEnabled: true,
  sfxEnabled: true,
});

export const BGM_TRACK_URLS: Readonly<Record<Exclude<BgmTrackKey, 'draft' | 'battle'>, string>> = Object.freeze({
  hub: '/audio/bgm-hub.mp3',
  victory: '/audio/bgm-victory.mp3',
});

export const BGM_TRACK_LABELS: Readonly<Record<BgmTrackKey, string>> = Object.freeze({
  hub: 'Twilight Hub',
  draft: 'Silent (SFX Only)',
  battle: 'Silent (SFX Only)',
  victory: 'Champion Fanfare',
});

const NO_BGM_EXACT_SEGMENTS = new Set([
  'pokedraft',
  'draft',
  'draft-local',
  'draft-hub',
  'pokeauction',
  'auction',
  'auction-local',
  'auction-hub',
  'arena-3d',
  'arena-2d',
  'matchup',
  'setup',
  'lobby',
  'team',
  'team-compare',
  'comparison',
  'battle',
  'battle-results',
  'results',
  'auto-battle',
  'raid',
]);

/**
 * Segment-safe check for routes where background music MUST remain completely silent
 * (every PokéDraft, PokéAuction, Arena 3D, lobby/setup, comparison, and live battle route).
 * Uses exact path segments so unrelated routes never match by substring.
 */
export function isNoBgmRoute(routeOrPath: string | null | undefined): boolean {
  const raw = String(routeOrPath || '')
    .trim()
    .toLowerCase()
    .split(/[?#]/)[0]
    .replace(/^\/+|\/+$/g, '');

  if (!raw || raw === 'home') return false;

  const segments = raw.split('/').filter(Boolean);
  if (segments.length === 0) return false;

  const first = segments[0];
  const second = segments[1] || '';

  if (NO_BGM_EXACT_SEGMENTS.has(first)) {
    return true;
  }

  // Exact Gauntlet battle sub-route
  if (first === 'gauntlet' && second === 'battle') {
    return true;
  }

  return false;
}

export const BGM_CROSSFADE_MS = 800;
export const DEFAULT_DUCK_AMOUNT = 0.35; // 35% reduction -> 0.65 multiplier
export const DEFAULT_DUCK_DURATION_MS = 700;

const MAX_CRY_CACHE = 48;

function clampUnit(value: unknown, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.round(Math.max(0, Math.min(1, num)) * 100) / 100;
}

export function normalizeEngineSettings(raw: Partial<AudioEngineSettings> & { enabled?: boolean; volume?: number } = {}): AudioEngineSettings {
  const masterVolume = clampUnit(raw.masterVolume ?? raw.volume, DEFAULT_ENGINE_SETTINGS.masterVolume);
  const musicVolume = clampUnit(raw.musicVolume, DEFAULT_ENGINE_SETTINGS.musicVolume);
  const sfxVolume = clampUnit(raw.sfxVolume, DEFAULT_ENGINE_SETTINGS.sfxVolume);
  const muted =
    typeof raw.muted === 'boolean'
      ? raw.muted
      : typeof raw.enabled === 'boolean' && raw.sfxEnabled === undefined
        ? !raw.enabled
        : DEFAULT_ENGINE_SETTINGS.muted;
  const sfxEnabled =
    typeof raw.sfxEnabled === 'boolean'
      ? raw.sfxEnabled
      : typeof raw.enabled === 'boolean'
        ? raw.enabled
        : DEFAULT_ENGINE_SETTINGS.sfxEnabled;
  const musicEnabled =
    typeof raw.musicEnabled === 'boolean' ? raw.musicEnabled : DEFAULT_ENGINE_SETTINGS.musicEnabled;

  return {
    muted,
    masterVolume,
    musicVolume,
    sfxVolume,
    musicEnabled,
    sfxEnabled,
  };
}

export function resolveBgmTrackForRoute(routeOrPath: string): BgmTrackKey | null {
  const clean = String(routeOrPath || 'home')
    .trim()
    .toLowerCase()
    .split(/[?#]/)[0]
    .replace(/^\/+|\/+$/g, '');

  if (!clean || clean === 'home') return 'hub';

  // Strictly silent (zero BGM, never falls back to bgm-hub) on all PokéDraft,
  // PokéAuction, lobby/setup, comparison, and live battle routes
  if (isNoBgmRoute(clean)) {
    return null;
  }

  // Everything else (Hub, Squad, About, Donate, Settings, Friends Hub, Friends Chat, Arena 3D Lobby/Online, PokeGrid, Fusion, Packs, Quiz, Catch, Exchange, Scale, Pokedex)
  return 'hub';
}

function humanize(value: number, spread = 0.04): number {
  const jitter = (Math.random() * 2 - 1) * spread;
  return value * (1 + jitter);
}

interface BgmOverrideEntry {
  id: string;
  track: BgmTrackKey;
}

interface CachedSfxBuffer {
  buffer: AudioBuffer;
  startOffsetSec: number;
}

class GlobalAudioEngineImpl {
  private settings: AudioEngineSettings;
  private subscribers = new Set<(s: AudioEngineSettings) => void>();
  private trackSubscribers = new Set<(t: BgmTrackKey | null) => void>();

  // Web Audio Studio SFX bus
  private ctx: AudioContext | null = null;
  private sfxInput: GainNode | null = null;
  private warmFilter: BiquadFilterNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private whiteNoiseBuffer: AudioBuffer | null = null;
  private pinkNoiseBuffer: AudioBuffer | null = null;
  private playedMatchStartKeys = new Set<string>();

  // BGM state & strict route/battle suppression locks
  private unlocked = false;
  private listenersAttached = false;
  private currentRoutePath = 'home';
  private routeTrack: BgmTrackKey | null = 'hub';
  private activeBattleCount = 0;
  private activeBattleLockIds = new Set<string>();
  private overrideStack: BgmOverrideEntry[] = [];
  private activeTrack: BgmTrackKey | null = null;
  private activeAudio: HTMLAudioElement | null = null;
  private trackAudioPool = new Map<BgmTrackKey, HTMLAudioElement>();
  private failedTracks = new Set<BgmTrackKey>();
  private fadeTimers = new Map<HTMLAudioElement, number>();
  private transitionSeq = 0;
  private isTabHidden = false;
  private pausedForHidden = false;

  // Ducking state
  private duckMultiplier = 1;
  private duckTimeout: ReturnType<typeof setTimeout> | null = null;

  // Optional SFX file overrides, decoded Web Audio SFX buffers & Pokémon cries cache
  private sfxFileOverrides = new Map<StudioSfxName, string>();
  private sfxAudioCache = new Map<string, HTMLAudioElement>();
  private sfxBufferCache = new Map<CanonicalSfxKey, CachedSfxBuffer>();
  private sfxLoadingPromises = new Map<CanonicalSfxKey, Promise<CachedSfxBuffer | null>>();
  private failedSfx = new Set<CanonicalSfxKey>();
  private sfxPreloadTriggered = false;
  private cryCache = new Map<number, HTMLAudioElement>();
  private cryUnavailable = false;
  private lastSfxMs = new Map<string, number>();

  constructor() {
    this.settings = this.loadSettings();
  }

  private loadSettings(): AudioEngineSettings {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { ...DEFAULT_ENGINE_SETTINGS };
    }
    try {
      const storedMusicFlag = window.localStorage.getItem(MUSIC_ENABLED_STORAGE_KEY);
      const storedSfxFlag = window.localStorage.getItem(SFX_ENABLED_STORAGE_KEY);
      const hasExplicitMusic = storedMusicFlag === 'true' || storedMusicFlag === 'false';
      const hasExplicitSfx = storedSfxFlag === 'true' || storedSfxFlag === 'false';

      const rawV2 = window.localStorage.getItem(AUDIO_ENGINE_STORAGE_KEY);
      const rawLegacy = window.localStorage.getItem(LEGACY_SOUND_STORAGE_KEY);
      const parsed = rawV2
        ? JSON.parse(rawV2)
        : rawLegacy
          ? JSON.parse(rawLegacy)
          : null;

      if (parsed) {
        const base = normalizeEngineSettings({
          ...parsed,
          masterVolume: parsed.masterVolume ?? parsed.volume ?? DEFAULT_ENGINE_SETTINGS.masterVolume,
          musicVolume: parsed.musicVolume ?? DEFAULT_ENGINE_SETTINGS.musicVolume,
          sfxVolume: parsed.sfxVolume ?? DEFAULT_ENGINE_SETTINGS.sfxVolume,
        });

        // Clean migration from legacy single-mute button:
        // If explicit SFX flag doesn't exist yet and legacy storage had `muted: true`,
        // default SFX to ON (so players aren't left with muted battle SFX) and keep Music OFF.
        const migratedFromLegacyMute = !hasExplicitSfx && base.muted;
        const musicEnabled = hasExplicitMusic
          ? storedMusicFlag === 'true'
          : migratedFromLegacyMute
            ? false
            : base.musicEnabled;
        const sfxEnabled = hasExplicitSfx
          ? storedSfxFlag === 'true'
          : migratedFromLegacyMute
            ? true
            : base.sfxEnabled;

        return {
          ...base,
          musicEnabled,
          sfxEnabled,
          muted: migratedFromLegacyMute ? false : base.muted,
        };
      }

      if (hasExplicitMusic || hasExplicitSfx) {
        return {
          ...DEFAULT_ENGINE_SETTINGS,
          musicEnabled: hasExplicitMusic ? storedMusicFlag === 'true' : DEFAULT_ENGINE_SETTINGS.musicEnabled,
          sfxEnabled: hasExplicitSfx ? storedSfxFlag === 'true' : DEFAULT_ENGINE_SETTINGS.sfxEnabled,
        };
      }
    } catch {
      // Ignore storage access errors
    }
    return { ...DEFAULT_ENGINE_SETTINGS };
  }

  private persistSettings(): void {
    if (typeof window === 'undefined' || !window.localStorage) return;
    try {
      window.localStorage.setItem(
        MUSIC_ENABLED_STORAGE_KEY,
        this.settings.musicEnabled ? 'true' : 'false'
      );
      window.localStorage.setItem(
        SFX_ENABLED_STORAGE_KEY,
        this.settings.sfxEnabled ? 'true' : 'false'
      );
      const serialized = JSON.stringify(this.settings);
      window.localStorage.setItem(AUDIO_ENGINE_STORAGE_KEY, serialized);
      // Mirror to legacy key so any legacy readers stay in sync
      window.localStorage.setItem(
        LEGACY_SOUND_STORAGE_KEY,
        JSON.stringify({
          ...this.settings,
          enabled: !this.settings.muted && this.settings.sfxEnabled,
          volume: this.settings.masterVolume,
        })
      );
    } catch {
      // Ignore private browsing / quota errors
    }
  }

  private notifySettings(): void {
    const snap = this.getSettings();
    this.subscribers.forEach((fn) => {
      try {
        fn(snap);
      } catch {
        // Ignore subscriber error
      }
    });
  }

  private notifyTrack(): void {
    const t = this.getDesiredTrack();
    this.trackSubscribers.forEach((fn) => {
      try {
        fn(t);
      } catch {
        // Ignore subscriber error
      }
    });
  }

  public getSettings(): AudioEngineSettings {
    return { ...this.settings };
  }

  public subscribe(listener: (s: AudioEngineSettings) => void): () => void {
    this.subscribers.add(listener);
    return () => {
      this.subscribers.delete(listener);
    };
  }

  public subscribeTrack(listener: (t: BgmTrackKey | null) => void): () => void {
    this.trackSubscribers.add(listener);
    return () => {
      this.trackSubscribers.delete(listener);
    };
  }

  public updateSettings(patch: Partial<AudioEngineSettings>): AudioEngineSettings {
    this.settings = normalizeEngineSettings({ ...this.settings, ...patch });
    this.persistSettings();
    this.applyActiveBgmVolume(true);
    this.notifySettings();
    return this.getSettings();
  }

  public resetSettings(): AudioEngineSettings {
    this.settings = { ...DEFAULT_ENGINE_SETTINGS };
    this.persistSettings();
    this.applyActiveBgmVolume(true);
    this.notifySettings();
    return this.getSettings();
  }

  public setMuted(muted: boolean): AudioEngineSettings {
    return this.updateSettings({ muted: Boolean(muted) });
  }

  /**
   * Legacy single-button toggle now maps strictly to Music (BGM) only so pressing
   * a Music icon never silences battle SFX or PokéAPI cries.
   */
  public toggleMute(): AudioEngineSettings {
    return this.toggleMusic();
  }

  public toggleMusic(): AudioEngineSettings {
    const nextEnabled = !this.settings.musicEnabled;
    return this.setMusicEnabled(nextEnabled);
  }

  public toggleSfx(): AudioEngineSettings {
    const nextEnabled = !this.settings.sfxEnabled;
    const updated = this.setSfxEnabled(nextEnabled);
    if (nextEnabled && updated.sfxEnabled) {
      this.unlock();
      // Single soft Warm Triad Bounce confirmation on OFF -> ON (never touches BGM)
      this.playSfx('sfx-ui-select', { forceGesture: true });
    }
    return updated;
  }

  public setMasterVolume(volume: number): AudioEngineSettings {
    return this.updateSettings({ masterVolume: clampUnit(volume, this.settings.masterVolume) });
  }

  public setMusicVolume(volume: number): AudioEngineSettings {
    const clamped = clampUnit(volume, this.settings.musicVolume);
    return this.updateSettings({
      musicVolume: clamped,
      musicEnabled: clamped > 0 ? true : this.settings.musicEnabled,
      muted: clamped > 0 ? false : this.settings.muted,
    });
  }

  public setSfxVolume(volume: number): AudioEngineSettings {
    const clamped = clampUnit(volume, this.settings.sfxVolume);
    return this.updateSettings({
      sfxVolume: clamped,
      sfxEnabled: clamped > 0 ? true : this.settings.sfxEnabled,
      muted: clamped > 0 ? false : this.settings.muted,
    });
  }

  public setMusicEnabled(enabled: boolean): AudioEngineSettings {
    const nextEnabled = Boolean(enabled);
    const updated = this.updateSettings({
      musicEnabled: nextEnabled,
      // Turning Music ON should never remain blocked by legacy muted flag,
      // and turning Music OFF must NEVER mute SFX.
      muted: nextEnabled ? false : this.settings.muted,
    });
    if (!nextEnabled) {
      this.fadeOutAndStopAllBgm(150);
    } else if (!this.isBgmSuppressed()) {
      this.unlock();
      this.syncDesiredTrack();
    }
    return updated;
  }

  public setSfxEnabled(enabled: boolean): AudioEngineSettings {
    const nextEnabled = Boolean(enabled);
    return this.updateSettings({
      sfxEnabled: nextEnabled,
      // Turning SFX ON clears any legacy muted flag without altering musicEnabled
      muted: nextEnabled ? false : this.settings.muted,
    });
  }

  public getEffectiveMusicGain(): number {
    if (this.settings.muted || !this.settings.musicEnabled || this.isBgmSuppressed()) return 0;
    return Math.max(
      0,
      Math.min(1, this.settings.masterVolume * this.settings.musicVolume * this.duckMultiplier)
    );
  }

  public getEffectiveSfxGain(): number {
    if (this.settings.muted || !this.settings.sfxEnabled) return 0;
    return Math.max(0, Math.min(1, this.settings.masterVolume * this.settings.sfxVolume));
  }

  public isUnlocked(): boolean {
    return this.unlocked;
  }

  public isBgmSuppressed(): boolean {
    if (this.activeBattleCount > 0 || this.activeBattleLockIds.size > 0) {
      return true;
    }
    if (isNoBgmRoute(this.currentRoutePath)) {
      return true;
    }
    if (typeof window !== 'undefined' && window.location?.pathname) {
      if (isNoBgmRoute(window.location.pathname)) {
        return true;
      }
    }
    return false;
  }

  public getActiveBattleCount(): number {
    return this.activeBattleCount + this.activeBattleLockIds.size;
  }

  public enterBattleMode(lockId?: string): void {
    if (lockId) {
      this.activeBattleLockIds.add(lockId);
    } else {
      this.activeBattleCount += 1;
    }
    this.notifyTrack();
    this.fadeOutAndStopAllBgm(180);
  }

  public exitBattleMode(lockId?: string): void {
    if (lockId) {
      this.activeBattleLockIds.delete(lockId);
    } else {
      this.activeBattleCount = Math.max(0, this.activeBattleCount - 1);
    }
    this.notifyTrack();
    // Only resume BGM if neither battle lock nor no-BGM route is active
    if (this.isBgmSuppressed()) {
      this.fadeOutAndStopAllBgm(180);
    } else {
      this.syncDesiredTrack();
    }
  }

  public getDesiredTrack(): BgmTrackKey | null {
    if (this.isBgmSuppressed()) {
      return null;
    }
    if (this.overrideStack.length > 0) {
      const top = this.overrideStack[this.overrideStack.length - 1].track;
      if (top === 'draft' || top === 'battle') return null;
      return top;
    }
    return this.routeTrack;
  }

  public getActiveTrack(): BgmTrackKey | null {
    if (this.isBgmSuppressed()) return null;
    return this.activeTrack || this.getDesiredTrack();
  }

  public isTrackFailed(track: BgmTrackKey): boolean {
    return this.failedTracks.has(track);
  }

  public getLoadedSfxCount(): number {
    return this.sfxBufferCache.size;
  }

  public getCachedSfxLeadTrimMs(key: CanonicalSfxKey): number | null {
    const cached = this.sfxBufferCache.get(key);
    if (!cached) return null;
    return Math.round(cached.startOffsetSec * 1000);
  }

  public markTrackFailedForTests(track: BgmTrackKey): void {
    this.failedTracks.add(track);
  }

  public resetForTests(): void {
    this.stopAllBgmImmediate();
    this.failedTracks.clear();
    this.failedSfx.clear();
    this.sfxBufferCache.clear();
    this.sfxLoadingPromises.clear();
    this.sfxPreloadTriggered = false;
    this.overrideStack = [];
    this.currentRoutePath = 'home';
    this.routeTrack = 'hub';
    this.activeBattleCount = 0;
    this.activeBattleLockIds.clear();
    this.activeTrack = null;
    this.activeAudio = null;
    this.duckMultiplier = 1;
    if (this.duckTimeout) {
      clearTimeout(this.duckTimeout);
      this.duckTimeout = null;
    }
    this.lastSfxMs.clear();
    this.playedMatchStartKeys.clear();
    this.settings = { ...DEFAULT_ENGINE_SETTINGS };
  }

  /**
   * Play `sfx-match-start` at most once per unique matchKey (StrictMode & Realtime-safe).
   */
  public playMatchStartOnce(matchKey: string, options: PlaySfxOptions = {}): boolean {
    const cleanKey = String(matchKey || '').trim();
    if (!cleanKey) return false;
    if (this.playedMatchStartKeys.has(cleanKey)) return false;
    this.playedMatchStartKeys.add(cleanKey);
    if (this.playedMatchStartKeys.size > 60) {
      const oldest = this.playedMatchStartKeys.values().next().value;
      if (oldest !== undefined) this.playedMatchStartKeys.delete(oldest);
    }
    return this.playSfx('sfx-match-start', options);
  }

  public init(): void {
    if (
      this.listenersAttached ||
      typeof window === 'undefined' ||
      typeof window.addEventListener !== 'function'
    ) {
      return;
    }
    this.listenersAttached = true;

    const handleFirstGesture = () => {
      this.unlock();
      window.removeEventListener('pointerdown', handleFirstGesture);
      window.removeEventListener('touchstart', handleFirstGesture);
      window.removeEventListener('keydown', handleFirstGesture);
    };

    window.addEventListener('pointerdown', handleFirstGesture, { passive: true });
    window.addEventListener('touchstart', handleFirstGesture, { passive: true });
    window.addEventListener('keydown', handleFirstGesture, { passive: true });
    window.addEventListener('storage', this.handleStorageSync);

    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      this.isTabHidden = Boolean(document.hidden);
      document.addEventListener('visibilitychange', this.handleVisibilityChange);
    }
  }

  private handleStorageSync = (event: StorageEvent): void => {
    if (
      event.key !== MUSIC_ENABLED_STORAGE_KEY &&
      event.key !== SFX_ENABLED_STORAGE_KEY &&
      event.key !== AUDIO_ENGINE_STORAGE_KEY &&
      event.key !== LEGACY_SOUND_STORAGE_KEY
    ) {
      return;
    }
    this.settings = this.loadSettings();
    this.applyActiveBgmVolume(true);
    this.notifySettings();
  };

  private handleVisibilityChange = (): void => {
    if (typeof document === 'undefined') return;
    this.isTabHidden = Boolean(document.hidden);
    if (this.isTabHidden) {
      if (this.activeAudio && !this.activeAudio.paused) {
        this.pausedForHidden = true;
        this.fadeAudioElement(this.activeAudio, 0, 260, true);
      }
    } else if (this.pausedForHidden) {
      this.pausedForHidden = false;
      const targetVol = this.getEffectiveMusicGain();
      if (this.unlocked && !this.isBgmSuppressed() && targetVol > 0.001) {
        this.syncDesiredTrack();
      }
    }
  };

  public unlock(): AudioContext | null {
    this.unlocked = true;
    const ctx = this.ensureStudioBus();
    if (!this.isBgmSuppressed()) {
      this.syncDesiredTrack();
    } else {
      this.fadeOutAndStopAllBgm(150);
    }
    // Performance: Do NOT eagerly preload 26+ MB of SFX MP3 files on first click.
    // Procedural UI SFX (Warm Triad Bounce, Soft Major Triad, Match Start, Char Pick)
    // play instantaneously with zero network traffic, and file-backed SFX load lazily on demand.
    this.sfxPreloadTriggered = true;
    return ctx;
  }

  public setRouteTrack(routeOrPath: string): BgmTrackKey | null {
    this.currentRoutePath = String(routeOrPath || 'home');
    const next = resolveBgmTrackForRoute(this.currentRoutePath);
    this.routeTrack = next;
    this.notifyTrack();
    if (this.isBgmSuppressed() || next === null) {
      this.fadeOutAndStopAllBgm(180);
    } else {
      this.syncDesiredTrack();
    }
    return this.getDesiredTrack();
  }

  public setBgmTrack(track: BgmTrackKey | null): BgmTrackKey | null {
    if (track === 'draft' || track === 'battle' || track === null) {
      this.routeTrack = null;
      this.notifyTrack();
      this.fadeOutAndStopAllBgm(180);
      return null;
    }
    this.routeTrack = track;
    this.notifyTrack();
    if (this.isBgmSuppressed()) {
      this.fadeOutAndStopAllBgm(180);
    } else {
      this.syncDesiredTrack();
    }
    return this.getDesiredTrack();
  }

  public pushBgmOverride(id: string, track: BgmTrackKey): void {
    if (track === 'draft' || track === 'battle') {
      this.fadeOutAndStopAllBgm(180);
      return;
    }
    const filtered = this.overrideStack.filter((item) => item.id !== id);
    filtered.push({ id, track });
    this.overrideStack = filtered;
    this.notifyTrack();
    if (this.isBgmSuppressed()) {
      this.fadeOutAndStopAllBgm(180);
    } else {
      this.syncDesiredTrack();
    }
  }

  public popBgmOverride(id: string): void {
    const next = this.overrideStack.filter((item) => item.id !== id);
    if (next.length === this.overrideStack.length) return;
    this.overrideStack = next;
    this.notifyTrack();
    if (this.isBgmSuppressed()) {
      this.fadeOutAndStopAllBgm(180);
    } else {
      this.syncDesiredTrack();
    }
  }

  private resolveAvailableTrack(requested: BgmTrackKey | null): BgmTrackKey | null {
    if (!requested || requested === 'draft' || requested === 'battle') return null;
    if (!this.failedTracks.has(requested)) return requested;
    if (requested !== 'hub' && !this.failedTracks.has('hub')) return 'hub';
    return null;
  }

  private getOrCreateTrackElement(track: BgmTrackKey): HTMLAudioElement | null {
    if (track === 'draft' || track === 'battle') return null;
    const url = (BGM_TRACK_URLS as Record<string, string | undefined>)[track];
    if (!url || typeof window === 'undefined' || typeof window.Audio !== 'function') {
      return null;
    }
    const existing = this.trackAudioPool.get(track);
    if (existing) return existing;

    try {
      const audio = new window.Audio(resolveAssetUrl(url));
      audio.loop = true;
      audio.preload = 'metadata';
      audio.volume = 0;
      audio.addEventListener('error', () => {
        this.handleTrackLoadFailure(track, audio);
      });
      this.trackAudioPool.set(track, audio);
      return audio;
    } catch {
      this.failedTracks.add(track);
      return null;
    }
  }

  private handleTrackLoadFailure(track: BgmTrackKey, audio: HTMLAudioElement): void {
    this.failedTracks.add(track);
    this.cancelFade(audio);
    try {
      audio.pause();
    } catch {
      // Silent
    }
    if (this.activeAudio === audio) {
      this.activeAudio = null;
      this.activeTrack = null;
    }
    // Gracefully fall back to bgm-hub.mp3 if another track 404s/fails (never on suppressed routes)
    if (
      track !== 'hub' &&
      !this.failedTracks.has('hub') &&
      this.unlocked &&
      !this.isTabHidden &&
      !this.isBgmSuppressed()
    ) {
      this.syncDesiredTrack();
    }
  }

  private cancelFade(audio: HTMLAudioElement): void {
    const timer = this.fadeTimers.get(audio);
    if (timer !== undefined) {
      clearInterval(timer);
      this.fadeTimers.delete(audio);
    }
  }

  /**
   * Smooth exponential volume fade over `durationMs` (default 800ms).
   */
  private fadeAudioElement(
    audio: HTMLAudioElement,
    targetVol: number,
    durationMs = BGM_CROSSFADE_MS,
    pauseOnZero = false,
    resetTimeOnPause = false
  ): void {
    this.cancelFade(audio);
    const clampedTarget = Math.max(0, Math.min(1, targetVol));
    const startVol = Math.max(0, Math.min(1, Number(audio.volume || 0)));

    if (durationMs <= 20 || Math.abs(clampedTarget - startVol) < 0.005) {
      audio.volume = clampedTarget;
      if (pauseOnZero && clampedTarget <= 0.001) {
        try {
          audio.pause();
          if (resetTimeOnPause) audio.currentTime = 0;
        } catch {
          // Silent
        }
      }
      return;
    }

    const stepMs = 25;
    const totalSteps = Math.max(1, Math.round(durationMs / stepMs));
    let step = 0;

    const timer = window.setInterval(() => {
      step += 1;
      const t = Math.min(1, step / totalSteps);
      // Exponential curve feels natural to human hearing (decibel perception)
      const curved =
        clampedTarget > startVol
          ? startVol + (clampedTarget - startVol) * (t * t)
          : clampedTarget + (startVol - clampedTarget) * ((1 - t) * (1 - t));

      audio.volume = Math.max(0, Math.min(1, curved));

      if (step >= totalSteps) {
        this.cancelFade(audio);
        audio.volume = clampedTarget;
        if (pauseOnZero && clampedTarget <= 0.001) {
          try {
            audio.pause();
            if (resetTimeOnPause) audio.currentTime = 0;
          } catch {
            // Silent
          }
        }
      }
    }, stepMs);

    this.fadeTimers.set(audio, timer);
  }

  private stopAllBgmImmediate(): void {
    this.trackAudioPool.forEach((audio) => {
      this.cancelFade(audio);
      try {
        audio.volume = 0;
        audio.pause();
        audio.currentTime = 0;
      } catch {
        // Silent
      }
    });
  }

  private fadeOutAndStopAllBgm(fadeMs = 150): void {
    this.transitionSeq += 1;
    this.activeTrack = null;
    this.activeAudio = null;
    this.trackAudioPool.forEach((audio) => {
      if (!audio.paused || audio.volume > 0) {
        this.fadeAudioElement(audio, 0, fadeMs, true, true);
      } else {
        try {
          audio.volume = 0;
          audio.pause();
          audio.currentTime = 0;
        } catch {
          // Silent
        }
      }
    });
  }

  private applyActiveBgmVolume(allowStart = false): void {
    if (this.isBgmSuppressed()) {
      this.fadeOutAndStopAllBgm(180);
      return;
    }
    const targetVol = this.getEffectiveMusicGain();
    if (this.isTabHidden || !this.unlocked || targetVol <= 0.001) {
      this.trackAudioPool.forEach((audio) => {
        if (!audio.paused) {
          this.fadeAudioElement(audio, 0, 260, true);
        }
      });
      return;
    }

    if (allowStart && (!this.activeAudio || this.activeAudio.paused)) {
      this.syncDesiredTrack();
      return;
    }

    if (this.activeAudio) {
      this.fadeAudioElement(this.activeAudio, targetVol, 220, false);
    }
  }

  private syncDesiredTrack(): boolean {
    if (this.isBgmSuppressed()) {
      this.fadeOutAndStopAllBgm(180);
      return false;
    }

    const desired = this.resolveAvailableTrack(this.getDesiredTrack());
    const targetVol = this.getEffectiveMusicGain();

    if (!desired || this.isTabHidden || !this.unlocked || targetVol <= 0.001) {
      this.fadeOutAndStopAllBgm(desired ? 260 : 180);
      return false;
    }

    if (this.failedTracks.has(desired)) {
      return false;
    }

    const nextAudio = this.getOrCreateTrackElement(desired);
    if (!nextAudio) return false;

    const seq = ++this.transitionSeq;

    // Guarantee strictly ONE BGM track plays: fade out every other track element
    this.trackAudioPool.forEach((audio, key) => {
      if (key !== desired && audio !== nextAudio) {
        if (!audio.paused || audio.volume > 0) {
          this.fadeAudioElement(audio, 0, BGM_CROSSFADE_MS, true);
        }
      }
    });

    const isSameTrack = this.activeTrack === desired && this.activeAudio === nextAudio;
    this.activeTrack = desired;
    this.activeAudio = nextAudio;

    nextAudio.muted = false;

    if (!isSameTrack || nextAudio.paused) {
      // Restart victory fanfare from the beginning whenever entering Victory
      if (desired === 'victory') {
        try {
          nextAudio.currentTime = 0;
        } catch {
          // Ignore seek before metadata loaded
        }
      }
      if (nextAudio.paused) {
        nextAudio.volume = 0;
      }
      try {
        const playPromise = nextAudio.play();
        if (playPromise && typeof playPromise.then === 'function') {
          playPromise
            .then(() => {
              if (seq !== this.transitionSeq || this.isTabHidden) {
                this.fadeAudioElement(nextAudio, 0, 200, true);
                return;
              }
              this.fadeAudioElement(nextAudio, this.getEffectiveMusicGain(), BGM_CROSSFADE_MS, false);
            })
            .catch((err) => {
              // If the file is missing/corrupt (NotSupportedError), silently fall back to hub
              const name = String(err?.name || '');
              if (name === 'NotSupportedError' || nextAudio.error) {
                this.handleTrackLoadFailure(desired, nextAudio);
              }
            });
        } else {
          this.fadeAudioElement(nextAudio, targetVol, BGM_CROSSFADE_MS, false);
        }
      } catch {
        // Ignore autoplay rejection until user gesture
        return false;
      }
    } else {
      this.fadeAudioElement(nextAudio, targetVol, 280, false);
    }

    return true;
  }

  /**
   * Temporarily duck BGM volume by `amount` (default 35% -> 0.65 multiplier) for `durationMs` (default 700ms).
   * Clean no-op when BGM is suppressed or not actively playing so SFX & cries stay at full volume.
   */
  public duckBgm(amount = DEFAULT_DUCK_AMOUNT, durationMs = DEFAULT_DUCK_DURATION_MS): void {
    if (this.isBgmSuppressed() || !this.activeAudio || this.activeAudio.paused) {
      this.duckMultiplier = 1;
      return;
    }
    const safeAmount = Math.max(0.05, Math.min(0.85, Number(amount) || DEFAULT_DUCK_AMOUNT));
    this.duckMultiplier = Math.max(0.15, 1 - safeAmount);

    if (this.activeAudio && !this.activeAudio.paused) {
      this.fadeAudioElement(this.activeAudio, this.getEffectiveMusicGain(), 90, false);
    }

    if (this.duckTimeout) {
      clearTimeout(this.duckTimeout);
    }

    this.duckTimeout = setTimeout(() => {
      this.duckMultiplier = 1;
      this.duckTimeout = null;
      if (this.activeAudio && !this.activeAudio.paused && !this.isTabHidden) {
        this.fadeAudioElement(this.activeAudio, this.getEffectiveMusicGain(), 320, false);
      }
    }, Math.max(180, Number(durationMs) || DEFAULT_DUCK_DURATION_MS));
  }

  // =========================================================================
  // STUDIO WEB AUDIO BUS (WARM LOW-PASS + COMPRESSOR + SHORT STEREO ROOM TAIL)
  // =========================================================================
  public ensureStudioBus(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return null;

    if (!this.ctx) {
      try {
        const ctx = new Ctx();
        const input = ctx.createGain();
        input.gain.setValueAtTime(1, ctx.currentTime);

        // Warm master low-pass prevents harsh digital aliasing / piercing highs
        const warmLp = ctx.createBiquadFilter();
        warmLp.type = 'lowpass';
        warmLp.frequency.setValueAtTime(7600, ctx.currentTime);
        warmLp.Q.setValueAtTime(0.65, ctx.currentTime);

        // Soft studio dynamics compressor prevents mobile speaker clipping
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.setValueAtTime(-14, ctx.currentTime);
        comp.knee.setValueAtTime(18, ctx.currentTime);
        comp.ratio.setValueAtTime(5, ctx.currentTime);
        comp.attack.setValueAtTime(0.004, ctx.currentTime);
        comp.release.setValueAtTime(0.18, ctx.currentTime);

        const master = ctx.createGain();
        master.gain.setValueAtTime(0.95, ctx.currentTime);

        // Dry path
        input.connect(warmLp);
        warmLp.connect(comp);
        comp.connect(master);
        master.connect(ctx.destination);

        // Subtle short room reverb / stereo-style dual delay send (~14% wet)
        try {
          const wetFilter = ctx.createBiquadFilter();
          wetFilter.type = 'lowpass';
          wetFilter.frequency.setValueAtTime(2400, ctx.currentTime);

          const delayA = ctx.createDelay(0.2);
          delayA.delayTime.setValueAtTime(0.026, ctx.currentTime);
          const delayB = ctx.createDelay(0.2);
          delayB.delayTime.setValueAtTime(0.043, ctx.currentTime);

          const wetGain = ctx.createGain();
          wetGain.gain.setValueAtTime(0.14, ctx.currentTime);

          const fbGain = ctx.createGain();
          fbGain.gain.setValueAtTime(0.16, ctx.currentTime);

          warmLp.connect(wetFilter);
          wetFilter.connect(delayA);
          wetFilter.connect(delayB);
          delayA.connect(wetGain);
          delayB.connect(wetGain);
          delayA.connect(fbGain);
          fbGain.connect(delayB);
          wetGain.connect(comp);
        } catch {
          // Environments with minimal Web Audio mocks still run dry bus cleanly
        }

        this.ctx = ctx;
        this.sfxInput = input;
        this.warmFilter = warmLp;
        this.compressor = comp;
        this.masterGain = master;
      } catch {
        return null;
      }
    }

    if (this.ctx.state === 'suspended' && this.unlocked) {
      this.ctx.resume().catch(() => {});
    }

    return this.ctx;
  }

  public getStudioDestination(): AudioNode | null {
    this.ensureStudioBus();
    return this.sfxInput || this.compressor || null;
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const len = Math.max(1, Math.floor(ctx.sampleRate * 1.0));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    // Slightly pink-tilted noise sounds warmer and more organic than raw white static
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < len; i += 1) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.95 * b2 + white * 0.048;
      data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.48) * 0.85));
    }
    this.noiseBuffer = buf;
    return buf;
  }

  private getWhiteNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.whiteNoiseBuffer && this.whiteNoiseBuffer.sampleRate === ctx.sampleRate) {
      return this.whiteNoiseBuffer;
    }
    const len = Math.max(1, Math.floor(ctx.sampleRate * 0.05));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }
    this.whiteNoiseBuffer = buf;
    return buf;
  }

  /**
   * Built-in zero-ring procedural fallback for `sfx-match-start`:
   * Cmaj9 Ascending Celesta-Harp Arpeggio (LP 4400 Hz, Q = 0.707, dry output).
   */
  private playMatchStartProcedural(ctx: AudioContext, vol: number): boolean {
    const dryDest = this.masterGain || ctx.destination;
    if (!dryDest) return false;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(4400, ctx.currentTime);
    filter.Q.setValueAtTime(0.707, ctx.currentTime);
    filter.connect(dryDest);

    const baseTime = ctx.currentTime;
    let activeNodes = 0;
    const trackEnd = (osc: OscillatorNode, gain: GainNode) => {
      activeNodes += 1;
      osc.onended = () => {
        try {
          osc.disconnect();
          gain.disconnect();
        } catch {
          // Ignore disconnect errors
        }
        activeNodes -= 1;
        if (activeNodes <= 0) {
          try {
            filter.disconnect();
          } catch {
            // Ignore
          }
        }
      };
    };

    const spawnSine = (freq: number, startMs: number, durMs: number, peak: number, attackMs = 6.5) => {
      const t0 = baseTime + startMs / 1000;
      const dur = Math.max(0.04, durMs / 1000);
      const tAtk = t0 + Math.min(attackMs / 1000, dur * 0.45);
      const tEnd = t0 + dur;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t0);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(Math.max(0.0005, peak * vol), tAtk);
      g.gain.exponentialRampToValueAtTime(0.0001, tEnd);

      osc.connect(g);
      g.connect(filter);
      trackEnd(osc, g);
      osc.start(t0);
      osc.stop(tEnd + 0.02);
    };

    // Soft warm sub-swell (C3 + G3 pure sines, 350ms fade-in, ~1.2s decay)
    spawnSine(130.81, 0, 1550, 0.085, 350);
    spawnSine(196.0, 0, 1500, 0.065, 350);

    // Pure-harmonic celesta-harp arpeggio (fundamental + 2nd harmonic at 0.22x decaying faster)
    const arpNotes = [
      { freq: 261.63, startMs: 0 },
      { freq: 329.63, startMs: 62 },
      { freq: 392.0, startMs: 126 },
      { freq: 493.88, startMs: 194 },
      { freq: 587.33, startMs: 268 },
      { freq: 783.99, startMs: 348 },
    ];
    for (const n of arpNotes) {
      spawnSine(n.freq, n.startMs, 780, 0.145, 6.5);
      spawnSine(n.freq * 2, n.startMs, 420, 0.145 * 0.22, 6.5);
    }

    // Resolving Cmaj9 chord bloom (+435ms to +540ms staggered, clean decay to ~2.0s)
    const bloomNotes = [
      { freq: 523.25, startMs: 435, gain: 0.135 },
      { freq: 659.25, startMs: 462, gain: 0.12 },
      { freq: 783.99, startMs: 490, gain: 0.11 },
      { freq: 1046.5, startMs: 516, gain: 0.09 },
      { freq: 1174.66, startMs: 540, gain: 0.048 },
    ];
    for (const b of bloomNotes) {
      spawnSine(b.freq, b.startMs, 1460, b.gain, 18);
    }

    this.duckBgm(DEFAULT_DUCK_AMOUNT, DEFAULT_DUCK_DURATION_MS);
    return true;
  }

  /**
   * Built-in zero-ring procedural fallback for `sfx-char-pick`:
   * Crisp 4-layer tactile snap-thock (LP 3100 Hz, Q = 0.707, ±4% pitch jitter).
   */
  private playCharPickProcedural(ctx: AudioContext, vol: number, pitchScale = 1): boolean {
    const dryDest = this.masterGain || ctx.destination;
    if (!dryDest) return false;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(3100, ctx.currentTime);
    filter.Q.setValueAtTime(0.707, ctx.currentTime);
    filter.connect(dryDest);

    const jitter = (0.96 + Math.random() * 0.08) * pitchScale;
    const baseTime = ctx.currentTime;
    let activeNodes = 0;
    const release = (srcNode: AudioNode, gainNode: AudioNode, extraNode?: AudioNode) => {
      activeNodes += 1;
      (srcNode as AudioScheduledSourceNode).onended = () => {
        try {
          srcNode.disconnect();
          gainNode.disconnect();
          extraNode?.disconnect();
        } catch {
          // Ignore
        }
        activeNodes -= 1;
        if (activeNodes <= 0) {
          try {
            filter.disconnect();
          } catch {
            // Ignore
          }
        }
      };
    };

    // Layer 1 (Front snap): 15ms cached white-noise burst through bandpass (1750 Hz, Q = 0.95)
    try {
      const noiseSrc = ctx.createBufferSource();
      noiseSrc.buffer = this.getWhiteNoiseBuffer(ctx);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1750 * jitter, baseTime);
      bp.Q.setValueAtTime(0.95, baseTime);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.0001, baseTime);
      ng.gain.linearRampToValueAtTime(0.11 * vol, baseTime + 0.002);
      ng.gain.exponentialRampToValueAtTime(0.0001, baseTime + 0.015);
      noiseSrc.connect(bp);
      bp.connect(ng);
      ng.connect(filter);
      release(noiseSrc, ng, bp);
      noiseSrc.start(baseTime);
      noiseSrc.stop(baseTime + 0.02);
    } catch {
      // Skip noise layer on minimal mocks
    }

    const spawnGlide = (f0: number, f1: number, startMs: number, durMs: number, peak: number) => {
      const t0 = baseTime + startMs / 1000;
      const dur = Math.max(0.014, durMs / 1000);
      const tEnd = t0 + dur;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f0 * jitter, t0);
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, f1 * jitter), tEnd);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(Math.max(0.0005, peak * vol), t0 + 0.0025);
      g.gain.exponentialRampToValueAtTime(0.0001, tEnd);

      osc.connect(g);
      g.connect(filter);
      release(osc, g);
      osc.start(t0);
      osc.stop(tEnd + 0.012);
    };

    // Layer 2 (Woody click transient): 580 -> 190 Hz over 18ms
    spawnGlide(580, 190, 0, 18, 0.16);
    // Layer 3 (Slot thock body): +4ms, 295 -> 112 Hz over 55ms
    spawnGlide(295, 112, 4, 55, 0.22);
    // Layer 4 (Micro-latch settle): +24ms, 420 -> 185 Hz over 30ms
    spawnGlide(420, 185, 24, 30, 0.085);

    return true;
  }

  private getPinkNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.pinkNoiseBuffer && this.pinkNoiseBuffer.sampleRate === ctx.sampleRate) {
      return this.pinkNoiseBuffer;
    }
    const len = Math.floor(ctx.sampleRate * 2.0);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    // Paul Kellet's pink noise filter (-3dB/octave warm stadium room noise)
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < len; i += 1) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11));
      b6 = white * 0.115926;
    }
    this.pinkNoiseBuffer = buf;
    return buf;
  }

  /**
   * PokéRaid zero-ring helper: pure sine through a flat low-Q lowpass (Q <= 0.85, cap <= 3.8 kHz),
   * smooth attack/release, nodes disconnected in `onended`.
   */
  private raidSine(
    ctx: AudioContext,
    opts: {
      start: number;
      dur: number;
      f0: number;
      f1?: number;
      peak: number;
      lpHz: number;
      attack?: number;
    }
  ): void {
    const dest = this.masterGain || ctx.destination;
    const t0 = opts.start;
    const t1 = t0 + opts.dur;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(Math.min(3800, opts.lpHz), t0);
    lp.Q.setValueAtTime(0.707, t0);
    lp.connect(dest);
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(opts.f0, t0);
    if (opts.f1 && opts.f1 !== opts.f0) {
      osc.frequency.exponentialRampToValueAtTime(opts.f1, t1);
    }
    const g = ctx.createGain();
    const atk = opts.attack ?? 0.008;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(Math.max(0.001, opts.peak), t0 + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, t1);
    osc.connect(g);
    g.connect(lp);
    osc.onended = () => {
      try {
        osc.disconnect();
        g.disconnect();
        lp.disconnect();
      } catch {
        // Ignore
      }
    };
    osc.start(t0);
    osc.stop(t1 + 0.02);
  }

  private raidNoise(
    ctx: AudioContext,
    opts: {
      start: number;
      dur: number;
      type: BiquadFilterType;
      f0: number;
      f1: number;
      q: number;
      peak: number;
      attack?: number;
    }
  ): void {
    const dest = this.masterGain || ctx.destination;
    const t0 = opts.start;
    const t1 = t0 + opts.dur;
    try {
      const src = ctx.createBufferSource();
      src.buffer = this.getPinkNoiseBuffer(ctx);
      const f = ctx.createBiquadFilter();
      f.type = opts.type;
      f.frequency.setValueAtTime(Math.min(3800, opts.f0), t0);
      f.frequency.exponentialRampToValueAtTime(Math.min(3800, opts.f1), t1);
      f.Q.setValueAtTime(Math.min(0.85, opts.q), t0);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(Math.max(0.001, opts.peak), t0 + (opts.attack ?? 0.02));
      g.gain.exponentialRampToValueAtTime(0.0001, t1);
      src.connect(f);
      f.connect(g);
      g.connect(dest);
      src.onended = () => {
        try {
          src.disconnect();
          f.disconnect();
          g.disconnect();
        } catch {
          // Ignore
        }
      };
      src.start(t0);
      src.stop(t1 + 0.02);
    } catch {
      // Ignore on minimal mocks
    }
  }

  /** `sfx-raid-boss-spawn` — sky-portal rumble (sine 95 -> 38 Hz + LP noise 180 Hz, 700ms). */
  private playRaidBossSpawnProcedural(ctx: AudioContext, vol: number): boolean {
    const t0 = ctx.currentTime + 0.004;
    this.raidSine(ctx, { start: t0, dur: 0.7, f0: 95, f1: 38, peak: 0.36 * vol, lpHz: 240, attack: 0.05 });
    this.raidNoise(ctx, { start: t0, dur: 0.7, type: 'lowpass', f0: 180, f1: 180, q: 0.707, peak: 0.12 * vol, attack: 0.08 });
    return true;
  }

  /** `sfx-raid-dodge` — brisk airy dash whoosh (bandpass noise 420 -> 1300 Hz, Q 0.75, 130ms). */
  private playRaidDodgeProcedural(ctx: AudioContext, vol: number, rateScale = 1): boolean {
    const t0 = ctx.currentTime + 0.004;
    const r = Math.max(0.8, Math.min(1.25, Number(rateScale) || 1));
    this.raidNoise(ctx, { start: t0, dur: 0.13, type: 'bandpass', f0: 420 * r, f1: 1300 * r, q: 0.75, peak: 0.16 * vol, attack: 0.018 });
    return true;
  }

  /** `sfx-raid-perfect-dodge` — warm harmonic dyad (sine E5 -> B5, LP 2200 Hz, 150ms). */
  private playRaidPerfectDodgeProcedural(ctx: AudioContext, vol: number): boolean {
    const t0 = ctx.currentTime + 0.004;
    this.raidSine(ctx, { start: t0, dur: 0.15, f0: 659.25, peak: 0.14 * vol, lpHz: 2200, attack: 0.006 });
    this.raidSine(ctx, { start: t0 + 0.04, dur: 0.13, f0: 987.77, peak: 0.1 * vol, lpHz: 2200, attack: 0.006 });
    return true;
  }

  /** `sfx-raid-telegraph` — low soft warning thump (sine 180 -> 150 Hz, LP 450 Hz, 90ms, peak 0.09). */
  private playRaidTelegraphProcedural(ctx: AudioContext, vol: number): boolean {
    const t0 = ctx.currentTime + 0.004;
    this.raidSine(ctx, { start: t0, dur: 0.09, f0: 180, f1: 150, peak: 0.09 * vol, lpHz: 450, attack: 0.008 });
    return true;
  }

  /** `sfx-raid-beam-charge` — rising warm filtered swell (160 -> 580 Hz, 700ms). */
  private playRaidBeamChargeProcedural(ctx: AudioContext, vol: number): boolean {
    const t0 = ctx.currentTime + 0.004;
    this.raidSine(ctx, { start: t0, dur: 0.7, f0: 160, f1: 580, peak: 0.12 * vol, lpHz: 900, attack: 0.12 });
    this.raidNoise(ctx, { start: t0, dur: 0.7, type: 'lowpass', f0: 300, f1: 1400, q: 0.707, peak: 0.05 * vol, attack: 0.15 });
    return true;
  }

  /** `sfx-raid-boss-enrage` — double low heartbeat sub-pulse (65 Hz + soft 130 Hz, LP 260 Hz). */
  private playRaidBossEnrageProcedural(ctx: AudioContext, vol: number): boolean {
    const t0 = ctx.currentTime + 0.004;
    [0, 0.28].forEach((offset) => {
      this.raidSine(ctx, { start: t0 + offset, dur: 0.22, f0: 65, f1: 55, peak: 0.34 * vol, lpHz: 260, attack: 0.02 });
      this.raidSine(ctx, { start: t0 + offset, dur: 0.18, f0: 130, f1: 110, peak: 0.1 * vol, lpHz: 260, attack: 0.02 });
    });
    return true;
  }

  /** `sfx-raid-shield-up` — resonant warm crystalline barrier rise (pure sines C4 -> G4 -> C5, LP 1650 Hz). */
  private playRaidShieldUpProcedural(ctx: AudioContext, vol: number): boolean {
    const t0 = ctx.currentTime + 0.004;
    this.raidSine(ctx, { start: t0, dur: 0.45, f0: 130.81, f1: 196.0, peak: 0.22 * vol, lpHz: 620, attack: 0.03 });
    this.raidSine(ctx, { start: t0 + 0.08, dur: 0.42, f0: 261.63, f1: 392.0, peak: 0.16 * vol, lpHz: 1450, attack: 0.025 });
    this.raidSine(ctx, { start: t0 + 0.18, dur: 0.48, f0: 392.0, f1: 523.25, peak: 0.14 * vol, lpHz: 1650, attack: 0.03 });
    this.raidNoise(ctx, { start: t0, dur: 0.5, type: 'bandpass', f0: 500, f1: 1200, q: 0.75, peak: 0.05 * vol, attack: 0.06 });
    return true;
  }

  /** `sfx-raid-shield-break` — punchy sub-bass drop + warm glassy scatter burst (zero metallic FM). */
  private playRaidShieldBreakProcedural(ctx: AudioContext, vol: number): boolean {
    const t0 = ctx.currentTime + 0.004;
    this.raidSine(ctx, { start: t0, dur: 0.48, f0: 155, f1: 44, peak: 0.36 * vol, lpHz: 320, attack: 0.008 });
    this.raidNoise(ctx, { start: t0, dur: 0.34, type: 'lowpass', f0: 2800, f1: 420, q: 0.707, peak: 0.22 * vol, attack: 0.006 });
    // Warm celebratory C-major triad shimmer (C5 -> E5 -> G5, capped at 1950 Hz)
    const triad = [523.25, 659.25, 783.99];
    triad.forEach((f, idx) => {
      this.raidSine(ctx, { start: t0 + 0.07 + idx * 0.055, dur: 0.36, f0: f, f1: f * 1.005, peak: 0.12 * vol, lpHz: 1950, attack: 0.01 });
    });
    return true;
  }

  /** `sfx-raid-revive-tick` — gentle warm harmonic pulse while charging a teammate revive ring. */
  private playRaidReviveTickProcedural(ctx: AudioContext, vol: number, pScale = 1): boolean {
    const t0 = ctx.currentTime + 0.004;
    const base = 440 * Math.max(0.85, Math.min(1.25, pScale));
    this.raidSine(ctx, { start: t0, dur: 0.14, f0: base, f1: base * 1.12, peak: 0.13 * vol, lpHz: 1250, attack: 0.01 });
    this.raidSine(ctx, { start: t0 + 0.02, dur: 0.12, f0: base * 1.5, f1: base * 1.5, peak: 0.06 * vol, lpHz: 1450, attack: 0.012 });
    return true;
  }

  /** `sfx-raid-revive-complete` — uplifting warm major chord bloom (C4 -> E4 -> G4 -> C5, LP 1800 Hz). */
  private playRaidReviveCompleteProcedural(ctx: AudioContext, vol: number): boolean {
    const t0 = ctx.currentTime + 0.004;
    const notes = [261.63, 329.63, 392.0, 523.25];
    notes.forEach((f, i) => {
      this.raidSine(ctx, { start: t0 + i * 0.065, dur: 0.42, f0: f, f1: f, peak: 0.15 * vol, lpHz: 1800, attack: 0.015 });
    });
    this.raidNoise(ctx, { start: t0 + 0.05, dur: 0.35, type: 'lowpass', f0: 900, f1: 1800, q: 0.707, peak: 0.04 * vol, attack: 0.04 });
    return true;
  }

  /** `sfx-raid-cone-cleave` — deep sweeping wind-blade whoosh + low thud (LP <= 2100 Hz). */
  private playRaidConeCleaveProcedural(ctx: AudioContext, vol: number, pScale = 1): boolean {
    const t0 = ctx.currentTime + 0.004;
    this.raidSine(ctx, { start: t0, dur: 0.34, f0: 140 * pScale, f1: 58 * pScale, peak: 0.28 * vol, lpHz: 420, attack: 0.012 });
    this.raidNoise(ctx, { start: t0, dur: 0.42, type: 'bandpass', f0: 420, f1: 1850, q: 0.8, peak: 0.2 * vol, attack: 0.025 });
    return true;
  }

  /** `sfx-raid-wipe-blast` — heavy cataclysmic shockwave sub-boom + lowpass rumble (zero harsh treble). */
  private playRaidWipeBlastProcedural(ctx: AudioContext, vol: number): boolean {
    const t0 = ctx.currentTime + 0.004;
    this.raidSine(ctx, { start: t0, dur: 0.85, f0: 125, f1: 36, peak: 0.4 * vol, lpHz: 280, attack: 0.01 });
    this.raidSine(ctx, { start: t0 + 0.04, dur: 0.65, f0: 210, f1: 62, peak: 0.2 * vol, lpHz: 480, attack: 0.015 });
    this.raidNoise(ctx, { start: t0, dur: 0.78, type: 'lowpass', f0: 1600, f1: 240, q: 0.707, peak: 0.26 * vol, attack: 0.01 });
    return true;
  }

  /** `sfx-raid-sync-ready` — warm uplifting rising triad shimmer (C5 -> E5 -> G5, LP 2600 Hz, 360ms). */
  private playRaidSyncReadyProcedural(ctx: AudioContext, vol: number): boolean {
    const t0 = ctx.currentTime + 0.004;
    const triad = [523.25, 659.25, 783.99];
    triad.forEach((f, idx) => {
      this.raidSine(ctx, {
        start: t0 + idx * 0.075,
        dur: 0.24,
        f0: f,
        f1: f * 1.008,
        peak: 0.14 * vol,
        lpHz: 2600,
        attack: 0.012,
      });
    });
    return true;
  }

  /** `sfx-raid-sync-fire` — deep warm solar-cyan energy convergence (130 -> 380 -> 90 Hz + noise sweep, 680ms). */
  private playRaidSyncFireProcedural(ctx: AudioContext, vol: number): boolean {
    const t0 = ctx.currentTime + 0.004;
    this.raidSine(ctx, { start: t0, dur: 0.34, f0: 130, f1: 380, peak: 0.26 * vol, lpHz: 1800, attack: 0.02 });
    this.raidSine(ctx, { start: t0 + 0.3, dur: 0.42, f0: 360, f1: 90, peak: 0.32 * vol, lpHz: 1200, attack: 0.015 });
    this.raidNoise(ctx, { start: t0, dur: 0.68, type: 'lowpass', f0: 450, f1: 2400, q: 0.707, peak: 0.16 * vol, attack: 0.04 });
    return true;
  }

  /** `sfx-raid-ping` — gentle muted wooden marimba double-tap (520 -> 690 Hz, 55ms, quiet 0.07 peak). */
  private playRaidPingProcedural(ctx: AudioContext, vol: number, pScale = 1): boolean {
    const t0 = ctx.currentTime + 0.004;
    const s = Math.max(0.9, Math.min(1.1, pScale));
    this.raidSine(ctx, { start: t0, dur: 0.055, f0: 520 * s, f1: 505 * s, peak: 0.07 * vol, lpHz: 1450, attack: 0.004 });
    this.raidSine(ctx, { start: t0 + 0.075, dur: 0.06, f0: 690 * s, f1: 675 * s, peak: 0.07 * vol, lpHz: 1650, attack: 0.004 });
    return true;
  }

  /** `sfx-raid-ball-release` — mechanical clack-pop + plasma materialize sweep. */
  private playRaidBallReleaseProcedural(ctx: AudioContext, vol: number): boolean {
    const t0 = ctx.currentTime + 0.004;
    this.raidSine(ctx, { start: t0, dur: 0.055, f0: 540, f1: 195, peak: 0.24 * vol, lpHz: 2100, attack: 0.003 });
    this.raidSine(ctx, { start: t0 + 0.03, dur: 0.34, f0: 260, f1: 1120, peak: 0.18 * vol, lpHz: 2600, attack: 0.015 });
    this.raidNoise(ctx, { start: t0 + 0.02, dur: 0.26, type: 'lowpass', f0: 900, f1: 2600, q: 0.707, peak: 0.13 * vol, attack: 0.02 });
    return true;
  }

  /** `sfx-raid-ball-callback` — reverse digital swish-whoosh + mechanical click-ping. */
  private playRaidBallCallbackProcedural(ctx: AudioContext, vol: number): boolean {
    const t0 = ctx.currentTime + 0.004;
    this.raidSine(ctx, { start: t0, dur: 0.34, f0: 940, f1: 240, peak: 0.16 * vol, lpHz: 2200, attack: 0.025 });
    this.raidNoise(ctx, { start: t0, dur: 0.32, type: 'bandpass', f0: 2100, f1: 520, q: 0.75, peak: 0.13 * vol, attack: 0.03 });
    this.raidSine(ctx, { start: t0 + 0.32, dur: 0.09, f0: 780, f1: 1100, peak: 0.18 * vol, lpHz: 2400, attack: 0.004 });
    return true;
  }

  /**
   * `sfx-slowmo-bass-drop` — Zero-ring damped sine sub-bass time-warp drop (140 -> 42 Hz, 450ms)
   * through a flat Butterworth lowpass filter (220 Hz, Q = 0.707) with soft 8ms attack.
   */
  private playSlowmoBassDropProcedural(ctx: AudioContext, vol: number, rateScale = 1): boolean {
    const dryDest = this.masterGain || ctx.destination;
    const t0 = ctx.currentTime + 0.004;
    const dur = 0.45;
    const t1 = t0 + dur;
    const safeRate = Math.max(0.65, Math.min(1.3, Number(rateScale) || 1));

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(220, t0);
    lp.Q.setValueAtTime(UI_BUTTERWORTH_LP_Q, t0);
    lp.connect(dryDest);

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140 * safeRate, t0);
    osc.frequency.exponentialRampToValueAtTime(42 * safeRate, t1);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(Math.max(0.001, 0.34 * vol), t0 + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t1);

    osc.connect(gain);
    gain.connect(lp);
    osc.onended = () => {
      try {
        osc.disconnect();
        gain.disconnect();
        lp.disconnect();
      } catch {
        // Ignore
      }
    };
    osc.start(t0);
    osc.stop(t1 + 0.02);
    return true;
  }

  /**
   * `sfx-pokeball-recall` — Airy recall beam sweep (420 -> 1650 Hz, bandpass Q=0.8, 180ms)
   * + tiny warm matte confirmation blip (392 -> 523.25 Hz pure sine, Butterworth LP 1150 Hz).
   */
  private playPokeballRecallProcedural(ctx: AudioContext, vol: number, rateScale = 1): boolean {
    const dryDest = this.masterGain || ctx.destination;
    const t0 = ctx.currentTime + 0.004;
    const safeRate = Math.max(0.7, Math.min(1.3, Number(rateScale) || 1));

    // 1) Airy recall sweep (filtered pink noise)
    try {
      const noiseSrc = ctx.createBufferSource();
      noiseSrc.buffer = this.getPinkNoiseBuffer(ctx);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(420 * safeRate, t0);
      bp.frequency.exponentialRampToValueAtTime(1650 * safeRate, t0 + 0.18);
      bp.Q.setValueAtTime(0.8, t0);

      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.0001, t0);
      ng.gain.linearRampToValueAtTime(Math.max(0.001, 0.15 * vol), t0 + 0.025);
      ng.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.185);

      noiseSrc.connect(bp);
      bp.connect(ng);
      ng.connect(dryDest);
      noiseSrc.onended = () => {
        try {
          noiseSrc.disconnect();
          bp.disconnect();
          ng.disconnect();
        } catch {
          // Ignore
        }
      };
      noiseSrc.start(t0);
      noiseSrc.stop(t0 + 0.21);
    } catch {
      // Ignore on minimal mocks
    }

    // 2) Warm matte latch blip (pure sine, Butterworth LP 1150 Hz Q=0.707)
    const bStart = t0 + 0.135;
    const bEnd = bStart + 0.11;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(UI_BUTTERWORTH_LP_HZ, bStart);
    lp.Q.setValueAtTime(UI_BUTTERWORTH_LP_Q, bStart);
    lp.connect(dryDest);

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(392.0 * safeRate, bStart);
    osc.frequency.exponentialRampToValueAtTime(523.25 * safeRate, bStart + 0.06);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, bStart);
    g.gain.linearRampToValueAtTime(Math.max(0.001, 0.14 * vol), bStart + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, bEnd);

    osc.connect(g);
    g.connect(lp);
    osc.onended = () => {
      try {
        osc.disconnect();
        g.disconnect();
        lp.disconnect();
      } catch {
        // Ignore
      }
    };
    osc.start(bStart);
    osc.stop(bEnd + 0.015);
    return true;
  }

  /**
   * `sfx-pokeball-throw` — Crisp airy toss whoosh (bandpass 520 -> 1480 -> 780 Hz, Q=0.8, 160ms)
   * + subtle warm thumb-flick sine tap (290 -> 140 Hz, LP 1150 Hz). Zero metallic ring.
   */
  private playPokeballThrowProcedural(ctx: AudioContext, vol: number, rateScale = 1): boolean {
    const dryDest = this.masterGain || ctx.destination;
    const t0 = ctx.currentTime + 0.004;
    const safeRate = Math.max(0.75, Math.min(1.3, Number(rateScale) || 1));

    // 1) Airy parabolic toss whoosh
    try {
      const noiseSrc = ctx.createBufferSource();
      noiseSrc.buffer = this.getPinkNoiseBuffer(ctx);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(520 * safeRate, t0);
      bp.frequency.exponentialRampToValueAtTime(1480 * safeRate, t0 + 0.08);
      bp.frequency.exponentialRampToValueAtTime(780 * safeRate, t0 + 0.16);
      bp.Q.setValueAtTime(0.8, t0);

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(3200, t0);
      lp.Q.setValueAtTime(UI_BUTTERWORTH_LP_Q, t0);

      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.0001, t0);
      ng.gain.linearRampToValueAtTime(Math.max(0.001, 0.2 * vol), t0 + 0.025);
      ng.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.17);

      noiseSrc.connect(bp);
      bp.connect(lp);
      lp.connect(ng);
      ng.connect(dryDest);
      noiseSrc.onended = () => {
        try {
          noiseSrc.disconnect();
          bp.disconnect();
          lp.disconnect();
          ng.disconnect();
        } catch {
          // Ignore
        }
      };
      noiseSrc.start(t0);
      noiseSrc.stop(t0 + 0.19);
    } catch {
      // Ignore on minimal mocks
    }

    // 2) Warm thumb-flick tap
    const tapLp = ctx.createBiquadFilter();
    tapLp.type = 'lowpass';
    tapLp.frequency.setValueAtTime(UI_BUTTERWORTH_LP_HZ, t0);
    tapLp.Q.setValueAtTime(UI_BUTTERWORTH_LP_Q, t0);
    tapLp.connect(dryDest);

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(290 * safeRate, t0);
    osc.frequency.exponentialRampToValueAtTime(140 * safeRate, t0 + 0.024);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(Math.max(0.001, 0.16 * vol), t0 + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.032);

    osc.connect(g);
    g.connect(tapLp);
    osc.onended = () => {
      try {
        osc.disconnect();
        g.disconnect();
        tapLp.disconnect();
      } catch {
        // Ignore
      }
    };
    osc.start(t0);
    osc.stop(t0 + 0.045);
    return true;
  }

  /**
   * `sfx-pokeball-open` — Crisp spring-latch pop (sine 340 -> 180 Hz, 18ms)
   * + airy energy bloom (pink noise bandpass 900 -> 2600 Hz, LP 3800 Hz, Q=0.707)
   * + soft pure-sine C5 -> G5 harmonic release puff (~260ms). Zero metallic ring.
   */
  private playPokeballOpenProcedural(ctx: AudioContext, vol: number, rateScale = 1): boolean {
    const dryDest = this.masterGain || ctx.destination;
    const t0 = ctx.currentTime + 0.004;
    const safeRate = Math.max(0.8, Math.min(1.25, Number(rateScale) || 1));

    // 1) Crisp spring-latch pop
    const popLp = ctx.createBiquadFilter();
    popLp.type = 'lowpass';
    popLp.frequency.setValueAtTime(UI_BUTTERWORTH_LP_HZ, t0);
    popLp.Q.setValueAtTime(UI_BUTTERWORTH_LP_Q, t0);
    popLp.connect(dryDest);

    const popOsc = ctx.createOscillator();
    popOsc.type = 'sine';
    popOsc.frequency.setValueAtTime(340 * safeRate, t0);
    popOsc.frequency.exponentialRampToValueAtTime(180 * safeRate, t0 + 0.018);

    const popGain = ctx.createGain();
    popGain.gain.setValueAtTime(0.0001, t0);
    popGain.gain.linearRampToValueAtTime(Math.max(0.001, 0.22 * vol), t0 + 0.003);
    popGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.03);

    popOsc.connect(popGain);
    popGain.connect(popLp);
    popOsc.onended = () => {
      try {
        popOsc.disconnect();
        popGain.disconnect();
        popLp.disconnect();
      } catch {
        // Ignore
      }
    };
    popOsc.start(t0);
    popOsc.stop(t0 + 0.04);

    // 2) Airy beam bloom (capped <= 3800 Hz Butterworth LP)
    try {
      const noiseSrc = ctx.createBufferSource();
      noiseSrc.buffer = this.getPinkNoiseBuffer(ctx);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(900 * safeRate, t0 + 0.012);
      bp.frequency.exponentialRampToValueAtTime(2600 * safeRate, t0 + 0.22);
      bp.Q.setValueAtTime(0.78, t0 + 0.012);

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(3800, t0 + 0.012);
      lp.Q.setValueAtTime(UI_BUTTERWORTH_LP_Q, t0 + 0.012);

      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.0001, t0 + 0.012);
      ng.gain.linearRampToValueAtTime(Math.max(0.001, 0.17 * vol), t0 + 0.055);
      ng.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.26);

      noiseSrc.connect(bp);
      bp.connect(lp);
      lp.connect(ng);
      ng.connect(dryDest);
      noiseSrc.onended = () => {
        try {
          noiseSrc.disconnect();
          bp.disconnect();
          lp.disconnect();
          ng.disconnect();
        } catch {
          // Ignore
        }
      };
      noiseSrc.start(t0 + 0.012);
      noiseSrc.stop(t0 + 0.28);
    } catch {
      // Ignore on minimal mocks
    }

    // 3) Soft pure-sine harmonic puff (C5 -> G5, zero metallic ring)
    const harmLp = ctx.createBiquadFilter();
    harmLp.type = 'lowpass';
    harmLp.frequency.setValueAtTime(3400, t0 + 0.016);
    harmLp.Q.setValueAtTime(UI_BUTTERWORTH_LP_Q, t0 + 0.016);
    harmLp.connect(dryDest);

    [
      { freq: 523.25, offset: 0.016, dur: 0.16, peak: 0.11 },
      { freq: 783.99, offset: 0.052, dur: 0.19, peak: 0.085 },
    ].forEach(({ freq, offset, dur, peak }, idx) => {
      const s = t0 + offset;
      const e = s + dur;
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(freq * safeRate, s);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, s);
      g.gain.linearRampToValueAtTime(Math.max(0.001, peak * vol), s + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, e);
      o.connect(g);
      g.connect(harmLp);
      o.onended = () => {
        try {
          o.disconnect();
          g.disconnect();
          if (idx === 1) harmLp.disconnect();
        } catch {
          // Ignore
        }
      };
      o.start(s);
      o.stop(e + 0.015);
    });
    return true;
  }

  /**
   * `sfx-crowd-swell` — Subtle one-shot stadium cheer swell on Match-End player win only.
   * Uses cached pink noise through Butterworth bandpass (620 Hz, Q=0.65) + lowpass (1600 Hz, Q=0.707),
   * 350ms rise + 1.4s smooth fade at subtle peak (~0.08). Never a loop or BGM.
   */
  private playCrowdSwellProcedural(ctx: AudioContext, vol: number): boolean {
    const dryDest = this.masterGain || ctx.destination;
    const t0 = ctx.currentTime + 0.004;
    const riseEnd = t0 + 0.35;
    const fadeEnd = riseEnd + 1.4;

    const src = ctx.createBufferSource();
    src.buffer = this.getPinkNoiseBuffer(ctx);

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(620, t0);
    bp.Q.setValueAtTime(0.65, t0);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1600, t0);
    lp.Q.setValueAtTime(UI_BUTTERWORTH_LP_Q, t0);

    const g = ctx.createGain();
    const peak = Math.max(0.001, 0.08 * vol);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(peak, riseEnd);
    g.gain.exponentialRampToValueAtTime(0.0001, fadeEnd);

    src.connect(bp);
    bp.connect(lp);
    lp.connect(g);
    g.connect(dryDest);

    src.onended = () => {
      try {
        src.disconnect();
        bp.disconnect();
        lp.disconnect();
        g.disconnect();
      } catch {
        // Ignore
      }
    };

    src.start(t0);
    src.stop(fadeEnd + 0.03);
    return true;
  }

  public registerSfxOverride(name: StudioSfxName, url: string): void {
    this.sfxFileOverrides.set(name, url);
  }

  public async loadSfxBuffer(key: CanonicalSfxKey): Promise<CachedSfxBuffer | null> {
    const existing = this.sfxBufferCache.get(key);
    if (existing) return existing;
    if (this.failedSfx.has(key)) return null;

    const inflight = this.sfxLoadingPromises.get(key);
    if (inflight) return inflight;

    const spec = SFX_MANIFEST[key];
    if (!spec || spec.proceduralOnly || !spec.url || typeof window === 'undefined' || typeof fetch !== 'function') {
      return null;
    }

    const ctx = this.ensureStudioBus();
    if (!ctx || typeof ctx.decodeAudioData !== 'function') {
      return null;
    }

    const promise = (async (): Promise<CachedSfxBuffer | null> => {
      try {
        const res = await fetch(resolveAssetUrl(spec.url));
        if (!res.ok) {
          this.failedSfx.add(key);
          return null;
        }
        const arrayBuf = await res.arrayBuffer();
        const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
        const startOffsetSec = detectLeadingSilenceOffset(decoded);
        const entry: CachedSfxBuffer = { buffer: decoded, startOffsetSec };
        this.sfxBufferCache.set(key, entry);
        return entry;
      } catch {
        this.failedSfx.add(key);
        return null;
      } finally {
        this.sfxLoadingPromises.delete(key);
      }
    })();

    this.sfxLoadingPromises.set(key, promise);
    return promise;
  }

  public async preloadAllSfx(): Promise<number> {
    if (typeof window === 'undefined' || typeof fetch !== 'function') return 0;
    const keys = (Object.keys(SFX_MANIFEST) as CanonicalSfxKey[]).filter(
      (k) => !SFX_MANIFEST[k].proceduralOnly && Boolean(SFX_MANIFEST[k].url)
    );
    await Promise.allSettled(keys.map((k) => this.loadSfxBuffer(k)));
    return this.sfxBufferCache.size;
  }

  /**
   * Zero-ring, pure-sine synthesis routed strictly through a flat Butterworth lowpass
   * filter (1150 Hz, Q = 0.707) into the dry master output (bypassing room reverb/delay).
   * Automatically disconnects every AudioNode on `onended` to prevent memory leaks.
   */
  private playPureSineSequence(
    ctx: AudioContext,
    notes: readonly PureSineNoteSpec[],
    vol: number,
    jitterSpread = 0.03,
    pitchScale = 1
  ): boolean {
    const dryDest = this.masterGain || ctx.destination;
    if (!dryDest) return false;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(UI_BUTTERWORTH_LP_HZ, ctx.currentTime);
    filter.Q.setValueAtTime(UI_BUTTERWORTH_LP_Q, ctx.currentTime);
    filter.connect(dryDest);

    const jitter = 1 + (Math.random() - 0.5) * (jitterSpread * 2);
    const freqMult = Math.max(0.5, Math.min(2.0, jitter * pitchScale));
    const baseTime = ctx.currentTime;
    let remaining = notes.length;

    const releaseFilterIfDone = () => {
      remaining -= 1;
      if (remaining <= 0) {
        try {
          filter.disconnect();
        } catch {
          // Ignore disconnect errors
        }
      }
    };

    for (const note of notes) {
      const t0 = baseTime + note.startMs / 1000;
      const durSec = Math.max(0.02, note.durMs / 1000);
      const tEnd = t0 + durSec;
      const peakGain = Math.max(0.0005, note.gain * vol);

      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(note.freq * freqMult, t0);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(peakGain, t0 + Math.min(UI_ATTACK_SEC, durSec * 0.4));
      g.gain.exponentialRampToValueAtTime(0.0001, tEnd);

      osc.connect(g);
      g.connect(filter);

      osc.onended = () => {
        try {
          osc.disconnect();
          g.disconnect();
        } catch {
          // Ignore disconnect errors
        }
        releaseFilterIfDone();
      };

      osc.start(t0);
      osc.stop(tEnd + 0.015);
    }

    return true;
  }

  private tryPlayDecodedSfxBuffer(
    name: StudioSfxName,
    vol: number,
    options: PlaySfxOptions
  ): boolean {
    const canonicalKey = resolveCanonicalSfxKey(name);
    if (!canonicalKey || this.failedSfx.has(canonicalKey)) return false;

    const spec = SFX_MANIFEST[canonicalKey];
    if (!spec || spec.proceduralOnly || !spec.url) return false;

    const cached = this.sfxBufferCache.get(canonicalKey);
    if (!cached) {
      // Trigger non-blocking load for subsequent plays and fall back to studio synth right now
      void this.loadSfxBuffer(canonicalKey);
      return false;
    }

    const ctx = this.ensureStudioBus();
    const dest = this.sfxInput;
    if (!ctx || !dest) return false;
    if (!this.unlocked && ctx.state === 'suspended') return false;

    try {
      const now = ctx.currentTime;
      const availableSec = Math.max(0.05, cached.buffer.duration - cached.startOffsetSec);
      const playDur = Math.min(availableSec, spec.maxDurationSec);
      const fadeOut = Math.min(spec.fadeOutSec, playDur * 0.45);
      const fadeStart = now + Math.max(0.012, playDur - fadeOut);
      const endTime = now + playDur;

      const src = ctx.createBufferSource();
      src.buffer = cached.buffer;

      let basePitch = Number(options.playbackRate ?? options.pitchScale ?? 1);
      let gainScale = spec.gain;

      // Subtle semantic shaping for legacy aliases sharing a canonical sample
      if (name === 'uiHover') {
        basePitch *= 1.12;
        gainScale *= 0.28;
      } else if (name === 'hitHeavy') {
        basePitch *= 0.93;
        gainScale *= 1.12;
      } else if (name === 'auctionBid') {
        const bidCount = Math.max(0, Number(options.bidCount || 0));
        basePitch *= 1 + Math.min(0.24, bidCount * 0.02);
      }

      const rate = Math.max(
        0.5,
        Math.min(2.0, spec.pitchJitter > 0 ? humanize(basePitch, spec.pitchJitter) : basePitch)
      );
      if (src.playbackRate && typeof src.playbackRate.setValueAtTime === 'function') {
        src.playbackRate.setValueAtTime(rate, now);
      }

      const g = ctx.createGain();
      const targetGain = Math.max(0.01, Math.min(1.1, vol * gainScale));
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(targetGain, now + 0.004);
      g.gain.setValueAtTime(targetGain, fadeStart);
      g.gain.linearRampToValueAtTime(0.0001, endTime);

      const destNode = spec.dryBus ? this.masterGain || ctx.destination : dest;
      src.connect(g);
      g.connect(destNode);

      src.onended = () => {
        try {
          src.disconnect();
          g.disconnect();
        } catch {
          // Ignore disconnect errors
        }
      };

      if (spec.duckBgm) {
        this.duckBgm(DEFAULT_DUCK_AMOUNT, DEFAULT_DUCK_DURATION_MS);
      }

      src.start(now, cached.startOffsetSec, playDur + 0.03);
      src.stop(endTime + 0.03);
      return true;
    } catch {
      return false;
    }
  }

  private tryPlayFileOverride(name: StudioSfxName, gain: number): boolean {
    const url = this.sfxFileOverrides.get(name);
    if (!url || typeof window === 'undefined' || typeof window.Audio !== 'function') return false;
    try {
      let base = this.sfxAudioCache.get(url);
      if (!base) {
        base = new window.Audio(url);
        base.preload = 'auto';
        this.sfxAudioCache.set(url, base);
      }
      const clone = base.cloneNode(true) as HTMLAudioElement;
      clone.volume = Math.max(0, Math.min(1, gain));
      const p = clone.play();
      if (p && typeof p.catch === 'function') p.catch(() => {});
      return true;
    } catch {
      return false;
    }
  }

  // Helper: play a filtered, smoothly-enveloped oscillator voice
  private voiceOsc(
    ctx: AudioContext,
    dest: AudioNode,
    {
      type = 'sine',
      freq,
      endFreq,
      startOffset = 0,
      dur = 0.12,
      attack = 0.008,
      gain = 0.15,
      lpFreq = 3200,
      spread = 0.04,
    }: {
      type?: OscillatorType;
      freq: number;
      endFreq?: number;
      startOffset?: number;
      dur?: number;
      attack?: number;
      gain?: number;
      lpFreq?: number;
      spread?: number;
    }
  ): void {
    const t0 = ctx.currentTime + startOffset;
    const t1 = t0 + Math.max(0.02, dur);
    const f0 = Math.max(24, humanize(freq, spread));
    const f1 = endFreq ? Math.max(22, humanize(endFreq, spread)) : null;

    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t0);
    if (f1) {
      osc.frequency.exponentialRampToValueAtTime(f1, t1);
    }

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(humanize(lpFreq, 0.06), t0);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0004, gain), t0 + Math.min(attack, dur * 0.45));
    g.gain.exponentialRampToValueAtTime(0.0001, t1);

    osc.connect(lp);
    lp.connect(g);
    g.connect(dest);
    osc.start(t0);
    osc.stop(t1 + 0.025);
  }

  // Helper: play a sculpted filtered noise burst
  private voiceNoise(
    ctx: AudioContext,
    dest: AudioNode,
    {
      filterType = 'bandpass',
      freq = 1200,
      endFreq,
      q = 1.4,
      startOffset = 0,
      dur = 0.1,
      attack = 0.006,
      gain = 0.14,
    }: {
      filterType?: BiquadFilterType;
      freq?: number;
      endFreq?: number;
      q?: number;
      startOffset?: number;
      dur?: number;
      attack?: number;
      gain?: number;
    }
  ): void {
    const t0 = ctx.currentTime + startOffset;
    const t1 = t0 + Math.max(0.02, dur);

    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(Math.max(60, humanize(freq, 0.06)), t0);
    if (endFreq) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(60, humanize(endFreq, 0.06)), t1);
    }
    filter.Q.setValueAtTime(q, t0);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0004, gain), t0 + Math.min(attack, dur * 0.45));
    g.gain.exponentialRampToValueAtTime(0.0001, t1);

    src.connect(filter);
    filter.connect(g);
    g.connect(dest);
    src.start(t0);
    src.stop(t1 + 0.025);
  }

  /**
   * Play a named organic studio SFX.
   */
  public playSfx(name: StudioSfxName, options: PlaySfxOptions = {}): boolean {
    const baseGain = this.getEffectiveSfxGain();
    if (baseGain <= 0.001) return false;

    if (options.forceGesture) {
      this.unlocked = true;
    }

    // Gentle spam guard per SFX (45–80ms per manifest or tight fallback)
    const canonicalKey = resolveCanonicalSfxKey(name);
    const manifestEntry = canonicalKey ? SFX_MANIFEST[canonicalKey] : null;
    const minGap =
      manifestEntry?.cooldownMs ?? (name === 'uiHover' ? 45 : name === 'hitLight' ? 45 : 40);
    const nowMs = Date.now();
    const rateKey = canonicalKey || name;
    const prev = this.lastSfxMs.get(rateKey) || 0;
    if (nowMs - prev < minGap) return false;
    this.lastSfxMs.set(rateKey, nowMs);

    const vol = Math.max(0.04, Math.min(1, baseGain * Number(options.volumeScale ?? 1)));

    // 1. Check explicit runtime file override first
    if (this.tryPlayFileOverride(name, vol)) {
      return true;
    }

    // 2. Play preloaded / trimmed real Web Audio SFX buffer when decoded
    if (this.tryPlayDecodedSfxBuffer(name, vol, options)) {
      return true;
    }

    const ctx = this.ensureStudioBus();
    const dest = this.sfxInput;
    if (!ctx || !dest) return false;
    if (!this.unlocked && ctx.state === 'suspended') return false;

    const pScale = Number(options.playbackRate ?? options.pitchScale ?? 1);
    const synthName =
      name in SFX_MANIFEST
        ? SFX_MANIFEST[name as CanonicalSfxKey].synthFallback
        : name === 'cardFlip'
          ? 'uiClick'
          : name === 'rewardCoins'
            ? 'roundWon'
            : name === 'chatPing'
              ? 'friendJoined'
              : name;

    try {
      switch (synthName) {
        // 1. FROSTED GLASS UI & NAVIGATION (Zero-ring pure-sine Butterworth LP 1150 Hz, Q = 0.707)
        case 'uiHover': {
          // Ultra-soft dry pure-sine hover whisper (zero metallic ring)
          return this.playPureSineSequence(
            ctx,
            [{ freq: 329.63, startMs: 0, durMs: 42, gain: 0.032 }],
            vol,
            0.03,
            pScale
          );
        }

        case 'uiClick': {
          // Warm Triad Bounce (hybrid) or Warm Octave Bounce (octave)
          const recipe = UI_CLICK_RECIPES[UI_CLICK_PRESET] || UI_CLICK_RECIPES.hybrid;
          return this.playPureSineSequence(ctx, recipe, vol, 0.03, pScale);
        }

        case 'uiBack':
        case 'modalClose': {
          // Gentle downward filtered air-whoosh
          this.voiceNoise(ctx, dest, {
            filterType: 'bandpass',
            freq: 1350,
            endFreq: 310,
            q: 1.8,
            dur: 0.16,
            attack: 0.015,
            gain: 0.13 * vol,
          });
          this.voiceOsc(ctx, dest, {
            type: 'sine',
            freq: 390 * pScale,
            endFreq: 185 * pScale,
            dur: 0.15,
            attack: 0.012,
            gain: 0.11 * vol,
            lpFreq: 1100,
          });
          return true;
        }

        case 'modalOpen': {
          // Smooth upward crystalline shimmer
          this.voiceNoise(ctx, dest, {
            filterType: 'bandpass',
            freq: 420,
            endFreq: 2100,
            q: 1.5,
            dur: 0.18,
            attack: 0.02,
            gain: 0.08 * vol,
          });
          [440, 659.25, 880].forEach((f, idx) => {
            this.voiceOsc(ctx, dest, {
              type: 'sine',
              freq: f * pScale,
              startOffset: idx * 0.032,
              dur: 0.22,
              attack: 0.014,
              gain: (0.095 - idx * 0.015) * vol,
              lpFreq: 3400,
            });
          });
          return true;
        }

        case 'uiError': {
          // Warm muted low wooden double-thud (never a harsh buzzer)
          [0, 0.095].forEach((offset, idx) => {
            this.voiceOsc(ctx, dest, {
              type: 'sine',
              freq: (idx === 0 ? 148 : 118) * pScale,
              endFreq: (idx === 0 ? 78 : 62) * pScale,
              startOffset: offset,
              dur: 0.11,
              attack: 0.005,
              gain: 0.24 * vol,
              lpFreq: 540,
            });
            this.voiceNoise(ctx, dest, {
              filterType: 'lowpass',
              freq: 620,
              startOffset: offset,
              dur: 0.045,
              attack: 0.003,
              gain: 0.08 * vol,
            });
          });
          return true;
        }

        // 2. POKÉDRAFT & POKÉAUCTION (Card #8 "Soft Major Triad" — C4 -> E4 -> G4 pure sine)
        case 'draftLock':
        case 'auctionBid': {
          return this.playPureSineSequence(ctx, UI_CONFIRM_RECIPE, vol, 0.02, pScale);
        }

        case 'auctionSold': {
          // Heavy wooden gavel impact + warm celebratory chord swell
          this.duckBgm(0.28, 650);
          this.voiceOsc(ctx, dest, {
            type: 'sine',
            freq: 130,
            endFreq: 46,
            dur: 0.2,
            attack: 0.004,
            gain: 0.34 * vol,
            lpFreq: 520,
          });
          this.voiceNoise(ctx, dest, {
            filterType: 'bandpass',
            freq: 940,
            endFreq: 480,
            q: 2.6,
            dur: 0.07,
            attack: 0.002,
            gain: 0.22 * vol,
          });
          [261.63, 329.63, 392.0, 523.25, 659.25].forEach((f, idx) => {
            this.voiceOsc(ctx, dest, {
              type: idx < 3 ? 'triangle' : 'sine',
              freq: f,
              startOffset: 0.07 + idx * 0.045,
              dur: 0.65,
              attack: 0.035,
              gain: 0.095 * vol,
              lpFreq: 2600,
            });
          });
          return true;
        }

        case 'timerTick': {
          // Tight muffled cinematic clock/taiko pulse
          const urgent = typeof options.secondsLeft === 'number' && options.secondsLeft <= 3;
          this.voiceOsc(ctx, dest, {
            type: 'sine',
            freq: urgent ? 175 : 138,
            endFreq: urgent ? 76 : 62,
            dur: 0.09,
            attack: 0.004,
            gain: (urgent ? 0.24 : 0.17) * vol,
            lpFreq: 680,
          });
          this.voiceNoise(ctx, dest, {
            filterType: 'bandpass',
            freq: urgent ? 1900 : 1250,
            q: 2.8,
            dur: 0.028,
            attack: 0.002,
            gain: (urgent ? 0.1 : 0.065) * vol,
          });
          return true;
        }

        // 3. FRIENDS HUB & ARENA 3D ONLINE
        case 'roomCreated':
        case 'friendJoined': {
          // Warm two-note harmonic marimba/bell chime
          const notes = name === 'roomCreated' ? [523.25, 783.99] : [587.33, 880.0];
          notes.forEach((f, idx) => {
            this.voiceOsc(ctx, dest, {
              type: 'sine',
              freq: f,
              startOffset: idx * 0.095,
              dur: 0.34,
              attack: 0.006,
              gain: 0.14 * vol,
              lpFreq: 2800,
            });
            this.voiceOsc(ctx, dest, {
              type: 'triangle',
              freq: f * 2,
              startOffset: idx * 0.095,
              dur: 0.14,
              attack: 0.004,
              gain: 0.04 * vol,
              lpFreq: 3200,
            });
          });
          return true;
        }

        case 'matchFound': {
          // Dramatic low brass/sub-bass swell + crisp confirmation ping
          this.duckBgm(0.3, 700);
          [110, 164.81].forEach((f) => {
            this.voiceOsc(ctx, dest, {
              type: 'sawtooth',
              freq: f,
              endFreq: f * 1.03,
              dur: 0.55,
              attack: 0.08,
              gain: 0.13 * vol,
              lpFreq: 620,
            });
          });
          this.voiceOsc(ctx, dest, {
            type: 'sine',
            freq: 880,
            startOffset: 0.18,
            dur: 0.38,
            attack: 0.008,
            gain: 0.14 * vol,
            lpFreq: 3600,
          });
          this.voiceOsc(ctx, dest, {
            type: 'sine',
            freq: 1318.5,
            startOffset: 0.25,
            dur: 0.42,
            attack: 0.008,
            gain: 0.11 * vol,
            lpFreq: 4000,
          });
          return true;
        }

        // 4. ARENA 3D & AUTO BATTLE COMBAT
        case 'roundIntro': {
          // Deep cinematic taiko/gong impact + sharp metallic sword-slash whoosh
          this.duckBgm(DEFAULT_DUCK_AMOUNT, DEFAULT_DUCK_DURATION_MS);
          // Sub taiko punch
          this.voiceOsc(ctx, dest, {
            type: 'sine',
            freq: 112,
            endFreq: 42,
            dur: 0.52,
            attack: 0.005,
            gain: 0.38 * vol,
            lpFreq: 480,
          });
          // Resonant metallic gong partials
          [196, 293.66, 440, 622.25].forEach((f, idx) => {
            this.voiceOsc(ctx, dest, {
              type: 'triangle',
              freq: f,
              endFreq: f * 0.96,
              dur: 0.68,
              attack: 0.01,
              gain: (0.11 - idx * 0.018) * vol,
              lpFreq: 2400,
            });
          });
          // Sword-slash metallic whoosh
          this.voiceNoise(ctx, dest, {
            filterType: 'bandpass',
            freq: 650,
            endFreq: 3400,
            q: 2.4,
            dur: 0.22,
            attack: 0.015,
            gain: 0.2 * vol,
          });
          return true;
        }

        case 'hitLight': {
          // Layered sub-bass punch (55-90Hz drop) + filtered transient crack
          this.voiceOsc(ctx, dest, {
            type: 'sine',
            freq: 82,
            endFreq: 44,
            dur: 0.13,
            attack: 0.004,
            gain: 0.3 * vol,
            lpFreq: 520,
          });
          this.voiceNoise(ctx, dest, {
            filterType: 'bandpass',
            freq: 1750,
            endFreq: 760,
            q: 1.6,
            dur: 0.075,
            attack: 0.003,
            gain: 0.18 * vol,
          });
          return true;
        }

        case 'hitHeavy': {
          // Heavy sub-bass drop + physical crunch + high transient crack
          this.voiceOsc(ctx, dest, {
            type: 'sine',
            freq: 92,
            endFreq: 32,
            dur: 0.26,
            attack: 0.004,
            gain: 0.42 * vol,
            lpFreq: 460,
          });
          this.voiceOsc(ctx, dest, {
            type: 'triangle',
            freq: 165,
            endFreq: 54,
            dur: 0.18,
            attack: 0.004,
            gain: 0.18 * vol,
            lpFreq: 950,
          });
          this.voiceNoise(ctx, dest, {
            filterType: 'bandpass',
            freq: 1400,
            endFreq: 480,
            q: 1.2,
            dur: 0.16,
            attack: 0.004,
            gain: 0.26 * vol,
          });
          return true;
        }

        case 'elementalSpecial': {
          this.playElementalTexture(ctx, dest, String(options.type || 'normal').toLowerCase(), vol);
          return true;
        }

        case 'protectGuard': {
          // Metallic energy-shield deflect resonance
          this.voiceOsc(ctx, dest, {
            type: 'sine',
            freq: 620,
            endFreq: 860,
            dur: 0.26,
            attack: 0.006,
            gain: 0.16 * vol,
            lpFreq: 2800,
          });
          this.voiceOsc(ctx, dest, {
            type: 'triangle',
            freq: 1240,
            endFreq: 980,
            startOffset: 0.012,
            dur: 0.22,
            attack: 0.006,
            gain: 0.095 * vol,
            lpFreq: 3400,
          });
          this.voiceNoise(ctx, dest, {
            filterType: 'bandpass',
            freq: 2400,
            endFreq: 1100,
            q: 3.2,
            dur: 0.14,
            attack: 0.005,
            gain: 0.13 * vol,
          });
          return true;
        }

        case 'beamClash': {
          // Massive layered shockwave boom + high-energy crackle
          this.duckBgm(DEFAULT_DUCK_AMOUNT, DEFAULT_DUCK_DURATION_MS);
          this.voiceOsc(ctx, dest, {
            type: 'sine',
            freq: 88,
            endFreq: 26,
            dur: 0.42,
            attack: 0.004,
            gain: 0.46 * vol,
            lpFreq: 440,
          });
          this.voiceNoise(ctx, dest, {
            filterType: 'bandpass',
            freq: 2200,
            endFreq: 680,
            q: 1.1,
            dur: 0.34,
            attack: 0.005,
            gain: 0.28 * vol,
          });
          [1680, 2320, 3080].forEach((f, idx) => {
            this.voiceOsc(ctx, dest, {
              type: 'triangle',
              freq: f,
              endFreq: f * 0.72,
              startOffset: 0.015 + idx * 0.026,
              dur: 0.13,
              attack: 0.004,
              gain: 0.065 * vol,
              lpFreq: 4200,
            });
          });
          return true;
        }

        case 'koDrop': {
          // Cinematic slow-motion bass drop + dramatic impact thud
          this.duckBgm(DEFAULT_DUCK_AMOUNT, DEFAULT_DUCK_DURATION_MS);
          this.voiceOsc(ctx, dest, {
            type: 'sine',
            freq: 108,
            endFreq: 24,
            dur: 0.58,
            attack: 0.005,
            gain: 0.48 * vol,
            lpFreq: 420,
          });
          this.voiceOsc(ctx, dest, {
            type: 'triangle',
            freq: 180,
            endFreq: 42,
            dur: 0.42,
            attack: 0.006,
            gain: 0.18 * vol,
            lpFreq: 720,
          });
          this.voiceNoise(ctx, dest, {
            filterType: 'lowpass',
            freq: 1100,
            endFreq: 220,
            q: 1.0,
            dur: 0.44,
            attack: 0.008,
            gain: 0.26 * vol,
          });
          return true;
        }

        case 'roundWon': {
          // Clean uplifting major chord shimmer
          [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
            this.voiceOsc(ctx, dest, {
              type: idx === 3 ? 'sine' : 'triangle',
              freq: f,
              startOffset: idx * 0.068,
              dur: 0.48,
              attack: 0.014,
              gain: 0.125 * vol,
              lpFreq: 3000,
            });
          });
          return true;
        }

        case 'roundLost': {
          // Deep dramatic low synth swell
          [
            { f0: 146.83, f1: 110.0, offset: 0 },
            { f0: 174.61, f1: 130.81, offset: 0.09 },
          ].forEach(({ f0, f1, offset }) => {
            this.voiceOsc(ctx, dest, {
              type: 'sawtooth',
              freq: f0,
              endFreq: f1,
              startOffset: offset,
              dur: 0.62,
              attack: 0.06,
              gain: 0.13 * vol,
              lpFreq: 480,
            });
          });
          this.voiceNoise(ctx, dest, {
            filterType: 'lowpass',
            freq: 260,
            endFreq: 140,
            dur: 0.65,
            attack: 0.08,
            gain: 0.16 * vol,
          });
          return true;
        }

        case 'matchStart': {
          return this.playMatchStartProcedural(ctx, vol);
        }

        case 'charPick': {
          return this.playCharPickProcedural(ctx, vol, pScale);
        }

        case 'slowmoBassDrop': {
          return this.playSlowmoBassDropProcedural(ctx, vol, pScale);
        }

        case 'pokeballRecall': {
          return this.playPokeballRecallProcedural(ctx, vol, pScale);
        }

        case 'pokeballThrow': {
          return this.playPokeballThrowProcedural(ctx, vol, pScale);
        }

        case 'pokeballOpen': {
          return this.playPokeballOpenProcedural(ctx, vol, pScale);
        }

        case 'crowdSwell': {
          return this.playCrowdSwellProcedural(ctx, vol);
        }

        case 'raidBossSpawn':
          return this.playRaidBossSpawnProcedural(ctx, vol);
        case 'raidDodge':
          return this.playRaidDodgeProcedural(ctx, vol, pScale);
        case 'raidPerfectDodge':
          return this.playRaidPerfectDodgeProcedural(ctx, vol);
        case 'raidTelegraph':
          return this.playRaidTelegraphProcedural(ctx, vol);
        case 'raidBeamCharge':
          return this.playRaidBeamChargeProcedural(ctx, vol);
        case 'raidBossEnrage':
          return this.playRaidBossEnrageProcedural(ctx, vol);
        case 'raidShieldUp':
          return this.playRaidShieldUpProcedural(ctx, vol);
        case 'raidShieldBreak':
          return this.playRaidShieldBreakProcedural(ctx, vol);
        case 'raidReviveTick':
          return this.playRaidReviveTickProcedural(ctx, vol, pScale);
        case 'raidReviveComplete':
          return this.playRaidReviveCompleteProcedural(ctx, vol);
        case 'raidConeCleave':
          return this.playRaidConeCleaveProcedural(ctx, vol, pScale);
        case 'raidWipeBlast':
          return this.playRaidWipeBlastProcedural(ctx, vol);
        case 'raidSyncReady':
          return this.playRaidSyncReadyProcedural(ctx, vol);
        case 'raidSyncFire':
          return this.playRaidSyncFireProcedural(ctx, vol);
        case 'raidPing':
          return this.playRaidPingProcedural(ctx, vol, pScale);
        case 'raidBallRelease':
          return this.playRaidBallReleaseProcedural(ctx, vol);
        case 'raidBallCallback':
          return this.playRaidBallCallbackProcedural(ctx, vol);
        case 'powerUp':
          return this.playPowerUpProcedural(ctx, vol, pScale);
        case 'powerUpError':
          return this.playPowerUpErrorProcedural(ctx, vol);
        case 'wonderWarp':
          return this.playWonderWarpProcedural(ctx, vol);
        case 'wonderCelebrate':
          return this.playWonderCelebrateProcedural(ctx, vol, pScale);
        case 'classicReveal': {
          // Soft crisp card flip/reveal tick (~70ms, pure sine, warm low-pass, zero noise)
          const safeVol = Math.min(0.35, vol);
          this.voiceOsc(ctx, dest, {
            type: 'sine',
            freq: 760 * pScale,
            endFreq: 980 * pScale,
            dur: 0.068,
            attack: 0.004,
            gain: 0.52 * safeVol,
            lpFreq: 1650,
          });
          this.voiceOsc(ctx, dest, {
            type: 'sine',
            freq: 380 * pScale,
            endFreq: 440 * pScale,
            dur: 0.06,
            attack: 0.004,
            gain: 0.28 * safeVol,
            lpFreq: 1100,
          });
          return true;
        }
        case 'classicWin': {
          // Familiar clean two-note ascending chime (C5 -> G5, pure sine, flat low-pass)
          const safeVol = Math.min(0.35, vol);
          this.voiceOsc(ctx, dest, {
            type: 'sine',
            freq: 523.25 * pScale,
            dur: 0.16,
            attack: 0.008,
            gain: 0.56 * safeVol,
            lpFreq: 2100,
          });
          this.voiceOsc(ctx, dest, {
            type: 'sine',
            freq: 783.99 * pScale,
            startOffset: 0.085,
            dur: 0.26,
            attack: 0.008,
            gain: 0.62 * safeVol,
            lpFreq: 2200,
          });
          return true;
        }
        case 'classicLoss': {
          // Muted low-pass tap/thud (zero white noise, zero clipping, soft warm decay)
          const safeVol = Math.min(0.35, vol);
          this.voiceOsc(ctx, dest, {
            type: 'sine',
            freq: 158 * pScale,
            endFreq: 86 * pScale,
            dur: 0.135,
            attack: 0.006,
            gain: 0.58 * safeVol,
            lpFreq: 420,
          });
          this.voiceOsc(ctx, dest, {
            type: 'triangle',
            freq: 112 * pScale,
            endFreq: 72 * pScale,
            startOffset: 0.015,
            dur: 0.12,
            attack: 0.008,
            gain: 0.22 * safeVol,
            lpFreq: 360,
          });
          return true;
        }

        default:
          return false;
      }
    } catch {
      return false;
    }
  }

  private playElementalTexture(
    ctx: AudioContext,
    dest: AudioNode,
    typeKey: string,
    vol: number
  ): void {
    switch (typeKey) {
      case 'fire': {
        // Roaring low-passed flame whoosh + warm crackle
        this.voiceNoise(ctx, dest, {
          filterType: 'lowpass',
          freq: 280,
          endFreq: 1350,
          q: 1.6,
          dur: 0.28,
          attack: 0.03,
          gain: 0.28 * vol,
        });
        this.voiceOsc(ctx, dest, {
          type: 'sine',
          freq: 95,
          endFreq: 52,
          dur: 0.26,
          attack: 0.02,
          gain: 0.22 * vol,
          lpFreq: 420,
        });
        break;
      }
      case 'electric': {
        // Crackling bandpass electric arcs
        [0, 0.045, 0.095].forEach((offset, idx) => {
          this.voiceNoise(ctx, dest, {
            filterType: 'bandpass',
            freq: 2600 + idx * 550,
            endFreq: 1400,
            q: 4.0,
            startOffset: offset,
            dur: 0.065,
            attack: 0.003,
            gain: 0.18 * vol,
          });
        });
        this.voiceOsc(ctx, dest, {
          type: 'triangle',
          freq: 760,
          endFreq: 310,
          dur: 0.16,
          attack: 0.004,
          gain: 0.12 * vol,
          lpFreq: 2600,
        });
        break;
      }
      case 'water': {
        // Resonant watery bubble-filter splash
        this.voiceNoise(ctx, dest, {
          filterType: 'bandpass',
          freq: 520,
          endFreq: 1950,
          q: 3.4,
          dur: 0.26,
          attack: 0.02,
          gain: 0.22 * vol,
        });
        [340, 510, 680].forEach((f, idx) => {
          this.voiceOsc(ctx, dest, {
            type: 'sine',
            freq: f,
            endFreq: f * 1.45,
            startOffset: idx * 0.04,
            dur: 0.09,
            attack: 0.006,
            gain: 0.09 * vol,
            lpFreq: 2200,
          });
        });
        break;
      }
      case 'ice': {
        // Crisp ice-glass shatter + frosty air sweep
        this.voiceNoise(ctx, dest, {
          filterType: 'highpass',
          freq: 2400,
          endFreq: 4800,
          q: 1.2,
          dur: 0.2,
          attack: 0.008,
          gain: 0.15 * vol,
        });
        [1567.98, 2093.0, 2637.02].forEach((f, idx) => {
          this.voiceOsc(ctx, dest, {
            type: 'sine',
            freq: f,
            endFreq: f * 0.94,
            startOffset: idx * 0.028,
            dur: 0.18,
            attack: 0.004,
            gain: 0.08 * vol,
            lpFreq: 4500,
          });
        });
        break;
      }
      case 'rock':
      case 'ground':
      case 'steel': {
        // Heavy rock rumble + gravel burst
        this.voiceOsc(ctx, dest, {
          type: 'sine',
          freq: 84,
          endFreq: 30,
          dur: 0.34,
          attack: 0.006,
          gain: 0.36 * vol,
          lpFreq: 360,
        });
        this.voiceNoise(ctx, dest, {
          filterType: 'lowpass',
          freq: 780,
          endFreq: 240,
          q: 1.4,
          dur: 0.28,
          attack: 0.008,
          gain: 0.24 * vol,
        });
        break;
      }
      case 'psychic':
      case 'ghost':
      case 'fairy': {
        // Ethereal harmonic shimmer sweep
        [523.25, 783.99, 1174.66].forEach((f, idx) => {
          this.voiceOsc(ctx, dest, {
            type: 'sine',
            freq: f,
            endFreq: f * (typeKey === 'ghost' ? 0.88 : 1.08),
            startOffset: idx * 0.035,
            dur: 0.32,
            attack: 0.025,
            gain: 0.1 * vol,
            lpFreq: 3000,
          });
        });
        this.voiceNoise(ctx, dest, {
          filterType: 'bandpass',
          freq: 1400,
          endFreq: 2600,
          q: 2.2,
          dur: 0.24,
          attack: 0.03,
          gain: 0.09 * vol,
        });
        break;
      }
      default: {
        // Balanced kinetic elemental surge (Dragon, Grass, Fighting, Dark, Flying, Normal, etc.)
        this.voiceOsc(ctx, dest, {
          type: 'sine',
          freq: 118,
          endFreq: 52,
          dur: 0.22,
          attack: 0.008,
          gain: 0.26 * vol,
          lpFreq: 680,
        });
        this.voiceNoise(ctx, dest, {
          filterType: 'bandpass',
          freq: 920,
          endFreq: 2100,
          q: 1.8,
          dur: 0.22,
          attack: 0.015,
          gain: 0.2 * vol,
        });
        break;
      }
    }
  }

  // =========================================================================
  // POKÉMON INSPECTOR POWER-UP SFX (4-LAYER WEB AUDIO SYNTH + ERROR THUD)
  // =========================================================================
  private activePowerUpVoices = 0;

  /**
   * 4-layer Pokémon-style Power-Up sound effect:
   *  - Layer 1: Crisp metallic coin-spend clink-tick (1400 -> 2200 Hz triangle, 0.04s)
   *  - Layer 2: Rising energy charge sweep (220 -> 880 Hz sine+saw, resonant LP sweep, 0.28s)
   *  - Layer 3: Bright ascending C-major shimmer arpeggio (C5->E5->G5->C6, 45ms spacing, ~0.35s decay)
   *  - Layer 4: Punchy soft sub-bass thump (75 -> 45 Hz, 0.12s) on the final shimmer peak
   * Routed through a dedicated compressor + dynamic headroom trim so rapid spam-clicks never clip.
   */
  private playPowerUpProcedural(ctx: AudioContext, vol: number, pScale = 1): boolean {
    const dest = this.sfxInput || this.masterGain || ctx.destination;
    if (!dest) return false;

    const now = ctx.currentTime;
    const pitch = Math.max(0.94, Math.min(1.06, Number(pScale) || 1));

    // Rapid-click headroom scaling prevents cumulative distortion when spam-clicking
    this.activePowerUpVoices = Math.min(8, this.activePowerUpVoices + 1);
    const headroom = 1 / Math.sqrt(Math.max(1, this.activePowerUpVoices));
    const v = Math.max(0.04, Math.min(1, vol * headroom));

    // Dedicated per-burst soft limiter/compressor guard
    let burstOut: AudioNode = dest;
    let burstComp: DynamicsCompressorNode | null = null;
    const burstGain = ctx.createGain();
    burstGain.gain.setValueAtTime(0.92, now);
    try {
      burstComp = ctx.createDynamicsCompressor();
      burstComp.threshold.setValueAtTime(-12, now);
      burstComp.knee.setValueAtTime(14, now);
      burstComp.ratio.setValueAtTime(6, now);
      burstComp.attack.setValueAtTime(0.002, now);
      burstComp.release.setValueAtTime(0.12, now);
      burstGain.connect(burstComp);
      burstComp.connect(dest);
      burstOut = burstGain;
    } catch {
      burstGain.connect(dest);
      burstOut = burstGain;
    }

    const cleanupNodes: AudioNode[] = [burstGain];
    if (burstComp) cleanupNodes.push(burstComp);

    // Layer 1 — Click / Coin Spend Transient (t = 0s, 0.04s, 1400 Hz -> 2200 Hz triangle)
    {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(1400 * pitch, now);
      osc.frequency.exponentialRampToValueAtTime(2200 * pitch, now + 0.04);

      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.22 * v, now + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);

      osc.connect(g);
      g.connect(burstOut);
      osc.start(now);
      osc.stop(now + 0.055);
      cleanupNodes.push(osc, g);

      // Subtle metallic overtone sparkle on coin spend
      const ping = ctx.createOscillator();
      const pingGain = ctx.createGain();
      ping.type = 'sine';
      ping.frequency.setValueAtTime(2800 * pitch, now + 0.004);
      ping.frequency.exponentialRampToValueAtTime(3520 * pitch, now + 0.036);
      pingGain.gain.setValueAtTime(0.0001, now + 0.004);
      pingGain.gain.linearRampToValueAtTime(0.08 * v, now + 0.008);
      pingGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.042);
      ping.connect(pingGain);
      pingGain.connect(burstOut);
      ping.start(now + 0.004);
      ping.stop(now + 0.05);
      cleanupNodes.push(ping, pingGain);
    }

    // Layer 2 — Rising Energy Charge Sweep (t = 0.015s -> 0.295s, 220 Hz -> 880 Hz)
    {
      const t0 = now + 0.015;
      const dur = 0.28;
      const t1 = t0 + dur;

      const sweepLp = ctx.createBiquadFilter();
      sweepLp.type = 'lowpass';
      sweepLp.frequency.setValueAtTime(480, t0);
      sweepLp.frequency.exponentialRampToValueAtTime(3400, t1);
      sweepLp.Q.setValueAtTime(2.6, t0);

      const sweepGain = ctx.createGain();
      sweepGain.gain.setValueAtTime(0.0001, t0);
      sweepGain.gain.linearRampToValueAtTime(0.16 * v, t0 + 0.045);
      sweepGain.gain.setValueAtTime(0.15 * v, t1 - 0.04);
      sweepGain.gain.exponentialRampToValueAtTime(0.0001, t1 + 0.03);

      const sineOsc = ctx.createOscillator();
      sineOsc.type = 'sine';
      sineOsc.frequency.setValueAtTime(220 * pitch, t0);
      sineOsc.frequency.exponentialRampToValueAtTime(880 * pitch, t1);

      const sawOsc = ctx.createOscillator();
      const sawTrim = ctx.createGain();
      sawOsc.type = 'sawtooth';
      sawOsc.frequency.setValueAtTime(220 * pitch, t0);
      sawOsc.frequency.exponentialRampToValueAtTime(880 * pitch, t1);
      sawTrim.gain.setValueAtTime(0.28, t0);

      sineOsc.connect(sweepLp);
      sawOsc.connect(sawTrim);
      sawTrim.connect(sweepLp);
      sweepLp.connect(sweepGain);
      sweepGain.connect(burstOut);

      sineOsc.start(t0);
      sawOsc.start(t0);
      sineOsc.stop(t1 + 0.04);
      sawOsc.stop(t1 + 0.04);
      cleanupNodes.push(sineOsc, sawOsc, sawTrim, sweepLp, sweepGain);
    }

    // Layer 3 — Bright Level-Up Chord / Shimmer (C5 -> E5 -> G5 -> C6, 45ms apart, ~0.35s decay)
    {
      const arpNotes = [523.25, 659.25, 783.99, 1046.5];
      const arpStart = now + 0.16;
      const spacing = 0.045;
      const decaySec = 0.35;

      // Soft stereo-like sparkle echo bus for the chord shimmer
      const shimmerBus = ctx.createGain();
      shimmerBus.gain.setValueAtTime(1, arpStart);
      shimmerBus.connect(burstOut);
      cleanupNodes.push(shimmerBus);

      try {
        const echoFilter = ctx.createBiquadFilter();
        echoFilter.type = 'lowpass';
        echoFilter.frequency.setValueAtTime(4600, arpStart);
        echoFilter.Q.setValueAtTime(0.707, arpStart);

        const delayL = ctx.createDelay(0.15);
        delayL.delayTime.setValueAtTime(0.022, arpStart);
        const delayR = ctx.createDelay(0.15);
        delayR.delayTime.setValueAtTime(0.037, arpStart);

        const wetGain = ctx.createGain();
        wetGain.gain.setValueAtTime(0.2, arpStart);

        shimmerBus.connect(echoFilter);
        echoFilter.connect(delayL);
        echoFilter.connect(delayR);
        delayL.connect(wetGain);
        delayR.connect(wetGain);
        wetGain.connect(burstOut);
        cleanupNodes.push(echoFilter, delayL, delayR, wetGain);
      } catch {
        // Minimal Web Audio mocks fall back cleanly to dry shimmerBus
      }

      const pans = [-0.24, 0.24, -0.16, 0.16];
      arpNotes.forEach((freq, idx) => {
        const noteStart = arpStart + idx * spacing;
        const noteDur = decaySec + (idx === arpNotes.length - 1 ? 0.08 : 0);
        const isFinal = idx === arpNotes.length - 1;

        const bodyOsc = ctx.createOscillator();
        bodyOsc.type = 'sine';
        bodyOsc.frequency.setValueAtTime(freq * pitch, noteStart);

        const sparkleOsc = ctx.createOscillator();
        const sparkleTrim = ctx.createGain();
        sparkleOsc.type = 'triangle';
        sparkleOsc.frequency.setValueAtTime(freq * 2 * pitch, noteStart);
        sparkleTrim.gain.setValueAtTime(isFinal ? 0.16 : 0.1, noteStart);

        const noteGain = ctx.createGain();
        const peak = (isFinal ? 0.21 : 0.145) * v;
        noteGain.gain.setValueAtTime(0.0001, noteStart);
        noteGain.gain.linearRampToValueAtTime(peak, noteStart + 0.008);
        noteGain.gain.exponentialRampToValueAtTime(0.0001, noteStart + noteDur);

        bodyOsc.connect(noteGain);
        sparkleOsc.connect(sparkleTrim);
        sparkleTrim.connect(noteGain);

        let noteOut: AudioNode = shimmerBus;
        if (typeof ctx.createStereoPanner === 'function') {
          try {
            const panner = ctx.createStereoPanner();
            panner.pan.setValueAtTime(pans[idx] ?? 0, noteStart);
            panner.connect(shimmerBus);
            noteOut = panner;
            cleanupNodes.push(panner);
          } catch {
            noteOut = shimmerBus;
          }
        }
        noteGain.connect(noteOut);

        bodyOsc.start(noteStart);
        sparkleOsc.start(noteStart);
        bodyOsc.stop(noteStart + noteDur + 0.025);
        sparkleOsc.stop(noteStart + noteDur + 0.025);
        cleanupNodes.push(bodyOsc, sparkleOsc, sparkleTrim, noteGain);
      });
    }

    // Layer 4 — Soft Sub-Bass Thump (75 Hz -> 45 Hz, 0.12s) right on the final C6 shimmer peak
    {
      const thumpStart = now + 0.16 + 3 * 0.045; // 0.295s (C6 lock-in peak)
      const thumpDur = 0.12;

      const subOsc = ctx.createOscillator();
      subOsc.type = 'sine';
      subOsc.frequency.setValueAtTime(75, thumpStart);
      subOsc.frequency.exponentialRampToValueAtTime(45, thumpStart + thumpDur);

      const subLp = ctx.createBiquadFilter();
      subLp.type = 'lowpass';
      subLp.frequency.setValueAtTime(220, thumpStart);
      subLp.Q.setValueAtTime(0.707, thumpStart);

      const subGain = ctx.createGain();
      subGain.gain.setValueAtTime(0.0001, thumpStart);
      subGain.gain.linearRampToValueAtTime(0.32 * v, thumpStart + 0.006);
      subGain.gain.exponentialRampToValueAtTime(0.0001, thumpStart + thumpDur);

      subOsc.connect(subLp);
      subLp.connect(subGain);
      subGain.connect(burstOut);

      subOsc.start(thumpStart);
      subOsc.stop(thumpStart + thumpDur + 0.02);
      cleanupNodes.push(subOsc, subLp, subGain);
    }

    // Release active voice counter & disconnect nodes cleanly once tail decays
    setTimeout(() => {
      this.activePowerUpVoices = Math.max(0, this.activePowerUpVoices - 1);
      cleanupNodes.forEach((node) => {
        try {
          node.disconnect();
        } catch {
          // Ignore disconnect errors
        }
      });
    }, 820);

    return true;
  }

  /**
   * Subtle lower-pitched dull thud/buzz when PokéCoins are insufficient for Power Up.
   */
  private playPowerUpErrorProcedural(ctx: AudioContext, vol: number): boolean {
    const dest = this.masterGain || this.sfxInput || ctx.destination;
    if (!dest) return false;

    const now = ctx.currentTime;
    const v = Math.max(0.04, Math.min(0.95, vol));

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(420, now);
    lp.Q.setValueAtTime(0.8, now);
    lp.connect(dest);

    const nodes: AudioNode[] = [lp];
    const beats = [
      { offset: 0, f0: 165, f1: 108, dur: 0.14, gain: 0.22 * v },
      { offset: 0.085, f0: 132, f1: 88, dur: 0.14, gain: 0.18 * v },
    ];

    beats.forEach(({ offset, f0, f1, dur, gain }) => {
      const t0 = now + offset;
      const tri = ctx.createOscillator();
      tri.type = 'triangle';
      tri.frequency.setValueAtTime(f0, t0);
      tri.frequency.exponentialRampToValueAtTime(f1, t0 + dur);

      const buzz = ctx.createOscillator();
      const buzzTrim = ctx.createGain();
      buzz.type = 'sawtooth';
      buzz.frequency.setValueAtTime(f0 * 0.5, t0);
      buzz.frequency.exponentialRampToValueAtTime(f1 * 0.5, t0 + dur);
      buzzTrim.gain.setValueAtTime(0.28, t0);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(gain, t0 + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

      tri.connect(g);
      buzz.connect(buzzTrim);
      buzzTrim.connect(g);
      g.connect(lp);

      tri.start(t0);
      buzz.start(t0);
      tri.stop(t0 + dur + 0.02);
      buzz.stop(t0 + dur + 0.02);
      nodes.push(tri, buzz, buzzTrim, g);
    });

    setTimeout(() => {
      nodes.forEach((node) => {
        try {
          node.disconnect();
        } catch {
          // Ignore disconnect errors
        }
      });
    }, 340);

    return true;
  }

  /**
   * Wonder Trade Portal swirling cosmic warp-whoosh (~1.75s):
   * Smooth bandpass-filtered air swirl + dual detuned warm sine vortex spiral (zero harshness).
   */
  private playWonderWarpProcedural(ctx: AudioContext, vol: number): boolean {
    const dest = this.sfxInput || this.masterGain || ctx.destination;
    if (!dest) return false;

    const now = ctx.currentTime;
    const v = Math.max(0.04, Math.min(0.95, vol));
    const dur = 1.72;
    const nodes: AudioNode[] = [];

    const bus = ctx.createGain();
    bus.gain.setValueAtTime(0.0001, now);
    bus.gain.linearRampToValueAtTime(0.85 * v, now + 0.14);
    bus.gain.setValueAtTime(0.92 * v, now + 0.92);
    bus.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    const warmLp = ctx.createBiquadFilter();
    warmLp.type = 'lowpass';
    warmLp.frequency.setValueAtTime(2800, now);
    warmLp.Q.setValueAtTime(0.707, now);
    bus.connect(warmLp);
    warmLp.connect(dest);
    nodes.push(bus, warmLp);

    // Layer 1: Filtered noise cosmic whoosh sweep (240 Hz -> 1550 Hz -> 420 Hz)
    try {
      const sampleRate = ctx.sampleRate || 44100;
      const frameCount = Math.floor(sampleRate * dur);
      const noiseBuf = ctx.createBuffer(1, frameCount, sampleRate);
      const data = noiseBuf.getChannelData(0);
      let prev = 0;
      for (let i = 0; i < frameCount; i += 1) {
        const white = Math.random() * 2 - 1;
        prev = prev * 0.65 + white * 0.35;
        data[i] = prev;
      }
      const noiseSrc = ctx.createBufferSource();
      noiseSrc.buffer = noiseBuf;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.setValueAtTime(0.82, now);
      bp.frequency.setValueAtTime(240, now);
      bp.frequency.exponentialRampToValueAtTime(1550, now + 0.88);
      bp.frequency.exponentialRampToValueAtTime(420, now + dur);

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.0001, now);
      nGain.gain.linearRampToValueAtTime(0.26 * v, now + 0.35);
      nGain.gain.linearRampToValueAtTime(0.32 * v, now + 0.88);
      nGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      noiseSrc.connect(bp);
      bp.connect(nGain);
      nGain.connect(bus);
      noiseSrc.start(now);
      noiseSrc.stop(now + dur + 0.02);
      nodes.push(noiseSrc, bp, nGain);
    } catch {
      // Skip noise layer if createBuffer unavailable
    }

    // Layer 2: Dual orbital sine vortex sweep (196 Hz -> 587 Hz -> 392 Hz) with gentle spin pulse
    const oscA = ctx.createOscillator();
    const oscB = ctx.createOscillator();
    oscA.type = 'sine';
    oscB.type = 'sine';
    oscA.frequency.setValueAtTime(196, now);
    oscA.frequency.exponentialRampToValueAtTime(587.33, now + 0.9);
    oscA.frequency.exponentialRampToValueAtTime(392, now + dur);

    oscB.frequency.setValueAtTime(293.66, now);
    oscB.frequency.exponentialRampToValueAtTime(880, now + 0.9);
    oscB.frequency.exponentialRampToValueAtTime(523.25, now + dur);

    const spiralGain = ctx.createGain();
    spiralGain.gain.setValueAtTime(0.0001, now);
    spiralGain.gain.linearRampToValueAtTime(0.18 * v, now + 0.2);
    spiralGain.gain.linearRampToValueAtTime(0.24 * v, now + 0.9);
    spiralGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    const lfo = ctx.createOscillator();
    const lfoDepth = ctx.createGain();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(4.5, now);
    lfo.frequency.linearRampToValueAtTime(11.5, now + 0.9);
    lfo.frequency.linearRampToValueAtTime(3.2, now + dur);
    lfoDepth.gain.setValueAtTime(0.05 * v, now);
    lfo.connect(lfoDepth);
    lfoDepth.connect(spiralGain.gain);

    oscA.connect(spiralGain);
    oscB.connect(spiralGain);
    spiralGain.connect(bus);

    oscA.start(now);
    oscB.start(now);
    lfo.start(now);
    oscA.stop(now + dur + 0.03);
    oscB.stop(now + dur + 0.03);
    lfo.stop(now + dur + 0.03);
    nodes.push(oscA, oscB, spiralGain, lfo, lfoDepth);

    setTimeout(() => {
      nodes.forEach((n) => {
        try {
          n.disconnect();
        } catch {
          // Ignore
        }
      });
    }, 1900);

    return true;
  }

  /**
   * Wonder Trade celebration reveal fanfare (~0.95s):
   * Warm low-end impact thump + ascending C-major-9 celesta-bell arpeggio (zero harsh ring).
   */
  private playWonderCelebrateProcedural(ctx: AudioContext, vol: number, pScale = 1): boolean {
    const dest = this.sfxInput || this.masterGain || ctx.destination;
    if (!dest) return false;

    const now = ctx.currentTime;
    const v = Math.max(0.04, Math.min(0.95, vol));
    const pitch = Math.max(0.94, Math.min(1.08, Number(pScale) || 1));
    const nodes: AudioNode[] = [];

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(3600, now);
    lp.Q.setValueAtTime(0.707, now);
    lp.connect(dest);
    nodes.push(lp);

    // Warm reveal sub-bloom thump
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(92, now);
    sub.frequency.exponentialRampToValueAtTime(48, now + 0.16);
    subGain.gain.setValueAtTime(0.0001, now);
    subGain.gain.linearRampToValueAtTime(0.28 * v, now + 0.01);
    subGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
    sub.connect(subGain);
    subGain.connect(lp);
    sub.start(now);
    sub.stop(now + 0.2);
    nodes.push(sub, subGain);

    // Ascending celesta-harp celebration chord (C5 -> E5 -> G5 -> B5 -> D6 -> C6)
    const freqs = [523.25, 659.25, 783.99, 987.77, 1174.66, 1046.5];
    freqs.forEach((f, idx) => {
      const t0 = now + idx * 0.058;
      const isFinal = idx === freqs.length - 1;
      const noteDur = isFinal ? 0.56 : 0.34;

      const body = ctx.createOscillator();
      body.type = 'sine';
      body.frequency.setValueAtTime(f * pitch, t0);

      const over = ctx.createOscillator();
      const overTrim = ctx.createGain();
      over.type = 'sine';
      over.frequency.setValueAtTime(f * 2 * pitch, t0);
      overTrim.gain.setValueAtTime(isFinal ? 0.16 : 0.1, t0);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime((isFinal ? 0.22 : 0.14) * v, t0 + 0.009);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + noteDur);

      body.connect(g);
      over.connect(overTrim);
      overTrim.connect(g);
      g.connect(lp);

      body.start(t0);
      over.start(t0);
      body.stop(t0 + noteDur + 0.02);
      over.stop(t0 + noteDur + 0.02);
      nodes.push(body, over, overTrim, g);
    });

    setTimeout(() => {
      nodes.forEach((n) => {
        try {
          n.disconnect();
        } catch {
          // Ignore
        }
      });
    }, 1150);

    return true;
  }

  // =========================================================================
  // AUTHENTIC POKÉAPI POKÉMON CRIES (CACHED + GRACEFUL SILENT FALLBACK)
  // =========================================================================
  public getPokemonCryUrl(pokemonId: number | string): string {
    const num = Math.max(1, Math.floor(Number(pokemonId) || 25));
    return `https://raw.githubusercontent.com/PokeAPI/cries/main/cries/pokemon/latest/${num}.ogg`;
  }

  public playPokemonCry(
    pokemonId: number | string,
    volumeScale = 1,
    fallbackSpeciesId?: number | string | null,
    playbackRate = 1
  ): boolean {
    const sfxGain = this.getEffectiveSfxGain();
    if (sfxGain <= 0.001 || this.cryUnavailable) return false;
    if (typeof window === 'undefined' || typeof window.Audio !== 'function') return false;

    const id = Math.floor(Number(pokemonId));
    const fallbackId = Math.floor(Number(fallbackSpeciesId || 0));
    if (!Number.isFinite(id) || id <= 0) return false;

    // Auto-duck BGM cleanly so the Pokémon cry punches through
    this.duckBgm(DEFAULT_DUCK_AMOUNT, DEFAULT_DUCK_DURATION_MS);

    try {
      let cached = this.cryCache.get(id);
      if (!cached) {
        const probe = new window.Audio();
        if (typeof probe.canPlayType === 'function') {
          const canOgg = probe.canPlayType('audio/ogg; codecs="vorbis"') || probe.canPlayType('audio/ogg');
          if (canOgg === '') {
            // Browser (e.g., Safari without OGG) cannot decode .ogg — silent graceful fallback
            this.cryUnavailable = true;
            return false;
          }
        }
        cached = new window.Audio(this.getPokemonCryUrl(id));
        cached.preload = 'auto';
        if (this.cryCache.size >= MAX_CRY_CACHE) {
          const oldestKey = this.cryCache.keys().next().value;
          if (oldestKey !== undefined) this.cryCache.delete(oldestKey);
        }
        this.cryCache.set(id, cached);
      }

      // Play a fresh clone (or rewind if cloneNode unavailable in mocks) so overlapping cries don't clip
      const player =
        typeof cached.cloneNode === 'function'
          ? (cached.cloneNode(true) as HTMLAudioElement)
          : cached;

      const balancedVol = Math.max(
        0.04,
        Math.min(0.65, sfxGain * 0.45 * Math.max(0.2, Math.min(1.5, Number(volumeScale) || 1)))
      );
      player.volume = balancedVol;
      const safeRate = Math.max(0.6, Math.min(1.4, Number(playbackRate) || 1));
      try {
        player.playbackRate = safeRate;
        player.currentTime = 0;
        if (player === cached && safeRate !== 1) {
          player.onended = () => {
            try {
              player.playbackRate = 1;
            } catch {
              // Ignore
            }
          };
        }
      } catch {
        // Ignore
      }

      let retriedFallback = false;
      const tryBaseSpeciesFallback = () => {
        if (retriedFallback) return;
        retriedFallback = true;
        if (Number.isFinite(fallbackId) && fallbackId > 0 && fallbackId !== id) {
          this.playPokemonCry(fallbackId, volumeScale, null, safeRate);
        }
      };

      if (Number.isFinite(fallbackId) && fallbackId > 0 && fallbackId !== id) {
        player.onerror = () => tryBaseSpeciesFallback();
      }

      const p = player.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {
          // Graceful fallback to base species cry (e.g., Mega/Regional forms missing latest/{id}.ogg)
          tryBaseSpeciesFallback();
        });
      }
      return true;
    } catch {
      return false;
    }
  }
}

export const audioEngine = new GlobalAudioEngineImpl();

// Convenience top-level exports for direct imports across the app
export const initAudioEngine = () => audioEngine.init();
export const unlockAudioEngine = () => audioEngine.unlock();
export const playSfx = (name: StudioSfxName, options?: PlaySfxOptions) =>
  audioEngine.playSfx(name, options);
export const playMatchStartOnce = (matchKey: string, options?: PlaySfxOptions) =>
  audioEngine.playMatchStartOnce(matchKey, options);
export const playPokemonCry = (
  pokemonId: number | string,
  volumeScale?: number,
  fallbackSpeciesId?: number | string | null,
  playbackRate?: number
) => audioEngine.playPokemonCry(pokemonId, volumeScale, fallbackSpeciesId, playbackRate);
export const duckBgm = (amount?: number, durationMs?: number) =>
  audioEngine.duckBgm(amount, durationMs);
export const setRouteBgm = (routeOrPath: string) => audioEngine.setRouteTrack(routeOrPath);
export const pushBgmOverride = (id: string, track: BgmTrackKey) =>
  audioEngine.pushBgmOverride(id, track);
export const popBgmOverride = (id: string) => audioEngine.popBgmOverride(id);
export const enterBattleMode = (lockId?: string) => audioEngine.enterBattleMode(lockId);
export const exitBattleMode = (lockId?: string) => audioEngine.exitBattleMode(lockId);
export const isBgmSuppressed = () => audioEngine.isBgmSuppressed();
export const setMusicEnabled = (enabled: boolean) => audioEngine.setMusicEnabled(enabled);
export const toggleMusic = () => audioEngine.toggleMusic();
export const setSfxEnabled = (enabled: boolean) => audioEngine.setSfxEnabled(enabled);
export const toggleSfx = () => audioEngine.toggleSfx();
export const playPowerUpSfx = (options?: PlaySfxOptions) =>
  audioEngine.playSfx('sfx-power-up', { forceGesture: true, ...options });
export const playPowerUpErrorSfx = (options?: PlaySfxOptions) =>
  audioEngine.playSfx('sfx-power-up-error', { forceGesture: true, ...options });
export const playWonderWarpSfx = (options?: PlaySfxOptions) =>
  audioEngine.playSfx('sfx-wonder-warp', { forceGesture: true, ...options });
export const playWonderCelebrateSfx = (options?: PlaySfxOptions) =>
  audioEngine.playSfx('sfx-wonder-celebrate', { forceGesture: true, ...options });
