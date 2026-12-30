/**
 * Deterministic Ability Resolver for Pokémon Draft Arena 6v6 Battle Simulator.
 *
 * Rules:
 * - Only uses abilities actually possessed by the Pokémon in `pokemon_abilities`.
 * - Never assigns random or fabricated abilities.
 * - Explicitly documents which abilities have mechanical effects in this engine;
 *   any unsupported ability keeps its real name and `supported: false` with zero fabricated effect.
 */

export const SUPPORTED_ABILITIES = new Map([
  // Weather setters & blockers
  ['drizzle', { category: 'weather', weather: 'rain', label: 'Summons Rain on entry' }],
  ['drought', { category: 'weather', weather: 'sun', label: 'Summons Harsh Sunlight on entry' }],
  ['sand-stream', { category: 'weather', weather: 'sandstorm', label: 'Summons Sandstorm on entry' }],
  ['snow-warning', { category: 'weather', weather: 'hail', label: 'Summons Hail on entry' }],
  ['cloud-nine', { category: 'weather_negate', label: 'Negates weather effects while active' }],
  ['air-lock', { category: 'weather_negate', label: 'Negates weather effects while active' }],

  // Entry & KO stat modifiers
  ['intimidate', { category: 'entry_drop', stat: 'atk', stages: -1, label: 'Lowers foe Attack by 1 stage on entry' }],
  ['download', { category: 'entry_adaptive', label: 'Boosts Atk or SpA on entry based on foe defenses' }],
  ['moxie', { category: 'ko_boost', stat: 'atk', stages: 1, label: 'Raises Attack by 1 stage on KO' }],
  ['beast-boost', { category: 'ko_boost', stat: 'highest', stages: 1, label: 'Raises highest stat on KO' }],
  ['speed-boost', { category: 'end_turn_boost', stat: 'spe', stages: 1, label: 'Raises Speed each turn' }],
  ['protean', { category: 'type_shift', label: 'Matches type to move before attacking' }],
  ['libero', { category: 'type_shift', label: 'Matches type to move before attacking' }],

  // Type immunities & absorption
  ['levitate', { category: 'type_immune', immuneType: 'ground', label: 'Immune to Ground moves' }],
  ['water-absorb', { category: 'type_absorb_heal', immuneType: 'water', healFraction: 0.25, label: 'Absorbs Water moves to heal 1/4 HP' }],
  ['dry-skin', { category: 'type_absorb_heal', immuneType: 'water', healFraction: 0.25, weakMultiplier: { fire: 1.25 }, label: 'Absorbs Water moves (1/4 HP); 1.25x from Fire' }],
  ['volt-absorb', { category: 'type_absorb_heal', immuneType: 'electric', healFraction: 0.25, label: 'Absorbs Electric moves to heal 1/4 HP' }],
  ['flash-fire', { category: 'type_absorb_boost', immuneType: 'fire', boostType: 'fire', multiplier: 1.5, label: 'Immune to Fire; powers up own Fire moves 1.5x' }],
  ['storm-drain', { category: 'type_absorb_stat', immuneType: 'water', stat: 'spa', stages: 1, label: 'Absorbs Water moves to boost Sp. Atk' }],
  ['lightning-rod', { category: 'type_absorb_stat', immuneType: 'electric', stat: 'spa', stages: 1, label: 'Absorbs Electric moves to boost Sp. Atk' }],
  ['motor-drive', { category: 'type_absorb_stat', immuneType: 'electric', stat: 'spe', stages: 1, label: 'Absorbs Electric moves to boost Speed' }],
  ['sap-sipper', { category: 'type_absorb_stat', immuneType: 'grass', stat: 'atk', stages: 1, label: 'Absorbs Grass moves to boost Attack' }],

  // Offensive / defensive damage modifiers
  ['huge-power', { category: 'stat_mult', stat: 'atk', multiplier: 2, label: 'Doubles physical Attack' }],
  ['pure-power', { category: 'stat_mult', stat: 'atk', multiplier: 2, label: 'Doubles physical Attack' }],
  ['hustle', { category: 'hustle', atkMultiplier: 1.5, accuracyMultiplier: 0.8, label: 'Boosts Attack 1.5x at 0.8x accuracy' }],
  ['guts', { category: 'status_atk', multiplier: 1.5, label: 'Boosts Attack 1.5x when statused' }],
  ['marvel-scale', { category: 'status_def', multiplier: 1.5, label: 'Boosts Defense 1.5x when statused' }],
  ['thick-fat', { category: 'incoming_type_mult', types: ['fire', 'ice'], multiplier: 0.5, label: 'Halves Fire and Ice damage taken' }],
  ['filter', { category: 'super_effective_guard', multiplier: 0.75, label: 'Reduces super-effective damage by 25%' }],
  ['solid-rock', { category: 'super_effective_guard', multiplier: 0.75, label: 'Reduces super-effective damage by 25%' }],
  ['prism-armor', { category: 'super_effective_guard', multiplier: 0.75, label: 'Reduces super-effective damage by 25%' }],
  ['multiscale', { category: 'full_hp_guard', multiplier: 0.5, label: 'Halves damage taken at full HP' }],
  ['shadow-shield', { category: 'full_hp_guard', multiplier: 0.5, label: 'Halves damage taken at full HP' }],
  ['adaptability', { category: 'stab_boost', multiplier: 2.0, label: 'Raises STAB multiplier from 1.5x to 2x' }],
  ['technician', { category: 'low_bp_boost', maxPower: 60, multiplier: 1.5, label: 'Boosts moves <= 60 power by 1.5x' }],
  ['sheer-force', { category: 'sheer_force', multiplier: 1.3, label: 'Boosts secondary-effect moves 1.3x, suppresses side effects' }],
  ['iron-fist', { category: 'punch_boost', multiplier: 1.2, label: 'Boosts punching moves 1.2x' }],
  ['strong-jaw', { category: 'bite_boost', multiplier: 1.5, label: 'Boosts biting moves 1.5x' }],
  ['reckless', { category: 'recoil_boost', multiplier: 1.2, label: 'Boosts recoil moves 1.2x' }],
  ['defeatist', { category: 'low_hp_penalty', threshold: 0.5, multiplier: 0.5, label: 'Halves Atk & Sp. Atk below 50% HP' }],
  ['magician', { category: 'magician_siphon', label: 'Arcane siphon focus on attack (active hook)' }],
  ['tinted-lens', { category: 'resisted_boost', multiplier: 2.0, label: 'Doubles damage of not-very-effective moves' }],
  ['sniper', { category: 'crit_boost', multiplier: 1.5, label: 'Increases critical hit damage by 1.5x' }],
  ['compound-eyes', { category: 'accuracy_mult', multiplier: 1.3, label: 'Boosts move accuracy 1.3x' }],
  ['no-guard', { category: 'no_guard', label: 'All moves used by or against this Pokémon hit' }],
  ['battle-armor', { category: 'crit_immune', label: 'Protects against critical hits' }],
  ['shell-armor', { category: 'crit_immune', label: 'Protects against critical hits' }],
  ['sturdy', { category: 'sturdy', label: 'Survives fatal hit from full HP with 1 HP' }],
  ['serene-grace', { category: 'effect_chance_mult', multiplier: 2, label: 'Doubles secondary effect chance' }],
  ['blaze', { category: 'pinch_boost', type: 'fire', multiplier: 1.5, label: 'Boosts Fire moves 1.5x below 1/3 HP' }],
  ['torrent', { category: 'pinch_boost', type: 'water', multiplier: 1.5, label: 'Boosts Water moves 1.5x below 1/3 HP' }],
  ['overgrow', { category: 'pinch_boost', type: 'grass', multiplier: 1.5, label: 'Boosts Grass moves 1.5x below 1/3 HP' }],
  ['swarm', { category: 'pinch_boost', type: 'bug', multiplier: 1.5, label: 'Boosts Bug moves 1.5x below 1/3 HP' }],
  ['water-bubble', { category: 'water_bubble', label: '2x Water power, 0.5x Fire taken, Burn immune' }],

  // Weather Speed / Offense
  ['swift-swim', { category: 'weather_speed', weather: 'rain', multiplier: 2, label: 'Doubles Speed in Rain' }],
  ['chlorophyll', { category: 'weather_speed', weather: 'sun', multiplier: 2, label: 'Doubles Speed in Sunlight' }],
  ['sand-rush', { category: 'weather_speed', weather: 'sandstorm', multiplier: 2, label: 'Doubles Speed in Sandstorm, immune to sand damage' }],
  ['slush-rush', { category: 'weather_speed', weather: 'hail', multiplier: 2, label: 'Doubles Speed in Hail, immune to hail damage' }],
  ['sand-force', { category: 'sand_force', weather: 'sandstorm', multiplier: 1.3, label: 'Boosts Rock/Ground/Steel 1.3x in Sandstorm' }],
  ['solar-power', { category: 'solar_power', weather: 'sun', multiplier: 1.5, label: 'Boosts Sp. Atk 1.5x in Sun at 1/8 HP cost' }],

  // Status & contact protections / retaliations
  ['immunity', { category: 'status_immune', status: 'poison', label: 'Prevents Poison' }],
  ['pastel-veil', { category: 'status_immune', status: 'poison', label: 'Prevents Poison' }],
  ['insomnia', { category: 'status_immune', status: 'sleep', label: 'Prevents Sleep' }],
  ['vital-spirit', { category: 'status_immune', status: 'sleep', label: 'Prevents Sleep' }],
  ['comatose', { category: 'status_immune', status: 'all', label: 'Immune to major status conditions' }],
  ['limber', { category: 'status_immune', status: 'paralysis', label: 'Prevents Paralysis' }],
  ['water-veil', { category: 'status_immune', status: 'burn', label: 'Prevents Burn' }],
  ['magma-armor', { category: 'status_immune', status: 'freeze', label: 'Prevents Freeze' }],
  ['own-tempo', { category: 'status_immune', status: 'confusion', label: 'Prevents Confusion' }],
  ['shield-dust', { category: 'shield_dust', label: 'Blocks secondary move status effects' }],
  ['magic-guard', { category: 'magic_guard', label: 'Immune to indirect status and weather damage' }],
  ['shed-skin', { category: 'shed_skin', chance: 0.3, label: '30% chance to cure status each turn' }],
  ['clear-body', { category: 'stat_drop_immune', label: 'Prevents stat reductions from opponents' }],
  ['white-smoke', { category: 'stat_drop_immune', label: 'Prevents stat reductions from opponents' }],
  ['full-metal-body', { category: 'stat_drop_immune', label: 'Prevents stat reductions from opponents' }],
  ['hyper-cutter', { category: 'atk_drop_immune', label: 'Prevents Attack drops from opponents' }],
  ['rough-skin', { category: 'contact_damage', fraction: 0.125, label: 'Damages contact attackers for 1/8 max HP' }],
  ['iron-barbs', { category: 'contact_damage', fraction: 0.125, label: 'Damages contact attackers for 1/8 max HP' }],
  ['static', { category: 'contact_status', status: 'paralysis', chance: 0.3, label: '30% chance to paralyze on contact' }],
  ['flame-body', { category: 'contact_status', status: 'burn', chance: 0.3, label: '30% chance to burn on contact' }],
  ['poison-point', { category: 'contact_status', status: 'poison', chance: 0.3, label: '30% chance to poison on contact' }],
]);

/**
 * Strict engine guard: returns true ONLY if an ability has an active mechanical hook
 * registered in `SUPPORTED_ABILITIES` and is not flagged `implemented: false`.
 * Unimplemented abilities act as explicit no-ops and can never multiply or zero damage.
 */
export function isAbilityImplemented(ability) {
  if (!ability) return false;
  if (typeof ability === 'object' && ability.implemented === false) return false;
  const slug =
    typeof ability === 'string'
      ? ability.trim().toLowerCase()
      : String(ability.name || ability.ability_name || '')
          .trim()
          .toLowerCase();
  if (!slug || slug === 'none') return false;
  return SUPPORTED_ABILITIES.has(slug);
}

/**
 * Resolve the primary battle ability strictly from the Pokémon's imported
 * `pokemon_abilities` rows (sorted by `slot` ascending, preferring standard ability).
 */
export function resolvePokemonAbility(pokemon) {
  const rows = Array.isArray(pokemon?.pokemon_abilities)
    ? pokemon.pokemon_abilities
        .slice()
        .sort((a, b) => (a.is_hidden ? 1 : 0) - (b.is_hidden ? 1 : 0) || (a.slot ?? 99) - (b.slot ?? 99))
    : [];

  if (rows.length === 0) {
    return {
      id: null,
      name: 'none',
      displayName: 'No Ability Data',
      supported: false,
      implemented: false,
      noOpGuard: true,
      rule: null,
      effectDescription: null,
    };
  }

  // Prefer a supported ability among slot order if the Pokémon has multiple, else real slot 1
  const normalized = rows
    .map((r) => {
      const ab = r.abilities || r;
      const slug = String(ab?.name || ab?.ability_name || '')
        .trim()
        .toLowerCase();
      if (!slug) return null;
      const implemented = SUPPORTED_ABILITIES.has(slug);
      return {
        id: ab.id ?? null,
        name: slug,
        displayName:
          ab.display_name ||
          slug
            .split('-')
            .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ''))
            .join(' '),
        isHidden: Boolean(r.is_hidden),
        supported: implemented,
        implemented,
        noOpGuard: !implemented,
        rule: SUPPORTED_ABILITIES.get(slug) || null,
        effectDescription:
          SUPPORTED_ABILITIES.get(slug)?.label ||
          (ab.short_effect ? `Passive (${ab.short_effect})` : 'Passive (no combat multiplier)'),
      };
    })
    .filter(Boolean);

  if (normalized.length === 0) {
    return {
      id: null,
      name: 'none',
      displayName: 'No Ability Data',
      supported: false,
      implemented: false,
      noOpGuard: true,
      rule: null,
      effectDescription: null,
    };
  }

  const nonHidden = normalized.filter((a) => !a.isHidden);
  const supportedNonHidden = nonHidden.find((a) => a.implemented);
  if (supportedNonHidden) return supportedNonHidden;

  return nonHidden[0] || normalized.find((a) => a.implemented) || normalized[0];
}

export function isWeatherNegated(attacker, defender) {
  const aName = attacker?.ability?.name;
  const dName = defender?.ability?.name;
  return aName === 'cloud-nine' || aName === 'air-lock' || dName === 'cloud-nine' || dName === 'air-lock';
}

export function canInflictStatus(target, statusType) {
  if (!target || target.fainted) return false;
  if (statusType !== 'confusion' && target.status) return false;
  if (statusType === 'confusion' && target.confusedTurns > 0) return false;

  const abilityName = target.ability?.name;
  const rule = target.ability?.rule;
  if (rule?.category === 'status_immune') {
    if (rule.status === 'all' || rule.status === statusType) {
      return false;
    }
  }
  if (abilityName === 'water-bubble' && statusType === 'burn') {
    return false;
  }

  // Standard Pokémon type immunities to status
  const types = target.types || [];
  if (statusType === 'burn' && types.includes('fire')) return false;
  if ((statusType === 'poison' || statusType === 'toxic') && (types.includes('poison') || types.includes('steel'))) {
    return false;
  }
  if (statusType === 'paralysis' && types.includes('electric')) return false;
  if (statusType === 'freeze' && types.includes('ice')) return false;

  return true;
}
