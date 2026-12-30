import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Coins,
  Crown,
  Flame,
  Gavel,
  GitCompare,
  Home,
  Loader2,
  Lock,
  Minus,
  Monitor,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Swords,
  Trophy,
} from 'lucide-react';
import AuctionBackdrop from '../components/auction/AuctionBackdrop.jsx';
import BackButton from '../components/BackButton.jsx';
import PokemonImage from '../components/PokemonImage.jsx';
import PokemonTypes from '../components/PokemonTypes.jsx';
import LocalAuctionSetupPanel from '../components/auction/LocalAuctionSetupPanel.jsx';
import ClassicBattleView from '../components/battle/classic/ClassicBattleView.jsx';
import AutoBattleArena from '../components/draft/AutoBattleArena.tsx';
import BattleModeModal from '../components/draft/BattleModeModal.tsx';
import { estimateDraftPokemonCp } from '../components/draft/DraftArenaView.jsx';
import { useAuth } from '../hooks/useAuth.jsx';
import { useNavigationHistory } from '../hooks/useNavigationHistory.jsx';
import { useProgression } from '../hooks/useProgression.jsx';
import { extractDistinctTeamTypes } from '../progression/xpEngine.js';
import { useLocalInteractiveBattle } from '../hooks/useLocalInteractiveBattle.js';
import { fetchPokemonDetail } from '../services/pokemonService.js';
import { fetchSinglePokemonForLocalReveal } from '../services/randomSelectionService.js';
import { playSound } from '../services/soundManager.js';
import { playMatchStartOnce, playPokemonCry, playSfx } from '../lib/audioEngine.ts';
import { formatCoins } from '../utils/auctionConfig.js';
import {
  advanceAfterLocalLotResult,
  attachPokemonToCurrentLocalLot,
  clearLocalAuctionState,
  confirmLocalAuctionHandoff,
  createLocalAuctionSession,
  createRematchLocalAuctionSession,
  getAuctionMinimumAllowedBid,
  getLocalAuctionBattleReadiness,
  getNextLocalAuctionPokemonId,
  getSavedLocalAuctionSummary,
  handleLocalBidderTimeout,
  loadLocalAuctionState,
  saveLocalAuctionState,
  submitLocalAuctionBid,
  validateLocalAuctionBid,
} from '../utils/localAuctionEngine.js';
import BattlePreparationPage from './BattlePreparationPage.jsx';
import BattleResultsPage from './BattleResultsPage.jsx';
import PokemonBattleArena from './PokemonBattleArena.jsx';
import { useBattleFinaleHold } from '../components/battle/animations/BattleAnimationController.js';
import { TeamComparisonView } from './TeamComparisonPage.jsx';

function buildAuctionTournamentStandings(players = [], matchOutcomes = {}) {
  const table = players.map((p, idx) => ({
    id: p.id,
    name: p.name,
    orderIndex: idx,
    played: 0,
    wins: 0,
    losses: 0,
    ties: 0,
    points: 0,
    diff: 0,
  }));
  const rowById = new Map(table.map((r) => [r.id, r]));

  for (const m of Object.values(matchOutcomes)) {
    if (!m) continue;
    const rowA = rowById.get(m.playerAId);
    const rowB = rowById.get(m.playerBId);
    if (!rowA || !rowB) continue;
    rowA.played += 1;
    rowB.played += 1;
    rowA.diff += (m.scoreA || 0) - (m.scoreB || 0);
    rowB.diff += (m.scoreB || 0) - (m.scoreA || 0);
    if (m.scoreA > m.scoreB) {
      rowA.wins += 1;
      rowA.points += 3;
      rowB.losses += 1;
    } else if (m.scoreB > m.scoreA) {
      rowB.wins += 1;
      rowB.points += 3;
      rowA.losses += 1;
    } else {
      rowA.ties += 1;
      rowB.ties += 1;
      rowA.points += 1;
      rowB.points += 1;
    }
  }

  return table.sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    if (b.wins !== a.wins) return b.wins - a.wins;
    if (b.diff !== a.diff) return b.diff - a.diff;
    return a.orderIndex - b.orderIndex;
  });
}

function AuctionTournamentHeader({
  players = [],
  pairings = [],
  matchIdx = 0,
  outcomes = {},
  onSelectMatch,
}) {
  if (pairings.length <= 1) return null;
  const standings = buildAuctionTournamentStandings(players, outcomes);
  const allDone = Object.keys(outcomes).length >= pairings.length;

  return (
    <div className="rounded-2xl bg-[#0D1320]/95 border border-amber-400/40 p-4 space-y-3 shadow-xl">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-2 text-xs font-black uppercase tracking-widest text-amber-300">
          <Trophy className="w-4 h-4" />
          Auction Round-Robin Tournament · Match {matchIdx + 1} of {pairings.length}
        </div>
        {allDone && standings[0] && (
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400 text-slate-950 text-xs font-black uppercase">
            <Crown className="w-3.5 h-3.5" /> Champion: {standings[0].name} ({standings[0].points} pts)
          </div>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {pairings.map(([idxA, idxB], i) => {
          const pA = players[idxA];
          const pB = players[idxB];
          const done = outcomes[i];
          const active = i === matchIdx;
          return (
            <button
              key={`${pA?.id}-${pB?.id}-${i}`}
              type="button"
              onClick={() => onSelectMatch(i)}
              className={`px-3 py-1.5 rounded-xl border text-[11px] font-bold cursor-pointer transition-colors ${
                active
                  ? 'bg-amber-400 text-slate-950 border-amber-300'
                  : done
                    ? 'bg-emerald-500/15 text-emerald-200 border-emerald-400/40'
                    : 'bg-slate-900/90 text-slate-300 border-slate-700 hover:border-slate-500'
              }`}
            >
              M{i + 1}: {pA?.name} vs {pB?.name}
              {done ? ` (${done.scoreA}-${done.scoreB})` : ''}
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
        {standings.map((row, rankIdx) => (
          <div
            key={row.id}
            className="rounded-xl bg-[#080D18] border border-slate-800 px-3 py-2 flex items-center justify-between gap-2"
          >
            <div className="truncate font-bold text-slate-100">
              #{rankIdx + 1} {row.name}
            </div>
            <div className="font-mono-num text-[11px] text-amber-300 font-black shrink-0">
              {row.wins}W-{row.losses}L ({row.points}p)
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function toAuctionClassicRoster(entries = []) {
  return (entries || []).map((entry) => {
    const p = entry?.pokemon || entry || {};
    const stats = p.pokemon_stats || p.base_stats || {};
    const abilities = Array.isArray(p.pokemon_abilities) ? p.pokemon_abilities : [];
    const firstAbility = abilities[0]?.abilities?.display_name || entry?.ability_display_name || null;
    return {
      pokemon_id: entry?.pokemon_id || p.id,
      pokemon_name: p.display_name || p.name || 'Pokémon',
      display_name: p.display_name || p.name || 'Pokémon',
      primary_type: p.primary_type || entry?.primary_type || null,
      secondary_type: p.secondary_type || entry?.secondary_type || null,
      artwork_url: p.official_artwork_url || p.artwork_url || entry?.artwork_url || null,
      sprite_url: p.front_default_sprite || p.sprite_url || entry?.sprite_url || null,
      base_stats: stats,
      pokemon_stats: stats,
      pokemon_abilities: abilities,
      pokemon_moves: Array.isArray(p.pokemon_moves) ? p.pokemon_moves : [],
      ability_display_name: firstAbility,
      purchase_price: entry?.purchase_price ?? 0,
    };
  });
}

function LocalAuctionArenaStage({
  playerA,
  playerB,
  teamAEntries,
  teamBEntries,
  matchKey,
  typeMatrix,
  tournamentHeader = null,
  extraResultActions = null,
  onMatchComplete = null,
  onBackToSummary,
  onRematchAuction,
  onCompareTeams,
  onExit,
}) {
  const battle = useLocalInteractiveBattle({
    matchKey,
    teamAEntries,
    teamBEntries,
    playerA,
    playerB,
    vsCpu: false,
    cpuDifficulty: 'normal',
    typeMatrix,
  });

  const reportedDoneRef = useRef(null);
  const bm = battle.battleMatch;

  useEffect(() => {
    if (
      bm &&
      (bm.phase === 'completed' || bm.status === 'completed') &&
      onMatchComplete &&
      reportedDoneRef.current !== bm.id
    ) {
      reportedDoneRef.current = bm.id;
      const aliveA = battle.teamASlots.filter((s) => !s.fainted && s.current_hp > 0).length;
      const aliveB = battle.teamBSlots.filter((s) => !s.fainted && s.current_hp > 0).length;
      onMatchComplete({
        playerAId: playerA.id,
        playerBId: playerB.id,
        scoreA: bm.winner_side === 'A' ? Math.max(1, aliveA) : aliveA,
        scoreB: bm.winner_side === 'B' ? Math.max(1, aliveB) : aliveB,
      });
    }
  }, [bm, battle.teamASlots, battle.teamBSlots, onMatchComplete, playerA.id, playerB.id]);

  const profileA = useMemo(
    () => ({ display_name: playerA.name, username: `P${playerA.slotOrder || 1}` }),
    [playerA]
  );
  const profileB = useMemo(
    () => ({ display_name: playerB.name, username: `P${playerB.slotOrder || 2}` }),
    [playerB]
  );

  const { holdingFinale, skipFinale } = useBattleFinaleHold(bm);

  if (!bm) {
    return (
      <div className="max-w-5xl mx-auto p-12 text-center text-slate-300 flex items-center justify-center gap-2">
        <Loader2 className="w-5 h-5 animate-spin text-amber-400" /> Preparing Interactive Battle Arena…
      </div>
    );
  }

  if (bm.phase === 'preparation' || bm.phase === 'lead_selection') {
    return (
      <div className="relative isolate min-h-dvh overflow-x-hidden bg-[#070b14]">
        <AuctionBackdrop />
        <div className="relative z-20 space-y-4">
          {tournamentHeader && (
            <div className="max-w-[1440px] mx-auto px-4 sm:px-6 pt-4">{tournamentHeader}</div>
          )}
          <BattlePreparationPage
            battle={battle}
            profileA={profileA}
            profileB={profileB}
            currentUserId={battle.hotSeatPlayerId}
            onNavigate={onBackToSummary}
            onBack={onBackToSummary}
            onExit={onExit}
            backLabel="Choose Battle Mode"
            hideBackdrop
          />
        </div>
      </div>
    );
  }

  if ((bm.phase === 'completed' || bm.status === 'completed') && !holdingFinale) {
    return (
      <BattleResultsPage
        roomId={`local-${matchKey}`}
        typeMatrix={typeMatrix}
        onNavigate={onBackToSummary}
        battleHookData={battle}
        profileAOverride={profileA}
        profileBOverride={profileB}
        onRematchOverride={onRematchAuction}
        onBackToDraftOverride={onBackToSummary}
        onCompareTeamsOverride={onCompareTeams}
        onExitOverride={onExit}
        extraHeroHeader={tournamentHeader}
        extraActions={extraResultActions}
        backToDraftLabel="Auction Summary"
      />
    );
  }

  return (
    <div className="relative isolate min-h-dvh overflow-x-hidden bg-[#070b14]">
      <AuctionBackdrop />
      <div className="relative z-20 space-y-4">
        {tournamentHeader && (
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 pt-4">{tournamentHeader}</div>
        )}
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 pt-2">
          <div className="rounded-xl bg-amber-400/15 border border-amber-400/45 px-4 py-2 text-center text-xs font-extrabold uppercase tracking-wider text-amber-200 flex items-center justify-center gap-2">
            <Swords className="w-4 h-4 text-amber-300" />
            One-Device Turn:{' '}
            {(battle.hotSeatSide || battle.mySide) === 'A' ? playerA.name : playerB.name} — Choose Move or Switch
          </div>
        </div>
        <PokemonBattleArena
          key={bm.id || matchKey}
          battle={battle}
          profileA={profileA}
          profileB={profileB}
          onNavigate={onBackToSummary}
          onBack={onBackToSummary}
          backLabel="Choose Battle Mode"
          roomId={`local-${matchKey}`}
          onFinaleContinue={skipFinale}
          hideBackdrop
        />
      </div>
    </div>
  );
}

export default function LocalAuctionPage({ param = null, typeMatrix = [], onNavigate }) {
  const { activeTrainer, isGuest, recordGuestResult } = useAuth();
  const navHistory = useNavigationHistory();
  const { submitMatchResult } = useProgression();
  const wantsResume = param === 'resume' || param === 'active' || !param;
  const parsedCount = Number.parseInt(param, 10);
  const initialCount =
    Number.isInteger(parsedCount) && parsedCount >= 2 && parsedCount <= 4 ? parsedCount : 2;

  const [session, setSession] = useState(() => {
    const saved = loadLocalAuctionState();
    if (wantsResume && saved) return saved;
    if (param === 'active' && saved) return saved;
    return null;
  });
  const [savedSummary, setSavedSummary] = useState(() => getSavedLocalAuctionSummary());
  const [subView, setSubView] = useState('auction'); // 'auction' | 'classic' | 'arena' | 'auto-battle' | 'team-compare'
  const [autoBattleSpeed, setAutoBattleSpeed] = useState(1);
  const [auctionModalOpen, setAuctionModalOpen] = useState(false);
  const autoOpenedAuctionModalRef = useRef(false);
  const [matchIdx, setMatchIdx] = useState(0);
  const [rrOutcomesByMode, setRrOutcomesByMode] = useState({ classic: {}, arena: {} });
  const [hydratedTeams, setHydratedTeams] = useState(null);
  const [hydratingBattle, setHydratingBattle] = useState(false);

  const [bidAmount, setBidAmount] = useState(0);
  const [bidError, setBidError] = useState(null);
  const [advancingLot, setAdvancingLot] = useState(false);
  const [lotSecondsLeft, setLotSecondsLeft] = useState(20);
  const timeoutHandledKeyRef = useRef(null);

  useEffect(() => {
    if (session) {
      saveLocalAuctionState(session);
      setSavedSummary(getSavedLocalAuctionSummary());
    }
  }, [session]);

  // Hydrate missing Pokémon snapshot for restored lots cleanly
  useEffect(() => {
    if (!session || session.phase !== 'bidding' || !session.currentLot) return;
    if (session.currentLot.pokemon || !session.currentLot.pokemonId) return;
    fetchSinglePokemonForLocalReveal(session.currentLot.pokemonId)
      .then((poke) => {
        if (poke) setSession((prev) => attachPokemonToCurrentLocalLot(prev, poke));
      })
      .catch(() => {});
  }, [session]);

  // Reset bid input & turn countdown cleanly when handoff confirms for an active bidder
  const activeLotId = session?.currentLot?.id || null;
  const activeRebidRound = session?.currentLot?.rebidRound || 0;
  const activeBidderId = session?.currentLot?.activeBidderId || null;
  const handoffConfirmed = Boolean(session?.handoffConfirmed);

  useEffect(() => {
    if (!session || session.phase !== 'bidding' || !handoffConfirmed || !activeBidderId) {
      return;
    }
    const { minRequired, availableBalance, canAffordMin } = getAuctionMinimumAllowedBid(
      session,
      activeBidderId
    );
    setBidAmount(canAffordMin ? Math.min(availableBalance, minRequired) : 0);
    setBidError(null);
    setLotSecondsLeft(session.lotDurationSeconds || 20);
    timeoutHandledKeyRef.current = null;
  }, [
    session?.id,
    session?.phase,
    activeLotId,
    activeRebidRound,
    activeBidderId,
    handoffConfirmed,
    session?.lotDurationSeconds,
  ]);

  // Countdown tick ONLY while a player has confirmed handoff & private controls are active
  useEffect(() => {
    if (
      !session ||
      session.phase !== 'bidding' ||
      !handoffConfirmed ||
      !activeBidderId ||
      subView !== 'auction'
    ) {
      return undefined;
    }
    if (lotSecondsLeft <= 0) {
      const turnKey = `${session.id}:${activeLotId}:${activeRebidRound}:${activeBidderId}`;
      if (timeoutHandledKeyRef.current === turnKey) return undefined;
      timeoutHandledKeyRef.current = turnKey;
      setSession((prev) => handleLocalBidderTimeout(prev));
      return undefined;
    }
    const timer = setTimeout(() => {
      setLotSecondsLeft((s) => Math.max(0, s - 1));
    }, 1000);
    return () => clearTimeout(timer);
  }, [
    session,
    handoffConfirmed,
    activeBidderId,
    activeLotId,
    activeRebidRound,
    lotSecondsLeft,
    subView,
  ]);

  const hydrateTeamsForBattle = useCallback(async () => {
    if (!session) return {};
    if (hydratedTeams) return hydratedTeams;
    setHydratingBattle(true);
    try {
      const uniqueIds = Array.from(
        new Set(
          session.players.flatMap((p) =>
            (session.teamsByPlayer[p.id] || []).map((slot) => Number(slot.pokemon_id))
          )
        )
      );
      const detailMap = new Map();
      await Promise.allSettled(
        uniqueIds.map(async (pid) => {
          const full = await fetchPokemonDetail(pid);
          if (full?.id) detailMap.set(pid, full);
        })
      );
      const nextMap = {};
      for (const p of session.players) {
        nextMap[p.id] = (session.teamsByPlayer[p.id] || []).map((slot) => ({
          ...slot,
          pokemon: detailMap.get(Number(slot.pokemon_id)) || slot.pokemon,
        }));
      }
      setHydratedTeams(nextMap);
      return nextMap;
    } finally {
      setHydratingBattle(false);
    }
  }, [session, hydratedTeams]);

  const handleStartAuction = (config) => {
    const created = createLocalAuctionSession(config);
    saveLocalAuctionState(created);
    setSession(created);
    playMatchStartOnce(`local-auction:${created?.id || Date.now()}`, { forceGesture: true });
    setHydratedTeams(null);
    setMatchIdx(0);
    setRrOutcomesByMode({ classic: {}, arena: {} });
    setSubView('auction');
    setBidError(null);
  };

  const handleResumeSaved = () => {
    const saved = loadLocalAuctionState();
    if (!saved) return;
    setSession(saved);
    setSubView('auction');
  };

  const handleClearSaved = () => {
    clearLocalAuctionState();
    setSavedSummary(null);
  };

  const handleConfirmHandoff = () => {
    if (!session) return;
    playSound('click', { forceGesture: true });
    setSession((prev) => confirmLocalAuctionHandoff(prev));
  };

  const handleSubmitBidOrPass = ({ isPass = false }) => {
    if (!session || !activeBidderId) return;
    const check = validateLocalAuctionBid(session, activeBidderId, bidAmount, { isPass });
    if (!check.valid) {
      playSound('warning', { forceGesture: true });
      setBidError(check.reason);
      return;
    }
    const priorBids = Array.isArray(session.currentLot?.bids) ? session.currentLot.bids.length : 0;
    playSound(isPass ? 'click' : 'auctionBid', { forceGesture: true, bidCount: priorBids + 1 });
    setBidError(null);
    setSession((prev) =>
      submitLocalAuctionBid(prev, {
        playerId: activeBidderId,
        amount: check.amount,
        isPass,
      })
    );
  };

  // Play wooden gavel + celebratory chord + Pokémon cry when an auction lot is won
  const lastLotAudioKeyRef = useRef(null);
  useEffect(() => {
    if (session?.phase !== 'lot_result' || !session?.lastSettledLot) return;
    const lot = session.lastSettledLot;
    const key = `${lot.lotNumber || 0}:${lot.status || ''}:${lot.pokemonId || ''}`;
    if (lastLotAudioKeyRef.current === key) return;
    lastLotAudioKeyRef.current = key;
    if (lot.status === 'sold') {
      playSfx('auctionSold', { forceGesture: true });
      const wonId = lot.pokemon?.species_id || lot.pokemon?.id || lot.pokemonId;
      if (wonId) {
        window.setTimeout(() => playPokemonCry(wonId, 0.85), 140);
      }
    }
  }, [session?.phase, session?.lastSettledLot]);

  const handleAdvanceAfterLotResult = async () => {
    if (!session || advancingLot) return;
    setAdvancingLot(true);
    try {
      const nextId = getNextLocalAuctionPokemonId(session);
      const allFull = session.players.every(
        (p) => (session.teamsByPlayer?.[p.id] || []).length >= session.teamSize
      );
      const lotsExhausted =
        Number(session.currentLot?.lotNumber || 1) >= Number(session.auctionCount || 1);
      let nextPokemon = null;
      if (!allFull && !lotsExhausted && nextId) {
        nextPokemon = await fetchSinglePokemonForLocalReveal(nextId);
      }
      playSound('turnChange', { forceGesture: true });
      setSession((prev) => advanceAfterLocalLotResult(prev, nextPokemon));
    } catch (err) {
      setBidError(err.message || 'Could not load the next auction Pokémon.');
    } finally {
      setAdvancingLot(false);
    }
  };

  const handleRematchAuction = async () => {
    if (!session) return;
    let next = createRematchLocalAuctionSession(session);
    try {
      const firstId = next.deckIds?.[0];
      if (firstId) {
        const poke = await fetchSinglePokemonForLocalReveal(firstId);
        next = attachPokemonToCurrentLocalLot(next, poke);
      }
    } catch {
      // Fallback hydration effect recovers cleanly
    }
    saveLocalAuctionState(next);
    setSession(next);
    setHydratedTeams(null);
    setMatchIdx(0);
    setRrOutcomesByMode({ classic: {}, arena: {} });
    setSubView('auction');
    setBidError(null);
  };

  // Auto-open the shared 3-card BattleModeModal once right when the auction finishes
  useEffect(() => {
    if (session?.phase === 'auction_complete') {
      if (!autoOpenedAuctionModalRef.current) {
        autoOpenedAuctionModalRef.current = true;
        setAuctionModalOpen(true);
      }
    } else {
      autoOpenedAuctionModalRef.current = false;
      setAuctionModalOpen(false);
    }
  }, [session?.phase]);

  const handleLaunchBattleMode = async (mode, opts = undefined) => {
    await hydrateTeamsForBattle();
    setAuctionModalOpen(false);
    setMatchIdx(0);
    if (mode === 'auto-battle') {
      setAutoBattleSpeed(opts?.speed === 2 ? 2 : 1);
      setSubView('auto-battle');
      return;
    }
    setSubView(mode === 'arena' ? 'arena' : 'classic');
  };

  const handleOpenCompareTeams = async () => {
    await hydrateTeamsForBattle();
    setSubView('team-compare');
  };

  // SETUP SCREEN
  if (!session) {
    return (
      <div className="relative isolate min-h-dvh bg-[#070b14] pt-4 overflow-hidden">
        <AuctionBackdrop />
        <div className="relative z-20">
          <LocalAuctionSetupPanel
            initialPlayerCount={initialCount}
            defaultPlayerOneName={activeTrainer?.displayName || ''}
            savedSummary={savedSummary}
            onResumeSaved={handleResumeSaved}
            onClearSaved={handleClearSaved}
            onStartAuction={handleStartAuction}
            onBack={() =>
              navHistory?.goBack ? navHistory.goBack('auction-hub') : onNavigate('auction-hub')
            }
          />
        </div>
      </div>
    );
  }

  if (hydratingBattle) {
    return (
      <div className="relative isolate min-h-dvh bg-[#070b14]">
        <AuctionBackdrop />
        <div className="relative z-20 max-w-5xl mx-auto p-12 text-center text-slate-300 flex items-center justify-center gap-2">
          <Loader2 className="w-5 h-5 animate-spin text-amber-400" /> Loading Pokédex Movesets for Battle…
        </div>
      </div>
    );
  }

  const readiness = getLocalAuctionBattleReadiness(session);
  const { readyPlayers, pairings } = readiness;

  // TEAM COMPARISON VIEW
  if (subView === 'team-compare') {
    const wallets = session.players.map((p, idx) => {
      const w = session.walletsByPlayer[p.id];
      return {
        id: p.id,
        player_id: p.id,
        pokemon_count: (session.teamsByPlayer[p.id] || []).length,
        team_size: session.teamSize,
        spent_balance: w?.spentBalance ?? 0,
        available_balance: w?.availableBalance ?? 0,
        player_profiles: {
          display_name: p.name,
          username: `P${idx + 1}`,
        },
      };
    });
    const walletsByPlayer = new Map(wallets.map((w) => [w.player_id, w]));
    const teamsByPlayer = new Map(
      session.players.map((p) => [
        p.id,
        hydratedTeams?.[p.id] || session.teamsByPlayer[p.id] || [],
      ])
    );

    return (
      <TeamComparisonView
        wallets={wallets}
        teamsByPlayer={teamsByPlayer}
        walletsByPlayer={walletsByPlayer}
        roomName={`One-Device PokéAuction (${session.playerCount}P)`}
        defaultPlayerAId={readyPlayers[0]?.id || session.players[0]?.id}
        defaultPlayerBId={readyPlayers[1]?.id || session.players[1]?.id}
        typeMatrix={typeMatrix}
        backLabel="Back to Auction Summary"
        onBack={() => setSubView('auction')}
        onOpenBattleArena={() => handleLaunchBattleMode('arena')}
        onInspectPokemon={(id) => onNavigate('detail', id)}
      />
    );
  }

  // LIVE 2.5D AUTO-BATTLE ARENA VIEW (Shared Pro Max AutoBattleArena)
  if (subView === 'auto-battle' && pairings.length > 0) {
    const safeIdx = Math.min(matchIdx, pairings.length - 1);
    const [idxA, idxB] = pairings[safeIdx];
    const pA = readyPlayers[idxA];
    const pB = readyPlayers[idxB];
    const sourceTeams = hydratedTeams || session.teamsByPlayer;
    const teamA = sourceTeams[pA.id] || [];
    const teamB = sourceTeams[pB.id] || [];

    return (
      <AutoBattleArena
        teamA={teamA}
        teamB={teamB}
        player1Name={pA.name}
        player2Name={pB.name}
        initialSpeed={autoBattleSpeed}
        sourceMode="auction"
        trainerHandle={activeTrainer?.username || activeTrainer?.displayName || 'trainer'}
        trainerLevel={Number(activeTrainer?.level || 1)}
        onReturnToSwitchMode={() => {
          setSubView('auction');
          setAuctionModalOpen(true);
        }}
        onMatchComplete={(res) => {
          const wonAuto = res.p1Wins > res.p2Wins;
          if (isGuest) {
            recordGuestResult({
              id: `${session.id}-auction-autobattle-${safeIdx}-${res.p1Wins}-${res.p2Wins}`,
              mode: 'pokeauction-autobattle',
              teamSize: teamA.length || 3,
              playerScore: res.p1Wins,
              oppScore: res.p2Wins,
              opponentName: pB.name,
              didWin: wonAuto,
              vsCpu: Boolean(session.vsCpu),
            });
          }
          submitMatchResult({
            mode: 'pokeauction',
            matchId: `${session.id}-auction-autobattle-${safeIdx}`,
            isCpu: Boolean(session.vsCpu),
            isOneDevice: !session.vsCpu,
            didWin: wonAuto,
            isDraw: res.p1Wins === res.p2Wins,
            typesUsed: extractDistinctTeamTypes(teamA),
          });
        }}
        onNewDraft={handleRematchAuction}
        onBack={() => {
          setSubView('auction');
          setAuctionModalOpen(true);
        }}
        onExit={() => onNavigate('home')}
        onNavigate={onNavigate}
      />
    );
  }

  // CLASSIC BATTLE VIEW (Unified PokéDraft Classic Battle System)
  if (subView === 'classic' && pairings.length > 0) {
    const safeIdx = Math.min(matchIdx, pairings.length - 1);
    const [idxA, idxB] = pairings[safeIdx];
    const pA = readyPlayers[idxA];
    const pB = readyPlayers[idxB];
    const sourceTeams = hydratedTeams || session.teamsByPlayer;
    const teamA = toAuctionClassicRoster(sourceTeams[pA.id] || []);
    const teamB = toAuctionClassicRoster(sourceTeams[pB.id] || []);
    const hasNextPairing = safeIdx + 1 < pairings.length;

    return (
      <ClassicBattleView
        resolvedTeamA={teamA}
        resolvedTeamB={teamB}
        nameA={pA.name}
        nameB={pB.name}
        battleSessionId={`${session.id}-classic-${safeIdx}`}
        isCpuMatch={Boolean(session.vsCpu && pB.isCpu)}
        typeMatrix={typeMatrix}
        modeLabel="PokéAuction · Classic Battle"
        backLabel="Auction Summary"
        rematchLabel="Rematch PokéAuction"
        watchFullBattleLabel="Play Interactive Arena"
        arenaBtnLabel="Interactive Arena"
        roundRobinHeader={
          pairings.length > 1 ? (
            <AuctionTournamentHeader
              players={readyPlayers}
              pairings={pairings}
              matchIdx={safeIdx}
              outcomes={rrOutcomesByMode.classic}
              onSelectMatch={(i) => setMatchIdx(i)}
            />
          ) : null
        }
        extraCompleteActions={
          hasNextPairing ? (
            <button
              type="button"
              onClick={() => setMatchIdx((prev) => Math.min(pairings.length - 1, prev + 1))}
              className="px-4 py-2.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-black text-xs inline-flex items-center gap-1.5 cursor-pointer"
            >
              Next Tournament Match ({safeIdx + 2}/{pairings.length})
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          ) : null
        }
        onMatchComplete={({ score }) => {
          const scoreA = score.A;
          const scoreB = score.B;
          setRrOutcomesByMode((prev) => ({
            ...prev,
            classic: {
              ...(prev.classic || {}),
              [safeIdx]: {
                playerAId: pA.id,
                playerBId: pB.id,
                scoreA,
                scoreB,
              },
            },
          }));
          if (isGuest) {
            recordGuestResult({
              id: `${session.id}-auction-classic-${safeIdx}-${scoreA}-${scoreB}`,
              mode: 'pokeauction-classic',
              teamSize: teamA.length || 3,
              playerScore: scoreA,
              oppScore: scoreB,
              opponentName: pB.name,
              didWin: scoreA > scoreB,
              vsCpu: Boolean(session.vsCpu),
            });
          }
          submitMatchResult({
            mode: 'classic_battle',
            matchId: `${session.id}-auction-classic-${safeIdx}`,
            isCpu: Boolean(session.vsCpu),
            isOneDevice: !session.vsCpu,
            didWin: scoreA > scoreB,
            isDraw: scoreA === scoreB,
            typesUsed: extractDistinctTeamTypes(sourceTeams[pA.id] || []),
          });
        }}
        onWatchFullBattle={() => handleLaunchBattleMode('arena')}
        sourceMode="auction"
        onReturnToSwitchMode={() => {
          setSubView('auction');
          setAuctionModalOpen(true);
        }}
        onBackToDraft={() => {
          setSubView('auction');
          setAuctionModalOpen(true);
        }}
        onRematch={handleRematchAuction}
        onExit={() => onNavigate('auction-hub')}
      />
    );
  }

  // INTERACTIVE ARENA BATTLE VIEW
  if (subView === 'arena' && pairings.length > 0) {
    const safeIdx = Math.min(matchIdx, pairings.length - 1);
    const [idxA, idxB] = pairings[safeIdx];
    const pA = readyPlayers[idxA];
    const pB = readyPlayers[idxB];
    const sourceTeams = hydratedTeams || session.teamsByPlayer;
    const hasNextPairing = safeIdx + 1 < pairings.length;

    return (
      <LocalAuctionArenaStage
        playerA={pA}
        playerB={pB}
        teamAEntries={sourceTeams[pA.id] || []}
        teamBEntries={sourceTeams[pB.id] || []}
        matchKey={`${session.id}-arena-${safeIdx}`}
        typeMatrix={typeMatrix}
        tournamentHeader={
          pairings.length > 1 ? (
            <AuctionTournamentHeader
              players={readyPlayers}
              pairings={pairings}
              matchIdx={safeIdx}
              outcomes={rrOutcomesByMode.arena}
              onSelectMatch={(i) => setMatchIdx(i)}
            />
          ) : null
        }
        extraResultActions={
          hasNextPairing ? (
            <button
              type="button"
              onClick={() => setMatchIdx((prev) => Math.min(pairings.length - 1, prev + 1))}
              className="px-4 py-2 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-extrabold text-xs inline-flex items-center gap-1.5 cursor-pointer"
            >
              Next Tournament Match ({safeIdx + 2}/{pairings.length}) ▶
            </button>
          ) : null
        }
        onMatchComplete={(outcome) => {
          setRrOutcomesByMode((prev) => ({
            ...prev,
            arena: {
              ...(prev.arena || {}),
              [safeIdx]: outcome,
            },
          }));
          if (isGuest) {
            recordGuestResult({
              id: `${session.id}-auction-arena-${safeIdx}`,
              mode: 'pokeauction-arena',
              teamSize: (sourceTeams[pA.id] || []).length || 3,
              playerScore: outcome.scoreA,
              oppScore: outcome.scoreB,
              opponentName: pB.name,
              didWin: outcome.scoreA > outcome.scoreB,
              vsCpu: Boolean(session.vsCpu),
            });
          }
          submitMatchResult({
            mode: 'pokeauction',
            matchId: `${session.id}-auction-arena-${safeIdx}`,
            isCpu: Boolean(session.vsCpu),
            isOneDevice: !session.vsCpu,
            didWin: outcome.scoreA > outcome.scoreB,
            isDraw: outcome.scoreA === outcome.scoreB,
            typesUsed: extractDistinctTeamTypes(sourceTeams[pA.id] || []),
          });
        }}
        onBackToSummary={() => {
          setSubView('auction');
          setAuctionModalOpen(true);
        }}
        onRematchAuction={handleRematchAuction}
        onCompareTeams={handleOpenCompareTeams}
        onExit={() => onNavigate('auction-hub')}
      />
    );
  }

  // ACTIVE LOCAL AUCTION VIEWS
  const currentLot = session.currentLot;
  const activePlayer =
    session.players.find((p) => p.id === currentLot?.activeBidderId) || null;
  const activeWallet = activePlayer ? session.walletsByPlayer[activePlayer.id] : null;
  const activeBidRule = activePlayer
    ? getAuctionMinimumAllowedBid(session, activePlayer.id)
    : { minRequired: 0, availableBalance: 0, canAffordMin: false };

  return (
    <div className="relative isolate min-h-dvh bg-[#070b14] pt-4 pb-6 px-4 overflow-hidden">
      <AuctionBackdrop />
      <div className="relative z-20 max-w-5xl mx-auto space-y-5">
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <BackButton fallbackRoute="auction-hub" onNavigate={onNavigate} />
            <button
              type="button"
              onClick={() => {
                clearLocalAuctionState();
                setSession(null);
                setSavedSummary(null);
              }}
              className="px-3 py-1.5 rounded-xl bg-[#111827] border border-slate-800 text-xs font-bold text-slate-300 hover:text-white inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              New Setup
            </button>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400/15 border border-amber-400/40 text-[11px] font-black uppercase tracking-wider text-amber-300">
              <Monitor className="w-3.5 h-3.5" />
              One-Device PokéAuction ({session.playerCount}P)
            </span>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('auction-hub')}
            className="px-3 py-1.5 rounded-xl bg-[#111827] border border-slate-800 text-xs font-bold text-slate-300 hover:text-white inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Home className="w-3.5 h-3.5" />
            Auction Home
          </button>
        </div>

        {/* Independent Player Wallets & Roster Progress Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {session.players.map((p) => {
            const w = session.walletsByPlayer[p.id];
            const roster = session.teamsByPlayer[p.id] || [];
            const isFull = roster.length >= session.teamSize;
            const isTurn = session.phase === 'bidding' && currentLot?.activeBidderId === p.id;
            const hasSubmittedThisLot = Boolean(currentLot?.bidsByPlayer?.[p.id]);
            const passedThisLot = Boolean(currentLot?.bidsByPlayer?.[p.id]?.passed);

            return (
              <div
                key={p.id}
                className={`rounded-xl bg-[#0d1422]/65 backdrop-blur-md border p-3.5 space-y-2 transition-all ${
                  isTurn
                    ? 'border-amber-400 ring-2 ring-amber-400/30 shadow-lg'
                    : isFull
                      ? 'border-emerald-500/45'
                      : 'border-white/15'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-sm font-extrabold text-white truncate flex items-center gap-1.5">
                    <span className={`w-2 h-2 rounded-full ${p.dotBg}`} />
                    {p.name}
                  </span>
                  <span className="font-mono-num text-[11px] font-black text-emerald-300">
                    {roster.length}/{session.teamSize}
                  </span>
                </div>

                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-400 inline-flex items-center gap-1">
                    <Coins className="w-3.5 h-3.5 text-amber-300" />
                    Balance
                  </span>
                  <span className="font-mono-num font-black text-amber-300">
                    {formatCoins(w?.availableBalance ?? 0)}
                  </span>
                </div>

                <div className="text-[10px] font-bold uppercase tracking-wider">
                  {session.phase === 'bidding' && (
                    <span
                      className={
                        isFull
                          ? 'text-emerald-300'
                          : isTurn
                            ? 'text-amber-300'
                            : hasSubmittedThisLot
                              ? passedThisLot
                                ? 'text-slate-400'
                                : 'text-cyan-300'
                              : 'text-slate-500'
                      }
                    >
                      {isFull
                        ? 'Team Full ✓'
                        : isTurn
                          ? session.handoffConfirmed
                            ? 'Bidding Privately...'
                            : 'Next Bidder'
                          : hasSubmittedThisLot
                            ? passedThisLot
                              ? 'Passed Lot'
                              : 'Secret Bid Locked 🔒'
                            : 'Waiting Turn'}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* BIDDING STAGE */}
        {session.phase === 'bidding' && currentLot && (
          <div className="max-w-xl mx-auto space-y-4 text-center">
            <div className="flex items-center justify-center gap-2 text-xs font-black uppercase tracking-widest text-amber-300">
              <Gavel className="w-4 h-4" />
              Lot #{currentLot.lotNumber} of {session.auctionCount}
              {currentLot.rebidRound > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-rose-500/20 border border-rose-400/50 text-rose-200 inline-flex items-center gap-1">
                  <RefreshCw className="w-3 h-3" />
                  Tie Rebid #{currentLot.rebidRound}
                </span>
              )}
            </div>

            {/* Revealed Pokémon Lot Card */}
            {currentLot.pokemon ? (
              <div className="rounded-2xl bg-[#0d1422]/65 backdrop-blur-md border border-white/15 p-5 flex flex-col items-center shadow-2xl space-y-2.5">
                <PokemonImage
                  officialArtworkUrl={currentLot.pokemon.official_artwork_url}
                  frontSpriteUrl={currentLot.pokemon.front_default_sprite}
                  alt={currentLot.pokemon.display_name}
                  className="w-36 h-36 sm:w-44 sm:h-44"
                  eager
                />
                <h2 className="font-display text-2xl font-black text-white">
                  {currentLot.pokemon.display_name}
                </h2>
                <PokemonTypes
                  primaryType={currentLot.pokemon.primary_type}
                  secondaryType={currentLot.pokemon.secondary_type}
                  className="justify-center"
                />

                {session.hiddenStatMode ? (
                  <div className="mt-2 w-full rounded-lg bg-[#0B0F17] border border-slate-800 py-2 px-3 text-[11px] text-slate-400 flex items-center justify-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-amber-300" />
                    Hidden Stat Mode — Stats stay concealed until lot settlement
                  </div>
                ) : (
                  <div className="mt-2 w-full grid grid-cols-7 gap-1 rounded-lg bg-[#0B0F17] border border-slate-800 p-2 font-mono-num text-[10px]">
                    {[
                      ['HP', currentLot.pokemon.pokemon_stats?.hp],
                      ['ATK', currentLot.pokemon.pokemon_stats?.attack],
                      ['DEF', currentLot.pokemon.pokemon_stats?.defense],
                      ['SPA', currentLot.pokemon.pokemon_stats?.special_attack],
                      ['SPD', currentLot.pokemon.pokemon_stats?.special_defense],
                      ['SPE', currentLot.pokemon.pokemon_stats?.speed],
                      ['BST', currentLot.pokemon.base_stat_total],
                    ].map(([lbl, val], idx) => (
                      <div key={lbl}>
                        <div className="text-[9px] text-slate-500">{lbl}</div>
                        <div className={`font-bold ${idx === 6 ? 'text-amber-300' : 'text-slate-100'}`}>
                          {val ?? '-'}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-2xl bg-[#111827] border border-slate-800 p-8 text-slate-400 text-xs flex items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-amber-400" /> Loading Auction Pokémon…
              </div>
            )}

            {/* PRIVACY HANDOFF GATE */}
            {!session.handoffConfirmed && activePlayer ? (
              <div className="rounded-2xl bg-gradient-to-br from-[#141E33] via-[#111827] to-[#0D1322] border-2 border-amber-400/70 p-6 space-y-4 shadow-2xl">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400/20 border border-amber-400/50 text-[11px] font-black uppercase tracking-widest text-amber-300">
                  <Lock className="w-3.5 h-3.5" />
                  Privacy Handoff Screen
                </div>
                <h3 className="font-display text-2xl sm:text-3xl font-black text-white uppercase">
                  PASS THE DEVICE TO {activePlayer.name}
                </h3>
                <p className="text-xs text-slate-300 max-w-md mx-auto">
                  Previous players’ bid amounts are hidden. Hand the device over privately before
                  revealing {activePlayer.name}’s bidding controls.
                </p>
                <div className="inline-flex items-center gap-4 px-4 py-2 rounded-xl bg-[#0B0F17] border border-slate-800 text-xs">
                  <span>
                    Wallet:{' '}
                    <strong className="font-mono-num text-amber-300">
                      {formatCoins(activeWallet?.availableBalance ?? 0)}
                    </strong>
                  </span>
                  <span className="text-slate-600">|</span>
                  <span>
                    Roster:{' '}
                    <strong className="font-mono-num text-emerald-300">
                      {(session.teamsByPlayer[activePlayer.id] || []).length}/{session.teamSize}
                    </strong>
                  </span>
                </div>
                <div>
                  <button
                    type="button"
                    onClick={handleConfirmHandoff}
                    className="px-7 py-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-sm uppercase tracking-wider inline-flex items-center gap-2 shadow-xl cursor-pointer"
                  >
                    Ready to Bid ({activePlayer.name})
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ) : (
              /* PRIVATE BIDDING CONTROLS */
              <div className="rounded-2xl bg-[#0d1422]/65 backdrop-blur-md border border-white/15 p-5 space-y-4 shadow-2xl">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-black uppercase tracking-wider text-amber-300">
                    {activePlayer?.name}’s Private Bid
                  </span>
                  <span
                    className={`font-mono-num font-black text-sm px-2.5 py-1 rounded-lg bg-[#0B0F17] border ${
                      lotSecondsLeft <= 5
                        ? 'border-rose-500/60 text-rose-400'
                        : 'border-slate-700 text-white'
                    }`}
                  >
                    {lotSecondsLeft}s left
                  </span>
                </div>

                <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full transition-all duration-300 ${
                      lotSecondsLeft <= 5 ? 'bg-rose-400' : 'bg-amber-400'
                    }`}
                    style={{
                      width: `${Math.max(
                        0,
                        Math.min(100, Math.round((lotSecondsLeft / (session.lotDurationSeconds || 20)) * 100))
                      )}%`,
                    }}
                  />
                </div>

                {!activeBidRule.canAffordMin ? (
                  <div className="rounded-xl bg-rose-500/12 border border-rose-500/40 p-3 text-xs text-rose-200">
                    Insufficient balance ({formatCoins(activeBidRule.availableBalance)}) for minimum
                    required bid ({formatCoins(activeBidRule.minRequired)} coins). You must pass this lot.
                  </div>
                ) : (
                  <>
                    <div className="flex items-center justify-between text-xs text-slate-400">
                      <span>
                        Min Bid:{' '}
                        <strong className="font-mono-num text-slate-200">
                          {formatCoins(activeBidRule.minRequired)}
                        </strong>
                      </span>
                      <span>
                        Available:{' '}
                        <strong className="font-mono-num text-amber-300">
                          {formatCoins(activeBidRule.availableBalance)}
                        </strong>
                      </span>
                    </div>

                    <div className="flex items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setBidAmount((v) =>
                            Math.max(
                              activeBidRule.minRequired,
                              v - (session.minBidIncrement || 50)
                            )
                          )
                        }
                        aria-label="Decrease bid"
                        className="p-2 rounded-lg bg-[#0B0F17] border border-slate-700 text-slate-200 cursor-pointer"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <input
                        type="number"
                        min={activeBidRule.minRequired}
                        max={activeBidRule.availableBalance}
                        step={session.minBidIncrement || 50}
                        aria-label="Private bid amount"
                        value={bidAmount}
                        onChange={(e) => {
                          const parsed = Number.parseInt(e.target.value, 10);
                          setBidAmount(Number.isFinite(parsed) ? Math.max(0, parsed) : 0);
                        }}
                        className="w-36 px-3 py-2 rounded-xl bg-[#0B0F17] border border-amber-400/50 text-center font-mono-num text-xl font-black text-amber-300 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setBidAmount((v) =>
                            Math.min(
                              activeBidRule.availableBalance,
                              v + (session.minBidIncrement || 50)
                            )
                          )
                        }
                        aria-label="Increase bid"
                        className="p-2 rounded-lg bg-[#0B0F17] border border-slate-700 text-slate-200 cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>

                    <input
                      type="range"
                      min={activeBidRule.minRequired}
                      max={activeBidRule.availableBalance}
                      step={1}
                      value={Math.max(
                        activeBidRule.minRequired,
                        Math.min(activeBidRule.availableBalance, bidAmount)
                      )}
                      onChange={(e) => setBidAmount(Number(e.target.value))}
                      className="w-full accent-amber-400 cursor-pointer"
                    />

                    <div className="grid grid-cols-4 gap-2">
                      {[
                        { label: 'MIN', val: activeBidRule.minRequired },
                        {
                          label: `+${session.minBidIncrement || 50}`,
                          val: Math.min(
                            activeBidRule.availableBalance,
                            bidAmount + (session.minBidIncrement || 50)
                          ),
                        },
                        {
                          label: '50%',
                          val: Math.max(
                            activeBidRule.minRequired,
                            Math.floor(activeBidRule.availableBalance * 0.5)
                          ),
                        },
                        { label: 'ALL IN', val: activeBidRule.availableBalance },
                      ].map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => setBidAmount(preset.val)}
                          className="py-1.5 rounded-lg bg-[#0B0F17] border border-slate-800 hover:border-amber-400/50 font-mono-num text-xs font-bold text-slate-200 cursor-pointer"
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </>
                )}

                {bidError && (
                  <div
                    role="alert"
                    className="rounded-lg bg-rose-500/15 border border-rose-500/40 px-3 py-2 text-xs text-rose-200"
                  >
                    {bidError}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => handleSubmitBidOrPass({ isPass: true })}
                    className="py-3 rounded-xl bg-[#0B0F17] border border-slate-700 hover:border-slate-500 text-slate-200 font-bold text-xs uppercase tracking-wider cursor-pointer"
                  >
                    Pass Lot
                  </button>
                  <button
                    type="button"
                    disabled={!activeBidRule.canAffordMin}
                    onClick={() => handleSubmitBidOrPass({ isPass: false })}
                    className="py-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs uppercase tracking-wider disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer shadow-lg"
                  >
                    Lock Secret Bid ({formatCoins(bidAmount)})
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* LOT SETTLEMENT RESULT */}
        {session.phase === 'lot_result' && session.lastSettledLot && (
          <div className="max-w-lg mx-auto rounded-2xl bg-[#111827] border-2 border-amber-400/55 p-6 text-center space-y-4 shadow-2xl">
            <div className="text-xs font-black uppercase tracking-widest text-amber-300">
              Lot #{session.lastSettledLot.lotNumber} Settlement Reveal
            </div>
            {session.lastSettledLot.pokemon && (
              <div className="flex flex-col items-center">
                <PokemonImage
                  officialArtworkUrl={session.lastSettledLot.pokemon.official_artwork_url}
                  frontSpriteUrl={session.lastSettledLot.pokemon.front_default_sprite}
                  alt={session.lastSettledLot.pokemon.display_name}
                  className="w-32 h-32"
                />
                <h3 className="font-display text-xl font-black text-white mt-1">
                  {session.lastSettledLot.pokemon.display_name}
                </h3>
              </div>
            )}

            <div
              className={`rounded-xl p-3 border text-sm font-black uppercase ${
                session.lastSettledLot.status === 'sold'
                  ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-300'
                  : 'bg-amber-500/15 border-amber-400/45 text-amber-200'
              }`}
            >
              {session.lastSettledLot.status === 'sold'
                ? `SOLD TO ${session.lastSettledLot.winnerName} FOR ${formatCoins(session.lastSettledLot.winningBid)} COINS!`
                : session.lastSettledLot.tieResolution === 'skipped_tie'
                  ? `TIE AT ${formatCoins(session.lastSettledLot.tieAmount ?? 0)} — LOT UNSOLD`
                  : session.lastSettledLot.tieResolution === 'tie_unaffordable'
                    ? `TIE REBID UNAFFORDABLE — LOT UNSOLD`
                    : 'ALL PASSED — LOT UNSOLD'}
            </div>

            <div className="space-y-1.5 text-left">
              {session.lastSettledLot.revealedBids.map((rb) => {
                const isWinner = session.lastSettledLot.winnerId === rb.playerId;
                return (
                  <div
                    key={rb.playerId}
                    className={`flex items-center justify-between rounded-lg px-3 py-2 text-xs border ${
                      isWinner
                        ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-200 font-bold'
                        : 'bg-[#0B0F17] border-slate-800 text-slate-300'
                    }`}
                  >
                    <span>{rb.playerName}</span>
                    <span className="font-mono-num">
                      {rb.timedOut
                        ? 'TIMED OUT'
                        : rb.passed
                          ? 'PASSED'
                          : `${formatCoins(rb.amount)} coins`}
                    </span>
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              disabled={advancingLot}
              onClick={handleAdvanceAfterLotResult}
              className="w-full py-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-sm uppercase tracking-wider inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {advancingLot ? 'Loading Next Lot...' : 'Continue Auction →'}
            </button>
          </div>
        )}

        {/* AUCTION COMPLETE / INCOMPLETE + BATTLE LAUNCHER */}
        {(session.phase === 'auction_complete' || session.phase === 'auction_incomplete') && (
          <div className="space-y-6">
            <section className="rounded-2xl bg-[#111827]/95 border border-amber-400/50 p-6 text-center space-y-2 shadow-2xl">
              <div className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-widest text-amber-300">
                <Sparkles className="w-4 h-4" />
                PokéAuction Settlement Complete
              </div>
              <h2 className="font-display text-3xl font-black text-white">
                {readiness.canBattle
                  ? 'Final Teams & Remaining Balances'
                  : 'Auction Incomplete — Not Enough Teams'}
              </h2>
              <p className="text-xs text-slate-300 max-w-xl mx-auto">
                {readiness.canBattle
                  ? readiness.allFull
                    ? 'Every trainer completed their roster! Choose Classic Battle Simulation or Live Interactive Arena Battle below.'
                    : 'Auction lots finished with partial rosters. Ready trainers with at least 1 Pokémon can battle below.'
                  : 'Fewer than 2 players acquired a Pokémon in this auction. Start a Rematch or adjust Minimum Bid / Lots in New Setup.'}
              </p>
            </section>

            {/* All Player Rosters & Remaining Wallets */}
            <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {session.players.map((p) => {
                const w = session.walletsByPlayer[p.id];
                const roster = session.teamsByPlayer[p.id] || [];
                return (
                  <div
                    key={p.id}
                    className={`rounded-2xl bg-[#111827] border p-4 space-y-3 ${p.ringClass}`}
                  >
                    <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
                      <div>
                        <div className={`text-xs font-black uppercase ${p.accentText}`}>
                          {p.name}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {roster.length}/{session.teamSize} Pokémon · {w.wonLots} won · {w.passedLots} passed
                        </div>
                      </div>
                      <div className="text-right font-mono-num text-xs">
                        <div className="text-amber-300 font-black">
                          {formatCoins(w.availableBalance)} left
                        </div>
                        <div className="text-slate-400">{formatCoins(w.spentBalance)} spent</div>
                      </div>
                    </div>

                    {roster.length === 0 ? (
                      <div className="text-xs text-slate-500 py-4 text-center">
                        No Pokémon acquired
                      </div>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {roster.map((slot) => (
                          <div
                            key={slot.id}
                            className="rounded-xl bg-[#0B0F17] border border-slate-800 p-2 flex flex-col items-center w-24"
                          >
                            <PokemonImage
                              officialArtworkUrl={slot.pokemon?.official_artwork_url}
                              frontSpriteUrl={slot.pokemon?.front_default_sprite}
                              alt={slot.pokemon?.display_name}
                              className="w-14 h-14"
                            />
                            <span className="text-[10px] font-bold text-slate-100 truncate w-full text-center mt-1">
                              {slot.pokemon?.display_name}
                            </span>
                            <span className="font-mono-num text-[10px] text-amber-300 font-bold">
                              {formatCoins(slot.purchase_price)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </section>

            {/* Battle Mode Selection (3 Cards + Shared 3-Card Modal Portal) */}
            {readiness.canBattle && (
              <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <button
                  type="button"
                  onClick={() => handleLaunchBattleMode('arena')}
                  className="rounded-2xl bg-gradient-to-br from-[#1E1B12] to-[#111520] border border-amber-400/55 hover:border-amber-300 p-5 text-left space-y-2 transition-all cursor-pointer shadow-xl"
                >
                  <div className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-amber-300">
                    <Swords className="w-4 h-4" />
                    Interactive Arena Battle
                  </div>
                  <div className="font-display text-xl font-black text-white">
                    Command Live Turn-by-Turn Combat
                  </div>
                  <p className="text-xs text-slate-300">
                    Pick lead Pokémon, attack moves, and switches manually on one device with turn handoffs
                    across {readyPlayers.length === 2 ? '1v1 showdown' : `${pairings.length} Round-Robin matches`}.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => handleLaunchBattleMode('auto-battle', { speed: 1 })}
                  className="rounded-2xl bg-gradient-to-br from-amber-500/15 via-[#131a2c] to-[#0d1422] border-2 border-amber-300/75 hover:border-amber-200 p-5 text-left space-y-2 transition-all cursor-pointer shadow-[0_0_28px_rgba(251,191,36,0.2)]"
                >
                  <div className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-amber-200">
                    <Sparkles className="w-4 h-4 text-amber-300" />
                    AUTO BATTLE • LIVE 2.5D ACTION
                  </div>
                  <div className="font-display text-xl font-black text-white">
                    Watch Real-Time 2.5D Auto Battle
                  </div>
                  <p className="text-xs text-slate-300">
                    10–15s dynamic anime combat per matchup with dashes, evades, beam clashes, elemental VFX, and Ultimate finishers.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => handleLaunchBattleMode('classic')}
                  className="rounded-2xl bg-[#0d1422]/65 backdrop-blur-md border border-cyan-400/50 hover:border-cyan-300 p-5 text-left space-y-2 transition-all cursor-pointer shadow-[0_8px_32px_rgba(0,0,0,0.45)]"
                >
                  <div className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-cyan-300">
                    <Sparkles className="w-4 h-4" />
                    Classic Battle · PokéDraft Clash
                  </div>
                  <div className="font-display text-xl font-black text-white">
                    Role-by-Role Card Clash {readyPlayers.length === 2 ? '1v1' : `${readyPlayers.length}P Round-Robin`}
                  </div>
                  <p className="text-xs text-slate-300">
                    Pit your auctioned Pokémon in the shared PokéDraft Classic Battle arena across role matchups, stats, and type advantages.
                  </p>
                </button>
              </section>
            )}

            {/* Shared 3-Card HOW DO YOU WANT TO WATCH? Modal for PokéAuction */}
            {readiness.canBattle && pairings.length > 0 && (() => {
              const p1 = readyPlayers[pairings[0][0]];
              const p2 = readyPlayers[pairings[0][1]];
              const p1Squad = (session.teamsByPlayer[p1.id] || []).map((e) => ({
                ...e,
                cp: estimateDraftPokemonCp(e),
              }));
              const p2Squad = (session.teamsByPlayer[p2.id] || []).map((e) => ({
                ...e,
                cp: estimateDraftPokemonCp(e),
              }));
              const p1Cp = p1Squad.reduce((s, e) => s + (e.cp || 0), 0);
              const p2Cp = p2Squad.reduce((s, e) => s + (e.cp || 0), 0);
              return (
                <BattleModeModal
                  open={auctionModalOpen}
                  sourceMode="auction"
                  mySquad={p1Squad}
                  oppSquad={p2Squad}
                  myTotalCp={p1Cp}
                  oppTotalCp={p2Cp}
                  vsSizeLabel={`${session.teamSize}V${session.teamSize}`}
                  onSelectMode={handleLaunchBattleMode}
                  onClose={() => setAuctionModalOpen(false)}
                />
              );
            })()}

            <div className="flex flex-wrap items-center justify-center gap-3">
              {readiness.canBattle && (
                <button
                  type="button"
                  onClick={handleOpenCompareTeams}
                  className="px-4 py-2.5 rounded-xl bg-[#111827] border border-slate-700 text-xs font-bold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <GitCompare className="w-3.5 h-3.5 text-sky-300" />
                  Compare Auction Teams
                </button>
              )}
              <button
                type="button"
                onClick={handleRematchAuction}
                className="px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Rematch PokéAuction
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
