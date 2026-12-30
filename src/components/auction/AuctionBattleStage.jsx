import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Check, Coins, Lock, Shield, Sparkles, Swords } from 'lucide-react';
import PokemonImage from '../PokemonImage.jsx';
import PokemonTypes from '../PokemonTypes.jsx';
import { playSound } from '../../services/soundManager.js';
import {
  computePointsBattleScoreDifference,
  extractRoundSideSnapshot,
  formatBattleScore,
  formatCoins,
  getAuctionBattleCategory,
  getFighterCooldownState,
  previewFighterBattlePower,
} from '../../utils/auctionConfig.js';
import { computePointsScoreFromRounds } from '../../utils/auctionBattleIsolation.js';

export default function AuctionBattleStage({ auction, currentUserId, oppDisplayName }) {
  const {
    session,
    modeSessions = {},
    myTeam,
    opponentTeam,
    supportBonuses = {},
    battleRounds,
    currentBattleRound,
    battleSecondsLeft,
    actionLoading,
    error,
  } = auction;

  const isHost = Boolean(auction.room && currentUserId && auction.room.host_id === currentUserId);
  const pointsScore = computePointsScoreFromRounds(battleRounds);
  const pointsMode = modeSessions?.points || null;
  const rawScoreA = pointsMode?.teamAScore ?? pointsScore.scoreA;
  const rawScoreB = pointsMode?.teamBScore ?? pointsScore.scoreB;
  const myScore = isHost ? rawScoreA : rawScoreB;
  const oppScore = isHost ? rawScoreB : rawScoreA;

  const resolvedRounds = useMemo(
    () => battleRounds.filter((r) => r.status === 'resolved'),
    [battleRounds]
  );

  // Track last resolved round so player sees the clash outcome before advancing cleanly
  const [ackRoundId, setAckRoundId] = useState(null);
  const latestResolved = resolvedRounds[resolvedRounds.length - 1] || null;
  const showResolvedResult =
    latestResolved && latestResolved.id !== ackRoundId && battleRounds.length > 0;

  const activeRound = battleRounds.find((r) => r.status === 'selecting') || currentBattleRound;
  const [selectedFighterId, setSelectedFighterId] = useState(null);
  const [selectedSupportId, setSelectedSupportId] = useState(null);
  const [statSplashRoundId, setStatSplashRoundId] = useState(null);
  const lastSplashedRoundRef = useRef(null);
  const lastResolvedSoundRef = useRef(null);

  useEffect(() => {
    if (!showResolvedResult || !latestResolved?.id) return;
    if (lastResolvedSoundRef.current === latestResolved.id) return;
    lastResolvedSoundRef.current = latestResolved.id;
    const mySideKey = isHost ? 'A' : 'B';
    if (latestResolved.winner_side === mySideKey) {
      playSound('roundVictory');
    } else {
      playSound('turnChange');
    }
  }, [showResolvedResult, latestResolved?.id, latestResolved?.winner_side, isHost]);

  // Reset picks & trigger brief round-category splash when a new round enters selecting (StrictMode-safe)
  useEffect(() => {
    if (!activeRound || activeRound.status !== 'selecting') return;
    if (lastSplashedRoundRef.current !== activeRound.id) {
      lastSplashedRoundRef.current = activeRound.id;
      setSelectedFighterId(null);
      setSelectedSupportId(null);
      setStatSplashRoundId(activeRound.id);
    }
  }, [activeRound]);

  useEffect(() => {
    if (!statSplashRoundId) return undefined;
    const timer = setTimeout(() => {
      setStatSplashRoundId(null);
    }, 850);
    return () => clearTimeout(timer);
  }, [statSplashRoundId]);

  // One-round cooldown: unavailable ONLY in round N+1 when used as fighter in round N
  const cooldownMap = useMemo(() => {
    const map = new Map();
    if (!activeRound) return map;
    for (const own of myTeam) {
      map.set(
        own.id,
        getFighterCooldownState({
          ownership: own,
          currentRoundNumber: activeRound.round_number,
          resolvedRounds,
          isHost,
          teamSize: myTeam.length,
        })
      );
    }
    return map;
  }, [myTeam, activeRound, resolvedRounds, isHost]);

  const myLocked = activeRound
    ? isHost
      ? Boolean(activeRound.side_a_locked)
      : Boolean(activeRound.side_b_locked)
    : false;
  const oppLocked = activeRound
    ? isHost
      ? Boolean(activeRound.side_b_locked)
      : Boolean(activeRound.side_a_locked)
    : false;

  const serverLockedFighterId = activeRound
    ? isHost
      ? activeRound.side_a_fighter_ownership_id
      : activeRound.side_b_fighter_ownership_id
    : null;
  const serverLockedSupportId = activeRound
    ? isHost
      ? activeRound.side_a_support_ownership_id
      : activeRound.side_b_support_ownership_id
    : null;

  const effectiveFighterId = myLocked ? serverLockedFighterId : selectedFighterId;
  const effectiveSupportId = myLocked ? serverLockedSupportId : selectedSupportId;

  const fighterOwnership = myTeam.find((o) => o.id === effectiveFighterId) || null;
  const supportOwnership = myTeam.find((o) => o.id === effectiveSupportId) || null;

  const getAuthoritativeBasePower = (own) => {
    if (!own) return 0;
    if (own.base_battle_power !== undefined && own.base_battle_power !== null) {
      return Number(own.base_battle_power);
    }
    return previewFighterBattlePower(own.pokemon || null, null).basePower;
  };

  const getAuthoritativeSupportBonus = (fighterOwn, supportOwn) => {
    if (!fighterOwn || !supportOwn || fighterOwn.id === supportOwn.id) return 0;
    const serverVal = supportBonuses?.[fighterOwn.id]?.[supportOwn.id];
    if (serverVal !== undefined && serverVal !== null) {
      return Number(serverVal);
    }
    return previewFighterBattlePower(fighterOwn.pokemon || null, supportOwn.pokemon || null)
      .supportBonus;
  };

  const selectedBasePower = getAuthoritativeBasePower(fighterOwnership);
  const selectedSupportBonus = getAuthoritativeSupportBonus(fighterOwnership, supportOwnership);
  const selectedPreMatchupScore =
    Math.round((selectedBasePower + selectedSupportBonus) * 100) / 100;

  // Render Round Resolution card strictly from immutable saved snapshot
  if (showResolvedResult) {
    const bd = latestResolved.combat_breakdown || {};
    const mySideKey = isHost ? 'A' : 'B';
    const wonByMe = latestResolved.winner_side === mySideKey;
    const isTie = latestResolved.winner_side === 'tie';

    const mySideRaw = isHost ? bd.side_a || {} : bd.side_b || {};
    const oppSideRaw = isHost ? bd.side_b || {} : bd.side_a || {};
    const mySnap = extractRoundSideSnapshot(
      mySideRaw,
      isHost ? latestResolved.side_a_power : latestResolved.side_b_power
    );
    const oppSnap = extractRoundSideSnapshot(
      oppSideRaw,
      isHost ? latestResolved.side_b_power : latestResolved.side_a_power
    );
    const myFighter = myTeam.find(
      (o) =>
        o.id ===
        (mySideRaw.fighter_ownership_id ||
          (isHost ? latestResolved.side_a_fighter_ownership_id : latestResolved.side_b_fighter_ownership_id))
    );
    const oppFighter = opponentTeam.find(
      (o) =>
        o.id ===
        (oppSideRaw.fighter_ownership_id ||
          (isHost ? latestResolved.side_b_fighter_ownership_id : latestResolved.side_a_fighter_ownership_id))
    );
    const roundCat = getAuctionBattleCategory(latestResolved.round_number);
    const hasNextSelecting = battleRounds.some((r) => r.status === 'selecting');

    const renderSnapshotSide = (snap, ownership, fallbackTitle, scoreColorClass) => (
      <div className="flex flex-col items-center rounded-xl bg-[#0B0F17] border border-slate-800/90 p-3 space-y-2">
        <PokemonImage
          officialArtworkUrl={snap.artworkUrl || ownership?.pokemon?.official_artwork_url}
          frontSpriteUrl={snap.spriteUrl || ownership?.pokemon?.front_default_sprite}
          alt={snap.fighterName || fallbackTitle}
          className="w-20 h-20 sm:w-24 sm:h-24"
        />
        <div className="w-full text-center">
          <div className="text-xs font-bold text-slate-100 truncate">
            {snap.fighterName}
          </div>
          {snap.fighterForm && snap.fighterForm !== 'default' && (
            <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-slate-800 text-[8px] font-bold uppercase text-slate-300">
              {snap.fighterForm}
            </span>
          )}
        </div>

        <div className="w-full space-y-1 pt-1 border-t border-slate-800/80 text-[10px] font-mono-num">
          <div className="flex items-center justify-between gap-1 text-slate-300">
            <span className="text-slate-400">Base Power</span>
            <span className="font-bold text-slate-100">{formatBattleScore(snap.basePower)}</span>
          </div>
          <div className="flex items-center justify-between gap-1 text-slate-300">
            <span className="text-slate-400">Type ×{snap.typeMult.toFixed(2)}</span>
            <span
              className={`font-bold ${
                snap.typeBonus > 0
                  ? 'text-emerald-300'
                  : snap.typeBonus < 0
                    ? 'text-rose-300'
                    : 'text-slate-400'
              }`}
            >
              {snap.typeBonus >= 0 ? '+' : ''}
              {formatBattleScore(snap.typeBonus)}
            </span>
          </div>
          <div className="flex items-center justify-between gap-1 text-slate-300">
            <span className="text-slate-400 truncate max-w-[78px]" title={snap.supportName || 'No support'}>
              {snap.supportName ? `Sup: ${snap.supportName}` : 'Support'}
            </span>
            <span className="font-bold text-sky-300">
              +{formatBattleScore(snap.supportBonus)}
            </span>
          </div>
        </div>

        <div className="w-full pt-1.5 border-t border-slate-800 text-center">
          <div className="text-[9px] font-black uppercase tracking-wider text-slate-400">
            Final Battle Score
          </div>
          <div className={`font-mono-num text-xl font-black ${scoreColorClass}`}>
            {formatBattleScore(snap.finalScore)}
          </div>
        </div>
      </div>
    );

    return (
      <div className="w-full max-w-xl mx-auto space-y-5 text-center pt-2">
        <div className="font-mono-num text-xl font-black text-white">
          <span className="text-amber-300">{myScore}</span> :{' '}
          <span className="text-rose-400">{oppScore}</span>
          <span className="block text-[10px] font-bold uppercase tracking-widest text-slate-400 mt-0.5">
            First to {session?.battle_first_to ?? 3}
          </span>
        </div>

        <div
          className={`rounded-2xl bg-[#111827] border-2 p-4 sm:p-5 space-y-4 ${
            wonByMe
              ? 'border-emerald-400/75'
              : isTie
                ? 'border-amber-400/60'
                : 'border-rose-500/75'
          }`}
        >
          <div className="inline-flex px-3 py-1 rounded-full bg-[#0B0F17] border border-slate-700 text-[10px] font-black uppercase tracking-widest text-amber-300">
            Round #{latestResolved.round_number} · {bd.battle_category || roundCat.label}
          </div>

          <div className="grid grid-cols-[1fr_auto_1fr] items-stretch gap-2.5">
            {renderSnapshotSide(mySnap, myFighter, 'Your Fighter', 'text-amber-300')}
            <div className="flex items-center font-display text-xs sm:text-sm font-black text-slate-500 px-0.5">
              VS
            </div>
            {renderSnapshotSide(oppSnap, oppFighter, oppDisplayName, 'text-rose-300')}
          </div>

          <div
            className={`font-display text-xl font-black uppercase ${
              wonByMe ? 'text-emerald-300' : isTie ? 'text-amber-300' : 'text-rose-400'
            }`}
          >
            {wonByMe ? 'YOU WIN ROUND!' : isTie ? 'ROUND TIED' : 'OPPONENT WINS'}
          </div>

          <div
            data-testid="round-score-difference"
            className="inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-[#0B0F17] border border-slate-800 text-[11px] font-mono-num text-slate-300"
          >
            <span className="text-slate-400 uppercase font-sans font-bold tracking-wider text-[10px]">
              Score Difference
            </span>
            <strong className={wonByMe ? 'text-emerald-300' : isTie ? 'text-amber-300' : 'text-rose-300'}>
              {isTie
                ? '0.00 pts (Tie)'
                : `${wonByMe ? '+' : '-'}${formatBattleScore(
                    computePointsBattleScoreDifference(mySnap.finalScore, oppSnap.finalScore)
                  )} pts`}
            </strong>
          </div>

          {latestResolved.coin_reward_amount > 0 && (
            <div className="flex justify-center">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400/15 border border-amber-400/40 text-[11px] font-bold text-amber-300">
                <Coins className="w-3.5 h-3.5" />+{latestResolved.coin_reward_amount} Coin Reward Awarded
              </div>
            </div>
          )}

          {hasNextSelecting && (
            <button
              type="button"
              onClick={() => setAckRoundId(latestResolved.id)}
              className="w-full py-3 rounded-xl bg-amber-400 text-slate-950 font-black text-sm hover:bg-amber-300 inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              Next Round
              <ArrowRight className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* All Rounds Strip */}
        <div className="rounded-xl bg-[#111827]/90 border border-slate-800 p-3 text-left space-y-1.5">
          <div className="text-[10px] font-black uppercase tracking-widest text-slate-400">
            Battle Rounds
          </div>
          {resolvedRounds.map((r) => {
            const rbd = r.combat_breakdown || {};
            const mySnapR = extractRoundSideSnapshot(
              isHost ? rbd.side_a : rbd.side_b,
              isHost ? r.side_a_power : r.side_b_power
            );
            const oppSnapR = extractRoundSideSnapshot(
              isHost ? rbd.side_b : rbd.side_a,
              isHost ? r.side_b_power : r.side_a_power
            );
            const cat = getAuctionBattleCategory(r.round_number);
            return (
              <div
                key={r.id}
                className="flex flex-wrap items-center justify-between gap-2 text-[11px] py-1.5 border-t border-slate-800/70 first:border-t-0"
              >
                <span className="text-slate-400 font-semibold shrink-0">
                  R{r.round_number} · {rbd.battle_category || cat.label}
                </span>
                <span className="font-mono-num text-slate-200">
                  {mySnapR.fighterName} (Base {formatBattleScore(mySnapR.basePower)} →{' '}
                  <strong className="text-amber-300">{formatBattleScore(mySnapR.finalScore)}</strong>)
                  {' vs '}
                  {oppSnapR.fighterName} (Base {formatBattleScore(oppSnapR.basePower)} →{' '}
                  <strong className="text-rose-300">{formatBattleScore(oppSnapR.finalScore)}</strong>)
                </span>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (!activeRound) {
    return (
      <div className="max-w-md mx-auto py-12 text-center text-xs text-slate-400">
        Loading Battle Round...
      </div>
    );
  }

  const category = getAuctionBattleCategory(activeRound.round_number);

  if (statSplashRoundId === activeRound.id && battleSecondsLeft > 2) {
    return (
      <div className="w-full max-w-md mx-auto py-16 text-center space-y-3">
        <div className="text-xs font-semibold text-slate-400">This round&apos;s battle focus...</div>
        <div className="font-display text-3xl sm:text-4xl font-black uppercase tracking-wider text-amber-400">
          {category.label}
        </div>
        <div className="text-xs text-slate-400">{category.focus}</div>
      </div>
    );
  }

  const supportCandidates = myTeam.filter((o) => o.id !== effectiveFighterId);

  return (
    <div className="w-full max-w-lg mx-auto space-y-4 text-center pt-1">
      {/* Live Score + First-to Target */}
      <div className="space-y-0.5">
        <div className="font-mono-num text-2xl font-black text-white">
          <span className="text-amber-300">{myScore}</span> :{' '}
          <span className="text-rose-400">{oppScore}</span>
        </div>
        <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
          Round {activeRound.round_number} · First to {session?.battle_first_to ?? 3}
        </div>
      </div>

      {/* Category Pill + Countdown */}
      <div className="space-y-1">
        <div className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-[#111827] border border-slate-700 text-xs font-black uppercase tracking-wider text-white">
          <Swords className="w-3.5 h-3.5 text-amber-400" />
          {category.label}
        </div>
        <div
          className={`font-mono-num text-4xl font-black ${
            battleSecondsLeft <= 5 ? 'text-rose-400' : 'text-white'
          }`}
        >
          {battleSecondsLeft}
        </div>
        <div className="text-[10px] font-bold uppercase tracking-[0.22em] text-slate-400">
          Seconds
        </div>
        <p className="text-xs text-slate-400">
          Choose your fighter and optional support Pokémon before time runs out!
        </p>
      </div>

      {error && (
        <div role="alert" className="rounded-xl bg-rose-500/15 border border-rose-500/40 px-3 py-2 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* Fighter Selection */}
      <div className="rounded-2xl bg-[#111827] border border-slate-800 p-4 space-y-4">
        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
          Select Your Fighter ({myTeam.length} owned)
        </div>

        {myTeam.length === 0 ? (
          <div className="rounded-xl bg-[#0B0F17] border border-slate-800 p-4 text-xs text-slate-400">
            You acquired 0 Pokémon during the auction phase. Commit to continue the round.
          </div>
        ) : (
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
            {myTeam.map((own) => {
              const p = own.pokemon || {};
              const cooldownInfo = cooldownMap.get(own.id) || { onCooldown: false };
              const onCooldown = Boolean(cooldownInfo.onCooldown);
              const isSelected = effectiveFighterId === own.id;
              return (
                <button
                  key={own.id}
                  type="button"
                  aria-label={`Select fighter ${p.display_name}`}
                  aria-disabled={myLocked || actionLoading || onCooldown}
                  disabled={myLocked || actionLoading || onCooldown}
                  onClick={() => {
                    if (onCooldown) return;
                    setSelectedFighterId(own.id);
                    if (selectedSupportId === own.id) {
                      setSelectedSupportId(null);
                    }
                  }}
                  className={`relative rounded-xl p-2 border text-center transition-all cursor-pointer disabled:cursor-not-allowed ${
                    isSelected
                      ? 'bg-amber-400/15 border-amber-400 ring-2 ring-amber-400/50'
                      : onCooldown
                        ? 'bg-[#0B0F17]/50 border-slate-800/60 opacity-45'
                        : 'bg-[#0B0F17] border-slate-800 hover:border-slate-600'
                  }`}
                >
                  <div className="flex justify-center">
                    <PokemonImage
                      officialArtworkUrl={p.official_artwork_url}
                      frontSpriteUrl={p.front_default_sprite}
                      alt={p.display_name}
                      className={`w-14 h-14 ${onCooldown && !isSelected ? 'grayscale' : ''}`}
                    />
                  </div>
                  <div className="text-[11px] font-bold text-slate-100 truncate mt-1">
                    {p.display_name}
                  </div>
                  <div className="text-[10px] font-mono-num font-bold text-amber-300/90">
                    Base {formatBattleScore(getAuthoritativeBasePower(own))}
                  </div>
                  {onCooldown && !isSelected && (
                    <span className="mt-0.5 block text-[8px] leading-tight uppercase font-black tracking-wide text-rose-300">
                      UNAVAILABLE THIS ROUND
                    </span>
                  )}
                  {isSelected && (
                    <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-amber-400 text-slate-950 flex items-center justify-center">
                      <Check className="w-2.5 h-2.5 stroke-[3]" />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {/* Support Pokémon Selection */}
        {effectiveFighterId && supportCandidates.length > 0 && (
          <div className="pt-2 border-t border-slate-800/80 space-y-2">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-bold uppercase tracking-wider text-sky-300 flex items-center gap-1">
                <Shield className="w-3.5 h-3.5" />
                Select Support Pokémon (Optional)
              </span>
              {supportOwnership && (
                <button
                  type="button"
                  disabled={myLocked}
                  onClick={() => setSelectedSupportId(null)}
                  className="text-slate-400 hover:text-slate-200 underline text-[10px] cursor-pointer"
                >
                  Clear Support
                </button>
              )}
            </div>
            <div className="grid grid-cols-4 sm:grid-cols-5 gap-1.5">
              {supportCandidates.map((own) => {
                const p = own.pokemon || {};
                const isSupport = effectiveSupportId === own.id;
                const supBonus = getAuthoritativeSupportBonus(fighterOwnership, own);
                return (
                  <button
                    key={own.id}
                    type="button"
                    aria-label={`Select support ${p.display_name}`}
                    disabled={myLocked || actionLoading}
                    onClick={() =>
                      setSelectedSupportId((prev) => (prev === own.id ? null : own.id))
                    }
                    className={`rounded-lg p-1.5 border text-center transition-all cursor-pointer disabled:opacity-55 ${
                      isSupport
                        ? 'bg-sky-500/20 border-sky-400 ring-1 ring-sky-400/60'
                        : 'bg-[#0B0F17] border-slate-800 hover:border-slate-600'
                    }`}
                  >
                    <PokemonImage
                      officialArtworkUrl={p.official_artwork_url}
                      frontSpriteUrl={p.front_default_sprite}
                      alt={p.display_name}
                      className="w-9 h-9 mx-auto"
                    />
                    <div className="text-[10px] font-semibold text-slate-200 truncate">
                      {p.display_name}
                    </div>
                    <div className="text-[9px] font-mono-num font-bold text-sky-300">
                      +{formatBattleScore(supBonus)}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Authoritative Selected Fighter Summary & Support Readout */}
        {fighterOwnership && (
          <div className="rounded-xl bg-[#0B0F17] border border-slate-800 px-4 py-3 space-y-2 text-xs">
            <div className="flex items-start justify-between gap-2">
              <div className="text-left">
                <div className="font-bold text-slate-100">{fighterOwnership.pokemon?.display_name}</div>
                <PokemonTypes
                  primaryType={fighterOwnership.pokemon?.primary_type}
                  secondaryType={fighterOwnership.pokemon?.secondary_type}
                  size="sm"
                  className="mt-1"
                />
              </div>
              <div className="text-right font-mono-num">
                <div className="text-[10px] uppercase text-slate-400 flex items-center justify-end gap-1">
                  <Sparkles className="w-3 h-3 text-amber-300" />
                  Base Battle Power
                </div>
                <div className="text-xl font-black text-amber-300" data-testid="selected-base-power">
                  {formatBattleScore(selectedBasePower)}
                </div>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-800/80 grid grid-cols-2 gap-2 font-mono-num text-[11px] text-left">
              <div>
                <div className="text-[9px] uppercase text-slate-400">Support Contribution</div>
                <div className="font-bold text-sky-300">
                  {supportOwnership
                    ? `${supportOwnership.pokemon?.display_name} (+${formatBattleScore(selectedSupportBonus)})`
                    : 'None (+0.00)'}
                </div>
              </div>
              <div className="text-right">
                <div className="text-[9px] uppercase text-slate-400">Pre-Matchup Total</div>
                <div className="font-black text-slate-100">
                  {formatBattleScore(selectedPreMatchupScore)}
                </div>
                <div className="text-[9px] text-slate-500">Type modifier applied in clash</div>
              </div>
            </div>
          </div>
        )}

        {/* Commit Selection */}
        <button
          type="button"
          disabled={myLocked || actionLoading || (myTeam.length > 0 && !effectiveFighterId)}
          onClick={() => {
            playSound('confirm', { forceGesture: true });
            auction.commitBattleSelection(
              activeRound.id,
              effectiveFighterId || null,
              effectiveSupportId || null
            );
          }}
          className={`w-full py-3 rounded-xl font-black text-sm inline-flex items-center justify-center gap-2 transition-colors ${
            myLocked
              ? 'bg-emerald-500/20 border border-emerald-400/60 text-emerald-300 cursor-default'
              : 'bg-amber-400 text-slate-950 hover:bg-amber-300 cursor-pointer disabled:opacity-45'
          }`}
        >
          {myLocked ? (
            <>
              <Check className="w-4 h-4" />
              Selection Locked
            </>
          ) : (
            <>
              <Lock className="w-4 h-4" />
              {actionLoading ? 'Committing...' : 'Commit Selection'}
            </>
          )}
        </button>

        <div className="flex items-center justify-center gap-5 text-[11px] font-semibold">
          <span className={myLocked ? 'text-emerald-300' : 'text-slate-400'}>
            {myLocked ? '✓' : '•'} You
          </span>
          <span className={oppLocked ? 'text-emerald-300' : 'text-slate-400'}>
            {oppLocked ? '✓' : '•'} {oppDisplayName}
          </span>
        </div>
      </div>
    </div>
  );
}
