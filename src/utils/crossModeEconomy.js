/**
 * Unified Cross-Mode Economy Helpers
 * Connects Puzzles/Trivia (PokéGrid, PokéQuiz, PokéScale) and Battle modes
 * (PokéDraft, PokéRaid, Gauntlet, 3D Arena, PokéAuction) to the shared
 * PokéCoins wallet, Trainer XP, and Trainer's Bag item inventory.
 */

export const POKECOINS_CHANGED_EVENT = 'pda:pokecoins-changed';
export const TRAINER_BAG_CHANGED_EVENT = 'pda:trainer-bag-changed';

export const ITEM_DISPLAY_LABELS = Object.freeze({
  'poke-ball': { singular: 'Poké Ball', plural: 'Poké Balls' },
  'great-ball': { singular: 'Great Ball', plural: 'Great Balls' },
  'ultra-ball': { singular: 'Ultra Ball', plural: 'Ultra Balls' },
  'quick-ball': { singular: 'Quick Ball', plural: 'Quick Balls' },
  'dusk-ball': { singular: 'Dusk Ball', plural: 'Dusk Balls' },
  'premier-ball': { singular: 'Premier Ball', plural: 'Premier Balls' },
  'master-ball': { singular: 'Master Ball', plural: 'Master Balls' },
  'razz-berry': { singular: 'Razz Berry', plural: 'Razz Berries' },
  'nanab-berry': { singular: 'Nanab Berry', plural: 'Nanab Berries' },
  'pinap-berry': { singular: 'Pinap Berry', plural: 'Pinap Berries' },
  'golden-razz-berry': { singular: 'Golden Razz Berry', plural: 'Golden Razz Berries' },
  'silver-pinap-berry': { singular: 'Silver Pinap Berry', plural: 'Silver Pinap Berries' },
});

export function formatItemDropSegment(items = {}) {
  const parts = [];
  for (const [itemId, rawQty] of Object.entries(items || {})) {
    const qty = Math.max(0, Math.floor(Number(rawQty || 0)));
    if (qty <= 0) continue;
    const meta = ITEM_DISPLAY_LABELS[itemId] || {
      singular: itemId.replace(/-/g, ' '),
      plural: `${itemId.replace(/-/g, ' ')}s`,
    };
    parts.push(`+${qty} ${qty === 1 ? meta.singular : meta.plural}`);
  }
  return parts.join(' · ');
}

/**
 * Formats a crisp reward toast subtitle such as:
 * "+150 Coins · +2 Great Balls added to Trainer's Bag"
 */
export function formatRewardToastSubtitle({ coins = 0, xp = 0, items = null } = {}) {
  const segments = [];
  const safeCoins = Math.max(0, Math.round(Number(coins || 0)));
  const safeXp = Math.max(0, Math.round(Number(xp || 0)));
  const itemText = formatItemDropSegment(items);

  if (safeCoins > 0) segments.push(`+${safeCoins.toLocaleString()} Coins`);
  if (safeXp > 0) segments.push(`+${safeXp.toLocaleString()} XP`);
  if (itemText) segments.push(`${itemText} added to Trainer's Bag`);
  return segments.join(' · ');
}

/**
 * PokéGrid item + coin drops on puzzle victory / battle completion.
 */
export function computePokeGridCrossModeRewards({
  didWin = false,
  coinsEarned = 0,
  mode = 'daily',
  immaculate = false,
  correctAnswers = 0,
} = {}) {
  const coins = Math.max(0, Math.round(Number(coinsEarned || 0)));
  const items = {};
  if (didWin) {
    items['great-ball'] = mode === 'daily' || immaculate ? 2 : 1;
    if (mode === 'daily' || immaculate) {
      items['razz-berry'] = 2;
    }
  } else if (correctAnswers >= 5) {
    items['poke-ball'] = 2;
  }
  return {
    coins,
    items,
    title: didWin
      ? mode === 'daily'
        ? 'Daily PokéGrid Cleared!'
        : 'PokéGrid Victory!'
      : 'PokéGrid Match Complete',
  };
}

/**
 * PokéQuiz rewards (Blitz, Endless Streak, Live Speed Party) -> PokéCoins + Trainer's Bag drops.
 */
export function computePokeQuizCrossModeRewards({
  mode = 'blitz',
  correctCount = 0,
  totalRounds = 10,
  bestStreak = 0,
  wonParty = false,
} = {}) {
  const correct = Math.max(0, Math.floor(Number(correctCount || 0)));
  const rounds = Math.max(1, Math.floor(Number(totalRounds || 1)));
  const streak = Math.max(0, Math.floor(Number(bestStreak || 0)));

  if (correct <= 0) {
    return { coins: 0, items: {}, title: 'PokéQuiz Complete' };
  }

  let coins = 0;
  if (mode === 'endless') {
    coins = Math.min(250, correct * 12 + streak * 5);
  } else {
    coins = Math.min(180, Math.round((correct / rounds) * 150) + (wonParty ? 40 : 0));
  }

  const items = {};
  if (correct >= Math.ceil(rounds * 0.5) || streak >= 3 || wonParty) {
    items['great-ball'] = 2;
    if (streak >= 5 || wonParty) {
      items['razz-berry'] = 2;
    }
  } else if (correct >= 2) {
    items['razz-berry'] = 2;
  }

  return {
    coins,
    items,
    title: wonParty ? 'PokéQuiz Party Winner!' : 'PokéQuiz Rewards Claimed!',
  };
}

/**
 * PokéScale rewards (Solo / Pass-and-Play / Online) -> PokéCoins + Trainer's Bag drops.
 */
export function computePokeScaleCrossModeRewards({
  correctCount = 0,
  totalRounds = 1,
  isOnline = false,
} = {}) {
  const solved = Math.max(0, Math.floor(Number(correctCount || 0)));
  if (solved <= 0) {
    return { coins: 0, items: {}, title: 'Pokémon Scale Complete' };
  }

  const coins = Math.min(220, solved * 60 + (isOnline ? 30 : 0));
  const items = {
    'razz-berry': 2,
  };
  if (solved >= 2 || solved >= Math.max(1, Number(totalRounds || 1))) {
    items['great-ball'] = 2;
  }

  return {
    coins,
    items,
    title: 'Pokémon Scale Solved!',
  };
}

/**
 * Battle & Co-op PokéCoin payouts for PokéDraft, PokéRaid, Gauntlet, 3D Arena & PokéAuction.
 */
export function computeBattleCrossModeRewards({
  mode = 'pokedraft',
  didWin = false,
  isOnline = false,
  stageBonus = 0,
} = {}) {
  const modeMap = {
    pokedraft: { label: 'PokéDraft Battle', winCoins: 160, lossCoins: 50 },
    pokeauction: { label: 'PokéAuction Battle', winCoins: 180, lossCoins: 60 },
    pokeraid: { label: 'PokéRaid Co-op', winCoins: 240, lossCoins: 75 },
    gauntlet: { label: 'Gym Gauntlet', winCoins: 120, lossCoins: 45 },
    'arena-3d': { label: 'Arena 3D Battle', winCoins: 140, lossCoins: 45 },
  };
  const cfg = modeMap[mode] || modeMap.pokedraft;
  const coins =
    (didWin ? cfg.winCoins : cfg.lossCoins) +
    (isOnline && didWin ? 40 : 0) +
    Math.max(0, Math.floor(Number(stageBonus || 0)));

  const items = {};
  if (didWin && (mode === 'pokeraid' || mode === 'gauntlet')) {
    items['ultra-ball'] = mode === 'pokeraid' ? 2 : 1;
  }

  return {
    coins,
    items,
    title: didWin ? `${cfg.label} Victory!` : `${cfg.label} Complete`,
  };
}
