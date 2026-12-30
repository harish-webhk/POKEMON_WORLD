/**
 * Deduplicated Audio Event Bus — prevents Realtime reconnects or rapid React
 * re-renders from firing duplicate audio notifications.
 */

const listeners = new Set();
const recentEventKeys = new Map();

export function emitAudioEvent(eventId, { dedupeKey = null, dedupeWindowMs = 2500, meta = {} } = {}) {
  const now = Date.now();

  if (dedupeKey) {
    const prevTs = recentEventKeys.get(dedupeKey) || 0;
    if (now - prevTs < dedupeWindowMs) {
      return false;
    }
    recentEventKeys.set(dedupeKey, now);
    if (recentEventKeys.size > 200) {
      const oldestKey = recentEventKeys.keys().next().value;
      if (oldestKey !== undefined) recentEventKeys.delete(oldestKey);
    }
  }

  for (const fn of listeners) {
    try {
      fn({ eventId, meta, timestamp: now });
    } catch {
      // Ignore subscriber error
    }
  }
  return true;
}

export function onAudioEvent(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function clearAudioEventDedupe() {
  recentEventKeys.clear();
}
