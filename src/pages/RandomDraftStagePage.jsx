import { useMemo, useState } from 'react';
import { ShieldAlert, Swords } from 'lucide-react';
import AutoBattleArena from '../components/draft/AutoBattleArena.tsx';
import DraftArenaView from '../components/draft/DraftArenaView.jsx';
import PokeDraftBackdrop from '../components/draft/PokeDraftBackdrop.jsx';
import { useAuth } from '../hooks/useAuth.jsx';
import { useMatchSetup } from '../hooks/useMatchSetup.js';
import { usePrivateDraft } from '../hooks/usePrivateDraft.js';
import { useProgression } from '../hooks/useProgression.jsx';
import { extractDistinctTeamTypes } from '../progression/xpEngine.js';
import { resolveMemberDisplayName } from '../utils/matchConfig.js';
import { normalizeSelectedRoles } from '../utils/pokemonRoleRecommendations.js';

export default function RandomDraftStagePage({ roomId, typeMatrix = null, onNavigate }) {
  const { user, activeTrainer } = useAuth();
  const { submitMatchResult } = useProgression();
  const setup = useMatchSetup(roomId, user?.id);
  const draft = usePrivateDraft(roomId, user?.id);
  const [autoBattleConfig, setAutoBattleConfig] = useState(null);
  const [reopenModeModal, setReopenModeModal] = useState(false);

  const ds = draft.draftSession;
  const teamSize = ds?.team_size ?? setup.matchConfig.team_size ?? 6;
  const selectedRoles = useMemo(
    () =>
      normalizeSelectedRoles(
        ds?.selected_roles?.length ? ds.selected_roles : setup.matchConfig?.selected_roles,
        teamSize
      ),
    [ds?.selected_roles, setup.matchConfig?.selected_roles, teamSize]
  );
  const hostId = ds?.host_id ?? setup.room?.host_id;
  const isCpuMatch = Boolean(setup.room?.is_cpu_match);

  const guestMember = useMemo(() => {
    if (isCpuMatch) {
      return {
        is_cpu: true,
        player_id: null,
        player_profiles: {
          display_name: setup.room?.cpu_trainer_name || 'PokéBot',
          username: 'cpu-bot',
        },
      };
    }
    return (
      setup.activeMembers.find(
        (m) => m.player_id === ds?.guest_id || m.player_id !== hostId
      ) || null
    );
  }, [isCpuMatch, setup.room?.cpu_trainer_name, setup.activeMembers, ds?.guest_id, hostId]);

  const hostMember = useMemo(
    () => setup.activeMembers.find((m) => m.player_id === hostId) || null,
    [setup.activeMembers, hostId]
  );

  const hostSlotsMap = useMemo(
    () => draft.slotsByPlayer.get(hostId) || new Map(),
    [draft.slotsByPlayer, hostId]
  );

  const guestSlotsMap = useMemo(() => {
    if (isCpuMatch) return draft.slotsByPlayer.get('cpu') || new Map();
    return guestMember ? draft.slotsByPlayer.get(guestMember.player_id) || new Map() : new Map();
  }, [isCpuMatch, draft.slotsByPlayer, guestMember]);

  const mySlotsMap = useMemo(
    () => (user?.id ? draft.slotsByPlayer.get(user.id) || new Map() : new Map()),
    [draft.slotsByPlayer, user?.id]
  );

  if (!roomId) {
    return (
      <div className="draft-arena-page relative isolate min-h-dvh overflow-x-hidden bg-[#070b14]">
        <PokeDraftBackdrop />
        <div className="relative z-20 max-w-lg mx-auto px-4 sm:px-6 py-12 text-center">
          <div className="pl-glass-card p-8 space-y-4">
            <h1 className="font-display text-xl font-bold text-slate-100">No Room Selected</h1>
            <button
              type="button"
              onClick={() => onNavigate('join-room')}
              className="px-4 py-2 rounded-xl bg-amber-400 text-slate-950 font-semibold text-xs cursor-pointer"
            >
              Join a Room
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (setup.loading || draft.loading) {
    return (
      <div className="draft-arena-page relative isolate min-h-dvh overflow-x-hidden bg-[#070b14]">
        <PokeDraftBackdrop />
        <div className="relative z-20 max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-4">
          <div className="h-28 pl-glass-card animate-pulse" />
          <div className="h-96 pl-glass-card animate-pulse" />
        </div>
      </div>
    );
  }

  if (setup.wasRemoved) {
    return (
      <div className="draft-arena-page relative isolate min-h-dvh overflow-x-hidden bg-[#070b14]">
        <PokeDraftBackdrop />
        <div className="relative z-20 max-w-lg mx-auto px-4 sm:px-6 py-12 text-center">
          <div className="pl-glass-card border-rose-500/35 p-8 space-y-4">
            <ShieldAlert className="w-10 h-10 text-rose-400 mx-auto" />
            <h1 className="font-display text-xl font-bold text-slate-100">Access Removed</h1>
            <button
              type="button"
              onClick={() => onNavigate('home')}
              className="px-4 py-2 rounded-xl bg-amber-400 text-slate-950 font-semibold text-xs cursor-pointer"
            >
              Return Home
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!setup.room) {
    return (
      <div className="draft-arena-page relative isolate min-h-dvh overflow-x-hidden bg-[#070b14]">
        <PokeDraftBackdrop />
        <div className="relative z-20 max-w-lg mx-auto px-4 sm:px-6 py-12 text-center">
          <div className="pl-glass-card p-8 space-y-4">
            <h1 className="font-display text-xl font-bold text-slate-100">Draft Arena Unavailable</h1>
            <button
              type="button"
              onClick={() => onNavigate('join-room')}
              className="px-4 py-2 rounded-xl bg-amber-400 text-slate-950 font-semibold text-xs cursor-pointer"
            >
              Join Room
            </button>
          </div>
        </div>
      </div>
    );
  }

  const room = setup.room;
  if (room.status === 'waiting' || !ds) {
    return (
      <div className="draft-arena-page relative isolate min-h-dvh overflow-x-hidden bg-[#070b14]">
        <PokeDraftBackdrop />
        <div className="relative z-20 max-w-6xl mx-auto px-4 sm:px-6 py-5 sm:py-6">
          <section className="pl-glass-card p-8 text-center space-y-4 max-w-lg mx-auto mt-10">
            <Swords className="w-10 h-10 text-amber-300 mx-auto" />
            <h2 className="font-display text-xl font-bold text-slate-100">
              Draft Has Not Started Yet
            </h2>
            <p className="text-xs text-slate-400">
              Return to Match Setup and click START DRAFT to initialize turn-by-turn drafting.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('matchup', room.id)}
              className="px-5 py-2.5 rounded-xl bg-amber-400 text-slate-950 font-bold text-xs cursor-pointer"
            >
              Go to Match Setup
            </button>
          </section>
        </div>
      </div>
    );
  }

  const isHost = Boolean(user?.id && room.host_id === user.id);
  const hostTurnActive =
    ds.status === 'active' && !ds.current_turn_is_cpu && ds.current_player_id === hostId;
  const guestTurnActive =
    ds.status === 'active' &&
    (isCpuMatch
      ? Boolean(ds.current_turn_is_cpu)
      : Boolean(guestMember && ds.current_player_id === guestMember.player_id));

  const activePlayerName = hostTurnActive
    ? resolveMemberDisplayName(hostMember, 'Player 1')
    : resolveMemberDisplayName(guestMember, isCpuMatch ? 'PokéBot' : 'Player 2');

  const passesMap = ds.passes_used || {};
  const hostPassesUsed = Number(passesMap[hostId] || 0);
  const guestPassesUsed = isCpuMatch
    ? Number(passesMap.cpu || 0)
    : guestMember
      ? Number(passesMap[guestMember.player_id] || 0)
      : 0;

  const waitingTurnLabel = hostTurnActive
    ? 'Host is choosing a Pokémon'
    : isCpuMatch
      ? `${guestMember?.player_profiles?.display_name || 'PokéBot'} is choosing a Pokémon`
      : 'Guest is choosing a Pokémon';

  const participants = [
    {
      id: hostId || 'host',
      member: hostMember,
      roleLabel: 'Host',
      accent: 'blue',
      slotsMap: hostSlotsMap,
      isActiveTurn: hostTurnActive,
      isSelf: user?.id === hostId,
      passesUsed: hostPassesUsed,
    },
    {
      id: isCpuMatch ? 'cpu' : guestMember?.player_id || 'guest',
      member: guestMember,
      roleLabel: isCpuMatch ? 'CPU Bot' : 'Guest',
      accent: 'red',
      slotsMap: guestSlotsMap,
      isActiveTurn: guestTurnActive,
      isSelf: Boolean(guestMember && user?.id === guestMember.player_id),
      passesUsed: guestPassesUsed,
    },
  ];

  const handleChooseWatchMode = async (mode, opts = undefined) => {
    if (draft.actionLoading) return;
    setReopenModeModal(false);
    if (mode === 'auto-battle') {
      if (!ds?.battle_started && isHost) {
        try {
          await draft.startBattle();
        } catch {
          // Proceed into live 2.5D auto-battle even if battle_started flag already set
        }
      }
      setAutoBattleConfig({ speed: opts?.speed === 2 ? 2 : 1 });
      return;
    }
    if (!ds?.battle_started && isHost) {
      await draft.startBattle();
    }
    onNavigate(mode === 'arena' ? 'battle' : 'comparison', room.id);
  };

  if (autoBattleConfig) {
    const sortedHostSlots = Array.from(hostSlotsMap.values()).sort(
      (a, b) => Number(a.slot_number || 0) - Number(b.slot_number || 0)
    );
    const sortedGuestSlots = Array.from(guestSlotsMap.values()).sort(
      (a, b) => Number(a.slot_number || 0) - Number(b.slot_number || 0)
    );
    const hostDisplayName = resolveMemberDisplayName(hostMember, 'Player 1');
    const guestDisplayName = resolveMemberDisplayName(
      guestMember,
      isCpuMatch ? 'PokéBot' : 'Player 2'
    );
    const amHost = user?.id === hostId || isCpuMatch;
    // Canonical Host (p1) vs Guest/CPU (p2) ordering + shared deterministic battleSeed
    // so both players in an online PokéDraft watch the exact same Auto Battle outcome!
    const teamA = sortedHostSlots;
    const teamB = sortedGuestSlots;
    const p1Name = hostDisplayName;
    const p2Name = guestDisplayName;
    const sharedDraftBattleSeed = `draft:${room.id}:${ds?.id || 's'}:autobattle`;

    return (
      <AutoBattleArena
        teamA={teamA}
        teamB={teamB}
        player1Name={p1Name}
        player2Name={p2Name}
        selectedRoles={selectedRoles}
        initialSpeed={autoBattleConfig.speed}
        battleSeed={sharedDraftBattleSeed}
        sourceMode="draft"
        trainerHandle={activeTrainer?.username || activeTrainer?.displayName || 'trainer'}
        trainerLevel={Number(activeTrainer?.level || 1)}
        onReturnToSwitchMode={() => {
          setAutoBattleConfig(null);
          setReopenModeModal(true);
        }}
        onMatchComplete={(res) => {
          const myWins = amHost ? res.p1Wins : res.p2Wins;
          const oppWins = amHost ? res.p2Wins : res.p1Wins;
          submitMatchResult({
            mode: 'pokedraft',
            matchId: `${room.id}-autobattle`,
            isCpu: isCpuMatch,
            isOneDevice: false,
            didWin: myWins > oppWins,
            isDraw: myWins === oppWins,
            typesUsed: extractDistinctTeamTypes(amHost ? teamA : teamB),
          });
        }}
        onNewDraft={() => onNavigate('draft-hub')}
        onBack={() => setAutoBattleConfig(null)}
        onExit={() => onNavigate('home')}
        onNavigate={onNavigate}
      />
    );
  }

  return (
    <DraftArenaView
      mode="online"
      matchId={room.id}
      participants={participants}
      draftSession={ds}
      teamSize={teamSize}
      selectedRoles={selectedRoles}
      typeMatrix={typeMatrix}
      activePlayerName={activePlayerName}
      isMyTurn={draft.isMyTurn}
      isCpuTurn={isCpuMatch && guestTurnActive}
      cpuDisplayName={guestMember?.player_profiles?.display_name || 'PokéBot'}
      waitingTurnLabel={waitingTurnLabel}
      mySlotsMap={mySlotsMap}
      privatePokemon={draft.privateTurn?.pokemon || null}
      canPass={Boolean(draft.privateTurn?.can_pass)}
      passesRemaining={draft.privateTurn?.passes_remaining ?? 0}
      passed={draft.passed}
      remainingSeconds={draft.remainingSeconds}
      realtimeStatus={draft.realtimeStatus}
      actionLoading={draft.actionLoading}
      actionType={draft.actionType}
      skipStatusMessage={draft.skipStatusMessage}
      error={draft.error}
      clearError={draft.clearError}
      canStartBattle={isHost || Boolean(ds.battle_started)}
      onPlaceSlot={(slotNumber) => draft.placePokemon({ slotNumber })}
      onPassPokemon={() => draft.passPokemon()}
      onStartBattleMode={handleChooseWatchMode}
      onOpenTeamCompare={() => onNavigate('team-compare', room.id)}
      onOpenTeamAnalytics={() => onNavigate('team', room.id)}
      onInspectPokemon={(id) => onNavigate('detail', id)}
      onGiveUp={() => draft.forfeitMatch()}
      onReturnToLobby={() => onNavigate('lobby', room.id)}
      onViewMatchDetails={() => onNavigate('battle-results', room.id)}
      initialWatchModalOpen={reopenModeModal}
      onExit={() => onNavigate('home')}
    />
  );
}
