import { useMemo, useState } from 'react';
import {
  Bookmark,
  Check,
  Copy,
  DoorOpen,
  Globe,
  Loader2,
  Minus,
  Monitor,
  Play,
  Plus,
  Search,
  Sliders,
  Sparkles,
  Trash2,
  User,
  Users,
} from 'lucide-react';
import { ALL_TYPES, GENERATIONS } from '../../data/pokemonMeta.js';
import {
  ALL_SCALE_REGIONS,
  DEFAULT_SCALE_CONFIG,
  filterScalePool,
  mergeScaleConfig,
} from '../../scale/scaleEngine.js';
import {
  BUILTIN_SCALE_CHALLENGES,
  decodeScaleChallengeConfig,
  deleteLocalScalePreset,
  encodeScaleChallengeConfig,
  loadLocalScalePresets,
  saveLocalScalePreset,
} from '../../scale/scalePresets.js';
import PokemonImage from '../PokemonImage.jsx';

const MODE_TABS = [
  { key: 'solo', label: 'Solo Practice', icon: User, desc: 'Medium mystery challenge — instant start' },
  { key: 'one_device', label: '2-Player Pass & Play', icon: Monitor, desc: 'Shared screen with privacy curtain' },
  { key: 'create_room', label: 'Create Online Room', icon: Users, desc: 'Host private room & invite code' },
  { key: 'join_room', label: 'Join Invite Code', icon: DoorOpen, desc: 'Enter friend’s room code' },
  { key: 'matchmaking', label: 'Worldwide Match', icon: Globe, desc: 'Ranked random global challengers' },
];

const QUICK_POOL_PILLS = [
  {
    id: 'popular',
    label: 'Popular & Iconic (Medium)',
    recommended: true,
    patch: {
      presetCategory: 'popular',
      popularOnly: true,
      legendaryOnly: false,
      mythicalOnly: false,
      megaOnly: false,
      starterOnly: false,
      generations: [],
      regions: [],
      types: [],
    },
  },
  {
    id: 'all',
    label: 'All Pokémon',
    patch: {
      presetCategory: 'all',
      popularOnly: false,
      legendaryOnly: false,
      mythicalOnly: false,
      megaOnly: false,
      starterOnly: false,
      generations: [],
      regions: [],
      types: [],
    },
  },
  {
    id: 'gen1_3',
    label: 'Gen I–III Classics',
    patch: {
      presetCategory: 'all',
      popularOnly: false,
      legendaryOnly: false,
      mythicalOnly: false,
      megaOnly: false,
      starterOnly: false,
      generations: [1, 2, 3],
      regions: [],
      types: [],
    },
  },
  {
    id: 'gen4_6',
    label: 'Gen IV–VI',
    patch: {
      presetCategory: 'all',
      popularOnly: false,
      legendaryOnly: false,
      mythicalOnly: false,
      megaOnly: false,
      starterOnly: false,
      generations: [4, 5, 6],
      regions: [],
      types: [],
    },
  },
  {
    id: 'gen7_9',
    label: 'Gen VII–IX',
    patch: {
      presetCategory: 'all',
      popularOnly: false,
      legendaryOnly: false,
      mythicalOnly: false,
      megaOnly: false,
      starterOnly: false,
      generations: [7, 8, 9],
      regions: [],
      types: [],
    },
  },
  {
    id: 'legendary',
    label: 'Legendary & Mythical',
    patch: {
      presetCategory: 'legendary',
      popularOnly: false,
      legendaryOnly: true,
      mythicalOnly: false,
      megaOnly: false,
      starterOnly: false,
      generations: [],
      regions: [],
      types: [],
    },
  },
];

const DIFFICULTY_PILLS = [
  {
    id: 'easy',
    label: 'Casual',
    sub: '6 guesses • Starter silhouette + extra hints',
    maxAttempts: 6,
    timeLimitSeconds: 0,
  },
  {
    id: 'normal',
    label: 'Medium (Default)',
    sub: '5 guesses • Weight/Height/Type arrows + 2 clues',
    maxAttempts: 5,
    timeLimitSeconds: 0,
  },
  {
    id: 'hard',
    label: 'Master',
    sub: '4 guesses • 60s timer & minimal hints',
    maxAttempts: 4,
    timeLimitSeconds: 60,
  },
];

const GLASS_CARD =
  'rounded-2xl bg-[#0d1422]/60 backdrop-blur-md border border-white/15 shadow-[0_8px_32px_rgba(0,0,0,0.45)]';

export default function ScaleSetupFlow({
  catalogue = [],
  catalogueLoading = false,
  initialMode = 'solo',
  initialConfig = null,
  activeTrainer = null,
  onConfigChange = null,
  onStartLocalGame,
  onCreateOnlineRoom,
  onJoinOnlineRoom,
  onStartMatchmaking,
  onCancelMatchmaking,
  matchmakingState = { status: 'idle', error: null },
  onlineBusy = false,
  onlineError = null,
  soloStats = null,
}) {
  const [playMode, setPlayMode] = useState(initialMode);
  const [config, setConfig] = useState(() =>
    mergeScaleConfig(
      initialConfig || {
        ...DEFAULT_SCALE_CONFIG,
        rounds: 5,
        maxAttempts: 5,
        difficulty: 'normal',
        pool: { ...DEFAULT_SCALE_CONFIG.pool, presetCategory: 'popular', popularOnly: true },
      }
    )
  );
  const [activePoolPill, setActivePoolPill] = useState('popular');
  const [player1Name, setPlayer1Name] = useState(activeTrainer?.displayName || 'Player 1');
  const [player2Name, setPlayer2Name] = useState('Player 2');
  const [roomName, setRoomName] = useState('Pokémon Scale Arena');
  const [maxPlayers, setMaxPlayers] = useState(2);
  const [inviteCodeInput, setInviteCodeInput] = useState('');

  const [poolSearch, setPoolSearch] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [activeChallengeId, setActiveChallengeId] = useState('balanced-medium');
  const [presets, setPresets] = useState(() => loadLocalScalePresets());
  const [presetNameInput, setPresetNameInput] = useState('');
  const [shareCodeInput, setShareCodeInput] = useState('');
  const [copiedChallenge, setCopiedChallenge] = useState(false);
  const [presetNotice, setPresetNotice] = useState(null);

  const applyConfigUpdate = (updater, challengeId = null) => {
    setConfig((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      onConfigChange?.(next);
      return next;
    });
    setActiveChallengeId(challengeId);
  };

  const eligiblePool = useMemo(
    () => filterScalePool(catalogue, config),
    [catalogue, config]
  );

  const searchCandidates = useMemo(() => {
    const q = poolSearch.trim().toLowerCase();
    if (!q) return catalogue.slice(0, 12);
    return catalogue
      .filter((m) => m.displayName.toLowerCase().includes(q) || String(m.speciesId) === q.replace(/^#/, ''))
      .slice(0, 16);
  }, [catalogue, poolSearch]);

  const updatePool = (patch) => {
    applyConfigUpdate((prev) => ({ ...prev, pool: { ...prev.pool, ...patch } }));
  };

  const toggleArrayValue = (arr = [], val) =>
    arr.includes(val) ? arr.filter((x) => x !== val) : [...arr, val];

  const handleSelectPoolPill = (pill) => {
    setActivePoolPill(pill.id);
    updatePool(pill.patch);
  };

  const handleSelectDifficulty = (diff) => {
    applyConfigUpdate((c) => ({
      ...c,
      difficulty: diff.id,
      maxAttempts: diff.maxAttempts,
      timeLimitSeconds: diff.timeLimitSeconds,
    }));
  };

  const handleApplyPreset = (presetCfg, challengeId = null) => {
    setPresetNotice(null);
    const merged = mergeScaleConfig(presetCfg);
    applyConfigUpdate(merged, challengeId);
    if (merged.pool?.presetCategory === 'popular') setActivePoolPill('popular');
    else if (merged.pool?.legendaryOnly) setActivePoolPill('legendary');
    else if (merged.pool?.generations?.join(',') === '1,2,3') setActivePoolPill('gen1_3');
    else setActivePoolPill('all');
  };

  const handleSavePreset = () => {
    if (!presetNameInput.trim()) return;
    const next = saveLocalScalePreset({
      name: presetNameInput,
      description: `${config.rounds}R · ${eligiblePool.length} Pokémon pool`,
      config,
    });
    setPresets(next);
    setPresetNameInput('');
    setPresetNotice({ kind: 'ok', text: 'Preset saved to your browser.' });
  };

  const handleCopyChallengeCode = async () => {
    const token = encodeScaleChallengeConfig(config);
    if (!token) return;
    try {
      await navigator.clipboard?.writeText(token);
      setCopiedChallenge(true);
      setTimeout(() => setCopiedChallenge(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleImportChallengeCode = () => {
    const decoded = decodeScaleChallengeConfig(shareCodeInput.trim());
    if (decoded) {
      applyConfigUpdate(decoded);
      setShareCodeInput('');
      setPresetNotice({ kind: 'ok', text: 'Shared challenge rules imported.' });
    } else {
      setPresetNotice({ kind: 'err', text: 'Invalid or corrupted challenge share code.' });
    }
  };

  const canStart = eligiblePool.length > 0 && !catalogueLoading;

  return (
    <div className="space-y-4">
      {/* 5 Mode Selector Frosted-Glass Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {MODE_TABS.map(({ key, label, icon: Icon, desc }) => {
          const active = playMode === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => setPlayMode(key)}
              className={`rounded-2xl border p-3.5 text-left backdrop-blur-md transition-all cursor-pointer ${
                active
                  ? 'bg-emerald-500/20 border-emerald-400/85 shadow-[0_0_24px_rgba(16,185,129,0.24)]'
                  : 'bg-[#0d1422]/60 border-white/15 hover:border-white/35 hover:bg-[#141f35]/70'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <Icon className={`w-4 h-4 ${active ? 'text-amber-300' : 'text-slate-300'}`} />
                {active && (
                  <span
                    aria-hidden="true"
                    className="w-2.5 h-2.5 rounded-full bg-emerald-400 shadow-[0_0_10px_#34d399]"
                  />
                )}
              </div>
              <div className="font-display text-xs sm:text-sm font-black text-white mt-2">
                {label}
              </div>
              <div className="text-[11px] text-slate-300/85 mt-0.5 line-clamp-2">{desc}</div>
            </button>
          );
        })}
      </div>

      {/* JOIN BY CODE PANEL */}
      {playMode === 'join_room' && (
        <div className={`${GLASS_CARD} p-6 max-w-xl mx-auto space-y-4`}>
          <div className="space-y-1">
            <h2 className="font-display text-xl font-black text-white">Join Pokémon Scale Room</h2>
            <p className="text-xs text-slate-300">
              Enter a 6-character invite code shared by the host trainer.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              value={inviteCodeInput}
              onChange={(e) => setInviteCodeInput(e.target.value.toUpperCase())}
              placeholder="Enter invite code (e.g. AB12CD)"
              className="flex-1 px-4 py-3 rounded-xl bg-[#070d1a]/75 border border-white/15 font-mono-num text-sm uppercase tracking-widest text-amber-300 outline-none focus:border-emerald-400"
            />
            <button
              type="button"
              disabled={onlineBusy || !inviteCodeInput.trim()}
              onClick={() => onJoinOnlineRoom?.(inviteCodeInput.trim())}
              className="px-6 py-3 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-45 text-slate-950 font-black text-xs uppercase tracking-wider cursor-pointer"
            >
              {onlineBusy ? 'Joining...' : 'Join Room'}
            </button>
          </div>
          {onlineError && <div className="text-xs text-rose-300">{onlineError}</div>}
        </div>
      )}

      {/* WORLDWIDE MATCHMAKING PANEL */}
      {playMode === 'matchmaking' && (
        <div className={`${GLASS_CARD} p-6 max-w-2xl mx-auto space-y-4`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-xl font-black text-white">Worldwide Random Matchmaking</h2>
              <p className="text-xs text-slate-300">
                Queue against real global challengers with shared secret Pokémon rounds.
              </p>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/45 text-[10px] font-black uppercase text-emerald-300">
              Live Queue
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="space-y-1">
              <label className="font-bold text-slate-300">Match Format</label>
              <div className="grid grid-cols-2 gap-1.5">
                {[
                  { key: 'simultaneous', label: 'Simultaneous' },
                  { key: 'turn_based', label: 'Turn-Based' },
                ].map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setConfig((c) => ({ ...c, multiplayerFormat: opt.key }))}
                    className={`py-2 rounded-xl border font-bold cursor-pointer ${
                      config.multiplayerFormat === opt.key
                        ? 'bg-emerald-400 text-slate-950 border-emerald-300'
                        : 'bg-white/5 text-slate-200 border-white/15'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-1">
              <label className="font-bold text-slate-300">Pool &amp; Difficulty</label>
              <div className="px-3 py-2 rounded-xl bg-white/5 border border-white/15 text-slate-200">
                {config.rounds} Rounds · {config.difficulty.toUpperCase()} · {eligiblePool.length} Pokémon
              </div>
            </div>
          </div>

          {matchmakingState.status === 'searching' ? (
            <div className="rounded-xl bg-white/5 border border-cyan-400/45 p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-xs text-cyan-200 font-bold">
                <Loader2 className="w-4 h-4 animate-spin" />
                Searching worldwide opponents ({config.multiplayerFormat.replace('_', ' ')})...
              </div>
              <button
                type="button"
                onClick={() => onCancelMatchmaking?.()}
                className="px-4 py-2 rounded-xl bg-rose-500/20 border border-rose-400/50 text-rose-200 text-xs font-black uppercase cursor-pointer"
              >
                Cancel Queue
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={!canStart || onlineBusy}
              onClick={() => onStartMatchmaking?.(config)}
              className="w-full py-3.5 rounded-xl bg-gradient-to-r from-emerald-400 to-cyan-400 text-slate-950 font-black text-xs uppercase tracking-wider inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Globe className="w-4 h-4" />
              Find Random Opponent
            </button>
          )}
          {(matchmakingState.error || onlineError) && (
            <div className="text-xs text-rose-300">{matchmakingState.error || onlineError}</div>
          )}
        </div>
      )}

      {/* STREAMLINED 2-COLUMN GLASS LOBBY (SOLO / 2P PASS & PLAY / CREATE ROOM) */}
      {(playMode === 'solo' || playMode === 'one_device' || playMode === 'create_room') && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* LEFT (~65%): Clean Pool Pills, Difficulty Pills & Compact Rules */}
          <div className={`lg:col-span-8 ${GLASS_CARD} p-5 sm:p-6 space-y-5`}>
            {/* 1. Single-Row Quick Pool Pills */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-black uppercase tracking-[0.16em] text-emerald-300">
                  SELECT MYSTERY POOL
                </span>
                <span className="font-mono-num text-xs font-black text-amber-300">
                  {catalogueLoading ? 'Loading Pokédex...' : `${eligiblePool.length.toLocaleString()} Eligible Pokémon`}
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {QUICK_POOL_PILLS.map((pill) => {
                  const active = activePoolPill === pill.id;
                  return (
                    <button
                      key={pill.id}
                      type="button"
                      onClick={() => handleSelectPoolPill(pill)}
                      className={`px-3.5 py-2 rounded-xl border text-xs font-bold transition-all cursor-pointer inline-flex items-center gap-1.5 ${
                        active
                          ? 'bg-emerald-400/20 border-emerald-400/85 text-emerald-100 shadow-[0_0_16px_rgba(16,185,129,0.22)]'
                          : 'bg-white/5 border-white/15 text-slate-200 hover:border-white/35'
                      }`}
                    >
                      {active && <Check className="w-3.5 h-3.5 text-emerald-300" />}
                      <span>{pill.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 2. Three Clear Difficulty Choices */}
            <div className="space-y-2.5 pt-3 border-t border-white/10">
              <div className="text-[11px] font-black uppercase tracking-[0.16em] text-amber-300">
                DIFFICULTY &amp; CLUE LEVEL
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {DIFFICULTY_PILLS.map((diff) => {
                  const active = config.difficulty === diff.id;
                  return (
                    <button
                      key={diff.id}
                      type="button"
                      onClick={() => handleSelectDifficulty(diff)}
                      className={`rounded-xl border p-3 text-left transition-all cursor-pointer ${
                        active
                          ? 'bg-amber-400/18 border-amber-400/85 text-white shadow-[0_0_18px_rgba(251,191,36,0.2)]'
                          : 'bg-white/5 border-white/15 text-slate-200 hover:border-white/30'
                      }`}
                    >
                      <div className="font-display text-sm font-black text-white">{diff.label}</div>
                      <div className="text-[11px] text-slate-300/85 mt-0.5">{diff.sub}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 3. Compact Match Rules Row */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-white/10">
              <div className="rounded-xl bg-[#070d1a]/65 border border-white/12 p-3 flex items-center justify-between">
                <span className="text-[11px] font-black uppercase tracking-wider text-slate-300">
                  Rounds
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label="Decrease rounds"
                    onClick={() => applyConfigUpdate((c) => ({ ...c, rounds: Math.max(1, c.rounds - 1) }))}
                    className="w-7 h-7 rounded-lg bg-white/8 border border-white/15 text-white flex items-center justify-center cursor-pointer"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="font-mono-num text-base font-black text-white w-6 text-center">
                    {config.rounds}
                  </span>
                  <button
                    type="button"
                    aria-label="Increase rounds"
                    onClick={() => applyConfigUpdate((c) => ({ ...c, rounds: Math.min(15, c.rounds + 1) }))}
                    className="w-7 h-7 rounded-lg bg-white/8 border border-white/15 text-white flex items-center justify-center cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="rounded-xl bg-[#070d1a]/65 border border-white/12 p-3 flex items-center justify-between">
                <span className="text-[11px] font-black uppercase tracking-wider text-slate-300">
                  Guesses / Round
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label="Decrease attempts"
                    onClick={() => applyConfigUpdate((c) => ({ ...c, maxAttempts: Math.max(3, c.maxAttempts - 1) }))}
                    className="w-7 h-7 rounded-lg bg-white/8 border border-white/15 text-white flex items-center justify-center cursor-pointer"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="font-mono-num text-base font-black text-amber-300 w-6 text-center">
                    {config.maxAttempts}
                  </span>
                  <button
                    type="button"
                    aria-label="Increase attempts"
                    onClick={() => applyConfigUpdate((c) => ({ ...c, maxAttempts: Math.min(10, c.maxAttempts + 1) }))}
                    className="w-7 h-7 rounded-lg bg-white/8 border border-white/15 text-white flex items-center justify-center cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="rounded-xl bg-[#070d1a]/65 border border-white/12 p-3 flex items-center justify-between gap-2">
                <span className="text-[11px] font-black uppercase tracking-wider text-slate-300">
                  Timer
                </span>
                <select
                  aria-label="Guess timer"
                  value={config.timeLimitSeconds}
                  onChange={(e) => applyConfigUpdate((c) => ({ ...c, timeLimitSeconds: Number(e.target.value) }))}
                  className="px-2.5 py-1 rounded-lg bg-[#0d1422] border border-white/15 text-xs font-bold text-white outline-none cursor-pointer"
                >
                  <option value={0}>No Limit</option>
                  <option value={30}>30s / Round</option>
                  <option value={60}>60s / Round</option>
                  <option value={90}>90s / Round</option>
                </select>
              </div>
            </div>

            {/* 2-Player / Create Room Inputs */}
            {playMode === 'one_device' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-white/10">
                <div>
                  <label className="text-[10px] font-black uppercase text-sky-300">Player 1 Name</label>
                  <input
                    type="text"
                    value={player1Name}
                    onChange={(e) => setPlayer1Name(e.target.value)}
                    maxLength={24}
                    className="mt-1 w-full px-3 py-2 rounded-xl bg-[#070d1a]/75 border border-white/15 text-xs font-bold text-white"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-black uppercase text-rose-300">Player 2 Name</label>
                  <input
                    type="text"
                    value={player2Name}
                    onChange={(e) => setPlayer2Name(e.target.value)}
                    maxLength={24}
                    className="mt-1 w-full px-3 py-2 rounded-xl bg-[#070d1a]/75 border border-white/15 text-xs font-bold text-white"
                  />
                </div>
              </div>
            )}

            {playMode === 'create_room' && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-white/10">
                <div>
                  <label className="text-[10px] font-black uppercase text-slate-300">Room Name</label>
                  <input
                    type="text"
                    value={roomName}
                    onChange={(e) => setRoomName(e.target.value)}
                    maxLength={60}
                    className="mt-1 w-full px-3 py-2 rounded-xl bg-[#070d1a]/75 border border-white/15 text-xs font-bold text-white"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-black uppercase text-slate-300">Format</label>
                  <select
                    value={config.multiplayerFormat}
                    onChange={(e) => setConfig((c) => ({ ...c, multiplayerFormat: e.target.value }))}
                    className="mt-1 w-full px-3 py-2 rounded-xl bg-[#070d1a]/75 border border-white/15 text-xs font-bold text-white"
                  >
                    <option value="simultaneous">Simultaneous</option>
                    <option value="turn_based">Turn-Based</option>
                  </select>
                </div>
                <div>
                  <label className="text-[10px] font-black uppercase text-slate-300">Max Players</label>
                  <select
                    value={maxPlayers}
                    onChange={(e) => setMaxPlayers(Number(e.target.value))}
                    className="mt-1 w-full px-3 py-2 rounded-xl bg-[#070d1a]/75 border border-white/15 text-xs font-bold text-white"
                  >
                    {[2, 3, 4, 6].map((n) => (
                      <option key={n} value={n}>{n} Players</option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {/* Collapsible Optional Advanced Filters */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => setShowAdvanced((v) => !v)}
                className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/12 border border-white/15 text-xs font-bold text-cyan-200 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Sliders className="w-3.5 h-3.5" />
                {showAdvanced ? 'Hide Custom Type & Region Filters' : 'Optional: Custom Types, Regions & Weights'}
              </button>

              <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={!config.allowRepeats}
                  onChange={(e) => setConfig((c) => ({ ...c, allowRepeats: !e.target.checked }))}
                />
                No Repeat Species
              </label>
            </div>

            {showAdvanced && (
              <div className="rounded-2xl bg-[#070d1a]/70 border border-white/12 p-4 space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <div className="text-[10px] font-black uppercase text-slate-400">Generations</div>
                    <div className="flex flex-wrap gap-1">
                      {GENERATIONS.map((g) => {
                        const active = config.pool.generations.includes(g.id);
                        return (
                          <button
                            key={g.id}
                            type="button"
                            onClick={() => updatePool({ presetCategory: 'all', popularOnly: false, generations: toggleArrayValue(config.pool.generations, g.id) })}
                            className={`px-2 py-1 rounded-lg border text-[10px] font-bold cursor-pointer ${
                              active ? 'bg-cyan-400 text-slate-950 border-cyan-300' : 'bg-white/5 text-slate-300 border-white/15'
                            }`}
                          >
                            Gen {g.id}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <div className="text-[10px] font-black uppercase text-slate-400">Regions</div>
                    <div className="flex flex-wrap gap-1">
                      {ALL_SCALE_REGIONS.map((reg) => {
                        const active = config.pool.regions.includes(reg);
                        return (
                          <button
                            key={reg}
                            type="button"
                            onClick={() => updatePool({ presetCategory: 'all', popularOnly: false, regions: toggleArrayValue(config.pool.regions, reg) })}
                            className={`px-2 py-1 rounded-lg border text-[10px] font-bold cursor-pointer ${
                              active ? 'bg-amber-400 text-slate-950 border-amber-300' : 'bg-white/5 text-slate-300 border-white/15'
                            }`}
                          >
                            {reg}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-[10px] font-black uppercase text-slate-400">Types</div>
                  <div className="flex flex-wrap gap-1">
                    {ALL_TYPES.map((t) => {
                      const active = config.pool.types.includes(t);
                      return (
                        <button
                          key={t}
                          type="button"
                          onClick={() => updatePool({ presetCategory: 'all', popularOnly: false, types: toggleArrayValue(config.pool.types, t) })}
                          className={`px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase cursor-pointer ${
                            active ? 'bg-emerald-400 text-slate-950 border-emerald-300' : 'bg-white/5 text-slate-300 border-white/15'
                          }`}
                        >
                          {t}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2 pt-2 border-t border-white/10">
                  <div className="text-[10px] font-black uppercase text-amber-300">
                    Pin Custom Mystery Targets ({config.pool.includeIds.length} Included)
                  </div>
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={poolSearch}
                      onChange={(e) => setPoolSearch(e.target.value)}
                      placeholder="Search Pokémon to include or pin..."
                      className="w-full pl-9 pr-3 py-1.5 rounded-xl bg-white/5 border border-white/15 text-xs text-white"
                    />
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-36 overflow-y-auto">
                    {searchCandidates.map((mon) => (
                      <button
                        key={mon.id}
                        type="button"
                        onClick={() => updatePool({ includeIds: toggleArrayValue(config.pool.includeIds, mon.id) })}
                        className={`flex items-center gap-2 rounded-lg border px-2 py-1 text-xs cursor-pointer ${
                          config.pool.includeIds.includes(mon.id)
                            ? 'bg-emerald-500/20 border-emerald-400 text-white'
                            : 'bg-white/5 border-white/12 text-slate-300'
                        }`}
                      >
                        <PokemonImage
                          officialArtworkUrl={mon.artworkUrl}
                          frontSpriteUrl={mon.spriteUrl}
                          alt={mon.displayName}
                          className="w-6 h-6 shrink-0"
                        />
                        <span className="truncate">{mon.displayName}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {!catalogueLoading && eligiblePool.length === 0 && (
              <div className="rounded-xl bg-rose-500/15 border border-rose-400/50 px-4 py-3 text-xs text-rose-200 font-semibold">
                No Pokémon match your current pool filters. Select another pool preset to continue.
              </div>
            )}

            {onlineError && <div className="text-xs text-rose-300">{onlineError}</div>}

            {/* Primary CTA (preserves 'Start Mystery Challenge' for test suite) */}
            <button
              type="button"
              disabled={!canStart || onlineBusy}
              onClick={() => {
                if (playMode === 'solo') {
                  onStartLocalGame?.({
                    mode: 'solo',
                    config,
                    players: [{ id: activeTrainer?.id || 'solo', name: activeTrainer?.displayName || 'Trainer' }],
                  });
                } else if (playMode === 'one_device') {
                  onStartLocalGame?.({
                    mode: 'one_device',
                    config,
                    players: [
                      { id: 'local-p1', name: player1Name.trim() || 'Player 1' },
                      { id: 'local-p2', name: player2Name.trim() || 'Player 2' },
                    ],
                  });
                } else if (playMode === 'create_room') {
                  onCreateOnlineRoom?.({
                    roomName,
                    config,
                    multiplayerFormat: config.multiplayerFormat,
                    maxPlayers,
                  });
                }
              }}
              className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-emerald-400 via-teal-400 to-cyan-400 hover:brightness-105 disabled:opacity-45 text-slate-950 font-black text-sm uppercase tracking-wider inline-flex items-center justify-center gap-2 shadow-[0_0_28px_rgba(16,185,129,0.3)] cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              {playMode === 'create_room'
                ? onlineBusy
                  ? 'Creating Room...'
                  : 'Create Online Pokémon Scale Room'
                : playMode === 'one_device'
                  ? 'Start 2-Player Pass & Play'
                  : 'Start Mystery Challenge'}
            </button>
          </div>

          {/* RIGHT (~35%): 1-Click Quick Presets, Saved Presets & Progress */}
          <aside className="lg:col-span-4 space-y-4">
            <div className={`${GLASS_CARD} p-4 space-y-3`}>
              <div className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-amber-300">
                <Sparkles className="w-3.5 h-3.5" />
                1-Click Quick Presets
              </div>
              <div className="space-y-2">
                {BUILTIN_SCALE_CHALLENGES.map((ch) => {
                  const selected = activeChallengeId === ch.id;
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => handleApplyPreset(ch.config, ch.id)}
                      className={`w-full rounded-xl border p-3 text-left transition-all cursor-pointer ${
                        selected
                          ? 'bg-amber-400/15 border-amber-400/75 shadow-[0_0_18px_rgba(251,191,36,0.18)]'
                          : 'bg-[#070d1a]/60 hover:bg-white/10 border-white/12 hover:border-amber-400/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-extrabold text-white">{ch.name}</span>
                        <span className="px-2 py-0.5 rounded-full bg-amber-400/18 text-[9px] font-black uppercase text-amber-300">
                          {ch.badge}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-300/85 mt-1">{ch.description}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Saved & Shareable Presets */}
            <div className={`${GLASS_CARD} p-4 space-y-2.5`}>
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-cyan-300">
                  <Bookmark className="w-3.5 h-3.5" />
                  Saved &amp; Shareable Presets
                </span>
                <button
                  type="button"
                  onClick={handleCopyChallengeCode}
                  className="px-2 py-1 rounded-lg bg-white/8 border border-white/15 text-[10px] font-bold text-emerald-300 inline-flex items-center gap-1 cursor-pointer"
                >
                  {copiedChallenge ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  {copiedChallenge ? 'Copied!' : 'Copy Code'}
                </button>
              </div>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={presetNameInput}
                  onChange={(e) => setPresetNameInput(e.target.value)}
                  placeholder="Save rules as preset..."
                  className="flex-1 px-2.5 py-1.5 rounded-lg bg-[#070d1a]/75 border border-white/15 text-xs text-white"
                />
                <button
                  type="button"
                  disabled={!presetNameInput.trim()}
                  onClick={handleSavePreset}
                  className="px-3 py-1.5 rounded-lg bg-cyan-400 disabled:opacity-45 text-slate-950 text-xs font-black uppercase cursor-pointer"
                >
                  Save
                </button>
              </div>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={shareCodeInput}
                  onChange={(e) => setShareCodeInput(e.target.value)}
                  placeholder="Import code..."
                  className="flex-1 px-2.5 py-1.5 rounded-lg bg-[#070d1a]/75 border border-white/15 text-[11px] font-mono-num text-slate-200"
                />
                <button
                  type="button"
                  disabled={!shareCodeInput.trim()}
                  onClick={handleImportChallengeCode}
                  className="px-3 py-1.5 rounded-lg bg-white/10 border border-white/15 text-xs font-bold text-white cursor-pointer"
                >
                  Load
                </button>
              </div>
              {presetNotice && (
                <div className="text-[11px] font-semibold text-emerald-300">{presetNotice.text}</div>
              )}
              {presets.length > 0 && (
                <div className="space-y-1.5 max-h-28 overflow-y-auto">
                  {presets.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between gap-2 rounded-lg bg-[#070d1a]/65 border border-white/12 px-2.5 py-1.5 text-xs"
                    >
                      <button
                        type="button"
                        onClick={() => handleApplyPreset(p.config, null)}
                        className="text-left min-w-0 flex-1 cursor-pointer"
                      >
                        <div className="font-bold text-white truncate">{p.name}</div>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPresets(deleteLocalScalePreset(p.id))}
                        className="p-1 text-slate-400 hover:text-rose-400 cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {soloStats && (
              <div className={`${GLASS_CARD} p-4 space-y-2 text-xs`}>
                <div className="font-black uppercase tracking-wider text-slate-300 text-[10px]">
                  Your Scale Progress
                </div>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-xl bg-[#070d1a]/65 border border-white/12 p-2">
                    <div className="text-[9px] text-slate-400">Matches</div>
                    <div className="font-mono-num text-sm font-black text-white">{soloStats.matchesPlayed || 0}</div>
                  </div>
                  <div className="rounded-xl bg-[#070d1a]/65 border border-white/12 p-2">
                    <div className="text-[9px] text-slate-400">Solved</div>
                    <div className="font-mono-num text-sm font-black text-emerald-300">{soloStats.roundsWon || 0}</div>
                  </div>
                  <div className="rounded-xl bg-[#070d1a]/65 border border-white/12 p-2">
                    <div className="text-[9px] text-slate-400">Best Score</div>
                    <div className="font-mono-num text-sm font-black text-amber-300">{soloStats.highestScore || 0}</div>
                  </div>
                </div>
              </div>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
