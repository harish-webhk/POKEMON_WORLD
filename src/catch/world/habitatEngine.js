/**
 * PokéCatch 2.0 — habitat mapping & weighted encounter engine.
 *
 * Works on the FULL Pokémon catalogue (normalised rows with primary_type, secondary_type,
 * is_legendary, is_mythical, form_classification, base_stat_total). Nothing is hardcoded per species.
 * The Supabase function `catch_issue_encounters` mirrors this algorithm; the client uses this
 * module for previews, offline fallback and tests.
 */
import {
  ALTERNATE_FORM_WEIGHT,
  DESTINATION_MAP,
  EXCLUDED_FORM_PATTERN,
  LEGENDARY_COOLDOWN_MINUTES,
  MAX_RULE_BOOST,
  RARITY_BST_THRESHOLDS,
  RARITY_META,
  RARITY_MIN_EXPLORATION_LEVEL,
  RARITY_TIERS,
  SEASON_MODIFIERS,
  SPECIAL_RULES,
  TIME_MODIFIERS,
  WEATHER_MODIFIERS,
} from './worldConfig.js';

import {
  LEGENDARY_DEX_IDS,
  MYTHICAL_DEX_IDS,
  PSEUDO_LEGENDARY_DEX_IDS,
} from '../../data/nationalDex1025.js';

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rng() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function typesOf(p) {
  return [p.primary_type, p.secondary_type].filter(Boolean).map((t) => String(t).toLowerCase());
}

export function classifyRarity(p) {
  const pid = Number(p?.species_id || p?.id || 0);
  if (p.is_mythical || MYTHICAL_DEX_IDS.has(pid)) return 'mythical';
  if (p.is_legendary || LEGENDARY_DEX_IDS.has(pid)) return 'legendary';
  const bst = Number(p.base_stat_total || p.bst || 0);
  if (PSEUDO_LEGENDARY_DEX_IDS.has(pid) || bst >= RARITY_BST_THRESHOLDS.epic) return 'epic';
  if (bst >= RARITY_BST_THRESHOLDS.very_rare) return 'very_rare';
  if (bst >= RARITY_BST_THRESHOLDS.rare) return 'rare';
  if (bst >= RARITY_BST_THRESHOLDS.uncommon) return 'uncommon';
  return 'common';
}

export function isWildEligible(p) {
  if (!p) return false;
  const dexId = Number(p.species_id || p.id || 0);
  if (!Number.isFinite(dexId) || dexId <= 0) return false;
  const form = String(p.form_classification || 'default');
  if (EXCLUDED_FORM_PATTERN.test(form) || EXCLUDED_FORM_PATTERN.test(String(p.name || ''))) return false;
  return true;
}

export function isAlternateForm(p) {
  const form = String(p.form_classification || 'default').toLowerCase().trim();
  // Supabase `pokemon_catalogue_view` marks base species as `default`; accept `default`, `standard`, `base`, or empty!
  const isStandardForm = form === '' || form === 'default' || form === 'standard' || form === 'base';
  if (!isStandardForm) return true;
  return Number(p.id) > 10000 && Number(p.id) !== Number(p.species_id);
}

/** 0 = impossible for this destination. Enforces STRICT Generation National Dex bounds! */
export function habitatAffinity(destination, p) {
  const dest = typeof destination === 'string' ? DESTINATION_MAP.get(destination) : destination;
  if (!dest) return 0;

  // Strict Generation Filtering: NEVER leak Pokémon outside [minDex, maxDex]
  if (dest.minDex != null && dest.maxDex != null) {
    const dexId = Number(p?.species_id || p?.id || 0);
    if (!Number.isFinite(dexId) || dexId < dest.minDex || dexId > dest.maxDex) {
      return 0;
    }
    if (isAlternateForm(p)) return 0;
    return 2.0;
  }

  const vals = typesOf(p).map((t) => Number(dest.typeAffinity?.[t] || 0));
  if (!vals.length) return 0;
  const max = Math.max(...vals);
  if (max <= 0) return 0;
  const bothNative = vals.length > 1 && vals.every((v) => v > 0);
  return bothNative ? max * 1.25 : max;
}

export function typeMultiplier(table, p) {
  const t = typesOf(p);
  if (!t.length) return 1;
  return Math.max(...t.map((x) => Number(table?.[x] ?? 1)));
}

function ruleMatches(rule, p, ctx, level, rarity) {
  if (rule.mythicalOnly && rarity !== 'mythical') return false;
  if (rule.types && !typesOf(p).some((t) => rule.types.includes(t))) return false;
  if (rule.destinations && !rule.destinations.includes(ctx.destinationId)) return false;
  if (rule.seasons && !rule.seasons.includes(ctx.season)) return false;
  if (rule.weathers && !rule.weathers.includes(ctx.weather)) return false;
  if (rule.times && !rule.times.includes(ctx.timeSlot)) return false;
  const minLevel = RARITY_MIN_EXPLORATION_LEVEL[rarity] || 1;
  return level >= minLevel;
}

/** Returns {eligible, boost, rule} for a legendary/mythical species under the current conditions. */
export function matchSpecialRules(p, ctx, explorationLevel = 1) {
  const rarity = classifyRarity(p);
  if (rarity !== 'legendary' && rarity !== 'mythical') return { eligible: true, boost: 1, rule: null };
  let best = null;
  for (const rule of SPECIAL_RULES) {
    if (ruleMatches(rule, p, ctx, explorationLevel, rarity)) {
      if (!best || rule.boost > best.boost) best = rule;
    }
  }
  if (!best) return { eligible: false, boost: 0, rule: null };
  return { eligible: true, boost: Math.min(MAX_RULE_BOOST, best.boost), rule: best };
}

/** Pre-computes per-species static metadata once per catalogue (performance). */
export function createEncounterIndex(catalog) {
  const entries = [];
  const seen = new Set();
  for (const p of catalog || []) {
    if (!isWildEligible(p) || seen.has(p.id)) continue;
    seen.add(p.id);
    entries.push({
      p,
      rarity: classifyRarity(p),
      formWeight: isAlternateForm(p) ? ALTERNATE_FORM_WEIGHT : 1,
    });
  }
  return { entries, poolCache: new Map(), size: entries.length };
}

function poolKey(ctx, level, cooldown) {
  return [ctx.destinationId, ctx.season, ctx.weather, ctx.timeSlot, Math.min(level, 6), cooldown ? 1 : 0].join('|');
}

/** Weighted pools per rarity tier for the given conditions. */
export function buildTierPools(index, ctx, { explorationLevel = 1, legendaryCooldown = false } = {}) {
  const key = poolKey(ctx, explorationLevel, legendaryCooldown);
  const cached = index.poolCache.get(key);
  if (cached) return cached;

  const dest = DESTINATION_MAP.get(ctx.destinationId);
  const pools = Object.fromEntries(RARITY_TIERS.map((t) => [t, { items: [], total: 0, boost: 1 }]));
  if (dest) {
    const isGenDest = dest.minDex != null && dest.maxDex != null;
    for (const e of index.entries) {
      const { p, rarity } = e;
      const isLegend = rarity === 'legendary' || rarity === 'mythical';
      const aff = habitatAffinity(dest, p);
      // In Generation destinations, strict Dex bounds apply to EVERY Pokémon (including Legendaries & Mythicals!)
      const effectiveAff = isGenDest ? aff : (isLegend ? Math.max(aff, 1) : aff);
      if (effectiveAff <= 0) continue;
      let w = effectiveAff * e.formWeight;
      w *= typeMultiplier(SEASON_MODIFIERS[ctx.season], p);
      w *= typeMultiplier(TIME_MODIFIERS[ctx.timeSlot], p);
      w *= typeMultiplier(WEATHER_MODIFIERS[ctx.weather], p);
      if (isLegend) {
        if (legendaryCooldown && !isGenDest) continue;
        const m = matchSpecialRules(p, ctx, isGenDest ? Math.max(explorationLevel, 4) : explorationLevel);
        if (!m.eligible && !isGenDest) continue;
        pools[rarity].boost = Math.max(pools[rarity].boost, m.boost || 1);
      }
      pools[rarity].items.push({ p, w, rarity });
      pools[rarity].total += w;
    }
  }
  index.poolCache.set(key, pools);
  if (index.poolCache.size > 400) index.poolCache.delete(index.poolCache.keys().next().value);
  return pools;
}

/** Final per-tier probabilities (sum to 1 over non-empty tiers). */
export function getTierProbabilities(pools) {
  const weights = {};
  let sum = 0;
  for (const t of RARITY_TIERS) {
    const pool = pools[t];
    const w = pool.items.length ? RARITY_META[t].tierWeight * (pool.boost || 1) : 0;
    weights[t] = w;
    sum += w;
  }
  const probs = {};
  for (const t of RARITY_TIERS) probs[t] = sum > 0 ? weights[t] / sum : 0;
  return probs;
}

function pickWeighted(items, total, rng) {
  let r = rng() * total;
  for (const it of items) {
    r -= it.w;
    if (r < 0) return it;
  }
  return items[items.length - 1];
}

/**
 * Rolls ONE species. Two-stage: rarity tier first (controlled legend odds), species second.
 */
export function rollSpecies(index, ctx, opts = {}) {
  const rng = opts.rng || Math.random;
  const pools = buildTierPools(index, ctx, opts);
  const probs = getTierProbabilities(pools);
  let r = rng();
  let tier = null;
  for (const t of RARITY_TIERS) {
    if (probs[t] <= 0) continue;
    r -= probs[t];
    tier = t;
    if (r < 0) break;
  }
  if (!tier) return null;
  const pool = pools[tier];
  const chosen = pickWeighted(pool.items, pool.total, rng);
  return chosen ? { p: chosen.p, rarity: tier, rule: tier === 'legendary' || tier === 'mythical' ? matchSpecialRules(chosen.p, ctx, opts.explorationLevel || 1).rule : null } : null;
}

export function describeRareCondition(rule, ctx) {
  if (rule?.label) return rule.label;
  return `Rare conditions: ${ctx.weather} · ${ctx.timeSlot}`;
}

export function artworkFor(p, isShiny = false) {
  const base = `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/`;
  if (isShiny) return `${base}shiny/${p.id}.png`;
  return p.official_artwork_url || `${base}${p.id}.png`;
}

const BADGE_CLASS = {
  common: 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200',
  uncommon: 'bg-teal-500/20 border-teal-400/60 text-teal-200',
  rare: 'bg-sky-500/20 border-sky-400/60 text-sky-200',
  very_rare: 'bg-indigo-500/20 border-indigo-400/60 text-indigo-200',
  epic: 'bg-purple-500/20 border-purple-400/60 text-purple-200',
  legendary: 'bg-amber-400/25 border-amber-300/75 text-amber-200',
  mythical: 'bg-pink-500/25 border-pink-300/75 text-pink-200',
};

export function rarityMetaForUi(rarity) {
  const m = RARITY_META[rarity] || RARITY_META.common;
  return { id: rarity, label: m.short, color: m.color, badgeClass: BADGE_CLASS[rarity] || BADGE_CLASS.common, baseRate: m.baseCatchRate };
}

function inferDistanceTier(p, rarity) {
  const types = typesOf(p);
  const bst = Number(p.base_stat_total || p.bst || 400);
  if (rarity === 'legendary' || rarity === 'mythical' || bst >= 560 || types.includes('flying') || types.includes('dragon')) {
    return 'far';
  }
  if (bst >= 420) return 'mid';
  return 'near';
}

const DISTANCE_TIER_Z = Object.freeze({
  near: -1.35,
  mid: -1.85,
  far: -2.4,
});

/** Builds one encounter object (shape compatible with the AR catch stage & manual throw physics). */
export function buildEncounter(pick, ctx, rng = Math.random, extra = {}) {
  const { p, rarity, rule } = pick;
  const bst = Math.max(180, Number(p.base_stat_total || p.bst || 380));
  const shinyRate = extra.freeRoamShinyBoost ? 1 / 24 : 1 / 64;
  const isShiny = rng() < shinyRate;
  const level = Math.max(1, Math.min(50, Math.round(4 + (bst / 680) * 30 + rng() * 16)));
  const ivRoll = 0.88 + rng() * 0.24;
  const cp = Math.max(45, Math.round(bst * (0.45 + level * 0.068) * ivRoll));
  const meta = RARITY_META[rarity];
  const statuses = meta.rank >= 4 ? ['Aggressive', 'Fierce'] : ['Curious', 'Calm', 'Playful'];
  const base = p.display_name || p.name || `Pokemon #${p.species_id || p.id}`;
  const distanceTier = inferDistanceTier(p, rarity);
  const zTarget = DISTANCE_TIER_Z[distanceTier] ?? -1.85;
  const pid = Number(p.species_id || p.id);

  return {
    encounterUid: extra.encounterUid || `wld-${Date.now().toString(36)}-${Math.floor(rng() * 1e9).toString(36)}`,
    server_encounter_id: extra.server_encounter_id || null,
    server_verified: Boolean(extra.server_encounter_id),
    pokemon_id: pid,
    species_id: pid,
    name: p.name || String(base).toLowerCase(),
    display_name: isShiny ? `Shiny ${base}` : base,
    base_display_name: base,
    primary_type: String(p.primary_type || 'normal').toLowerCase(),
    secondary_type: p.secondary_type ? String(p.secondary_type).toLowerCase() : null,
    rarity,
    rarityMeta: rarityMetaForUi(rarity),
    isShiny,
    baseRate: meta.baseCatchRate,
    bst,
    cp,
    level,
    distanceTier,
    zTarget,
    status: statuses[Math.floor(rng() * statuses.length)],
    gender: rng() > 0.45 ? 'Male' : 'Female',
    weight_kg: Number(p.weight_kg || 10),
    height_m: Number(p.height_m || 1),
    destinationId: ctx.destinationId,
    biomeId: ctx.destinationId,
    biomeName: DESTINATION_MAP.get(ctx.destinationId)?.name || ctx.destinationId,
    caught_biome: DESTINATION_MAP.get(ctx.destinationId)?.name || ctx.destinationId,
    conditions: { season: ctx.season, weather: ctx.weather, timeSlot: ctx.timeSlot },
    isRare: meta.isRare,
    isSpecial: rarity === 'legendary' || rarity === 'mythical',
    specialRuleId: rule?.id || null,
    specialLabel: rule ? describeRareCondition(rule, ctx) : null,
    artwork_url: artworkFor({ ...p, id: pid }, isShiny),
    fallback_artwork_url: artworkFor({ ...p, id: pid }, false),
    spawnedAt: Date.now(),
    expiresAt: extra.expiresAt || null,
  };
}

/**
 * Generates `count` DISTINCT encounters for the world context.
 * When `opts.caughtSpeciesIds` is supplied for a Generation destination:
 * - Prioritizes UNCOLLECTED / unique Pokémon from that Generation until all species in that Gen are caught.
 * - Once 100% caught, unlocks free-roam shiny hunting across the full Generation!
 */
export function generateEncounters(index, ctx, count, opts = {}) {
  const rng = opts.rng || Math.random;
  const caughtSet =
    opts.caughtSpeciesIds instanceof Set
      ? opts.caughtSpeciesIds
      : Array.isArray(opts.caughtSpeciesIds)
        ? new Set(opts.caughtSpeciesIds.map(Number).filter((n) => n > 0))
        : null;

  const dest = DESTINATION_MAP.get(ctx.destinationId);
  const isGenDest = Boolean(dest && dest.minDex != null && dest.maxDex != null);
  const pools = buildTierPools(index, ctx, opts);

  // Collect all eligible species in this destination
  const allEligibleItems = [];
  for (const t of RARITY_TIERS) {
    for (const item of pools[t]?.items || []) {
      allEligibleItems.push(item);
    }
  }

  const uncaughtItems =
    isGenDest && caughtSet
      ? allEligibleItems.filter((item) => !caughtSet.has(Number(item.p.species_id || item.p.id)))
      : [];
  const genComplete = isGenDest && caughtSet != null && allEligibleItems.length > 0 && uncaughtItems.length === 0;

  const out = [];
  const used = new Set();

  // Prioritize uncollected unique species in this Generation first!
  if (isGenDest && uncaughtItems.length > 0) {
    const uncaughtPools = Object.fromEntries(
      RARITY_TIERS.map((t) => [t, { items: [], total: 0, boost: pools[t]?.boost || 1 }])
    );
    for (const item of uncaughtItems) {
      uncaughtPools[item.rarity].items.push(item);
      uncaughtPools[item.rarity].total += item.w;
    }
    const probs = getTierProbabilities(uncaughtPools);
    let guard = 0;
    while (out.length < Math.min(count, uncaughtItems.length) && guard < count * 18) {
      guard += 1;
      let r = rng();
      let tier = null;
      for (const t of RARITY_TIERS) {
        if (probs[t] <= 0) continue;
        r -= probs[t];
        tier = t;
        if (r < 0) break;
      }
      if (!tier) break;
      const chosen = pickWeighted(uncaughtPools[tier].items, uncaughtPools[tier].total, rng);
      if (!chosen) continue;
      const sid = Number(chosen.p.species_id || chosen.p.id);
      if (used.has(sid)) continue;
      used.add(sid);
      out.push(
        buildEncounter(
          {
            p: chosen.p,
            rarity: tier,
            rule:
              tier === 'legendary' || tier === 'mythical'
                ? matchSpecialRules(chosen.p, ctx, Math.max(opts.explorationLevel || 1, 4)).rule
                : null,
          },
          ctx,
          rng,
          { freeRoamShinyBoost: false }
        )
      );
    }
  }

  let cooldown = Boolean(opts.legendaryCooldown);
  let guard = 0;
  while (out.length < count && guard < count * 12) {
    guard += 1;
    const pick = rollSpecies(index, ctx, { ...opts, rng, legendaryCooldown: cooldown });
    if (!pick) continue;
    const sid = Number(pick.p.species_id || pick.p.id);
    if (used.has(sid)) continue;
    used.add(sid);
    if (!isGenDest && (pick.rarity === 'legendary' || pick.rarity === 'mythical')) cooldown = true;
    out.push(buildEncounter(pick, ctx, rng, { freeRoamShinyBoost: genComplete }));
  }
  return out;
}

/** Species belonging to a Generation destination (strict National Dex range) or legacy habitat. */
export function getHabitatNativeSpecies(index, destinationId, minAffinity = 3) {
  const dest = DESTINATION_MAP.get(destinationId);
  if (!dest) return [];
  if (dest.minDex != null && dest.maxDex != null) {
    return index.entries
      .filter((e) => {
        if (isAlternateForm(e.p)) return false;
        const dexId = Number(e.p.species_id || e.p.id || 0);
        return dexId >= dest.minDex && dexId <= dest.maxDex;
      })
      .map((e) => e.p);
  }
  return index.entries
    .filter((e) => e.rarity !== 'legendary' && e.rarity !== 'mythical' && !isAlternateForm(e.p) && habitatAffinity(dest, e.p) >= minAffinity)
    .map((e) => e.p);
}

export { LEGENDARY_COOLDOWN_MINUTES };
