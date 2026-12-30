import { useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, ShieldAlert } from 'lucide-react';
import { useProgression } from '../../hooks/useProgression.jsx';
import { extractDistinctTeamTypes } from '../../progression/xpEngine.js';
import { fetchPokemonDetail } from '../../services/pokemonService.js';
import { sortAuctionOwnerships } from '../../utils/classicAuctionBattleHelpers.js';
import ClassicBattleView from '../battle/classic/ClassicBattleView.jsx';

function normalizeAuctionSlotForClassic(ownership, detailsMap = null) {
  const pid = Number(ownership?.pokemon_id || ownership?.pokemon?.id || 0);
  const full = pid && detailsMap?.get ? detailsMap.get(pid) : null;
  const p = full || ownership?.pokemon || ownership || {};
  const stats = p.pokemon_stats || p.base_stats || {};
  const abilities = Array.isArray(p.pokemon_abilities) ? p.pokemon_abilities : [];
  const firstAbility = abilities[0]?.abilities?.display_name || ownership?.ability_display_name || null;

  return {
    pokemon_id: pid || p.id,
    pokemon_name: p.display_name || p.name || 'Pokémon',
    display_name: p.display_name || p.name || 'Pokémon',
    primary_type: p.primary_type || ownership?.primary_type || null,
    secondary_type: p.secondary_type || ownership?.secondary_type || null,
    artwork_url: p.official_artwork_url || p.artwork_url || null,
    sprite_url: p.front_default_sprite || p.sprite_url || null,
    base_stats: stats,
    pokemon_stats: stats,
    pokemon_abilities: abilities,
    pokemon_moves: Array.isArray(p.pokemon_moves) ? p.pokemon_moves : [],
    ability_display_name: firstAbility,
    purchase_price: ownership?.purchase_price ?? 0,
  };
}

/**
 * Unified PokéAuction Classic Battle Stage:
 * Reuses the exact shared ClassicBattleView (CardClashArena + Battle-Mechanic role matchups + VictoryCelebration)
 * used by PokéDraft Classic Battle while preserving PokéAuction ownerships, wallets, mode isolation, and RPC persistence.
 */
export default function AuctionClassicBattleStage({
  auction,
  currentUserId,
  oppDisplayName,
  typeMatrix = null,
  onNavigate,
  onBackToBattleSelect = null,
}) {
  const {
    session,
    room,
    ownerships = [],
    myWallet,
    opponentWallet,
    actionLoading,
    completeClassicBattle,
    rematch,
  } = auction;

  const isHost = Boolean(room && currentUserId && room.host_id === currentUserId);
  const hostId = room?.host_id || null;
  const isCpuMatch = Boolean(room?.is_cpu_match);
  const mySide = isHost ? 'A' : 'B';

  const sideAOwnerships = useMemo(
    () =>
      sortAuctionOwnerships(
        ownerships.filter((o) => !o.is_cpu && o.owner_id === hostId)
      ),
    [ownerships, hostId]
  );

  const sideBOwnerships = useMemo(
    () =>
      sortAuctionOwnerships(
        isCpuMatch
          ? ownerships.filter((o) => o.is_cpu)
          : ownerships.filter((o) => !o.is_cpu && o.owner_id && o.owner_id !== hostId)
      ),
    [ownerships, hostId, isCpuMatch]
  );

  const [detailsMap, setDetailsMap] = useState(() => new Map());
  const hydratedSessionRef = useRef(null);

  useEffect(() => {
    const sig = `${session?.id || 'local'}:${ownerships.map((o) => o.pokemon_id).join(',')}`;
    if (!ownerships.length || hydratedSessionRef.current === sig) return;
    const needsHydration = ownerships.some((o) => !Array.isArray(o?.pokemon?.pokemon_moves));
    if (!needsHydration) {
      hydratedSessionRef.current = sig;
      return;
    }

    let cancelled = false;
    hydratedSessionRef.current = sig;
    const uniqueIds = Array.from(
      new Set(ownerships.map((o) => Number(o.pokemon_id)).filter(Boolean))
    );

    Promise.allSettled(
      uniqueIds.map(async (pid) => {
        const detail = await fetchPokemonDetail(pid);
        return detail?.id ? [pid, detail] : null;
      })
    ).then((results) => {
      if (cancelled) return;
      const next = new Map();
      for (const r of results) {
        if (r.status === 'fulfilled' && r.value) {
          next.set(r.value[0], r.value[1]);
        }
      }
      if (next.size > 0) setDetailsMap(next);
    });

    return () => {
      cancelled = true;
    };
  }, [session?.id, ownerships]);

  const resolvedTeamA = useMemo(
    () => sideAOwnerships.map((o) => normalizeAuctionSlotForClassic(o, detailsMap)),
    [sideAOwnerships, detailsMap]
  );

  const resolvedTeamB = useMemo(
    () => sideBOwnerships.map((o) => normalizeAuctionSlotForClassic(o, detailsMap)),
    [sideBOwnerships, detailsMap]
  );

  const hostProfile =
    (isHost ? myWallet?.player_profiles : opponentWallet?.player_profiles) || {};
  const guestProfile =
    (isHost ? opponentWallet?.player_profiles : myWallet?.player_profiles) || {};

  const trainerAName = isHost
    ? hostProfile.display_name || hostProfile.username || 'You'
    : oppDisplayName;
  const trainerBName = isHost
    ? oppDisplayName
    : guestProfile.display_name || guestProfile.username || 'You';

  const classicModeSession = auction.modeSessions?.classic || null;
  const isCompletedAlready = Boolean(classicModeSession?.status === 'completed');

  const savedResultSessionRef = useRef(null);
  const reportedProgRef = useRef(null);
  const [rematchBusy, setRematchBusy] = useState(false);
  const [rematchErr, setRematchErr] = useState(null);
  const { submitMatchResult } = useProgression();

  useEffect(() => {
    if (session?.rematch_room_id && session.rematch_room_id !== room?.id) {
      onNavigate('auction', session.rematch_room_id);
    }
  }, [session?.rematch_room_id, room?.id, onNavigate]);

  const handleQuickRematch = async () => {
    if (rematchBusy || actionLoading) return;
    setRematchBusy(true);
    setRematchErr(null);
    try {
      const res = await rematch();
      if (res?.room_id) {
        onNavigate('auction', res.room_id);
      }
    } catch (err) {
      setRematchErr(err.message || 'Could not launch auction rematch.');
    } finally {
      setRematchBusy(false);
    }
  };

  if (auction.loading && resolvedTeamA.length === 0 && resolvedTeamB.length === 0) {
    return (
      <div className="max-w-3xl mx-auto py-16 text-center space-y-3 text-slate-300">
        <Loader2 className="w-7 h-7 animate-spin text-cyan-400 mx-auto" />
        <div className="text-xs font-bold uppercase tracking-widest text-cyan-300">
          Loading PokéAuction Classic Battle...
        </div>
      </div>
    );
  }

  if (resolvedTeamA.length === 0 || resolvedTeamB.length === 0) {
    return (
      <div className="max-w-lg mx-auto rounded-2xl bg-[#0d1422]/65 backdrop-blur-md border border-rose-500/40 p-6 text-center space-y-4">
        <ShieldAlert className="w-8 h-8 text-rose-400 mx-auto" />
        <div className="text-sm font-bold text-white">Auction Teams Not Ready</div>
        <p className="text-xs text-slate-300">
          Both trainers must own at least 1 Pokémon from the auction to start Classic Battle.
        </p>
        {onBackToBattleSelect && (
          <button
            type="button"
            onClick={onBackToBattleSelect}
            className="px-4 py-2 rounded-xl bg-amber-400 text-slate-950 font-black text-xs cursor-pointer"
          >
            Choose Battle Mode
          </button>
        )}
      </div>
    );
  }

  const handleComplete = ({ score, matchups }) => {
    const winnerSide = score.A > score.B ? 'A' : score.B > score.A ? 'B' : 'tie';
    const didMySideWin = winnerSide === mySide;
    const isDraw = winnerSide === 'tie';
    const myRoster = isHost ? resolvedTeamA : resolvedTeamB;

    if (session?.id && reportedProgRef.current !== session.id) {
      reportedProgRef.current = session.id;
      submitMatchResult({
        mode: 'classic_battle',
        matchId: `auction-classic-online:${session.id}`,
        roomId: room?.id || null,
        isOnline: !isCpuMatch,
        isCpu: isCpuMatch,
        didWin: didMySideWin,
        isDraw,
        typesUsed: extractDistinctTeamTypes(myRoster),
      });
    }

    if (
      session?.id &&
      !isCompletedAlready &&
      savedResultSessionRef.current !== session.id &&
      completeClassicBattle
    ) {
      savedResultSessionRef.current = session.id;
      completeClassicBattle({
        mode: 'pokedraft_classic_unified',
        winnerSide,
        winnerName:
          winnerSide === 'A' ? trainerAName : winnerSide === 'B' ? trainerBName : 'Draw',
        teamASurviving: Math.floor(score.A),
        teamBSurviving: Math.floor(score.B),
        exactScoreA: score.A,
        exactScoreB: score.B,
        totalTurns: matchups.length,
        draws: matchups.filter((m) => m.winner === 'tie').length,
        rounds: matchups.map((m, idx) => ({
          roundNumber: idx + 1,
          role: m.role,
          roleId: m.roleId,
          pokemonAName: m.pokemonA?.display_name || m.pokemonA?.pokemon_name || 'Host',
          pokemonBName: m.pokemonB?.display_name || m.pokemonB?.pokemon_name || 'Opponent',
          scoreA: m.scoreA,
          scoreB: m.scoreB,
          winnerSide: m.winner,
        })),
      }).catch(() => {
        savedResultSessionRef.current = null;
      });
    }
  };

  return (
    <ClassicBattleView
      resolvedTeamA={resolvedTeamA}
      resolvedTeamB={resolvedTeamB}
      nameA={trainerAName}
      nameB={trainerBName}
      battleSessionId={session?.id || room?.id || 'auction-classic'}
      isCpuMatch={isCpuMatch}
      typeMatrix={typeMatrix}
      viewerSide={mySide}
      modeLabel="PokéAuction · Classic Battle"
      backLabel={onBackToBattleSelect ? 'Choose Battle Mode' : 'Auction Hub'}
      exitLabel="Auction Hub"
      rematchLabel={isCpuMatch ? 'Rematch CPU' : 'Rematch Auction'}
      rematchLoading={rematchBusy || actionLoading}
      rematchError={rematchErr}
      initialComplete={isCompletedAlready}
      onRematch={handleQuickRematch}
      onBackToDraft={onBackToBattleSelect}
      onExit={() => onNavigate('auction-hub')}
      onMatchComplete={handleComplete}
    />
  );
}
