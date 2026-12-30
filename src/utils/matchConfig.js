import {
  DEFAULT_SELECTION_FILTERS,
  normalizeSelectionFilters,
} from './pokemonSelectionFilters.js';
import {
  BATTLE_MECHANIC_ROLES,
  DEFAULT_ROLE_IDS,
  getDefaultRolesForTeamSize,
  normalizeSelectedRoles,
  validateRoleConfiguration,
} from './pokemonRoleRecommendations.js';

export const MATCH_FORMATS = [
  {
    value: '1v1_draft',
    label: '1v1 Draft Duel',
    description: 'Head-to-head 2-trainer draft showdown',
  },
  {
    value: 'multi_player_draft',
    label: 'Multiplayer Draft League',
    description: '3–8 trainers drafting from a shared arena pool',
  },
];

export const BID_TIMER_PRESETS = [15, 30, 45, 60, 90];
export const MIN_POKEDRAFT_TEAM_SIZE = 1;
export const MAX_POKEDRAFT_TEAM_SIZE = BATTLE_MECHANIC_ROLES.length;
// Retained for PokéAuction compatibility; PokéDraft uses dynamic 1..13 team sizes
export const TEAM_SIZE_OPTIONS = [3, 4, 6];
export const BATTLE_SERIES_OPTIONS = [
  { value: 1, label: 'Best of 1' },
  { value: 3, label: 'Best of 3' },
  { value: 5, label: 'Best of 5' },
  { value: 7, label: 'Best of 7' },
];
export const ROUND_TIMER_OPTIONS = [
  { value: 30, label: '30s' },
  { value: 60, label: '60s' },
  { value: 90, label: '90s' },
  { value: 120, label: '120s' },
  { value: 0, label: 'Unlimited' },
];
export const DRAFT_TURN_TIMER_OPTIONS = [15, 30, 45, 60];
export const LATE_EXTENSION_OPTIONS = [
  { value: 0, label: 'Disabled' },
  { value: 5, label: '5s' },
  { value: 10, label: '10s' },
  { value: 15, label: '15s' },
];
export const BATTLE_MODE_OPTIONS = [
  {
    value: 'full',
    label: 'Full Battle Simulation',
    description: 'Abilities, weather, type effectiveness, STAB, status effects & stat stages active.',
  },
  {
    value: 'simplified',
    label: 'Simplified Simulation',
    description: 'Fast stat, STAB & type combat without abilities, weather, status, crits or stages.',
  },
];
export const CREATE_ROOM_FORMATS = [
  { value: '1v1', label: '1v1 Duel', players: 2, matchFormat: '1v1_draft', supported: true },
  { value: 'multi', label: 'FFA League (3–8)', players: 4, matchFormat: 'multi_player_draft', supported: 'auction_only' },
  { value: '2v2', label: '2v2 Tag', supported: false, reason: 'Unavailable · 2-Side Engine' },
  { value: '3v3', label: '3v3 Team', supported: false, reason: 'Unavailable · 2-Side Engine' },
  { value: '4v4', label: '4v4 Team', supported: false, reason: 'Unavailable · 2-Side Engine' },
];

export function resolveMemberDisplayName(member, fallback = 'Trainer') {
  const custom = member?.room_display_name && String(member.room_display_name).trim();
  if (custom) return custom;
  const prof = member?.player_profiles?.display_name && String(member.player_profiles.display_name).trim();
  if (prof) return prof;
  return fallback;
}

export function validateTrainerDisplayName(name) {
  const clean = String(name || '').trim();
  if (!clean) return null; // Blank = default account display name
  if (clean.length < 2) return 'In-room display name must be at least 2 characters.';
  if (clean.length > 30) return 'In-room display name must be 30 characters or fewer.';
  return null;
}

export const TIMEOUT_BEHAVIORS = [
  {
    value: 'auto_place',
    label: 'Auto-Place in Next Empty Slot',
    description: 'Automatically assigns the Pokémon into the lowest open slot on timeout.',
  },
  {
    value: 'auto_pass',
    label: 'Auto-Pass (Auto-Place if 0 Passes Left)',
    description: 'Automatically passes the Pokémon if passes remain; otherwise auto-places.',
  },
];

export const DEFAULT_MATCH_CONFIG = {
  max_players: 2,
  team_size: 6,
  selected_roles: [...DEFAULT_ROLE_IDS],
  match_format: '1v1_draft',
  battle_rounds: 6,
  selection_method: 'random',
  filter_status: 'phase_2_reserved',
  auction_mode: 'standard',
  starting_budget: 100,
  min_starting_bid: 1,
  min_bid_increment: 1,
  bid_duration_seconds: 30,
  late_bid_window_seconds: 10,
  late_bid_extension_seconds: 10,
  draft_turn_duration_seconds: 30,
  draft_order: 'alternating',
  allow_pass: true,
  max_passes_per_player: 5,
  timeout_behavior: 'auto_place',
  battle_round_timer_seconds: 60,
  allow_random_reveal: true,
  allow_duplicate_pokemon: false,
  abilities_enabled: true,
  enable_type_effectiveness: true,
  enable_stab: true,
  enable_status_effects: true,
  enable_weather: true,
  enable_stat_stages: true,
  battle_mode: 'full',
  setup_status: 'configuring',
  ...DEFAULT_SELECTION_FILTERS,
};

export function calculateRequiredDraftPool({
  playerCount = 2,
  teamSize = 6,
  allowPass = true,
  maxPassesPerPlayer = 5,
} = {}) {
  const players = Math.max(2, Number(playerCount) || 2);
  const slots = Math.max(1, Number(teamSize) || 6);
  const passes = allowPass ? Math.max(0, Number(maxPassesPerPlayer) || 0) : 0;
  return players * slots + players * passes;
}

export function normalizeMatchConfig(rawConfig = null, room = null) {
  const roomMax = room?.max_players ?? DEFAULT_MATCH_CONFIG.max_players;
  const inferredFormat = roomMax === 2 ? '1v1_draft' : 'multi_player_draft';
  const normalizedFilters = normalizeSelectionFilters(rawConfig);
  const safeTeamSize = Number(rawConfig?.team_size ?? DEFAULT_MATCH_CONFIG.team_size);
  const rawRoles = Array.isArray(rawConfig?.selected_roles) ? rawConfig.selected_roles : null;
  const normalizedRoles =
    rawRoles && rawRoles.length > 0
      ? normalizeSelectedRoles(rawRoles, safeTeamSize)
      : getDefaultRolesForTeamSize(safeTeamSize);

  return {
    ...DEFAULT_MATCH_CONFIG,
    max_players: roomMax,
    match_format: rawConfig?.match_format || inferredFormat,
    ...(rawConfig || {}),
    ...normalizedFilters,
    max_players: Number(rawConfig?.max_players ?? roomMax),
    team_size: safeTeamSize,
    selected_roles: normalizedRoles,
    battle_rounds: Number(rawConfig?.battle_rounds ?? DEFAULT_MATCH_CONFIG.battle_rounds),
    starting_budget: Number(rawConfig?.starting_budget ?? DEFAULT_MATCH_CONFIG.starting_budget),
    min_starting_bid: Number(rawConfig?.min_starting_bid ?? DEFAULT_MATCH_CONFIG.min_starting_bid),
    min_bid_increment: Number(rawConfig?.min_bid_increment ?? DEFAULT_MATCH_CONFIG.min_bid_increment),
    bid_duration_seconds: Number(
      rawConfig?.bid_duration_seconds ?? DEFAULT_MATCH_CONFIG.bid_duration_seconds
    ),
    late_bid_window_seconds: Number(
      rawConfig?.late_bid_window_seconds ?? DEFAULT_MATCH_CONFIG.late_bid_window_seconds
    ),
    late_bid_extension_seconds: Number(
      rawConfig?.late_bid_extension_seconds ?? DEFAULT_MATCH_CONFIG.late_bid_extension_seconds
    ),
    draft_turn_duration_seconds: Number(
      rawConfig?.draft_turn_duration_seconds ??
        rawConfig?.bid_duration_seconds ??
        DEFAULT_MATCH_CONFIG.draft_turn_duration_seconds
    ),
    draft_order: rawConfig?.draft_order === 'snake' ? 'snake' : 'alternating',
    allow_pass:
      rawConfig?.allow_pass === undefined
        ? DEFAULT_MATCH_CONFIG.allow_pass
        : Boolean(rawConfig.allow_pass),
    max_passes_per_player: Number(
      rawConfig?.max_passes_per_player ?? DEFAULT_MATCH_CONFIG.max_passes_per_player
    ),
    timeout_behavior:
      rawConfig?.timeout_behavior === 'auto_pass' ? 'auto_pass' : 'auto_place',
    battle_round_timer_seconds: [0, 30, 60, 90, 120].includes(Number(rawConfig?.battle_round_timer_seconds))
      ? Number(rawConfig.battle_round_timer_seconds)
      : 60,
    allow_random_reveal:
      rawConfig?.allow_random_reveal === undefined ? true : Boolean(rawConfig.allow_random_reveal),
    allow_duplicate_pokemon: false,
    abilities_enabled:
      rawConfig?.abilities_enabled === undefined ? true : Boolean(rawConfig.abilities_enabled),
    enable_type_effectiveness:
      rawConfig?.enable_type_effectiveness === undefined
        ? true
        : Boolean(rawConfig.enable_type_effectiveness),
    enable_stab: rawConfig?.enable_stab === undefined ? true : Boolean(rawConfig.enable_stab),
    enable_status_effects:
      rawConfig?.enable_status_effects === undefined
        ? true
        : Boolean(rawConfig.enable_status_effects),
    enable_weather:
      rawConfig?.enable_weather === undefined ? true : Boolean(rawConfig.enable_weather),
    enable_stat_stages:
      rawConfig?.enable_stat_stages === undefined ? true : Boolean(rawConfig.enable_stat_stages),
    battle_mode: rawConfig?.battle_mode === 'simplified' ? 'simplified' : 'full',
    selection_method: 'random',
    auction_mode: 'standard',
    filter_status: rawConfig?.filter_status || 'phase_2_reserved',
    setup_status:
      room && room.status !== 'waiting'
        ? 'locked'
        : rawConfig?.setup_status || 'configuring',
  };
}

export function validateMatchConfig(config = {}, activeMemberCount = 1) {
  const fieldErrors = {};
  const errors = [];

  const addError = (field, message) => {
    if (!fieldErrors[field]) fieldErrors[field] = message;
    errors.push(message);
  };

  const maxPlayers = Number(config.max_players);
  if (!Number.isInteger(maxPlayers) || maxPlayers < 2 || maxPlayers > 8) {
    addError('max_players', 'Player count must be a whole number between 2 and 8.');
  } else if (maxPlayers < activeMemberCount) {
    addError(
      'max_players',
      `Player limit (${maxPlayers}) cannot be below currently joined players (${activeMemberCount}).`
    );
  }

  const teamSize = Number(config.team_size);
  if (!Number.isInteger(teamSize) || teamSize < 1 || teamSize > BATTLE_MECHANIC_ROLES.length) {
    addError(
      'team_size',
      `Team size must be a whole number between 1 and ${BATTLE_MECHANIC_ROLES.length} Pokémon.`
    );
  }

  if (Array.isArray(config.selected_roles)) {
    const roleCheck = validateRoleConfiguration({
      selectedRoles: config.selected_roles,
      teamSize,
    });
    if (!roleCheck.valid) {
      addError('selected_roles', roleCheck.errors[0]);
    }
  }

  const format = String(config.match_format || '1v1_draft');
  if (!['1v1_draft', 'multi_player_draft'].includes(format)) {
    addError('match_format', 'Invalid match format selected.');
  }

  const rounds = Number(config.battle_rounds);
  if (!Number.isInteger(rounds) || rounds < 1 || rounds > MAX_POKEDRAFT_TEAM_SIZE) {
    addError('battle_rounds', `Battle rounds must be a whole number between 1 and ${MAX_POKEDRAFT_TEAM_SIZE}.`);
  }

  const budget = Number(config.starting_budget);
  if (!Number.isInteger(budget) || budget < 10 || budget > 10000) {
    addError('starting_budget', 'Starting budget must be a whole integer between 10 and 10,000.');
  }

  const minBid = Number(config.min_starting_bid);
  if (
    !Number.isInteger(minBid) ||
    minBid < 1 ||
    minBid > 1000 ||
    (Number.isInteger(budget) && minBid > budget)
  ) {
    addError(
      'min_starting_bid',
      'Minimum starting bid must be at least 1 and no higher than the starting budget.'
    );
  }

  const minInc = Number(config.min_bid_increment);
  if (
    !Number.isInteger(minInc) ||
    minInc < 1 ||
    minInc > 500 ||
    (Number.isInteger(budget) && minInc > budget)
  ) {
    addError(
      'min_bid_increment',
      'Minimum bid increment must be at least 1 and no higher than the starting budget.'
    );
  }

  const duration = Number(config.bid_duration_seconds);
  if (!Number.isInteger(duration) || duration < 10 || duration > 300) {
    addError('bid_duration_seconds', 'Bidding duration must be between 10 and 300 seconds.');
  }

  const lateWindow = Number(config.late_bid_window_seconds);
  if (
    !Number.isInteger(lateWindow) ||
    lateWindow < 0 ||
    lateWindow > 60 ||
    (Number.isInteger(duration) && lateWindow > duration)
  ) {
    addError(
      'late_bid_window_seconds',
      'Late-bid trigger window must be between 0 and 60 seconds (and ≤ bidding duration).'
    );
  }

  const lateExt = Number(config.late_bid_extension_seconds);
  if (!Number.isInteger(lateExt) || lateExt < 0 || lateExt > 60) {
    addError('late_bid_extension_seconds', 'Late-bid extension must be between 0 and 60 seconds.');
  }

  const turnDuration = Number(
    config.draft_turn_duration_seconds ?? DEFAULT_MATCH_CONFIG.draft_turn_duration_seconds
  );
  if (!Number.isInteger(turnDuration) || turnDuration < 10 || turnDuration > 300) {
    addError(
      'draft_turn_duration_seconds',
      'Draft turn duration must be between 10 and 300 seconds.'
    );
  }

  const maxPasses = Number(
    config.max_passes_per_player ?? DEFAULT_MATCH_CONFIG.max_passes_per_player
  );
  if (!Number.isInteger(maxPasses) || maxPasses < 0 || maxPasses > 20) {
    addError('max_passes_per_player', 'Maximum passes per player must be between 0 and 20.');
  }

  const behavior = String(config.timeout_behavior || 'auto_place');
  if (!['auto_place', 'auto_pass'].includes(behavior)) {
    addError('timeout_behavior', 'Timeout behavior must be auto_place or auto_pass.');
  }

  return {
    valid: errors.length === 0,
    errors,
    fieldErrors,
  };
}
