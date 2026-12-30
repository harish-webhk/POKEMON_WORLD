#!/usr/bin/env node
/**
 * Generates supabase/migrations/050_pokecatch_world_seed.sql from src/catch/world/worldConfig.js so the
 * database and the client share ONE source of truth. Run:  node scripts/generate-catch-world-seed.js
 * tests/pokecatchWorld.test.js fails if the committed migration drifts from the config.
 */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import {
  DESTINATIONS,
  MILESTONES,
  MISSION_TEMPLATES,
  MISSIONS_PER_PERIOD,
  RARITY_BST_THRESHOLDS,
  RARITY_META,
  RARITY_MIN_EXPLORATION_LEVEL,
  RARITY_TIERS,
  SEASON_MODIFIERS,
  SEASON_WEATHER_SHIFT,
  SPECIAL_RULES,
  TIME_MODIFIERS,
  WEATHER_MODIFIERS,
  WORLD_CLOCK,
  ENCOUNTER_TTL_SECONDS,
  ALTERNATE_FORM_WEIGHT,
  LEGENDARY_COOLDOWN_MINUTES,
  MAX_RULE_BOOST,
} from '../src/catch/world/worldConfig.js';

const q = (v) => `'${String(v).replace(/'/g, "''")}'`;
const j = (o) => `${q(JSON.stringify(o))}::jsonb`;
const arr = (a) => (a == null ? 'NULL' : `ARRAY[${a.map(q).join(', ')}]::TEXT[]`);

export function buildSeedSql() {
  const out = [];
  out.push('-- ============================================================================');
  out.push('-- Migration 050: PokéCatch 2.0 reference data seed (GENERATED — do not edit by hand).');
  out.push('-- Source of truth: src/catch/world/worldConfig.js  |  Regenerate: node scripts/generate-catch-world-seed.js');
  out.push('-- ============================================================================');
  out.push('');
  out.push(
    `UPDATE public.catch_world_config SET epoch = TIMESTAMPTZ ${q(new Date(WORLD_CLOCK.epochMs).toISOString())}, ` +
      `season_length_hours = ${WORLD_CLOCK.seasonLengthHours}, day_length_minutes = ${WORLD_CLOCK.dayLengthMinutes}, ` +
      `weather_window_minutes = ${WORLD_CLOCK.weatherWindowMinutes}, missions_daily = ${MISSIONS_PER_PERIOD.daily}, ` +
      `missions_weekly = ${MISSIONS_PER_PERIOD.weekly}, legendary_cooldown_minutes = ${LEGENDARY_COOLDOWN_MINUTES}, ` +
      `encounter_ttl_seconds = ${ENCOUNTER_TTL_SECONDS}, alternate_form_weight = ${ALTERNATE_FORM_WEIGHT}, ` +
      `max_rule_boost = ${MAX_RULE_BOOST} WHERE id = 1;`
  );
  out.push('');
  DESTINATIONS.forEach((d, i) => {
    out.push(
      `INSERT INTO public.catch_destinations (id, sort_order, name, tagline, description, type_affinity, weather_weights) VALUES (` +
        `${q(d.id)}, ${i}, ${q(d.name)}, ${q(d.tagline)}, ${q(d.description)}, ${j(d.typeAffinity)}, ${j(d.weatherWeights)}) ` +
        `ON CONFLICT (id) DO UPDATE SET sort_order = EXCLUDED.sort_order, name = EXCLUDED.name, tagline = EXCLUDED.tagline, ` +
        `description = EXCLUDED.description, type_affinity = EXCLUDED.type_affinity, weather_weights = EXCLUDED.weather_weights;`
    );
  });
  out.push('');
  const mods = [
    ['season', SEASON_MODIFIERS],
    ['time', TIME_MODIFIERS],
    ['weather', WEATHER_MODIFIERS],
    ['season_weather', SEASON_WEATHER_SHIFT],
  ];
  for (const [kind, table] of mods) {
    for (const [key, m] of Object.entries(table)) {
      out.push(
        `INSERT INTO public.catch_world_modifiers (kind, key, modifiers) VALUES (${q(kind)}, ${q(key)}, ${j(m)}) ` +
          `ON CONFLICT (kind, key) DO UPDATE SET modifiers = EXCLUDED.modifiers;`
      );
    }
  }
  out.push('');
  for (const r of RARITY_TIERS) {
    const m = RARITY_META[r];
    const bstMin = RARITY_BST_THRESHOLDS[r] ?? 'NULL';
    out.push(
      `INSERT INTO public.catch_rarity_config (rarity, rank, tier_weight, base_catch_rate, coin_bonus, xp_bonus, min_level, bst_min) VALUES (` +
        `${q(r)}, ${m.rank}, ${m.tierWeight}, ${m.baseCatchRate}, ${m.coinBonus}, ${m.xpBonus}, ${RARITY_MIN_EXPLORATION_LEVEL[r] || 1}, ${bstMin}) ` +
        `ON CONFLICT (rarity) DO UPDATE SET rank = EXCLUDED.rank, tier_weight = EXCLUDED.tier_weight, base_catch_rate = EXCLUDED.base_catch_rate, ` +
        `coin_bonus = EXCLUDED.coin_bonus, xp_bonus = EXCLUDED.xp_bonus, min_level = EXCLUDED.min_level, bst_min = EXCLUDED.bst_min;`
    );
  }
  out.push('');
  SPECIAL_RULES.forEach((r, i) => {
    out.push(
      `INSERT INTO public.catch_special_rules (id, sort_order, types, destinations, seasons, weathers, times, boost, mythical_only, label) VALUES (` +
        `${q(r.id)}, ${i}, ${arr(r.types)}, ${arr(r.destinations)}, ${arr(r.seasons)}, ${arr(r.weathers)}, ${arr(r.times)}, ${r.boost}, ${Boolean(r.mythicalOnly)}, ${q(r.label)}) ` +
        `ON CONFLICT (id) DO UPDATE SET sort_order = EXCLUDED.sort_order, types = EXCLUDED.types, destinations = EXCLUDED.destinations, ` +
        `seasons = EXCLUDED.seasons, weathers = EXCLUDED.weathers, times = EXCLUDED.times, boost = EXCLUDED.boost, ` +
        `mythical_only = EXCLUDED.mythical_only, label = EXCLUDED.label;`
    );
  });
  out.push('');
  MISSION_TEMPLATES.forEach((m, i) => {
    out.push(
      `INSERT INTO public.catch_mission_templates (key, sort_order, period, event, title, description, filter, distinct_by, target, coins, xp) VALUES (` +
        `${q(m.key)}, ${i}, ${q(m.period)}, ${q(m.event)}, ${q(m.title)}, ${q(m.desc)}, ${j(m.filter || {})}, ${m.distinct ? q(m.distinct) : 'NULL'}, ${m.target}, ${m.coins}, ${m.xp}) ` +
        `ON CONFLICT (key) DO UPDATE SET sort_order = EXCLUDED.sort_order, period = EXCLUDED.period, event = EXCLUDED.event, title = EXCLUDED.title, ` +
        `description = EXCLUDED.description, filter = EXCLUDED.filter, distinct_by = EXCLUDED.distinct_by, target = EXCLUDED.target, coins = EXCLUDED.coins, xp = EXCLUDED.xp;`
    );
  });
  out.push('');
  MILESTONES.forEach((m, i) => {
    out.push(
      `INSERT INTO public.catch_milestones (key, sort_order, stat, target, title, coins, xp) VALUES (` +
        `${q(m.key)}, ${i}, ${q(m.stat)}, ${m.target}, ${q(m.title)}, ${m.coins}, ${m.xp}) ` +
        `ON CONFLICT (key) DO UPDATE SET sort_order = EXCLUDED.sort_order, stat = EXCLUDED.stat, target = EXCLUDED.target, ` +
        `title = EXCLUDED.title, coins = EXCLUDED.coins, xp = EXCLUDED.xp;`
    );
  });
  out.push('');
  return out.join('\n');
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const target = resolve(process.cwd(), 'supabase/migrations/050_pokecatch_world_seed.sql');
  writeFileSync(target, buildSeedSql(), 'utf8');
  console.log(`[catch-seed] wrote ${target}`);
}
