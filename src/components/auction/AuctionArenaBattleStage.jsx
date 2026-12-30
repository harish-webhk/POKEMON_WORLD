import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, RotateCcw } from 'lucide-react';
import { usePokemonBattle } from '../../hooks/usePokemonBattle.js';
import BattlePreparationPage from '../../pages/BattlePreparationPage.jsx';
import BattleResultsPage from '../../pages/BattleResultsPage.jsx';
import PokemonBattleArena from '../../pages/PokemonBattleArena.jsx';
import { useBattleFinaleHold } from '../battle/animations/BattleAnimationController.js';

export default function AuctionArenaBattleStage({
  auction,
  currentUserId,
  oppDisplayName,
  onNavigate,
  onBackToBattleSelect = null,
}) {
  const { room, myWallet, opponentWallet, actionLoading } = auction;
  const roomId = room?.id || null;
  const hostId = room?.host_id || null;

  const battle = usePokemonBattle(roomId, currentUserId, {
    hostId,
    autoInit: false,
  });

  const [rematchPending, setRematchPending] = useState(false);
  const syncedSessionOnDoneRef = useRef(false);

  const bm = battle.battleMatch;
  const { holdingFinale, skipFinale } = useBattleFinaleHold(bm);

  // Ensure auction_sessions refreshes once Arena Battle finishes so state persists everywhere
  useEffect(() => {
    if (
      bm &&
      (bm.phase === 'completed' || bm.status === 'completed') &&
      auction.session?.phase !== 'results' &&
      !syncedSessionOnDoneRef.current
    ) {
      syncedSessionOnDoneRef.current = true;
      auction.refresh({ silent: true });
    }
  }, [bm, auction]);

  const handleWrappedNavigate = useCallback(
    (route, param) => {
      if (route === 'battle-results' || route === 'results') {
        battle.refresh({ silent: true });
        auction.refresh({ silent: true });
        return;
      }
      if (route === 'home' || route === 'draft-hub' || route === 'draft') {
        onNavigate('auction-hub');
        return;
      }
      onNavigate(route, param);
    },
    [onNavigate, battle, auction]
  );

  const handleAuctionRematch = async () => {
    if (rematchPending || actionLoading) return;
    setRematchPending(true);
    try {
      const res = await auction.rematch();
      if (res?.room_id) {
        onNavigate('auction', res.room_id);
      }
    } finally {
      setRematchPending(false);
    }
  };

  const myProf = myWallet?.player_profiles || {};
  const oppProf = opponentWallet?.player_profiles || {};
  const isHost = Boolean(room && currentUserId && room.host_id === currentUserId);

  const profileA = useMemo(
    () =>
      isHost
        ? { ...myProf, display_name: myProf.display_name || myProf.username || 'Host' }
        : { ...oppProf, display_name: oppDisplayName },
    [isHost, myProf, oppProf, oppDisplayName]
  );

  const profileB = useMemo(
    () =>
      room?.is_cpu_match
        ? {
            display_name: oppDisplayName,
            username: `CPU · ${(room.cpu_difficulty || 'normal').toUpperCase()}`,
            is_cpu: true,
          }
        : isHost
          ? { ...oppProf, display_name: oppDisplayName }
          : { ...myProf, display_name: myProf.display_name || myProf.username || 'Challenger' },
    [room?.is_cpu_match, room?.cpu_difficulty, oppDisplayName, isHost, oppProf, myProf]
  );

  if (battle.loading && !bm) {
    return (
      <div className="max-w-3xl mx-auto py-16 text-center space-y-3 text-slate-300">
        <Loader2 className="w-7 h-7 animate-spin text-amber-400 mx-auto" />
        <div className="text-xs font-bold uppercase tracking-widest text-amber-300">
          Loading Pokémon Arena Battle...
        </div>
      </div>
    );
  }

  if (!bm) {
    return (
      <div className="max-w-md mx-auto py-12 text-center rounded-2xl bg-[#111827] border border-slate-800 p-6 space-y-4">
        <p className="text-xs text-slate-300">
          Synchronizing Arena Battle state with server...
        </p>
        <button
          type="button"
          onClick={() => battle.refresh()}
          className="px-4 py-2 rounded-xl bg-amber-400 text-slate-950 font-black text-xs inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Retry Sync
        </button>
      </div>
    );
  }

  if (bm.phase === 'preparation' || bm.phase === 'lead_selection') {
    return (
      <BattlePreparationPage
        battle={battle}
        profileA={profileA}
        profileB={profileB}
        currentUserId={currentUserId}
        onNavigate={handleWrappedNavigate}
        onBack={onBackToBattleSelect}
        backLabel="Choose Battle Mode"
        hideBackButton
      />
    );
  }

  if ((bm.phase === 'completed' || bm.status === 'completed') && !holdingFinale) {
    return (
      <BattleResultsPage
        roomId={roomId}
        onNavigate={handleWrappedNavigate}
        battleHookData={battle}
        profileAOverride={profileA}
        profileBOverride={profileB}
        onRematchOverride={handleAuctionRematch}
        onBackToDraftOverride={onBackToBattleSelect || (() => onNavigate('auction-hub'))}
        backToDraftLabel={onBackToBattleSelect ? 'Choose Battle Mode' : 'Back to PokéAuction'}
        hideBackButton={Boolean(onBackToBattleSelect)}
        hideCompareButton
        onExitOverride={() => onNavigate('auction-hub')}
      />
    );
  }

  return (
    <PokemonBattleArena
      key={bm.id || roomId}
      battle={battle}
      profileA={profileA}
      profileB={profileB}
      onNavigate={handleWrappedNavigate}
      onBack={onBackToBattleSelect}
      hideBackButton
      roomId={roomId}
      onFinaleContinue={skipFinale}
    />
  );
}
