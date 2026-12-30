import {
  LOCAL_PLAYER_IDENTITIES,
  buildRoundRobinPairings,
  normalizeRevealedPokemon,
} from './localDraftEngine.js';
import { DEFAULT_SELECTION_FILTERS } from './pokemonSelectionFilters.js';

export const LOCAL_AUCTION_STORAGE_KEY = 'pokeauction_local_session_v1';

export const LOCAL_AUCTION_PLAYER_COUNTS = [2, 3, 4];
export const LOCAL_AUCTION_TEAM_SIZES = [2, 3, 4, 5, 6];
export const LOCAL_AUCTION_STARTING_COINS = [3000, 5000, 8000, 10000];
export const LOCAL_AUCTION_MIN_BIDS = [0, 50, 100, 200, 500];
export const LOCAL_AUCTION_INCREMENTS = [10, 25, 50, 100];
export const LOCAL_AUCTION_TIMERS = [10, 15, 20, 30, 45, 60];

export const DEFAULT_LOCAL_AUCTION_SETTINGS = {
  playerCount: 2,
  startingBalance: 5000,
  teamSize: 3,
  auctionCount: 10,
  lotDurationSeconds: 20,
  minStartingBid: 100,
  minBidIncrement: 50,
  hiddenStatMode: false,
  rebidTies: true,
  poolPresetKey: 'all',
  filters: DEFAULT_SELECTION_FILTERS,
};

export function buildDefaultLocalAuctionPlayers(count = 2, existingNames = []) {
  const safeCount = Math.max(2, Math.min(4, Number(count) || 2));
  return LOCAL_PLAYER_IDENTITIES.slice(0, safeCount).map((identity, idx) => {
    const customName = existingNames[idx];
    const fallbackName = `Player ${idx + 1}`;
    const trimmed = typeof customName === 'string' ? customName.trim().slice(0, 24) : '';
    return {
      ...identity,
      slotOrder: idx + 1,
      name: trimmed || fallbackName,
    };
  });
}

export function calculateMinimumLocalAuctionPool(playerCount = 2, teamSize = 3) {
  return Math.max(2, Number(playerCount) || 2) * Math.max(1, Number(teamSize) || 3);
}

export function validateLocalAuctionSettings(settings = {}, eligiblePoolCount = null) {
  const errors = [];
  const playerCount = Number(settings.playerCount ?? 2);
  const teamSize = Number(settings.teamSize ?? 3);
  const auctionCount = Number(settings.auctionCount ?? 10);
  const startingBalance = Number(settings.startingBalance ?? 5000);
  const lotDurationSeconds = Number(settings.lotDurationSeconds ?? 20);
  const minStartingBid = Number(settings.minStartingBid ?? 100);
  const minBidIncrement = Number(settings.minBidIncrement ?? 50);
  const requiredMinLots = calculateMinimumLocalAuctionPool(playerCount, teamSize);

  if (!Number.isInteger(playerCount) || playerCount < 2 || playerCount > 4) {
    errors.push('Local PokéAuction supports 2, 3, or 4 human players on this device.');
  }
  if (!Number.isInteger(teamSize) || teamSize < 1 || teamSize > 15) {
    errors.push('Max Pokémon per player must be between 1 and 15.');
  }
  if (!Number.isInteger(auctionCount) || auctionCount < requiredMinLots || auctionCount > 60) {
    errors.push(
      `Total auction lots must be between ${requiredMinLots} (${playerCount} × ${teamSize}) and 60.`
    );
  }
  if (!Number.isInteger(minStartingBid) || minStartingBid < 0 || minStartingBid > 20000) {
    errors.push('Minimum starting bid must be between 0 and 20,000 coins.');
  }
  if (!Number.isInteger(minBidIncrement) || minBidIncrement < 1 || minBidIncrement > 5000) {
    errors.push('Minimum bid increment must be between 1 and 5,000 coins.');
  }
  const minRequiredBudget = Math.max(200, teamSize * Math.max(50, minStartingBid));
  if (!Number.isInteger(startingBalance) || startingBalance < minRequiredBudget || startingBalance > 100000) {
    errors.push(
      `Starting bidding balance must be between ${minRequiredBudget.toLocaleString()} and 100,000 coins.`
    );
  } else if (minStartingBid > startingBalance) {
    errors.push('Minimum starting bid cannot exceed starting balance.');
  }
  if (!Number.isInteger(lotDurationSeconds) || lotDurationSeconds < 5 || lotDurationSeconds > 180) {
    errors.push('Bid countdown timer must be between 5 and 180 seconds.');
  }
  if (typeof eligiblePoolCount === 'number' && Number.isInteger(auctionCount) && eligiblePoolCount < auctionCount) {
    errors.push(
      `Selected filter pool only has ${eligiblePoolCount} Pokémon (need at least ${auctionCount} lots).`
    );
  }

  return { valid: errors.length === 0, errors };
}

function getEligibleBiddersForLot(players = [], teamsByPlayer = {}, teamSize = 3, rotationOffset = 0) {
  const n = players.length;
  if (n === 0) return [];
  const ordered = [];
  for (let i = 0; i < n; i++) {
    const p = players[(i + rotationOffset) % n];
    if ((teamsByPlayer[p.id] || []).length < teamSize) {
      ordered.push(p.id);
    }
  }
  return ordered;
}

export function createLocalAuctionSession({
  players,
  startingBalance = 5000,
  teamSize = 3,
  auctionCount = 10,
  lotDurationSeconds = 20,
  minStartingBid = 100,
  minBidIncrement = 50,
  hiddenStatMode = false,
  rebidTies = true,
  poolPresetKey = 'all',
  filters = DEFAULT_SELECTION_FILTERS,
  shuffledPoolIds = [],
  eligibleTotalCount = null,
  initialLotPokemon = null,
}) {
  const normalizedPlayers = buildDefaultLocalAuctionPlayers(
    players?.length || 2,
    (players || []).map((p) => p.name)
  ).map((base, idx) => ({
    ...base,
    id: players?.[idx]?.id || base.id,
  }));

  const safeBalance = Math.max(100, Math.floor(Number(startingBalance) || 5000));
  const safeTeamSize = Math.max(1, Math.min(15, Math.floor(Number(teamSize) || 3)));
  const minLots = calculateMinimumLocalAuctionPool(normalizedPlayers.length, safeTeamSize);
  const safeAuctionCount = Math.max(minLots, Math.min(60, Math.floor(Number(auctionCount) || minLots)));
  const safeTimer = Math.max(5, Math.min(180, Math.floor(Number(lotDurationSeconds) || 20)));
  const safeMinBid = Math.max(0, Math.min(safeBalance, Math.floor(Number(minStartingBid) || 0)));
  const safeIncrement = Math.max(1, Math.min(5000, Math.floor(Number(minBidIncrement) || 50)));

  const uniqueDeckIds = Array.from(
    new Set((shuffledPoolIds || []).map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0))
  );

  const walletsByPlayer = {};
  const teamsByPlayer = {};
  for (const p of normalizedPlayers) {
    walletsByPlayer[p.id] = {
      playerId: p.id,
      startingBalance: safeBalance,
      availableBalance: safeBalance,
      spentBalance: 0,
      bidsPlaced: 0,
      wonLots: 0,
      passedLots: 0,
    };
    teamsByPlayer[p.id] = [];
  }

  const eligibleBidderIds = normalizedPlayers.map((p) => p.id);
  const firstPokemon = initialLotPokemon ? normalizeRevealedPokemon(initialLotPokemon) : null;
  const usedIds = firstPokemon ? [firstPokemon.id] : uniqueDeckIds[0] ? [uniqueDeckIds[0]] : [];

  return {
    id: `local-auc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    mode: 'one-device-auction',
    phase: 'bidding', // 'bidding' | 'lot_result' | 'auction_complete' | 'auction_incomplete'
    createdAt: Date.now(),
    playerCount: normalizedPlayers.length,
    players: normalizedPlayers,
    startingBalance: safeBalance,
    teamSize: safeTeamSize,
    auctionCount: safeAuctionCount,
    lotDurationSeconds: safeTimer,
    minStartingBid: safeMinBid,
    minBidIncrement: safeIncrement,
    hiddenStatMode: Boolean(hiddenStatMode),
    rebidTies: Boolean(rebidTies),
    poolPresetKey,
    filters: {
      ...DEFAULT_SELECTION_FILTERS,
      ...(filters || {}),
    },
    deckIds: uniqueDeckIds,
    deckCursor: usedIds.length,
    usedPokemonIds: usedIds,
    eligibleTotalCount: eligibleTotalCount ?? uniqueDeckIds.length,
    acquiredPokemonIds: [],
    walletsByPlayer,
    teamsByPlayer,
    lotHistory: [],
    lastSettledLot: null,
    handoffConfirmed: false,
    lotTurnOffset: 0,
    currentLot: {
      id: 'lot-1',
      lotNumber: 1,
      status: 'open',
      rebidRound: 0,
      tieAmount: null,
      pokemonId: firstPokemon?.id || uniqueDeckIds[0] || null,
      pokemon: firstPokemon,
      eligibleBidderIds,
      activeBidderId: eligibleBidderIds[0] || null,
      bidsByPlayer: {},
    },
  };
}

export function getRequiredBidForSession(session) {
  if (!session?.currentLot) return 0;
  if ((session.currentLot.rebidRound || 0) > 0 && session.currentLot.tieAmount != null) {
    return Number(session.currentLot.tieAmount) + Number(session.minBidIncrement || 1);
  }
  return Number(session.minStartingBid ?? 0);
}

export function getAuctionMinimumAllowedBid(session, playerId) {
  const wallet = session?.walletsByPlayer?.[playerId];
  const minRequired = getRequiredBidForSession(session);
  return {
    minRequired,
    availableBalance: Number(wallet?.availableBalance ?? 0),
    canAffordMin: Number(wallet?.availableBalance ?? 0) >= minRequired,
  };
}

export function validateLocalAuctionBid(session, playerId, rawAmount, { isPass = false } = {}) {
  if (!session || session.phase !== 'bidding' || !session.currentLot) {
    return { valid: false, reason: 'No active auction lot is open for bidding.' };
  }
  if (!session.handoffConfirmed) {
    return { valid: false, reason: 'Hand the device to the active player and tap Ready to Bid first.' };
  }
  if (session.currentLot.activeBidderId !== playerId) {
    return { valid: false, reason: 'It is not this player’s turn to bid.' };
  }
  const team = session.teamsByPlayer?.[playerId] || [];
  if (team.length >= session.teamSize) {
    return { valid: false, reason: 'Your team is already full and cannot bid on more Pokémon.' };
  }
  if (session.currentLot.bidsByPlayer?.[playerId]) {
    return { valid: false, reason: 'Bid already locked for this round.' };
  }

  if (isPass) {
    return { valid: true, amount: 0, isPass: true };
  }

  const wallet = session.walletsByPlayer?.[playerId];
  const available = Number(wallet?.availableBalance ?? 0);
  const parsed = Number(rawAmount);
  if (!Number.isFinite(parsed) || !Number.isInteger(parsed)) {
    return { valid: false, reason: 'Enter a whole number bid amount.' };
  }
  if (parsed < 0) {
    return { valid: false, reason: 'Bid amount cannot be negative.' };
  }

  const minRequired = getRequiredBidForSession(session);
  if (parsed > available) {
    return {
      valid: false,
      reason: `Bid (${parsed.toLocaleString()}) exceeds your available balance (${available.toLocaleString()}).`,
    };
  }
  if (parsed < minRequired) {
    return {
      valid: false,
      reason: `Minimum valid bid for this round is ${minRequired.toLocaleString()} coins (or Pass).`,
    };
  }

  return { valid: true, amount: parsed, isPass: false };
}

export function confirmLocalAuctionHandoff(session, lotPokemonRaw = null) {
  if (!session || session.phase !== 'bidding' || !session.currentLot) {
    throw new Error('No active auction lot waiting for handoff.');
  }
  let lot = session.currentLot;
  if (!lot.pokemon && lotPokemonRaw) {
    const normalized = normalizeRevealedPokemon(lotPokemonRaw);
    lot = {
      ...lot,
      pokemonId: normalized?.id || lot.pokemonId,
      pokemon: normalized,
    };
  }
  return {
    ...session,
    handoffConfirmed: true,
    currentLot: lot,
  };
}

export function attachPokemonToCurrentLocalLot(session, pokemonRaw) {
  if (!session || !session.currentLot || !pokemonRaw) return session;
  const normalized = normalizeRevealedPokemon(pokemonRaw);
  if (!normalized?.id) return session;
  return {
    ...session,
    currentLot: {
      ...session.currentLot,
      pokemonId: normalized.id,
      pokemon: normalized,
    },
  };
}

export function settleCurrentLocalAuctionLot(session) {
  if (!session || !session.currentLot) {
    throw new Error('Cannot settle missing auction lot.');
  }
  const lot = session.currentLot;
  if (lot.status !== 'open') {
    return session;
  }

  const minRequired = getRequiredBidForSession(session);
  const nextWallets = { ...session.walletsByPlayer };
  const nextTeams = { ...session.teamsByPlayer };
  const alreadyAcquired = new Set(session.acquiredPokemonIds || []);
  const lotPokemonId = Number(lot.pokemonId || lot.pokemon?.id || 0);

  if (lotPokemonId > 0 && alreadyAcquired.has(lotPokemonId)) {
    const unsoldResult = {
      id: lot.id,
      lotNumber: lot.lotNumber,
      rebidRound: lot.rebidRound || 0,
      status: 'unsold',
      tieResolution: 'duplicate_guard',
      pokemonId: lotPokemonId,
      pokemon: lot.pokemon,
      winnerId: null,
      winnerName: null,
      winningBid: 0,
      revealedBids: lot.eligibleBidderIds.map((pid) => ({
        playerId: pid,
        playerName: session.players.find((p) => p.id === pid)?.name || 'Player',
        ...(lot.bidsByPlayer?.[pid] || { amount: 0, passed: true, timedOut: false }),
      })),
    };
    return {
      ...session,
      phase: 'lot_result',
      handoffConfirmed: false,
      lastSettledLot: unsoldResult,
      lotHistory: [unsoldResult, ...(session.lotHistory || [])],
      currentLot: { ...lot, status: 'unsold' },
    };
  }

  const validBids = [];
  for (const pid of lot.eligibleBidderIds || []) {
    const entry = lot.bidsByPlayer?.[pid];
    const wallet = nextWallets[pid];
    const roster = nextTeams[pid] || [];
    if (
      entry &&
      !entry.passed &&
      wallet &&
      roster.length < session.teamSize &&
      Number(entry.amount) >= minRequired &&
      Number(entry.amount) <= Number(wallet.availableBalance)
    ) {
      validBids.push({
        playerId: pid,
        amount: Number(entry.amount),
      });
    }
  }

  const buildRevealedBids = () =>
    (lot.eligibleBidderIds || []).map((pid) => {
      const p = session.players.find((pl) => pl.id === pid);
      const entry = lot.bidsByPlayer?.[pid] || { amount: 0, passed: true, timedOut: false };
      return {
        playerId: pid,
        playerName: p?.name || 'Player',
        badgeClass: p?.badgeClass || '',
        amount: Number(entry.amount || 0),
        passed: Boolean(entry.passed),
        timedOut: Boolean(entry.timedOut),
      };
    });

  if (validBids.length === 0) {
    const settled = {
      id: lot.id,
      lotNumber: lot.lotNumber,
      rebidRound: lot.rebidRound || 0,
      status: 'unsold',
      tieResolution: 'no_bids',
      pokemonId: lotPokemonId,
      pokemon: lot.pokemon,
      winnerId: null,
      winnerName: null,
      winningBid: 0,
      revealedBids: buildRevealedBids(),
    };
    return {
      ...session,
      phase: 'lot_result',
      handoffConfirmed: false,
      lastSettledLot: settled,
      lotHistory: [settled, ...(session.lotHistory || [])],
      currentLot: { ...lot, status: 'unsold' },
    };
  }

  const highestBid = Math.max(...validBids.map((b) => b.amount));
  const topBidders = validBids.filter((b) => b.amount === highestBid);

  // Exact tie for highest bid
  if (topBidders.length > 1) {
    const nextTieMin = highestBid + Number(session.minBidIncrement || 1);
    const affordableTiedIds = topBidders
      .map((b) => b.playerId)
      .filter((pid) => Number(nextWallets[pid]?.availableBalance ?? 0) >= nextTieMin);

    if (session.rebidTies && affordableTiedIds.length >= 2) {
      return {
        ...session,
        phase: 'bidding',
        handoffConfirmed: false,
        currentLot: {
          ...lot,
          rebidRound: (lot.rebidRound || 0) + 1,
          tieAmount: highestBid,
          eligibleBidderIds: affordableTiedIds,
          activeBidderId: affordableTiedIds[0],
          bidsByPlayer: {},
        },
      };
    }

    const tiedResult = {
      id: lot.id,
      lotNumber: lot.lotNumber,
      rebidRound: lot.rebidRound || 0,
      status: 'unsold',
      tieResolution: session.rebidTies ? 'tie_unaffordable' : 'skipped_tie',
      tieAmount: highestBid,
      pokemonId: lotPokemonId,
      pokemon: lot.pokemon,
      winnerId: null,
      winnerName: null,
      winningBid: 0,
      revealedBids: buildRevealedBids(),
    };
    return {
      ...session,
      phase: 'lot_result',
      handoffConfirmed: false,
      lastSettledLot: tiedResult,
      lotHistory: [tiedResult, ...(session.lotHistory || [])],
      currentLot: { ...lot, status: 'unsold' },
    };
  }

  // Unique highest bidder wins the Pokémon
  const winnerBid = topBidders[0];
  const winnerPlayer = session.players.find((p) => p.id === winnerBid.playerId);
  const prevWallet = nextWallets[winnerBid.playerId];
  const paid = Math.min(prevWallet.availableBalance, winnerBid.amount);
  const prevRoster = nextTeams[winnerBid.playerId] || [];

  nextWallets[winnerBid.playerId] = {
    ...prevWallet,
    availableBalance: Math.max(0, prevWallet.availableBalance - paid),
    spentBalance: prevWallet.spentBalance + paid,
    wonLots: (prevWallet.wonLots || 0) + 1,
  };

  const ownership = {
    id: `local-own-${lot.lotNumber}-${lotPokemonId}-${winnerBid.playerId}`,
    slot_number: prevRoster.length + 1,
    lot_number: lot.lotNumber,
    pokemon_id: lotPokemonId,
    owner_id: winnerBid.playerId,
    owner_name: winnerPlayer?.name || 'Winner',
    purchase_price: paid,
    pokemon: lot.pokemon,
  };

  nextTeams[winnerBid.playerId] = [...prevRoster, ownership];
  if (lotPokemonId > 0) alreadyAcquired.add(lotPokemonId);

  const soldResult = {
    id: lot.id,
    lotNumber: lot.lotNumber,
    rebidRound: lot.rebidRound || 0,
    status: 'sold',
    tieResolution: null,
    pokemonId: lotPokemonId,
    pokemon: lot.pokemon,
    winnerId: winnerBid.playerId,
    winnerName: winnerPlayer?.name || 'Winner',
    winningBid: paid,
    revealedBids: buildRevealedBids(),
  };

  return {
    ...session,
    phase: 'lot_result',
    handoffConfirmed: false,
    walletsByPlayer: nextWallets,
    teamsByPlayer: nextTeams,
    acquiredPokemonIds: Array.from(alreadyAcquired),
    lastSettledLot: soldResult,
    lotHistory: [soldResult, ...(session.lotHistory || [])],
    currentLot: { ...lot, status: 'sold' },
  };
}

export function submitLocalAuctionBid(
  session,
  { playerId, amount = 0, isPass = false, timedOut = false }
) {
  const check = validateLocalAuctionBid(session, playerId, amount, { isPass });
  if (!check.valid) {
    throw new Error(check.reason);
  }

  const lot = session.currentLot;
  const wallet = session.walletsByPlayer[playerId];
  const nextWallet = {
    ...wallet,
    bidsPlaced: wallet.bidsPlaced + (check.isPass ? 0 : 1),
    passedLots: wallet.passedLots + (check.isPass ? 1 : 0),
  };

  const nextBidsByPlayer = {
    ...(lot.bidsByPlayer || {}),
    [playerId]: {
      amount: check.amount,
      passed: check.isPass,
      timedOut: Boolean(timedOut),
      submittedAt: Date.now(),
    },
  };

  const nextSession = {
    ...session,
    handoffConfirmed: false, // Always hide sensitive controls before next handoff
    walletsByPlayer: {
      ...session.walletsByPlayer,
      [playerId]: nextWallet,
    },
    currentLot: {
      ...lot,
      bidsByPlayer: nextBidsByPlayer,
    },
  };

  // Find next eligible bidder who hasn't submitted in this lot round
  const remaining = (lot.eligibleBidderIds || []).filter((pid) => !nextBidsByPlayer[pid]);
  if (remaining.length > 0) {
    return {
      ...nextSession,
      currentLot: {
        ...nextSession.currentLot,
        activeBidderId: remaining[0],
      },
    };
  }

  return settleCurrentLocalAuctionLot(nextSession);
}

export function handleLocalBidderTimeout(session) {
  if (!session || session.phase !== 'bidding' || !session.currentLot?.activeBidderId) {
    return session;
  }
  const activeId = session.currentLot.activeBidderId;
  // Auto-confirm handoff internally only for timeout pass recording, then re-lock handoff
  const readySession = session.handoffConfirmed ? session : { ...session, handoffConfirmed: true };
  return submitLocalAuctionBid(readySession, {
    playerId: activeId,
    amount: 0,
    isPass: true,
    timedOut: true,
  });
}

export function getNextLocalAuctionPokemonId(session) {
  if (!session?.deckIds?.length) return null;
  const used = new Set(session.usedPokemonIds || []);
  for (let i = session.deckCursor || 0; i < session.deckIds.length; i++) {
    const candidate = Number(session.deckIds[i]);
    if (candidate > 0 && !used.has(candidate)) {
      return candidate;
    }
  }
  return null;
}

export function advanceAfterLocalLotResult(session, nextPokemonRaw = null) {
  if (!session || session.phase !== 'lot_result') {
    return session;
  }

  const allTeamsFull = session.players.every(
    (p) => (session.teamsByPlayer?.[p.id] || []).length >= session.teamSize
  );
  const currentLotNumber = Number(session.currentLot?.lotNumber || 1);
  const lotsExhausted = currentLotNumber >= Number(session.auctionCount || 1);

  const nextCandidateId = nextPokemonRaw?.id
    ? Number(nextPokemonRaw.id)
    : getNextLocalAuctionPokemonId(session);

  if (allTeamsFull || lotsExhausted || !nextCandidateId) {
    const readyPlayers = session.players.filter(
      (p) => (session.teamsByPlayer?.[p.id] || []).length > 0
    );
    return {
      ...session,
      phase: readyPlayers.length >= 2 ? 'auction_complete' : 'auction_incomplete',
      handoffConfirmed: false,
      lastSettledLot: null,
      currentLot: null,
    };
  }

  const nextLotNumber = currentLotNumber + 1;
  const nextTurnOffset = (Number(session.lotTurnOffset || 0) + 1) % session.players.length;
  const eligibleBidderIds = getEligibleBiddersForLot(
    session.players,
    session.teamsByPlayer,
    session.teamSize,
    nextTurnOffset
  );

  const anyCanAfford = eligibleBidderIds.some(
    (pid) => Number(session.walletsByPlayer?.[pid]?.availableBalance ?? 0) >= Number(session.minStartingBid ?? 0)
  );

  if (eligibleBidderIds.length === 0 || !anyCanAfford) {
    const readyPlayers = session.players.filter(
      (p) => (session.teamsByPlayer?.[p.id] || []).length > 0
    );
    return {
      ...session,
      phase: readyPlayers.length >= 2 ? 'auction_complete' : 'auction_incomplete',
      handoffConfirmed: false,
      lastSettledLot: null,
      currentLot: null,
    };
  }

  const normalizedNext = nextPokemonRaw ? normalizeRevealedPokemon(nextPokemonRaw) : null;
  const nextUsed = Array.from(new Set([...(session.usedPokemonIds || []), nextCandidateId]));
  const nextCursor = Math.max(
    session.deckCursor || 0,
    (session.deckIds || []).indexOf(nextCandidateId) + 1
  );

  return {
    ...session,
    phase: 'bidding',
    handoffConfirmed: false,
    lastSettledLot: null,
    lotTurnOffset: nextTurnOffset,
    deckCursor: nextCursor,
    usedPokemonIds: nextUsed,
    currentLot: {
      id: `lot-${nextLotNumber}`,
      lotNumber: nextLotNumber,
      status: 'open',
      rebidRound: 0,
      tieAmount: null,
      pokemonId: normalizedNext?.id || nextCandidateId,
      pokemon: normalizedNext,
      eligibleBidderIds,
      activeBidderId: eligibleBidderIds[0],
      bidsByPlayer: {},
    },
  };
}

export function getLocalAuctionBattleReadiness(session) {
  if (!session) return { readyPlayers: [], partialPlayers: [], canBattle: false, allFull: false };
  const readyPlayers = session.players.filter(
    (p) => (session.teamsByPlayer?.[p.id] || []).length > 0
  );
  const partialPlayers = session.players.filter(
    (p) => (session.teamsByPlayer?.[p.id] || []).length < session.teamSize
  );
  const allFull = partialPlayers.length === 0;
  return {
    readyPlayers,
    partialPlayers,
    allFull,
    canBattle: readyPlayers.length >= 2,
    pairings: buildRoundRobinPairings(readyPlayers),
  };
}

export function createRematchLocalAuctionSession(previousSession, initialLotPokemon = null) {
  if (!previousSession) return null;
  const reshuffled = (previousSession.deckIds || []).slice();
  for (let i = reshuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = reshuffled[i];
    reshuffled[i] = reshuffled[j];
    reshuffled[j] = tmp;
  }

  return createLocalAuctionSession({
    players: previousSession.players,
    startingBalance: previousSession.startingBalance,
    teamSize: previousSession.teamSize,
    auctionCount: previousSession.auctionCount,
    lotDurationSeconds: previousSession.lotDurationSeconds,
    minStartingBid: previousSession.minStartingBid,
    minBidIncrement: previousSession.minBidIncrement,
    hiddenStatMode: previousSession.hiddenStatMode,
    rebidTies: previousSession.rebidTies,
    poolPresetKey: previousSession.poolPresetKey,
    filters: previousSession.filters,
    shuffledPoolIds: reshuffled,
    eligibleTotalCount: previousSession.eligibleTotalCount,
    initialLotPokemon,
  });
}

export function saveLocalAuctionState(state) {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    if (!state) {
      window.localStorage.removeItem(LOCAL_AUCTION_STORAGE_KEY);
    } else {
      window.localStorage.setItem(LOCAL_AUCTION_STORAGE_KEY, JSON.stringify(state));
    }
  } catch {
    // Ignore storage quota/access errors cleanly
  }
}

export function loadLocalAuctionState() {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(LOCAL_AUCTION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      !parsed ||
      parsed.mode !== 'one-device-auction' ||
      !Array.isArray(parsed.players) ||
      !parsed.walletsByPlayer ||
      !parsed.teamsByPlayer
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearLocalAuctionState() {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(LOCAL_AUCTION_STORAGE_KEY);
  } catch {
    // Ignore storage errors cleanly
  }
}

export function getSavedLocalAuctionSummary() {
  const saved = loadLocalAuctionState();
  if (!saved) return null;
  const currentLotNumber = Number(
    saved.currentLot?.lotNumber || saved.lastSettledLot?.lotNumber || saved.lotHistory?.length || 1
  );
  return {
    id: saved.id,
    phase: saved.phase,
    players: saved.players,
    lotNumber: currentLotNumber,
    auctionCount: saved.auctionCount,
    acquiredCount: saved.acquiredPokemonIds?.length || 0,
  };
}
