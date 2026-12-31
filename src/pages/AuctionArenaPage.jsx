import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, ArrowRight, Home, RotateCcw } from 'lucide-react';
import AudioControls from '../components/AudioControls.tsx';
import BackButton from '../components/BackButton.jsx';
import AuctionBackdrop from '../components/auction/AuctionBackdrop.jsx';
import AuctionArenaBattleStage from '../components/auction/AuctionArenaBattleStage.jsx';
import AuctionBattleModeSelection from '../components/auction/AuctionBattleModeSelection.jsx';
import AuctionClassicBattleStage from '../components/auction/AuctionClassicBattleStage.jsx';
import AuctionHeaderNav from '../components/auction/AuctionHeaderNav.jsx';
import AuctionLobbyPanel from '../components/auction/AuctionLobbyPanel.jsx';
import PlayerTeamAuctionPanel from '../components/auction/PlayerTeamAuctionPanel.jsx';
import SealedAuctionStage from '../components/auction/SealedAuctionStage.jsx';
import AutoBattleArena from '../components/draft/AutoBattleArena.tsx';
import BattleModeModal from '../components/draft/BattleModeModal.tsx';
import { estimateDraftPokemonCp } from '../components/draft/DraftArenaView.jsx';
import { useAuth } from '../hooks/useAuth.jsx';
import { useNavigationHistory } from '../hooks/useNavigationHistory.jsx';
import { useProgression } from '../hooks/useProgression.jsx';
import { extractDistinctTeamTypes } from '../progression/xpEngine.js';
import { useSealedAuction } from '../hooks/useSealedAuction.js';
import { playMatchStartOnce } from '../lib/audioEngine.ts';
import { previewEligiblePokemonPool } from '../services/randomSelectionService.js';

const AUTO_BATTLE_LOCAL_PREFIX = 'poke_auction_autobattle_v1:';
const AUTO_BATTLE_REWARDED_PREFIX = 'poke_auction_autobattle_rewarded_v1:';
const EMPTY_AUCTION_ROLES = Object.freeze([]);

function buildAuctionTeamSig(team) {
  if (!Array.isArray(team) || team.length === 0) return '';
  return team
    .map((entry, idx) => {
      const id = entry?.pokemon_id ?? entry?.pokemon?.id ?? idx;
      const name = entry?.pokemon?.display_name ?? entry?.pokemon?.name ?? '';
      return `${id}:${name}`;
    })
    .join('|');
}

function readLocalAutoBattleSession(roomId) {
  if (!roomId || typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(`${AUTO_BATTLE_LOCAL_PREFIX}${roomId}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveLocalAutoBattleSession(roomId, payload) {
  if (!roomId || typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(`${AUTO_BATTLE_LOCAL_PREFIX}${roomId}`, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors
  }
}

function hasAutoBattleRewardBeenClaimed(roomId) {
  if (!roomId || typeof window === 'undefined' || !window.localStorage) return false;
  try {
    return window.localStorage.getItem(`${AUTO_BATTLE_REWARDED_PREFIX}${roomId}`) === '1';
  } catch {
    return false;
  }
}

function markAutoBattleRewardClaimed(roomId) {
  if (!roomId || typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(`${AUTO_BATTLE_REWARDED_PREFIX}${roomId}`, '1');
  } catch {
    // Ignore storage errors
  }
}

function isAutoBattleMigrationPendingError(err) {
  const code = String(err?.code || '').toUpperCase();
  const msg = String(err?.message || '').toLowerCase();
  return (
    code === 'INVALID_BATTLE_MODE' ||
    code === '42883' ||
    code === '23514' ||
    msg.includes('invalid_battle_mode') ||
    msg.includes('battle mode must be arena, classic, or points') ||
    msg.includes('complete_auction_auto_battle') ||
    msg.includes('chk_as_selected_battle_mode') ||
    msg.includes('battle_mode_check')
  );
}

export default function AuctionArenaPage({ roomId, typeMatrix = null, onNavigate }) {
  const { user, activeTrainer } = useAuth();
  const { submitMatchResult } = useProgression();
  const navHistory = useNavigationHistory();
  const auction = useSealedAuction(roomId, user?.id);
  const [eligibleCount, setEligibleCount] = useState(null);
  const [navStepOverride, setNavStepOverride] = useState(null); // null | 'battle_select' | 'team_summary'
  const [autoBattleConfig, setAutoBattleConfig] = useState(null); // null | { speed: 1|2, viewResults?: boolean }
  const [auctionModalOpen, setAuctionModalOpen] = useState(false);
  const [localAutoSession, setLocalAutoSession] = useState(() =>
    readLocalAutoBattleSession(roomId)
  );

  useEffect(() => {
    setNavStepOverride(null);
    setAutoBattleConfig(null);
    setAuctionModalOpen(false);
    setLocalAutoSession(readLocalAutoBattleSession(roomId));
  }, [roomId]);

  const mc = auction.matchConfig;
  useEffect(() => {
    if (!mc || auction.session) return undefined;
    let cancelled = false;
    previewEligiblePokemonPool(
      {
        filter_categories: mc.filter_categories || ['all'],
        filter_types: mc.filter_types || [],
        type_match_mode: mc.type_match_mode || 'any',
        filter_generations: mc.filter_generations || [],
        power_min_bst: mc.power_min_bst ?? null,
      },
      { limit: 1, offset: 0 }
    )
      .then((res) => {
        if (!cancelled) setEligibleCount(res?.totalCount ?? null);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [mc, auction.session]);

  useEffect(() => {
    if (
      auction.session?.rematch_room_id &&
      auction.session.rematch_room_id !== auction.room?.id
    ) {
      onNavigate('auction', auction.session.rematch_room_id);
    }
  }, [auction.session?.rematch_room_id, auction.room?.id, onNavigate]);

  // Play dreamy Cmaj9 match-start arpeggio once when live auction bidding officially begins
  useEffect(() => {
    if (auction.session?.id && auction.session?.phase === 'auction') {
      playMatchStartOnce(`auction:${auction.room?.id || roomId}:${auction.session.id}`);
    }
  }, [auction.session?.id, auction.session?.phase, auction.room?.id, roomId]);

  const isHost = Boolean(auction.room && user?.id && auction.room.host_id === user.id);

  // Merge authoritative DB autobattle session with local fallback (when migration 057 is pending)
  const effectiveModeSessions = useMemo(() => {
    const base = auction.modeSessions || { arena: null, classic: null, autobattle: null };
    if (base.autobattle || !localAutoSession) return base;
    const scoreA = Number(localAutoSession.teamAScore ?? localAutoSession.p1Wins ?? 0);
    const scoreB = Number(localAutoSession.teamBScore ?? localAutoSession.p2Wins ?? 0);
    const winnerSide =
      localAutoSession.winnerSide || (scoreA > scoreB ? 'A' : scoreB > scoreA ? 'B' : 'tie');
    const isDraw = winnerSide === 'tie';
    const didWin = isDraw ? false : isHost ? winnerSide === 'A' : winnerSide === 'B';
    return {
      ...base,
      autobattle: {
        battleMode: 'autobattle',
        status: 'completed',
        phase: 'results',
        teamAScore: scoreA,
        teamBScore: scoreB,
        winnerSide,
        winnerPlayerId: null,
        winnerIsCpu: Boolean(auction.room?.is_cpu_match && winnerSide === 'B'),
        resultReport: localAutoSession.resultReport || null,
        didWin,
        isDraw,
      },
    };
  }, [auction.modeSessions, localAutoSession, isHost, auction.room?.is_cpu_match]);

  const effectiveAuction = useMemo(
    () => ({
      ...auction,
      modeSessions: effectiveModeSessions,
    }),
    [auction, effectiveModeSessions]
  );

  // Stabilize Host / Guest team arrays & battleSeed across Supabase Realtime & polling ticks
  // (strictly above all early returns to obey React Rules of Hooks)
  const rawHostTeam = isHost ? auction.myTeam || [] : auction.opponentTeam || [];
  const rawGuestTeam = isHost ? auction.opponentTeam || [] : auction.myTeam || [];
  const rawHostTeamRef = useRef(rawHostTeam);
  const rawGuestTeamRef = useRef(rawGuestTeam);
  rawHostTeamRef.current = rawHostTeam;
  rawGuestTeamRef.current = rawGuestTeam;
  const hostTeamSig = buildAuctionTeamSig(rawHostTeam);
  const guestTeamSig = buildAuctionTeamSig(rawGuestTeam);
  const stableHostTeam = useMemo(() => rawHostTeamRef.current, [hostTeamSig]);
  const stableGuestTeam = useMemo(() => rawGuestTeamRef.current, [guestTeamSig]);
  const autoBattleSeed = useMemo(
    () => `${auction.room?.id || roomId}:${auction.session?.id || 's'}:autobattle`,
    [auction.room?.id, roomId, auction.session?.id]
  );

  if (!roomId) {
    return (
      <div className="relative isolate min-h-dvh bg-[#070b14] pt-4 flex items-center justify-center px-4">
        <AuctionBackdrop />
        <div className="relative z-20 max-w-md w-full rounded-2xl bg-[#0d1422]/75 backdrop-blur-md border border-white/15 shadow-[0_8px_32px_rgba(0,0,0,0.45)] p-8 text-center space-y-4">
          <h1 className="font-display text-xl font-black text-white">No Auction Room Selected</h1>
          <button
            type="button"
            onClick={() => onNavigate('auction-hub')}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-amber-400 text-slate-950 font-black text-xs cursor-pointer"
          >
            Go to PokéAuction
          </button>
        </div>
      </div>
    );
  }

  if (auction.loading) {
    return (
      <div className="relative isolate min-h-dvh bg-[#070b14] pt-4 py-10 px-4">
        <AuctionBackdrop />
        <div className="relative z-20 max-w-md mx-auto space-y-4">
          <div className="h-12 rounded-xl bg-[#0d1422]/75 backdrop-blur-md border border-white/15 animate-pulse" />
          <div className="h-96 rounded-2xl bg-[#0d1422]/75 backdrop-blur-md border border-white/15 animate-pulse" />
        </div>
      </div>
    );
  }

  if (!auction.room) {
    return (
      <div className="relative isolate min-h-dvh bg-[#070b14] pt-4 flex items-center justify-center px-4">
        <AuctionBackdrop />
        <div className="relative z-20 max-w-md w-full rounded-2xl bg-[#0d1422]/75 backdrop-blur-md border border-white/15 shadow-[0_8px_32px_rgba(0,0,0,0.45)] p-8 text-center space-y-4">
          <h1 className="font-display text-xl font-black text-white">Auction Room Unavailable</h1>
          <p className="text-xs text-slate-400">
            {auction.error || 'Only active participants of this room can access the auction.'}
          </p>
          <button
            type="button"
            onClick={() => onNavigate('auction-hub')}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-amber-400 text-slate-950 font-black text-xs cursor-pointer"
          >
            Back to PokéAuction
          </button>
        </div>
      </div>
    );
  }

  // Waiting / Host-Guest Configuration Lobby
  if (!auction.session) {
    return (
      <AuctionLobbyPanel
        auction={auction}
        currentUserId={user?.id}
        onNavigate={onNavigate}
        eligibleCount={eligibleCount}
      />
    );
  }

  const serverPhase =
    auction.session.phase === 'incomplete' || auction.session.status === 'incomplete'
      ? 'incomplete'
      : auction.session.phase || 'auction';

  // Safely ignore legacy Points Battle mode on /auction/:id so old rooms open cleanly on Choose Battle Mode
  const rawSelectedMode = auction.selectedBattleMode || auction.session.selected_battle_mode || null;
  const selectedMode = rawSelectedMode === 'points' ? null : rawSelectedMode;
  const activeModeSession = selectedMode ? effectiveModeSessions?.[selectedMode] || null : null;

  const authoritativeModePhase =
    serverPhase === 'auction' || serverPhase === 'incomplete' || serverPhase === 'battle_select'
      ? serverPhase
      : !selectedMode
        ? 'battle_select'
        : activeModeSession?.phase || serverPhase;

  const phase =
    serverPhase === 'auction' || serverPhase === 'incomplete'
      ? serverPhase
      : navStepOverride || authoritativeModePhase;

  const myCoins = auction.myWallet?.available_balance ?? 0;
  const oppCoins = auction.opponentWallet?.available_balance ?? 0;
  const oppProf = auction.opponentWallet?.player_profiles || {};
  const oppName = auction.opponentWallet?.is_cpu
    ? auction.opponentWallet.cpu_label || auction.room.cpu_trainer_name || 'CPU'
    : oppProf.display_name || oppProf.username || 'Opponent';

  // Determine whether the shared PokéDraft 2.5D Auto Battle stage should be mounted
  const serverTriggeredAutoBattle =
    selectedMode === 'autobattle' && (phase === 'battle' || phase === 'results');
  const isAutoBattleOpen = Boolean(autoBattleConfig) || serverTriggeredAutoBattle;

  // Canonical Host (p1) vs Guest/CPU (p2) ordering so deterministic seed matches 1:1 on both clients
  const myDisplayName = activeTrainer?.displayName || 'Player 1';
  const hostTeam = stableHostTeam;
  const guestTeam = stableGuestTeam;
  const hostName = isHost ? myDisplayName : oppName;
  const guestName = isHost ? oppName : myDisplayName;
  const autoBattleSession = effectiveModeSessions?.autobattle || null;
  const savedAutoReport = autoBattleSession?.resultReport || null;
  const shouldOpenSavedAutoResults = Boolean(
    savedAutoReport &&
      (autoBattleConfig?.viewResults ||
        (!autoBattleConfig && serverTriggeredAutoBattle && phase === 'results'))
  );

  const handleLaunchAutoBattle = async (modeState = null, opts = {}) => {
    const viewSavedResults =
      Boolean(opts.viewResults) ||
      (modeState?.status === 'completed' && Boolean(modeState?.resultReport));

    if (viewSavedResults) {
      setAutoBattleConfig({ speed: 1, viewResults: true });
      setNavStepOverride(null);
      return;
    }

    if (isHost && auction.selectBattleMode) {
      try {
        await auction.selectBattleMode('autobattle');
      } catch (err) {
        if (isAutoBattleMigrationPendingError(err)) {
          auction.clearError?.();
        } else {
          return;
        }
      }
    }

    setNavStepOverride(null);
    setAutoBattleConfig({ speed: opts?.speed === 2 ? 2 : 1, viewResults: false });
  };

  const handleAutoBattleMatchComplete = async (res) => {
    const winnerSide =
      res.p1Wins > res.p2Wins ? 'A' : res.p2Wins > res.p1Wins ? 'B' : 'tie';
    const reportPayload = {
      mode: 'autobattle',
      winnerSide,
      teamAScore: res.p1Wins,
      teamBScore: res.p2Wins,
      p1Wins: res.p1Wins,
      p2Wins: res.p2Wins,
      player1Name: res.player1Name,
      player2Name: res.player2Name,
      rounds: res.rounds,
      playOfMatch: res.playOfMatch,
    };

    // Always persist locally so Option 3 card updates immediately & survives refresh
    const localRecord = {
      teamAScore: res.p1Wins,
      teamBScore: res.p2Wins,
      winnerSide,
      resultReport: res,
      savedAt: Date.now(),
    };
    saveLocalAutoBattleSession(roomId, localRecord);
    setLocalAutoSession(localRecord);

    // Persist authoritatively to Supabase (idempotent RPC in migration 057)
    if (auction.completeAutoBattle) {
      try {
        await auction.completeAutoBattle(reportPayload);
      } catch (err) {
        if (isAutoBattleMigrationPendingError(err)) {
          auction.clearError?.();
        }
      }
    }

    // Single-grant progression reward guard (never double-credits on refresh or replay)
    const alreadyDone =
      autoBattleSession?.status === 'completed' || hasAutoBattleRewardBeenClaimed(roomId);
    if (!alreadyDone) {
      markAutoBattleRewardClaimed(roomId);
      const viewerWon = isHost ? res.p1Wins > res.p2Wins : res.p2Wins > res.p1Wins;
      submitMatchResult({
        mode: 'pokeauction',
        matchId: `${auction.room?.id || roomId}-autobattle`,
        isCpu: Boolean(auction.room?.is_cpu_match),
        isOneDevice: false,
        didWin: viewerWon,
        isDraw: res.p1Wins === res.p2Wins,
        typesUsed: extractDistinctTeamTypes(auction.myTeam || []),
      });
    }
  };

  // Mount PokéDraft's exact 2.5D AutoBattleArena full-bleed with 100% 1:1 visual, VFX, SFX & BGM parity
  if (isAutoBattleOpen && hostTeam.length > 0 && guestTeam.length > 0) {
    return (
      <AutoBattleArena
        teamA={hostTeam}
        teamB={guestTeam}
        player1Name={hostName}
        player2Name={guestName}
        selectedRoles={EMPTY_AUCTION_ROLES}
        initialSpeed={autoBattleConfig?.speed === 2 ? 2 : 1}
        sourceMode="auction"
        trainerHandle={activeTrainer?.username || activeTrainer?.displayName || 'trainer'}
        trainerLevel={Number(activeTrainer?.level || 1)}
        battleSeed={autoBattleSeed}
        viewerSide={isHost ? 'p1' : 'p2'}
        returnLabel="Back to Auction"
        initialResults={shouldOpenSavedAutoResults ? savedAutoReport : null}
        alreadyCompleted={
          autoBattleSession?.status === 'completed' || hasAutoBattleRewardBeenClaimed(roomId)
        }
        onReturnToSwitchMode={() => {
          setAutoBattleConfig(null);
          setNavStepOverride('battle_select');
        }}
        onMatchComplete={handleAutoBattleMatchComplete}
        onNewDraft={() => onNavigate('auction-hub')}
        onBack={() => {
          setAutoBattleConfig(null);
          setNavStepOverride('battle_select');
        }}
        onExit={() => onNavigate('home')}
        onNavigate={onNavigate}
      />
    );
  }

  const auctionSubtitle =
    phase === 'auction'
      ? `${auction.session.current_lot_index ?? 1}/${auction.session.auction_count ?? 10} · Teams ${
          auction.myTeam.length
        }/${auction.requiredTeamSize} vs ${auction.opponentTeam.length}/${auction.requiredTeamSize} · ${
          auction.session.rebid_ties ? 'Rebid On' : 'Rebid Off'
        }`
      : phase === 'team_summary'
        ? 'Auction Complete · Acquired Pokémon Teams'
        : phase === 'battle_select'
          ? 'Auction Complete · Choose Battle Mode'
          : phase === 'battle'
            ? selectedMode === 'arena'
              ? 'Arena Battle'
              : selectedMode === 'classic'
                ? 'Classic Battle Simulation'
                : 'Auto Battle'
            : null;

  const isWideStage =
    phase === 'auction' ||
    phase === 'battle_select' ||
    phase === 'team_summary' ||
    ((phase === 'battle' || phase === 'results') &&
      (selectedMode === 'arena' || selectedMode === 'classic'));

  const handleStepBack = () => {
    if (phase === 'battle' || phase === 'results') {
      setNavStepOverride('battle_select');
      return;
    }
    if (phase === 'battle_select') {
      setNavStepOverride('team_summary');
      return;
    }
    if (navHistory?.goBack) {
      navHistory.goBack('auction-hub');
      return;
    }
    onNavigate('auction-hub');
  };

  const backButtonLabel =
    phase === 'battle' || phase === 'results'
      ? 'Choose Battle Mode'
      : phase === 'battle_select'
        ? 'Pokémon Selection'
        : 'Back';

  const handleIncompleteRematch = async () => {
    if (auction.actionLoading) return;
    const res = await auction.rematch();
    if (res?.room_id) {
      onNavigate('auction', res.room_id);
    }
  };

  // Guard helper retained for double-submit protection compatibility
  const handleStartCheck = () => {
    if (auction.actionLoading) return;
    auction.advanceAuction();
  };
  void handleStartCheck;

  return (
    <div className="relative isolate min-h-dvh bg-[#070b14] pt-4 pb-6 px-3.5 sm:px-4 overflow-x-clip">
      <AuctionBackdrop />
      <div className={`relative z-20 ${isWideStage ? 'max-w-7xl' : 'max-w-4xl'} mx-auto space-y-4`}>
        <div className="flex items-center justify-between gap-3">
          <BackButton
            label={backButtonLabel}
            fallbackRoute="auction-hub"
            onClick={handleStepBack}
            onNavigate={onNavigate}
          />
          <div className="hidden md:block">
            <AudioControls variant="compact" />
          </div>
        </div>
        <AuctionHeaderNav
          activePhase={
            phase === 'incomplete'
              ? 'results'
              : phase === 'battle_select' || phase === 'team_summary'
                ? 'battle'
                : phase
          }
          myLabel="YOU"
          myCoins={myCoins}
          oppLabel={oppName}
          oppCoins={oppCoins}
          subtitle={auctionSubtitle}
        />

        {phase === 'auction' && (
          <div className="grid grid-cols-1 lg:grid-cols-[260px_minmax(0,1fr)_260px] gap-4 items-start">
            <div className="order-2 lg:order-1">
              <PlayerTeamAuctionPanel
                title="MY TEAM"
                trainerName="You"
                owned={auction.myTeam}
                requiredCount={auction.requiredTeamSize}
                isMine
              />
            </div>

            <div className="order-1 lg:order-2 min-w-0">
              <SealedAuctionStage
                auction={auction}
                currentUserId={user?.id}
                oppDisplayName={oppName}
              />
            </div>

            <div className="order-3">
              <PlayerTeamAuctionPanel
                title="OPPONENT TEAM"
                trainerName={oppName}
                owned={auction.opponentTeam}
                requiredCount={auction.requiredTeamSize}
              />
            </div>
          </div>
        )}

        {phase === 'incomplete' && (
          <div className="w-full max-w-2xl mx-auto space-y-5 pt-2 pb-6">
            <div className="rounded-2xl bg-[#0d1422]/65 backdrop-blur-md border border-amber-400/50 p-6 text-center space-y-3 shadow-[0_8px_32px_rgba(0,0,0,0.45)]">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400/15 border border-amber-400/40 text-amber-300 text-xs font-black uppercase tracking-wider">
                <AlertTriangle className="w-3.5 h-3.5" />
                Match Incomplete
              </div>
              <h1 className="font-display text-2xl sm:text-3xl font-black uppercase tracking-tight text-white">
                Teams Not Full — Battle Cancelled
              </h1>
              <p className="text-xs sm:text-sm text-slate-300 max-w-lg mx-auto">
                {auction.session.incomplete_reason ||
                  'All auction Pokémon were completed, but both players must fill their required Pokémon team before entering battle.'}
              </p>
              <div className="text-xs font-mono-num font-bold text-slate-400 pt-1">
                You: <span className="text-amber-300">{auction.myTeam.length}/{auction.requiredTeamSize}</span> ·{' '}
                {oppName}: <span className="text-rose-300">{auction.opponentTeam.length}/{auction.requiredTeamSize}</span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <PlayerTeamAuctionPanel
                title="MY TEAM"
                trainerName="You"
                owned={auction.myTeam}
                requiredCount={auction.requiredTeamSize}
                isMine
              />
              <PlayerTeamAuctionPanel
                title="OPPONENT TEAM"
                trainerName={oppName}
                owned={auction.opponentTeam}
                requiredCount={auction.requiredTeamSize}
              />
            </div>

            <div className="grid grid-cols-2 gap-3 max-w-md mx-auto">
              <button
                type="button"
                disabled={auction.actionLoading}
                onClick={handleIncompleteRematch}
                className="min-h-[44px] py-3 rounded-xl bg-amber-400 text-slate-950 font-black text-sm hover:bg-amber-300 disabled:opacity-50 inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                Quick Rematch
              </button>
              <button
                type="button"
                onClick={() => onNavigate('auction-hub')}
                className="min-h-[44px] py-3 rounded-xl bg-[#0d1422]/75 border border-white/15 text-slate-100 font-bold text-sm hover:border-cyan-400/50 inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Home className="w-4 h-4" />
                Home
              </button>
            </div>
          </div>
        )}

        {phase === 'team_summary' && (
          <div className="w-full max-w-5xl mx-auto space-y-5 pt-2 pb-6">
            <section className="rounded-2xl bg-[#0d1422]/65 backdrop-blur-md border border-amber-400/45 p-5 sm:p-6 text-center space-y-3 shadow-[0_8px_32px_rgba(0,0,0,0.45)]">
              <div className="text-[11px] font-black uppercase tracking-[0.2em] text-amber-300">
                Acquired Auction Squads · Selection Complete
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-black text-white">
                Review Your Acquired Pokémon Teams
              </h2>
              <p className="text-xs sm:text-sm text-slate-300 max-w-xl mx-auto">
                Your auction picks and remaining coin balances are safely preserved. Continue when ready to choose your battle mode.
              </p>
              <button
                type="button"
                onClick={() => setNavStepOverride('battle_select')}
                className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs uppercase tracking-wider shadow-lg cursor-pointer"
              >
                Proceed to Choose Battle Mode
                <ArrowRight className="w-4 h-4" />
              </button>
            </section>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <PlayerTeamAuctionPanel
                title="MY TEAM"
                trainerName="You"
                owned={auction.myTeam}
                requiredCount={auction.requiredTeamSize}
                isMine
              />
              <PlayerTeamAuctionPanel
                title="OPPONENT TEAM"
                trainerName={oppName}
                owned={auction.opponentTeam}
                requiredCount={auction.requiredTeamSize}
              />
            </div>
          </div>
        )}

        {phase === 'battle_select' && (
          <>
            <AuctionBattleModeSelection
              auction={effectiveAuction}
              currentUserId={user?.id}
              oppDisplayName={oppName}
              activeBattleMode={selectedMode}
              activeBattlePhase={activeModeSession?.phase || serverPhase}
              onResumeActiveBattle={(modeKey) => {
                if (modeKey === 'autobattle') {
                  handleLaunchAutoBattle(effectiveModeSessions?.autobattle || null);
                  return;
                }
                setNavStepOverride(null);
              }}
              onLaunchAutoBattle={(modeState) => handleLaunchAutoBattle(modeState)}
            />
            {auction.bothTeamsFull && auctionModalOpen && (() => {
              const mySquad = (auction.myTeam || []).map((e) => ({
                ...e,
                cp: estimateDraftPokemonCp(e),
              }));
              const oppSquad = (auction.opponentTeam || []).map((e) => ({
                ...e,
                cp: estimateDraftPokemonCp(e),
              }));
              const myCp = mySquad.reduce((s, e) => s + (e.cp || 0), 0);
              const oppCp = oppSquad.reduce((s, e) => s + (e.cp || 0), 0);
              return (
                <BattleModeModal
                  open={auctionModalOpen}
                  sourceMode="auction"
                  mySquad={mySquad}
                  oppSquad={oppSquad}
                  myTotalCp={myCp}
                  oppTotalCp={oppCp}
                  vsSizeLabel={`${auction.requiredTeamSize}V${auction.requiredTeamSize}`}
                  onSelectMode={async (modeChoice, opts) => {
                    setAuctionModalOpen(false);
                    if (modeChoice === 'auto-battle') {
                      await handleLaunchAutoBattle(effectiveModeSessions?.autobattle || null, opts);
                      return;
                    }
                    if (auction.selectBattleMode) {
                      await auction.selectBattleMode(modeChoice === 'arena' ? 'arena' : 'classic');
                      setNavStepOverride(null);
                    }
                  }}
                  onClose={() => setAuctionModalOpen(false)}
                />
              );
            })()}
          </>
        )}

        {phase === 'battle' && selectedMode === 'arena' && (
          <AuctionArenaBattleStage
            auction={effectiveAuction}
            currentUserId={user?.id}
            oppDisplayName={oppName}
            onNavigate={onNavigate}
            onBackToBattleSelect={() => setNavStepOverride('battle_select')}
          />
        )}

        {phase === 'battle' && selectedMode === 'classic' && (
          <AuctionClassicBattleStage
            auction={effectiveAuction}
            currentUserId={user?.id}
            oppDisplayName={oppName}
            typeMatrix={typeMatrix}
            onNavigate={onNavigate}
            onBackToBattleSelect={() => setNavStepOverride('battle_select')}
          />
        )}

        {phase === 'results' && selectedMode === 'arena' && (
          <AuctionArenaBattleStage
            auction={effectiveAuction}
            currentUserId={user?.id}
            oppDisplayName={oppName}
            onNavigate={onNavigate}
            onBackToBattleSelect={() => setNavStepOverride('battle_select')}
          />
        )}

        {phase === 'results' && selectedMode === 'classic' && (
          <AuctionClassicBattleStage
            auction={effectiveAuction}
            currentUserId={user?.id}
            oppDisplayName={oppName}
            typeMatrix={typeMatrix}
            onNavigate={onNavigate}
            onBackToBattleSelect={() => setNavStepOverride('battle_select')}
          />
        )}
      </div>
    </div>
  );
}
