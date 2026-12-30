/**
 * PokéRaid — Zero-Dependency Daily UTC Rotating Raid Board & Win Streak Helpers
 *
 * Pure TypeScript module with ZERO Three.js / heavy imports so it can be imported
 * directly on the Homepage (`/`) without bloating the critical entry bundle.
 *
 * The deterministic UTC day index formula and all 100 Tier 2–6 boss pools are mirrored 1:1
 * in `supabase/migrations/067_pokeraid_100_bosses.sql` so server-validated daily bonuses
 * always match the client UI worldwide.
 */

export type DailyRaidTier = 2 | 3 | 4 | 5 | 6;

export const DAILY_FEATURED_BONUS_PCT = 25;
export const MAX_STREAK_BONUS_PCT = 25;
export const STREAK_BONUS_PER_DAY_PCT = 5;

const TIER_BOSS_POOLS: Readonly<Record<DailyRaidTier, readonly string[]>> = Object.freeze({
  2: [
    'solgaleo', 'lunala', 'giratina-origin', 'charizard', 'greninja',
    'sceptile', 'gengar', 'dragonite', 'scizor', 'suicune',
    'uxie', 'mesprit', 'azelf', 'raikou', 'entei',
    'articuno', 'zapdos', 'moltres', 'lucario', 'garchomp',
  ],
  3: [
    'kyurem-black', 'kyurem-white', 'zacian-crowned', 'zamazenta-crowned', 'zacian',
    'thundurus', 'thundurus-therian', 'tornadus-therian', 'landorus-therian', 'hoopa',
    'deoxys', 'darkrai', 'latios', 'latias', 'heatran',
    'cresselia', 'cobalion', 'terrakion', 'virizion', 'nihilego',
  ],
  4: [
    'groudon-primal', 'kyogre-primal', 'necrozma-dusk', 'necrozma-dawn', 'mewtwo',
    'lugia', 'ho-oh', 'rayquaza', 'dialga', 'palkia',
    'reshiram', 'zekrom', 'xerneas', 'yveltal', 'buzzwole',
    'pheromosa', 'xurkitree', 'kartana', 'roaring-moon', 'iron-valiant',
  ],
  5: [
    'rayquaza-mega', 'mewtwo-mega-x', 'mewtwo-mega-y', 'charizard-mega-x', 'charizard-mega-y',
    'sceptile-mega', 'gengar-mega', 'scizor-mega', 'lucario-mega', 'garchomp-mega',
    'metagross-mega', 'tyranitar-mega', 'salamence-mega', 'blaziken-mega', 'swampert-mega',
    'venusaur-mega', 'blastoise-mega', 'gyarados-mega', 'gardevoir-mega', 'diancie-mega',
  ],
  6: [
    'necrozma-ultra', 'eternatus', 'arceus', 'hoopa-unbound', 'deoxys-attack',
    'greninja-ash', 'zygarde-complete', 'dialga-origin', 'palkia-origin', 'calyrex-ice',
    'calyrex-shadow', 'koraidon', 'miraidon', 'terapagos', 'walking-wake',
    'iron-leaves', 'regigigas', 'marshadow', 'zeraora', 'guzzlord',
  ],
});

const DISPLAY_NAME_OVERRIDES: Readonly<Record<string, string>> = Object.freeze({
  'giratina-origin': 'Giratina (Origin)',
  'kyurem-black': 'Black Kyurem',
  'kyurem-white': 'White Kyurem',
  'zacian-crowned': 'Crowned Zacian',
  'zamazenta-crowned': 'Crowned Zamazenta',
  'groudon-primal': 'Primal Groudon',
  'kyogre-primal': 'Primal Kyogre',
  'necrozma-dusk': 'Dusk Mane Necrozma',
  'necrozma-dawn': 'Dawn Wings Necrozma',
  'rayquaza-mega': 'Mega Rayquaza',
  'mewtwo-mega-x': 'Mega Mewtwo X',
  'mewtwo-mega-y': 'Mega Mewtwo Y',
  'necrozma-ultra': 'Ultra Necrozma',
  'charizard-mega-x': 'Mega Charizard X',
  'charizard-mega-y': 'Mega Charizard Y',
  'sceptile-mega': 'Mega Sceptile',
  'gengar-mega': 'Mega Gengar',
  'scizor-mega': 'Mega Scizor',
  'lucario-mega': 'Mega Lucario',
  'garchomp-mega': 'Mega Garchomp',
  'metagross-mega': 'Mega Metagross',
  'tyranitar-mega': 'Mega Tyranitar',
  'salamence-mega': 'Mega Salamence',
  'blaziken-mega': 'Mega Blaziken',
  'swampert-mega': 'Mega Swampert',
  'venusaur-mega': 'Mega Venusaur',
  'blastoise-mega': 'Mega Blastoise',
  'gyarados-mega': 'Mega Gyarados',
  'gardevoir-mega': 'Mega Gardevoir',
  'diancie-mega': 'Mega Diancie',
  'thundurus-therian': 'Thundurus (Therian)',
  'tornadus-therian': 'Tornadus (Therian)',
  'landorus-therian': 'Landorus (Therian)',
  'hoopa-unbound': 'Hoopa Unbound',
  'deoxys-attack': 'Deoxys (Attack)',
  'greninja-ash': 'Ash-Greninja',
  'zygarde-complete': 'Zygarde Complete',
  'dialga-origin': 'Dialga (Origin)',
  'palkia-origin': 'Palkia (Origin)',
  'calyrex-ice': 'Calyrex (Ice Rider)',
  'calyrex-shadow': 'Calyrex (Shadow Rider)',
  'ho-oh': 'Ho-Oh',
});

function formatBossDisplayName(id: string): string {
  if (DISPLAY_NAME_OVERRIDES[id]) return DISPLAY_NAME_OVERRIDES[id];
  return id
    .split('-')
    .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : ''))
    .join(' ');
}

const SPOTLIGHT_META: Readonly<Record<string, { displayName: string; tier: DailyRaidTier }>> = Object.freeze(
  ([2, 3, 4, 5, 6] as DailyRaidTier[]).reduce<Record<string, { displayName: string; tier: DailyRaidTier }>>(
    (acc, tier) => {
      for (const id of TIER_BOSS_POOLS[tier]) {
        acc[id] = { displayName: formatBossDisplayName(id), tier };
      }
      return acc;
    },
    {}
  )
);

const ALL_SPOTLIGHT_IDS = Object.keys(SPOTLIGHT_META);

export function getUtcDateKey(date: Date = new Date()): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Days since Unix epoch in UTC — matches PostgreSQL `(CURRENT_DATE AT TIME ZONE 'UTC')::DATE - DATE '1970-01-01'`.
 */
export function getUtcDayNumber(date: Date = new Date()): number {
  const utcMidnightMs = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  return Math.floor(utcMidnightMs / 86_400_000);
}

/**
 * Deterministic 1 Featured Boss per Tier (Tier 2..6 = 5 featured bosses per UTC day across all 100 bosses).
 */
export function getDailyFeaturedBossIds(date: Date = new Date()): Record<DailyRaidTier, string> {
  const dayNum = Math.abs(getUtcDayNumber(date));
  return {
    2: TIER_BOSS_POOLS[2][(dayNum + 0) % TIER_BOSS_POOLS[2].length],
    3: TIER_BOSS_POOLS[3][(dayNum + 1) % TIER_BOSS_POOLS[3].length],
    4: TIER_BOSS_POOLS[4][(dayNum + 2) % TIER_BOSS_POOLS[4].length],
    5: TIER_BOSS_POOLS[5][(dayNum + 3) % TIER_BOSS_POOLS[5].length],
    6: TIER_BOSS_POOLS[6][(dayNum + 4) % TIER_BOSS_POOLS[6].length],
  };
}

export function isBossDailyFeatured(bossId: string, date: Date = new Date()): boolean {
  const clean = String(bossId || '').toLowerCase().trim();
  const featured = getDailyFeaturedBossIds(date);
  return Object.values(featured).includes(clean);
}

/**
 * Normalizes a daily raid badge string so `TODAY:` is never duplicated
 * (e.g. `"TODAY: MOLTRES (T3)"` or `"TODAY: TODAY: MOLTRES (T3)"` -> `"TODAY: MOLTRES (T3)"`).
 */
export function formatRaidSpotlightBadge(rawBadgeText: string): string {
  const stripped = String(rawBadgeText || '')
    .trim()
    .replace(/^(?:today\s*:\s*)+/i, '')
    .trim();
  return stripped ? `TODAY: ${stripped}` : 'TODAY: RAID BOSS';
}

/**
 * Lightweight spotlight boss for the Homepage PokéRaid card (`TODAY: [NAME] (T#)`).
 */
export function getDailySpotlightBoss(date: Date = new Date()): {
  id: string;
  displayName: string;
  tier: DailyRaidTier;
  utcDateKey: string;
  badgeText: string;
} {
  const dayNum = Math.abs(getUtcDayNumber(date));
  const id = ALL_SPOTLIGHT_IDS[dayNum % ALL_SPOTLIGHT_IDS.length] || 'solgaleo';
  const meta = SPOTLIGHT_META[id] || SPOTLIGHT_META.solgaleo;
  return {
    id,
    displayName: meta.displayName,
    tier: meta.tier,
    utcDateKey: getUtcDateKey(date),
    badgeText: formatRaidSpotlightBadge(`${meta.displayName.toUpperCase()} (T${meta.tier})`),
  };
}

export function getTimeUntilUtcReset(now: Date = new Date()): {
  hours: number;
  minutes: number;
  seconds: number;
  formatted: string;
  msRemaining: number;
} {
  const nextMidnightMs = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate() + 1,
    0,
    0,
    0,
    0
  );
  const msRemaining = Math.max(0, nextMidnightMs - now.getTime());
  const totalSec = Math.floor(msRemaining / 1000);
  const hours = Math.floor(totalSec / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  const formatted = `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  return { hours, minutes, seconds, formatted, msRemaining };
}

export function computeStreakBonusPct(streakDays: number): number {
  const safeDays = Math.max(0, Math.floor(Number(streakDays) || 0));
  return Math.min(MAX_STREAK_BONUS_PCT, safeDays * STREAK_BONUS_PER_DAY_PCT);
}
