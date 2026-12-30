import { computeRemainingSeconds } from './auctionMath.js';

export const AUCTION_TIMERS = [15, 20, 30];
export const AUCTION_COUNTS = [10, 15, 20, 30];
export const TEAM_SIZE_PRESETS = [3, 5, 7, 10];
export const STARTING_COIN_PRESETS = [3000, 5000, 8000, 10000];
export const BATTLE_FIRST_TO_OPTIONS = [
  { value: 3, label: 'First to 3', summaryLabel: 'Best of 3' },
  { value: 5, label: 'First to 5', summaryLabel: 'Best of 5' },
  { value: 10, label: 'First to 10', summaryLabel: 'Best of 10' },
];

export const AUCTION_CPU_DIFFICULTIES = [
  { value: 'easy', label: 'Easy' },
  { value: 'normal', label: 'Normal' },
  { value: 'hard', label: 'Hard' },
  { value: 'expert', label: 'Expert' },
];

export const AUCTION_POOL_PRESETS = [
  {
    key: 'all',
    label: 'All Pokémon',
    subtitle: 'Full Pokédex',
    showcasePokemonId: 25,
    filters: { filter_categories: ['all'], filter_types: [], filter_generations: [], power_min_bst: null },
  },
  {
    key: 'powerful',
    label: 'Powerful (500+)',
    subtitle: 'High BST',
    showcasePokemonId: 445,
    filters: { filter_categories: ['powerful'], filter_types: [], filter_generations: [], power_min_bst: 500 },
  },
  {
    key: 'mega',
    label: 'Mega Evolution',
    subtitle: 'Mega Forms',
    showcasePokemonId: 10034,
    filters: { filter_categories: ['mega'], filter_types: [], filter_generations: [], power_min_bst: null },
  },
  {
    key: 'legendary',
    label: 'Legendary',
    subtitle: 'Legendaries',
    showcasePokemonId: 384,
    filters: { filter_categories: ['legendary'], filter_types: [], filter_generations: [], power_min_bst: null },
  },
  {
    key: 'mythical',
    label: 'Mythical',
    subtitle: 'Mythicals',
    showcasePokemonId: 151,
    filters: { filter_categories: ['mythical'], filter_types: [], filter_generations: [], power_min_bst: null },
  },
  {
    key: 'regional',
    label: 'Regional Forms',
    subtitle: 'Alola · Galar · Hisui',
    showcasePokemonId: 10103,
    filters: { filter_categories: ['regional'], filter_types: [], filter_generations: [], power_min_bst: null },
  },
  {
    key: 'alternate',
    label: 'Alternate & G-Max',
    subtitle: 'Special Forms',
    showcasePokemonId: 10196,
    filters: { filter_categories: ['alternate'], filter_types: [], filter_generations: [], power_min_bst: null },
  },
  {
    key: 'gen1',
    label: 'Kanto (Gen 1)',
    subtitle: 'Original 151',
    showcasePokemonId: 6,
    filters: { filter_categories: ['all'], filter_types: [], filter_generations: [1], power_min_bst: null },
  },
  {
    key: 'gen3',
    label: 'Hoenn (Gen 3)',
    subtitle: 'Ruby & Sapphire',
    showcasePokemonId: 382,
    filters: { filter_categories: ['all'], filter_types: [], filter_generations: [3], power_min_bst: null },
  },
  {
    key: 'gen9',
    label: 'Paldea (Gen 9)',
    subtitle: 'Scarlet & Violet',
    showcasePokemonId: 1007,
    filters: { filter_categories: ['all'], filter_types: [], filter_generations: [9], power_min_bst: null },
  },
];

export const DEFAULT_AUCTION_SETTINGS = {
  poolPresetKey: 'all',
  cpu_difficulty: 'normal',
  bid_duration_seconds: 20,
  battle_first_to: 3,
  hidden_stat_mode: false,
  rebid_ties: false,
  coin_rewards: false,
  starting_budget: 5000,
  auction_count: 10,
  team_size: 3,
  filter_categories: ['all'],
  filter_types: [],
  type_match_mode: 'any',
  filter_generations: [],
  power_min_bst: null,
};

export const AUCTION_BATTLE_CATEGORIES = [
  { key: 'physical', label: 'PHYSICAL CLASH', focus: 'Attack · HP · Speed' },
  { key: 'special', label: 'SPECIAL CLASH', focus: 'Sp. Attack · Sp. Def · Speed' },
  { key: 'speed', label: 'SPEED & STRIKE', focus: 'Speed · Offense · Type Edge' },
  { key: 'defense', label: 'DEFENSIVE WALL', focus: 'HP · Defense · Sp. Defense' },
  { key: 'support', label: 'SUPPORT SYNERGY', focus: 'Fighter + Support Boost' },
  { key: 'all', label: 'ALL-OUT CLASH', focus: 'Full Stats & Type Matchup' },
];

export function getAuctionBattleCategory(roundNumber = 1) {
  const idx = Math.max(0, (Number(roundNumber) || 1) - 1) % AUCTION_BATTLE_CATEGORIES.length;
  return AUCTION_BATTLE_CATEGORIES[idx];
}

export function previewFighterBattlePower(fighterPokemon, supportPokemon = null) {
  if (!fighterPokemon) return { basePower: 0, supportBonus: 0, total: 0 };
  const st = fighterPokemon.pokemon_stats || {};
  const atk = Number(st.attack || 60);
  const spa = Number(st.special_attack || 60);
  const def = Number(st.defense || 60);
  const spd = Number(st.special_defense || 60);
  const hp = Number(st.hp || 65);
  const spe = Number(st.speed || 60);

  const round2 = (n) => Math.round(n * 100) / 100;
  const offense = round2(Math.max(atk, spa) * 1.15 + Math.min(atk, spa) * 0.35);
  const bulk = round2(hp * 0.85 + (def + spd) * 0.55);
  const speed = round2(spe * 0.6);
  const basePower = round2(offense + bulk + speed);

  let supportBonus = 0;
  const samePokemonId =
    fighterPokemon.id !== undefined &&
    fighterPokemon.id !== null &&
    supportPokemon?.id === fighterPokemon.id;
  if (supportPokemon && !samePokemonId) {
    const sst = supportPokemon.pokemon_stats || {};
    supportBonus = round2(
      (Number(sst.hp || 60) +
        Number(sst.defense || 60) +
        Number(sst.special_defense || 60) +
        Number(sst.speed || 60)) *
        0.14 +
        Math.max(Number(sst.attack || 50), Number(sst.special_attack || 50)) * 0.18
    );
    if (
      supportPokemon.primary_type &&
      fighterPokemon.primary_type &&
      supportPokemon.primary_type !== fighterPokemon.primary_type
    ) {
      supportBonus = round2(supportBonus + 14);
    }
  }

  return {
    basePower,
    supportBonus,
    total: round2(basePower + supportBonus),
  };
}

export function validateAuctionSettings(settings, eligiblePoolCount = null) {
  const errors = [];
  const budget = Number(settings.starting_budget);
  const count = Number(settings.auction_count);
  const teamSize = Number(settings.team_size ?? 3);
  const timer = Number(settings.bid_duration_seconds);
  const firstTo = Number(settings.battle_first_to);
  const minBudget = Math.max(100, (Number.isInteger(teamSize) && teamSize > 0 ? teamSize : 3) * 10);

  if (!Number.isInteger(teamSize) || teamSize < 1 || teamSize > 30) {
    errors.push('Required Pokémon per player must be between 1 and 30.');
  }
  if (!Number.isInteger(count) || count < 2 || count > 60) {
    errors.push('Total Pokémon auction pool must be between 2 and 60.');
  } else if (Number.isInteger(teamSize) && count < teamSize * 2) {
    errors.push(
      `Total auction pool (${count}) must be at least twice required team size (${teamSize} × 2 = ${teamSize * 2}).`
    );
  }
  if (!Number.isInteger(budget) || budget < minBudget || budget > 100000) {
    errors.push(
      `Starting coins must be between ${minBudget.toLocaleString()} and 100,000 for ${teamSize}-Pokémon teams.`
    );
  }
  if (!Number.isInteger(timer) || timer < 10 || timer > 120) {
    errors.push('Bid timer must be 15s, 20s, or 30s.');
  }
  if (![1, 3, 5, 7, 10].includes(firstTo)) {
    errors.push('Battle format must be First to 3, 5, or 10.');
  }
  if (typeof eligiblePoolCount === 'number' && Number.isInteger(count) && eligiblePoolCount < count) {
    errors.push(`Eligible pool only has ${eligiblePoolCount} Pokémon (need at least ${count}).`);
  }

  return { valid: errors.length === 0, errors };
}

export function formatCoins(value) {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return '0';
  return num.toLocaleString('en-US');
}

export function formatBattleScore(value) {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return '0.00';
  return num.toFixed(2);
}

/**
 * Extracts consistent side score breakdown from a saved battle round snapshot.
 */
export function extractRoundSideSnapshot(sideStats = null, fallbackFinalPower = 0) {
  const basePower =
    sideStats?.base_power !== undefined && sideStats?.base_power !== null
      ? Number(sideStats.base_power)
      : Number(sideStats?.offense ?? 0) + Number(sideStats?.bulk ?? 0) + Number(sideStats?.speed ?? 0);
  const typeMult = Number(sideStats?.type_mult ?? 1);
  const finalScore = Number(
    sideStats?.final_score ?? sideStats?.power ?? fallbackFinalPower ?? 0
  );
  const supportBonus = Number(sideStats?.support_bonus ?? 0);
  const typeBonus =
    sideStats?.type_bonus !== undefined && sideStats?.type_bonus !== null
      ? Number(sideStats.type_bonus)
      : Math.round((finalScore - basePower - supportBonus) * 100) / 100;

  return {
    fighterName: sideStats?.fighter_name || 'No Fighter',
    fighterForm: sideStats?.fighter_form || 'default',
    artworkUrl: sideStats?.fighter_artwork_url || null,
    spriteUrl: sideStats?.fighter_sprite_url || null,
    supportName: sideStats?.support_name || null,
    basePower: Math.round(basePower * 100) / 100,
    typeMult: Math.round(typeMult * 100) / 100,
    typeBonus: Math.round(typeBonus * 100) / 100,
    supportBonus: Math.round(supportBonus * 100) / 100,
    finalScore: Math.round(finalScore * 100) / 100,
  };
}

/**
 * Computes one-round battle fighter cooldown state.
 * A Pokémon selected as fighter in round N is unavailable ONLY in round N + 1
 * (`currentRound === selectedRound + 1`) and becomes available again in round N + 2+.
 */
export function getFighterCooldownState({
  ownership,
  currentRoundNumber,
  resolvedRounds = [],
  isHost = true,
  teamSize = 0,
}) {
  const roundNum = Number(currentRoundNumber || 0);
  if (!ownership || roundNum <= 1 || teamSize <= 1) {
    return {
      onCooldown: false,
      lastSelectedRound:
        typeof ownership?.last_fighter_round === 'number' ? ownership.last_fighter_round : null,
    };
  }

  const prevRoundNum = roundNum - 1;
  const fromOwnership =
    typeof ownership.last_fighter_round === 'number' ? ownership.last_fighter_round : null;
  const prevRoundRow = resolvedRounds.find((r) => Number(r.round_number) === prevRoundNum) || null;
  const prevFighterId = prevRoundRow
    ? isHost
      ? prevRoundRow.side_a_fighter_ownership_id
      : prevRoundRow.side_b_fighter_ownership_id
    : null;

  const lastSelectedRound =
    prevFighterId === ownership.id
      ? Math.max(fromOwnership ?? 0, prevRoundNum)
      : fromOwnership;

  const onCooldown = lastSelectedRound !== null && roundNum === lastSelectedRound + 1;
  return { onCooldown, lastSelectedRound };
}

export const AUCTION_BATTLE_MODES = [
  {
    key: 'arena',
    title: 'ARENA BATTLE',
    subtitle: 'Live Turn-by-Turn Animated Combat',
    description:
      'Command your auctioned squad with official artwork, attack moves, HP bars, type effectiveness, weather & abilities.',
    imageUrl: '/images/card-draft-charizards.jpg',
    fallbackImageUrl: '/images/card-draft-squad.jpg',
    ctaLabel: 'Play Arena Battle',
    accent: 'amber',
  },
  {
    key: 'classic',
    title: 'CLASSIC BATTLE',
    subtitle: 'Role-by-Role Card Clash Showdown',
    description:
      'Battle round by round using your auctioned Pokémon in the shared PokéDraft Classic Battle arena — comparing roles, stats, and type advantages.',
    imageUrl: '/images/bg-arena-ensemble.jpg',
    fallbackImageUrl: '/images/card-auction-legendaries.jpg',
    ctaLabel: 'Play Classic Battle',
    accent: 'cyan',
  },
  {
    key: 'autobattle',
    title: 'AUTO BATTLE',
    subtitle: 'FAST 2.5D ANIMATED SHOWDOWN',
    description:
      'Watch both auctioned squads clash automatically in fast-paced 10–15s animated rounds with dashing strikes, elemental beams, and K.O. banners.',
    imageUrl: '/images/draft-auto-battle-portal.jpg',
    fallbackImageUrl: '/images/card-arena-3d.jpg',
    ctaLabel: 'PLAY AUTO BATTLE ▶',
    accent: 'emerald',
  },
];

export function computePointsBattleScoreDifference(scoreA = 0, scoreB = 0) {
  const diff = Math.abs(Number(scoreA || 0) - Number(scoreB || 0));
  return Math.round(diff * 100) / 100;
}

export function summarizeAuctionSettings(settings, poolLabel = 'All Pokémon') {
  const firstTo = BATTLE_FIRST_TO_OPTIONS.find((o) => o.value === Number(settings.battle_first_to));
  return {
    pool: poolLabel,
    bidTimer: `${settings.bid_duration_seconds}s`,
    battleFormat: firstTo?.summaryLabel || `Best of ${settings.battle_first_to}`,
    coins: formatCoins(settings.starting_budget),
    auctions: settings.auction_count,
    teamSize: settings.team_size ?? 3,
    hiddenStat: settings.hidden_stat_mode ? 'On' : 'Off',
    rebid: settings.rebid_ties ? 'On' : 'Off',
    coinRewards: settings.coin_rewards ? 'On' : 'Off',
  };
}

export const AUCTION_EXTENDED_TIMERS = [10, 15, 20, 30, 45, 60];
export const AUCTION_HUB_POOL_HANDOFF_KEY = 'pokeauction_hub_pool_handoff_v1';

export function saveAuctionHubPoolDraft(poolPresetKey = 'all', filters = {}) {
  if (typeof window === 'undefined' || !window.sessionStorage) return;
  try {
    window.sessionStorage.setItem(
      AUCTION_HUB_POOL_HANDOFF_KEY,
      JSON.stringify({
        poolPresetKey: poolPresetKey || 'all',
        filters: {
          filter_categories: Array.isArray(filters.filter_categories) && filters.filter_categories.length > 0
            ? filters.filter_categories
            : ['all'],
          filter_types: Array.isArray(filters.filter_types) ? filters.filter_types : [],
          type_match_mode: filters.type_match_mode === 'all' ? 'all' : 'any',
          filter_generations: Array.isArray(filters.filter_generations) ? filters.filter_generations : [],
          power_min_bst: filters.power_min_bst ?? '',
          ...(filters.power_max_bst !== undefined && filters.power_max_bst !== ''
            ? { power_max_bst: filters.power_max_bst }
            : {}),
          power_min_stat: filters.power_min_stat ?? '',
          power_min_stat_key: filters.power_min_stat_key || 'any',
          power_min_speed: filters.power_min_speed ?? '',
          power_min_hp: filters.power_min_hp ?? '',
        },
        savedAt: Date.now(),
      })
    );
  } catch {
    // Ignore storage quota/access errors
  }
}

export function loadAuctionHubPoolDraft() {
  if (typeof window === 'undefined' || !window.sessionStorage) return null;
  try {
    const raw = window.sessionStorage.getItem(AUCTION_HUB_POOL_HANDOFF_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed;
  } catch {
    return null;
  }
}

export { computeRemainingSeconds };
