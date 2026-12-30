import { useEffect, useRef, useState } from 'react';
import {
  Bot,
  Check,
  CheckCircle2,
  Copy,
  Crown,
  Filter,
  Minus,
  Play,
  Plus,
  ShieldAlert,
  Sliders,
  Sparkles,
  UserPlus,
  X,
} from 'lucide-react';
import BackButton from '../components/BackButton.jsx';
import PrimaryActionDock from '../components/ui/PrimaryActionDock.tsx';
import PokemonPoolFilterModal from '../components/PokemonPoolFilterModal.jsx';
import DynamicTeamSizeSelector from '../components/draft/DynamicTeamSizeSelector.jsx';
import PokeDraftBackdrop from '../components/draft/PokeDraftBackdrop.jsx';
import TeamRoleConfigPanel from '../components/draft/TeamRoleConfigPanel.jsx';
import { CPU_DIFFICULTIES } from '../battle/cpuDecisionEngine.js';
import { getAvatarUrl } from '../data/avatars.js';
import { useAuth } from '../hooks/useAuth.jsx';
import { useMatchSetup } from '../hooks/useMatchSetup.js';
import { useNavigationHistory } from '../hooks/useNavigationHistory.jsx';
import { previewEligiblePokemonPool } from '../services/randomSelectionService.js';
import {
  MAX_POKEDRAFT_TEAM_SIZE,
  calculateRequiredDraftPool,
  resolveMemberDisplayName,
} from '../utils/matchConfig.js';
import { getDefaultRolesForTeamSize } from '../utils/pokemonRoleRecommendations.js';
import { SELECTION_CATEGORIES } from '../utils/pokemonSelectionFilters.js';

function TrainerPortraitCard({
  member,
  playerLabel,
  accent = 'blue',
  hostId,
  currentUserId,
  inviteCode,
}) {
  const isBlue = accent === 'blue';
  const frameGlow = isBlue
    ? 'border-sky-400/85 shadow-[0_0_30px_rgba(56,189,248,0.28)]'
    : 'border-rose-400/85 shadow-[0_0_30px_rgba(251,113,133,0.26)]';
  const subLabelColor = isBlue ? 'text-sky-300' : 'text-rose-300';

  if (!member) {
    return (
      <div className="flex flex-col items-center text-center gap-3">
        <div className="w-32 h-32 sm:w-40 sm:h-40 rounded-2xl bg-[#0B1220]/90 border-2 border-dashed border-slate-600/80 flex flex-col items-center justify-center p-3 gap-2">
          <UserPlus className="w-8 h-8 text-slate-500" />
          <span className="font-mono-num text-[11px] font-bold text-amber-300">
            Code: {inviteCode}
          </span>
        </div>
        <div>
          <div className={`text-[10px] font-black uppercase tracking-[0.22em] ${subLabelColor}`}>
            {playerLabel}
          </div>
          <div className="font-display text-xl sm:text-2xl font-black uppercase text-slate-300 tracking-wide mt-0.5">
            WAITING...
          </div>
        </div>
      </div>
    );
  }

  const profile = member.player_profiles || {};
  const isHost = member.player_id === hostId;
  const isSelf = member.player_id === currentUserId;
  const displayName = resolveMemberDisplayName(member, playerLabel);

  return (
    <div className="flex flex-col items-center text-center gap-3">
      <div
        className={`relative w-32 h-32 sm:w-40 sm:h-40 rounded-2xl bg-[#0B1220]/90 border-2 p-2 flex items-center justify-center overflow-hidden ${frameGlow}`}
      >
        <img
          src={getAvatarUrl(profile.avatar_key, profile.avatar_url)}
          alt={displayName}
          className="w-full h-full object-contain"
        />
        <div className="absolute top-2 left-2 right-2 flex items-center justify-between gap-1 pointer-events-none">
          {isSelf ? (
            <span className="px-1.5 py-0.5 rounded bg-slate-950/85 border border-slate-600/70 text-[9px] font-bold text-slate-200">
              YOU
            </span>
          ) : (
            <span />
          )}
          {isHost ? (
            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-400/20 border border-amber-400/50 text-amber-200 text-[9px] font-bold">
              <Crown className="w-2.5 h-2.5" /> HOST
            </span>
          ) : member.is_cpu ? (
            <span className="px-1.5 py-0.5 rounded bg-violet-500/25 border border-violet-400/50 text-violet-200 text-[9px] font-bold">
              CPU
            </span>
          ) : null}
        </div>
      </div>

      <div>
        <div className={`text-[10px] font-black uppercase tracking-[0.22em] ${subLabelColor}`}>
          {playerLabel}
        </div>
        <h2 className="font-display text-2xl sm:text-[26px] font-black uppercase text-white tracking-tight mt-0.5">
          {displayName}
        </h2>
        {profile.username && (
          <div className="text-[11px] font-mono-num text-slate-400">
            @{profile.username}
          </div>
        )}
      </div>
    </div>
  );
}

export default function TrainerMatchupPage({ roomId, onNavigate }) {
  const { user } = useAuth();
  const navHistory = useNavigationHistory();
  const setup = useMatchSetup(roomId, user?.id);
  const [savingPasses, setSavingPasses] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [poolModalOpen, setPoolModalOpen] = useState(false);
  const [livePoolCount, setLivePoolCount] = useState(null);

  const selectionFiltersKey = JSON.stringify(setup.selectionFilters || {});

  const ROLE_SYNC_DEBOUNCE_MS = 200;
  const cfgRolesKey = JSON.stringify(setup.matchConfig?.selected_roles || []);
  const [roleDraft, setRoleDraft] = useState(
    () => setup.matchConfig?.selected_roles || getDefaultRolesForTeamSize(6)
  );
  const [syncToast, setSyncToast] = useState(null);
  const pendingRolesRef = useRef(null);
  const debounceTimerRef = useRef(null);
  const lastConfirmedRolesRef = useRef(
    setup.matchConfig?.selected_roles || getDefaultRolesForTeamSize(6)
  );
  const localRoleSeqRef = useRef(0);
  const toastTimerRef = useRef(null);

  const showSyncRollbackToast = (message) => {
    setSyncToast(message);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setSyncToast(null), 3500);
  };

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (
      !debounceTimerRef.current &&
      !pendingRolesRef.current &&
      Array.isArray(setup.matchConfig?.selected_roles) &&
      setup.matchConfig.selected_roles.length > 0
    ) {
      setRoleDraft(setup.matchConfig.selected_roles);
      lastConfirmedRolesRef.current = setup.matchConfig.selected_roles;
    }
  }, [cfgRolesKey]);

  useEffect(() => {
    if (!roomId) return undefined;
    let cancelled = false;
    previewEligiblePokemonPool(setup.selectionFilters, { limit: 1, offset: 0 })
      .then((res) => {
        if (!cancelled) setLivePoolCount(res.totalCount);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [roomId, selectionFiltersKey]);

  const room = setup.room;
  const members = setup.activeMembers || [];
  const cfg = setup.matchConfig;
  const isWaiting = room?.status === 'waiting';
  const myReady = Boolean(setup.myMembership?.is_ready);
  const requiredPlayers = Math.max(2, Number(room?.min_players || 2));
  const hasOpponent = Boolean(room?.is_cpu_match || members.length >= requiredPlayers);

  // Auto-mark guest ready when entering waiting draft matchup so Host can press START DRAFT ▶ cleanly
  useEffect(() => {
    if (
      !room ||
      room.status !== 'waiting' ||
      room.game_mode !== 'draft' ||
      room.is_cpu_match ||
      !setup.isActiveMember ||
      myReady ||
      setup.actionLoading
    ) {
      return;
    }
    setup.toggleReady(true).catch(() => {});
  }, [room, setup.isActiveMember, myReady, setup.actionLoading, setup.toggleReady]);

  // Realtime transition: when Host starts the draft, move BOTH Host and Guest immediately into RandomDraftStagePage
  useEffect(() => {
    if (!room || navHistory?.isReturningBack?.()) return;
    if (room.status === 'in_draft') {
      onNavigate('draft', room.id);
    } else if (room.status === 'in_auction') {
      onNavigate('auction', room.id);
    }
  }, [room?.status, room?.id, onNavigate, navHistory]);

  if (!roomId) {
    return (
      <div className="trainer-matchup-page relative isolate min-h-dvh overflow-x-hidden bg-[#070b14]">
        <PokeDraftBackdrop />
        <div className="relative z-20 max-w-lg mx-auto px-4 sm:px-6 py-12 text-center">
          <div className="rounded-2xl bg-[#0d1422]/80 backdrop-blur-md border border-white/15 p-8 space-y-4">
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

  if (setup.loading) {
    return (
      <div className="trainer-matchup-page relative isolate min-h-dvh overflow-x-hidden bg-[#070b14]">
        <PokeDraftBackdrop />
        <div className="relative z-20 max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-4">
          <div className="h-28 rounded-2xl bg-[#0d1422]/75 backdrop-blur-md border border-white/15 animate-pulse" />
          <div className="h-80 rounded-2xl bg-[#0d1422]/75 backdrop-blur-md border border-white/15 animate-pulse" />
        </div>
      </div>
    );
  }

  if (setup.wasRemoved) {
    return (
      <div className="trainer-matchup-page relative isolate min-h-dvh overflow-x-hidden bg-[#070b14]">
        <PokeDraftBackdrop />
        <div className="relative z-20 max-w-lg mx-auto px-4 sm:px-6 py-12 text-center">
          <div className="rounded-2xl bg-[#0d1422]/80 backdrop-blur-md border border-rose-500/35 p-8 space-y-4">
            <ShieldAlert className="w-10 h-10 text-rose-400 mx-auto" />
            <h1 className="font-display text-xl font-bold text-slate-100">Removed From Room</h1>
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

  if (!room) {
    return (
      <div className="trainer-matchup-page relative isolate min-h-dvh overflow-x-hidden bg-[#070b14]">
        <PokeDraftBackdrop />
        <div className="relative z-20 max-w-lg mx-auto px-4 sm:px-6 py-12 text-center">
          <div className="rounded-2xl bg-[#0d1422]/80 backdrop-blur-md border border-white/15 p-8 space-y-4">
            <h1 className="font-display text-xl font-bold text-slate-100">Matchup Unavailable</h1>
            <p className="text-xs text-slate-400">
              {setup.error || 'Only active members of this private room can view the matchup screen.'}
            </p>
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

  const hostMember = members.find((m) => m.player_id === room.host_id) || members[0];
  const player1 = hostMember || members[0] || null;
  const player2 = room.is_cpu_match
    ? {
        id: 'cpu-bot',
        is_cpu: true,
        is_ready: true,
        player_id: null,
        player_profiles: {
          display_name: room.cpu_trainer_name || 'PokéBot',
          username: `CPU · ${(room.cpu_difficulty || 'normal').toUpperCase()}`,
        },
      }
    : members.find((m) => m.player_id !== player1?.player_id) || null;

  const enabledRoles = Array.isArray(roleDraft) ? roleDraft : [];
  const teamSize = enabledRoles.length;
  const hasActiveRoles = teamSize >= 1 && teamSize <= MAX_POKEDRAFT_TEAM_SIZE;
  const currentPasses = Number(cfg.max_passes_per_player ?? 5);

  const dispatchRoleSync = async (rolesToSync, seq) => {
    if (!Array.isArray(rolesToSync) || rolesToSync.length < 1) return { ok: true };
    const result = await setup.saveRoleConfig(rolesToSync, rolesToSync.length);
    if (seq !== localRoleSeqRef.current) {
      // Newer local click superseded this response — never overwrite UI
      return { ok: true, stale: true };
    }
    if (result && result.ok === false && !result.stale) {
      const rollback =
        Array.isArray(result.revertedRoles) && result.revertedRoles.length > 0
          ? result.revertedRoles
          : lastConfirmedRolesRef.current;
      if (Array.isArray(rollback) && rollback.length > 0) {
        setRoleDraft(rollback);
      }
      showSyncRollbackToast('Could not sync room rules — reverted');
      return result;
    }
    lastConfirmedRolesRef.current = rolesToSync;
    return result || { ok: true };
  };

  const handleRoleConfigChange = (nextRoles) => {
    const cleanNext = Array.isArray(nextRoles) ? [...nextRoles] : [];
    // Instant optimistic update in the same render frame (zero spinner/disabled flash)
    setRoleDraft(cleanNext);
    if (!setup.isHost || !isWaiting) return;
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    if (cleanNext.length < 1) {
      pendingRolesRef.current = null;
      return;
    }
    const seq = ++localRoleSeqRef.current;
    pendingRolesRef.current = { roles: cleanNext, seq };
    debounceTimerRef.current = setTimeout(() => {
      debounceTimerRef.current = null;
      const queued = pendingRolesRef.current;
      pendingRolesRef.current = null;
      if (queued) {
        void dispatchRoleSync(queued.roles, queued.seq);
      }
    }, ROLE_SYNC_DEBOUNCE_MS);
  };

  const handleAdjustPasses = async (delta) => {
    if (!setup.isHost || !isWaiting || savingPasses || setup.actionLoading) return;
    const nextPasses = Math.max(0, Math.min(10, currentPasses + delta));
    if (nextPasses === currentPasses) return;
    setSavingPasses(true);
    try {
      await setup.saveDraftRules({
        draft_turn_duration_seconds: cfg.draft_turn_duration_seconds ?? 30,
        allow_pass: nextPasses > 0,
        max_passes_per_player: nextPasses,
        timeout_behavior: cfg.timeout_behavior || 'auto_place',
      });
    } catch {
      // surfaced via setup.error
    } finally {
      setSavingPasses(false);
    }
  };

  const handleStartMatch = async () => {
    if (setup.actionLoading) return;
    if (!hasActiveRoles) return;
    try {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      pendingRolesRef.current = null;
      const serverRolesKey = JSON.stringify(lastConfirmedRolesRef.current || cfg.selected_roles || []);
      const localRolesKey = JSON.stringify(enabledRoles);
      if (Number(cfg.team_size) !== teamSize || serverRolesKey !== localRolesKey) {
        const seq = ++localRoleSeqRef.current;
        const syncRes = await dispatchRoleSync(enabledRoles, seq);
        if (syncRes && syncRes.ok === false && !syncRes.stale) {
          return;
        }
      }
      await setup.startMatch();
      onNavigate('draft', room.id);
    } catch {
      // surfaced via setup.error
    }
  };

  const poolSummary = (() => {
    if (typeof livePoolCount === 'number') {
      return livePoolCount.toLocaleString();
    }
    const cats = (cfg.filter_categories || ['all']).filter(Boolean);
    if (cats.includes('all') && (!cfg.filter_types || cfg.filter_types.length === 0)) {
      return '1,351';
    }
    if (cfg.filter_types?.length > 0) return `${cfg.filter_types.join('/')} Pool`;
    return `${cats.join(', ')}`;
  })();

  const activeFilterChips = (() => {
    const f = setup.selectionFilters || {};
    const parts = [];
    const cats = (f.filter_categories || ['all']).filter((c) => c && c !== 'all');
    if (cats.length > 0) {
      const catMap = Object.fromEntries(SELECTION_CATEGORIES.map((c) => [c.value, c.label]));
      parts.push(cats.map((c) => catMap[c] || c).join(', '));
    }
    if (f.filter_types?.length > 0) {
      parts.push(f.filter_types.map((t) => t[0].toUpperCase() + t.slice(1)).join('/'));
    }
    if (f.filter_generations?.length > 0) {
      parts.push(`Gen ${f.filter_generations.join(',')}`);
    }
    if (f.power_min_bst) {
      parts.push(`BST ≥ ${f.power_min_bst}`);
    }
    if (f.power_min_speed) {
      parts.push(`SPD ≥ ${f.power_min_speed}`);
    }
    if (f.power_min_hp) {
      parts.push(`HP ≥ ${f.power_min_hp}`);
    }
    if (f.power_min_stat) {
      parts.push(`Stat ≥ ${f.power_min_stat}`);
    }
    return parts;
  })();

  const requiredPool = calculateRequiredDraftPool({
    playerCount: Math.max(2, members.length),
    teamSize: Math.max(1, teamSize),
    allowPass: currentPasses > 0,
    maxPassesPerPlayer: currentPasses,
  });
  const poolTooSmall = typeof livePoolCount === 'number' && livePoolCount < requiredPool;

  const draftOrder = cfg.draft_order === 'snake' ? 'snake' : 'alternating';
  const currentDifficulty = (room.cpu_difficulty || 'normal').toLowerCase();

  return (
    <div className="trainer-matchup-page relative isolate min-h-dvh overflow-x-hidden bg-[#070b14]">
      <PokeDraftBackdrop />
      <div className="relative z-20 max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-8 pl-dock-clearance space-y-6">
        {/* Top Row matching Screen 1 */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1">
            <div className="text-[11px] font-black uppercase tracking-[0.24em] text-amber-400">
              MATCH SETUP · POKÉMON ARENA
            </div>
            <h1 className="font-display text-3xl sm:text-4xl font-black uppercase tracking-tight text-white leading-none">
              POKÉDRAFT
            </h1>
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-200 pt-1">
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard?.writeText(room.invite_code);
                    setCopiedCode(true);
                    setTimeout(() => setCopiedCode(false), 1800);
                  } catch {
                    // ignore clipboard restrictions
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[44px] rounded-full bg-[#0d1422]/70 backdrop-blur-md border border-white/15 text-amber-300 font-mono-num font-bold hover:border-amber-400/60 cursor-pointer"
              >
                <span>Code: {room.invite_code}</span>
                {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
              {setup.isHost && isWaiting && (
                <button
                  type="button"
                  onClick={() =>
                    room.game_mode === 'draft'
                      ? setPoolModalOpen(true)
                      : onNavigate('setup', room.id)
                  }
                  className="hover:text-amber-300 cursor-pointer inline-flex items-center gap-1.5 px-3 min-h-[44px] rounded-full bg-[#0d1422]/60 backdrop-blur-md border border-white/15"
                >
                  <Sliders className="w-3.5 h-3.5" /> Filters &amp; Rules
                </button>
              )}
              <span className="inline-flex items-center gap-1.5 text-emerald-300 font-semibold">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                {setup.realtimeStatus === 'SUBSCRIBED' ? 'Realtime Synced' : 'Online'}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {room.status === 'in_draft' && (
              <button
                type="button"
                onClick={() => onNavigate('draft', room.id)}
                className="inline-flex items-center gap-1.5 px-4 min-h-[44px] rounded-full bg-emerald-400 text-slate-950 text-xs font-extrabold cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" /> Return to Draft
              </button>
            )}
            <BackButton
              fallbackRoute={room.game_mode === 'auction' ? 'auction-hub' : 'setup'}
              fallbackParam={room.game_mode === 'auction' ? null : room.id}
              onNavigate={onNavigate}
            />
            <button
              type="button"
              onClick={() => onNavigate('home')}
              aria-label="Exit to Hub"
              className="inline-flex items-center gap-1.5 px-4 min-h-[44px] rounded-full bg-[#0d1422]/65 backdrop-blur-md border border-white/20 text-xs font-bold text-white/95 hover:bg-white/15 hover:border-rose-300/50 transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5 text-rose-300" />
              <span>Exit</span>
            </button>
          </div>
        </div>

        {setup.error && (
          <div
            role="alert"
            className="rounded-xl bg-rose-500/15 border border-rose-500/40 p-3 text-xs text-rose-200"
          >
            {setup.error}
          </div>
        )}

        {/* Center VS Portraits matching Screen 1 */}
        <section className="py-4 sm:py-6 flex flex-col sm:flex-row items-center justify-center gap-6 sm:gap-12">
          <TrainerPortraitCard
            member={player1}
            playerLabel="PLAYER ONE"
            accent="blue"
            hostId={room.host_id}
            currentUserId={user?.id}
            inviteCode={room.invite_code}
          />

          <div className="px-4 py-2 rounded-xl bg-white text-slate-950 font-display text-2xl sm:text-3xl font-black italic shadow-[0_12px_30px_rgba(0,0,0,0.45)] -rotate-3 select-none">
            VS
          </div>

          <TrainerPortraitCard
            member={player2}
            playerLabel="PLAYER TWO"
            accent="red"
            hostId={room.host_id}
            currentUserId={user?.id}
            inviteCode={room.invite_code}
          />
        </section>

        {/* Bottom Frosted Glass Config Dock */}
        <section className="max-w-4xl mx-auto space-y-4">
          <TeamRoleConfigPanel
            selectedRoles={enabledRoles}
            playerCount={Math.max(2, members.length)}
            onChangeRoles={handleRoleConfigChange}
            readOnly={!setup.isHost || !isWaiting}
            disabled={false}
            saving={false}
          />

          <div className="rounded-2xl bg-[#0d1422]/70 backdrop-blur-md border border-white/15 ring-1 ring-inset ring-white/10 p-4 sm:p-5 grid grid-cols-1 md:grid-cols-12 gap-4 items-center shadow-[0_12px_40px_rgba(0,0,0,0.45)]">
            {/* Auto-Set Team Size Read-Only Summary Column */}
            <div className="md:col-span-6 md:pr-4 md:border-r md:border-white/10">
              <DynamicTeamSizeSelector
                teamSize={teamSize}
                activeRolesCount={teamSize}
                totalAvailableRoles={MAX_POKEDRAFT_TEAM_SIZE}
                playerCount={Math.max(2, members.length)}
                compact
              />
            </div>

            {/* Passes Stepper Column */}
            <div className="md:col-span-3 flex flex-col items-center justify-center text-center space-y-2 md:border-r md:border-white/10 py-1">
              <div className="text-[10px] font-bold uppercase tracking-widest text-slate-300">
                PASSES · 1 TO 10
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  disabled={!setup.isHost || !isWaiting || savingPasses || currentPasses <= 0}
                  onClick={() => handleAdjustPasses(-1)}
                  aria-label="Decrease passes"
                  className="w-11 h-11 rounded-full bg-[#070b14]/65 border border-white/20 text-slate-100 flex items-center justify-center hover:border-amber-400 hover:bg-white/10 disabled:opacity-40 cursor-pointer transition-colors"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <span className="font-display text-2xl font-black text-white min-w-[1.75rem]">
                  {currentPasses}
                </span>
                <button
                  type="button"
                  disabled={!setup.isHost || !isWaiting || savingPasses || currentPasses >= 10}
                  onClick={() => handleAdjustPasses(1)}
                  aria-label="Increase passes"
                  className="w-11 h-11 rounded-full bg-[#070b14]/65 border border-white/20 text-slate-100 flex items-center justify-center hover:border-amber-400 hover:bg-white/10 disabled:opacity-40 cursor-pointer transition-colors"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Pokémon Pool Column */}
            <div className="md:col-span-3 flex flex-col items-center justify-center text-center space-y-1.5">
              <div className="text-[10px] font-bold uppercase tracking-widest text-slate-300">
                POKÉMON POOL
              </div>
              <div className="font-display text-2xl font-black text-white flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-amber-300" />
                {poolSummary}
              </div>
              {activeFilterChips.length > 0 && (
                <div className="text-[10px] font-semibold text-cyan-300 max-w-full truncate px-2">
                  {activeFilterChips.join(' · ')}
                </div>
              )}
              <button
                type="button"
                onClick={() => setPoolModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 min-h-[44px] rounded-xl bg-amber-400/15 border border-amber-400/45 text-xs font-bold text-amber-200 hover:bg-amber-400/25 hover:border-amber-300 cursor-pointer transition-colors"
              >
                <Filter className="w-3.5 h-3.5" />
                {setup.isHost && isWaiting ? 'Filter Pool' : 'View Pool Filters'}
              </button>
            </div>
          </div>

          {/* Draft Order & CPU Difficulty Quick Bar */}
          <div className="rounded-xl bg-[#0d1422]/70 backdrop-blur-md border border-white/15 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[10px] font-bold uppercase tracking-widest text-slate-300">
                Draft Order:
              </span>
              {['alternating', 'snake'].map((ord) => (
                <button
                  key={ord}
                  type="button"
                  disabled={!setup.isHost || !isWaiting || setup.actionLoading}
                  onClick={() => setup.saveDraftOrder(ord).catch(() => {})}
                  className={`rounded-xl border px-3 min-h-[44px] text-xs font-bold capitalize cursor-pointer disabled:opacity-60 transition-colors ${
                    draftOrder === ord
                      ? 'border-cyan-400/70 bg-cyan-500/20 text-cyan-200'
                      : 'border-white/15 bg-[#070b14]/55 text-slate-300 hover:text-white hover:border-white/30'
                  }`}
                >
                  {ord === 'snake' ? 'Snake (1-2-2-1)' : 'Alternating (1-2-1-2)'}
                </button>
              ))}
            </div>

            {room.is_cpu_match && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-bold uppercase tracking-widest text-slate-300 flex items-center gap-1 mr-1">
                  <Bot className="w-3.5 h-3.5 text-cyan-300" /> CPU:
                </span>
                {CPU_DIFFICULTIES.map((diff) => (
                  <button
                    key={diff}
                    type="button"
                    disabled={!setup.isHost || !isWaiting || setup.actionLoading}
                    onClick={() => setup.updateDifficulty(diff).catch(() => {})}
                    className={`rounded-xl border px-3 min-h-[44px] text-[11px] font-extrabold uppercase cursor-pointer disabled:opacity-60 transition-colors ${
                      currentDifficulty === diff
                        ? 'border-amber-400 bg-amber-400 text-slate-950'
                        : 'border-white/15 bg-[#070b14]/55 text-slate-300 hover:text-white hover:border-white/30'
                    }`}
                  >
                    {diff}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Turn Timer & Readiness Summary Row */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="px-3.5 py-2.5 rounded-xl bg-[#0d1422]/70 backdrop-blur-md border border-white/15 text-xs text-slate-200">
              Turn timer:{' '}
              <span className="font-mono-num text-amber-300 font-semibold">
                {cfg.draft_turn_duration_seconds ?? 30}s per pick
              </span>{' '}
              · {members.filter((m) => m.is_ready).length}/{members.length} ready
            </div>
            {!setup.isHost && (
              <div className="px-4 py-2 rounded-xl bg-[#0d1422]/75 backdrop-blur-md border border-white/15 text-xs font-semibold text-slate-200">
                {room.status === 'waiting'
                  ? 'Waiting for Host to press START DRAFT ▶...'
                  : 'Entering live draft...'}
              </div>
            )}
          </div>
        </section>
      </div>

      {setup.isHost ? (
        <PrimaryActionDock
          dockTestId="matchup-start-draft-dock"
          testId="matchup-start-draft-btn"
          variant="emerald"
          disabled={
            (!hasOpponent && !room.is_cpu_match) ||
            (!setup.startReadiness.canStart && !room.is_cpu_match) ||
            !hasActiveRoles ||
            poolTooSmall ||
            setup.actionLoading
          }
          loading={setup.actionLoading}
          loadingLabel="STARTING..."
          label="START DRAFT"
          disabledLabel={
            !hasActiveRoles
              ? 'SELECT AT LEAST 1 ROLE TO START DRAFT'
              : poolTooSmall
                ? `POOL TOO SMALL (${livePoolCount}/${requiredPool}) — ADJUST FILTERS`
                : !hasOpponent && !room.is_cpu_match
                  ? 'WAITING FOR OPPONENT TO JOIN'
                  : 'WAITING FOR PLAYERS TO READY'
          }
          title={
            !hasActiveRoles
              ? 'Select at least 1 role above to start the draft.'
              : poolTooSmall
                ? `Eligible pool (${livePoolCount}) is smaller than required (${requiredPool}). Relax pool filters.`
                : setup.startReadiness.reason
          }
          trailingIcon={<Play className="w-4 h-4 fill-current" />}
          onClick={handleStartMatch}
        />
      ) : (
        isWaiting &&
        setup.isActiveMember && (
          <PrimaryActionDock
            dockTestId="matchup-guest-ready-dock"
            testId="matchup-guest-ready-btn"
            variant={myReady ? 'emerald' : 'amber'}
            disabled={setup.actionLoading}
            label={myReady ? 'READY ✓' : 'MARK READY'}
            icon={<CheckCircle2 className="w-4 h-4" />}
            onClick={() => setup.toggleReady(!myReady)}
            statusText="Waiting for Host to press START DRAFT ▶..."
          />
        )
      )}

      {syncToast && (
        <div
          role="status"
          aria-live="polite"
          data-testid="matchup-role-sync-toast"
          className="fixed bottom-[calc(88px+env(safe-area-inset-bottom,0px))] md:bottom-24 right-4 z-[60] max-w-sm rounded-xl border border-amber-400/65 bg-[#1b1218]/95 backdrop-blur-xl px-4 py-2.5 text-xs font-bold text-amber-100 shadow-[0_14px_38px_rgba(0,0,0,0.6)]"
        >
          {syncToast}
        </div>
      )}

      <PokemonPoolFilterModal
        open={poolModalOpen}
        initialFilters={setup.selectionFilters}
        requiredPool={requiredPool}
        saving={setup.actionLoading}
        readOnly={!setup.isHost || !isWaiting}
        onClose={() => setPoolModalOpen(false)}
        onSave={async (nextFilters) => {
          try {
            await setup.saveFilters(nextFilters);
            setPoolModalOpen(false);
          } catch {
            // surfaced via setup.error
          }
        }}
      />
    </div>
  );
}
