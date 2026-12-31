import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Clock,
  Coins,
  Gavel,
  Lock,
  RotateCcw,
  Save,
  ShieldAlert,
  Swords,
  Users,
} from 'lucide-react';
import ArenaHeroBackdrop from '../components/ArenaHeroBackdrop.jsx';
import MatchFlowHeader from '../components/MatchFlowHeader.jsx';
import PokemonSelectionRulesPanel from '../components/PokemonSelectionRulesPanel.jsx';
import { useAuth } from '../hooks/useAuth.jsx';
import { useMatchSetup } from '../hooks/useMatchSetup.js';
import {
  BID_TIMER_PRESETS,
  DEFAULT_MATCH_CONFIG,
  MATCH_FORMATS,
  TIMEOUT_BEHAVIORS,
  calculateRequiredDraftPool,
  validateMatchConfig,
} from '../utils/matchConfig.js';
import { DEFAULT_SELECTION_FILTERS } from '../utils/pokemonSelectionFilters.js';

export default function MatchSetupPage({ roomId, onNavigate }) {
  const { user } = useAuth();
  const setup = useMatchSetup(roomId, user?.id);

  const [draft, setDraft] = useState(DEFAULT_MATCH_CONFIG);
  const [filterDraft, setFilterDraft] = useState(DEFAULT_SELECTION_FILTERS);
  const [filterValidation, setFilterValidation] = useState({ valid: true, errors: [], totalCount: null });
  const [roomNameDraft, setRoomNameDraft] = useState('');
  const [customDuration, setCustomDuration] = useState(false);
  const [saveNotice, setSaveNotice] = useState(null);

  useEffect(() => {
    setDraft(setup.matchConfig);
    setFilterDraft(setup.selectionFilters);
    setCustomDuration(
      !BID_TIMER_PRESETS.includes(Number(setup.matchConfig.bid_duration_seconds))
    );
  }, [setup.matchConfig, setup.selectionFilters]);

  const handleFilterValidationChange = useCallback((nextVal) => {
    setFilterValidation(nextVal);
  }, []);

  useEffect(() => {
    if (setup.room?.room_name) {
      setRoomNameDraft(setup.room.room_name);
    }
  }, [setup.room?.room_name]);

  const validation = useMemo(
    () => validateMatchConfig(draft, setup.activeMembers.length),
    [draft, setup.activeMembers.length]
  );

  if (!roomId) {
    return (
      <div className="max-w-lg mx-auto px-4 sm:px-6 py-12 text-center">
        <div className="pl-glass-card p-8 space-y-4">
          <h1 className="font-display text-xl font-bold text-slate-100">
            No Room Selected for Match Setup
          </h1>
          <button
            type="button"
            onClick={() => onNavigate('create-room')}
            className="px-4 py-2 rounded-xl bg-amber-400 text-slate-950 font-semibold text-xs cursor-pointer"
          >
            Create a Room
          </button>
        </div>
      </div>
    );
  }

  if (setup.loading) {
    return (
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-4">
        <div className="h-28 pl-glass-card animate-pulse" />
        <div className="h-96 pl-glass-card animate-pulse" />
      </div>
    );
  }

  if (setup.wasRemoved) {
    return (
      <div className="max-w-lg mx-auto px-4 sm:px-6 py-12 text-center">
        <div className="rounded-2xl bg-[#111827] border border-rose-500/35 p-8 space-y-4">
          <ShieldAlert className="w-10 h-10 text-rose-400 mx-auto" />
          <h1 className="font-display text-xl font-bold text-slate-100">
            Access Removed
          </h1>
          <p className="text-xs text-slate-400">
            You were removed from this room by the host.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="px-4 py-2 rounded-xl bg-amber-400 text-slate-950 font-semibold text-xs cursor-pointer"
          >
            Return to Game Home
          </button>
        </div>
      </div>
    );
  }

  if (!setup.room) {
    return (
      <div className="max-w-lg mx-auto px-4 sm:px-6 py-12 text-center">
        <div className="pl-glass-card p-8 space-y-4">
          <h1 className="font-display text-xl font-bold text-slate-100">
            Private Match Room Unavailable
          </h1>
          <p className="text-xs text-slate-400">
            {setup.error || 'Only active members of this private room may access match setup.'}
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

  const room = setup.room;
  const hostMember = setup.activeMembers.find((m) => m.player_id === room.host_id);
  const hostProfile = hostMember?.player_profiles || null;
  const isLocked = room.status !== 'waiting' || setup.matchConfig.setup_status === 'locked';
  const readOnly = !setup.isHost || isLocked;

  const updateField = (key, value) => {
    setSaveNotice(null);
    setDraft((prev) => {
      const next = { ...prev, [key]: value };
      if (key === 'max_players') {
        const numeric = Number(value);
        if (numeric > 2 && prev.match_format === '1v1_draft') {
          next.match_format = 'multi_player_draft';
        } else if (numeric === 2 && prev.match_format === 'multi_player_draft') {
          next.match_format = '1v1_draft';
        }
      }
      if (key === 'match_format' && value === '1v1_draft' && Number(prev.max_players) > 2) {
        next.max_players = 2;
      }
      return next;
    });
  };

  const handleReset = () => {
    setSaveNotice(null);
    setCustomDuration(false);
    setDraft({
      ...DEFAULT_MATCH_CONFIG,
      max_players: Math.max(2, setup.activeMembers.length),
      match_format: setup.activeMembers.length > 2 ? 'multi_player_draft' : '1v1_draft',
    });
    setFilterDraft({ ...DEFAULT_SELECTION_FILTERS });
  };

  const canSave = validation.valid && filterValidation.valid;

  const handleSave = async (proceedToMatchup = false) => {
    setSaveNotice(null);
    if (!canSave || readOnly || setup.actionLoading) return;
    try {
      const trimmedRoomName = roomNameDraft.trim();
      if (trimmedRoomName && trimmedRoomName !== room.room_name) {
        await setup.updateRoom({
          roomName: trimmedRoomName,
          maxPlayers: Number(draft.max_players),
        });
      }
      await setup.saveConfig(draft);
      await setup.saveFilters(filterDraft);
      await setup.saveDraftRules({
        draft_turn_duration_seconds: draft.draft_turn_duration_seconds,
        allow_pass: draft.allow_pass,
        max_passes_per_player: draft.allow_pass ? draft.max_passes_per_player : 0,
        timeout_behavior: draft.timeout_behavior,
      });
      setSaveNotice({
        type: 'success',
        text: 'Match setup, selection filters, and private turn draft rules saved and synced.',
      });
      if (proceedToMatchup) {
        onNavigate('matchup', room.id);
      }
    } catch (err) {
      setSaveNotice({
        type: 'error',
        text: err.message,
      });
    }
  };

  return (
    <div className="relative min-h-[calc(100dvh-7.5rem)] overflow-x-clip">
      <ArenaHeroBackdrop />

      <div className="relative z-10 max-w-5xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        <MatchFlowHeader
          room={room}
          activeMembers={setup.activeMembers}
          hostProfile={hostProfile}
          currentStep="setup"
          realtimeStatus={setup.realtimeStatus}
          onNavigate={onNavigate}
        />

        {/* Slide 3 Centered Match Configuration Card */}
        <section className="pl-glass-card p-5 sm:p-7 space-y-6 shadow-2xl">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-800">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-widest text-amber-300">
                Pre-Match Configuration
              </div>
              <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-50">
                Match Rules &amp; Auction Format
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                {isLocked
                  ? 'Settings are locked because the match has already started.'
                  : setup.isHost
                    ? 'Configure player count, team size, random selection format, and auction rules before entering the Trainer Matchup screen.'
                    : 'Viewing live host-configured match rules. Only the room host may modify these settings.'}
              </p>
            </div>

            {readOnly ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-xs font-semibold text-slate-300 shrink-0">
                <Lock className="w-3.5 h-3.5 text-amber-300" />
                {isLocked ? 'Configuration Locked' : 'Read-Only (Host Controlled)'}
              </span>
            ) : (
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-xs font-semibold text-slate-300 hover:text-amber-300 cursor-pointer shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Defaults
              </button>
            )}
          </div>

          {setup.error && (
            <div
              role="alert"
              className="rounded-xl bg-rose-500/15 border border-rose-500/40 p-3.5 text-xs text-rose-200"
            >
              {setup.error}
            </div>
          )}

          {/* Room Identity Field */}
          <div className="pl-glass-inset p-4 grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
            <label className="space-y-1.5 text-xs">
              <span className="font-bold uppercase tracking-wider text-slate-300 block">
                Room Name
              </span>
              <input
                type="text"
                disabled={readOnly}
                value={roomNameDraft}
                onChange={(e) => {
                  setSaveNotice(null);
                  setRoomNameDraft(e.target.value);
                }}
                className="w-full px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-700 text-sm text-slate-100 disabled:opacity-60"
              />
            </label>

            <div className="text-xs space-y-1">
              <div className="font-bold uppercase tracking-wider text-slate-300">
                Room Invitation Code
              </div>
              <div className="flex items-center gap-2">
                <span className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 font-mono-num text-sm font-bold tracking-widest text-amber-300">
                  {room.invite_code}
                </span>
                <span className="text-slate-400">
                  Share privately with challengers before starting.
                </span>
              </div>
            </div>
          </div>

          {/* Section 1: Game Format */}
          <div className="pl-glass-inset p-5 space-y-4">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-sky-300">
              <Users className="w-4 h-4" />
              1. Game Format
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <label className="space-y-1.5 text-xs">
                <span className="font-semibold text-slate-300 block">Player Count</span>
                <select
                  disabled={readOnly}
                  value={draft.max_players}
                  onChange={(e) => updateField('max_players', Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-slate-100 disabled:opacity-60"
                >
                  {[2, 3, 4, 5, 6, 7, 8].map((n) => (
                    <option key={n} value={n}>
                      {n === 2 ? '2 Players (1v1)' : `${n} Players`}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1.5 text-xs">
                <span className="font-semibold text-slate-300 block">Match Format</span>
                <select
                  disabled={readOnly}
                  value={draft.match_format}
                  onChange={(e) => updateField('match_format', e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-slate-100 disabled:opacity-60"
                >
                  {MATCH_FORMATS.map((fmt) => (
                    <option key={fmt.value} value={fmt.value}>
                      {fmt.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1.5 text-xs">
                <span className="font-semibold text-slate-300 block">
                  Team Size (Pokémon / Player)
                </span>
                <input
                  type="number"
                  min={1}
                  max={13}
                  disabled={readOnly}
                  value={draft.team_size}
                  onChange={(e) => updateField('team_size', Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 font-mono-num text-slate-100 disabled:opacity-60"
                />
              </label>

              <label className="space-y-1.5 text-xs">
                <span className="font-semibold text-slate-300 block">
                  Battle Rounds
                </span>
                <input
                  type="number"
                  min={1}
                  max={13}
                  disabled={readOnly}
                  value={draft.battle_rounds}
                  onChange={(e) => updateField('battle_rounds', Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 font-mono-num text-slate-100 disabled:opacity-60"
                />
              </label>
            </div>
          </div>

          {/* Section 2: Pokémon Selection Rules & Live Database Pool Preview */}
          <PokemonSelectionRulesPanel
            filters={filterDraft}
            onChangeFilters={(next) => {
              setSaveNotice(null);
              setFilterDraft(next);
            }}
            requiredSlots={calculateRequiredDraftPool({
              playerCount: Math.max(2, setup.activeMembers.length),
              teamSize: draft.team_size,
              allowPass: draft.allow_pass,
              maxPassesPerPlayer: draft.max_passes_per_player,
            })}
            readOnly={readOnly}
            onValidationChange={handleFilterValidationChange}
          />

          {/* Section 3: Standard Auction Configuration */}
          <div className="pl-glass-inset p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-300">
                <Gavel className="w-4 h-4" />
                3. Standard Auction Configuration
              </div>
              <span className="px-2.5 py-0.5 rounded-lg bg-amber-400/15 border border-amber-400/35 text-[11px] font-bold text-amber-200">
                Standard Mode
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <label className="space-y-1.5 text-xs">
                <span className="font-semibold text-slate-300 flex items-center gap-1.5">
                  <Coins className="w-3.5 h-3.5 text-amber-300" />
                  Starting Points / Budget
                </span>
                <input
                  type="number"
                  min={10}
                  max={10000}
                  disabled={readOnly}
                  value={draft.starting_budget}
                  onChange={(e) => updateField('starting_budget', Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 font-mono-num text-slate-100 disabled:opacity-60"
                />
              </label>

              <label className="space-y-1.5 text-xs">
                <span className="font-semibold text-slate-300 block">Minimum Starting Bid</span>
                <input
                  type="number"
                  min={1}
                  max={1000}
                  disabled={readOnly}
                  value={draft.min_starting_bid}
                  onChange={(e) => updateField('min_starting_bid', Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 font-mono-num text-slate-100 disabled:opacity-60"
                />
              </label>

              <label className="space-y-1.5 text-xs">
                <span className="font-semibold text-slate-300 block">Minimum Bid Increment</span>
                <input
                  type="number"
                  min={1}
                  max={500}
                  disabled={readOnly}
                  value={draft.min_bid_increment}
                  onChange={(e) => updateField('min_bid_increment', Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 font-mono-num text-slate-100 disabled:opacity-60"
                />
              </label>
            </div>

            {/* Bidding Duration Presets & Late-Bid Extension */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-2 border-t border-slate-800/80 items-end">
              <div className="lg:col-span-6 space-y-2">
                <div className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-sky-300" />
                  Bidding Duration (Seconds)
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {BID_TIMER_PRESETS.map((secs) => {
                    const active =
                      !customDuration && Number(draft.bid_duration_seconds) === secs;
                    return (
                      <button
                        key={secs}
                        type="button"
                        disabled={readOnly}
                        onClick={() => {
                          setCustomDuration(false);
                          updateField('bid_duration_seconds', secs);
                        }}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer disabled:opacity-60 ${
                          active
                            ? 'bg-sky-400 text-slate-950 border-sky-300'
                            : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500'
                        }`}
                      >
                        {secs}s
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    disabled={readOnly}
                    onClick={() => setCustomDuration(true)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer disabled:opacity-60 ${
                      customDuration
                        ? 'bg-sky-400 text-slate-950 border-sky-300'
                        : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500'
                    }`}
                  >
                    Custom
                  </button>
                </div>
                {customDuration && (
                  <div className="pt-1 flex items-center gap-2">
                    <input
                      type="number"
                      min={10}
                      max={300}
                      disabled={readOnly}
                      aria-label="Custom bidding duration seconds"
                      value={draft.bid_duration_seconds}
                      onChange={(e) =>
                        updateField('bid_duration_seconds', Number(e.target.value))
                      }
                      className="w-28 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 font-mono-num text-xs text-slate-100"
                    />
                    <span className="text-[11px] text-slate-400">10–300 seconds</span>
                  </div>
                )}
              </div>

              <label className="lg:col-span-3 space-y-1.5 text-xs">
                <span className="font-semibold text-slate-300 block">
                  Late-Bid Trigger Window (sec)
                </span>
                <input
                  type="number"
                  min={0}
                  max={60}
                  disabled={readOnly}
                  value={draft.late_bid_window_seconds}
                  onChange={(e) =>
                    updateField('late_bid_window_seconds', Number(e.target.value))
                  }
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 font-mono-num text-slate-100 disabled:opacity-60"
                />
              </label>

              <label className="lg:col-span-3 space-y-1.5 text-xs">
                <span className="font-semibold text-slate-300 block">
                  Extend Timer To (sec)
                </span>
                <input
                  type="number"
                  min={0}
                  max={60}
                  disabled={readOnly}
                  value={draft.late_bid_extension_seconds}
                  onChange={(e) =>
                    updateField('late_bid_extension_seconds', Number(e.target.value))
                  }
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 font-mono-num text-slate-100 disabled:opacity-60"
                />
              </label>
            </div>
          </div>

          {/* Section 4: Private Turn-Based Draft Rules */}
          <div className="pl-glass-inset p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-rose-300">
                <Swords className="w-4 h-4" />
                4. Private Turn-Based Draft Rules
              </div>
              <span className="px-2.5 py-0.5 rounded-lg bg-rose-500/15 border border-rose-500/35 text-[11px] font-bold text-rose-200">
                Alternating Host / Guest Turns
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
              <label className="space-y-1.5">
                <span className="font-semibold text-slate-300 block">
                  Draft Turn Duration (sec)
                </span>
                <input
                  type="number"
                  min={10}
                  max={300}
                  disabled={readOnly}
                  value={draft.draft_turn_duration_seconds}
                  onChange={(e) =>
                    updateField('draft_turn_duration_seconds', Number(e.target.value))
                  }
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 font-mono-num text-slate-100 disabled:opacity-60"
                />
              </label>

              <label className="space-y-1.5">
                <span className="font-semibold text-slate-300 block">
                  Allow Passing on Turn
                </span>
                <select
                  disabled={readOnly}
                  value={draft.allow_pass ? 'true' : 'false'}
                  onChange={(e) => updateField('allow_pass', e.target.value === 'true')}
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-slate-100 disabled:opacity-60"
                >
                  <option value="true">Enabled (Players Can Pass)</option>
                  <option value="false">Disabled (Must Place)</option>
                </select>
              </label>

              <label className="space-y-1.5">
                <span className="font-semibold text-slate-300 block">
                  Max Passes / Player
                </span>
                <input
                  type="number"
                  min={0}
                  max={20}
                  disabled={readOnly || !draft.allow_pass}
                  value={draft.allow_pass ? draft.max_passes_per_player : 0}
                  onChange={(e) =>
                    updateField('max_passes_per_player', Number(e.target.value))
                  }
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 font-mono-num text-slate-100 disabled:opacity-50"
                />
              </label>

              <label className="space-y-1.5">
                <span className="font-semibold text-slate-300 block">
                  Turn Timeout Behavior
                </span>
                <select
                  disabled={readOnly}
                  value={draft.timeout_behavior}
                  onChange={(e) => updateField('timeout_behavior', e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-slate-100 disabled:opacity-60"
                >
                  {TIMEOUT_BEHAVIORS.map((tb) => (
                    <option key={tb.value} value={tb.value}>
                      {tb.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          {/* Client-Side Validation Errors */}
          {!validation.valid && (
            <div className="rounded-xl bg-rose-500/10 border border-rose-500/35 p-3.5 space-y-1 text-xs text-rose-200">
              {validation.errors.map((err) => (
                <div key={err} className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-rose-300" />
                  <span>{err}</span>
                </div>
              ))}
            </div>
          )}

          {saveNotice && (
            <div
              className={`rounded-xl border p-3 text-xs flex items-center gap-2 ${
                saveNotice.type === 'success'
                  ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-200'
                  : 'bg-rose-500/10 border-rose-500/35 text-rose-200'
              }`}
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{saveNotice.text}</span>
            </div>
          )}

          {/* Footer Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800">
            <button
              type="button"
              onClick={() => onNavigate('lobby', room.id)}
              className="px-4 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-xs font-semibold text-slate-200 hover:border-slate-500 cursor-pointer"
            >
              View Room Lobby
            </button>

            <div className="flex flex-wrap items-center gap-3">
              {!readOnly && (
                <button
                  type="button"
                  disabled={!canSave || setup.actionLoading}
                  onClick={() => handleSave(false)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-xs font-bold text-slate-100 hover:border-amber-400/50 cursor-pointer disabled:opacity-45"
                >
                  <Save className="w-4 h-4 text-amber-300" />
                  {setup.actionLoading ? 'Saving...' : 'Save Match Setup'}
                </button>
              )}

              <button
                type="button"
                disabled={!readOnly && (!canSave || setup.actionLoading)}
                onClick={() =>
                  readOnly ? onNavigate('matchup', room.id) : handleSave(true)
                }
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-400 text-slate-950 font-extrabold text-xs uppercase tracking-wider hover:bg-amber-300 cursor-pointer disabled:opacity-45"
              >
                <Swords className="w-4 h-4" />
                {readOnly ? 'Open Trainer Matchup' : 'Save & Enter Trainer Matchup'}
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
