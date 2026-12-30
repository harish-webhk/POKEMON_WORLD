/**
 * Lightweight, Privacy-Friendly Mode Analytics
 * - Zero third-party ad trackers, zero PII (never sends email, user_id, or fingerprints).
 * - Tracks only aggregated mode usage events (`mode_opened`, `pack_opened`,
 *   `catch_completed`, `battle_finished`) to `public.mode_analytics` via RPC + local summary.
 */
import { isSupabaseConfigured, supabase } from '../services/supabaseClient.js';

export type ModeAnalyticsEvent =
  | 'mode_opened'
  | 'pack_opened'
  | 'catch_completed'
  | 'battle_finished';

export const ALLOWED_ANALYTICS_EVENTS: ReadonlySet<ModeAnalyticsEvent> = new Set([
  'mode_opened',
  'pack_opened',
  'catch_completed',
  'battle_finished',
]);

const LOCAL_ANALYTICS_KEY = 'pda_mode_analytics_v1';
const DEDUPE_WINDOW_MS = 1500;
let lastTrackedKey = '';
let lastTrackedMs = 0;

function normalizeModeId(mode: string): string {
  return String(mode || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, 64);
}

function getUtcDay(): string {
  const d = new Date();
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(
    d.getUTCDate()
  ).padStart(2, '0')}`;
}

export function readLocalModeAnalytics(): Record<string, number> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(LOCAL_ANALYTICS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function trackModeEvent(eventName: ModeAnalyticsEvent, mode: string): boolean {
  if (!ALLOWED_ANALYTICS_EVENTS.has(eventName)) return false;
  const cleanMode = normalizeModeId(mode);
  if (!cleanMode) return false;

  const now = Date.now();
  const dedupeKey = `${eventName}:${cleanMode}`;
  if (eventName === 'mode_opened' && dedupeKey === lastTrackedKey && now - lastTrackedMs < DEDUPE_WINDOW_MS) {
    return false;
  }
  lastTrackedKey = dedupeKey;
  lastTrackedMs = now;

  // 1. Update local anonymous daily aggregate counter
  if (typeof window !== 'undefined') {
    try {
      const counts = readLocalModeAnalytics();
      const bucket = `${getUtcDay()}:${eventName}:${cleanMode}`;
      counts[bucket] = Number(counts[bucket] || 0) + 1;
      window.localStorage.setItem(LOCAL_ANALYTICS_KEY, JSON.stringify(counts));
    } catch {
      // Ignore quota errors
    }
  }

  // 2. Fire-and-forget anonymous RPC into public.mode_analytics (zero PII)
  if (isSupabaseConfigured() && supabase) {
    supabase
      .rpc('track_mode_event_rpc', {
        p_event_name: eventName,
        p_mode_id: cleanMode,
      })
      .then(() => {})
      .catch(() => {});
  }

  return true;
}
