import { useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import ClassicBattleView from '../components/battle/classic/ClassicBattleView.jsx';
import { useAuth } from '../hooks/useAuth.jsx';
import { useProgression } from '../hooks/useProgression.jsx';
import { extractDistinctTeamTypes } from '../progression/xpEngine.js';
import { useMatchSetup } from '../hooks/useMatchSetup.js';
import { usePokemonBattle } from '../hooks/usePokemonBattle.js';
import { useRoomTeams } from '../hooks/useRoomTeams.js';
import { createCpuRoom } from '../services/roomService.js';
import { resolveMemberDisplayName } from '../utils/matchConfig.js';

export function PokemonComparisonView(props) {
  return <ClassicBattleView {...props} />;
}

export { ClassicBattleView };

function normalizeRosterSlot(entry) {
  const p = entry?.pokemon || {};
  const stats = p.pokemon_stats || p.base_stats || {};
  return {
    pokemon_id: entry?.pokemon_id || p.id,
    pokemon_name: entry?.pokemon_name || p.display_name || p.name || 'Pokémon',
    display_name: p.display_name || entry?.pokemon_name || p.name || 'Pokémon',
    primary_type: p.primary_type || entry?.primary_type || null,
    secondary_type: p.secondary_type || entry?.secondary_type || null,
    artwork_url: p.official_artwork_url || p.artwork_url || entry?.artwork_url || null,
    sprite_url: p.front_default_sprite || p.sprite_url || entry?.sprite_url || null,
    base_stats: stats,
    ability_display_name: entry?.ability_display_name || null,
  };
}

export default function PokemonComparisonPage({ roomId, typeMatrix = null, onNavigate }) {
  const { user } = useAuth();
  const { submitMatchResult } = useProgression();
  const setup = useMatchSetup(roomId, user?.id);
  const teams = useRoomTeams(roomId);
  const battle = usePokemonBattle(roomId, user?.id, {
    hostId: setup.room?.host_id || null,
    autoInit: false,
  });

  const [rematchLoading, setRematchLoading] = useState(false);
  const [rematchError, setRematchError] = useState(null);

  const memberMap = useMemo(
    () => new Map((setup.activeMembers || []).map((member) => [member.player_id, member])),
    [setup.activeMembers]
  );

  const hostPlayerId =
    battle.battleMatch?.team_a_player_id ||
    setup.room?.host_id ||
    setup.activeMembers?.[0]?.player_id ||
    null;

  const isCpuMatch = Boolean(
    setup.room?.is_cpu_match ||
      battle.battleMatch?.team_b_is_cpu ||
      teams.room?.is_cpu_match
  );

  const opponentPlayerId = isCpuMatch
    ? 'cpu'
    : battle.battleMatch?.team_b_player_id ||
      setup.activeMembers?.find((m) => m.player_id !== hostPlayerId)?.player_id ||
      teams.session?.guest_id ||
      null;

  const resolvedTeamA = useMemo(() => {
    if ((battle.teamASlots || []).length > 0) return battle.teamASlots;
    if (!hostPlayerId || !teams.teamsByPlayer) return [];
    return (teams.teamsByPlayer.get(hostPlayerId) || []).map(normalizeRosterSlot);
  }, [battle.teamASlots, teams.teamsByPlayer, hostPlayerId]);

  const resolvedTeamB = useMemo(() => {
    if ((battle.teamBSlots || []).length > 0) return battle.teamBSlots;
    if (!opponentPlayerId || !teams.teamsByPlayer) return [];
    return (teams.teamsByPlayer.get(opponentPlayerId) || []).map(normalizeRosterSlot);
  }, [battle.teamBSlots, teams.teamsByPlayer, opponentPlayerId]);

  const memberA = memberMap.get(hostPlayerId);
  const memberB = isCpuMatch ? null : memberMap.get(opponentPlayerId);

  const nameA = resolveMemberDisplayName(memberA, 'Player 1');
  const nameB = isCpuMatch
    ? setup.room?.cpu_trainer_name || battle.battleMatch?.team_b_name || 'CPU'
    : resolveMemberDisplayName(memberB, battle.battleMatch?.team_b_name || 'Player 2');

  const handleRematch = async () => {
    if (rematchLoading) return;
    setRematchError(null);
    if (!isCpuMatch) {
      onNavigate('draft-hub');
      return;
    }
    setRematchLoading(true);
    try {
      const nextRoom = await createCpuRoom({
        roomName: `${nameA} vs ${nameB} · Rematch`,
        gameMode: 'draft',
        difficulty: setup.room?.cpu_difficulty || 'normal',
        draftOrder: setup.matchConfig?.draft_order || 'alternating',
      });
      if (nextRoom?.id) {
        onNavigate('matchup', nextRoom.id);
      } else {
        onNavigate('draft-hub');
      }
    } catch (err) {
      setRematchError(err.message || 'Could not start CPU rematch.');
    } finally {
      setRematchLoading(false);
    }
  };

  if (setup.loading || (teams.loading && battle.loading)) {
    return (
      <div className="max-w-6xl mx-auto p-12 text-center text-slate-300 flex items-center justify-center gap-2">
        <Loader2 className="w-5 h-5 animate-spin text-amber-400" /> Preparing Classic Battle Sim…
      </div>
    );
  }

  const selectedRoles =
    setup.matchConfig?.selected_roles?.length
      ? setup.matchConfig.selected_roles
      : teams.session?.selected_roles || null;
  const dynamicSize = Math.max(
    1,
    Number(teams.session?.team_size ?? setup.matchConfig?.team_size ?? resolvedTeamA.length ?? 6)
  );

  const viewerSide =
    user?.id && opponentPlayerId === user.id && hostPlayerId !== user.id ? 'B' : 'A';

  return (
    <PokemonComparisonView
      resolvedTeamA={resolvedTeamA}
      resolvedTeamB={resolvedTeamB}
      nameA={nameA}
      nameB={nameB}
      battleSessionId={roomId}
      isCpuMatch={isCpuMatch}
      typeMatrix={typeMatrix}
      selectedRoles={selectedRoles}
      viewerSide={viewerSide}
      modeLabel="PokéDraft · Classic Battle"
      watchFullBattleLabel={`Watch Full ${dynamicSize}v${dynamicSize} Battle`}
      arenaBtnLabel={`${dynamicSize}v${dynamicSize} Arena`}
      rematchLoading={rematchLoading}
      rematchError={rematchError}
      onRematch={handleRematch}
      onWatchFullBattle={() => onNavigate('battle', roomId)}
      onBackToDraft={() => onNavigate('draft', roomId)}
      onExit={() => onNavigate('home')}
      onMatchComplete={({ score }) => {
        const myIsB = viewerSide === 'B';
        const myScoreVal = myIsB ? score.B : score.A;
        const oppScoreVal = myIsB ? score.A : score.B;
        const myRoster = myIsB ? resolvedTeamB : resolvedTeamA;
        submitMatchResult({
          mode: 'classic_battle',
          matchId: `pokedraft-classic:${roomId}`,
          roomId,
          isOnline: !isCpuMatch,
          isCpu: isCpuMatch,
          didWin: myScoreVal > oppScoreVal,
          isDraw: myScoreVal === oppScoreVal,
          opponentId: myIsB ? hostPlayerId : opponentPlayerId,
          typesUsed: extractDistinctTeamTypes(myRoster || []),
        });
      }}
    />
  );
}
