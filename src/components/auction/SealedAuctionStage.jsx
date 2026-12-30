import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Check, Lock, Minus, Plus, RefreshCw, Sparkles } from 'lucide-react';
import PokemonImage from '../PokemonImage.jsx';
import PokemonTypes from '../PokemonTypes.jsx';
import { playSound } from '../../services/soundManager.js';
import { formatCoins } from '../../utils/auctionConfig.js';

const QUICK_PERCENTS = [
  { key: '0', label: '0', calc: () => 0 },
  { key: '10', label: '10%', calc: (bal) => Math.floor(bal * 0.1) },
  { key: '25', label: '25%', calc: (bal) => Math.floor(bal * 0.25) },
  { key: '50', label: '50%', calc: (bal) => Math.floor(bal * 0.5) },
  { key: '75', label: '75%', calc: (bal) => Math.floor(bal * 0.75) },
  { key: 'all', label: 'ALL IN', calc: (bal) => bal },
];

export default function SealedAuctionStage({ auction, currentUserId, oppDisplayName }) {
  const {
    session,
    activeLot,
    lastSettledLot,
    settledLots,
    myWallet,
    myLockedBid,
    myBidState,
    opponentBidState,
    requiredTeamSize,
    myTeam,
    myTeamFull,
    opponentTeamFull,
    bothTeamsFull,
    statsHidden,
    lotSecondsLeft,
    actionLoading,
    error,
  } = auction;

  const [bidAmount, setBidAmount] = useState(0);
  const [incomingSplashLotKey, setIncomingSplashLotKey] = useState(null);
  const [acknowledgedLotId, setAcknowledgedLotId] = useState(null);
  const prevSeenActiveIdRef = useRef(null);
  const playedLotOutcomeRef = useRef(null);
  const lastCountdownBeepRef = useRef(null);

  const available = myWallet?.available_balance ?? 0;
  const totalLotDuration = session?.lot_duration_seconds || 20;
  const isHost = Boolean(auction.room && currentUserId && auction.room.host_id === currentUserId);

  // Brief "Pokémon incoming..." splash when a fresh lot opens (StrictMode-safe two-effect timer)
  useEffect(() => {
    if (!activeLot?.id) return;
    const lotKey = `${activeLot.id}:${activeLot.rebid_round ?? 0}`;
    if (prevSeenActiveIdRef.current !== lotKey) {
      prevSeenActiveIdRef.current = lotKey;
      setBidAmount(0);
      setIncomingSplashLotKey(lotKey);
    }
  }, [activeLot?.id, activeLot?.rebid_round]);

  useEffect(() => {
    if (!incomingSplashLotKey) return undefined;
    const timer = setTimeout(() => {
      setIncomingSplashLotKey(null);
    }, 850);
    return () => clearTimeout(timer);
  }, [incomingSplashLotKey]);

  // Clamp bid cleanly to current available coins
  useEffect(() => {
    setBidAmount((prev) => Math.max(0, Math.min(available, Math.floor(prev))));
  }, [available]);

  const showingResultForLot = useMemo(() => {
    if (activeLot) return null;
    if (!lastSettledLot) return null;
    if (lastSettledLot.id === acknowledgedLotId) return null;
    return lastSettledLot;
  }, [activeLot, lastSettledLot, acknowledgedLotId]);

  useEffect(() => {
    if (!showingResultForLot?.id || playedLotOutcomeRef.current === showingResultForLot.id) return;
    playedLotOutcomeRef.current = showingResultForLot.id;
    const rev = showingResultForLot.reveal_data || {};
    const mySide = isHost ? 'A' : 'B';
    const wonByMe =
      rev.winner_side === mySide ||
      (showingResultForLot.winner_id && showingResultForLot.winner_id === currentUserId);
    if (showingResultForLot.status === 'sold' && wonByMe) {
      playSound('auctionWin');
    } else if (showingResultForLot.status === 'sold') {
      playSound('turnChange');
    }
  }, [showingResultForLot, isHost, currentUserId]);

  useEffect(() => {
    if (!activeLot?.id || lotSecondsLeft <= 0 || lotSecondsLeft > 3) return;
    const key = `${activeLot.id}:${lotSecondsLeft}`;
    if (lastCountdownBeepRef.current !== key) {
      lastCountdownBeepRef.current = key;
      playSound('countdown');
    }
  }, [activeLot?.id, lotSecondsLeft]);

  const progressPct =
    activeLot && totalLotDuration > 0
      ? Math.max(0, Math.min(100, Math.round((lotSecondsLeft / totalLotDuration) * 100)))
      : 0;

  const isLocked = myBidState === 'LOCKED';
  const oppHasLocked = opponentBidState === 'LOCKED';
  const myOwnedCount = myTeam?.length ?? 0;
  const bidControlsDisabled = isLocked || myTeamFull || actionLoading;
  const stepUnit = available >= 1000 ? 25 : available >= 200 ? 10 : 1;
  const isFinalLot =
    Number(session?.current_lot_index ?? 1) >= Number(session?.auction_count ?? 10);

  // Compute perspective-aware reveal values for settled lot
  const renderResolution = (lot) => {
    const rev = lot.reveal_data || {};
    const poke = lot.pokemon || {};
    const bidA = Number(rev.bid_a ?? 0);
    const bidB = Number(rev.bid_b ?? 0);
    const myRevealedBid = isHost ? bidA : bidB;
    const oppRevealedBid = isHost ? bidB : bidA;
    const mySubmitted = isHost ? rev.bid_a_submitted !== false : rev.bid_b_submitted !== false;
    const oppSubmitted = isHost ? rev.bid_b_submitted !== false : rev.bid_a_submitted !== false;
    const myWasFull = isHost ? Boolean(rev.a_team_full) : Boolean(rev.b_team_full);
    const oppWasFull = isHost ? Boolean(rev.b_team_full) : Boolean(rev.a_team_full);
    const readyForBattle = Boolean(bothTeamsFull || rev.both_teams_full);

    const mySide = isHost ? 'A' : 'B';
    const wonByMe = rev.winner_side === mySide || (lot.winner_id && lot.winner_id === currentUserId);
    const isSold = lot.status === 'sold';
    const cardTone = isSold
      ? wonByMe
        ? 'border-emerald-400/80 shadow-[0_0_28px_rgba(52,211,153,0.2)]'
        : 'border-rose-500/80 shadow-[0_0_28px_rgba(244,63,94,0.18)]'
      : 'border-slate-700';

    const previousHistory = settledLots.slice(0, 5);

    return (
      <div className="w-full max-w-md mx-auto space-y-5 text-center pt-2">
        <div className={`rounded-2xl bg-[#0d1422]/65 backdrop-blur-md shadow-[0_8px_32px_rgba(0,0,0,0.45)] border-2 p-5 space-y-4 ${cardTone}`}>
          <div className="flex flex-col items-center">
            <PokemonImage
              officialArtworkUrl={poke.official_artwork_url}
              frontSpriteUrl={poke.front_default_sprite}
              alt={poke.display_name || 'Pokémon'}
              className="w-36 h-36"
            />
            <h2 className="mt-2 font-display text-lg font-extrabold text-white">
              {poke.display_name || rev.pokemon_name}
            </h2>
            {poke.primary_type && (
              <PokemonTypes
                primaryType={poke.primary_type}
                secondaryType={poke.secondary_type}
                size="sm"
                className="mt-1.5 justify-center"
              />
            )}
          </div>

          <div className="grid grid-cols-3 items-center gap-2 rounded-xl bg-[#0B0F17] border border-slate-800 px-3 py-2.5">
            <div>
              <div className="text-[10px] uppercase tracking-wider text-slate-400">Your Bid</div>
              {myWasFull ? (
                <div className="text-xs font-black uppercase text-emerald-300 mt-0.5">TEAM FULL</div>
              ) : !mySubmitted ? (
                <div className="text-xs font-bold uppercase text-slate-400 mt-0.5">TIMED OUT</div>
              ) : (
                <div
                  className={`font-mono-num text-xl font-black ${
                    wonByMe ? 'text-emerald-300' : 'text-slate-100'
                  }`}
                >
                  {formatCoins(myRevealedBid)}
                </div>
              )}
            </div>
            <div className="text-xs font-black text-slate-500">VS</div>
            <div>
              <div className="text-[10px] uppercase tracking-wider text-slate-400">
                {oppDisplayName}
              </div>
              {oppWasFull ? (
                <div className="text-xs font-black uppercase text-emerald-300 mt-0.5">TEAM FULL</div>
              ) : !oppSubmitted ? (
                <div className="text-xs font-bold uppercase text-slate-400 mt-0.5">TIMED OUT</div>
              ) : (
                <div
                  className={`font-mono-num text-xl font-black ${
                    isSold && !wonByMe ? 'text-rose-400' : 'text-slate-100'
                  }`}
                >
                  {formatCoins(oppRevealedBid)}
                </div>
              )}
            </div>
          </div>

          <div className="space-y-1">
            <div
              className={`font-display text-xl font-black uppercase tracking-wide ${
                isSold
                  ? wonByMe
                    ? 'text-emerald-300'
                    : 'text-rose-400'
                  : 'text-amber-300'
              }`}
            >
              {isSold
                ? wonByMe
                  ? 'YOU WIN!'
                  : 'OPPONENT WINS'
                : rev.tie_resolution === 'skipped_tie'
                  ? 'TIE — SKIPPED'
                  : 'UNSOLD'}
            </div>
            <p className="text-xs text-slate-300">
              {isSold
                ? wonByMe
                  ? `${poke.display_name || 'Pokémon'} joins your team!`
                  : `${poke.display_name || 'Pokémon'} goes to ${oppDisplayName}.`
                : rev.tie_resolution === 'skipped_tie'
                  ? `Matched at ${formatCoins(rev.tie_amount ?? 0)} coins with Rebid Ties disabled.`
                  : 'Neither trainer placed a winning bid.'}
            </p>
          </div>

          <button
            type="button"
            disabled={actionLoading}
            onClick={async () => {
              setAcknowledgedLotId(lot.id);
              await auction.advanceAuction();
            }}
            className="w-full py-3 rounded-xl bg-amber-400 text-slate-950 font-black text-sm hover:bg-amber-300 disabled:opacity-50 inline-flex items-center justify-center gap-2 cursor-pointer shadow-lg"
          >
            {actionLoading
              ? 'Loading...'
              : readyForBattle
                ? 'Choose Battle Mode'
                : isFinalLot
                  ? 'Finish Auction'
                  : 'Next Auction'}
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        {/* Previous Rounds Strip */}
        {previousHistory.length > 0 && (
          <div className="rounded-xl bg-[#0d1422]/65 backdrop-blur-md border border-white/15 shadow-[0_8px_32px_rgba(0,0,0,0.45)] p-3 text-left space-y-1.5">
            <div className="text-[10px] font-black uppercase tracking-widest text-slate-400">
              Previous Rounds
            </div>
            {previousHistory.map((item) => {
              const r = item.reveal_data || {};
              const myB = isHost ? r.bid_a : r.bid_b;
              const oppB = isHost ? r.bid_b : r.bid_a;
              const iWon = r.winner_side === mySide;
              return (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-2 text-[11px] py-1 border-t border-slate-800/70 first:border-t-0"
                >
                  <span className="text-slate-200 truncate font-medium">
                    #{item.lot_number} {item.pokemon?.display_name}
                  </span>
                  <span className="font-mono-num text-slate-400 shrink-0">
                    {formatCoins(myB ?? 0)} vs {formatCoins(oppB ?? 0)} ·{' '}
                    <strong
                      className={
                        item.status === 'sold'
                          ? iWon
                            ? 'text-emerald-300'
                            : 'text-rose-300'
                          : 'text-amber-300'
                      }
                    >
                      {item.status === 'sold' ? (iWon ? 'WON' : 'LOST') : 'UNSOLD'}
                    </strong>
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  if (showingResultForLot) {
    return renderResolution(showingResultForLot);
  }

  if (!activeLot) {
    return (
      <div className="max-w-md mx-auto py-12 text-center">
        <button
          type="button"
          disabled={actionLoading}
          onClick={() => auction.advanceAuction()}
          className="px-6 py-3 rounded-xl bg-amber-400 text-slate-950 font-black text-sm hover:bg-amber-300 cursor-pointer"
        >
          {actionLoading
            ? 'Advancing...'
            : bothTeamsFull
              ? 'Choose Battle Mode →'
              : isFinalLot
                ? 'Check Final Standings →'
                : 'Open Next Auction →'}
        </button>
      </div>
    );
  }

  const poke = activeLot.pokemon || {};
  const species = poke.pokemon_species || {};
  const stats = poke.pokemon_stats || null;
  const currentSplashActive =
    incomingSplashLotKey === `${activeLot.id}:${activeLot.rebid_round ?? 0}` && lotSecondsLeft > 2;

  if (currentSplashActive) {
    return (
      <div className="w-full max-w-sm mx-auto py-10 text-center space-y-4">
        <div className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-300 uppercase tracking-widest">
          <Sparkles className="w-4 h-4" />
          Pokémon incoming...
        </div>
        <div className="rounded-2xl bg-[#0d1422]/65 backdrop-blur-md border border-amber-400/50 p-6 flex flex-col items-center shadow-[0_8px_32px_rgba(0,0,0,0.45)]">
          <PokemonImage
            officialArtworkUrl={poke.official_artwork_url}
            frontSpriteUrl={poke.front_default_sprite}
            alt={poke.display_name}
            className="w-48 h-48"
            eager
          />
          <h2 className="mt-3 font-display text-xl font-black text-white">{poke.display_name}</h2>
          <PokemonTypes
            primaryType={poke.primary_type}
            secondaryType={poke.secondary_type}
            className="mt-2 justify-center"
          />
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-md mx-auto space-y-4 text-center pt-1">
      {error && (
        <div role="alert" className="rounded-xl bg-rose-500/15 border border-rose-500/40 px-3 py-2 text-xs text-rose-200">
          {error}
        </div>
      )}

      {activeLot.rebid_round > 0 && (
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400/20 border border-amber-400/50 text-[11px] font-black text-amber-300 uppercase tracking-wider">
          <RefreshCw className="w-3 h-3" />
          Tie Rebid Round #{activeLot.rebid_round}
        </div>
      )}

      {/* Featured Pokémon Card */}
      <div className="rounded-2xl bg-[#0d1422]/65 backdrop-blur-md border border-white/15 p-3.5 flex flex-col items-center shadow-[0_8px_32px_rgba(0,0,0,0.45)]">
        <PokemonImage
          officialArtworkUrl={poke.official_artwork_url}
          frontSpriteUrl={poke.front_default_sprite}
          alt={poke.display_name}
          className="w-32 h-32 sm:w-36 sm:h-36"
          eager
        />
        <h2 className="mt-2 font-display text-xl font-extrabold text-white">{poke.display_name}</h2>
        <div className="mt-1.5 flex flex-wrap items-center justify-center gap-1.5">
          <PokemonTypes
            primaryType={poke.primary_type}
            secondaryType={poke.secondary_type}
            size="sm"
          />
          {poke.form_classification && poke.form_classification !== 'default' && (
            <span className="px-2 py-0.5 rounded bg-slate-800 text-[10px] font-bold uppercase text-slate-300">
              {poke.form_classification}
            </span>
          )}
          {(species.is_legendary || species.is_mythical) && (
            <span className="px-2 py-0.5 rounded bg-amber-400/20 text-[10px] font-bold uppercase text-amber-300">
              {species.is_mythical ? 'Mythical' : 'Legendary'}
            </span>
          )}
        </div>

        {/* Hidden Stat Mode vs Revealed Stats */}
        {statsHidden ? (
          <div className="mt-3 w-full rounded-lg bg-[#0B0F17] border border-slate-800 py-2 px-3 text-[11px] text-slate-400 flex items-center justify-center gap-1.5">
            <Lock className="w-3.5 h-3.5 text-amber-300" />
            Hidden Stat Mode — lock bid to reveal stats
          </div>
        ) : stats ? (
          <div className="mt-3 w-full grid grid-cols-7 gap-1 rounded-lg bg-[#0B0F17] border border-slate-800 p-2 font-mono-num text-[10px]">
            {[
              ['HP', stats.hp],
              ['ATK', stats.attack],
              ['DEF', stats.defense],
              ['SPA', stats.special_attack],
              ['SPD', stats.special_defense],
              ['SPE', stats.speed],
              ['BST', poke.base_stat_total ?? stats.base_stat_total],
            ].map(([lbl, val], idx) => (
              <div key={lbl}>
                <div className="text-[9px] text-slate-500">{lbl}</div>
                <div className={`font-bold ${idx === 6 ? 'text-amber-300' : 'text-slate-100'}`}>
                  {val ?? '-'}
                </div>
              </div>
            ))}
          </div>
        ) : null}
      </div>

      {/* Prominent Countdown Timer */}
      <div className="space-y-1.5">
        <div
          className={`font-mono-num text-4xl font-black leading-none ${
            lotSecondsLeft <= 5 ? 'text-rose-400' : 'text-white'
          }`}
        >
          {lotSecondsLeft}
        </div>
        <div className="text-[10px] font-bold uppercase tracking-[0.22em] text-slate-400">
          Seconds
        </div>
        <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
          <div
            className={`h-full transition-all duration-300 ${
              lotSecondsLeft <= 5 ? 'bg-rose-400' : 'bg-amber-400'
            }`}
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      {/* Sealed Bidding Controls */}
      <div className="rounded-2xl bg-[#0d1422]/65 backdrop-blur-md border border-white/15 shadow-[0_8px_32px_rgba(0,0,0,0.45)] p-4 space-y-3.5">
        {myTeamFull && (
          <div className="rounded-xl bg-emerald-500/15 border border-emerald-400/50 px-3 py-2.5 text-center space-y-0.5">
            <div className="text-xs font-black uppercase tracking-wider text-emerald-300">
              TEAM FULL ({myOwnedCount}/{requiredTeamSize} POKÉMON)
            </div>
            <p className="text-[11px] text-emerald-200/85">
              Your roster is complete. Waiting for {oppDisplayName} to finish bidding.
            </p>
          </div>
        )}

        <div className="space-y-0.5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Your Bid
          </div>
          <div className="font-mono-num text-3xl font-black text-amber-300">
            {formatCoins(isLocked ? myLockedBid?.amount ?? 0 : bidAmount)}
          </div>
        </div>

        {/* Slider + -/+ Adjusters */}
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            disabled={bidControlsDisabled || bidAmount <= 0}
            onClick={() => setBidAmount((v) => Math.max(0, v - stepUnit))}
            aria-label="Decrease bid"
            className="p-1.5 rounded-lg bg-[#0B0F17] border border-slate-800 text-slate-200 hover:border-slate-600 disabled:opacity-40 cursor-pointer"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <input
            type="range"
            min={0}
            max={available}
            step={1}
            disabled={bidControlsDisabled}
            aria-label="Bid amount slider"
            value={isLocked ? (myLockedBid?.amount ?? 0) : (bidAmount ?? 0)}
            onChange={(e) => setBidAmount(Number(e.target.value))}
            className="flex-1 accent-amber-400 cursor-pointer disabled:cursor-not-allowed"
          />
          <button
            type="button"
            disabled={bidControlsDisabled || bidAmount >= available}
            onClick={() => setBidAmount((v) => Math.min(available, v + stepUnit))}
            aria-label="Increase bid"
            className="p-1.5 rounded-lg bg-[#0B0F17] border border-slate-800 text-slate-200 hover:border-slate-600 disabled:opacity-40 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Quick Bid Buttons: 0, 10%, 25%, 50%, 75%, ALL IN */}
        <div className="grid grid-cols-3 gap-2">
          {QUICK_PERCENTS.map((q) => {
            const targetAmt = q.calc(available);
            const selected = !isLocked && !myTeamFull && bidAmount === targetAmt;
            return (
              <button
                key={q.key}
                type="button"
                disabled={bidControlsDisabled}
                onClick={() => setBidAmount(targetAmt)}
                className={`py-2 rounded-lg font-mono-num text-xs font-bold transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                  selected
                    ? 'bg-amber-400/20 border border-amber-400 text-amber-300'
                    : 'bg-[#0B0F17] border border-slate-800 text-slate-200 hover:border-slate-600'
                }`}
              >
                {q.label}
              </button>
            );
          })}
        </div>

        {/* Lock In Bid Button */}
        <button
          type="button"
          disabled={bidControlsDisabled || lotSecondsLeft <= 0}
          onClick={() => {
            playSound('bidSubmit', { forceGesture: true });
            auction.submitBid(activeLot.id, bidAmount);
          }}
          className={`w-full py-3 rounded-xl font-black text-sm inline-flex items-center justify-center gap-2 transition-colors ${
            myTeamFull || isLocked
              ? 'bg-emerald-500/20 border border-emerald-400/60 text-emerald-300 cursor-default'
              : 'bg-amber-400 text-slate-950 hover:bg-amber-300 cursor-pointer disabled:opacity-45'
          }`}
        >
          {myTeamFull ? (
            <>
              <Check className="w-4 h-4" />
              Team Full ({myOwnedCount}/{requiredTeamSize})
            </>
          ) : isLocked ? (
            <>
              <Check className="w-4 h-4" />
              Bid Locked
            </>
          ) : (
            <>
              <Lock className="w-4 h-4" />
              {actionLoading ? 'Locking...' : 'Lock In Bid'}
            </>
          )}
        </button>

        {/* Lock Status Dots */}
        <div className="flex items-center justify-center gap-5 text-[11px] font-semibold">
          <span className={myTeamFull || isLocked ? 'text-emerald-300' : 'text-slate-400'}>
            {myTeamFull ? '✓ You (Team Full)' : isLocked ? '✓ You' : '• You'}
          </span>
          <span className={opponentTeamFull || oppHasLocked ? 'text-emerald-300' : 'text-slate-400'}>
            {opponentTeamFull
              ? `✓ ${oppDisplayName} (Team Full)`
              : oppHasLocked
                ? `✓ ${oppDisplayName}`
                : `• ${oppDisplayName}`}
          </span>
        </div>
      </div>
    </div>
  );
}
