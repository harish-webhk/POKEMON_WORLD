import { useEffect, useMemo, useRef, useState } from 'react';
import { Home, Loader2, RotateCcw, ShieldAlert, Share2, Trophy } from 'lucide-react';
import { playSound } from '../../services/soundManager.js';
import { useProgression } from '../../hooks/useProgression.jsx';
import { extractDistinctTeamTypes } from '../../progression/xpEngine.js';
import PokemonImage from '../PokemonImage.jsx';
import VictoryCelebration from '../VictoryCelebration.jsx';
import {
  computePointsBattleScoreDifference,
  extractRoundSideSnapshot,
  formatBattleScore,
  formatCoins,
  getAuctionBattleCategory,
} from '../../utils/auctionConfig.js';
import { computePointsScoreFromRounds } from '../../utils/auctionBattleIsolation.js';
import { calculateVictoryDifficultyRating } from '../../utils/victoryRating.js';

export default function AuctionResultsStage({
  auction,
  currentUserId,
  oppDisplayName,
  onNavigate,
  onBackToBattleSelect = null,
}) {
  const {
    session,
    modeSessions = {},
    myWallet,
    opponentWallet,
    myTeam,
    opponentTeam,
    battleRounds,
    lots,
    actionLoading,
    error,
  } = auction;

  const [showDetailsModal, setShowDetailsModal] = useState(false);
  const announcedResultRef = useRef(null);
  const { submitMatchResult } = useProgression();

  // If rematch_room_id was created by host, follow into rematch room cleanly
  useEffect(() => {
    if (session?.rematch_room_id && session.rematch_room_id !== auction.room?.id) {
      onNavigate('auction', session.rematch_room_id);
    }
  }, [session?.rematch_room_id, auction.room?.id, onNavigate]);

  const isHost = Boolean(auction.room && currentUserId && auction.room.host_id === currentUserId);
  const pointsMode = modeSessions?.points || null;
  const pointsFromRounds = useMemo(
    () => computePointsScoreFromRounds(battleRounds),
    [battleRounds]
  );
  const scoreA = pointsMode?.teamAScore ?? pointsFromRounds.scoreA;
  const scoreB = pointsMode?.teamBScore ?? pointsFromRounds.scoreB;
  const myScore = isHost ? scoreA : scoreB;
  const oppScore = isHost ? scoreB : scoreA;
  const winnerPlayerId = pointsMode ? pointsMode.winnerPlayerId : null;
  const winnerIsCpu = pointsMode ? Boolean(pointsMode.winnerIsCpu) : false;
  const didWin =
    pointsMode && pointsMode.didWin !== null
      ? pointsMode.didWin
      : winnerIsCpu
        ? false
        : winnerPlayerId
          ? winnerPlayerId === currentUserId
          : myScore > oppScore;

  useEffect(() => {
    if (!session?.id || announcedResultRef.current === session.id) return;
    announcedResultRef.current = session.id;
    playSound(didWin ? 'matchVictory' : 'matchComplete');
    submitMatchResult({
      mode: 'pokeauction',
      matchId: `auction-points:${session.id}`,
      roomId: auction.room?.id || null,
      isOnline: !auction.room?.is_cpu_match,
      isCpu: Boolean(auction.room?.is_cpu_match),
      didWin,
      isDraw: myScore === oppScore && !winnerPlayerId && !winnerIsCpu,
      typesUsed: extractDistinctTeamTypes(myTeam || []),
    });
  }, [session?.id, winnerPlayerId, winnerIsCpu, didWin, myScore, oppScore, auction.room?.id, auction.room?.is_cpu_match, myTeam, submitMatchResult]);

  const resolvedRounds = useMemo(
    () => battleRounds.filter((r) => r.status === 'resolved'),
    [battleRounds]
  );

  const auctionWinnerName =
    myWallet?.player_profiles?.display_name ||
    myWallet?.player_profiles?.username ||
    'Champion';
  const auctionRating = calculateVictoryDifficultyRating({
    isDefeat: !didWin,
    winnerScore: Number(didWin ? myScore : oppScore),
    loserScore: Number(didWin ? oppScore : myScore),
    totalRounds: resolvedRounds.length || null,
    roundResults: resolvedRounds.map((r) => ({
      loserWonRound: didWin
        ? r.winner_side !== (isHost ? 'A' : 'B')
        : r.winner_side === (isHost ? 'A' : 'B'),
    })),
  });

  const highestPurchase = useMemo(() => {
    const all = [...myTeam, ...opponentTeam];
    return all.slice().sort((a, b) => Number(b.purchase_price || 0) - Number(a.purchase_price || 0))[0] || null;
  }, [myTeam, opponentTeam]);

  const handleQuickRematch = async () => {
    if (actionLoading) return;
    const res = await auction.rematch();
    if (res?.room_id) {
      onNavigate('auction', res.room_id);
    }
  };

  return (
    <div className="w-full max-w-2xl mx-auto space-y-4 sm:space-y-5 text-center pt-2 pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:pb-6">
      {/* Match Winner Headline & Score */}
      <div className="space-y-3">
        <VictoryCelebration
          celebrationKey={`${session?.id || 'auc'}:points:${myScore}-${oppScore}:${didWin ? 'win' : 'defeat'}`}
          winnerName={didWin ? auctionWinnerName : oppDisplayName}
          loserName={!didWin ? auctionWinnerName : oppDisplayName}
          winnerIsCpu={!didWin && winnerIsCpu}
          isDefeat={!didWin}
          earnedStars={didWin ? auctionRating.stars : 0}
          difficultyLabel={auctionRating.difficultyLabel}
          finalScoreLabel={`${formatBattleScore(myScore)} – ${formatBattleScore(oppScore)}`}
          headlineText={didWin ? 'VICTORY!' : `${oppDisplayName} WINS!`}
          compact
        />
        <div className="font-mono-num text-2xl font-black text-white">
          {myScore} <span className="text-slate-500">-</span> {oppScore}
        </div>
      </div>

      {/* Side-by-Side Completed Teams */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-left">
        {[
          { label: 'YOUR TEAM', team: myTeam, wallet: myWallet, tone: 'border-amber-400/35' },
          {
            label: `${oppDisplayName.toUpperCase()} TEAM`,
            team: opponentTeam,
            wallet: opponentWallet,
            tone: 'border-slate-800',
          },
        ].map((side) => (
          <div key={side.label} className={`rounded-xl bg-[#111827] border p-3.5 space-y-2.5 ${side.tone}`}>
            <div className="flex items-center justify-between text-[11px] font-bold">
              <span className="text-slate-300 tracking-wider">{side.label}</span>
              <span className="font-mono-num text-amber-300">
                {side.team.length} Pokémon · {formatCoins(side.wallet?.spent_balance ?? 0)} spent
              </span>
            </div>
            {side.team.length === 0 ? (
              <div className="text-xs text-slate-500 py-2">No Pokémon acquired</div>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {side.team.map((own) => (
                  <div
                    key={own.id}
                    className="rounded-lg bg-[#0B0F17] border border-slate-800 p-1.5 flex flex-col items-center w-16"
                    title={`${own.pokemon?.display_name} (${own.purchase_price} coins)`}
                  >
                    <PokemonImage
                      officialArtworkUrl={own.pokemon?.official_artwork_url}
                      frontSpriteUrl={own.pokemon?.front_default_sprite}
                      alt={own.pokemon?.display_name}
                      className="w-10 h-10"
                    />
                    <span className="text-[9px] text-slate-200 truncate w-full text-center font-semibold">
                      {own.pokemon?.display_name}
                    </span>
                    <span className="font-mono-num text-[9px] text-amber-300">
                      {formatCoins(own.purchase_price)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Battle Rounds Summary */}
      {resolvedRounds.length > 0 && (
        <div className="rounded-xl bg-[#111827] border border-slate-800 p-4 text-left space-y-2">
          <div className="text-[10px] font-black uppercase tracking-widest text-slate-400">
            Battle Rounds
          </div>
          <div className="space-y-1.5">
            {resolvedRounds.map((r) => {
              const bd = r.combat_breakdown || {};
              const mySnap = extractRoundSideSnapshot(
                isHost ? bd.side_a : bd.side_b,
                isHost ? r.side_a_power : r.side_b_power
              );
              const oppSnap = extractRoundSideSnapshot(
                isHost ? bd.side_b : bd.side_a,
                isHost ? r.side_b_power : r.side_a_power
              );
              const mySideKey = isHost ? 'A' : 'B';
              const won = r.winner_side === mySideKey;
              const cat = getAuctionBattleCategory(r.round_number);
              return (
                <div
                  key={r.id}
                  className="flex flex-wrap items-center justify-between gap-2 text-xs py-1.5 border-t border-slate-800/70 first:border-t-0"
                >
                  <span className="text-slate-400 font-semibold">
                    R{r.round_number} · {bd.battle_category || cat.label}
                  </span>
                  <span className="font-mono-num text-slate-200">
                    {mySnap.fighterName} ({formatBattleScore(mySnap.basePower)} →{' '}
                    <strong className="text-amber-300">{formatBattleScore(mySnap.finalScore)}</strong>)
                    {' vs '}
                    {oppSnap.fighterName} ({formatBattleScore(oppSnap.basePower)} →{' '}
                    <strong className="text-rose-300">{formatBattleScore(oppSnap.finalScore)}</strong>) ·{' '}
                    <span className="text-slate-400">
                      Δ {formatBattleScore(computePointsBattleScoreDifference(mySnap.finalScore, oppSnap.finalScore))}
                    </span>{' '}
                    ·{' '}
                    <strong className={won ? 'text-emerald-300' : 'text-rose-400'}>
                      {won ? 'WON' : r.winner_side === 'tie' ? 'TIE' : 'LOST'}
                    </strong>
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Auction Summary Metrics */}
      <div className="grid grid-cols-3 gap-3 text-left">
        <div className="rounded-xl bg-[#111827] border border-slate-800 p-3">
          <div className="text-[10px] uppercase text-slate-400 font-bold">Coins Spent</div>
          <div className="font-mono-num text-lg font-black text-amber-300 mt-0.5">
            {formatCoins(myWallet?.spent_balance ?? 0)}
          </div>
        </div>
        <div className="rounded-xl bg-[#111827] border border-slate-800 p-3">
          <div className="text-[10px] uppercase text-slate-400 font-bold">Remaining Coins</div>
          <div className="font-mono-num text-lg font-black text-emerald-300 mt-0.5">
            {formatCoins(myWallet?.available_balance ?? 0)}
          </div>
        </div>
        <div className="rounded-xl bg-[#111827] border border-slate-800 p-3">
          <div className="text-[10px] uppercase text-slate-400 font-bold">Top Signing</div>
          <div className="text-xs font-bold text-slate-100 truncate mt-1">
            {highestPurchase?.pokemon?.display_name || 'None'}
          </div>
          {highestPurchase && (
            <div className="font-mono-num text-[10px] text-amber-300">
              {formatCoins(highestPurchase.purchase_price)} coins
            </div>
          )}
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-xl bg-rose-500/15 border border-rose-500/40 px-3 py-2 text-xs text-rose-200">
          {error}
        </div>
      )}

      {showDetailsModal && (
        <div className="rounded-xl bg-[#111827] border border-amber-400/35 p-4 text-left space-y-2">
          <div className="flex items-center justify-between text-xs font-bold text-amber-300">
            <span>Auction Lot Breakdown ({lots.length})</span>
            <button
              type="button"
              onClick={() => setShowDetailsModal(false)}
              className="text-slate-400 hover:text-white cursor-pointer"
            >
              Close
            </button>
          </div>
          <div className="max-h-48 overflow-y-auto space-y-1 text-xs">
            {lots
              .slice()
              .sort((a, b) => a.lot_number - b.lot_number)
              .map((l) => {
                const r = l.reveal_data || {};
                return (
                  <div key={l.id} className="flex items-center justify-between py-1 border-t border-slate-800/70">
                    <span className="text-slate-200">
                      #{l.lot_number} {l.pokemon?.display_name}
                    </span>
                    <span className="font-mono-num text-slate-400">
                      {l.status === 'sold' ? `${formatCoins(l.final_price)} coins` : 'Unsold'} ({formatCoins(r.bid_a ?? 0)} vs {formatCoins(r.bid_b ?? 0)})
                    </span>
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {/* Reference Bottom Action Bar: Quick Rematch | View Results | Home */}
      <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
        <button
          type="button"
          disabled={actionLoading}
          onClick={handleQuickRematch}
          className="px-6 py-2.5 rounded-xl bg-amber-400 text-slate-950 font-black text-xs hover:bg-amber-300 disabled:opacity-50 inline-flex items-center gap-2 cursor-pointer"
        >
          {actionLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5" />}
          Quick Rematch
        </button>

        {onBackToBattleSelect && (
          <button
            type="button"
            onClick={onBackToBattleSelect}
            className="px-5 py-2.5 rounded-xl bg-cyan-500/15 border border-cyan-400/50 text-xs font-bold text-cyan-200 hover:bg-cyan-500/25 cursor-pointer"
          >
            Choose Battle Mode
          </button>
        )}

        <button
          type="button"
          onClick={() => setShowDetailsModal((v) => !v)}
          className="px-5 py-2.5 rounded-xl bg-[#111827] border border-slate-700 text-xs font-bold text-slate-200 hover:border-amber-400/50 inline-flex items-center gap-2 cursor-pointer"
        >
          <Share2 className="w-3.5 h-3.5 text-amber-300" />
          View Results
        </button>

        <button
          type="button"
          onClick={() => onNavigate('auction-hub')}
          className="px-5 py-2.5 rounded-xl bg-[#111827] border border-slate-800 text-xs font-bold text-slate-300 hover:text-white inline-flex items-center gap-2 cursor-pointer"
        >
          <Home className="w-3.5 h-3.5" />
          Home
        </button>
      </div>
    </div>
  );
}
