/**
 * Authoritative PokéAuction 3-Mode Battle State Isolation Helpers
 * Keeps 'arena', 'classic', 'autobattle' (and legacy 'points') sessions, scores, and results
 * completely independent inside the same auction room.
 */

export function computePointsScoreFromRounds(battleRounds = []) {
  let scoreA = 0;
  let scoreB = 0;
  for (const r of battleRounds || []) {
    if (r?.status !== 'resolved') continue;
    if (r.winner_side === 'A') scoreA += 1;
    else if (r.winner_side === 'B') scoreB += 1;
  }
  return { scoreA, scoreB };
}

function deriveViewerOutcome({
  status,
  winnerSide = null,
  winnerPlayerId = null,
  winnerIsCpu = false,
  teamAScore = 0,
  teamBScore = 0,
  currentUserId = null,
  hostId = null,
}) {
  if (status !== 'completed') {
    return { didWin: null, isDraw: false };
  }

  if (winnerSide === 'tie') {
    return { didWin: false, isDraw: true };
  }

  const isHost = Boolean(currentUserId && hostId && currentUserId === hostId);

  if (winnerIsCpu) {
    return { didWin: !isHost ? false : false, isDraw: false };
  }

  if (winnerPlayerId && currentUserId) {
    return { didWin: winnerPlayerId === currentUserId, isDraw: false };
  }

  if (winnerSide === 'A' || winnerSide === 'B') {
    return {
      didWin: (isHost && winnerSide === 'A') || (!isHost && winnerSide === 'B'),
      isDraw: false,
    };
  }

  if (teamAScore === teamBScore) {
    return { didWin: false, isDraw: true };
  }

  const aWon = teamAScore > teamBScore;
  return { didWin: isHost ? aWon : !aWon, isDraw: false };
}

function normalizeServerModeRow(row, { currentUserId = null, hostId = null } = {}) {
  if (!row) return null;
  const status = row.status === 'completed' || row.phase === 'results' ? 'completed' : 'active';
  const phase = status === 'completed' ? 'results' : 'battle';
  const teamAScore = Number(row.team_a_score ?? 0);
  const teamBScore = Number(row.team_b_score ?? 0);
  const winnerSide = row.winner_side || null;
  const winnerPlayerId = row.winner_player_id || null;
  const winnerIsCpu = Boolean(row.winner_is_cpu);

  const outcome = deriveViewerOutcome({
    status,
    winnerSide,
    winnerPlayerId,
    winnerIsCpu,
    teamAScore,
    teamBScore,
    currentUserId,
    hostId,
  });

  return {
    battleMode: row.battle_mode,
    status,
    phase,
    teamAScore,
    teamBScore,
    winnerSide,
    winnerPlayerId,
    winnerIsCpu,
    resultReport: row.result_report || null,
    battleMatchId: row.battle_match_id || null,
    startedAt: row.started_at || null,
    completedAt: row.completed_at || null,
    ...outcome,
  };
}

/**
 * Resolve isolated per-mode state objects ({ arena, classic, autobattle, points }) without ever
 * leaking one mode's completion status, winner, defeat, or score into the other modes.
 */
export function resolveAuctionModeSessions({
  session = null,
  modeSessionsMap = null,
  battleRounds = [],
  currentUserId = null,
  hostId = null,
} = {}) {
  const result = {
    arena: null,
    classic: null,
    autobattle: null,
    points: null,
  };

  if (modeSessionsMap && typeof modeSessionsMap === 'object') {
    for (const modeKey of ['arena', 'classic', 'autobattle', 'points']) {
      if (modeSessionsMap[modeKey]) {
        result[modeKey] = normalizeServerModeRow(modeSessionsMap[modeKey], {
          currentUserId,
          hostId,
        });
      }
    }
  }

  // Safe backwards-compatible fallback ONLY for whichever mode explicitly owns session columns
  const legacyMode = session?.selected_battle_mode;
  const legacyActiveOrDone =
    session && (session.phase === 'battle' || session.phase === 'results');

  if (
    legacyActiveOrDone &&
    legacyMode &&
    ['arena', 'classic', 'autobattle', 'points'].includes(legacyMode)
  ) {
    if (!result[legacyMode]) {
      const isCompleted = session.phase === 'results' || session.status === 'completed';
      const fallbackScores =
        legacyMode === 'points'
          ? computePointsScoreFromRounds(battleRounds)
          : {
              scoreA: Number(session.team_a_score ?? 0),
              scoreB: Number(session.team_b_score ?? 0),
            };
      result[legacyMode] = normalizeServerModeRow(
        {
          battle_mode: legacyMode,
          status: isCompleted ? 'completed' : 'active',
          phase: isCompleted ? 'results' : 'battle',
          team_a_score: fallbackScores.scoreA,
          team_b_score: fallbackScores.scoreB,
          winner_player_id: isCompleted ? session.winner_player_id : null,
          winner_is_cpu: isCompleted ? Boolean(session.winner_is_cpu) : false,
          result_report: legacyMode === 'classic' ? session.classic_battle_report : null,
          started_at: session.started_at,
          completed_at: isCompleted ? session.ended_at : null,
        },
        { currentUserId, hostId }
      );
    }
  }

  // Ensure Points Battle rounds also surface Points state if rounds exist
  if (!result.points && Array.isArray(battleRounds) && battleRounds.length > 0) {
    const pts = computePointsScoreFromRounds(battleRounds);
    result.points = {
      battleMode: 'points',
      status: 'active',
      phase: 'battle',
      teamAScore: pts.scoreA,
      teamBScore: pts.scoreB,
      winnerSide: null,
      winnerPlayerId: null,
      winnerIsCpu: false,
      resultReport: null,
      battleMatchId: null,
      didWin: null,
      isDraw: false,
    };
  }

  return result;
}
