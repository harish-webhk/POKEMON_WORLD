import { useMemo } from 'react';
import { ShieldAlert, Swords } from 'lucide-react';
import { resolveMemberDisplayName } from '../utils/matchConfig.js';
import MatchFlowHeader from '../components/MatchFlowHeader.jsx';
import { useAuth } from '../hooks/useAuth.jsx';
import { useMatchSetup } from '../hooks/useMatchSetup.js';
import { usePokemonBattle } from '../hooks/usePokemonBattle.js';
import { useRoomTeams } from '../hooks/useRoomTeams.js';
import BattlePreparationPage from './BattlePreparationPage.jsx';
import BattleResultsPage from './BattleResultsPage.jsx';
import PokemonBattleArena from './PokemonBattleArena.jsx';
import { useBattleFinaleHold } from '../components/battle/animations/BattleAnimationController.js';

export default function BattleArenaPage({ roomId, typeMatrix, onNavigate }) {
  const { user } = useAuth();
  const setup = useMatchSetup(roomId, user?.id);
  const { room, walletsByPlayer, loading: teamsLoading } = useRoomTeams(roomId);

  const hostId = setup.room?.host_id || room?.host_id || null;
  const battle = usePokemonBattle(roomId, user?.id, { hostId });
  const { holdingFinale, skipFinale } = useBattleFinaleHold(battle.battleMatch);

  const membersByPlayer = useMemo(() => {
    const map = new Map();
    for (const m of setup.activeMembers || []) {
      map.set(m.player_id, m);
    }
    return map;
  }, [setup.activeMembers]);

  if (!roomId) {
    return (
      <div className="min-h-dvh overflow-x-hidden max-w-lg mx-auto px-4 sm:px-6 py-12 text-center">
        <div className="pl-glass-card p-8 space-y-4">
          <h1 className="font-display text-xl font-extrabold pl-title-gradient">No Room Selected</h1>
          <button
            type="button"
            onClick={() => onNavigate('join-room')}
            className="px-5 pl-btn-gold text-xs cursor-pointer"
          >
            Join a Room
          </button>
        </div>
      </div>
    );
  }

  if (setup.loading || teamsLoading || battle.loading) {
    return (
      <div className="min-h-dvh overflow-x-hidden max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-4">
        <div className="h-24 pl-glass-card animate-pulse" />
        <div className="h-[460px] pl-glass-card animate-pulse" />
      </div>
    );
  }

  if (setup.wasRemoved) {
    return (
      <div className="min-h-dvh overflow-x-hidden max-w-lg mx-auto px-4 sm:px-6 py-12 text-center">
        <div className="pl-glass-card border-rose-500/35 p-8 space-y-4">
          <ShieldAlert className="w-10 h-10 text-rose-400 mx-auto" />
          <h1 className="font-display text-xl font-extrabold text-white">Access Restricted</h1>
          <p className="text-xs text-slate-300">
            Only active room battle participants can view or submit actions in this battle.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="px-5 pl-btn-gold text-xs cursor-pointer"
          >
            Return Home
          </button>
        </div>
      </div>
    );
  }

  const bm = battle.battleMatch;
  if (!bm) {
    return (
      <div className="min-h-dvh overflow-x-hidden max-w-3xl mx-auto px-4 sm:px-6 py-8 space-y-4">
        <MatchFlowHeader
          room={room || setup.room}
          activeMembers={setup.activeMembers}
          currentStep="draft"
          realtimeStatus={battle.realtimeStatus}
          onNavigate={onNavigate}
        />
        <div className="pl-glass-card p-8 text-center space-y-4">
          <Swords className="w-10 h-10 text-amber-300 mx-auto" />
          <h1 className="font-display text-xl font-extrabold pl-title-gradient">
            Battle Not Initialized Yet
          </h1>
          <p className="text-xs text-slate-300 max-w-md mx-auto">
            {battle.error ||
              'Both trainers must complete their drafted squads before the room host starts the 6v6 Pokémon battle.'}
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            {hostId === user?.id && (
              <button
                type="button"
                disabled={battle.actionLoading}
                onClick={() => battle.initializeBattle()}
                className="px-5 pl-btn-cyan text-xs uppercase cursor-pointer disabled:opacity-50"
              >
                {battle.actionLoading ? 'Initializing Battle...' : 'Initialize 6v6 Battle ▶'}
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('team', roomId)}
              className="px-4 min-h-[44px] rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-white cursor-pointer"
            >
              Inspect Teams
            </button>
          </div>
        </div>
      </div>
    );
  }

  const memberA = membersByPlayer.get(bm.team_a_player_id);
  const rawProfA =
    walletsByPlayer.get(bm.team_a_player_id)?.player_profiles ||
    memberA?.player_profiles ||
    {};
  const profileA = {
    ...rawProfA,
    display_name: resolveMemberDisplayName(memberA, rawProfA.display_name || 'Player 1'),
  };

  const memberB = membersByPlayer.get(bm.team_b_player_id);
  const rawProfB =
    walletsByPlayer.get(bm.team_b_player_id)?.player_profiles ||
    memberB?.player_profiles ||
    {};
  const profileB = bm.team_b_is_cpu
    ? {
        display_name: bm.cpu_trainer_name || room?.cpu_trainer_name || 'PokéBot',
        username: `CPU · ${(bm.cpu_difficulty || room?.cpu_difficulty || 'normal').toUpperCase()}`,
        is_cpu: true,
      }
    : {
        ...rawProfB,
        display_name: resolveMemberDisplayName(memberB, rawProfB.display_name || 'Player 2'),
      };

  const battleBackRoute =
    (room?.game_mode || setup.room?.game_mode) === 'auction' ? 'auction' : 'comparison';
  const battleExitRoute =
    (room?.game_mode || setup.room?.game_mode) === 'auction' ? 'auction-hub' : 'home';

  if (bm.phase === 'preparation' || bm.phase === 'lead_selection') {
    return (
      <BattlePreparationPage
        battle={battle}
        profileA={profileA}
        profileB={profileB}
        currentUserId={user?.id}
        onNavigate={onNavigate}
        onExit={() => onNavigate(battleExitRoute)}
        backFallbackRoute={battleBackRoute}
        backFallbackParam={roomId}
      />
    );
  }

  if ((bm.phase === 'completed' || bm.status === 'completed') && !holdingFinale) {
    return (
      <BattleResultsPage
        roomId={roomId}
        typeMatrix={typeMatrix}
        onNavigate={onNavigate}
        battleHookData={battle}
        setupOverride={setup}
        walletsByPlayerOverride={walletsByPlayer}
        profileAOverride={profileA}
        profileBOverride={profileB}
      />
    );
  }

  return (
    <PokemonBattleArena
      key={bm.id || roomId}
      battle={battle}
      profileA={profileA}
      profileB={profileB}
      onNavigate={onNavigate}
      roomId={roomId}
      backFallbackRoute={battleBackRoute}
      backFallbackParam={roomId}
      onFinaleContinue={skipFinale}
    />
  );
}
