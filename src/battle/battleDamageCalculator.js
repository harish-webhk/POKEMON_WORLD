import { buildTypeMatrix } from '../utils/typeEffectiveness.js';
import {
  DEFAULT_BATTLE_LEVEL,
  computeBattleHp,
  computeBattleStat,
  resolveBattleStats,
} from './battleStatsResolver.js';
import { isAbilityImplemented } from './battleAbilityResolver.js';

/**
 * Deterministic Damage, Stat, Move-Selection & Type-Effectiveness Calculator
 * for the Pokémon Draft Arena 6v6 Battle Simulator & Shared Combat Engine.
 *
 * All calculations use Level 50 standard competitive baselines from real PokéAPI
 * stats, moves, abilities, and the imported `type_effectiveness` matrix.
 */

export const BATTLE_LEVEL = DEFAULT_BATTLE_LEVEL;
export { computeBattleHp, computeBattleStat };

/**
 * Authoritative Gen 6+ 18-type effectiveness chart used as fallback when
 * `typeMatrix` is omitted or unhydrated (ensuring 0x/0.25x/0.5x/1x/2x/4x parity).
 */
export const DEFAULT_TYPE_CHART = Object.freeze({
  normal: { rock: 0.5, ghost: 0, steel: 0.5 },
  fire: { fire: 0.5, water: 0.5, grass: 2, ice: 2, bug: 2, rock: 0.5, dragon: 0.5, steel: 2 },
  water: { fire: 2, water: 0.5, grass: 0.5, ground: 2, rock: 2, dragon: 0.5 },
  electric: { water: 2, electric: 0.5, grass: 0.5, ground: 0, flying: 2, dragon: 0.5 },
  grass: { fire: 0.5, water: 2, grass: 0.5, poison: 0.5, ground: 2, flying: 0.5, bug: 0.5, rock: 2, dragon: 0.5, steel: 0.5 },
  ice: { fire: 0.5, water: 0.5, grass: 2, ice: 0.5, ground: 2, flying: 2, dragon: 2, steel: 0.5 },
  fighting: { normal: 2, ice: 2, poison: 0.5, flying: 0.5, psychic: 0.5, bug: 0.5, rock: 2, ghost: 0, dark: 2, steel: 2, fairy: 0.5 },
  poison: { grass: 2, poison: 0.5, ground: 0.5, rock: 0.5, ghost: 0.5, steel: 0, fairy: 2 },
  ground: { fire: 2, electric: 2, grass: 0.5, poison: 2, flying: 0, bug: 0.5, rock: 2, steel: 2 },
  flying: { electric: 0.5, grass: 2, fighting: 2, bug: 2, rock: 0.5, steel: 0.5 },
  psychic: { fighting: 2, poison: 2, psychic: 0.5, dark: 0, steel: 0.5 },
  bug: { fire: 0.5, grass: 2, fighting: 0.5, poison: 0.5, flying: 0.5, psychic: 2, ghost: 0.5, dark: 2, steel: 0.5, fairy: 0.5 },
  rock: { fire: 2, ice: 2, fighting: 0.5, ground: 0.5, flying: 2, bug: 2, steel: 0.5 },
  ghost: { normal: 0, psychic: 2, ghost: 2, dark: 0.5 },
  dragon: { dragon: 2, steel: 0.5, fairy: 0 },
  dark: { fighting: 0.5, psychic: 2, ghost: 2, dark: 0.5, fairy: 0.5 },
  steel: { fire: 0.5, water: 0.5, electric: 0.5, ice: 2, rock: 2, steel: 0.5, fairy: 2 },
  fairy: { fire: 0.5, fighting: 2, poison: 0.5, dragon: 2, dark: 2, steel: 0.5 },
});

const OHKO_SLUGS = new Set(['fissure', 'guillotine', 'horn-drill', 'sheer-cold']);

const RECOIL_SLUGS = new Set([
  'flare-blitz', 'brave-bird', 'double-edge', 'wood-hammer', 'wild-charge',
  'wave-crash', 'head-smash', 'volt-tackle', 'take-down', 'submission',
  'head-charge', 'chloroblast',
]);

function isLocalhostDevBuild() {
  try {
    if (typeof window !== 'undefined') {
      const host = String(window.location?.hostname || '').toLowerCase();
      if (host === 'localhost' || host === '127.0.0.1' || host === '::1') return true;
    }
    if (typeof import.meta !== 'undefined' && import.meta?.env?.DEV) return true;
  } catch {
    // non-browser context
  }
  return false;
}

export const STRUGGLE_FALLBACK_MOVE = Object.freeze({
  id: -1,
  name: 'struggle',
  display_name: 'Struggle',
  type_name: 'normal',
  damage_class: 'physical',
  power: 50,
  accuracy: null,
  pp: 99,
  max_pp: 99,
  priority: 0,
  effect_chance: null,
  short_effect: 'Fallback attack used only when no learned moves are available; inflicts 1/4 max HP recoil.',
  isFallbackMove: true,
  isStruggle: true,
  makesContact: true,
});

const NON_CONTACT_SLUGS = new Set([
  'earthquake', 'rock-slide', 'stone-edge', 'earthquake', 'earth-power', 'icy-wind',
  'surf', 'muddy-water', 'razor-leaf', 'bullet-seed', 'pin-missile', 'rock-blast',
  'bone-rush', 'bonemerang', 'psychic-noise', 'eruption', 'heat-wave', 'sludge-wave',
  'boomburst', 'hyper-voice', 'discharge', 'blizzard', 'dazzling-gleam', 'snarl',
  'petal-blizzard', 'bulldoze', 'fissure', 'magnitude', 'sacred-fire',
]);

const PUNCH_SLUGS = new Set([
  'fire-punch', 'ice-punch', 'thunder-punch', 'mach-punch', 'bullet-punch', 'drain-punch',
  'dynamic-punch', 'focus-punch', 'hammer-arm', 'ice-hammer', 'mega-punch', 'meteor-mash',
  'power-up-punch', 'shadow-punch', 'sky-uppercut', 'dizzy-punch', 'plasma-fists', 'wicked-blow',
  'surging-strikes', 'rage-fist', 'jet-punch',
]);

const BITE_SLUGS = new Set([
  'bite', 'crunch', 'fire-fang', 'ice-fang', 'thunder-fang', 'poison-fang', 'psychic-fangs',
  'hyper-fang', 'super-fang', 'jaw-lock', 'fishious-rend',
]);

const HIGH_CRIT_SLUGS = new Set([
  'karate-chop', 'razor-leaf', 'crabhammer', 'slash', 'aeroblast', 'cross-chop', 'blaze-kick',
  'air-cutter', 'poison-tail', 'leaf-blade', 'night-slash', 'shadow-claw', 'psycho-cut',
  'cross-poison', 'stone-edge', 'spacial-rend', 'attack-order', 'drill-run', 'snipe-shot',
  'aqua-cutter', 'kowtow-cleave',
]);

export function getStatStageMultiplier(stage = 0) {
  const clamped = Math.max(-6, Math.min(6, Number(stage || 0)));
  if (clamped >= 0) return (2 + clamped) / 2;
  return 2 / (2 - clamped);
}

/**
 * Inspect a PokéAPI move record (`moves` table row) and extract ONLY explicitly
 * supported mechanical attributes from its real metadata.
 */
export function parseMoveMechanics(rawMove) {
  const m = rawMove?.moves || rawMove || {};
  const slug = String(m.name || '').toLowerCase();
  const shortEffect = String(m.short_effect || '').toLowerCase();
  const damageClass = String(m.damage_class || 'physical').toLowerCase();
  const power = m.power != null ? Number(m.power) : null;
  const accuracy = m.accuracy != null ? Number(m.accuracy) : null;
  const priority = Number(m.priority || 0);
  const pp = Math.max(1, Number(m.pp || 15));
  const effectChance = m.effect_chance != null ? Number(m.effect_chance) : null;

  let secondaryStatus = null;
  let secondaryChance = effectChance || 0;
  let flinchChance = 0;
  let drainFraction = 0;
  let recoilFraction = 0;
  let statBoostSelf = null;
  let statDropTarget = null;
  let healFraction = 0;
  let statusInflict = null;
  let supportedStatusMove = false;

  if (damageClass !== 'status') {
    if (shortEffect.includes('chance to burn')) secondaryStatus = 'burn';
    else if (shortEffect.includes('chance to paralyze')) secondaryStatus = 'paralysis';
    else if (shortEffect.includes('chance to badly poison')) secondaryStatus = 'toxic';
    else if (shortEffect.includes('chance to poison')) secondaryStatus = 'poison';
    else if (shortEffect.includes('chance to freeze')) secondaryStatus = 'freeze';
    else if (shortEffect.includes('chance to put the target to sleep') || shortEffect.includes('put the target to sleep')) {
      secondaryStatus = 'sleep';
    } else if (shortEffect.includes('chance to confuse') || shortEffect.includes('confuses the target')) {
      secondaryStatus = 'confusion';
    }

    if (shortEffect.includes('flinch')) {
      flinchChance = effectChance || 10;
    }
    if (shortEffect.includes('drains') || slug === 'giga-drain' || slug === 'drain-punch' || slug === 'leech-life' || slug === 'bitter-blade' || slug === 'horn-leech' || slug === 'parabolic-charge') {
      drainFraction = 0.5;
    }
    if (shortEffect.includes('recoil') || RECOIL_SLUGS.has(slug)) {
      recoilFraction = slug === 'head-smash' || slug === 'chloroblast' ? 0.5 : 0.33;
    }
    if (shortEffect.includes('lowers the user’s defense and special defense') || slug === 'close-combat' || slug === 'dragon-ascent') {
      statBoostSelf = { def: -1, spd: -1 };
    } else if (shortEffect.includes('lowers the user’s attack and defense') || slug === 'superpower') {
      statBoostSelf = { atk: -1, def: -1 };
    } else if (shortEffect.includes('lowers the user’s special attack by two') || slug === 'draco-meteor' || slug === 'overheat' || slug === 'leaf-storm') {
      statBoostSelf = { spa: -2 };
    } else if (shortEffect.includes('chance to raise all') && effectChance) {
      // handled only on explicit chance; keep minimal
    }
  } else {
    // Explicit status moves (non-damaging)
    if (slug === 'will-o-wisp' || shortEffect === 'burns the target.') {
      statusInflict = 'burn';
      supportedStatusMove = true;
    } else if (slug === 'thunder-wave' || slug === 'glare' || slug === 'stun-spore' || shortEffect.includes('paralyzes the target')) {
      statusInflict = 'paralysis';
      supportedStatusMove = true;
    } else if (slug === 'toxic' || shortEffect.includes('badly poisons the target')) {
      statusInflict = 'toxic';
      supportedStatusMove = true;
    } else if (slug === 'poison-powder' || slug === 'poison-gas' || shortEffect === 'poisons the target.') {
      statusInflict = 'poison';
      supportedStatusMove = true;
    } else if (slug === 'spore' || slug === 'sleep-powder' || slug === 'hypnosis' || slug === 'dark-void' || slug === 'yawn' || shortEffect.includes('puts the target to sleep')) {
      statusInflict = 'sleep';
      supportedStatusMove = true;
    } else if (slug === 'confuse-ray' || slug === 'swagger' || shortEffect === 'confuses the target.') {
      statusInflict = 'confusion';
      supportedStatusMove = true;
    } else if (['recover', 'roost', 'soft-boiled', 'slack-off', 'milk-drink', 'moonlight', 'synthesis', 'morning-sun', 'shore-up'].includes(slug)) {
      healFraction = 0.5;
      supportedStatusMove = true;
    } else if (slug === 'swords-dance') {
      statBoostSelf = { atk: 2 };
      supportedStatusMove = true;
    } else if (slug === 'nasty-plot' || slug === 'tail-glow') {
      statBoostSelf = { spa: slug === 'tail-glow' ? 3 : 2 };
      supportedStatusMove = true;
    } else if (slug === 'dragon-dance' || slug === 'victory-dance') {
      statBoostSelf = { atk: 1, spe: 1 };
      supportedStatusMove = true;
    } else if (slug === 'calm-mind') {
      statBoostSelf = { spa: 1, spd: 1 };
      supportedStatusMove = true;
    } else if (slug === 'bulk-up') {
      statBoostSelf = { atk: 1, def: 1 };
      supportedStatusMove = true;
    } else if (slug === 'quiver-dance') {
      statBoostSelf = { spa: 1, spd: 1, spe: 1 };
      supportedStatusMove = true;
    } else if (slug === 'agility' || slug === 'rock-polish' || slug === 'autotomize') {
      statBoostSelf = { spe: 2 };
      supportedStatusMove = true;
    } else if (slug === 'iron-defense' || slug === 'acid-armor' || slug === 'cotton-guard') {
      statBoostSelf = { def: slug === 'cotton-guard' ? 3 : 2 };
      supportedStatusMove = true;
    } else if (slug === 'amnesia') {
      statBoostSelf = { spd: 2 };
      supportedStatusMove = true;
    } else if (slug === 'shell-smash') {
      statBoostSelf = { atk: 2, spa: 2, spe: 2, def: -1, spd: -1 };
      supportedStatusMove = true;
    } else if (slug === 'coil') {
      statBoostSelf = { atk: 1, def: 1 };
      supportedStatusMove = true;
    } else if (slug === 'growl' || slug === 'baby-doll-eyes') {
      statDropTarget = { atk: -1 };
      supportedStatusMove = true;
    } else if (slug === 'screech') {
      statDropTarget = { def: -2 };
      supportedStatusMove = true;
    }
  }

  return {
    id: m.id,
    name: slug,
    display_name: m.display_name || slug.replace(/-/g, ' '),
    type_name: String(m.type_name || 'normal').toLowerCase(),
    damage_class: damageClass,
    power,
    accuracy,
    pp,
    max_pp: pp,
    priority,
    effect_chance: effectChance,
    short_effect: m.short_effect || null,
    secondaryStatus,
    secondaryChance,
    flinchChance,
    drainFraction,
    recoilFraction,
    statBoostSelf,
    statDropTarget,
    healFraction,
    statusInflict,
    supportedStatusMove,
    isHighCrit: HIGH_CRIT_SLUGS.has(slug) || shortEffect.includes('increased chance for a critical hit'),
    isOHKO: OHKO_SLUGS.has(slug) || shortEffect.includes('one-hit ko'),
    isPunch: PUNCH_SLUGS.has(slug),
    isBite: BITE_SLUGS.has(slug),
    makesContact: damageClass === 'physical' && !NON_CONTACT_SLUGS.has(slug),
    isFallbackMove: false,
  };
}

/**
 * Select up to 4 moves strictly from the Pokémon's real learned moveset (`pokemon_moves`).
 * Prefers reliable high-power STAB, coverage moves, priority moves, and up to 1 supported status move.
 * Returns `[STRUGGLE_FALLBACK_MOVE]` when no move data exists.
 */
export function selectCompetitiveMoveset(pokemon) {
  const rawList = Array.isArray(pokemon?.pokemon_moves) ? pokemon.pokemon_moves : [];
  if (rawList.length === 0) {
    return [{ ...STRUGGLE_FALLBACK_MOVE }];
  }

  const seenIds = new Set();
  const parsed = [];
  for (const row of rawList) {
    const move = parseMoveMechanics(row);
    if (!move.name || seenIds.has(move.id ?? move.name)) continue;
    seenIds.add(move.id ?? move.name);
    parsed.push(move);
  }

  const pokeTypes = [pokemon.primary_type, pokemon.secondary_type]
    .filter(Boolean)
    .map((t) => String(t).toLowerCase());
  const stats = pokemon.pokemon_stats || {};
  const atk = Number(stats.attack ?? 80);
  const spa = Number(stats.special_attack ?? 80);
  const prefersPhysical = atk >= spa;

  const damaging = parsed.filter(
    (m) =>
      (m.damage_class === 'physical' || m.damage_class === 'special') &&
      Number(m.power) > 0 &&
      // Skip 2-turn charge / self-destruct quirks unless nothing else exists
      !String(m.short_effect || '').toLowerCase().includes('requires a turn to charge') &&
      !String(m.short_effect || '').toLowerCase().includes('user faints')
  );

  const scoreMove = (m) => {
    const stab = pokeTypes.includes(m.type_name) ? 1.5 : 1.0;
    const classFit =
      (m.damage_class === 'physical' && prefersPhysical) ||
      (m.damage_class === 'special' && !prefersPhysical)
        ? 1.25
        : 0.9;
    const acc = m.accuracy == null ? 1.0 : Math.max(0.5, m.accuracy / 100);
    const prioBonus = m.priority > 0 ? 18 : 0;
    const recoilPenalty = m.recoilFraction > 0 ? -12 : 0;
    return (m.power || 0) * stab * classFit * acc + prioBonus + recoilPenalty;
  };

  damaging.sort((a, b) => scoreMove(b) - scoreMove(a));

  const chosen = [];
  const coveredTypes = new Set();

  // 1. Best STAB move(s) first
  for (const m of damaging) {
    if (chosen.length >= 2) break;
    if (pokeTypes.includes(m.type_name) && !coveredTypes.has(m.type_name)) {
      chosen.push(m);
      coveredTypes.add(m.type_name);
    }
  }

  // 2. Best remaining type-diverse damaging moves (including priority if strong)
  for (const m of damaging) {
    if (chosen.length >= 3) break;
    if (chosen.includes(m)) continue;
    if (!coveredTypes.has(m.type_name)) {
      chosen.push(m);
      coveredTypes.add(m.type_name);
    }
  }

  // 3. Best supported status / recovery / boost move for slot 4 if available
  const statusOptions = parsed
    .filter((m) => m.damage_class === 'status' && m.supportedStatusMove)
    .sort((a, b) => {
      const rank = (x) =>
        x.statBoostSelf ? 40 : x.healFraction > 0 ? 35 : x.statusInflict ? 30 : 10;
      return rank(b) - rank(a);
    });

  if (statusOptions.length > 0 && chosen.length < 4) {
    chosen.push(statusOptions[0]);
  }

  // 4. Fill up to 4 with top damaging moves (or any remaining parsed move)
  for (const m of damaging) {
    if (chosen.length >= 4) break;
    if (!chosen.includes(m)) chosen.push(m);
  }

  if (chosen.length === 0) {
    // Fallback to Struggle cleanly if Pokémon had only unsupported/zero-power moves
    return [{ ...STRUGGLE_FALLBACK_MOVE }];
  }

  return chosen.slice(0, 4);
}

/**
 * Look up type effectiveness multiplier using the imported PokéAPI matrix,
 * falling back cleanly to `DEFAULT_TYPE_CHART` when matrix rows are omitted/unhydrated.
 */
export function getTypeMultiplier(attackType, defendingTypes = [], typeMatrixSource) {
  const atk = String(attackType || '').toLowerCase();
  if (!atk || atk === 'typeless') return 1;

  const { matrix } =
    typeMatrixSource?.matrix instanceof Map
      ? typeMatrixSource
      : buildTypeMatrix(Array.isArray(typeMatrixSource) ? typeMatrixSource : []);

  const row = matrix.get(atk);
  const fallbackRow = DEFAULT_TYPE_CHART[atk] || null;
  if (!row && !fallbackRow) return 1;

  let mult = 1;
  const uniqueDefs = Array.from(
    new Set((defendingTypes || []).filter(Boolean).map((t) => String(t).toLowerCase()))
  );
  for (const def of uniqueDefs) {
    if (row && row.has(def)) {
      mult *= row.get(def);
    } else if (fallbackRow && Object.prototype.hasOwnProperty.call(fallbackRow, def)) {
      mult *= fallbackRow[def];
    }
  }
  return mult;
}

function normalizeCombatantForCalc(entity, level) {
  const resolved = resolveBattleStats(entity, { level });
  const stages = entity?.stages || {};
  return {
    side: entity?.side || 'A',
    displayName:
      entity?.displayName ||
      entity?.display_name ||
      entity?.pokemon_name ||
      entity?.name ||
      'Pokémon',
    types: resolved.types,
    level: resolved.level,
    baseStats: {
      hp: resolved.hp,
      atk: resolved.atk,
      def: resolved.def,
      spa: resolved.spa,
      spd: resolved.spd,
      spe: resolved.spe,
      bst: resolved.bst,
    },
    baseBattleStats: resolved.battleStats,
    maxHp: resolved.maxHp,
    currentHp: resolved.currentHp,
    ability: resolved.ability,
    stages: {
      atk: Number(stages.atk ?? 0),
      def: Number(stages.def ?? 0),
      spa: Number(stages.spa ?? 0),
      spd: Number(stages.spd ?? 0),
      spe: Number(stages.spe ?? 0),
    },
    status: entity?.status || null,
    flashFireBoosted: Boolean(entity?.flashFireBoosted),
  };
}

function buildEffectivenessLabel(typeMult) {
  if (typeMult === 0) return 'immune';
  if (typeMult >= 2) return 'super_effective';
  if (typeMult < 1) return 'resisted';
  return 'neutral';
}

function roundAuditFactor(value) {
  return Math.round(Number(value || 0) * 1000) / 1000;
}

/**
 * Pure, deterministic, auditable Pokémon battle damage engine.
 * Shared by client move previews, local interactive battles, simulations, and unit tests.
 *
 * Signature: `calculateBattleDamage(attacker, defender, move, context)`
 */
export function calculateBattleDamage(rawAttacker, rawDefender, rawMove, context = {}) {
  const level = Math.max(1, Number(context.level ?? BATTLE_LEVEL) || BATTLE_LEVEL);
  const attacker = normalizeCombatantForCalc(rawAttacker, level);
  const defender = normalizeCombatantForCalc(rawDefender, level);

  const moveSlug = String(rawMove?.name || rawMove?.display_name || 'tackle')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-');
  const move = rawMove
    ? {
        ...rawMove,
        name: moveSlug,
        display_name: rawMove.display_name || rawMove.name || 'Move',
        type_name: String(rawMove.type_name || rawMove.type || 'normal').toLowerCase(),
        damage_class: String(rawMove.damage_class || rawMove.category || 'physical').toLowerCase(),
        power: rawMove.power != null ? Number(rawMove.power) : null,
        isOHKO: Boolean(rawMove.isOHKO || OHKO_SLUGS.has(moveSlug)),
        recoilFraction:
          Number(rawMove.recoilFraction || 0) > 0
            ? Number(rawMove.recoilFraction)
            : RECOIL_SLUGS.has(moveSlug)
              ? 0.33
              : 0,
      }
    : null;

  const emptyBreakdown = {
    base: 0,
    stab: 1,
    typeMult: 1,
    abilityMult: 1,
    statusMult: 1,
    screenMult: 1,
    weatherMult: 1,
    crit: 1,
    roll: 1,
    finalDamage: 0,
    ohkoFlagged: false,
  };

  if (!move || move.damage_class === 'status' || (move.power != null && move.power <= 0 && !move.isOHKO)) {
    return {
      damage: 0,
      finalDamage: 0,
      rawDamage: 0,
      base: 0,
      stab: 1,
      stabApplied: false,
      typeMult: 1,
      effectiveness: 1,
      effectivenessLabel: 'neutral',
      abilityMult: 1,
      weatherMult: 1,
      statusMult: 1,
      screenMult: 1,
      critMult: 1,
      isCrit: false,
      roll: 1,
      setupStages: 0,
      ohkoFlagged: false,
      ohkoAuditReason: null,
      sturdySurvived: false,
      immuneByAbility: null,
      abilityTriggers: [],
      breakdown: emptyBreakdown,
    };
  }

  const {
    typeMatrix = null,
    weather = null,
    weatherNegated = false,
    rng = null,
    deterministic = false,
    forceCrit = null,
    rollOverride = null,
    screens = null,
    enforceOhkoGuard = true,
    onOhkoAuditWarning = null,
  } = context;

  const safeRng = typeof rng === 'function' ? rng : () => 0.5;
  const abilityTriggers = [];
  const atkAbilityActive = isAbilityImplemented(attacker.ability);
  const defAbilityActive = isAbilityImplemented(defender.ability);
  const atkAbility = atkAbilityActive ? attacker.ability?.name : null;
  const defAbility = defAbilityActive ? defender.ability?.name : null;
  const defRule = defAbilityActive ? defender.ability?.rule : null;
  const moveType = move.isStruggle ? 'typeless' : move.type_name;

  // 1. Implemented ability-based type immunity / absorption
  if (!move.isStruggle && defRule) {
    if (defRule.category === 'type_immune' && defRule.immuneType === moveType) {
      abilityTriggers.push({ side: defender.side, ability: defender.ability.displayName, reason: 'immune' });
      return {
        damage: 0,
        finalDamage: 0,
        rawDamage: 0,
        base: 0,
        stab: 1,
        stabApplied: false,
        typeMult: 0,
        effectiveness: 0,
        effectivenessLabel: 'immune',
        abilityMult: 0,
        weatherMult: 1,
        statusMult: 1,
        screenMult: 1,
        critMult: 1,
        isCrit: false,
        roll: 1,
        setupStages: 0,
        ohkoFlagged: false,
        ohkoAuditReason: null,
        sturdySurvived: false,
        immuneByAbility: { type: 'immune', abilityName: defender.ability.displayName },
        abilityTriggers,
        breakdown: { ...emptyBreakdown, typeMult: 0, abilityMult: 0 },
      };
    }
    if (defRule.category === 'type_absorb_heal' && defRule.immuneType === moveType) {
      abilityTriggers.push({ side: defender.side, ability: defender.ability.displayName, reason: 'absorb_heal' });
      return {
        damage: 0,
        finalDamage: 0,
        rawDamage: 0,
        base: 0,
        stab: 1,
        stabApplied: false,
        typeMult: 0,
        effectiveness: 0,
        effectivenessLabel: 'immune',
        abilityMult: 0,
        weatherMult: 1,
        statusMult: 1,
        screenMult: 1,
        critMult: 1,
        isCrit: false,
        roll: 1,
        setupStages: 0,
        ohkoFlagged: false,
        ohkoAuditReason: null,
        sturdySurvived: false,
        immuneByAbility: {
          type: 'absorb_heal',
          healFraction: defRule.healFraction,
          abilityName: defender.ability.displayName,
        },
        abilityTriggers,
        breakdown: { ...emptyBreakdown, typeMult: 0, abilityMult: 0 },
      };
    }
    if (defRule.category === 'type_absorb_boost' && defRule.immuneType === moveType) {
      abilityTriggers.push({ side: defender.side, ability: defender.ability.displayName, reason: 'flash_fire' });
      return {
        damage: 0,
        finalDamage: 0,
        rawDamage: 0,
        base: 0,
        stab: 1,
        stabApplied: false,
        typeMult: 0,
        effectiveness: 0,
        effectivenessLabel: 'immune',
        abilityMult: 0,
        weatherMult: 1,
        statusMult: 1,
        screenMult: 1,
        critMult: 1,
        isCrit: false,
        roll: 1,
        setupStages: 0,
        ohkoFlagged: false,
        ohkoAuditReason: null,
        sturdySurvived: false,
        immuneByAbility: { type: 'flash_fire', abilityName: defender.ability.displayName },
        abilityTriggers,
        breakdown: { ...emptyBreakdown, typeMult: 0, abilityMult: 0 },
      };
    }
    if (defRule.category === 'type_absorb_stat' && defRule.immuneType === moveType) {
      abilityTriggers.push({ side: defender.side, ability: defender.ability.displayName, reason: 'absorb_stat' });
      return {
        damage: 0,
        finalDamage: 0,
        rawDamage: 0,
        base: 0,
        stab: 1,
        stabApplied: false,
        typeMult: 0,
        effectiveness: 0,
        effectivenessLabel: 'immune',
        abilityMult: 0,
        weatherMult: 1,
        statusMult: 1,
        screenMult: 1,
        critMult: 1,
        isCrit: false,
        roll: 1,
        setupStages: 0,
        ohkoFlagged: false,
        ohkoAuditReason: null,
        sturdySurvived: false,
        immuneByAbility: {
          type: 'absorb_stat',
          stat: defRule.stat,
          stages: defRule.stages,
          abilityName: defender.ability.displayName,
        },
        abilityTriggers,
        breakdown: { ...emptyBreakdown, typeMult: 0, abilityMult: 0 },
      };
    }
  }

  // 2. Dual-type effectiveness matrix (0x, 0.25x, 0.5x, 1x, 2x, 4x)
  const typeMult = move.isStruggle
    ? 1
    : getTypeMultiplier(moveType, defender.types, typeMatrix);

  if (typeMult === 0) {
    return {
      damage: 0,
      finalDamage: 0,
      rawDamage: 0,
      base: 0,
      stab: 1,
      stabApplied: false,
      typeMult: 0,
      effectiveness: 0,
      effectivenessLabel: 'immune',
      abilityMult: 1,
      weatherMult: 1,
      statusMult: 1,
      screenMult: 1,
      critMult: 1,
      isCrit: false,
      roll: 1,
      setupStages: 0,
      ohkoFlagged: false,
      ohkoAuditReason: null,
      sturdySurvived: false,
      immuneByAbility: null,
      abilityTriggers,
      breakdown: { ...emptyBreakdown, typeMult: 0 },
    };
  }

  // 3. Explicit OHKO moves (Fissure, Guillotine, Horn Drill, Sheer Cold)
  if (move.isOHKO) {
    let ohkoDmg = defender.currentHp;
    let sturdySurvived = false;
    if (defAbility === 'sturdy' && defender.currentHp === defender.maxHp) {
      ohkoDmg = Math.max(0, defender.currentHp - 1);
      sturdySurvived = true;
      abilityTriggers.push({ side: defender.side, ability: defender.ability.displayName, reason: 'sturdy' });
    }
    return {
      damage: ohkoDmg,
      finalDamage: ohkoDmg,
      rawDamage: defender.maxHp,
      base: defender.maxHp,
      stab: 1,
      stabApplied: false,
      typeMult,
      effectiveness: typeMult,
      effectivenessLabel: buildEffectivenessLabel(typeMult),
      abilityMult: 1,
      weatherMult: 1,
      statusMult: 1,
      screenMult: 1,
      critMult: 1,
      isCrit: false,
      roll: 1,
      setupStages: 0,
      ohkoFlagged: false,
      ohkoAuditReason: 'authorized_ohko_move',
      sturdySurvived,
      immuneByAbility: null,
      abilityTriggers,
      breakdown: {
        ...emptyBreakdown,
        base: defender.maxHp,
        typeMult,
        finalDamage: ohkoDmg,
        ohkoFlagged: false,
      },
    };
  }

  // 4. Critical hit check
  const critBlocked = defAbility === 'battle-armor' || defAbility === 'shell-armor';
  if (critBlocked && move.isHighCrit) {
    abilityTriggers.push({ side: defender.side, ability: defender.ability.displayName, reason: 'crit_blocked' });
  }
  const critChance = critBlocked ? 0 : move.isHighCrit ? 1 / 8 : 1 / 24;
  const isCrit =
    forceCrit !== null && forceCrit !== undefined
      ? Boolean(forceCrit) && !critBlocked
      : deterministic
        ? false
        : safeRng() < critChance;

  // 5. Offensive & defensive stats (stages + implemented abilities only)
  const isPhysical = move.damage_class === 'physical';
  const atkStage = isPhysical ? attacker.stages.atk : attacker.stages.spa;
  const defStage = isPhysical ? defender.stages.def : defender.stages.spd;

  const effectiveAtkStage = isCrit ? Math.max(0, atkStage) : atkStage;
  const effectiveDefStage = isCrit ? Math.min(0, defStage) : defStage;
  const setupStages = Math.max(0, effectiveAtkStage) + Math.max(0, -effectiveDefStage);

  let atkStat =
    (isPhysical ? attacker.baseBattleStats.atk : attacker.baseBattleStats.spa) *
    getStatStageMultiplier(effectiveAtkStage);
  let defStat =
    (isPhysical ? defender.baseBattleStats.def : defender.baseBattleStats.spd) *
    getStatStageMultiplier(effectiveDefStage);

  let abilityMult = 1;

  if (isPhysical && (atkAbility === 'huge-power' || atkAbility === 'pure-power')) {
    atkStat *= 2;
    abilityMult *= 2;
    abilityTriggers.push({ side: attacker.side, ability: attacker.ability.displayName, reason: 'double_atk' });
  }
  if (isPhysical && atkAbility === 'hustle') {
    atkStat *= 1.5;
    abilityMult *= 1.5;
    abilityTriggers.push({ side: attacker.side, ability: attacker.ability.displayName, reason: 'hustle' });
  }
  if (isPhysical && atkAbility === 'guts' && attacker.status) {
    atkStat *= 1.5;
    abilityMult *= 1.5;
    abilityTriggers.push({ side: attacker.side, ability: attacker.ability.displayName, reason: 'guts' });
  }
  if (!isPhysical && !weatherNegated && weather === 'sun' && atkAbility === 'solar-power') {
    atkStat *= 1.5;
    abilityMult *= 1.5;
    abilityTriggers.push({ side: attacker.side, ability: attacker.ability.displayName, reason: 'solar_power' });
  }
  if (atkAbility === 'defeatist' && attacker.currentHp <= attacker.maxHp * 0.5) {
    atkStat *= 0.5;
    abilityMult *= 0.5;
    abilityTriggers.push({ side: attacker.side, ability: attacker.ability.displayName, reason: 'defeatist' });
  }
  if (isPhysical && defAbility === 'marvel-scale' && defender.status) {
    defStat *= 1.5;
    abilityMult /= 1.5;
    abilityTriggers.push({ side: defender.side, ability: defender.ability.displayName, reason: 'marvel_scale' });
  }
  if (!isPhysical && !weatherNegated && weather === 'sandstorm' && defender.types.includes('rock')) {
    defStat *= 1.5;
  }

  // 6. Move power + implemented offensive ability boosts
  let movePower = Math.max(1, Number(move.power || 50));
  if (atkAbility === 'technician' && movePower <= 60) {
    movePower *= 1.5;
    abilityMult *= 1.5;
    abilityTriggers.push({ side: attacker.side, ability: attacker.ability.displayName, reason: 'technician' });
  }
  if (atkAbility === 'sheer-force' && (move.secondaryStatus || move.flinchChance > 0)) {
    movePower *= 1.3;
    abilityMult *= 1.3;
    abilityTriggers.push({ side: attacker.side, ability: attacker.ability.displayName, reason: 'sheer_force' });
  }
  if (atkAbility === 'iron-fist' && move.isPunch) {
    movePower *= 1.2;
    abilityMult *= 1.2;
    abilityTriggers.push({ side: attacker.side, ability: attacker.ability.displayName, reason: 'iron_fist' });
  }
  if (atkAbility === 'strong-jaw' && move.isBite) {
    movePower *= 1.5;
    abilityMult *= 1.5;
    abilityTriggers.push({ side: attacker.side, ability: attacker.ability.displayName, reason: 'strong_jaw' });
  }
  if (atkAbility === 'reckless' && move.recoilFraction > 0) {
    movePower *= 1.2;
    abilityMult *= 1.2;
    abilityTriggers.push({ side: attacker.side, ability: attacker.ability.displayName, reason: 'reckless' });
  }
  if (atkAbility === 'water-bubble' && moveType === 'water') {
    movePower *= 2;
    abilityMult *= 2;
    abilityTriggers.push({ side: attacker.side, ability: attacker.ability.displayName, reason: 'water_bubble' });
  }
  if (
    atkAbility === 'sand-force' &&
    !weatherNegated &&
    weather === 'sandstorm' &&
    ['rock', 'ground', 'steel'].includes(moveType)
  ) {
    movePower *= 1.3;
    abilityMult *= 1.3;
    abilityTriggers.push({ side: attacker.side, ability: attacker.ability.displayName, reason: 'sand_force' });
  }
  if (
    ((atkAbility === 'blaze' && moveType === 'fire') ||
      (atkAbility === 'torrent' && moveType === 'water') ||
      (atkAbility === 'overgrow' && moveType === 'grass') ||
      (atkAbility === 'swarm' && moveType === 'bug')) &&
    attacker.currentHp <= Math.floor(attacker.maxHp / 3)
  ) {
    movePower *= 1.5;
    abilityMult *= 1.5;
    abilityTriggers.push({ side: attacker.side, ability: attacker.ability.displayName, reason: 'pinch_boost' });
  }
  if (attacker.flashFireBoosted && moveType === 'fire') {
    movePower *= 1.5;
    abilityMult *= 1.5;
    abilityTriggers.push({ side: attacker.side, ability: 'Flash Fire', reason: 'flash_fire_boost' });
  }

  // 7. Standard level-scaled Pokémon base damage formula
  const levelTerm = Math.floor((2 * level) / 5) + 2;
  const base = Math.floor((levelTerm * movePower * atkStat) / Math.max(1, defStat) / 50 + 2);

  // 8. Multiplicative modifiers
  let weatherMult = 1;
  if (!weatherNegated && weather === 'rain') {
    if (moveType === 'water') weatherMult = 1.5;
    if (moveType === 'fire') weatherMult = 0.5;
  } else if (!weatherNegated && weather === 'sun') {
    if (moveType === 'fire') weatherMult = 1.5;
    if (moveType === 'water') weatherMult = 0.5;
  }

  const critMult = isCrit ? (atkAbility === 'sniper' ? 2.25 : 1.5) : 1;
  if (isCrit && atkAbility === 'sniper') {
    abilityTriggers.push({ side: attacker.side, ability: attacker.ability.displayName, reason: 'sniper' });
  }

  const rawRoll =
    rollOverride != null && Number.isFinite(Number(rollOverride))
      ? Math.max(0.85, Math.min(1.0, Number(rollOverride)))
      : deterministic
        ? 1.0
        : 0.85 + safeRng() * 0.15;
  const roll = roundAuditFactor(rawRoll);

  const stabApplied = !move.isStruggle && attacker.types.includes(moveType);
  let stab = 1;
  if (stabApplied) {
    if (atkAbility === 'adaptability') {
      stab = 2.0;
      abilityTriggers.push({ side: attacker.side, ability: attacker.ability.displayName, reason: 'adaptability' });
    } else {
      stab = 1.5;
    }
  }

  let defensiveAbilityMult = 1;
  if (atkAbility === 'tinted-lens' && typeMult < 1) {
    defensiveAbilityMult *= 2.0;
    abilityMult *= 2.0;
    abilityTriggers.push({ side: attacker.side, ability: attacker.ability.displayName, reason: 'tinted_lens' });
  }
  if (defAbility === 'thick-fat' && (moveType === 'fire' || moveType === 'ice')) {
    defensiveAbilityMult *= 0.5;
    abilityMult *= 0.5;
    abilityTriggers.push({ side: defender.side, ability: defender.ability.displayName, reason: 'thick_fat' });
  }
  if (defAbility === 'water-bubble' && moveType === 'fire') {
    defensiveAbilityMult *= 0.5;
    abilityMult *= 0.5;
    abilityTriggers.push({ side: defender.side, ability: defender.ability.displayName, reason: 'water_bubble' });
  }
  if (defAbility === 'dry-skin' && moveType === 'fire') {
    defensiveAbilityMult *= 1.25;
    abilityMult *= 1.25;
    abilityTriggers.push({ side: defender.side, ability: defender.ability.displayName, reason: 'dry_skin_fire' });
  }
  if ((defAbility === 'filter' || defAbility === 'solid-rock' || defAbility === 'prism-armor') && typeMult > 1) {
    defensiveAbilityMult *= 0.75;
    abilityMult *= 0.75;
    abilityTriggers.push({ side: defender.side, ability: defender.ability.displayName, reason: 'se_filter' });
  }
  if ((defAbility === 'multiscale' || defAbility === 'shadow-shield') && defender.currentHp === defender.maxHp) {
    defensiveAbilityMult *= 0.5;
    abilityMult *= 0.5;
    abilityTriggers.push({ side: defender.side, ability: defender.ability.displayName, reason: 'full_hp_guard' });
  }

  let statusMult = 1;
  if (isPhysical && attacker.status === 'burn' && atkAbility !== 'guts') {
    statusMult = 0.5;
  }

  let screenMult = 1;
  if (screens && !isCrit) {
    if (screens.auroraVeil) screenMult = 0.5;
    else if (isPhysical && screens.reflect) screenMult = 0.5;
    else if (!isPhysical && screens.lightScreen) screenMult = 0.5;
  }

  const totalModifier =
    weatherMult *
    critMult *
    roll *
    stab *
    typeMult *
    defensiveAbilityMult *
    statusMult *
    screenMult;

  const rawDamage = Math.max(1, Math.floor(base * totalModifier));
  let guardedDamage = rawDamage;

  // 9. Sturdy survives fatal hit from full HP with 1 HP
  let sturdySurvived = false;
  if (
    defAbility === 'sturdy' &&
    defender.currentHp === defender.maxHp &&
    guardedDamage >= defender.currentHp
  ) {
    guardedDamage = Math.max(0, defender.currentHp - 1);
    sturdySurvived = true;
    abilityTriggers.push({ side: defender.side, ability: defender.ability.displayName, reason: 'sturdy' });
  }

  // 10. Anti-desync OHKO Sanity Guard & Audit:
  // Any single-hit KO where raw damage >= defender.maxHp without crit, 4x weakness,
  // explicit OHKO move, or >= +2 setup stages is flagged and logged in localhost dev builds.
  // Neutral/resisted (typeMult <= 1) unflagged OHKOs are also clamped below maxHp so
  // illogical neutral Round-1 one-shots (e.g. Basculin Water -> Hoopa Unbound) cannot occur.
  let ohkoFlagged = false;
  let ohkoAuditReason = null;
  const isAuthorizedOhko = Boolean(isCrit || typeMult >= 4 || move.isOHKO || setupStages >= 2);
  if (
    enforceOhkoGuard &&
    !sturdySurvived &&
    defender.maxHp > 0 &&
    guardedDamage >= defender.maxHp &&
    !isAuthorizedOhko
  ) {
    ohkoFlagged = true;
    const isNeutralOrResisted = typeMult <= 1;
    ohkoAuditReason = isNeutralOrResisted
      ? 'unflagged_neutral_ohko_clamped'
      : 'unflagged_se_ohko_flagged';
    if (isNeutralOrResisted) {
      const maxSafeSingleHit = Math.max(
        1,
        Math.min(defender.maxHp - 1, Math.floor(defender.maxHp * 0.85))
      );
      guardedDamage = Math.min(guardedDamage, maxSafeSingleHit);
    }
    const warningPayload = {
      attacker: attacker.displayName,
      defender: defender.displayName,
      move: move.display_name,
      rawDamage,
      clampedDamage: guardedDamage,
      defenderMaxHp: defender.maxHp,
      typeMult,
      stab,
      isCrit,
      setupStages,
      reason: ohkoAuditReason,
    };
    if (typeof onOhkoAuditWarning === 'function') {
      onOhkoAuditWarning(warningPayload);
    } else if (isLocalhostDevBuild()) {
      console.warn('[BattleDamageAudit] Flagged unflagged single-hit OHKO:', warningPayload);
    }
  }

  // 11. Clamp finalDamage strictly to [0, defender.currentHp]
  const finalDamage = Math.max(0, Math.min(defender.currentHp, guardedDamage));

  const roundedAbilityMult = roundAuditFactor(abilityMult);
  const breakdown = {
    base,
    stab: roundAuditFactor(stab),
    typeMult: roundAuditFactor(typeMult),
    abilityMult: roundedAbilityMult,
    statusMult: roundAuditFactor(statusMult),
    screenMult: roundAuditFactor(screenMult),
    weatherMult: roundAuditFactor(weatherMult),
    crit: roundAuditFactor(critMult),
    roll,
    finalDamage,
    ohkoFlagged,
  };

  return {
    damage: finalDamage,
    finalDamage,
    rawDamage,
    base,
    stab: breakdown.stab,
    stabApplied,
    typeMult: breakdown.typeMult,
    effectiveness: breakdown.typeMult,
    effectivenessLabel: buildEffectivenessLabel(typeMult),
    abilityMult: roundedAbilityMult,
    weatherMult: breakdown.weatherMult,
    statusMult: breakdown.statusMult,
    screenMult: breakdown.screenMult,
    critMult: breakdown.crit,
    isCrit,
    roll,
    setupStages,
    ohkoFlagged,
    ohkoAuditReason,
    sturdySurvived,
    immuneByAbility: null,
    abilityTriggers,
    breakdown,
  };
}

/**
 * Backward-compatible wrapper delegating to `calculateBattleDamage`.
 */
export function calculateMoveDamage({
  attacker,
  defender,
  move,
  typeMatrix,
  weather = null,
  weatherNegated = false,
  rng,
  level = BATTLE_LEVEL,
  deterministic = false,
  forceCrit = null,
  rollOverride = null,
  screens = null,
  enforceOhkoGuard = true,
}) {
  return calculateBattleDamage(attacker, defender, move, {
    typeMatrix,
    weather,
    weatherNegated,
    rng,
    level,
    deterministic,
    forceCrit,
    rollOverride,
    screens,
    enforceOhkoGuard,
  });
}
