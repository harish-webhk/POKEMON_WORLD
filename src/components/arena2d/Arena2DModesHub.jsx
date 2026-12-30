import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Edit3,
  KeyRound,
  Loader2,
  Lock,
  Play,
  Plus,
  RefreshCw,
  Rocket,
  Star,
  Trash2,
  Trophy,
  X,
  Zap,
} from 'lucide-react';
import { ARENA_2D_ENVIRONMENTS } from '../../arena2d/arena2dEnvironments.js';
import {
  ARENA_STORY_CHAPTERS,
  deleteArenaTeamSlot,
  getStarterPokemonRoster,
  getTowerFloorConfig,
  loadSavedArenaTeams,
  loadStoryProgress,
  loadTowerProgress,
  saveTowerProgress,
} from '../../arena2d/arena2dProgression.js';
import {
  createArena2DRoom,
  fetchArena2DRoomSummary,
  fetchArena2DSession,
  joinArena2DRoom,
  setArena2DPlayerSetup,
  startArena2DOnlineMatch,
  subscribeArena2DSession,
} from '../../services/arena2dService.js';
import { caughtToArena2DSlot } from '../../squad/squadBattleEngine.js';
import { playSound } from '../../services/soundManager.js';
import { isSupabaseConfigured } from '../../services/supabaseClient.js';
import ArenaBackButton from './ArenaBackButton.jsx';
import ArenaContinueButton from './ArenaContinueButton.jsx';
import PokemonImage from '../PokemonImage.jsx';
import RealtimeStatusBadge from '../RealtimeStatusBadge.tsx';

export function StoryModeView({ onBack, onLaunchChapter, onContinueNextStage = null }) {
  const [progress] = useState(() => loadStoryProgress());
  const starters = getStarterPokemonRoster();
  const nextChapter =
    ARENA_STORY_CHAPTERS.find((c) => c.stage === (progress.unlockedStage || 1)) ||
    ARENA_STORY_CHAPTERS[0];
  const nextChapterTeam = nextChapter.pokemonIds.map(
    (pid) => starters.find((s) => s.id === pid) || starters[0]
  );

  return (
    <div className="max-w-5xl mx-auto px-4 py-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <ArenaBackButton label="Back to Arena Home" onClick={onBack} />
        <div className="flex flex-wrap items-center gap-3">
          <div className="text-xs font-mono-num font-bold text-amber-300">
            Unlocked Stage: {progress.unlockedStage || 1}/{ARENA_STORY_CHAPTERS.length} · Total Wins:{' '}
            {progress.totalWins || 0}
          </div>
          <ArenaContinueButton
            label={`Continue · Stage ${nextChapter.stage}`}
            ariaLabel={`Continue Story Campaign at Stage ${nextChapter.stage}`}
            onClick={() =>
              (onContinueNextStage || onLaunchChapter)(nextChapter, nextChapterTeam)
            }
          />
        </div>
      </div>

      <div className="pl-glass-card p-5 space-y-1">
        <h1 className="font-display text-2xl sm:text-3xl font-black text-white">STORY CAMPAIGN</h1>
        <p className="text-xs text-slate-400">
          Conquer all 5 Arena Guardians across distinct 2D environments to unlock harder chapters and earn Card Pack Tokens.
        </p>
      </div>

      <div className="space-y-3">
        {ARENA_STORY_CHAPTERS.map((ch) => {
          const unlocked = ch.stage <= (progress.unlockedStage || 1);
          const completed = progress.completedStages?.[ch.stage];
          const chTeam = ch.pokemonIds.map((pid) => starters.find((s) => s.id === pid) || starters[0]);

          return (
            <div
              key={ch.id}
              className={`rounded-2xl border p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 ${
                unlocked
                  ? 'bg-[#0D1422]/95 border-slate-700'
                  : 'bg-slate-950/75 border-slate-800/70 opacity-60'
              }`}
            >
              <div className="space-y-1.5 max-w-xl">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-full bg-amber-400/20 border border-amber-400/40 text-[10px] font-black uppercase text-amber-300">
                    Stage {ch.stage} · {ch.difficulty.toUpperCase()}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/40 text-[10px] font-black uppercase text-emerald-300">
                    Arena: {ch.arenaKey}
                  </span>
                  {completed && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-300">
                      <Star className="w-3.5 h-3.5 fill-amber-300" /> Cleared (+{ch.rewardTokens} Tokens)
                    </span>
                  )}
                </div>
                <h2 className="font-display text-lg font-extrabold text-white">{ch.title}</h2>
                <p className="text-xs text-slate-300">
                  Rival: <strong className="text-rose-300">{ch.trainerName}</strong> — {ch.description}
                </p>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <div className="flex -space-x-2">
                  {chTeam.map((p, idx) => (
                    <PokemonImage
                      key={`${p.id}-${idx}`}
                      officialArtworkUrl={p.official_artwork_url}
                      frontSpriteUrl={p.front_default_sprite}
                      alt={p.display_name}
                      className="w-12 h-12 rounded-full bg-slate-950 border border-slate-700 p-1"
                    />
                  ))}
                </div>
                <button
                  type="button"
                  disabled={!unlocked}
                  onClick={() => onLaunchChapter(ch, chTeam)}
                  className="px-4 py-2.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-black text-xs uppercase inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {unlocked ? (
                    <>
                      <Play className="w-3.5 h-3.5" /> Battle Stage
                    </>
                  ) : (
                    <>
                      <Lock className="w-3.5 h-3.5" /> Locked
                    </>
                  )}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function EndlessTowerView({ onBack, onLaunchTowerFloor }) {
  const [tower, setTower] = useState(() => loadTowerProgress());
  const floorCfg = getTowerFloorConfig(tower.currentFloor || 1);

  const handleResetRun = () => {
    const next = saveTowerProgress({
      ...tower,
      currentFloor: 1,
      currentScore: 0,
      activeRunTeam: null,
    });
    setTower(next);
  };

  return (
    <div className="max-w-3xl mx-auto px-4 py-6 space-y-5">
      <div className="flex items-center justify-between">
        <ArenaBackButton label="Back to Arena Home" onClick={onBack} />
        <div className="text-xs font-mono-num font-black text-amber-300">
          Best Floor: #{tower.bestFloor || 1} · Best Score: {tower.bestScore || 0}
        </div>
      </div>

      <div className="pl-glass-card border-amber-400/45 p-6 space-y-4 text-center shadow-2xl">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400/15 border border-amber-400/40 text-[11px] font-black uppercase text-amber-300">
          <Trophy className="w-3.5 h-3.5" />
          Endless Battle Tower
        </div>
        <h1 className="font-display text-3xl font-black text-white">
          FLOOR #{floorCfg.floor}
        </h1>
        <p className="text-xs text-slate-300 max-w-md mx-auto">
          Climb sequential floors with escalating CPU difficulty ({floorCfg.difficulty.toUpperCase()}) across rotating
          3D arenas ({floorCfg.arenaKey.toUpperCase()}). Earn +{floorCfg.rewardTokens} Pack Token(s) per floor victory!
        </p>
        <div className="grid grid-cols-3 gap-3 max-w-md mx-auto text-xs">
          <div className="rounded-xl bg-slate-950 border border-slate-800 p-3">
            <div className="text-[10px] text-slate-400 uppercase">Current Floor</div>
            <div className="font-mono-num text-xl font-black text-emerald-300">#{floorCfg.floor}</div>
          </div>
          <div className="rounded-xl bg-slate-950 border border-slate-800 p-3">
            <div className="text-[10px] text-slate-400 uppercase">Run Score</div>
            <div className="font-mono-num text-xl font-black text-amber-300">{tower.currentScore || 0}</div>
          </div>
          <div className="rounded-xl bg-slate-950 border border-slate-800 p-3">
            <div className="text-[10px] text-slate-400 uppercase">Difficulty</div>
            <div className="font-black text-sm text-rose-300 uppercase mt-1">{floorCfg.difficulty}</div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <ArenaContinueButton
            label={`Continue · Challenge Floor #${floorCfg.floor}`}
            ariaLabel={`Continue Endless Tower Floor ${floorCfg.floor}`}
            onClick={() => onLaunchTowerFloor(floorCfg)}
          />
          {(tower.currentFloor || 1) > 1 && (
            <button
              type="button"
              onClick={handleResetRun}
              className="px-4 py-3 rounded-xl bg-slate-900 border border-slate-700 text-xs font-bold text-slate-300 hover:text-white inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Restart Floor 1
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function YourTeamsView({ onBack, onEditTeam, onBattleWithTeam }) {
  const [teams, setTeams] = useState(() => loadSavedArenaTeams());

  const handleDelete = (id) => {
    playSound('click', { forceGesture: true });
    setTeams(deleteArenaTeamSlot(id));
  };

  return (
    <div className="max-w-5xl mx-auto px-4 py-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <ArenaBackButton label="Back to Arena Home" onClick={onBack} />
        <button
          type="button"
          onClick={() =>
            onEditTeam({
              id: `team-${Date.now()}`,
              name: `Squad #${teams.length + 1}`,
              teamSize: 3,
              arenaKey: 'grass',
              roster: [],
            })
          }
          className="px-4 py-2 rounded-xl bg-emerald-400 text-slate-950 font-black text-xs uppercase inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Create New Team
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {teams.map((t) => (
          <div
            key={t.id}
            className="pl-glass-card p-4 space-y-3 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-display text-lg font-extrabold text-white">{t.name}</h2>
                <div className="text-[11px] text-slate-400 uppercase font-bold">
                  {t.roster?.length || 0}/{t.teamSize || 3} Pokémon · Arena: {t.arenaKey || 'grass'}
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onEditTeam(t)}
                  className="p-2 rounded-lg bg-slate-900 border border-slate-700 text-cyan-300 hover:border-cyan-400 cursor-pointer"
                  title="Edit team"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(t.id)}
                  className="p-2 rounded-lg bg-slate-900 border border-slate-700 text-rose-300 hover:border-rose-400 cursor-pointer"
                  title="Delete team"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {(t.roster || []).map((slot, idx) => {
                const p = slot?.pokemon || slot;
                return (
                  <div
                    key={`${p.id}-${idx}`}
                    className="rounded-xl bg-slate-950 border border-slate-800 p-2 flex flex-col items-center w-20"
                  >
                    <PokemonImage
                      officialArtworkUrl={p.official_artwork_url}
                      frontSpriteUrl={p.front_default_sprite}
                      alt={p.display_name}
                      className="w-12 h-12"
                    />
                    <span className="text-[10px] font-bold text-white truncate w-full text-center">
                      {p.display_name}
                    </span>
                  </div>
                );
              })}
            </div>

            <ArenaContinueButton
              label={`Continue with ${t.name}`}
              ariaLabel={`Continue with squad ${t.name}`}
              disabled={!t.roster?.length}
              onClick={() => onBattleWithTeam(t)}
              className="w-full"
            />
          </div>
        ))}
      </div>
    </div>
  );
}

function StadiumHologramEmblem() {
  return (
    <div className="relative w-40 h-32 sm:w-44 sm:h-36 flex items-center justify-center my-4 select-none pointer-events-none">
      <div
        aria-hidden="true"
        className="absolute inset-0 rounded-full bg-[radial-gradient(circle_at_50%_55%,rgba(34,211,238,0.34),rgba(16,185,129,0.12)_48%,transparent_72%)] blur-md"
      />
      <svg
        viewBox="0 0 220 170"
        className="relative w-full h-full drop-shadow-[0_0_20px_rgba(34,211,238,0.45)]"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="stadiumWallGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#67e8f9" />
            <stop offset="55%" stopColor="#0ea5e9" />
            <stop offset="100%" stopColor="#0f172a" />
          </linearGradient>
          <linearGradient id="stadiumFieldGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.45" />
            <stop offset="50%" stopColor="#10b981" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#fbbf24" stopOpacity="0.45" />
          </linearGradient>
          <linearGradient id="stadiumBeamGrad" x1="0%" y1="100%" x2="0%" y2="0%">
            <stop offset="0%" stopColor="#67e8f9" stopOpacity="0.42" />
            <stop offset="100%" stopColor="#67e8f9" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Upward holographic stadium projection beam */}
        <polygon points="48,90 172,90 194,20 26,20" fill="url(#stadiumBeamGrad)" />

        {/* Outer holographic orbital arcs */}
        <ellipse
          cx="110"
          cy="102"
          rx="90"
          ry="44"
          fill="none"
          stroke="#22d3ee"
          strokeOpacity="0.35"
          strokeWidth="1.5"
          strokeDasharray="6 6"
        />

        {/* Isometric Stadium Base Tier */}
        <polygon
          points="110,152 192,110 192,94 110,136 28,94 28,110"
          fill="#0c1b33"
          stroke="#38bdf8"
          strokeOpacity="0.6"
          strokeWidth="1.5"
        />

        {/* Isometric Stadium Upper Rim */}
        <polygon
          points="110,50 192,92 110,134 28,92"
          fill="#0f2544"
          stroke="url(#stadiumWallGrad)"
          strokeWidth="2.5"
        />

        {/* Glowing Inner Battle Field */}
        <polygon
          points="110,62 170,92 110,122 50,92"
          fill="url(#stadiumFieldGrad)"
          stroke="#fde68a"
          strokeOpacity="0.85"
          strokeWidth="1.8"
        />

        {/* Center Line & Pokéball Ring on Field */}
        <line x1="80" y1="77" x2="140" y2="107" stroke="#e0f2fe" strokeOpacity="0.65" strokeWidth="1.4" />
        <ellipse
          cx="110"
          cy="92"
          rx="18"
          ry="10"
          fill="#082f49"
          fillOpacity="0.7"
          stroke="#fcd34d"
          strokeWidth="1.8"
        />
        <ellipse cx="110" cy="92" rx="5.5" ry="3.2" fill="#67e8f9" />

        {/* Corner Light Towers */}
        <circle cx="52" cy="70" r="3.5" fill="#a5f3fc" />
        <circle cx="168" cy="70" r="3.5" fill="#fde68a" />
        <circle cx="110" cy="46" r="3" fill="#67e8f9" />

        {/* Floating Sparkles */}
        <circle cx="84" cy="42" r="2.2" fill="#a5f3fc" />
        <circle cx="138" cy="36" r="2" fill="#fde68a" />
        <circle cx="116" cy="24" r="1.8" fill="#67e8f9" />
        <circle cx="62" cy="54" r="1.6" fill="#34d399" />
      </svg>
    </div>
  );
}

function GoldenKeyPedestalEmblem() {
  return (
    <div className="relative w-40 h-32 sm:w-44 sm:h-36 flex items-center justify-center my-4 select-none pointer-events-none">
      <div
        aria-hidden="true"
        className="absolute inset-0 rounded-full bg-[radial-gradient(circle_at_50%_55%,rgba(251,191,36,0.34),rgba(245,158,11,0.12)_50%,transparent_72%)] blur-md"
      />
      <svg
        viewBox="0 0 220 170"
        className="relative w-full h-full drop-shadow-[0_0_20px_rgba(251,191,36,0.45)]"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="goldKeyGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#fef08a" />
            <stop offset="45%" stopColor="#fbbf24" />
            <stop offset="100%" stopColor="#d97706" />
          </linearGradient>
          <linearGradient id="pedestalBeamGrad" x1="0%" y1="100%" x2="0%" y2="0%">
            <stop offset="0%" stopColor="#fbbf24" stopOpacity="0.48" />
            <stop offset="100%" stopColor="#fbbf24" stopOpacity="0" />
          </linearGradient>
          <radialGradient id="pedestalCoreGrad" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#fef9c3" />
            <stop offset="55%" stopColor="#fbbf24" />
            <stop offset="100%" stopColor="#b45309" />
          </radialGradient>
        </defs>

        {/* Upward golden spotlight */}
        <polygon points="72,126 148,126 176,22 44,22" fill="url(#pedestalBeamGrad)" />

        {/* Orbital Holo Ring around Pedestal */}
        <ellipse
          cx="110"
          cy="112"
          rx="66"
          ry="24"
          fill="none"
          stroke="#fcd34d"
          strokeOpacity="0.5"
          strokeWidth="1.8"
        />
        <ellipse
          cx="110"
          cy="126"
          rx="48"
          ry="18"
          fill="#1c1917"
          stroke="#fbbf24"
          strokeOpacity="0.7"
          strokeWidth="2"
        />
        <ellipse cx="110" cy="123" rx="34" ry="12" fill="url(#pedestalCoreGrad)" />

        {/* Floating Stylized Golden Key */}
        <g transform="translate(110, 68) rotate(-42)">
          <circle
            cx="-22"
            cy="0"
            r="19"
            fill="none"
            stroke="url(#goldKeyGrad)"
            strokeWidth="7"
          />
          <circle cx="-22" cy="0" r="8" fill="#0d1422" stroke="#fef08a" strokeWidth="1.5" />
          <rect
            x="-3"
            y="-4.5"
            width="46"
            height="9"
            rx="4"
            fill="url(#goldKeyGrad)"
          />
          <rect x="20" y="4.5" width="7" height="12" rx="2.5" fill="url(#goldKeyGrad)" />
          <rect x="31" y="4.5" width="7" height="15" rx="2.5" fill="url(#goldKeyGrad)" />
        </g>

        {/* Floating Golden Sparkles */}
        <circle cx="70" cy="48" r="2.3" fill="#fef08a" />
        <circle cx="152" cy="44" r="2" fill="#fcd34d" />
        <circle cx="144" cy="92" r="2.2" fill="#fef08a" />
        <circle cx="76" cy="96" r="1.8" fill="#fbbf24" />
      </svg>
    </div>
  );
}

export function OnlineAndLocalHubView({
  onBack,
  onExit = null,
  onLaunchOnlineBattle = null,
  currentUserId = null,
  activeSquad = [],
  isRegistered = false,
  onNavigateAuth = null,
  initialRoomId = null,
}) {
  const [inviteCodeInput, setInviteCodeInput] = useState('');
  const [arenaKey, setArenaKey] = useState('grass');
  const [teamSize, setTeamSize] = useState(6);
  const [roomInfo, setRoomInfo] = useState(null);
  const [session, setSession] = useState(null);
  const [playerMeta, setPlayerMeta] = useState({
    hostName: 'Host Trainer',
    guestName: 'Challenger',
    hostAvatarKey: 'pikachu',
    guestAvatarKey: 'charizard',
  });
  const [realtimeStatus, setRealtimeStatus] = useState('connecting');
  const [hydratingRoom, setHydratingRoom] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [busyAction, setBusyAction] = useState(null); // 'create' | 'join' | 'ready' | 'start' | null
  const [createError, setCreateError] = useState(null);
  const [joinError, setJoinError] = useState(null);
  const [lobbyError, setLobbyError] = useState(null);
  const sessionUnsubRef = useRef(null);
  const launchedSessionIdRef = useRef(null);
  const hydratedRoomIdRef = useRef(null);

  const serversOnline = isSupabaseConfigured();

  useEffect(() => () => {
    sessionUnsubRef.current?.();
    sessionUnsubRef.current = null;
  }, []);

  // Hydrate live Arena 3D room directly when entering via `/arena-3d/:roomId` (host or guest)
  useEffect(() => {
    if (!initialRoomId || !serversOnline) return undefined;
    if (hydratedRoomIdRef.current === initialRoomId && roomInfo?.roomId === initialRoomId) {
      return undefined;
    }
    let cancelled = false;
    hydratedRoomIdRef.current = initialRoomId;
    setHydratingRoom(true);
    setLobbyError(null);
    setJoinError(null);
    setCreateError(null);

    fetchArena2DRoomSummary(initialRoomId)
      .then((res) => {
        if (cancelled) return;
        if (!res?.session) {
          setJoinError('This Arena 3D room could not be found or has expired.');
          return;
        }
        const resolvedTeamSize = Number(res.session.team_size || 3);
        setTeamSize(resolvedTeamSize);
        if (res.session.arena_key) setArenaKey(res.session.arena_key);
        setRoomInfo({
          roomId: initialRoomId,
          inviteCode: res.inviteCode || '',
          teamSize: resolvedTeamSize,
        });
        setPlayerMeta({
          hostName: res.hostName || 'Host Trainer',
          guestName: res.guestName || 'Challenger',
          hostAvatarKey: res.hostAvatarKey || 'pikachu',
          guestAvatarKey: res.guestAvatarKey || 'charizard',
        });
        setSession(res.session);
        sessionUnsubRef.current?.();
        sessionUnsubRef.current = subscribeArena2DSession(
          initialRoomId,
          (updated) => setSession(updated),
          (st) => setRealtimeStatus(st)
        );
      })
      .catch((err) => {
        if (!cancelled) {
          setJoinError(err?.message || 'Unable to load this Arena 3D room.');
        }
      })
      .finally(() => {
        if (!cancelled) setHydratingRoom(false);
      });

    return () => {
      cancelled = true;
    };
  }, [initialRoomId, serversOnline]);

  useEffect(() => {
    if (
      session?.status === 'active' &&
      roomInfo?.roomId &&
      Array.isArray(session.host_team_json) &&
      session.host_team_json.length > 0 &&
      Array.isArray(session.guest_team_json) &&
      session.guest_team_json.length > 0 &&
      launchedSessionIdRef.current !== session.id
    ) {
      launchedSessionIdRef.current = session.id;
      const localSide = currentUserId && session.guest_id === currentUserId ? 'B' : 'A';
      onLaunchOnlineBattle?.({
        onlineRoomId: roomInfo.roomId,
        localSide,
        teamA: session.host_team_json,
        teamB: session.guest_team_json,
        playerA: {
          id: session.host_id || 'host',
          name: playerMeta.hostName || 'Host Trainer',
          avatarKey: playerMeta.hostAvatarKey || 'pikachu',
        },
        playerB: {
          id: session.guest_id || 'guest',
          name: playerMeta.guestName || 'Challenger',
          avatarKey: playerMeta.guestAvatarKey || 'charizard',
        },
        arenaKey: session.arena_key || arenaKey,
        environmentEffectsEnabled: session.environment_effects ?? true,
        vsCpu: false,
        cpuDifficulty: 'normal',
        mode: 'online',
      });
    }
  }, [session, roomInfo, currentUserId, arenaKey, playerMeta, onLaunchOnlineBattle]);

  // Keep player display names synced when friend joins the lobby
  useEffect(() => {
    if (!roomInfo?.roomId || !session?.guest_id) return undefined;
    fetchArena2DRoomSummary(roomInfo.roomId)
      .then((res) => {
        if (!res) return;
        setPlayerMeta({
          hostName: res.hostName || 'Host Trainer',
          guestName: res.guestName || 'Challenger',
          hostAvatarKey: res.hostAvatarKey || 'pikachu',
          guestAvatarKey: res.guestAvatarKey || 'charizard',
        });
      })
      .catch(() => {});
    return undefined;
  }, [roomInfo?.roomId, session?.guest_id]);

  // Fallback lobby poll ONLY when Realtime is disconnected
  useEffect(() => {
    if (!roomInfo?.roomId || realtimeStatus === 'connected') return undefined;
    const poll = setInterval(() => {
      fetchArena2DSession(roomInfo.roomId)
        .then((latest) => {
          if (latest) setSession(latest);
        })
        .catch(() => {});
    }, 3000);
    return () => clearInterval(poll);
  }, [roomInfo?.roomId, realtimeStatus]);

  const attachSessionSubscription = (roomId) => {
    sessionUnsubRef.current?.();
    sessionUnsubRef.current = subscribeArena2DSession(
      roomId,
      (updated) => setSession(updated),
      (st) => setRealtimeStatus(st)
    );
  };

  const syncArenaRoomUrl = (roomId) => {
    if (typeof window !== 'undefined' && window.history?.replaceState) {
      window.history.replaceState({}, '', roomId ? `/arena-3d/${roomId}` : '/arena-3d/online');
    }
  };

  const handleCreateRoom = async () => {
    setCreateError(null);
    setJoinError(null);
    if (!serversOnline) {
      setCreateError('Online servers are currently offline. Check Supabase configuration.');
      return;
    }
    if (!isRegistered) {
      setCreateError('Sign in with a registered trainer account to host an online room.');
      return;
    }
    setBusyAction('create');
    playSound('click', { forceGesture: true });
    try {
      const res = await createArena2DRoom({
        roomName: `Arena 3D ${teamSize}v${teamSize} Match`,
        arenaKey,
        teamSize,
        envEffects: true,
      });
      setRoomInfo({ roomId: res.room_id, inviteCode: res.invite_code, teamSize });
      setSession(res.session);
      syncArenaRoomUrl(res.room_id);
      attachSessionSubscription(res.room_id);
      playSound('confirm', { forceGesture: true });
    } catch (err) {
      playSound('error', { forceGesture: true });
      setCreateError(err.message || 'Unable to create online room right now.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleJoinRoom = async (e) => {
    if (e?.preventDefault) e.preventDefault();
    setJoinError(null);
    setCreateError(null);
    const cleanCode = inviteCodeInput.replace(/\s+/g, '').toUpperCase();
    if (!cleanCode) {
      setJoinError('Enter a valid room invite code to join.');
      return;
    }
    if (!serversOnline) {
      setJoinError('Online servers are currently offline. Check Supabase configuration.');
      return;
    }
    if (!isRegistered) {
      setJoinError('Sign in with a registered trainer account to join an online room.');
      return;
    }
    setBusyAction('join');
    playSound('click', { forceGesture: true });
    try {
      const res = await joinArena2DRoom(cleanCode);
      setRoomInfo({
        roomId: res.room_id,
        inviteCode: res.invite_code || cleanCode,
        teamSize: res.session?.team_size || teamSize,
      });
      setSession(res.session);
      syncArenaRoomUrl(res.room_id);
      attachSessionSubscription(res.room_id);
      playSound('confirm', { forceGesture: true });
    } catch (err) {
      playSound('error', { forceGesture: true });
      setJoinError(err.message || 'Room code is invalid, expired, or already full.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleCopyInviteCode = async () => {
    if (!roomInfo?.inviteCode) return;
    try {
      await navigator.clipboard?.writeText(roomInfo.inviteCode);
      setCopiedCode(true);
      playSound('confirm', { forceGesture: true });
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const buildOnlineTeamPayload = (targetSize) => {
    const size = Math.max(1, Math.min(6, Number(targetSize) || 6));
    if (Array.isArray(activeSquad) && activeSquad.length > 0) {
      return activeSquad.slice(0, size).map((mon) => caughtToArena2DSlot(mon));
    }
    const saved = loadSavedArenaTeams()[0];
    if (saved?.roster?.length) {
      return saved.roster.slice(0, size);
    }
    return getStarterPokemonRoster()
      .slice(0, size)
      .map((mon) => ({ pokemon_id: mon.id, pokemon: mon }));
  };

  const handleReconnectRefresh = async () => {
    if (!roomInfo?.roomId) return;
    setLobbyError(null);
    const latest = await fetchArena2DSession(roomInfo.roomId).catch((err) => {
      setLobbyError(err.message);
      return null;
    });
    if (latest) setSession(latest);
  };

  const handleLeaveLobby = () => {
    sessionUnsubRef.current?.();
    sessionUnsubRef.current = null;
    syncArenaRoomUrl(null);
    setRoomInfo(null);
    setSession(null);
    setLobbyError(null);
    setCopiedCode(false);
  };

  return (
    <div
      data-testid="arena-3d-online-lobby"
      className="relative min-h-dvh w-full overflow-x-hidden flex flex-col justify-between bg-cover bg-center bg-no-repeat bg-scroll md:bg-fixed"
      style={{ backgroundImage: "url('/images/draft-stadium-bg.png')" }}
    >
      {/* Twilight Stadium Readability Scrim */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[#060a14]/55"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_25%_35%,rgba(34,211,238,0.12),transparent_48%),radial-gradient(circle_at_75%_35%,rgba(251,191,36,0.12),transparent_48%)]"
      />

      {/* Top Navigation Bar */}
      <header className="relative z-10 w-full max-w-6xl mx-auto px-4 sm:px-6 pt-5 pb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              playSound('navigate', { forceGesture: true });
              onBack?.();
            }}
            className="inline-flex items-center gap-1.5 px-4 min-h-[44px] rounded-full bg-[#0d1422]/70 backdrop-blur-md border border-white/20 text-xs font-bold text-white/95 hover:bg-white/15 hover:border-cyan-300/50 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5 text-cyan-300" />
            <span>Back to Arena Home</span>
          </button>

          {onExit && (
            <button
              type="button"
              onClick={onExit}
              aria-label="Exit to Hub"
              className="inline-flex items-center gap-1.5 px-4 min-h-[44px] rounded-full bg-[#0d1422]/70 backdrop-blur-md border border-white/20 text-xs font-bold text-white/95 hover:bg-white/15 hover:border-rose-300/50 transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5 text-rose-300" />
              <span>Exit</span>
            </button>
          )}
        </div>

        <h1 className="font-display text-lg sm:text-2xl lg:text-[26px] font-extrabold uppercase tracking-wider text-center bg-gradient-to-r from-cyan-300 via-sky-200 to-amber-300 bg-clip-text text-transparent drop-shadow-[0_2px_16px_rgba(34,211,238,0.25)] order-last md:order-none w-full md:w-auto">
          ARENA 3D // ONLINE MULTIPLAYER
        </h1>

        <span
          data-testid="online-servers-status"
          className={`inline-flex items-center gap-2 px-3.5 py-1.5 min-h-[38px] rounded-full border text-xs font-bold uppercase tracking-wider backdrop-blur-md ${
            serversOnline
              ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300'
              : 'bg-amber-500/15 border-amber-400/35 text-amber-200'
          }`}
        >
          <span
            className={`w-2 h-2 rounded-full ${
              serversOnline ? 'bg-emerald-400 animate-pulse shadow-[0_0_8px_rgba(52,211,153,0.9)]' : 'bg-amber-400'
            }`}
          />
          {serversOnline ? 'ONLINE SERVERS READY' : 'SERVERS OFFLINE'}
        </span>
      </header>

      {/* Main Content Stage */}
      <main className="relative z-10 w-full max-w-5xl mx-auto px-4 sm:px-6 py-4 sm:py-6 flex-1 flex flex-col items-center justify-center">
        {hydratingRoom && !roomInfo ? (
          <section
            data-testid="arena-3d-hydrating-room"
            className="w-full max-w-md rounded-2xl bg-[#0d1422]/75 backdrop-blur-md border border-cyan-400/40 ring-1 ring-inset ring-white/10 p-8 shadow-[0_0_40px_rgba(34,211,238,0.16)] flex flex-col items-center gap-3 text-center"
          >
            <Loader2 className="w-8 h-8 text-cyan-300 animate-spin" />
            <div className="font-display text-lg font-extrabold text-white uppercase tracking-wider">
              Entering Arena 3D Room...
            </div>
            <p className="text-xs text-slate-300">
              Syncing live lobby seats and battle arena settings.
            </p>
          </section>
        ) : roomInfo && session ? (
          /* Active Room Waiting Lobby */
          <section
            data-testid="arena-3d-active-room"
            className="w-full max-w-2xl rounded-2xl bg-[#0d1422]/75 backdrop-blur-md border border-cyan-400/40 ring-1 ring-inset ring-white/10 p-6 sm:p-8 shadow-[0_0_40px_rgba(34,211,238,0.16)] space-y-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/10">
              <div>
                <div className="text-[11px] font-extrabold uppercase tracking-[0.2em] text-cyan-300">
                  Private Arena 3D Lobby · {roomInfo.teamSize || teamSize}v{roomInfo.teamSize || teamSize}
                </div>
                <h2 className="font-display text-2xl font-extrabold text-white mt-0.5">
                  SHARE INVITE CODE
                </h2>
              </div>
              <div className="flex items-center gap-2">
                <RealtimeStatusBadge
                  status={realtimeStatus}
                  onRetry={() => sessionUnsubRef.current?.retry?.()}
                />
                <button
                  type="button"
                  onClick={handleLeaveLobby}
                  className="px-3.5 min-h-[44px] rounded-full bg-white/5 border border-white/15 hover:bg-white/10 text-xs font-bold text-slate-200 cursor-pointer"
                >
                  Leave Room
                </button>
              </div>
            </div>

            <div className="rounded-xl bg-[#070b14]/75 border border-amber-400/35 p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                  6-Digit Room Invite Code
                </div>
                <div className="font-mono-num text-3xl sm:text-4xl font-black tracking-[0.22em] text-amber-300">
                  {roomInfo.inviteCode}
                </div>
              </div>
              <button
                type="button"
                onClick={handleCopyInviteCode}
                className="inline-flex items-center gap-2 px-4 min-h-[44px] rounded-xl bg-amber-400/15 border border-amber-400/45 hover:bg-amber-400/25 text-xs font-extrabold text-amber-200 cursor-pointer transition-colors"
              >
                {copiedCode ? <Check className="w-4 h-4 text-emerald-300" /> : <Copy className="w-4 h-4" />}
                <span>{copiedCode ? 'Copied!' : 'Copy Code'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="rounded-xl bg-[#070b14]/65 border border-white/10 p-3">
                <div className="text-[10px] uppercase tracking-wider text-slate-400">Arena Stage</div>
                <select
                  value={arenaKey}
                  onChange={(e) => setArenaKey(e.target.value)}
                  className="mt-1 w-full bg-transparent text-sm font-bold text-white focus:outline-none cursor-pointer"
                >
                  {ARENA_2D_ENVIRONMENTS.map((a) => (
                    <option key={a.key} value={a.key} className="bg-[#0d1422] text-white">
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="rounded-xl bg-[#070b14]/65 border border-white/10 p-3">
                <div className="text-[10px] uppercase tracking-wider text-slate-400">Host Status</div>
                <div className={`mt-1 text-sm font-extrabold ${session.host_ready ? 'text-emerald-300' : 'text-amber-200'}`}>
                  {session.host_ready ? 'Ready ✓' : 'Preparing...'}
                </div>
              </div>
              <div className="rounded-xl bg-[#070b14]/65 border border-white/10 p-3">
                <div className="text-[10px] uppercase tracking-wider text-slate-400">Challenger Status</div>
                <div className={`mt-1 text-sm font-extrabold ${session.guest_ready ? 'text-emerald-300' : 'text-slate-300'}`}>
                  {session.guest_ready ? 'Ready ✓' : session.guest_id ? 'Joined · Preparing' : 'Waiting for friend...'}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={async () => {
                  setBusyAction('ready');
                  setLobbyError(null);
                  try {
                    const updated = await setArena2DPlayerSetup({
                      roomId: roomInfo.roomId,
                      team: buildOnlineTeamPayload(roomInfo.teamSize || teamSize),
                      ready: true,
                      arenaKey,
                    });
                    setSession(updated);
                  } catch (err) {
                    setLobbyError(err.message);
                  } finally {
                    setBusyAction(null);
                  }
                }}
                className="flex-1 min-h-[48px] px-4 rounded-xl bg-gradient-to-r from-cyan-400 to-emerald-400 hover:brightness-110 disabled:opacity-50 text-slate-950 font-extrabold text-xs uppercase tracking-wider cursor-pointer"
              >
                {busyAction === 'ready' ? 'Locking Squad...' : 'Lock Squad & Mark Ready'}
              </button>

              <button
                type="button"
                disabled={busyAction !== null || !session.host_ready || !session.guest_ready}
                onClick={async () => {
                  setBusyAction('start');
                  setLobbyError(null);
                  try {
                    const started = await startArena2DOnlineMatch(roomInfo.roomId);
                    setSession(started);
                  } catch (err) {
                    setLobbyError(err.message);
                  } finally {
                    setBusyAction(null);
                  }
                }}
                className="flex-1 min-h-[48px] px-4 rounded-xl bg-gradient-to-r from-amber-300 via-yellow-400 to-amber-500 hover:brightness-110 disabled:opacity-45 text-slate-950 font-extrabold text-xs uppercase tracking-wider cursor-pointer"
              >
                {busyAction === 'start' ? 'Launching...' : 'Start Arena 3D Match'}
              </button>

              <button
                type="button"
                onClick={handleReconnectRefresh}
                className="min-h-[48px] px-4 rounded-xl bg-[#070b14]/70 border border-white/15 hover:border-cyan-300/45 text-xs font-bold text-cyan-200 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Sync</span>
              </button>
            </div>

            {lobbyError && (
              <div role="alert" className="rounded-xl bg-rose-500/15 border border-rose-400/40 px-3.5 py-2.5 text-xs font-semibold text-rose-200">
                {lobbyError}
              </div>
            )}
          </section>
        ) : (
          /* Dual Frosted-Glass Side-by-Side Action Cards */
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-4xl w-full mx-auto">
            {/* LEFT CARD — CREATE ONLINE ROOM */}
            <section
              aria-label="Create Online Room"
              data-testid="create-online-room-card"
              className="bg-[#0d1422]/70 backdrop-blur-md border border-cyan-400/40 ring-1 ring-inset ring-white/10 rounded-2xl p-6 sm:p-8 shadow-[0_0_32px_rgba(34,211,238,0.12)] flex flex-col items-center text-center"
            >
              <span className="inline-flex items-center gap-1.5 bg-cyan-500/15 border border-cyan-400/40 text-cyan-200 text-xs font-bold px-3.5 py-1 rounded-full uppercase tracking-wider">
                <Zap className="w-3.5 h-3.5 text-amber-300 fill-amber-300" />
                HOST A MATCH
              </span>

              <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-cyan-200 mt-3 tracking-tight">
                CREATE ONLINE ROOM
              </h2>

              <StadiumHologramEmblem />

              <p className="text-sm text-slate-300 max-w-xs leading-relaxed">
                Generate a private 6-digit invite code and challenge a friend in real-time Arena 3D.
              </p>

              {/* Team Size Selector Bar */}
              <div
                role="group"
                aria-label="Online room team size"
                className="bg-[#070b14]/70 border border-white/10 rounded-xl p-2 flex flex-wrap items-center justify-center gap-2 w-full mt-5"
              >
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 px-1.5">
                  TEAM SIZE:
                </span>
                <button
                  type="button"
                  aria-pressed={teamSize === 3}
                  onClick={() => {
                    playSound('select', { forceGesture: true });
                    setTeamSize(3);
                  }}
                  className={`min-h-[40px] px-4 rounded-full text-xs font-extrabold transition-all cursor-pointer ${
                    teamSize === 3
                      ? 'bg-cyan-500/20 border border-cyan-300/80 text-cyan-100 shadow-[0_0_14px_rgba(34,211,238,0.28)]'
                      : 'bg-white/5 border border-white/10 text-slate-300 hover:border-white/25 hover:text-white'
                  }`}
                >
                  3v3
                </button>
                <button
                  type="button"
                  aria-pressed={teamSize === 6}
                  onClick={() => {
                    playSound('select', { forceGesture: true });
                    setTeamSize(6);
                  }}
                  className={`min-h-[40px] px-4 rounded-full text-xs font-extrabold inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                    teamSize === 6
                      ? 'bg-gradient-to-r from-cyan-500/25 to-amber-400/20 border border-cyan-300/80 text-cyan-100 shadow-[0_0_16px_rgba(34,211,238,0.28)]'
                      : 'bg-white/5 border border-white/10 text-slate-300 hover:border-white/25 hover:text-white'
                  }`}
                >
                  <span>6v6 RECOMMENDED</span>
                  <Check className="w-3.5 h-3.5 text-amber-300 stroke-[3]" />
                </button>
              </div>

              <button
                type="button"
                disabled={busyAction !== null}
                onClick={handleCreateRoom}
                className="w-full min-h-[48px] mt-4 rounded-xl bg-gradient-to-r from-cyan-400 to-emerald-400 hover:brightness-110 disabled:opacity-50 text-slate-950 font-extrabold text-sm tracking-wide shadow-[0_0_24px_rgba(45,212,191,0.35)] inline-flex items-center justify-center gap-2 cursor-pointer transition-all"
              >
                <Zap className="w-4 h-4 fill-slate-950" />
                <span>{busyAction === 'create' ? 'CREATING ROOM...' : 'CREATE ROOM & GET CODE ►'}</span>
              </button>

              {createError && (
                <div
                  role="alert"
                  className="w-full mt-3 rounded-xl bg-rose-500/15 border border-rose-400/40 px-3 py-2 text-xs text-rose-200 space-y-2"
                >
                  <div>{createError}</div>
                  {!isRegistered && onNavigateAuth && (
                    <button
                      type="button"
                      onClick={onNavigateAuth}
                      className="px-3.5 min-h-[36px] rounded-lg bg-amber-400 text-slate-950 font-extrabold text-[11px] uppercase cursor-pointer"
                    >
                      Sign In to Host Room
                    </button>
                  )}
                </div>
              )}
            </section>

            {/* RIGHT CARD — JOIN WITH CODE */}
            <section
              aria-label="Join With Code"
              data-testid="join-with-code-card"
              className="bg-[#0d1422]/70 backdrop-blur-md border border-amber-400/40 ring-1 ring-inset ring-white/10 rounded-2xl p-6 sm:p-8 shadow-[0_0_32px_rgba(251,191,36,0.12)] flex flex-col items-center text-center"
            >
              <span className="inline-flex items-center gap-1.5 bg-amber-500/15 border border-amber-400/40 text-amber-200 text-xs font-bold px-3.5 py-1 rounded-full uppercase tracking-wider">
                <KeyRound className="w-3.5 h-3.5 text-amber-300" />
                ENTER INVITE CODE
              </span>

              <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-amber-200 mt-3 tracking-tight">
                JOIN WITH CODE
              </h2>

              <GoldenKeyPedestalEmblem />

              <p className="text-sm text-slate-300 max-w-xs leading-relaxed">
                Got a room code from a friend? Enter it below to jump straight into their Arena 3D lobby.
              </p>

              <form onSubmit={handleJoinRoom} className="w-full flex flex-col items-center">
                <input
                  type="text"
                  aria-label="Room invite code"
                  value={inviteCodeInput}
                  onChange={(e) => {
                    setJoinError(null);
                    setInviteCodeInput(e.target.value.replace(/\s+/g, '').toUpperCase());
                  }}
                  placeholder="ENTER ROOM CODE..."
                  maxLength={12}
                  className="w-full min-h-[48px] mt-5 rounded-xl bg-[#070b14]/80 border border-amber-400/35 focus:border-amber-300 focus:ring-2 focus:ring-amber-400/30 focus:outline-none text-center text-base sm:text-lg font-bold tracking-[0.2em] uppercase text-white placeholder:text-slate-400 placeholder:tracking-wider px-4"
                />

                <button
                  type="submit"
                  disabled={busyAction !== null || !inviteCodeInput.trim()}
                  className="w-full min-h-[48px] mt-4 rounded-xl bg-gradient-to-r from-amber-300 via-yellow-400 to-amber-500 hover:brightness-110 disabled:opacity-50 text-slate-950 font-extrabold text-sm tracking-wide shadow-[0_0_24px_rgba(251,191,36,0.35)] inline-flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed transition-all"
                >
                  <Rocket className="w-4 h-4" />
                  <span>{busyAction === 'join' ? 'JOINING ROOM...' : 'JOIN BATTLE ROOM ►'}</span>
                </button>
              </form>

              {joinError && (
                <div
                  role="alert"
                  className="w-full mt-3 rounded-xl bg-rose-500/15 border border-rose-400/40 px-3 py-2 text-xs text-rose-200 space-y-2"
                >
                  <div>{joinError}</div>
                  {!isRegistered && onNavigateAuth && (
                    <button
                      type="button"
                      onClick={onNavigateAuth}
                      className="px-3.5 min-h-[36px] rounded-lg bg-amber-400 text-slate-950 font-extrabold text-[11px] uppercase cursor-pointer"
                    >
                      Sign In to Join Room
                    </button>
                  )}
                </div>
              )}
            </section>
          </div>
        )}

        {/* Bottom Info Strip */}
        <div
          data-testid="online-info-strip"
          className="mt-6 px-5 py-2.5 rounded-xl bg-[#0d1422]/70 backdrop-blur-md border border-white/15 text-xs sm:text-sm text-slate-300 text-center shadow-[0_8px_24px_rgba(0,0,0,0.35)]"
        >
          ⚡ Real-time 3D Battles &nbsp;•&nbsp; Cross-Device Play &nbsp;•&nbsp; 100% Free
        </div>
      </main>
    </div>
  );
}
