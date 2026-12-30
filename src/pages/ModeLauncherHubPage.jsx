import { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  Bot,
  Crown,
  DoorOpen,
  Gavel,
  History,
  KeyRound,
  Loader2,
  PlusSquare,
  Swords,
  Users,
  XCircle,
} from 'lucide-react';
import {
  CPU_DIFFICULTIES,
  getRoomResumeRoute,
  getRoomStageLabel,
} from '../battle/cpuDecisionEngine.js';
import AuctionBackdrop from '../components/auction/AuctionBackdrop.jsx';
import BackButton from '../components/BackButton.jsx';
import PokeDraftLanding from '../components/draft/PokeDraftLanding.jsx';
import { getSavedLocalDraftSummary } from '../utils/localDraftEngine.js';
import { useAuth } from '../hooks/useAuth.jsx';
import {
  cancelHumanMatchmaking,
  createCpuRoom,
  fetchMyActiveRooms,
  fetchMyCompletedRooms,
  joinHumanMatchmaking,
  joinRoomByCode,
  normalizeInviteCode,
  pollHumanMatchmaking,
  validateInviteCode,
} from '../services/roomService.js';
import { isSupabaseConfigured } from '../services/supabaseClient.js';

const MODE_CONTENT = {
  auction: {
    badge: 'Live Wallet Bidding Mode',
    title: 'Pokémon Auction',
    subtitle:
      'Compete against another trainer or PokéBot with 100-point wallets, outbid rivals on live lots, and build your 6-Pokémon roster.',
    createLabel: 'Create Private Room',
    createHint: 'Generate an invite code for friends and customize lobby settings.',
    steps: [
      'Choose Play Against Human (matchmaking / private code) or Play Against CPU.',
      'Ready up in the Lobby to initialize 100-point wallets.',
      'Nominate random Pokémon lots, bid smartly, and settle wins.',
    ],
    accentBorder: 'border-amber-400/45',
    accentText: 'text-amber-300',
    primaryBtn: 'bg-amber-400 text-slate-950 hover:bg-amber-300',
    icon: Gavel,
  },
  draft: {
    badge: 'ONLINE · 1V1 OR UP TO 4 PLAYERS',
    title: 'PLAY ONLINE',
    subtitle: 'Draft against friends in real time.',
    createLabel: 'Create Private Room',
    createHint: 'Customize draft filters & skip rules, then invite your opponent.',
    steps: [
      'Play Against Human (queue or invite code) or Play Against CPU (Easy/Normal/Hard/Expert).',
      'Alternate private random reveals, Skip & Reroll, and strategic slot picks.',
      'Battle 6-versus-6 until all Pokémon on one team faint to crown a winner.',
    ],
    accentBorder: 'border-emerald-400/45',
    accentText: 'text-emerald-300',
    primaryBtn: 'bg-emerald-400 text-slate-950 hover:bg-emerald-300',
    icon: Swords,
  },
};

const CPU_DIFFICULTY_DESCRIPTIONS = {
  easy: 'Relaxed bot · never skips, casual bidding & basic battle moves.',
  normal: 'Balanced bot · skips weak draws, reserves budget & picks STAB counters.',
  hard: 'Tactical bot · type-aware selective draft, aggressive bidding & smart switching.',
  expert: 'Champion bot · high-BST threshold (490+), avoids duplicate types & optimizes role slots.',
};

export default function ModeLauncherHubPage({ mode = 'draft', onNavigate }) {
  const { isRegistered, user } = useAuth();
  const isAuthenticated = Boolean(isRegistered && user?.id);
  const cfg = MODE_CONTENT[mode] || MODE_CONTENT.draft;
  const Icon = cfg.icon;

  const [myRooms, setMyRooms] = useState([]);
  const [roomsLoading, setRoomsLoading] = useState(false);
  const [completedRooms, setCompletedRooms] = useState([]);
  const [showHistory, setShowHistory] = useState(false);

  const [inviteCode, setInviteCode] = useState('');
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState(null);

  const [cpuDifficulty, setCpuDifficulty] = useState('normal');
  const [startingCpu, setStartingCpu] = useState(false);
  const [cpuError, setCpuError] = useState(null);

  const [queueState, setQueueState] = useState('idle'); // idle | searching | expired | error
  const [queueSeconds, setQueueSeconds] = useState(0);
  const [queueError, setQueueError] = useState(null);

  const loadRooms = useCallback(() => {
    if (!isAuthenticated || !user?.id || !isSupabaseConfigured()) {
      setMyRooms([]);
      setCompletedRooms([]);
      return;
    }
    setRoomsLoading(true);
    Promise.all([
      fetchMyActiveRooms(user.id, mode).catch(() => []),
      fetchMyCompletedRooms(user.id, { gameMode: mode, limit: 8 }).catch(() => []),
    ])
      .then(([activeList, historyList]) => {
        setMyRooms(activeList || []);
        setCompletedRooms(historyList || []);
      })
      .finally(() => setRoomsLoading(false));
  }, [isAuthenticated, user?.id, mode]);

  useEffect(() => {
    loadRooms();
  }, [loadRooms]);

  // Human matchmaking poll timer when queueState === 'searching'
  useEffect(() => {
    if (queueState !== 'searching' || !isAuthenticated || !isSupabaseConfigured()) {
      return undefined;
    }

    const secTimer = setInterval(() => {
      setQueueSeconds((prev) => prev + 1);
    }, 1000);

    const pollTimer = setInterval(async () => {
      try {
        const res = await pollHumanMatchmaking();
        if (res?.status === 'matched' && res?.room?.id) {
          setQueueState('idle');
          onNavigate(mode === 'auction' ? 'lobby' : 'matchup', res.room.id);
        } else if (res?.status === 'expired') {
          setQueueState('expired');
          setQueueError('Matchmaking timed out after 5 minutes. Start a new search or play CPU.');
        }
      } catch {
        // Retry silently on transient network blip
      }
    }, 2500);

    return () => {
      clearInterval(secTimer);
      clearInterval(pollTimer);
    };
  }, [queueState, isAuthenticated, mode, onNavigate]);

  const handleJoinSubmit = async (e) => {
    e.preventDefault();
    if (joining) return;
    setJoinError(null);

    if (!isAuthenticated) {
      setJoinError(
        'Joining online invite rooms requires a registered Trainer account to verify room membership. Sign in below or play PokéDraft vs CPU immediately as a Guest!'
      );
      return;
    }

    const codeErr = validateInviteCode(inviteCode);
    if (codeErr) {
      setJoinError(codeErr);
      return;
    }

    setJoining(true);
    try {
      const room = await joinRoomByCode(inviteCode);
      onNavigate(mode === 'auction' ? 'lobby' : 'matchup', room.id);
    } catch (err) {
      setJoinError(err.message);
    } finally {
      setJoining(false);
    }
  };

  const handleFindHumanMatch = async () => {
    if (!isAuthenticated) {
      setQueueError(
        'Online human matchmaking requires a registered Trainer account. Sign in or jump straight into PokéDraft vs CPU / Local Draft as a Guest!'
      );
      return;
    }
    setQueueError(null);
    setQueueSeconds(0);
    setQueueState('searching');
    try {
      const res = await joinHumanMatchmaking({ gameMode: mode });
      if (res?.status === 'matched' && res?.room?.id) {
        setQueueState('idle');
        onNavigate(mode === 'auction' ? 'lobby' : 'matchup', res.room.id);
      }
    } catch (err) {
      setQueueState('error');
      setQueueError(err.message);
    }
  };

  const handleCancelMatchmaking = async () => {
    try {
      await cancelHumanMatchmaking();
    } catch {
      // ignore if already cancelled
    }
    setQueueState('idle');
    setQueueSeconds(0);
    setQueueError(null);
  };

  const handleStartCpuMatch = async () => {
    if (!isAuthenticated) {
      onNavigate('draft-local', `cpu:${cpuDifficulty}`);
      return;
    }
    if (startingCpu) return;
    setCpuError(null);
    setStartingCpu(true);
    try {
      const label = mode === 'auction' ? 'Solo Auction vs CPU' : 'Solo PokéDraft vs CPU';
      const room = await createCpuRoom({
        roomName: label,
        gameMode: mode,
        difficulty: cpuDifficulty,
      });
      onNavigate(mode === 'auction' ? 'lobby' : 'matchup', room.id);
    } catch (err) {
      setCpuError(err.message);
    } finally {
      setStartingCpu(false);
    }
  };

  return (
    <>
      {mode === 'draft' ? (
        <PokeDraftLanding
          onNavigate={onNavigate}
          queueState={queueState}
          queueSeconds={queueSeconds}
          queueError={queueError}
          inviteCode={inviteCode}
          onInviteCodeChange={(val) => {
            setJoinError(null);
            setInviteCode(val);
          }}
          joining={joining}
          joinError={joinError}
          onJoinSubmit={handleJoinSubmit}
          onFindHumanMatch={handleFindHumanMatch}
          onCancelMatchmaking={handleCancelMatchmaking}
          cpuDifficulty={cpuDifficulty}
          onCpuDifficultyChange={setCpuDifficulty}
          startingCpu={startingCpu}
          cpuError={cpuError}
          onStartCpuMatch={handleStartCpuMatch}
          savedLocalDraft={getSavedLocalDraftSummary()}
          activeOnlineRooms={myRooms}
          onResumeActiveRoom={(room) =>
            onNavigate(getRoomResumeRoute(room, mode), room.id)
          }
        />
      ) : (
        <div className="online-page relative isolate min-h-dvh overflow-x-hidden bg-[#070b14] online-auction-page">
      <AuctionBackdrop />

      <div className="relative z-20 max-w-5xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
        <BackButton
          label="Back to Launcher"
          fallbackRoute="home"
          onNavigate={onNavigate}
        />

        <section
          className={`rounded-2xl bg-[#0d1422]/60 backdrop-blur-md border ${cfg.accentBorder} ring-1 ring-inset ring-white/10 shadow-[0_12px_36px_rgba(0,0,0,0.4)] p-6 sm:p-8 space-y-6`}
        >
          <div className="space-y-2">
            <div className={`inline-flex items-center gap-2 text-xs font-bold uppercase tracking-widest ${cfg.accentText}`}>
              <Icon className="w-4 h-4" />
              {cfg.badge}
            </div>
            <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-slate-50">
              {cfg.title}
            </h1>
            <p className="text-sm text-slate-300 max-w-2xl leading-relaxed">
              {cfg.subtitle}
            </p>
          </div>

          {/* Opponent Choice: Play Against Human vs Play Against CPU */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Play Against Human */}
            <div className="rounded-2xl bg-[#070b14]/55 backdrop-blur-sm border border-white/10 p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex items-center gap-2 font-display text-sm font-bold text-slate-100 uppercase tracking-wide">
                  <Users className="w-4 h-4 text-sky-300" />
                  Play Against a Human
                </div>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-500/15 text-sky-300 border border-sky-500/35">
                  Multiplayer
                </span>
              </div>

              {queueState === 'searching' ? (
                <div className="rounded-xl bg-sky-500/10 border border-sky-500/35 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <Loader2 className="w-4 h-4 text-sky-300 animate-spin" />
                      <span className="text-xs font-bold text-sky-200">
                        Searching for compatible {cfg.title} opponent...
                      </span>
                    </div>
                    <span className="font-mono-num text-xs font-bold text-sky-300">
                      {queueSeconds}s
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleCancelMatchmaking}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/15 border border-rose-500/40 text-xs font-bold text-rose-200 hover:bg-rose-500/25 cursor-pointer"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      Cancel Matchmaking
                    </button>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={handleFindHumanMatch}
                    className="rounded-xl bg-sky-500/15 border border-sky-400/40 hover:bg-sky-500/25 p-3 text-left transition-colors cursor-pointer space-y-1"
                  >
                    <div className="text-xs font-extrabold text-sky-200 flex items-center justify-between">
                      <span>Quick Matchmaking</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </div>
                    <p className="text-[11px] text-slate-400">
                      Pair automatically with a waiting human player.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => onNavigate('create-room', mode)}
                    className={`rounded-xl p-3 text-left transition-colors cursor-pointer space-y-1 ${cfg.primaryBtn}`}
                  >
                    <div className="text-xs font-extrabold flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5">
                        <PlusSquare className="w-3.5 h-3.5" />
                        {cfg.createLabel}
                      </span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </div>
                    <p className="text-[11px] opacity-85">
                      Invite friends privately with a room code.
                    </p>
                  </button>
                </div>
              )}

              {queueError && (
                <div role="alert" className="text-xs text-amber-300">
                  {queueError}
                </div>
              )}

              {/* Join with Invite Code */}
              <div className="pt-3 border-t border-slate-800/80 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    <KeyRound className="w-3.5 h-3.5 text-sky-300" />
                    Join with Invite Code
                  </span>
                  <button
                    type="button"
                    onClick={() => onNavigate('join-room', mode)}
                    className="text-[11px] font-semibold text-sky-300 hover:underline cursor-pointer"
                  >
                    Open Join Page
                  </button>
                </div>

                <form onSubmit={handleJoinSubmit} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={inviteCode}
                    onChange={(e) => {
                      setJoinError(null);
                      setInviteCode(normalizeInviteCode(e.target.value));
                    }}
                    placeholder="ENTER CODE (E.G. PK7M9X2A)"
                    aria-label="Room invitation code"
                    className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-[#070b14]/60 backdrop-blur-sm border border-white/15 font-mono-num text-xs tracking-widest uppercase text-amber-200 placeholder:text-slate-400 focus:outline-none focus:border-amber-400/60"
                  />
                  <button
                    type="submit"
                    disabled={joining}
                    className="px-4 py-2 rounded-xl bg-slate-100 text-slate-950 font-extrabold text-xs uppercase hover:bg-white disabled:opacity-50 cursor-pointer shrink-0"
                  >
                    {joining ? 'Joining...' : 'Join'}
                  </button>
                </form>

                {joinError && (
                  <div role="alert" className="text-xs text-rose-300">
                    {joinError}
                  </div>
                )}
              </div>
            </div>

            {/* Play Against CPU */}
            <div className="rounded-2xl bg-[#070b14]/55 backdrop-blur-sm border border-white/10 p-5 flex flex-col justify-between space-y-4">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-2 font-display text-sm font-bold text-slate-100 uppercase tracking-wide">
                    <Bot className="w-4 h-4 text-emerald-300" />
                    Play Against CPU
                  </div>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/35">
                    Server Bot AI
                  </span>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Launch immediately in a solo room against PokéBot. All CPU decisions are server-validated and never impersonate human profiles.
                </p>

                <div className="grid grid-cols-3 gap-2">
                  {CPU_DIFFICULTIES.map((diff) => {
                    const active = cpuDifficulty === diff;
                    return (
                      <button
                        key={diff}
                        type="button"
                        onClick={() => setCpuDifficulty(diff)}
                        className={`px-3 py-2 rounded-xl text-xs font-bold uppercase tracking-wider border transition-colors cursor-pointer ${
                          active
                            ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/60'
                            : 'bg-[#070b14]/55 text-slate-300 border-white/10 hover:text-white'
                        }`}
                      >
                        {diff}
                      </button>
                    );
                  })}
                </div>
                <div className="text-[11px] text-slate-400">
                  {CPU_DIFFICULTY_DESCRIPTIONS[cpuDifficulty]}
                </div>
              </div>

              <div className="space-y-2">
                {cpuError && (
                  <div role="alert" className="text-xs text-rose-300">
                    {cpuError}
                  </div>
                )}
                <button
                  type="button"
                  disabled={startingCpu}
                  onClick={handleStartCpuMatch}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-emerald-400 text-slate-950 font-extrabold text-xs uppercase tracking-wider hover:bg-emerald-300 disabled:opacity-50 cursor-pointer"
                >
                  <Bot className="w-4 h-4" />
                  {startingCpu
                    ? 'Creating Solo Match...'
                    : `Start ${cfg.title} vs CPU (${cpuDifficulty})`}
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-white/10">
            {cfg.steps.map((text, idx) => (
              <div
                key={text}
                className="rounded-xl bg-[#070b14]/55 backdrop-blur-sm border border-white/10 p-3.5 text-xs text-slate-200 space-y-1"
              >
                <div className={`font-mono-num text-[11px] font-bold ${cfg.accentText}`}>
                  STEP 0{idx + 1}
                </div>
                <p className="leading-relaxed">{text}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Strict Server-Validated Active Rooms Section */}
        {isAuthenticated && (
          <section className="rounded-2xl bg-[#0d1422]/60 backdrop-blur-md border border-white/15 ring-1 ring-inset ring-white/10 shadow-[0_12px_36px_rgba(0,0,0,0.4)] p-5 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-display text-sm font-bold uppercase tracking-wider text-slate-200 flex items-center gap-2">
                <Users className="w-4 h-4 text-amber-300" />
                Resume Your Active Rooms ({myRooms.length})
              </h2>
              {completedRooms.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowHistory((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-400 hover:text-slate-200 cursor-pointer"
                >
                  <History className="w-3.5 h-3.5" />
                  {showHistory ? 'Hide Match History' : `Match History (${completedRooms.length})`}
                </button>
              )}
            </div>

            {roomsLoading && myRooms.length === 0 ? (
              <div className="rounded-xl bg-[#070b14]/55 backdrop-blur-sm border border-white/10 p-4 text-xs text-slate-300">
                Checking active rooms...
              </div>
            ) : myRooms.length === 0 ? (
              <div className="rounded-xl bg-[#070b14]/55 backdrop-blur-sm border border-white/10 p-4 text-xs text-slate-300">
                No active rooms yet. Create a room or join a match to start playing.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {myRooms.map((r) => {
                  const targetRoute = getRoomResumeRoute(r, mode);
                  const playerCount = r.active_player_count ?? (r.is_cpu_match ? 2 : 1);
                  const stageLabel = getRoomStageLabel(r);

                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => onNavigate(targetRoute, r.id)}
                      className="rounded-xl bg-[#070b14]/55 backdrop-blur-sm border border-white/10 hover:border-amber-400/50 p-3.5 flex items-center justify-between gap-3 text-left cursor-pointer transition-colors"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-sm text-slate-100 truncate">
                            {r.room_name}
                          </span>
                          {r.is_cpu_match && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 shrink-0">
                              <Bot className="w-2.5 h-2.5" />
                              CPU
                            </span>
                          )}
                          {r.host_id === user?.id && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/30 shrink-0">
                              <Crown className="w-2.5 h-2.5" />
                              Host
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-400 flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                          <span className="font-mono-num text-amber-300">{r.invite_code}</span>
                          <span>
                            {playerCount}/{r.max_players} Players
                          </span>
                          <span className="text-sky-300 font-medium">{stageLabel}</span>
                        </div>
                      </div>
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-300 shrink-0">
                        <DoorOpen className="w-3.5 h-3.5" />
                        Resume
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {showHistory && completedRooms.length > 0 && (
              <div className="pt-3 border-t border-slate-800 space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Read-Only Completed & Closed Rooms
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {completedRooms.map((r) => (
                    <div
                      key={r.id}
                      className="rounded-xl bg-[#0B0F17]/75 border border-slate-800/80 p-3 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-xs text-slate-300 truncate">
                          {r.room_name}
                        </div>
                        <div className="text-[11px] text-slate-500 capitalize">
                          {r.status} · {r.is_cpu_match ? `vs ${r.cpu_trainer_name || 'CPU'}` : 'Multiplayer'}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onNavigate(r.game_mode === 'auction' ? 'auction' : 'results', r.id)}
                        className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-[11px] font-semibold text-slate-300 hover:border-slate-500 cursor-pointer shrink-0"
                      >
                        View Results
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}
      </div>
    </div>
      )}
    </>
  );
}
