/**
 * Deterministic shared world clock (season / time of day / weather).
 * Pure function of a UTC timestamp — the Supabase function `catch_world_state`
 * implements exactly the same integer math so server and clients always agree.
 */
import {
  DESTINATIONS,
  DESTINATION_MAP,
  SEASONS,
  SEASON_WEATHER_SHIFT,
  TIME_SLOTS,
  WEATHERS,
  WORLD_CLOCK,
} from './worldConfig.js';

const MOD = 2147483647;

/** Integer hash -> [0,1). Keeps every intermediate < 2^53 so SQL bigint matches exactly. */
export function worldHash01(windowIndex, destIndex, seasonIndex) {
  let h = ((windowIndex % 1000003) * 48271 + (destIndex + 1) * 7919 + seasonIndex * 104729) % MOD;
  h = (h * 48271) % MOD;
  h = (h * 48271) % MOD;
  return h / MOD;
}

export function getSeasonIndex(nowMs, clock = WORLD_CLOCK) {
  const hours = Math.floor((nowMs - clock.epochMs) / 3600000);
  const idx = Math.floor(hours / clock.seasonLengthHours);
  return ((idx % 4) + 4) % 4;
}

export function getSeasonProgress(nowMs, clock = WORLD_CLOCK) {
  const seasonMs = clock.seasonLengthHours * 3600000;
  const into = (((nowMs - clock.epochMs) % seasonMs) + seasonMs) % seasonMs;
  return into / seasonMs;
}

export function getTimeSlotIndex(nowMs, clock = WORLD_CLOCK) {
  const minutes = Math.floor((nowMs - clock.epochMs) / 60000);
  const dayMin = clock.dayLengthMinutes;
  const into = ((minutes % dayMin) + dayMin) % dayMin;
  return Math.min(3, Math.floor((into / dayMin) * 4));
}

/** In-game clock hour (0-23.99) for display purposes. */
export function getInGameHour(nowMs, clock = WORLD_CLOCK) {
  const ms = clock.dayLengthMinutes * 60000;
  const into = (((nowMs - clock.epochMs) % ms) + ms) % ms;
  return (into / ms) * 24;
}

export function getWeatherWindowIndex(nowMs, clock = WORLD_CLOCK) {
  return Math.floor((nowMs - clock.epochMs) / (clock.weatherWindowMinutes * 60000));
}

export function destinationIndex(destinationId) {
  const i = DESTINATIONS.findIndex((d) => d.id === destinationId);
  return i < 0 ? 0 : i;
}

export function pickWeather(destinationId, seasonIndex, windowIndex) {
  const dest = DESTINATION_MAP.get(destinationId) || DESTINATIONS[0];
  const season = SEASONS[seasonIndex];
  const shift = SEASON_WEATHER_SHIFT[season] || {};
  // Iterate in canonical WEATHERS order so JS and SQL accumulate identically.
  const entries = WEATHERS.map((w) => [w, Number(dest.weatherWeights?.[w] || 0) * Number(shift[w] ?? 1)]).filter(
    ([, wt]) => wt > 0
  );
  const total = entries.reduce((s, [, wt]) => s + wt, 0);
  const r = worldHash01(windowIndex, destinationIndex(destinationId), seasonIndex) * total;
  let acc = 0;
  for (const [w, wt] of entries) {
    acc += wt;
    if (r < acc) return w;
  }
  return entries[entries.length - 1][0];
}

/**
 * @returns {{season:string, timeSlot:string, weather:string, seasonIndex:number,
 *   seasonProgress:number, hour:number, weatherWindow:number, weatherChangesAtMs:number, destinationId:string}}
 */
export function getWorldState(destinationId, nowMs = Date.now(), clock = WORLD_CLOCK) {
  const seasonIndex = getSeasonIndex(nowMs, clock);
  const windowIndex = getWeatherWindowIndex(nowMs, clock);
  return {
    destinationId,
    season: SEASONS[seasonIndex],
    seasonIndex,
    seasonProgress: getSeasonProgress(nowMs, clock),
    timeSlot: TIME_SLOTS[getTimeSlotIndex(nowMs, clock)],
    hour: getInGameHour(nowMs, clock),
    weather: pickWeather(destinationId, seasonIndex, windowIndex),
    weatherWindow: windowIndex,
    weatherChangesAtMs: clock.epochMs + (windowIndex + 1) * clock.weatherWindowMinutes * 60000,
    nowMs,
  };
}

export function formatInGameTime(hour) {
  const h = Math.floor(hour) % 24;
  const m = Math.floor((hour - Math.floor(hour)) * 60);
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

/** UTC day / ISO-week period keys used for mission rotation and claims. */
export function getPeriodStart(period, nowMs = Date.now()) {
  const d = new Date(nowMs);
  const dayStart = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  if (period === 'daily') return dayStart;
  const dow = (new Date(dayStart).getUTCDay() + 6) % 7; // Monday = 0
  return dayStart - dow * 86400000;
}

export function getPeriodEnd(period, nowMs = Date.now()) {
  return getPeriodStart(period, nowMs) + (period === 'daily' ? 1 : 7) * 86400000;
}

export function periodDateString(periodStartMs) {
  return new Date(periodStartMs).toISOString().slice(0, 10);
}
