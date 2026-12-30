import { useEffect, useState } from 'react';
import {
  Bot,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Crown,
  LogOut,
  Play,
  Radio,
  Settings,
  ShieldAlert,
  Sliders,
  UserMinus,
  Users,
  XCircle,
} from 'lucide-react';
import { isRoomStatusTerminal } from '../battle/cpuDecisionEngine.js';
import BackButton from '../components/BackButton.jsx';
import PrimaryActionDock from '../components/ui/PrimaryActionDock.tsx';
import { getAvatarUrl } from '../data/avatars.js';
import { useAuth } from '../hooks/useAuth.jsx';
import { useMatchSetup } from '../hooks/useMatchSetup.js';
import { useNavigationHistory } from '../hooks/useNavigationHistory.jsx';
import { useRoomLobby } from '../hooks/useRoomLobby.js';
import { startAuctionSession } from '../services/auctionService.js';
import { resolveMemberDisplayName } from '../utils/matchConfig.js';

const ROOM_STATUS_STYLES = {
  waiting: {
    label: 'Waiting for Players',
    className: 'bg-sky-500/15 text-sky-300 border-sky-500/35',
  },
  pre_auction: {
    label: 'Pre-Auction Ready (Started)',
    className: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
  },
  in_draft: {
    label: 'Live Draft Active',
    className: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
  },
  in_auction: {
    label: 'Live Auction Active',
    className: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
  },
  in_battle: {
    label: '6v6 Battle Active',
    className: 'bg-purple-500/15 text-purple-300 border-purple-500/35',
  },
  completed: {
    label: 'Match Completed',
    className: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
  },
  closed: {
    label: 'Room Closed',
    className: 'bg-rose-500/15 text-rose-300 border-rose-500/35',
  },
  cancelled: {
    label: 'Room Cancelled',
    className: 'bg-rose-500/15 text-rose-300 border-rose-500/35',
  },
  expired: {
    label: 'Room Expired',
    className: 'bg-slate-500/15 text-slate-300 border-slate-500/35',
  },
};

export default function RoomLobbyPage({ roomId, onNavigate }) {
  const { user } = useAuth();
  const navHistory = useNavigationHistory();
  const {
    room,
    activeMembers,
    myMembership,
    isHost,
    wasRemoved,
    startReadiness,
    loading,
    actionLoading,
    error,
    realtimeStatus,
    toggleReady,
    updateSettings,
    removeMember,
    leave,
    close,
    start,
  } = useRoomLobby(roomId, user?.id);
  const setup = useMatchSetup(roomId, user?.id);
  const matchCfg = setup?.matchConfig;

  const [copied, setCopied] = useState(false);
  const [editingRoom, setEditingRoom] = useState(false);
  const [nextRoomName, setNextRoomName] = useState('');
  const [nextMaxPlayers, setNextMaxPlayers] = useState(8);
  const [launchingAuction, setLaunchingAuction] = useState(false);
  const [launchError, setLaunchError] = useState(null);

  useEffect(() => {
    if (navHistory?.isReturningBack?.()) return;
    if (room?.game_mode === 'auction') {
      onNavigate('auction', room.id);
    } else if (room?.status === 'in_auction') {
      onNavigate('auction', room.id);
    } else if (room?.status === 'in_draft') {
      onNavigate('draft', room.id);
    } else if (room?.status === 'in_battle') {
      onNavigate('battle', room.id);
    } else if (room?.status === 'waiting' && room?.game_mode === 'draft') {
      onNavigate('matchup', room.id);
    }
  }, [room?.status, room?.id, room?.game_mode, onNavigate, navHistory]);

  const handleLaunchAuction = async () => {
    setLaunchError(null);
    setLaunchingAuction(true);
    try {
      await startAuctionSession(room.id);
      onNavigate('auction', room.id);
    } catch (err) {
      setLaunchError(err.message);
    } finally {
      setLaunchingAuction(false);
    }
  };

  useEffect(() => {
    if (room) {
      setNextRoomName(room.room_name || '');
      setNextMaxPlayers(room.max_players || 8);
    }
  }, [room]);

  if (!roomId) {
    return (
      <div className="max-w-lg mx-auto px-4 sm:px-6 py-12 text-center space-y-4">
        <div className="pl-glass-card p-8 space-y-4">
          <h1 className="font-display text-xl font-bold text-slate-100">
            No Room Selected
          </h1>
          <p className="text-xs text-slate-400">
            Create a private room or join one with an invitation code.
          </p>
          <div className="flex justify-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('create-room')}
              className="px-4 py-2 rounded-xl bg-amber-400 text-slate-950 font-semibold text-xs cursor-pointer"
            >
              Create Room
            </button>
            <button
              type="button"
              onClick={() => onNavigate('join-room')}
              className="px-4 py-2 rounded-xl bg-slate-900 border border-slate-700 text-slate-200 font-semibold text-xs cursor-pointer"
            >
              Join Room
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-4">
        <div className="h-28 pl-glass-card animate-pulse" />
        <div className="h-72 pl-glass-card animate-pulse" />
      </div>
    );
  }

  if (wasRemoved) {
    return (
      <div className="max-w-lg mx-auto px-4 sm:px-6 py-12">
        <div className="pl-glass-card border-rose-500/35 p-8 text-center space-y-4">
          <ShieldAlert className="w-10 h-10 text-rose-400 mx-auto" />
          <h1 className="font-display text-xl font-bold text-slate-100">
            Removed from Lobby
          </h1>
          <p className="text-xs text-slate-400">
            The room host removed you from this private draft lobby.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('join-room')}
            className="px-4 py-2 rounded-xl bg-amber-400 text-slate-950 font-semibold text-xs cursor-pointer"
          >
            Join Another Room
          </button>
        </div>
      </div>
    );
  }

  if (!room) {
    return (
      <div className="max-w-lg mx-auto px-4 sm:px-6 py-12">
        <div className="pl-glass-card p-8 text-center space-y-4">
          <h1 className="font-display text-xl font-bold text-slate-100">
            Lobby Unavailable
          </h1>
          <p className="text-xs text-slate-400">
            {error || 'This private room could not be found or you do not have permission to view it.'}
          </p>
          <button
            type="button"
            onClick={() => onNavigate('join-room')}
            className="px-4 py-2 rounded-xl bg-amber-400 text-slate-950 font-semibold text-xs cursor-pointer"
          >
            Join by Code
          </button>
        </div>
      </div>
    );
  }

  const statusMeta = ROOM_STATUS_STYLES[room.status] || ROOM_STATUS_STYLES.waiting;
  const isWaiting = room.status === 'waiting';
  const myReady = Boolean(myMembership?.is_ready);
  const isActiveMember = myMembership?.status === 'active';

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(room.invite_code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    try {
      await updateSettings({
        roomName: nextRoomName,
        maxPlayers: Number(nextMaxPlayers),
      });
      setEditingRoom(false);
    } catch {
      // Error surfaced via hook
    }
  };

  const handleLeave = async () => {
    await leave();
    onNavigate('profile');
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 pl-dock-clearance space-y-6">
      {/* Room Banner */}
      <section className="pl-glass-card p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2.5">
            <BackButton
              fallbackRoute={room.game_mode === 'auction' ? 'auction-hub' : 'draft-hub'}
              onNavigate={onNavigate}
            />
            <h1 className="font-display text-2xl font-bold text-slate-50">
              {room.room_name}
            </h1>
            <span
              className={`px-2.5 py-0.5 rounded-lg text-xs font-semibold border ${statusMeta.className}`}
            >
              {statusMeta.label}
            </span>
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-medium border ${
                realtimeStatus === 'SUBSCRIBED'
                  ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                  : 'bg-amber-500/10 text-amber-300 border-amber-500/30'
              }`}
            >
              <Radio className="w-3 h-3" />
              {realtimeStatus === 'SUBSCRIBED' ? 'Realtime Live' : 'Sync Polling'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-200">
              <Users className="w-4 h-4 text-amber-300" />
              <span className="font-mono-num">
                {activeMembers.length} / {room.max_players}
              </span>{' '}
              Players Joined
            </span>
            <span>·</span>
            <span>Private Room</span>
          </div>
        </div>

        {/* Invite Code Box */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="pl-glass-inset px-3.5 py-2 flex items-center gap-3">
            <div>
              <div className="text-[10px] uppercase tracking-wider text-slate-500">
                Invitation Code
              </div>
              <div className="font-mono-num text-base font-bold tracking-widest text-amber-300">
                {room.invite_code}
              </div>
            </div>
            <button
              type="button"
              onClick={handleCopyCode}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs font-semibold text-slate-200 hover:border-amber-400/50 cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-300" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Copy
                </>
              )}
            </button>
          </div>

          {isActiveMember && isWaiting && (
            <button
              type="button"
              disabled={actionLoading}
              onClick={handleLeave}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-xs font-semibold text-slate-300 hover:text-rose-300 cursor-pointer disabled:opacity-50"
            >
              <LogOut className="w-3.5 h-3.5" />
              Leave Room
            </button>
          )}
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="rounded-xl bg-rose-500/10 border border-rose-500/35 p-4 text-xs text-rose-300"
        >
          {error}
        </div>
      )}

      {room.status === 'pre_auction' && (
        <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/35 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-300 shrink-0 mt-0.5" />
            <div className="space-y-1 text-xs">
              <div className="font-bold text-sm text-emerald-200">
                Lobby Locked — Ready to Launch Live Auction
              </div>
              <p className="text-slate-300 leading-relaxed">
                All {activeMembers.length} players are ready. Initializing the auction grants each player exactly 100 auction points and 6 roster slots.
              </p>
              {launchError && (
                <p className="text-rose-300 font-semibold">{launchError}</p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('draft', room.id)}
              className="px-4 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-slate-100 font-bold text-xs hover:border-amber-400/50 cursor-pointer"
            >
              Open Draft Arena
            </button>
          </div>
        </div>
      )}

      {(room.status === 'in_auction' || isRoomStatusTerminal(room.status)) && (
        <div className="rounded-2xl bg-amber-500/10 border border-amber-400/40 p-5 flex items-center justify-between gap-4">
          <div className="text-xs space-y-1">
            <div className="font-bold text-sm text-amber-200">
              {room.status === 'in_auction'
                ? 'Live Auction in Progress'
                : `Match ${room.status.charAt(0).toUpperCase() + room.status.slice(1)} (Read-Only)`}
            </div>
            <p className="text-slate-300">
              {room.status === 'in_auction'
                ? 'Enter the Auction Arena to view live lots, place bids, and inspect team rosters.'
                : 'This room has ended and cannot be reopened. You may inspect final read-only results.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate(room.game_mode === 'auction' ? 'auction' : 'results', room.id)}
            className="px-4 py-2.5 rounded-xl bg-amber-400 text-slate-950 font-bold text-xs cursor-pointer shrink-0"
          >
            {room.status === 'in_auction' ? 'Enter Auction Arena' : 'View Final Results'}
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Player Roster */}
        <section className="lg:col-span-8 pl-glass-card p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-base font-bold text-slate-100">
              Lobby Roster ({activeMembers.length}/{room.max_players})
            </h2>

            {isActiveMember && isWaiting && (
              <button
                type="button"
                disabled={actionLoading}
                onClick={() => toggleReady(!myReady)}
                className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer disabled:opacity-50 ${
                  myReady
                    ? 'bg-emerald-500/20 text-emerald-200 border-emerald-500/45 hover:bg-emerald-500/30'
                    : 'bg-amber-400 text-slate-950 border-amber-300 hover:bg-amber-300'
                }`}
              >
                {myReady ? (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    Ready (Click to Unready)
                  </>
                ) : (
                  <>
                    <Clock className="w-4 h-4" />
                    Mark as Ready
                  </>
                )}
              </button>
            )}
          </div>

          <div className="space-y-2.5">
            {activeMembers.map((member) => {
              const profile = member.player_profiles || {};
              const memberIsHost = member.player_id === room.host_id;
              const isSelf = member.player_id === user?.id;
              const avatarSrc = getAvatarUrl(profile.avatar_key, profile.avatar_url);

              return (
                <div
                  key={member.id}
                  className="pl-glass-inset p-3.5 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-xl bg-slate-900 border border-slate-800 p-1 flex items-center justify-center shrink-0">
                      <img
                        src={avatarSrc}
                        alt={profile.display_name || 'Player'}
                        className="w-full h-full object-contain"
                      />
                    </div>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-sm text-slate-100 truncate">
                          {resolveMemberDisplayName(member, 'Trainer')}
                        </span>
                        {profile.username && (
                          <span className="font-mono-num text-xs text-slate-400">
                            @{profile.username}
                          </span>
                        )}
                        {isSelf && (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-800 text-slate-300">
                            You
                          </span>
                        )}
                        {memberIsHost && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/35">
                            <Crown className="w-3 h-3" />
                            Host
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {member.is_ready ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/35">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Ready
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium bg-slate-900 text-slate-400 border border-slate-800">
                        <Clock className="w-3.5 h-3.5" />
                        Waiting
                      </span>
                    )}

                    {isHost && !memberIsHost && isWaiting && (
                      <button
                        type="button"
                        disabled={actionLoading}
                        onClick={() => removeMember(member.player_id)}
                        title="Remove player from room"
                        className="p-2 rounded-lg bg-slate-900 border border-slate-800 text-slate-400 hover:text-rose-300 hover:border-rose-500/40 cursor-pointer disabled:opacity-45"
                      >
                        <UserMinus className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
            {room.is_cpu_match && (
              <div className="rounded-xl bg-[#0B0F17] border border-emerald-500/35 p-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-xl bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center shrink-0">
                    <Bot className="w-5 h-5 text-emerald-300" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-sm text-slate-100 truncate">
                        {room.cpu_trainer_name || 'PokéBot'}
                      </span>
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/35">
                        CPU Bot · {(room.cpu_difficulty || 'normal').toUpperCase()}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Automated Server Opponent (Not a human player)
                    </div>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 shrink-0">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Bot Ready
                </span>
              </div>
            )}
          </div>
        </section>

        {/* Host Controls & Readiness Sidebar */}
        <aside className="lg:col-span-4 space-y-4">
          <div className="pl-glass-card p-5 space-y-4">
            <h2 className="font-display text-sm font-bold uppercase tracking-wider text-slate-300">
              Match Readiness
            </h2>
            <p className="text-xs leading-relaxed text-slate-300">
              {startReadiness.reason}
            </p>

            {isHost ? (
              <div className="space-y-3 pt-2 border-t border-slate-800">
                {isWaiting && (
                  <>
                    <button
                      type="button"
                      onClick={() => onNavigate('setup', room.id)}
                      className="w-full inline-flex items-center justify-center gap-2 py-2 rounded-xl bg-amber-400/15 border border-amber-400/45 text-xs font-bold text-amber-200 hover:bg-amber-400/25 cursor-pointer"
                    >
                      <Sliders className="w-3.5 h-3.5" />
                      Configure Match Setup
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingRoom((prev) => !prev)}
                      className="w-full inline-flex items-center justify-center gap-2 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs font-semibold text-slate-200 hover:border-slate-600 cursor-pointer"
                    >
                      <Settings className="w-3.5 h-3.5" />
                      {editingRoom ? 'Cancel Settings' : 'Room Settings'}
                    </button>
                  </>
                )}

                {editingRoom && isWaiting && (
                  <form onSubmit={handleSaveSettings} className="space-y-3 pt-2">
                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-slate-400" htmlFor="edit-room-name">
                        Room Name
                      </label>
                      <input
                        id="edit-room-name"
                        type="text"
                        value={nextRoomName}
                        onChange={(e) => setNextRoomName(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg bg-[#0B0F17] border border-slate-800 text-xs text-slate-100"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-slate-400" htmlFor="edit-room-max">
                        Max Players
                      </label>
                      <select
                        id="edit-room-max"
                        value={nextMaxPlayers}
                        onChange={(e) => setNextMaxPlayers(Number(e.target.value))}
                        className="w-full px-3 py-2 rounded-lg bg-[#0B0F17] border border-slate-800 text-xs text-slate-100"
                      >
                        {[2, 3, 4, 5, 6, 7, 8].map((n) => (
                          <option key={n} value={n}>
                            {n} Players
                          </option>
                        ))}
                      </select>
                    </div>
                    <button
                      type="submit"
                      disabled={actionLoading}
                      className="w-full py-2 rounded-lg bg-amber-400 text-slate-950 font-semibold text-xs cursor-pointer"
                    >
                      Save Settings
                    </button>
                  </form>
                )}

                {!isRoomStatusTerminal(room.status) && (
                  <button
                    type="button"
                    disabled={actionLoading}
                    onClick={close}
                    className="w-full inline-flex items-center justify-center gap-2 py-2 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs font-semibold text-rose-300 hover:bg-rose-500/20 cursor-pointer disabled:opacity-50"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    Close Room
                  </button>
                )}
              </div>
            ) : (
              <div className="pt-2 border-t border-slate-800 space-y-3 text-xs text-slate-400">
                <p>
                  Waiting for the host to start the game once all joined players are ready.
                </p>
                {isWaiting && (
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() => onNavigate('setup', room.id)}
                      className="w-full inline-flex items-center justify-center gap-2 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs font-semibold text-slate-200 hover:border-amber-400/50 cursor-pointer"
                    >
                      <Sliders className="w-3.5 h-3.5 text-amber-300" />
                      View Match Setup
                    </button>
                  </div>
                )}
              </div>
            )}
            {!isRoomStatusTerminal(room.status) && (
              <div className="pt-2 border-t border-slate-800" />
            )}
          </div>

          {matchCfg && (
            <div className="pl-glass-card p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-xs font-bold uppercase tracking-wider text-slate-300">
                  Match Configuration
                </h2>
                <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-slate-900 border border-slate-700 text-amber-300">
                  {matchCfg.setup_status === 'locked' || !isWaiting ? 'Locked' : 'Configuring'}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div className="rounded-lg bg-[#0B0F17] border border-slate-800/80 p-2">
                  <span className="text-slate-500 block">Team Size</span>
                  <strong className="text-slate-100 font-mono-num">{matchCfg.team_size} Pokémon</strong>
                </div>
                <div className="rounded-lg bg-[#0B0F17] border border-slate-800/80 p-2">
                  <span className="text-slate-500 block">Series</span>
                  <strong className="text-slate-100 font-mono-num">Best of {matchCfg.battle_rounds}</strong>
                </div>
                <div className="rounded-lg bg-[#0B0F17] border border-slate-800/80 p-2">
                  <span className="text-slate-500 block">Battle Mode</span>
                  <strong className="text-slate-100 capitalize">
                    {matchCfg.battle_mode} · {matchCfg.abilities_enabled ? 'Abilities On' : 'No Abilities'}
                  </strong>
                </div>
                <div className="rounded-lg bg-[#0B0F17] border border-slate-800/80 p-2">
                  <span className="text-slate-500 block">
                    {room.game_mode === 'auction' ? 'Wallet / Timer' : 'Turn / Skips'}
                  </span>
                  <strong className="text-amber-300 font-mono-num">
                    {room.game_mode === 'auction'
                      ? `${matchCfg.starting_budget} pts · ${matchCfg.bid_duration_seconds}s`
                      : `${matchCfg.draft_turn_duration_seconds}s · ${matchCfg.allow_pass ? `${matchCfg.max_passes_per_player} skips` : 'No skips'}`}
                  </strong>
                </div>
              </div>
            </div>
          )}
        </aside>
      </div>

      {room.status === 'pre_auction' && isHost ? (
        <PrimaryActionDock
          dockTestId="room-lobby-action-dock"
          testId="room-lobby-launch-auction-btn"
          variant="amber"
          disabled={launchingAuction}
          loading={launchingAuction}
          loadingLabel="INITIALIZING WALLETS..."
          label="LAUNCH LIVE AUCTION (100 PTS)"
          icon={<Play className="w-4 h-4 fill-current" />}
          onClick={handleLaunchAuction}
        />
      ) : room.status === 'in_auction' || room.status === 'completed' ? (
        <PrimaryActionDock
          dockTestId="room-lobby-action-dock"
          testId="room-lobby-enter-match-btn"
          variant="emerald"
          label={room.status === 'in_auction' ? 'ENTER AUCTION ARENA' : 'VIEW FINAL RESULTS'}
          icon={<Play className="w-4 h-4 fill-current" />}
          onClick={() => onNavigate(room.status === 'in_auction' ? 'auction' : 'team-compare', room.id)}
        />
      ) : isHost ? (
        <PrimaryActionDock
          dockTestId="room-lobby-action-dock"
          testId="room-lobby-start-btn"
          variant="emerald"
          disabled={!startReadiness.canStart || actionLoading}
          loading={actionLoading}
          loadingLabel="STARTING..."
          label={room.game_mode === 'auction' ? 'START AUCTION SETUP' : 'START POKÉDRAFT ARENA'}
          disabledLabel={startReadiness.reason || 'WAITING FOR PLAYERS TO READY'}
          icon={<Play className="w-4 h-4 fill-current" />}
          onClick={start}
          secondaryActions={
            isWaiting ? (
              <button
                type="button"
                onClick={() => onNavigate('setup', room.id)}
                className="min-h-[46px] px-4 rounded-xl bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/45 text-xs font-extrabold uppercase tracking-wider text-amber-200 cursor-pointer"
              >
                Setup Lobby
              </button>
            ) : null
          }
        />
      ) : (
        isActiveMember &&
        isWaiting && (
          <PrimaryActionDock
            dockTestId="room-lobby-action-dock"
            testId="room-lobby-ready-btn"
            variant={myReady ? 'emerald' : 'amber'}
            disabled={actionLoading}
            label={myReady ? 'READY ✓' : 'READY'}
            sublabel={myReady ? 'Waiting for Host to start match' : 'Lock in readiness so Host can launch'}
            icon={<CheckCircle2 className="w-4 h-4" />}
            onClick={() => toggleReady(!myReady)}
          />
        )
      )}
    </div>
  );
}
