/**
 * Daily Loop Onboarding Tracker
 * Tracks 3 daily core-loop steps per UTC day in localStorage (scoped by userId):
 *   1. step_1_collect — Catch or Pull (PokéCatch / PokéPacks) -> Grow your Dex
 *   2. step_2_squad   — Build Squad (My Squad / PokéExchange) -> Set your 6v6 team
 *   3. step_3_battle  — Battle & Earn (PokéDraft / PokéRaid) -> Win coins & rank
 */

export const DAILY_LOOP_STORAGE_KEY = 'pda_daily_loop_v1';
export const DAILY_LOOP_UI_KEY = 'pda_daily_loop_ui_v1';
export const DAILY_LOOP_UPDATED_EVENT = 'pda:daily-loop-updated';

export const DAILY_LOOP_STEPS = Object.freeze([
  {
    id: 'step_1_collect',
    number: 1,
    title: 'Catch or Pull',
    modesLabel: 'PokéCatch / PokéPacks',
    subtitle: 'Grow your Dex',
    primaryRoute: 'catch',
    secondaryRoute: 'pokepacks',
    primaryLabel: 'PokéCatch',
    secondaryLabel: 'PokéPacks',
    accent: 'emerald',
  },
  {
    id: 'step_2_squad',
    number: 2,
    title: 'Build Squad',
    modesLabel: 'My Squad / PokéExchange',
    subtitle: 'Set your 6v6 team',
    primaryRoute: 'squad',
    secondaryRoute: 'exchange',
    primaryLabel: 'My Squad',
    secondaryLabel: 'PokéExchange',
    accent: 'cyan',
  },
  {
    id: 'step_3_battle',
    number: 3,
    title: 'Battle & Earn',
    modesLabel: 'PokéDraft / PokéRaid',
    subtitle: 'Win coins & rank',
    primaryRoute: 'draft-hub',
    secondaryRoute: 'raid',
    primaryLabel: 'PokéDraft',
    secondaryLabel: 'PokéRaid',
    accent: 'amber',
  },
]);

export function getDailyLoopUtcDayKey(date = new Date()) {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getStorageKey(userId) {
  return `${DAILY_LOOP_STORAGE_KEY}:${userId || 'guest'}`;
}

export function readDailyLoopState(userId = null, date = new Date()) {
  const dayKey = getDailyLoopUtcDayKey(date);
  const empty = { dayKey, completed: {} };
  if (typeof window === 'undefined') return empty;
  try {
    const raw = window.localStorage.getItem(getStorageKey(userId));
    if (!raw) return empty;
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.dayKey !== dayKey || typeof parsed.completed !== 'object') {
      return empty;
    }
    return {
      dayKey,
      completed: { ...parsed.completed },
    };
  } catch {
    return empty;
  }
}

export function markDailyLoopStepCompleted(stepId, userId = null, date = new Date()) {
  if (!stepId) return readDailyLoopState(userId, date);
  const current = readDailyLoopState(userId, date);
  if (current.completed[stepId]) return current;

  const next = {
    dayKey: current.dayKey,
    completed: {
      ...current.completed,
      [stepId]: new Date().toISOString(),
    },
  };

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(getStorageKey(userId), JSON.stringify(next));
      window.dispatchEvent(
        new CustomEvent(DAILY_LOOP_UPDATED_EVENT, {
          detail: { userId: userId || 'guest', stepId, state: next },
        })
      );
    } catch {
      // Ignore quota errors
    }
  }
  return next;
}

export function readDailyLoopCollapsed() {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(DAILY_LOOP_UI_KEY) === 'collapsed';
  } catch {
    return false;
  }
}

export function writeDailyLoopCollapsed(collapsed) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(DAILY_LOOP_UI_KEY, collapsed ? 'collapsed' : 'expanded');
  } catch {
    // Ignore quota errors
  }
}
