import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Award,
  Check,
  Clock,
  Crown,
  Flame,
  GitCompare,
  History,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Star,
  Swords,
  Trophy,
  X,
  Zap,
} from 'lucide-react';
import ArenaHeroBackdrop from '../components/ArenaHeroBackdrop.jsx';
import BackButton from '../components/BackButton.jsx';
import PokemonImage from '../components/PokemonImage.jsx';
import PokemonTypes from '../components/PokemonTypes.jsx';
import VictoryCelebration from '../components/VictoryCelebration.jsx';
import { getAvatarUrl } from '../data/avatars.js';
import { useAuth } from '../hooks/useAuth.jsx';
import { usePokemonStorage } from '../hooks/usePokemonStorage.jsx';
import { useProgression } from '../hooks/useProgression.jsx';
import { computeBattleCrossModeRewards } from '../utils/crossModeEconomy.js';
import { extractDistinctTeamTypes } from '../progression/xpEngine.js';
import { useMatchSetup } from '../hooks/useMatchSetup.js';
import { usePokemonBattle } from '../hooks/usePokemonBattle.js';
import { useRoomTeams } from '../hooks/useRoomTeams.js';
import { playSound } from '../services/soundManager.js';
import { useBattleBgmLock } from '../context/AudioContext.tsx';
import { calculateCategoryBattleScore } from '../utils/categoryBattleScore.js';
import { calculateVictoryDifficultyRating } from '../utils/victoryRating.js';

const CONFETTI_PARTICLES = Array.from({ length: 14 }, (_, idx) => ({
  id: idx,
  left: `${6 + ((idx * 7) % 88)}%`,
  delay: `${(idx % 5) * 0.4}s`,
  color: idx % 3 === 0 ? 'bg-amber-400' : idx % 3 === 1 ? 'bg-emerald-400' : 'bg-sky-400',
}));

export default function BattleResultsPage({
  roomId,
  onNavigate,
  battleHookData = null,
  setupOverride = null,
  walletsByPlayerOverride = null,
  profileAOverride = null,
  profileBOverride = null,
  onRematchOverride = null,
  onBackToDraftOverride = null,
  backToDraftLabel = 'Return to Draft Arena',
  hideBackButton = false,
  onCompareTeamsOverride = null,
  hideCompareButton = false,
  onExitOverride = null,
  extraHeroHeader = null,
  extraActions = null,
}) {
  const { user } = useAuth();
  const { grantCrossModeReward } = usePokemonStorage();
  const { submitMatchResult } = useProgression();
  const rewardedBattleMatchIdsRef = useRef(new Set());
  const ownSetup = useMatchSetup(setupOverride ? null : roomId, user?.id);
  const setup = setupOverride || ownSetup;
  const ownTeams = useRoomTeams(walletsByPlayerOverride ? null : roomId);
  const walletsByPlayer = walletsByPlayerOverride || ownTeams.walletsByPlayer;
  const teamsLoading = walletsByPlayerOverride ? false : ownTeams.loading;
  const hostId = setup.room?.host_id || battleHookData?.battleMatch?.created_by || null;
  const ownBattle = usePokemonBattle(battleHookData ? null : roomId, user?.id, { hostId });
  const battle = battleHookData || ownBattle;

  const [showFullLog, setShowFullLog] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const victorySoundRef = useRef(null);

  // Keep all looping BGM suppressed on Draft/Auction Battle Results (one-shot SFX sting only)
  useBattleBgmLock(true, 'battle-results-page');

  useEffect(() => {
    const bmRow = battle.battleMatch;
    if (!bmRow || (bmRow.phase !== 'completed' && bmRow.status !== 'completed')) return;
    const soundKey = `${bmRow.id || 'local'}:${bmRow.battle_number ?? 1}:${bmRow.winner_side || ''}`;
    if (victorySoundRef.current === soundKey) return;
    victorySoundRef.current = soundKey;
    const isMyWin =
      user?.id &&
      ((bmRow.team_a_player_id === user.id && bmRow.winner_side === 'A') ||
        (bmRow.team_b_player_id === user.id && bmRow.winner_side === 'B'));
    playSound(isMyWin === false ? 'matchComplete' : 'matchVictory');
  }, [battle.battleMatch, user?.id]);

  const membersByPlayer = useMemo(() => {
    const map = new Map();
    for (const m of setup.activeMembers || []) {
      map.set(m.player_id, m);
    }
    return map;
  }, [setup.activeMembers]);

  if (!roomId) {
    return (
      <div className="max-w-lg mx-auto px-4 sm:px-6 py-12 text-center">
        <div className="pl-glass-card p-8 space-y-4">
          <h1 className="font-display text-xl font-bold text-slate-100">No Room Selected</h1>
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="px-4 py-2 rounded-xl bg-amber-400 text-slate-950 font-semibold text-xs cursor-pointer"
          >
            Return Home
          </button>
        </div>
      </div>
    );
  }

  if (!battleHookData && (battle.loading || (!setupOverride && setup.loading) || teamsLoading)) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-4">
        <div className="h-36 pl-glass-card animate-pulse" />
        <div className="h-96 pl-glass-card animate-pulse" />
      </div>
    );
  }

  const bm = battle.battleMatch;

  useEffect(() => {
    if (battleHookData || !bm || !bm.id) return;
    if (bm.phase !== 'completed' && bm.status !== 'completed') return;
    const isAuctionRoom = setup.room?.game_mode === 'auction';
    const isCpu = Boolean(bm.team_b_is_cpu);
    const mySideVal =
      bm.team_a_player_id === user?.id
        ? 'A'
        : bm.team_b_player_id === user?.id
          ? 'B'
          : isCpu
            ? 'A'
            : null;
    const wSide = bm.winner_side || (bm.team_a_remaining >= bm.team_b_remaining ? 'A' : 'B');
    const mySlots = mySideVal === 'B' ? battle.teamBSlots : battle.teamASlots;
    const didWin = Boolean(mySideVal && mySideVal === wSide);
    const rewardKey = `battle-match:${bm.id}`;
    if (!rewardedBattleMatchIdsRef.current.has(rewardKey)) {
      rewardedBattleMatchIdsRef.current.add(rewardKey);
      const battleDrop = computeBattleCrossModeRewards({
        mode: isAuctionRoom ? 'pokeauction' : 'pokedraft',
        didWin,
        isOnline: !isCpu,
      });
      grantCrossModeReward({
        coins: battleDrop.coins,
        items: battleDrop.items,
        title: battleDrop.title,
        dailyStepId: 'step_3_battle',
      });
    }
    submitMatchResult({
      mode: isAuctionRoom ? 'pokeauction' : 'pokedraft',
      matchId: rewardKey,
      roomId,
      isOnline: !isCpu,
      isCpu,
      didWin,
      opponentId: mySideVal === 'A' ? bm.team_b_player_id : bm.team_a_player_id,
      typesUsed: extractDistinctTeamTypes(mySlots || []),
    });
  }, [
    battleHookData,
    bm,
    roomId,
    setup.room?.game_mode,
    user?.id,
    battle.teamASlots,
    battle.teamBSlots,
    submitMatchResult,
    grantCrossModeReward,
  ]);

  if (!bm || (bm.phase !== 'completed' && bm.status !== 'completed')) {
    return (
      <div className="max-w-lg mx-auto px-4 sm:px-6 py-12 text-center">
        <div className="pl-glass-card p-8 space-y-4">
          <Swords className="w-10 h-10 text-amber-300 mx-auto" />
          <h1 className="font-display text-xl font-bold text-slate-100">
            Battle Not Completed Yet
          </h1>
          <p className="text-xs text-slate-400">
            {battle.error || 'Complete the 6v6 Pokémon battle to unlock final results.'}
          </p>
          <button
            type="button"
            onClick={() => onNavigate('battle', roomId)}
            className="px-5 py-2.5 rounded-xl bg-amber-400 text-slate-950 font-bold text-xs cursor-pointer"
          >
            Open Battle Arena
          </button>
        </div>
      </div>
    );
  }

  const profileA =
    profileAOverride ||
    walletsByPlayer.get(bm.team_a_player_id)?.player_profiles ||
    membersByPlayer.get(bm.team_a_player_id)?.player_profiles ||
    {};
  const profileB =
    profileBOverride ||
    walletsByPlayer.get(bm.team_b_player_id)?.player_profiles ||
    membersByPlayer.get(bm.team_b_player_id)?.player_profiles ||
    {};

  const trainerA = profileA.display_name || profileA.username || 'Player 1';
  const trainerB =
    profileB.display_name ||
    profileB.username ||
    (bm.team_b_is_cpu ? bm.cpu_trainer_name || 'PokéBot CPU' : 'Player 2');

  const slotsA = Array.isArray(battle.teamASlots) ? battle.teamASlots : [];
  const slotsB = Array.isArray(battle.teamBSlots) ? battle.teamBSlots : [];
  const categoryScore = calculateCategoryBattleScore(slotsA, slotsB);
  const allSlots = [...slotsA, ...slotsB];
  const events = Array.isArray(battle.events) ? battle.events : [];
  const history = Array.isArray(battle.history) ? battle.history : [];
  const report = bm.final_report || {};

  const remA = slotsA.filter((s) => !s.fainted && s.current_hp > 0).length;
  const remB = slotsB.filter((s) => !s.fainted && s.current_hp > 0).length;
  const winnerSide = bm.winner_side || (remA >= remB ? 'A' : 'B');
  const winnerName = winnerSide === 'A' ? trainerA : trainerB;
  const loserName = winnerSide === 'A' ? trainerB : trainerA;
  const winnerProfile = winnerSide === 'A' ? profileA : profileB;
  const loserProfile = winnerSide === 'A' ? profileB : profileA;
  const winnerSlots = winnerSide === 'A' ? slotsA : slotsB;
  const loserSlots = winnerSide === 'A' ? slotsB : slotsA;
  const winnerRemaining = winnerSide === 'A' ? remA : remB;
  const loserRemaining = winnerSide === 'A' ? remB : remA;

  const mySide =
    user?.id && bm.team_a_player_id === user.id
      ? 'A'
      : user?.id && bm.team_b_player_id === user.id
        ? 'B'
        : null;
  const didWin = mySide ? mySide === winnerSide : null;
  const isDefeatView = didWin === false;
  const isVictoryView = didWin === true;

  // Choose the winning team's featured champion Pokémon (prefer active surviving finisher, else top performer)
  const winnerActiveSlotNum =
    winnerSide === 'A' ? bm.team_a_active_slot : bm.team_b_active_slot;
  const featuredWinnerPokemon =
    winnerSlots.find((s) => !s.fainted && s.slot_number === winnerActiveSlotNum) ||
    winnerSlots
      .filter((s) => !s.fainted)
      .sort(
        (x, y) =>
          (Number(y.kos || 0) * 150 + Number(y.damage_dealt || 0)) -
          (Number(x.kos || 0) * 150 + Number(x.damage_dealt || 0))
      )[0] ||
    winnerSlots
      .slice()
      .sort(
        (x, y) =>
          (Number(y.kos || 0) * 150 + Number(y.damage_dealt || 0)) -
          (Number(x.kos || 0) * 150 + Number(x.damage_dealt || 0))
      )[0] ||
    null;

  const dmgDealtA = slotsA.reduce((s, m) => s + Number(m.damage_dealt || 0), 0);
  const dmgDealtB = slotsB.reduce((s, m) => s + Number(m.damage_dealt || 0), 0);
  const critsA = slotsA.reduce((s, m) => s + Number(m.critical_hits || 0), 0);
  const critsB = slotsB.reduce((s, m) => s + Number(m.critical_hits || 0), 0);

  const mvpSlot =
    allSlots.slice().sort((x, y) => (y.kos * 150 + y.damage_dealt) - (x.kos * 150 + x.damage_dealt))[0] ||
    null;
  const topHitEvent =
    events
      .filter((e) => e.event_type === 'attack_hit' || e.type === 'attack_hit')
      .sort((x, y) => Number(y.damage || 0) - Number(x.damage || 0))[0] || null;

  const durationSeconds =
    report.durationSeconds ??
    (bm.started_at && bm.completed_at
      ? Math.max(
          1,
          Math.floor((new Date(bm.completed_at).getTime() - new Date(bm.started_at).getTime()) / 1000)
        )
      : 0);

  const effectiveHostId = hostId || bm.created_by || setup.room?.host_id || null;
  const isHost = Boolean(onRematchOverride || (user?.id && effectiveHostId && user.id === effectiveHostId));
  const battleSizeLabel = `${Math.max(slotsA.length, slotsB.length) || 6}v${Math.max(slotsA.length, slotsB.length) || 6}`;
  const victoryRating = calculateVictoryDifficultyRating({
    isDefeat: isDefeatView,
    winnerSlots,
    loserSlots,
    totalRounds: bm.total_turns ?? bm.current_round ?? null,
    durationSeconds,
  });
  const arenaFinalScoreLabel = `${winnerRemaining} – ${loserRemaining} Remaining (${battleSizeLabel})`;

  const hasRemoteRoom = Boolean(roomId && !String(roomId).startsWith('local-'));
  const resolvedFallbackRoute = hasRemoteRoom
    ? setup.room?.game_mode === 'auction'
      ? 'auction'
      : 'comparison'
    : 'profile';
  const resolvedFallbackParam = hasRemoteRoom ? roomId : null;

  return (
    <div className="relative min-h-[calc(100dvh-4.25rem)] overflow-x-clip">
      <ArenaHeroBackdrop imageUrl="/images/bg-arena-ensemble.jpg" opacityClass="opacity-[0.20]" />

      <div className="relative z-10 max-w-7xl mx-auto px-3 sm:px-6 pt-3 sm:py-6 pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:pb-8 space-y-3.5 sm:space-y-6">
        {!hideBackButton && (
          <div className="hidden md:flex items-center justify-between gap-3">
            <BackButton
              label={onBackToDraftOverride ? backToDraftLabel : 'Back'}
              fallbackRoute={resolvedFallbackRoute}
              fallbackParam={resolvedFallbackParam}
              onClick={onBackToDraftOverride || undefined}
              onNavigate={onNavigate}
            />
          </div>
        )}
        {extraHeroHeader}
        {/* OUTCOME HERO: VICTORY VS DEFEAT PRESENTATION */}
        <section
          className={`relative rounded-2xl border-2 p-3 sm:p-8 shadow-2xl overflow-hidden ${
            isDefeatView
              ? 'bg-gradient-to-br from-[#23121B]/95 via-[#131724]/95 to-[#0D111B]/95 border-rose-500/50'
              : 'bg-gradient-to-br from-[#141F35]/95 via-[#111827]/95 to-[#0D1422]/95 border-amber-400/60'
          }`}
        >
          {!isDefeatView && (
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
              {CONFETTI_PARTICLES.map((p) => (
                <span
                  key={p.id}
                  style={{ left: p.left, animationDelay: p.delay }}
                  className={`animate-battle-confetti absolute top-0 w-2 h-2 rounded-sm ${p.color}`}
                />
              ))}
            </div>
          )}

          <div className="relative z-10 flex flex-col xl:flex-row xl:items-center justify-between gap-3.5 sm:gap-6">
            {/* COMPACT MOBILE HERO HEADER (< 768px — Single VICTORY!/DEFEAT!, zero triple repetition) */}
            <div className="md:hidden flex flex-col items-center text-center space-y-2">
              <div className="flex items-center justify-center gap-2.5">
                <div
                  className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
                    isDefeatView
                      ? 'bg-rose-500/15 border-rose-400/45 text-rose-300'
                      : 'bg-amber-400/15 border-amber-400/50 text-amber-300 shadow-[0_0_18px_rgba(251,191,36,0.25)]'
                  }`}
                >
                  {isDefeatView ? <ShieldAlert className="w-5 h-5" /> : <Trophy className="w-5 h-5" />}
                </div>
                <div className="flex items-center gap-1" aria-label={`${isDefeatView ? 0 : victoryRating.stars} of 3 stars`}>
                  {[1, 2, 3].map((n) => {
                    const earned = !isDefeatView && n <= (victoryRating.stars || 0);
                    return (
                      <Star
                        key={n}
                        className={`w-7 h-7 ${
                          earned
                            ? 'text-amber-300 fill-amber-300 drop-shadow-[0_0_10px_rgba(251,191,36,0.55)]'
                            : 'text-slate-700 fill-slate-800/80'
                        }`}
                      />
                    );
                  })}
                </div>
              </div>

              <h1
                className={`font-display text-2xl font-black tracking-tight uppercase leading-none ${
                  isDefeatView ? 'text-rose-300' : 'text-amber-300'
                }`}
              >
                {isVictoryView ? 'VICTORY!' : isDefeatView ? 'DEFEAT!' : `${winnerName} WINS!`}
              </h1>

              <div className="flex flex-wrap items-center justify-center gap-1.5 text-[10px] font-black uppercase tracking-wider">
                <span className={`px-2 py-0.5 rounded-full border ${isDefeatView ? 'bg-rose-500/15 border-rose-400/40 text-rose-200' : 'bg-amber-400/15 border-amber-400/45 text-amber-200'}`}>
                  {isDefeatView ? '0' : victoryRating.stars}/3 STARS
                </span>
                <span className="px-2 py-0.5 rounded-full bg-slate-900/90 border border-white/15 text-cyan-200 font-mono-num">
                  {arenaFinalScoreLabel} ({battleSizeLabel})
                </span>
                {victoryRating.difficultyLabel && (
                  <span className="px-2 py-0.5 rounded-full bg-slate-900/90 border border-white/15 text-slate-200">
                    {victoryRating.difficultyLabel}
                  </span>
                )}
              </div>

              <p className="text-xs text-slate-300 leading-snug line-clamp-2">
                <strong className={isDefeatView ? 'text-rose-300' : 'text-emerald-300'}>{winnerName}</strong>{' '}
                {isDefeatView ? `defeated ${loserName}` : 'claims the win'} · {winnerRemaining}/{winnerSlots.length || 0} remaining
              </p>
            </div>

            {/* DESKTOP HERO HEADER (md+) */}
            <div className="hidden md:flex flex-row items-center gap-5 min-w-0 flex-1">
              <div
                className={`w-16 h-16 rounded-2xl border flex items-center justify-center shrink-0 ${
                  isDefeatView
                    ? 'bg-rose-500/15 border-rose-400/45 text-rose-300'
                    : 'bg-amber-400/15 border-amber-400/50 text-amber-300 shadow-[0_0_25px_rgba(251,191,36,0.25)]'
                }`}
              >
                {isDefeatView ? <ShieldAlert className="w-8 h-8" /> : <Trophy className="w-8 h-8" />}
              </div>

              <div className="space-y-2.5 min-w-0">
                <VictoryCelebration
                  celebrationKey={`${bm.id || 'local'}:${bm.battle_number ?? 1}:${winnerSide}:${winnerName}:${isDefeatView ? 'defeat' : 'win'}`}
                  winnerName={winnerName}
                  loserName={loserName}
                  winnerIsCpu={winnerSide === 'B' && Boolean(bm.team_b_is_cpu)}
                  isDefeat={isDefeatView}
                  earnedStars={isDefeatView ? 0 : victoryRating.stars}
                  difficultyLabel={victoryRating.difficultyLabel}
                  finalScoreLabel={arenaFinalScoreLabel}
                  headlineText={isVictoryView ? 'VICTORY!' : isDefeatView ? 'DEFEAT' : `${winnerName} WINS!`}
                />

                <div
                  className={`inline-flex items-center gap-2 text-[11px] font-black uppercase tracking-widest ${
                    isDefeatView ? 'text-rose-300' : 'text-amber-300'
                  }`}
                >
                  {isDefeatView ? <Swords className="w-3.5 h-3.5" /> : <Crown className="w-3.5 h-3.5" />}
                  Battle #{bm.battle_number ?? 1} · {battleSizeLabel} Arena Result
                </div>

                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <h1
                    className={`font-display text-3xl sm:text-4xl font-black tracking-tight uppercase ${
                      isDefeatView ? 'text-rose-300' : 'text-amber-300'
                    }`}
                  >
                    {isVictoryView ? 'VICTORY!' : isDefeatView ? 'DEFEAT' : `${winnerName} WINS!`}
                  </h1>
                  <span className="font-display text-lg sm:text-xl font-bold text-slate-100">
                    {isVictoryView
                      ? `${winnerName} claims the arena win`
                      : isDefeatView
                        ? `${winnerName} defeated ${loserName}`
                        : `${winnerRemaining} Pokémon remaining`}
                  </span>
                </div>

                <p className="text-xs sm:text-sm text-slate-300">
                  {isDefeatView ? (
                    <>
                      Winning Trainer:{' '}
                      <strong className="text-amber-300">
                        {winnerName} ({winnerRemaining}/{winnerSlots.length || 0} remaining)
                      </strong>{' '}
                      · Your Squad:{' '}
                      <strong className="text-rose-300">
                        {loserName} ({loserRemaining}/{loserSlots.length || 0} remaining)
                      </strong>{' '}
                      · {bm.total_turns ?? bm.current_round ?? 0} rounds · {durationSeconds}s
                    </>
                  ) : (
                    <>
                      Winning Trainer:{' '}
                      <strong className="text-emerald-300">
                        {winnerName} ({winnerRemaining}/{winnerSlots.length || 0} remaining)
                      </strong>{' '}
                      · Defeated Opponent:{' '}
                      <strong className="text-rose-300">
                        {loserName} ({loserRemaining}/{loserSlots.length || 0} remaining)
                      </strong>{' '}
                      · {bm.total_turns ?? bm.current_round ?? 0} rounds · {durationSeconds}s
                    </>
                  )}
                </p>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#0B0F17]/90 border border-amber-400/35">
                    <img
                      src={getAvatarUrl(winnerProfile.avatar_key, winnerProfile.avatar_url)}
                      alt={winnerName}
                      className="w-6 h-6 rounded-md object-contain bg-slate-900"
                    />
                    <span className="text-xs font-bold text-amber-200">{winnerName}</span>
                    <span className="text-[10px] font-black uppercase tracking-wider text-emerald-300">
                      Champion
                    </span>
                  </div>
                  <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#0B0F17]/75 border border-slate-800 opacity-85">
                    <img
                      src={getAvatarUrl(loserProfile.avatar_key, loserProfile.avatar_url)}
                      alt={loserName}
                      className="w-6 h-6 rounded-md object-contain bg-slate-900 grayscale"
                    />
                    <span className="text-xs font-semibold text-slate-300">{loserName}</span>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-rose-300">
                      Defeated
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {featuredWinnerPokemon && (
              <div
                className={`rounded-2xl border p-3 sm:p-4 flex items-center gap-3 sm:gap-4 w-full md:min-w-[260px] md:max-w-sm shrink-0 ${
                  isDefeatView
                    ? 'bg-[#0B0F17]/90 border-rose-500/35'
                    : 'bg-[#0B0F17]/95 border-amber-400/50 shadow-[0_0_24px_rgba(251,191,36,0.18)]'
                }`}
              >
                <div className="relative shrink-0">
                  <PokemonImage
                    officialArtworkUrl={featuredWinnerPokemon.artwork_url}
                    frontSpriteUrl={featuredWinnerPokemon.sprite_url}
                    alt={featuredWinnerPokemon.pokemon_name}
                    className="w-16 h-16 sm:w-28 sm:h-28 drop-shadow-[0_10px_18px_rgba(0,0,0,0.65)]"
                  />
                </div>
                <div className="min-w-0 flex-1 space-y-1 sm:space-y-1.5">
                  <div className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-widest text-amber-300">
                    <Sparkles className="w-3 h-3" />
                    {isDefeatView ? 'Winning Ace' : 'Winning Pokémon'}
                  </div>
                  <div className="font-display text-base sm:text-lg font-extrabold text-slate-50 truncate">
                    {featuredWinnerPokemon.pokemon_name}
                  </div>
                  <PokemonTypes
                    primaryType={featuredWinnerPokemon.primary_type}
                    secondaryType={featuredWinnerPokemon.secondary_type}
                    size="xs"
                  />
                  <div className="font-mono-num text-[11px] text-slate-300 truncate">
                    {featuredWinnerPokemon.kos ?? 0} KOs · {featuredWinnerPokemon.damage_dealt ?? 0} dmg ·{' '}
                    HP {featuredWinnerPokemon.current_hp}/{featuredWinnerPokemon.max_hp}
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="relative z-10 mt-3.5 sm:mt-6 pt-3.5 sm:pt-5 border-t border-slate-800/80 grid grid-cols-2 md:flex md:flex-wrap gap-2">
            {extraActions}
            {isHost && (
              <button
                type="button"
                disabled={battle.actionLoading}
                onClick={async () => {
                  if (onRematchOverride) {
                    onRematchOverride();
                    return;
                  }
                  await battle.initializeBattle({ rematch: true });
                  onNavigate('battle', roomId);
                }}
                className="h-10 md:h-auto inline-flex items-center justify-center gap-1.5 px-3 md:px-4 md:py-2 rounded-xl bg-emerald-400 text-slate-950 font-extrabold text-xs hover:bg-emerald-300 disabled:opacity-50 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{battle.actionLoading ? 'Starting...' : 'Rematch'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => (onBackToDraftOverride ? onBackToDraftOverride() : onNavigate('draft', roomId))}
              className="h-10 md:h-auto inline-flex items-center justify-center gap-1.5 px-3 md:px-4 md:py-2 rounded-xl bg-amber-400/15 border border-amber-400/45 text-xs font-bold text-amber-200 hover:bg-amber-400/25 cursor-pointer"
            >
              <Swords className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{backToDraftLabel}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowHistory((h) => !h)}
              className="h-10 md:h-auto inline-flex items-center justify-center gap-1.5 px-3 md:px-4 md:py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs font-semibold text-amber-300 hover:border-amber-400/50 cursor-pointer"
            >
              <History className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Battle History ({history.length || 1})</span>
            </button>
            {!hideCompareButton && (
              <button
                type="button"
                onClick={() => (onCompareTeamsOverride ? onCompareTeamsOverride() : onNavigate('team-compare', roomId))}
                className="h-10 md:h-auto inline-flex items-center justify-center gap-1.5 px-3 md:py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs font-semibold text-slate-200 cursor-pointer"
              >
                <GitCompare className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                <span className="truncate">Compare Teams</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => (onExitOverride ? onExitOverride() : onNavigate('home'))}
              className="col-span-2 md:col-span-1 h-9 md:h-auto inline-flex items-center justify-center gap-1.5 px-3 md:py-2 rounded-xl bg-slate-900/80 border border-slate-800 text-xs text-slate-300 hover:text-slate-100 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
              <span>Game Home</span>
            </button>
          </div>
        </section>

        {/* ROOM BATTLE HISTORY PANEL */}
        {showHistory && history.length > 0 && (
          <section className="pl-glass-card p-5 space-y-3">
            <h2 className="font-display text-sm font-bold uppercase tracking-wider text-amber-300">
              Room Battle History ({history.length})
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
              {history.map((h) => (
                <div
                  key={h.id}
                  className="pl-glass-inset p-3 space-y-1"
                >
                  <div className="flex items-center justify-between font-bold text-slate-100">
                    <span>Battle #{h.battle_number}</span>
                    <span className="text-emerald-300">
                      Team {h.winner_side} Won ({h.team_a_remaining}–{h.team_b_remaining})
                    </span>
                  </div>
                  <div className="text-[11px] font-mono-num text-slate-400">
                    {h.total_turns} rounds · {h.mode} mode
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        <section className="battle-scorecard rounded-2xl bg-[#111827]/95 border border-amber-400/35 p-3 sm:p-5 space-y-3 sm:space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5 sm:gap-3">
            <div>
              <div className="text-[10px] font-black uppercase tracking-[0.2em] text-amber-300">Pokémon Stat Clash</div>
              <h2 className="font-display text-lg sm:text-xl font-extrabold text-slate-50">Category Points</h2>
              <p className="hidden sm:block text-xs text-slate-400">Aggregate drafted-team stats across the categories used for the final scorecard.</p>
            </div>
            {/* Compact zero-overflow mobile score banners */}
            <div className="grid grid-cols-[1fr_auto_1fr] md:flex items-center gap-2 font-mono-num font-black text-xs sm:text-lg w-full md:w-auto">
              <span className="px-2.5 py-2 sm:px-3 sm:py-1.5 rounded-xl bg-amber-400 text-slate-950 flex items-center justify-between gap-1.5 min-w-0">
                <span className="truncate">{trainerA}</span>
                <span className="shrink-0">{categoryScore.points.A}</span>
              </span>
              <span className="text-slate-500 text-center">—</span>
              <span className="px-2.5 py-2 sm:px-3 sm:py-1.5 rounded-xl bg-rose-500 text-white flex items-center justify-between gap-1.5 min-w-0">
                <span className="shrink-0">{categoryScore.points.B}</span>
                <span className="truncate text-right">{trainerB}</span>
              </span>
            </div>
          </div>

          {/* Mobile 4-Column Fixed Grid (100% fits inside 360px with zero horizontal cutoff) */}
          <div data-testid="mobile-category-points-grid" className="md:hidden space-y-1">
            <div className="grid grid-cols-[1.2fr_1fr_1fr_auto] gap-1.5 px-2 py-1 text-[10px] font-black uppercase tracking-wider text-slate-400 border-b border-slate-800">
              <div>Category</div>
              <div className="text-center text-amber-300 truncate">You</div>
              <div className="text-center text-rose-300 truncate">Opp</div>
              <div className="text-center w-6">Win</div>
            </div>
            {categoryScore.categories.map((category) => (
              <div
                key={`mob-cat-${category.key}`}
                className="grid grid-cols-[1.2fr_1fr_1fr_auto] gap-1.5 items-center px-2 py-2 rounded-lg bg-slate-900/60 border border-white/5 text-xs"
              >
                <div className="font-bold text-slate-200 truncate">{category.label}</div>
                <div
                  className={`text-center font-mono-num font-bold ${
                    category.winner === 'A' ? 'text-amber-300' : 'text-slate-400'
                  }`}
                >
                  {category.a}
                </div>
                <div
                  className={`text-center font-mono-num font-bold ${
                    category.winner === 'B' ? 'text-rose-300' : 'text-slate-400'
                  }`}
                >
                  {category.b}
                </div>
                <div className="w-6 flex items-center justify-center">
                  {category.winner === 'A' ? (
                    <span className="w-5 h-5 rounded-full bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 flex items-center justify-center">
                      <Check className="w-3 h-3 stroke-[3]" />
                    </span>
                  ) : category.winner === 'B' ? (
                    <span className="w-5 h-5 rounded-full bg-rose-500/20 border border-rose-400/50 text-rose-300 flex items-center justify-center">
                      <X className="w-3 h-3 stroke-[3]" />
                    </span>
                  ) : (
                    <span className="text-[11px] font-bold text-slate-500">—</span>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Category Points Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full min-w-[520px] text-xs">
              <thead><tr className="text-[10px] uppercase tracking-wider text-slate-500"><th className="text-left py-2">Category</th><th className="text-right py-2">{trainerA}</th><th className="text-center py-2">Winner</th><th className="text-left py-2">{trainerB}</th></tr></thead>
              <tbody>{categoryScore.categories.map((category) => <tr key={category.key} className="border-t border-slate-800/80"><td className="py-2.5 font-bold text-slate-200">{category.label}</td><td className={`py-2.5 text-right font-mono-num font-bold ${category.winner === 'A' ? 'text-amber-300' : 'text-slate-400'}`}>{category.a}</td><td className="py-2.5 text-center font-black text-slate-500">{category.winner === 'tie' ? 'TIE' : category.winner === 'A' ? '◀' : '▶'}</td><td className={`py-2.5 font-mono-num font-bold ${category.winner === 'B' ? 'text-rose-300' : 'text-slate-400'}`}>{category.b}</td></tr>)}</tbody>
            </table>
          </div>
        </section>

        {/* HIGHLIGHTS: MVP, MOST DAMAGING MOVE, CRITICAL HITS */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="pl-glass-card p-4 flex items-center gap-3">
            <Award className="w-8 h-8 text-amber-300 shrink-0" />
            <div>
              <div className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">
                MVP Pokémon
              </div>
              <div className="font-display text-sm font-bold text-slate-100">
                {mvpSlot?.pokemon_name || report.mvpPokemon?.pokemonName || 'N/A'}
              </div>
              <div className="text-[11px] font-mono-num text-slate-400">
                {mvpSlot?.kos ?? 0} KOs · {mvpSlot?.damage_dealt ?? 0} total damage
              </div>
            </div>
          </div>

          <div className="pl-glass-card p-4 flex items-center gap-3">
            <Flame className="w-8 h-8 text-rose-400 shrink-0" />
            <div>
              <div className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">
                Most Damaging Move
              </div>
              <div className="font-display text-sm font-bold text-slate-100">
                {topHitEvent?.move_name || report.mostDamagingMove?.moveName || 'N/A'}
              </div>
              <div className="text-[11px] font-mono-num text-slate-400">
                {topHitEvent?.damage ?? report.mostDamagingMove?.damage ?? 0} single-hit damage
              </div>
            </div>
          </div>

          <div className="pl-glass-card p-4 flex items-center gap-3">
            <Zap className="w-8 h-8 text-fuchsia-300 shrink-0" />
            <div>
              <div className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">
                Critical-Hit Statistics
              </div>
              <div className="font-display text-sm font-bold text-slate-100 font-mono-num">
                {trainerA}: {critsA} · {trainerB}: {critsB}
              </div>
              <div className="text-[11px] font-mono-num text-slate-400">
                Total Damage: {dmgDealtA} vs {dmgDealtB}
              </div>
            </div>
          </div>
        </section>

        {/* INDIVIDUAL POKÉMON PERFORMANCE ROSTERS */}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {[
            { key: 'A', trainer: trainerA, profile: profileA, slots: slotsA, won: winnerSide === 'A', dmg: dmgDealtA },
            { key: 'B', trainer: trainerB, profile: profileB, slots: slotsB, won: winnerSide === 'B', dmg: dmgDealtB },
          ].map((side) => (
            <div
              key={side.key}
              className={`rounded-2xl bg-[#111827]/95 border p-5 space-y-4 ${
                side.won ? 'border-emerald-400/50' : 'border-slate-800'
              }`}
            >
              <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-800">
                <div className="flex items-center gap-3">
                  <img
                    src={getAvatarUrl(side.profile.avatar_key, side.profile.avatar_url)}
                    alt={side.trainer}
                    className="w-10 h-10 pl-glass-inset p-1 object-contain"
                  />
                  <div>
                    <div className="font-display text-base font-bold text-slate-50 flex items-center gap-2">
                      {side.trainer}
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-black uppercase ${
                          side.won ? 'bg-emerald-400/20 text-emerald-300' : 'bg-rose-500/15 text-rose-300'
                        }`}
                      >
                        {side.won ? 'Winner' : 'Loser'}
                      </span>
                    </div>
                    <div className="font-mono-num text-xs text-slate-400">
                      {side.slots.filter((s) => !s.fainted).length}/{side.slots.length} Remaining · {side.dmg} Damage Dealt
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {side.slots.map((mon) => (
                  <div
                    key={mon.slot_number}
                    className={`rounded-xl border p-3 space-y-2 ${
                      mon.fainted
                        ? 'bg-[#0B0F17]/60 border-slate-800/70 opacity-75'
                        : 'bg-[#0B0F17] border-emerald-500/35'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <PokemonImage
                        officialArtworkUrl={mon.artwork_url}
                        frontSpriteUrl={mon.sprite_url}
                        alt={mon.pokemon_name}
                        className={`w-12 h-12 shrink-0 ${mon.fainted ? 'grayscale' : ''}`}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-display text-xs font-bold text-slate-100 truncate">
                            {mon.pokemon_name}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                              mon.fainted ? 'bg-rose-500/15 text-rose-300' : 'bg-emerald-500/15 text-emerald-300'
                            }`}
                          >
                            {mon.fainted ? 'Fainted' : 'Survived'}
                          </span>
                        </div>
                        <PokemonTypes primaryType={mon.primary_type} secondaryType={mon.secondary_type} size="sm" />
                        <div className="font-mono-num text-[10px] text-slate-400 mt-1">
                          HP {mon.current_hp}/{mon.max_hp} · {mon.kos} KO · {mon.damage_dealt} dmg · {mon.critical_hits} crits
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </section>

        {/* COMPLETE CHRONOLOGICAL BATTLE TIMELINE */}
        <section className="pl-glass-card p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-sm font-bold uppercase tracking-wider text-slate-200 flex items-center gap-2">
              <Clock className="w-4 h-4 text-amber-300" />
              Complete Battle Timeline ({events.length} events)
            </h2>
            <button
              type="button"
              onClick={() => setShowFullLog((s) => !s)}
              className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs font-semibold text-slate-200 hover:border-amber-400/50 cursor-pointer"
            >
              {showFullLog ? 'Show Compact Timeline' : 'Expand Full Timeline'}
            </button>
          </div>

          <div className={`${showFullLog ? 'max-h-[540px]' : 'max-h-56'} overflow-y-auto space-y-1.5 pr-1 text-xs`}>
            {events.map((evt) => (
              <div
                key={evt.id || evt.seq}
                className="rounded-lg bg-[#0B0F17] border border-slate-800/80 px-3 py-1.5 flex items-center justify-between gap-2 text-slate-300"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-mono-num text-[10px] px-1.5 py-0.5 rounded bg-slate-900 text-amber-300 font-bold shrink-0">
                    R{evt.round_number ?? 0}
                  </span>
                  <span className="truncate">{evt.message}</span>
                </div>
                {evt.damage > 0 && (
                  <span className="font-mono-num text-[10px] font-bold text-rose-300 shrink-0">
                    -{evt.damage} HP
                  </span>
                )}
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
