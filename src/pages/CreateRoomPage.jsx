import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Bot,
  Coins,
  Filter,
  Gavel,
  Globe,
  Lock,
  Play,
  RotateCcw,
  Shield,
  Sliders,
  Sparkles,
  Swords,
  Timer,
  Users,
} from 'lucide-react';
import ArenaHeroBackdrop from '../components/ArenaHeroBackdrop.jsx';
import BackButton from '../components/BackButton.jsx';
import DynamicTeamSizeSelector from '../components/draft/DynamicTeamSizeSelector.jsx';
import TeamRoleConfigPanel from '../components/draft/TeamRoleConfigPanel.jsx';
import {
  CPU_DIFFICULTIES,
  formatCpuTrainerName,
} from '../battle/cpuDecisionEngine.js';
import { ALL_TYPES, TYPE_STYLES } from '../data/pokemonMeta.js';
import { useAuth } from '../hooks/useAuth.jsx';
import { fetchOnlineMultiplayerSummary } from '../services/matchSetupService.js';
import { previewEligiblePokemonPool } from '../services/randomSelectionService.js';
import { createConfiguredRoom, fetchMyActiveRooms } from '../services/roomService.js';
import { isSupabaseConfigured } from '../services/supabaseClient.js';
import {
  BATTLE_MODE_OPTIONS,
  BATTLE_SERIES_OPTIONS,
  BID_TIMER_PRESETS,
  CREATE_ROOM_FORMATS,
  DEFAULT_MATCH_CONFIG,
  DRAFT_TURN_TIMER_OPTIONS,
  LATE_EXTENSION_OPTIONS,
  MAX_POKEDRAFT_TEAM_SIZE,
  ROUND_TIMER_OPTIONS,
  TEAM_SIZE_OPTIONS,
  calculateRequiredDraftPool,
  validateMatchConfig,
  validateTrainerDisplayName,
} from '../utils/matchConfig.js';
import { getDefaultRolesForTeamSize } from '../utils/pokemonRoleRecommendations.js';
import {
  GENERATION_OPTIONS,
  POWER_PRESETS,
  SELECTION_CATEGORIES,
  validateSelectionFilters,
} from '../utils/pokemonSelectionFilters.js';

const DEFAULT_TOURNAMENT_NAMES = [
  'Indigo League Cup',
  'Kanto Championship Draft',
  'Silver Conference Arena',
  'Hoenn Premier Auction',
  'Sinnoh Masters Draft',
];

function buildInitialState(roomMode, defaultDisplayName = '') {
  return {
    gameMode: roomMode === 'auction' ? 'auction' : 'draft',
    roomName: '',
    trainerDisplayName: defaultDisplayName || '',
    formatChoice: '1v1',
    maxPlayers: 2,
    isCpuMatch: false,
    cpuDifficulty: 'normal',
    cpuTrainerName: 'PokéBot (Normal)',
    teamSize: 6,
    selectedRoles: getDefaultRolesForTeamSize(6),
    battleRounds: 1,
    battleRoundTimerSeconds: 60,
    draftTurnDurationSeconds: 30,
    draftOrder: 'alternating',
    allowPass: true,
    maxPassesPerPlayer: 5,
    timeoutBehavior: 'auto_place',
    startingBudget: 100,
    minStartingBid: 1,
    minBidIncrement: 1,
    bidDurationSeconds: 30,
    lateBidExtensionSeconds: 10,
    allowRandomReveal: true,
    battleMode: 'full',
    abilitiesEnabled: true,
    enableTypeEffectiveness: true,
    enableStab: true,
    enableStatusEffects: true,
    enableWeather: true,
    enableStatStages: true,
    filterCategories: ['all'],
    filterTypes: [],
    typeMatchMode: 'any',
    filterGenerations: [],
    powerMinBst: '',
  };
}

export default function CreateRoomPage({ roomMode = 'draft', onNavigate }) {
  const { user, profile } = useAuth();
  const [form, setForm] = useState(() =>
    buildInitialState(roomMode, profile?.display_name || '')
  );
  const [onlineStats, setOnlineStats] = useState({
    active_trainers_count: 0,
    waiting_rooms_count: 0,
  });
  const [poolEstimate, setPoolEstimate] = useState({ totalCount: null, loading: false, error: null });
  const [activeRooms, setActiveRooms] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState(null);
  const [customBstMode, setCustomBstMode] = useState(false);

  const requestIdRef = useRef(null);
  const didPrefillNameRef = useRef(false);

  // Sync incoming roomMode navigation param when entering Create Room
  useEffect(() => {
    setForm((prev) => ({
      ...prev,
      gameMode: roomMode === 'auction' ? 'auction' : 'draft',
      formatChoice: roomMode === 'draft' && prev.formatChoice === 'multi' ? '1v1' : prev.formatChoice,
      maxPlayers: roomMode === 'draft' ? 2 : prev.maxPlayers,
    }));
  }, [roomMode]);

  useEffect(() => {
    if (didPrefillNameRef.current) return;
    const rawName = String(profile?.display_name || '').trim();
    if (rawName.length >= 2) {
      didPrefillNameRef.current = true;
      setForm((prev) => ({
        ...prev,
        trainerDisplayName: prev.trainerDisplayName || rawName.slice(0, 30),
      }));
    }
  }, [profile?.display_name]);

  useEffect(() => {
    fetchOnlineMultiplayerSummary().then(setOnlineStats).catch(() => {});
    if (user?.id && isSupabaseConfigured()) {
      fetchMyActiveRooms(user.id).then(setActiveRooms).catch(() => setActiveRooms([]));
    }
  }, [user?.id]);

  // Reset idempotency token whenever configuration changes
  useEffect(() => {
    requestIdRef.current = null;
  }, [form]);

  // Debounced live Pokédex pool estimation against PostgreSQL
  const selectionFilterObj = useMemo(
    () => ({
      filter_categories: form.filterCategories,
      filter_types: form.filterTypes,
      type_match_mode: form.typeMatchMode,
      filter_generations: form.filterGenerations,
      power_min_bst: form.powerMinBst,
      power_min_stat: '',
      power_min_stat_key: 'any',
      power_min_speed: '',
      power_min_hp: '',
    }),
    [
      form.filterCategories,
      form.filterTypes,
      form.typeMatchMode,
      form.filterGenerations,
      form.powerMinBst,
    ]
  );

  useEffect(() => {
    if (!isSupabaseConfigured()) return undefined;
    let cancelled = false;
    setPoolEstimate((prev) => ({ ...prev, loading: true, error: null }));

    const timer = setTimeout(async () => {
      try {
        const res = await previewEligiblePokemonPool(selectionFilterObj, { limit: 1, offset: 0 });
        if (!cancelled) {
          setPoolEstimate({ totalCount: res.totalCount, loading: false, error: null });
        }
      } catch (err) {
        if (!cancelled) {
          setPoolEstimate({ totalCount: null, loading: false, error: err.message });
        }
      }
    }, 220);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [selectionFilterObj]);

  const effectivePlayers = form.isCpuMatch || form.formatChoice === '1v1' ? 2 : form.maxPlayers;
  const effectiveTeamSize = form.gameMode === 'draft' ? form.selectedRoles.length : form.teamSize;
  const requiredPool = useMemo(
    () =>
      calculateRequiredDraftPool({
        playerCount: effectivePlayers,
        teamSize: Math.max(1, effectiveTeamSize),
        allowPass: form.gameMode === 'draft' && form.allowPass,
        maxPassesPerPlayer: form.maxPassesPerPlayer,
      }),
    [effectivePlayers, effectiveTeamSize, form.gameMode, form.allowPass, form.maxPassesPerPlayer]
  );

  const matchValidation = useMemo(
    () =>
      validateMatchConfig(
        {
          ...DEFAULT_MATCH_CONFIG,
          max_players: effectivePlayers,
          team_size: effectiveTeamSize,
          selected_roles: form.gameMode === 'draft' ? form.selectedRoles : undefined,
          match_format: form.formatChoice === 'multi' && !form.isCpuMatch ? 'multi_player_draft' : '1v1_draft',
          battle_rounds: form.battleRounds,
          starting_budget: form.startingBudget,
          min_starting_bid: form.minStartingBid,
          min_bid_increment: form.minBidIncrement,
          bid_duration_seconds: form.bidDurationSeconds,
          late_bid_window_seconds: form.lateBidExtensionSeconds > 0 ? Math.min(10, form.bidDurationSeconds) : 0,
          late_bid_extension_seconds: form.lateBidExtensionSeconds,
          draft_turn_duration_seconds: form.draftTurnDurationSeconds,
          max_passes_per_player: form.maxPassesPerPlayer,
          timeout_behavior: form.timeoutBehavior,
        },
        1
      ),
    [effectivePlayers, form]
  );

  const displayNameError = useMemo(
    () => validateTrainerDisplayName(form.trainerDisplayName),
    [form.trainerDisplayName]
  );

  const filterValidation = useMemo(
    () => validateSelectionFilters(selectionFilterObj, requiredPool, poolEstimate.totalCount),
    [selectionFilterObj, requiredPool, poolEstimate.totalCount]
  );

  const allErrors = useMemo(() => {
    const errs = [];
    if (form.roomName.trim().length > 0 && form.roomName.trim().length < 2) {
      errs.push('Room name must be at least 2 characters (or leave blank for auto-name).');
    }
    if (form.roomName.trim().length > 60) {
      errs.push('Room name must be 60 characters or fewer.');
    }
    if (displayNameError) errs.push(displayNameError);
    if (form.isCpuMatch && form.cpuTrainerName.trim().length < 2) {
      errs.push('CPU trainer name must be at least 2 characters.');
    }
    errs.push(...matchValidation.errors);
    errs.push(...filterValidation.errors);
    return errs;
  }, [form.roomName, form.isCpuMatch, form.cpuTrainerName, displayNameError, matchValidation.errors, filterValidation.errors]);

  const update = useCallback((patch) => {
    setSubmitError(null);
    setForm((prev) => ({ ...prev, ...patch }));
  }, []);

  const toggleCategory = (cat) => {
    if (cat === 'all') {
      update({ filterCategories: ['all'] });
      return;
    }
    const base = form.filterCategories.filter((c) => c !== 'all');
    const next = base.includes(cat) ? base.filter((c) => c !== cat) : [...base, cat];
    update({ filterCategories: next.length ? next : ['all'] });
  };

  const toggleType = (typeKey) => {
    const next = form.filterTypes.includes(typeKey)
      ? form.filterTypes.filter((t) => t !== typeKey)
      : [...form.filterTypes, typeKey];
    update({ filterTypes: next });
  };

  const toggleGeneration = (genId) => {
    const next = form.filterGenerations.includes(genId)
      ? form.filterGenerations.filter((g) => g !== genId)
      : [...form.filterGenerations, genId];
    update({ filterGenerations: next });
  };

  const handleReset = () => {
    setSubmitError(null);
    setCustomBstMode(false);
    setForm(buildInitialState(form.gameMode, profile?.display_name || ''));
  };

  const handleGenerateName = () => {
    const pick =
      DEFAULT_TOURNAMENT_NAMES[Math.floor(Math.random() * DEFAULT_TOURNAMENT_NAMES.length)];
    const tag = String(Math.floor(100 + Math.random() * 900));
    update({ roomName: `${pick} #${tag}` });
  };

  const handleSubmit = async (e) => {
    e?.preventDefault?.();
    if (submitting) return;
    if (allErrors.length > 0) {
      setSubmitError(allErrors[0]);
      return;
    }

    if (!requestIdRef.current && typeof crypto !== 'undefined' && crypto.randomUUID) {
      requestIdRef.current = crypto.randomUUID();
    }

    const resolvedName =
      form.roomName.trim() ||
      `${form.gameMode === 'auction' ? 'Pokémon Auction Arena' : 'Indigo PokéDraft Cup'} #${String(
        Math.floor(100 + Math.random() * 899)
      )}`;

    setSubmitting(true);
    setSubmitError(null);
    try {
      const payload = {
        client_request_id: requestIdRef.current,
        room_name: resolvedName,
        trainer_display_name: form.trainerDisplayName.trim() || null,
        game_mode: form.gameMode,
        is_cpu_match: form.isCpuMatch,
        cpu_difficulty: form.cpuDifficulty,
        cpu_trainer_name: form.cpuTrainerName.trim() || formatCpuTrainerName(form.cpuDifficulty),
        match_format:
          form.formatChoice === 'multi' && !form.isCpuMatch ? 'multi_player_draft' : '1v1_draft',
        max_players: effectivePlayers,
        team_size: Number(effectiveTeamSize),
        selected_roles: form.gameMode === 'draft' ? form.selectedRoles : null,
        battle_rounds: Number(form.battleRounds),
        battle_round_timer_seconds: Number(form.battleRoundTimerSeconds),
        draft_turn_duration_seconds: Number(form.draftTurnDurationSeconds),
        draft_order: form.draftOrder === 'snake' ? 'snake' : 'alternating',
        allow_pass: Boolean(form.allowPass),
        max_passes_per_player: Number(form.maxPassesPerPlayer),
        timeout_behavior: form.timeoutBehavior,
        starting_budget: Number(form.startingBudget),
        min_starting_bid: Number(form.minStartingBid),
        min_bid_increment: Number(form.minBidIncrement),
        bid_duration_seconds: Number(form.bidDurationSeconds),
        late_bid_window_seconds:
          form.lateBidExtensionSeconds > 0 ? Math.min(10, Number(form.bidDurationSeconds)) : 0,
        late_bid_extension_seconds: Number(form.lateBidExtensionSeconds),
        allow_random_reveal: Boolean(form.allowRandomReveal),
        abilities_enabled: form.battleMode === 'simplified' ? false : Boolean(form.abilitiesEnabled),
        enable_type_effectiveness: Boolean(form.enableTypeEffectiveness),
        enable_stab: Boolean(form.enableStab),
        enable_status_effects:
          form.battleMode === 'simplified' ? false : Boolean(form.enableStatusEffects),
        enable_weather: form.battleMode === 'simplified' ? false : Boolean(form.enableWeather),
        enable_stat_stages: form.battleMode === 'simplified' ? false : Boolean(form.enableStatStages),
        battle_mode: form.battleMode,
        filter_categories: form.filterCategories,
        filter_types: form.filterTypes,
        type_match_mode: form.typeMatchMode,
        filter_generations: form.filterGenerations,
        power_min_bst: form.powerMinBst === '' ? null : Number(form.powerMinBst),
      };

      const { room } = await createConfiguredRoom(payload);
      requestIdRef.current = null;
      if (!room?.id) throw new Error('Room creation returned empty room record.');
      onNavigate(room.game_mode === 'auction' ? 'lobby' : 'matchup', room.id);
    } catch (err) {
      setSubmitError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const activePillClass =
    'border-amber-400 bg-amber-400/15 text-amber-200 shadow-[0_0_16px_rgba(245,158,11,0.12)]';
  const inactivePillClass =
    'border-white/10 bg-[#070b14]/55 backdrop-blur-sm text-slate-200 hover:border-cyan-400/40 hover:text-white';

  return (
    <div className="create-room-page relative min-h-dvh pb-28 overflow-x-clip bg-transparent">
      <ArenaHeroBackdrop imageUrl="/images/bg-arena-ensemble.jpg" opacityClass="opacity-[0.06]" />

      <div className="relative z-10 max-w-4xl mx-auto px-4 sm:px-6 pt-6 space-y-4">
        {/* Reference-Inspired Compact Header */}
        <header className="space-y-2">
          <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-amber-400">
            Play Online · Configure Tournament Rules, Share the Code
          </div>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h1 className="font-display text-3xl sm:text-4xl font-black tracking-tight text-slate-50 uppercase">
              Create a Room
            </h1>
            <div className="rounded-xl bg-[#0d1422]/60 backdrop-blur-md border border-white/15 px-3 py-1.5 flex items-center gap-2 text-xs">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span className="font-semibold text-slate-200 font-mono-num">
                {onlineStats.active_trainers_count} playing now
              </span>
              <span className="text-slate-400">·</span>
              <span className="text-slate-300 font-mono-num">
                {onlineStats.waiting_rooms_count} waiting
              </span>
            </div>
          </div>
        </header>

        {/* Main Frosted Glass Configuration Panel */}
        <form
          onSubmit={handleSubmit}
          className="rounded-2xl bg-[#0d1422]/60 backdrop-blur-md border border-white/15 ring-1 ring-inset ring-white/10 shadow-[0_12px_36px_rgba(0,0,0,0.4)] divide-y divide-white/10"
        >
          {/* Top Bar: Back + Mode Switch + Pre-fill Banner */}
          <div className="p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <BackButton
                fallbackRoute={form.gameMode === 'auction' ? 'auction-hub' : 'draft-hub'}
                onNavigate={onNavigate}
              />

              <div className="inline-flex rounded-xl bg-[#070b14]/55 backdrop-blur-sm border border-white/10 p-1">
                <button
                  type="button"
                  onClick={() => update({ gameMode: 'draft', formatChoice: '1v1', maxPlayers: 2 })}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    form.gameMode === 'draft'
                      ? 'bg-emerald-400 text-slate-950'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Swords className="w-3.5 h-3.5" />
                  PokéDraft
                </button>
                <button
                  type="button"
                  onClick={() => update({ gameMode: 'auction' })}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    form.gameMode === 'auction'
                      ? 'bg-amber-400 text-slate-950'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Gavel className="w-3.5 h-3.5" />
                  Auction
                </button>
              </div>
            </div>

            <div className="rounded-xl bg-sky-500/10 border border-sky-500/30 px-3.5 py-2.5 flex items-center gap-2.5 text-xs text-sky-200">
              <Sparkles className="w-4 h-4 text-sky-300 shrink-0" />
              <span>
                All configured rules save atomically on creation, sync to all joined trainers in real time, and lock once the match begins.
              </span>
            </div>
          </div>

          {/* SECTION 1: Room Identity & Privacy */}
          <section className="p-4 sm:p-5 space-y-4">
            <h2 className="font-display text-xs font-bold uppercase tracking-widest text-amber-300 flex items-center gap-2">
              <Lock className="w-3.5 h-3.5" />
              1. Room Identity & Privacy
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="cfg-room-name" className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                    Room Name
                  </label>
                  <button
                    type="button"
                    onClick={handleGenerateName}
                    className="text-[11px] font-semibold text-sky-300 hover:underline cursor-pointer"
                  >
                    Auto-Generate
                  </button>
                </div>
                <input
                  id="cfg-room-name"
                  type="text"
                  maxLength={60}
                  value={form.roomName}
                  onChange={(e) => update({ roomName: e.target.value })}
                  placeholder="Leave blank for auto-generated tournament name"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0F17] border border-slate-800 text-sm text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-amber-400/60"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="cfg-display-name" className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                    In-Room Trainer Name
                  </label>
                  <span className="font-mono-num text-[11px] text-slate-500">
                    Account: @{profile?.username || 'trainer'}
                  </span>
                </div>
                <input
                  id="cfg-display-name"
                  type="text"
                  maxLength={30}
                  value={form.trainerDisplayName}
                  onChange={(e) => update({ trainerDisplayName: e.target.value })}
                  placeholder={profile?.display_name || 'Your display name in this match'}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0F17] border border-slate-800 text-sm text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-400/60"
                />
                {displayNameError && (
                  <p className="text-[11px] text-rose-300">{displayNameError}</p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className={`rounded-xl border px-3.5 py-2.5 flex items-center justify-between ${activePillClass}`}>
                <div>
                  <div className="text-xs font-bold">Private Room (Invite Code)</div>
                  <div className="text-[11px] text-amber-200/75">
                    Server-generated 8-character invite code required to join.
                  </div>
                </div>
                <Lock className="w-4 h-4 shrink-0" />
              </div>
              <div
                aria-disabled="true"
                className="rounded-xl border border-slate-800/80 bg-[#0B0F17]/60 px-3.5 py-2.5 flex items-center justify-between opacity-55 cursor-not-allowed"
              >
                <div>
                  <div className="text-xs font-bold text-slate-400">Public Room Discovery</div>
                  <div className="text-[11px] text-slate-500">
                    Unavailable · Use Quick Matchmaking on mode hubs instead.
                  </div>
                </div>
                <Globe className="w-4 h-4 text-slate-500 shrink-0" />
              </div>
            </div>

            {/* Co-op PokéRaid 2–6P Giant Boss Shortcut */}
            <div className="rounded-xl border border-amber-300/45 bg-gradient-to-r from-amber-500/15 via-cyan-500/10 to-transparent px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs font-black uppercase tracking-wider text-amber-200 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                  PokéRaid • 2–6 Player Co-op Giant Boss
                </div>
                <div className="text-[11px] text-slate-300">
                  Team up with 2–6 friends in 3D to defeat Giant Solgaleo and capture equal-CP rewards.
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate?.('raid')}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs uppercase tracking-wider cursor-pointer"
              >
                Open PokéRaid Lobby →
              </button>
            </div>
          </section>

          {/* SECTION 2: Match Format, Trainers & Team Size */}
          <section className="p-4 sm:p-5 space-y-4">
            <h2 className="font-display text-xs font-bold uppercase tracking-widest text-amber-300 flex items-center gap-2">
              <Users className="w-3.5 h-3.5" />
              2. Match Format & Roster Capacity
            </h2>

            <div className="space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Match Format
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {CREATE_ROOM_FORMATS.map((fmt) => {
                  const isSupported =
                    fmt.supported === true ||
                    (fmt.supported === 'auction_only' &&
                      form.gameMode === 'auction' &&
                      !form.isCpuMatch);
                  const selected =
                    isSupported &&
                    ((fmt.value === '1v1' && form.formatChoice === '1v1') ||
                      (fmt.value === 'multi' && form.formatChoice === 'multi'));
                  return (
                    <button
                      key={fmt.value}
                      type="button"
                      disabled={!isSupported}
                      onClick={() =>
                        isSupported &&
                        update({
                          formatChoice: fmt.value,
                          maxPlayers: fmt.value === '1v1' ? 2 : Math.max(3, form.maxPlayers),
                        })
                      }
                      className={`rounded-xl border px-3 py-2 text-left transition-all ${
                        !isSupported
                          ? 'border-slate-800/70 bg-[#0B0F17]/50 text-slate-500 opacity-50 cursor-not-allowed'
                          : selected
                            ? `${activePillClass} cursor-pointer`
                            : `${inactivePillClass} cursor-pointer`
                      }`}
                    >
                      <div className="text-xs font-bold">{fmt.label}</div>
                      <div className="text-[10px] opacity-80 truncate">
                        {!isSupported
                          ? fmt.supported === 'auction_only'
                            ? form.isCpuMatch
                              ? 'Human Only'
                              : 'Auction Only'
                            : fmt.reason
                          : fmt.value === '1v1'
                            ? '2 Trainers'
                            : '3–8 Trainers'}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {form.gameMode === 'draft' ? (
              <div className="space-y-4">
                <TeamRoleConfigPanel
                  selectedRoles={form.selectedRoles}
                  playerCount={effectivePlayers}
                  onChangeRoles={(nextRoles) =>
                    update({ selectedRoles: nextRoles, teamSize: nextRoles.length })
                  }
                />
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
                  <DynamicTeamSizeSelector
                    teamSize={form.selectedRoles.length}
                    activeRolesCount={form.selectedRoles.length}
                    totalAvailableRoles={MAX_POKEDRAFT_TEAM_SIZE}
                    playerCount={effectivePlayers}
                  />
                  <div className="space-y-2">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Room Slots
                    </div>
                    <div className="rounded-xl bg-[#070b14]/55 border border-white/10 px-3.5 py-2.5 text-xs text-slate-300 flex items-center justify-between">
                      <span>{form.isCpuMatch ? '1 Human + 1 Server CPU' : '2 Human Trainers (1v1)'}</span>
                      <strong className="font-mono-num text-amber-300">2 Total</strong>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Team Size (Max Pokémon per Trainer)
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {TEAM_SIZE_OPTIONS.map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => update({ teamSize: sz })}
                        className={`rounded-xl border py-2 px-3 text-xs font-bold transition-all cursor-pointer ${
                          form.teamSize === sz ? activePillClass : inactivePillClass
                        }`}
                      >
                        {sz} Pokémon
                      </button>
                    ))}
                  </div>
                </div>

                {form.formatChoice === 'multi' && form.gameMode === 'auction' && !form.isCpuMatch ? (
                  <div className="space-y-2">
                    <div className="flex justify-between text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      <span>Player Count</span>
                      <span className="font-mono-num text-amber-300">{form.maxPlayers} Trainers</span>
                    </div>
                    <div className="grid grid-cols-6 gap-1.5">
                      {[3, 4, 5, 6, 7, 8].map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => update({ maxPlayers: n })}
                          className={`rounded-xl border py-2 text-xs font-bold font-mono-num cursor-pointer ${
                            form.maxPlayers === n ? activePillClass : inactivePillClass
                          }`}
                        >
                          {n}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Room Slots
                    </div>
                    <div className="rounded-xl bg-[#0B0F17] border border-slate-800 px-3.5 py-2 text-xs text-slate-300 flex items-center justify-between">
                      <span>{form.isCpuMatch ? '1 Human + 1 Server CPU' : '2 Human Trainers (1v1)'}</span>
                      <strong className="font-mono-num text-amber-300">2 Total</strong>
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* SECTION 3: CPU Opponents */}
          <section className="p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-xs font-bold uppercase tracking-widest text-emerald-300 flex items-center gap-2">
                  <Bot className="w-3.5 h-3.5" />
                  3. CPU Opponent Mode
                </h2>
                <p className="text-[11px] text-slate-400">
                  Play solo against a server-validated PokéBot across Draft, Auction bidding & 6v6 Battle.
                </p>
              </div>
              <div className="inline-flex rounded-xl bg-[#0B0F17] border border-slate-800 p-1">
                <button
                  type="button"
                  onClick={() => update({ isCpuMatch: false })}
                  className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                    !form.isCpuMatch ? 'bg-slate-200 text-slate-950' : 'text-slate-400'
                  }`}
                >
                  Humans Only
                </button>
                <button
                  type="button"
                  onClick={() =>
                    update({
                      isCpuMatch: true,
                      formatChoice: '1v1',
                      maxPlayers: 2,
                    })
                  }
                  className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                    form.isCpuMatch ? 'bg-emerald-400 text-slate-950' : 'text-slate-400'
                  }`}
                >
                  Enable CPU (1 Bot)
                </button>
              </div>
            </div>

            {form.isCpuMatch && (
              <div className="rounded-xl bg-[#0B0F17] border border-emerald-500/35 p-3.5 grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    CPU Difficulty
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {CPU_DIFFICULTIES.map((diff) => (
                      <button
                        key={diff}
                        type="button"
                        onClick={() =>
                          update({
                            cpuDifficulty: diff,
                            cpuTrainerName: formatCpuTrainerName(diff),
                          })
                        }
                        className={`py-2 rounded-xl border text-xs font-bold uppercase cursor-pointer ${
                          form.cpuDifficulty === diff
                            ? 'border-emerald-400 bg-emerald-400/15 text-emerald-200'
                            : inactivePillClass
                        }`}
                      >
                        {diff}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="cfg-cpu-name" className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    CPU Bot Name
                  </label>
                  <input
                    id="cfg-cpu-name"
                    type="text"
                    maxLength={30}
                    value={form.cpuTrainerName}
                    onChange={(e) => update({ cpuTrainerName: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-[#111827] border border-slate-800 text-xs text-slate-100"
                  />
                  <div className="text-[10px] text-slate-500">
                    Uses dedicated `is_cpu` database logic (never creates fake human accounts; 1 CPU bot max per room).
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* SECTION 4: Match Rounds & Timers */}
          <section className="p-4 sm:p-5 space-y-4">
            <h2 className="font-display text-xs font-bold uppercase tracking-widest text-amber-300 flex items-center gap-2">
              <Timer className="w-3.5 h-3.5" />
              4. Match Rounds & Timers
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Battle Series
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {BATTLE_SERIES_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => update({ battleRounds: opt.value })}
                      className={`rounded-xl border py-2 px-2 text-xs font-bold cursor-pointer ${
                        form.battleRounds === opt.value ? activePillClass : inactivePillClass
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  <span>Battle Round Timer</span>
                  <span className="text-[10px] font-normal text-sky-300">HUD Timer</span>
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {ROUND_TIMER_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => update({ battleRoundTimerSeconds: opt.value })}
                      className={`rounded-xl border py-2 px-1 text-[11px] font-bold cursor-pointer ${
                        form.battleRoundTimerSeconds === opt.value
                          ? activePillClass
                          : inactivePillClass
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Draft Turn Timer (Server Enforced)
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {DRAFT_TURN_TIMER_OPTIONS.map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => update({ draftTurnDurationSeconds: sec })}
                      className={`rounded-xl border py-2 text-xs font-bold font-mono-num cursor-pointer ${
                        form.draftTurnDurationSeconds === sec ? activePillClass : inactivePillClass
                      }`}
                    >
                      {sec}s
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  <span>Skips / Passes per Player</span>
                  <span className="font-mono-num text-amber-300">
                    {form.allowPass ? `${form.maxPassesPerPlayer} skips` : 'Disabled'}
                  </span>
                </div>
                <div className="flex items-center gap-3 pt-1">
                  <input
                    type="range"
                    min={0}
                    max={10}
                    value={form.allowPass ? form.maxPassesPerPlayer : 0}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      update({ allowPass: val > 0, maxPassesPerPlayer: val });
                    }}
                    className="flex-1 accent-amber-400 cursor-pointer"
                  />
                  <select
                    value={form.timeoutBehavior}
                    onChange={(e) => update({ timeoutBehavior: e.target.value })}
                    className="px-2.5 py-1.5 rounded-lg bg-[#0B0F17] border border-slate-800 text-[11px] text-slate-200"
                  >
                    <option value="auto_place">Timeout: Auto-Place</option>
                    <option value="auto_pass">Timeout: Auto-Skip</option>
                  </select>
                </div>
              </div>

              {form.gameMode === 'draft' && (
                <div className="space-y-2 md:col-span-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Draft Turn Order
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { value: 'alternating', label: 'Alternating (1-2-1-2)' },
                      { value: 'snake', label: 'Snake (1-2-2-1)' },
                    ].map((ord) => (
                      <button
                        key={ord.value}
                        type="button"
                        onClick={() => update({ draftOrder: ord.value })}
                        className={`rounded-xl border py-2 text-xs font-bold cursor-pointer ${
                          form.draftOrder === ord.value ? activePillClass : inactivePillClass
                        }`}
                      >
                        {ord.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* SECTION 5: Pokémon Selection Pool */}
          <section className="p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-xs font-bold uppercase tracking-widest text-amber-300 flex items-center gap-2">
                <Filter className="w-3.5 h-3.5" />
                5. Pokémon Selection Pool
              </h2>
              <div className="rounded-lg bg-[#0B0F17] border border-slate-800 px-3 py-1 text-xs font-mono-num">
                Pool:{' '}
                <strong className="text-emerald-300">
                  {poolEstimate.loading
                    ? '...'
                    : poolEstimate.totalCount !== null
                      ? poolEstimate.totalCount
                      : 'DB offline'}
                </strong>{' '}
                {poolEstimate.totalCount !== null && (
                  <span className="text-slate-500">(min {requiredPool} needed)</span>
                )}
              </div>
            </div>

            {/* Categories */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Categories
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {SELECTION_CATEGORIES.map((cat) => {
                  const selected = form.filterCategories.includes(cat.value);
                  return (
                    <button
                      key={cat.value}
                      type="button"
                      onClick={() => toggleCategory(cat.value)}
                      className={`rounded-xl border px-3 py-2 text-left text-xs font-semibold cursor-pointer ${
                        selected ? activePillClass : inactivePillClass
                      }`}
                    >
                      {cat.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 18 Pokémon Types */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Types ({form.filterTypes.length === 0 ? 'All 18' : `${form.filterTypes.length} selected`})
                </span>
                <div className="flex items-center gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={() =>
                      update({ typeMatchMode: form.typeMatchMode === 'any' ? 'all' : 'any' })
                    }
                    className="text-sky-300 hover:underline cursor-pointer"
                  >
                    Match: {form.typeMatchMode === 'all' ? 'ALL selected' : 'ANY selected'}
                  </button>
                  {form.filterTypes.length > 0 && (
                    <button
                      type="button"
                      onClick={() => update({ filterTypes: [] })}
                      className="text-slate-400 hover:text-slate-200 cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {ALL_TYPES.map((t) => {
                  const st = TYPE_STYLES[t];
                  const selected = form.filterTypes.includes(t);
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => toggleType(t)}
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold capitalize cursor-pointer transition-all ${
                        selected
                          ? 'border-amber-400 ring-1 ring-amber-400/40 ' + st.bg + ' ' + st.text
                          : 'border-slate-800 bg-[#0B0F17] text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {st.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Generations & Power Threshold */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  <span>Generations</span>
                  <button
                    type="button"
                    onClick={() => update({ filterGenerations: [] })}
                    className="text-sky-300 hover:underline font-normal cursor-pointer"
                  >
                    All Gens
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {GENERATION_OPTIONS.map((g) => {
                    const active = form.filterGenerations.includes(g.id);
                    return (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => toggleGeneration(g.id)}
                        className={`px-2 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                          active ? activePillClass : inactivePillClass
                        }`}
                      >
                        Gen {g.id}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Minimum Power Threshold (BST)
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {POWER_PRESETS.map((p) => {
                    const active = !customBstMode && String(form.powerMinBst) === String(p.minBst);
                    return (
                      <button
                        key={p.value}
                        type="button"
                        onClick={() => {
                          setCustomBstMode(false);
                          update({ powerMinBst: p.minBst });
                        }}
                        className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                          active ? activePillClass : inactivePillClass
                        }`}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setCustomBstMode((prev) => !prev)}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                      customBstMode ? activePillClass : inactivePillClass
                    }`}
                  >
                    Custom Min BST
                  </button>
                  {customBstMode && (
                    <input
                      type="number"
                      min={0}
                      max={1500}
                      value={form.powerMinBst}
                      onChange={(e) => update({ powerMinBst: e.target.value })}
                      placeholder="e.g. 520"
                      className="w-28 px-2.5 py-1 rounded-lg bg-[#0B0F17] border border-slate-800 text-xs font-mono-num text-amber-200"
                    />
                  )}
                </div>
              </div>
            </div>
          </section>

          {/* SECTION 6: Abilities & Battle Rules */}
          <section className="p-4 sm:p-5 space-y-4">
            <h2 className="font-display text-xs font-bold uppercase tracking-widest text-amber-300 flex items-center gap-2">
              <Shield className="w-3.5 h-3.5" />
              6. Abilities & Battle Rules
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {BATTLE_MODE_OPTIONS.map((bm) => (
                <button
                  key={bm.value}
                  type="button"
                  onClick={() => update({ battleMode: bm.value })}
                  className={`rounded-xl border p-3 text-left transition-all cursor-pointer ${
                    form.battleMode === bm.value ? activePillClass : inactivePillClass
                  }`}
                >
                  <div className="text-xs font-bold">{bm.label}</div>
                  <div className="text-[11px] opacity-80 mt-0.5">{bm.description}</div>
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {[
                { key: 'abilitiesEnabled', label: 'Abilities', fullOnly: true },
                { key: 'enableTypeEffectiveness', label: 'Type Effectiveness', fullOnly: false },
                { key: 'enableStab', label: 'STAB Bonus (1.5×)', fullOnly: false },
                { key: 'enableStatusEffects', label: 'Status Effects', fullOnly: true },
                { key: 'enableWeather', label: 'Weather Effects', fullOnly: true },
                { key: 'enableStatStages', label: 'Stat Boosts & Drops', fullOnly: true },
              ].map((feat) => {
                const lockedSimplified = feat.fullOnly && form.battleMode === 'simplified';
                const checked = !lockedSimplified && Boolean(form[feat.key]);
                return (
                  <button
                    key={feat.key}
                    type="button"
                    disabled={lockedSimplified}
                    onClick={() => update({ [feat.key]: !form[feat.key] })}
                    className={`rounded-xl border px-3 py-2 text-left text-xs font-semibold transition-all ${
                      lockedSimplified
                        ? 'border-slate-800/70 bg-[#0B0F17]/40 text-slate-600 cursor-not-allowed'
                        : checked
                          ? 'border-emerald-400/60 bg-emerald-500/15 text-emerald-200 cursor-pointer'
                          : 'border-slate-800 bg-[#0B0F17] text-slate-400 cursor-pointer'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span>{feat.label}</span>
                      <span className="text-[10px] font-bold uppercase">
                        {lockedSimplified ? 'Off' : checked ? 'On' : 'Off'}
                      </span>
                    </div>
                  </button>
                );
              })}

              {/* Honest Unavailable Features */}
              <div
                aria-disabled="true"
                className="rounded-xl border border-slate-800/60 bg-[#0B0F17]/40 px-3 py-2 text-xs text-slate-500 cursor-not-allowed"
              >
                <div className="font-semibold">Held Items</div>
                <div className="text-[10px]">Not enabled in this ruleset</div>
              </div>
              <div
                aria-disabled="true"
                className="rounded-xl border border-slate-800/60 bg-[#0B0F17]/40 px-3 py-2 text-xs text-slate-500 cursor-not-allowed"
              >
                <div className="font-semibold">Mega Stone Transform</div>
                <div className="text-[10px]">Select in Pool Above</div>
              </div>
            </div>
          </section>

          {/* SECTION 7: Pokémon Auction Configuration */}
          <section className="p-4 sm:p-5 space-y-4">
            <h2 className="font-display text-xs font-bold uppercase tracking-widest text-amber-300 flex items-center gap-2">
              <Coins className="w-3.5 h-3.5" />
              7. Auction Configuration
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="cfg-wallet" className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Starting Trainer Wallet
                </label>
                <div className="flex items-center gap-1.5">
                  {[50, 100, 150, 200].map((pts) => (
                    <button
                      key={pts}
                      type="button"
                      onClick={() => update({ startingBudget: pts })}
                      className={`px-2 py-1.5 rounded-lg border text-[11px] font-mono-num font-bold cursor-pointer ${
                        form.startingBudget === pts ? activePillClass : inactivePillClass
                      }`}
                    >
                      {pts}
                    </button>
                  ))}
                  <input
                    id="cfg-wallet"
                    type="number"
                    min={10}
                    max={10000}
                    value={form.startingBudget}
                    onChange={(e) => update({ startingBudget: Number(e.target.value) })}
                    className="w-20 px-2 py-1.5 rounded-lg bg-[#0B0F17] border border-slate-800 text-xs font-mono-num text-amber-200"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="cfg-min-bid" className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Min Starting Bid / Increment
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    id="cfg-min-bid"
                    type="number"
                    min={1}
                    max={1000}
                    value={form.minStartingBid}
                    onChange={(e) => update({ minStartingBid: Number(e.target.value) })}
                    className="px-2.5 py-1.5 rounded-lg bg-[#0B0F17] border border-slate-800 text-xs font-mono-num text-slate-100"
                    title="Minimum starting bid"
                  />
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={form.minBidIncrement}
                    onChange={(e) => update({ minBidIncrement: Number(e.target.value) })}
                    className="px-2.5 py-1.5 rounded-lg bg-[#0B0F17] border border-slate-800 text-xs font-mono-num text-slate-100"
                    title="Minimum bid increment"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Max Pokémon & Integrity
                </div>
                <div className="rounded-lg bg-[#0B0F17] border border-slate-800 px-3 py-1.5 text-[11px] text-slate-300 flex items-center justify-between">
                  <span>Max {form.teamSize} · Random Reveal On</span>
                  <span className="text-emerald-300 font-bold">No Dupes</span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Auction Timer
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {BID_TIMER_PRESETS.map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => update({ bidDurationSeconds: sec })}
                      className={`rounded-xl border py-1.5 text-xs font-bold font-mono-num cursor-pointer ${
                        form.bidDurationSeconds === sec ? activePillClass : inactivePillClass
                      }`}
                    >
                      {sec}s
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Late Bid Extension
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {LATE_EXTENSION_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => update({ lateBidExtensionSeconds: opt.value })}
                      className={`rounded-xl border py-1.5 text-xs font-bold cursor-pointer ${
                        form.lateBidExtensionSeconds === opt.value
                          ? activePillClass
                          : inactivePillClass
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* SECTION 8: Live Configuration Review Summary */}
          <section className="p-4 sm:p-5 bg-[#0B0F17]/75 space-y-3">
            <h2 className="font-display text-xs font-bold uppercase tracking-widest text-sky-300 flex items-center gap-2">
              <Sliders className="w-3.5 h-3.5" />
              Configuration Summary
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-[11px]">
              <div className="rounded-xl bg-[#111827] border border-slate-800 p-2.5">
                <span className="text-slate-500 block">Room & Mode</span>
                <strong className="text-slate-100 truncate block">
                  {form.roomName.trim() || 'Auto-Named'} · {form.gameMode === 'auction' ? 'Auction' : 'PokéDraft'}
                </strong>
              </div>
              <div className="rounded-xl bg-[#111827] border border-slate-800 p-2.5">
                <span className="text-slate-500 block">Players & CPU</span>
                <strong className="text-slate-100">
                  {form.isCpuMatch
                    ? `1 Human + 1 CPU (${form.cpuDifficulty})`
                    : `${effectivePlayers} Humans (${form.formatChoice})`}
                </strong>
              </div>
              <div className="rounded-xl bg-[#111827] border border-slate-800 p-2.5">
                <span className="text-slate-500 block">Roster & Series</span>
                <strong className="text-slate-100 font-mono-num">
                  {effectiveTeamSize} Pokémon · Best of {form.battleRounds}
                </strong>
              </div>
              <div className="rounded-xl bg-[#111827] border border-slate-800 p-2.5">
                <span className="text-slate-500 block">Battle Rules & Wallet</span>
                <strong className="text-amber-300 font-mono-num">
                  {form.battleMode === 'simplified'
                    ? 'Simplified'
                    : form.abilitiesEnabled
                      ? 'Full + Abilities'
                      : 'No Abilities'}{' '}
                  · {form.startingBudget} pts
                </strong>
              </div>
            </div>

            {submitError && (
              <div
                role="alert"
                className="rounded-xl bg-rose-500/15 border border-rose-500/40 p-3 flex items-center gap-2 text-xs text-rose-200"
              >
                <AlertTriangle className="w-4 h-4 shrink-0 text-rose-300" />
                <span>{submitError}</span>
              </div>
            )}
          </section>
        </form>

        {/* Quick Resume Active Rooms (Strict Active Filter) */}
        {activeRooms.length > 0 && (
          <section className="rounded-2xl bg-[#111827]/90 border border-slate-800 p-4 space-y-2.5">
            <h2 className="font-display text-xs font-bold uppercase tracking-wider text-slate-400">
              Active Rooms ({activeRooms.length})
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {activeRooms.slice(0, 4).map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => onNavigate(r.game_mode === 'auction' ? 'lobby' : 'matchup', r.id)}
                  className="rounded-xl bg-[#0B0F17] border border-slate-800 hover:border-amber-400/50 p-3 flex items-center justify-between gap-2 text-left cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-100 truncate">{r.room_name}</div>
                    <div className="text-[11px] font-mono-num text-amber-300">{r.invite_code}</div>
                  </div>
                  <span className="text-[11px] font-semibold text-sky-300">Resume →</span>
                </button>
              ))}
            </div>
          </section>
        )}
      </div>

      {/* Sticky Bottom Action Bar (in-flow sticky on mobile so it never overlaps cards) */}
      <div className="sticky bottom-[var(--mobile-sticky-bottom,0px)] md:fixed md:bottom-0 inset-x-0 z-30 border-t border-white/10 bg-[#0b0f19]/95 backdrop-blur-md mt-4">
        {submitError && (
          <div className="max-w-4xl mx-auto px-4 sm:px-6 pt-2.5">
            <div
              role="alert"
              className="rounded-xl bg-rose-500/20 border border-rose-500/50 px-3 py-2 flex items-center gap-2 text-xs text-rose-200"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 text-rose-300" />
              <span className="flex-1">{submitError}</span>
            </div>
          </div>
        )}
        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate('home')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-xs font-semibold text-slate-300 hover:text-slate-100 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-xs font-semibold text-slate-300 hover:text-amber-300 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Settings
            </button>
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={handleSubmit}
            className="flex-1 sm:flex-none min-w-[210px] inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-display font-black text-sm uppercase tracking-wider shadow-lg disabled:opacity-50 cursor-pointer"
          >
            {submitting ? 'Creating Room...' : 'Create Room'}
            <Play className="w-4 h-4 fill-current" />
          </button>
        </div>
      </div>
    </div>
  );
}
