import { calculateVictoryDifficultyRating } from './victoryRating.js';

/**
 * Deterministically sort PokéAuction ownership rows so Host, Guest,
 * Replays, and Page Refreshes always build identical team orders.
 */
export function sortAuctionOwnerships(ownerships = []) {
  return [...(ownerships || [])].sort((a, b) => {
    const lotA = a?.lot_number != null ? Number(a.lot_number) : Number.MAX_SAFE_INTEGER;
    const lotB = b?.lot_number != null ? Number(b.lot_number) : Number.MAX_SAFE_INTEGER;
    if (lotA !== lotB) return lotA - lotB;

    const acqA = String(a?.acquired_at || '');
    const acqB = String(b?.acquired_at || '');
    if (acqA !== acqB) return acqA.localeCompare(acqB);

    return String(a?.id || '').localeCompare(String(b?.id || ''));
  });
}

function toSimEntry(ownership, idx, detailsMap) {
  const hydrated = detailsMap?.get(Number(ownership.pokemon_id));
  return {
    slot_number: idx + 1,
    pokemon_id: ownership.pokemon_id,
    pokemon: hydrated || ownership.pokemon,
  };
}

/**
 * Partition PokéAuction ownerships into deterministic Side A (Host) and Side B (Guest/CPU) teams.
 */
export function buildClassicBattleSides({
  ownerships = [],
  detailsMap = null,
  hostId = null,
  isCpuMatch = false,
}) {
  const sorted = sortAuctionOwnerships(ownerships);
  const sideARaw = sorted.filter((o) => !o.is_cpu && o.owner_id === hostId);
  const sideBRaw = isCpuMatch
    ? sorted.filter((o) => o.is_cpu)
    : sorted.filter((o) => !o.is_cpu && o.owner_id && o.owner_id !== hostId);

  return {
    sideAEntries: sideARaw.map((o, idx) => toSimEntry(o, idx, detailsMap)),
    sideBEntries: sideBRaw.map((o, idx) => toSimEntry(o, idx, detailsMap)),
  };
}

/**
 * Extract MVP & top damaging attack consistently from battleEngine's `finalReport` + `events`.
 */
export function extractClassicBattleHighlights(finalReport = null, events = []) {
  if (!finalReport) {
    return { mvpPokemon: null, mostDamagingMove: null };
  }

  const rawMvp = finalReport.highlights?.mvpPokemon || finalReport.mvpPokemon || null;
  const mvpPokemon = rawMvp
    ? {
        side: rawMvp.side,
        pokemonId: rawMvp.pokemonId,
        pokemonName: rawMvp.displayName || rawMvp.pokemonName || 'Champion MVP',
        displayName: rawMvp.displayName || rawMvp.pokemonName || 'Champion MVP',
        artworkUrl: rawMvp.artworkUrl || null,
        kos: Number(rawMvp.kos ?? 0),
        damageDealt: Number(rawMvp.damageDealt ?? 0),
      }
    : null;

  let topHit = null;
  for (const ev of events || []) {
    if (ev?.type === 'attack_hit' && Number(ev.damage || 0) > 0) {
      if (!topHit || Number(ev.damage) > Number(topHit.damage)) {
        topHit = {
          moveName: ev.moveName || 'Strike',
          pokemonName: ev.actorName || null,
          targetName: ev.targetName || null,
          damage: Number(ev.damage),
          side: ev.actorSide || null,
          isCrit: Boolean(ev.isCrit),
        };
      }
    }
  }

  const fallbackDealer = finalReport.highlights?.highestDamageDealer;
  const mostDamagingMove =
    topHit ||
    finalReport.mostDamagingMove ||
    (fallbackDealer
      ? {
          moveName: `${fallbackDealer.displayName} Total`,
          pokemonName: fallbackDealer.displayName,
          damage: Number(fallbackDealer.damageDealt ?? 0),
          side: fallbackDealer.side,
        }
      : null);

  return { mvpPokemon, mostDamagingMove };
}

export function buildClassicCompletionPayload(finalReport, events = []) {
  const { mvpPokemon, mostDamagingMove } = extractClassicBattleHighlights(finalReport, events);
  return {
    winnerSide: finalReport.winnerSide,
    winnerName: finalReport.winnerName,
    teamASurviving: finalReport.teamA?.survivingCount ?? 0,
    teamBSurviving: finalReport.teamB?.survivingCount ?? 0,
    totalTurns: finalReport.totalTurns ?? 0,
    mvpPokemon,
    mostDamagingMove,
    teamAStats: finalReport.teamA || null,
    teamBStats: finalReport.teamB || null,
  };
}

export function resolveClassicBattleViewResult({
  session = null,
  finalReport = null,
  events = [],
  isHost = true,
  fallbackSideAMax = 3,
  fallbackSideBMax = 3,
}) {
  const savedRep = session?.classic_battle_report || {};
  const repA = finalReport?.teamA || savedRep.teamAStats || {};
  const repB = finalReport?.teamB || savedRep.teamBStats || {};
  const winnerSide = savedRep.winnerSide || finalReport?.winnerSide || 'A';
  const mySideKey = isHost ? 'A' : 'B';
  const didWin = winnerSide === mySideKey;

  const myScore = isHost
    ? savedRep.teamASurviving ?? repA.survivingCount ?? session?.team_a_score ?? 0
    : savedRep.teamBSurviving ?? repB.survivingCount ?? session?.team_b_score ?? 0;
  const oppScore = isHost
    ? savedRep.teamBSurviving ?? repB.survivingCount ?? session?.team_b_score ?? 0
    : savedRep.teamASurviving ?? repA.survivingCount ?? session?.team_a_score ?? 0;

  const myRoster = isHost ? repA.roster || [] : repB.roster || [];
  const oppRoster = isHost ? repB.roster || [] : repA.roster || [];
  const liveHighlights = extractClassicBattleHighlights(finalReport, events);

  const mvp = liveHighlights.mvpPokemon || savedRep.mvpPokemon || null;
  const topMove = liveHighlights.mostDamagingMove || savedRep.mostDamagingMove || null;
  const totalTurns = finalReport?.totalTurns ?? savedRep.totalTurns ?? 0;

  const rating = calculateVictoryDifficultyRating({
    isDefeat: !didWin,
    winnerSlots: didWin ? myRoster : oppRoster,
    loserSlots: didWin ? oppRoster : myRoster,
    winnerScore: Number(didWin ? myScore : oppScore),
    loserScore: Number(didWin ? oppScore : myScore),
    totalRounds: totalTurns || Math.max(fallbackSideAMax, fallbackSideBMax),
  });

  return {
    winnerSide,
    didWin,
    myScore,
    oppScore,
    myRoster,
    oppRoster,
    mvp,
    topMove,
    totalTurns,
    rating,
  };
}
