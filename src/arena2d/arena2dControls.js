import {
  fireArena2DMove,
  getActiveArenaUnit,
  getNextSwitchCandidateIndex,
  switchArena2DPokemon,
  triggerArena2DProtect,
} from './arena2dBattleEngine.js';

export const ARENA_MOVE_KEY_HINTS = Object.freeze(['I', 'J', 'K', 'L']);

export const ARENA_MOVEMENT_KEYS = Object.freeze({
  w: { key: 'w', symbol: 'W', label: 'Up', axis: 'y', delta: -1 },
  s: { key: 's', symbol: 'S', label: 'Down', axis: 'y', delta: 1 },
  a: { key: 'a', symbol: 'A', label: 'Left', axis: 'x', delta: -1 },
  d: { key: 'd', symbol: 'D', label: 'Right', axis: 'x', delta: 1 },
});

export const ARENA_BATTLE_KEY_MAP = Object.freeze({
  i: { type: 'attack', moveIndex: 0, keyLabel: 'I', defaultLabel: 'Attack 1' },
  j: { type: 'attack', moveIndex: 1, keyLabel: 'J', defaultLabel: 'Attack 2' },
  k: { type: 'attack', moveIndex: 2, keyLabel: 'K', defaultLabel: 'Attack 3' },
  l: { type: 'attack', moveIndex: 3, keyLabel: 'L', defaultLabel: 'Attack 4' },
  h: { type: 'protect', keyLabel: 'H', defaultLabel: 'Protect / Shield' },
  q: { type: 'switch', keyLabel: 'Q', defaultLabel: 'Switch Pokémon' },
  ' ': { type: 'pause', keyLabel: 'SPACE', defaultLabel: 'Pause / Resume' },
});

export function normalizeArenaKey(key, code = '') {
  if (code === 'Space') return ' ';
  const raw = String(key || '').toLowerCase();
  if (raw === 'spacebar') return ' ';
  return raw;
}

/**
 * Prevent game hotkeys or movement from hijacking text inputs or editable elements.
 */
export function isEditableTarget(target = null, activeElement = null) {
  const candidates = [target, activeElement].filter(Boolean);
  for (const el of candidates) {
    const tag = String(el.tagName || '').toUpperCase();
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    if (el.isContentEditable) return true;
    if (typeof el.getAttribute === 'function' && el.getAttribute('role') === 'textbox') {
      return true;
    }
  }
  return false;
}

export function isArenaControlKey(normalizedKey) {
  return Boolean(ARENA_MOVEMENT_KEYS[normalizedKey] || ARENA_BATTLE_KEY_MAP[normalizedKey]);
}

export function resolveBattleKeyAction(rawKey, code = '') {
  const normalized = normalizeArenaKey(rawKey, code);
  return ARENA_BATTLE_KEY_MAP[normalized] || null;
}

export function normalizeDirectionVector(x = 0, y = 0) {
  const nx = Number(x) || 0;
  const ny = Number(y) || 0;
  const mag = Math.hypot(nx, ny);
  if (mag < 0.001) return { x: 0, y: 0 };
  return { x: nx / mag, y: ny / mag };
}

export function computeMovementVectorFromKeys(keysPressed, dpadDir = { x: 0, y: 0 }) {
  let x = Number(dpadDir?.x) || 0;
  let y = Number(dpadDir?.y) || 0;
  if (keysPressed && typeof keysPressed.has === 'function') {
    if (keysPressed.has('w')) y -= 1;
    if (keysPressed.has('s')) y += 1;
    if (keysPressed.has('a')) x -= 1;
    if (keysPressed.has('d')) x += 1;
  }
  return { x, y };
}

/**
 * Execute one validated Arena 3D battle action for `side`.
 * Delegates exclusively to the shared arena2dBattleEngine functions.
 */
export function executeArena2DKeyAction(state, side, action, { countdownStep = -1 } = {}) {
  if (!state || !action) return { handled: false, ok: false };
  if (countdownStep >= 0 || state.phase !== 'battle') {
    return { handled: false, ok: false, reason: 'Battle is not active.' };
  }

  if (action.type === 'pause') {
    state.paused = !state.paused;
    return {
      handled: true,
      ok: true,
      actionType: 'pause',
      paused: state.paused,
      sound: 'click',
    };
  }

  if (state.paused) {
    return { handled: true, ok: false, actionType: action.type, reason: 'Battle is paused.' };
  }

  if (action.type === 'attack') {
    const unit = getActiveArenaUnit(state, side);
    if (!unit?.moves?.[action.moveIndex]) {
      return {
        handled: true,
        ok: false,
        actionType: 'attack',
        moveIndex: action.moveIndex,
        reason: 'No move assigned to this slot.',
      };
    }
    const res = fireArena2DMove(state, side, action.moveIndex);
    return {
      handled: true,
      ...res,
      actionType: 'attack',
      moveIndex: action.moveIndex,
      sound: res.ok ? 'auctionBid' : null,
    };
  }

  if (action.type === 'protect') {
    const res = triggerArena2DProtect(state, side);
    return {
      handled: true,
      ...res,
      actionType: 'protect',
      sound: res.ok ? 'click' : null,
    };
  }

  if (action.type === 'switch') {
    const targetIdx = getNextSwitchCandidateIndex(state, side);
    if (targetIdx < 0) {
      return {
        handled: true,
        ok: false,
        actionType: 'switch',
        reason: 'No healthy squad Pokémon available.',
      };
    }
    const res = switchArena2DPokemon(state, side, targetIdx);
    return {
      handled: true,
      ...res,
      actionType: 'switch',
      targetSlot: targetIdx,
      sound: res.ok ? 'turnChange' : null,
    };
  }

  return { handled: false, ok: false };
}

/**
 * Derive live view-model for the Arena2DKeyboardGuide component from current engine state.
 */
export function buildKeyboardGuideViewModel(state, side = 'A', { countdownStep = -1 } = {}) {
  const activeUnit = state ? getActiveArenaUnit(state, side) : null;
  const paused = Boolean(state?.paused);
  const inactive = !state || state.phase !== 'battle' || countdownStep >= 0;
  const statusLocked = activeUnit?.status === 'sleep' || activeUnit?.status === 'freeze';
  const unitUnavailable = !activeUnit || activeUnit.fainted || statusLocked;

  const moves = ARENA_MOVE_KEY_HINTS.map((keyLabel, moveIndex) => {
    const mv = activeUnit?.moves?.[moveIndex] || null;
    if (!mv) {
      return {
        keyLabel,
        moveIndex,
        hasMove: false,
        name: 'No Move',
        type: null,
        pp: 0,
        maxPp: 0,
        cooldownRemainingMs: 0,
        disabled: true,
      };
    }
    const cdMs = mv.cooldownRemainingMs || 0;
    const pp = mv.pp ?? 0;
    const maxPp = mv.max_pp ?? mv.pp ?? 0;
    return {
      keyLabel,
      moveIndex,
      hasMove: true,
      name: mv.display_name || mv.name || `Move ${moveIndex + 1}`,
      type: mv.type_name || 'normal',
      pp,
      maxPp,
      cooldownRemainingMs: cdMs,
      disabled: inactive || paused || unitUnavailable || cdMs > 0 || pp <= 0,
    };
  });

  const protectCdMs = activeUnit?.protectCooldownMs || 0;
  const protectActiveMs = activeUnit?.protectRemainingMs || 0;
  const nextIdx = state ? getNextSwitchCandidateIndex(state, side) : -1;
  const team = state ? (side === 'A' ? state.teamA : state.teamB) : [];
  const nextCandidate = nextIdx >= 0 ? team?.[nextIdx] || null : null;
  const switchCdMs = state?.switchCooldownMs?.[side] || 0;

  return {
    activePokemonName: activeUnit?.displayName || 'Active Pokémon',
    moves,
    protect: {
      keyLabel: 'H',
      label: 'Protect / Shield',
      cooldownMs: protectCdMs,
      activeMs: protectActiveMs,
      disabled: inactive || paused || !activeUnit || activeUnit.fainted || protectCdMs > 0,
    },
    switchAction: {
      keyLabel: 'Q',
      label: 'Switch Pokémon',
      nextPokemonName: nextCandidate?.displayName || null,
      targetSlot: nextIdx,
      cooldownMs: switchCdMs,
      disabled: inactive || paused || nextIdx < 0 || switchCdMs > 0,
    },
    pause: {
      keyLabel: 'SPACE',
      label: paused ? 'Resume' : 'Pause',
      paused,
      disabled: !state || state.phase !== 'battle' || countdownStep >= 0,
    },
  };
}
