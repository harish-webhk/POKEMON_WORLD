import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Bot,
  Filter,
  Loader2,
  Minus,
  Monitor,
  Play,
  Plus,
  Shuffle,
  Sparkles,
  Trophy,
  Users,
} from 'lucide-react';
import BackButton from '../BackButton.jsx';
import PrimaryActionDock from '../ui/PrimaryActionDock.tsx';
import PokemonPoolFilterModal from '../PokemonPoolFilterModal.jsx';
import DynamicTeamSizeSelector from './DynamicTeamSizeSelector.jsx';
import TeamRoleConfigPanel from './TeamRoleConfigPanel.jsx';
import {
  CPU_DIFFICULTIES,
  formatCpuTrainerName,
  normalizeCpuDifficulty,
} from '../../battle/cpuDecisionEngine.js';
import {
  fetchEligibleLocalPokemonIds,
  fetchSinglePokemonForLocalReveal,
  previewEligiblePokemonPool,
} from '../../services/randomSelectionService.js';
import { playSound } from '../../services/soundManager.js';
import { MAX_POKEDRAFT_TEAM_SIZE } from '../../utils/matchConfig.js';
import {
  getDefaultRolesForTeamSize,
  validateRoleConfiguration,
} from '../../utils/pokemonRoleRecommendations.js';
import {
  LOCAL_DRAFT_ORDER_OPTIONS,
  buildDefaultLocalPlayers,
  buildLocalCpuPlayers,
  calculateLocalRequiredPool,
  getLocalCompetitionFormatLabel,
  shuffleLocalPlayers,
} from '../../utils/localDraftEngine.js';
import {
  DEFAULT_SELECTION_FILTERS,
  SELECTION_CATEGORIES,
  validateSelectionFilters,
} from '../../utils/pokemonSelectionFilters.js';

function formatActiveFilterSummary(filters = DEFAULT_SELECTION_FILTERS) {
  const catMap = Object.fromEntries(SELECTION_CATEGORIES.map((c) => [c.value, c.label]));
  const cats = (filters.filter_categories || ['all']).map((c) => catMap[c] || c);
  const parts = [cats.join(', ')];
  if (filters.filter_types?.length) {
    parts.push(`Types: ${filters.filter_types.join(', ')}`);
  }
  if (filters.filter_generations?.length) {
    parts.push(`Gen ${filters.filter_generations.join(', ')}`);
  }
  if (filters.power_min_bst) {
    parts.push(`BST ≥ ${filters.power_min_bst}`);
  }
  return parts.join(' · ');
}

export default function LocalDraftSetupPanel({
  initialPlayerCount = 2,
  initialVsCpu = false,
  initialCpuDifficulty = 'normal',
  defaultPlayerOneName = '',
  savedSummary = null,
  onResumeSaved,
  onClearSaved,
  onStartDraft,
  onBack,
}) {
  const [vsCpu, setVsCpu] = useState(Boolean(initialVsCpu));
  const [cpuDifficulty, setCpuDifficulty] = useState(() => normalizeCpuDifficulty(initialCpuDifficulty));
  const [playerCount, setPlayerCount] = useState(
    initialVsCpu ? 2 : Math.max(2, Math.min(4, Number(initialPlayerCount) || 2))
  );
  const [players, setPlayers] = useState(() =>
    initialVsCpu
      ? buildLocalCpuPlayers(defaultPlayerOneName || 'Trainer_4821', initialCpuDifficulty)
      : buildDefaultLocalPlayers(
          initialPlayerCount,
          defaultPlayerOneName ? [defaultPlayerOneName] : []
        )
  );
  const [selectedRoles, setSelectedRoles] = useState(() =>
    getDefaultRolesForTeamSize(initialVsCpu ? 6 : 3)
  );
  const teamSize = selectedRoles.length;
  const hasActiveRoles = teamSize >= 1 && teamSize <= MAX_POKEDRAFT_TEAM_SIZE;
  const [draftOrder, setDraftOrder] = useState('alternating');
  const [maxPasses, setMaxPasses] = useState(5);
  const [filters, setFilters] = useState(DEFAULT_SELECTION_FILTERS);
  const [filterOpen, setFilterOpen] = useState(false);

  const [poolInfo, setPoolInfo] = useState({ totalCount: null, loading: true, error: null });
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState(null);

  const handleToggleOpponentMode = (nextVsCpu) => {
    playSound('select', { forceGesture: true });
    setVsCpu(nextVsCpu);
    const p1Name = players[0]?.name || defaultPlayerOneName || 'Trainer_4821';
    if (nextVsCpu) {
      setPlayerCount(2);
      setPlayers(buildLocalCpuPlayers(p1Name, cpuDifficulty));
    } else {
      setPlayers(buildDefaultLocalPlayers(playerCount, [p1Name]));
    }
  };

  const handleCpuDifficultyChange = (diff) => {
    const clean = normalizeCpuDifficulty(diff);
    playSound('select', { forceGesture: true });
    setCpuDifficulty(clean);
    if (vsCpu) {
      setPlayers((prev) =>
        prev.map((p) =>
          p.isCpu
            ? { ...p, name: formatCpuTrainerName(clean), cpuDifficulty: clean }
            : p
        )
      );
    }
  };

  // Preserve already-typed player names when switching between 2, 3, and 4 players
  const handlePlayerCountChange = (cnt) => {
    playSound('select', { forceGesture: true });
    setVsCpu(false);
    setPlayerCount(cnt);
    setPlayers((prev) => buildDefaultLocalPlayers(cnt, prev.map((p) => p.name)));
  };

  const handleRenamePlayer = (idx, nextName) => {
    setPlayers((prev) =>
      prev.map((p, i) => (i === idx ? { ...p, name: nextName } : p))
    );
  };

  const handleRandomizeOrder = () => {
    playSound('shuffle', { forceGesture: true });
    setPlayers((prev) => shuffleLocalPlayers(prev));
  };

  useEffect(() => {
    let cancelled = false;
    setPoolInfo((prev) => ({ ...prev, loading: true, error: null }));
    previewEligiblePokemonPool(filters, { limit: 12, offset: 0 })
      .then((res) => {
        if (!cancelled) {
          setPoolInfo({ totalCount: res.totalCount, loading: false, error: null });
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setPoolInfo({ totalCount: null, loading: false, error: err.message });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [filters]);

  const requiredPool = calculateLocalRequiredPool(playerCount, Math.max(1, teamSize));
  const poolValidation = useMemo(
    () => validateSelectionFilters(filters, requiredPool, poolInfo.totalCount ?? 0),
    [filters, requiredPool, poolInfo.totalCount]
  );

  const nameErrors = useMemo(
    () =>
      players
        .map((p, idx) => (!String(p.name || '').trim() ? `Player ${idx + 1} needs a display name.` : null))
        .filter(Boolean),
    [players]
  );

  const roleValidation = useMemo(
    () =>
      hasActiveRoles
        ? validateRoleConfiguration({ selectedRoles, teamSize })
        : { valid: false, errors: ['Select at least 1 role above to start the draft.'], selectedRoles: [] },
    [selectedRoles, teamSize, hasActiveRoles]
  );

  const canStart =
    !starting &&
    !poolInfo.loading &&
    poolInfo.totalCount !== null &&
    poolValidation.valid &&
    hasActiveRoles &&
    roleValidation.valid &&
    nameErrors.length === 0;

  const handleStart = async () => {
    if (!canStart) {
      playSound('warning', { forceGesture: true });
      return;
    }
    setStarting(true);
    setStartError(null);
    try {
      // Generate shuffled eligible ID deck and draw Turn 1's first mystery Pokémon
      const { totalCount, shuffledIds } = await fetchEligibleLocalPokemonIds(filters);
      if (totalCount < requiredPool || shuffledIds.length < requiredPool) {
        throw new Error(`Only ${totalCount} Pokémon match these filters (need at least ${requiredPool}).`);
      }
      const initialRevealPokemon = await fetchSinglePokemonForLocalReveal(shuffledIds[0]);

      playSound('battleStart', { forceGesture: true });
      onStartDraft({
        players,
        teamSize,
        selectedRoles: roleValidation.selectedRoles,
        draftOrder,
        allowPass: maxPasses > 0,
        maxPassesPerPlayer: maxPasses,
        filters,
        shuffledPoolIds: shuffledIds,
        eligibleTotalCount: totalCount,
        initialRevealPokemon,
        vsCpu,
        cpuDifficulty,
      });
    } catch (err) {
      playSound('error', { forceGesture: true });
      setStartError(err.message || 'Unable to start local draft.');
    } finally {
      setStarting(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <BackButton
          label="Back to PokéDraft"
          onClick={() => {
            playSound('navigate', { forceGesture: true });
            onBack();
          }}
        />

        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-400/15 border border-amber-400/40 text-[11px] font-black uppercase tracking-wider text-amber-300">
          <Monitor className="w-3.5 h-3.5" />
          One-Device Local Multiplayer
        </div>
      </div>

      {/* Saved Local Session Recovery Card */}
      {savedSummary && (
        <div className="rounded-2xl bg-gradient-to-r from-amber-400/15 via-[#111827] to-cyan-500/10 border border-amber-400/45 p-4 flex flex-wrap items-center justify-between gap-3 shadow-xl">
          <div className="space-y-0.5 text-xs">
            <div className="font-black uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" />
              Saved Local Game Found
            </div>
            <div className="text-slate-300">
              {savedSummary.players?.map((p) => p.name).join(' vs ')} ·{' '}
              {savedSummary.picksCount}/{savedSummary.totalPicks} Pokémon drafted (Phase:{' '}
              {savedSummary.phase})
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                playSound('confirm', { forceGesture: true });
                onResumeSaved();
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-400 text-slate-950 font-black text-xs uppercase hover:bg-amber-300 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" fill="currentColor" />
              Continue Local Game
            </button>
            <button
              type="button"
              onClick={() => {
                playSound('click', { forceGesture: true });
                onClearSaved();
              }}
              className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs font-semibold text-slate-300 hover:border-rose-400/60 hover:text-rose-200 cursor-pointer"
            >
              Discard Saved
            </button>
          </div>
        </div>
      )}

      {/* Main Setup Card */}
      <section className="rounded-3xl bg-[#10182B]/95 border border-slate-800/90 p-5 sm:p-7 space-y-6 shadow-2xl">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 className="font-display text-2xl sm:text-3xl font-black uppercase tracking-tight text-white">
              {vsCpu ? 'PokéDraft vs CPU Setup' : 'Local Multiplayer Setup'}
            </h1>
            <div className="inline-flex rounded-xl bg-[#090E1A] border border-slate-800 p-1 text-xs font-bold">
              <button
                type="button"
                onClick={() => handleToggleOpponentMode(true)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg cursor-pointer transition-colors ${
                  vsCpu
                    ? 'bg-emerald-400 text-slate-950 font-black'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Bot className="w-3.5 h-3.5" />
                vs CPU
              </button>
              <button
                type="button"
                onClick={() => handleToggleOpponentMode(false)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg cursor-pointer transition-colors ${
                  !vsCpu
                    ? 'bg-amber-400 text-slate-950 font-black'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                Pass &amp; Play Friends
              </button>
            </div>
          </div>
          <p className="text-xs sm:text-sm text-slate-400">
            {vsCpu
              ? 'Draft turn-by-turn against CPU and battle with real Pokédex stats, abilities, and moves — works immediately in Guest Mode.'
              : 'Configure players and draft rules for pass-and-play Pokémon drafting on one screen. No account required for guest players.'}
          </p>
        </div>

        {/* 1. CPU Difficulty OR Number of Players (2 / 3 / 4) */}
        {vsCpu ? (
          <div className="space-y-2">
            <label className="text-xs font-extrabold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
              <Bot className="w-4 h-4 text-emerald-300" />
              CPU Difficulty
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5" role="group" aria-label="CPU Difficulty">
              {CPU_DIFFICULTIES.map((diff) => {
                const active = cpuDifficulty === diff;
                return (
                  <button
                    key={diff}
                    type="button"
                    onClick={() => handleCpuDifficultyChange(diff)}
                    className={`py-2.5 px-3 rounded-xl border text-center uppercase text-xs font-black tracking-wider transition-all cursor-pointer ${
                      active
                        ? 'bg-emerald-400 text-slate-950 border-emerald-300 shadow-[0_0_20px_rgba(52,211,153,0.22)]'
                        : 'bg-[#090E1A] text-slate-300 border-slate-800 hover:border-slate-600'
                    }`}
                  >
                    {diff}
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
        <div className="space-y-2">
          <label className="text-xs font-extrabold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
            <Users className="w-4 h-4 text-amber-300" />
            Number of Players
          </label>
          <div className="grid grid-cols-3 gap-3" role="group" aria-label="Number of local players">
            {[2, 3, 4].map((cnt) => {
              const active = playerCount === cnt;
              return (
                <button
                  key={cnt}
                  type="button"
                  onClick={() => handlePlayerCountChange(cnt)}
                  className={`py-3 px-4 rounded-xl border text-center transition-all cursor-pointer ${
                    active
                      ? 'bg-amber-400 text-slate-950 border-amber-300 shadow-[0_0_20px_rgba(251,191,36,0.25)]'
                      : 'bg-[#090E1A] text-slate-300 border-slate-800 hover:border-slate-600'
                  }`}
                >
                  <div className="text-sm font-black">{cnt} Players</div>
                  <div className={`text-[10px] font-semibold ${active ? 'text-slate-900' : 'text-slate-500'}`}>
                    {cnt === 2 ? '1v1 Showdown' : `${cnt}-Player Round-Robin`}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
        )}

        {/* 2. Editable Player Names + Randomize Order */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-extrabold uppercase tracking-wider text-slate-300">
              Trainer Names & Turn Order
            </span>
            <button
              type="button"
              onClick={handleRandomizeOrder}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-cyan-500/15 border border-cyan-400/45 text-xs font-bold text-cyan-200 hover:bg-cyan-500/25 cursor-pointer"
            >
              <Shuffle className="w-3.5 h-3.5" />
              Randomize Player Order
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {players.map((player, idx) => (
              <div
                key={player.id}
                className={`rounded-xl bg-[#090E1A] border p-3 flex items-center gap-3 ${player.ringClass}`}
              >
                <span
                  className={`px-2 py-1 rounded-lg border text-[10px] font-mono-num font-black uppercase shrink-0 ${player.badgeClass}`}
                >
                  #{idx + 1}
                </span>
                <div className="flex-1 min-w-0">
                  <label
                    htmlFor={`local-player-name-${idx}`}
                    className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-0.5"
                  >
                    Player {idx + 1}
                  </label>
                  <input
                    id={`local-player-name-${idx}`}
                    type="text"
                    value={player.name}
                    maxLength={24}
                    onChange={(e) => handleRenamePlayer(idx, e.target.value)}
                    placeholder={player.defaultName}
                    className="w-full bg-transparent text-sm font-bold text-white placeholder:text-slate-600 focus:outline-none border-b border-slate-800 focus:border-amber-400 pb-0.5"
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* 2B. Team Role Configuration & Role Preview (13 Battle-Mechanic Roles) */}
        <TeamRoleConfigPanel
          selectedRoles={selectedRoles}
          playerCount={playerCount}
          defaultRoleCount={vsCpu ? 6 : 3}
          onChangeRoles={(nextRoles) => {
            playSound('select', { forceGesture: true });
            setSelectedRoles(nextRoles);
          }}
        />

        {/* 3. Draft Settings (Auto-Set Team Size Summary, Draft Order, Skips) */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2 border-t border-white/10">
          <div className="flex flex-col justify-center">
            <DynamicTeamSizeSelector
              teamSize={teamSize}
              activeRolesCount={teamSize}
              totalAvailableRoles={MAX_POKEDRAFT_TEAM_SIZE}
              playerCount={playerCount}
            />
          </div>

          <div className="space-y-3">
            <div className="space-y-2">
              <div className="text-xs font-extrabold uppercase tracking-wider text-slate-300">
                Draft Order
              </div>
              <div className="grid grid-cols-2 gap-2">
                {LOCAL_DRAFT_ORDER_OPTIONS.map((opt) => {
                  const active = draftOrder === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => {
                        playSound('select', { forceGesture: true });
                        setDraftOrder(opt.value);
                      }}
                      className={`p-2.5 rounded-xl text-left border transition-colors cursor-pointer ${
                        active
                          ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400/60'
                          : 'bg-[#090E1A] text-slate-300 border-slate-800 hover:border-slate-600'
                      }`}
                    >
                      <div className="text-xs font-extrabold">{opt.label}</div>
                      <div className="text-[10px] opacity-80 leading-tight mt-0.5">
                        {opt.value === 'snake' ? '1→N then N→1' : '1→N every round'}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-xl bg-[#090E1A] border border-slate-800 px-3.5 py-2.5">
              <div>
                <div className="text-xs font-extrabold uppercase tracking-wider text-slate-300">
                  Skips Per Player
                </div>
                <div className="text-[10px] text-slate-400">
                  Passes allowed to reroll a drawn Pokémon (0–10)
                </div>
              </div>
              <div className="inline-flex items-center gap-2">
                <button
                  type="button"
                  aria-label="Decrease skips per player"
                  disabled={maxPasses <= 0}
                  onClick={() => {
                    playSound('select', { forceGesture: true });
                    setMaxPasses((v) => Math.max(0, v - 1));
                  }}
                  className="w-7 h-7 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 flex items-center justify-center hover:border-amber-400/60 disabled:opacity-40 cursor-pointer"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="font-mono-num text-sm font-black text-amber-300 w-6 text-center">
                  {maxPasses}
                </span>
                <button
                  type="button"
                  aria-label="Increase skips per player"
                  disabled={maxPasses >= 10}
                  onClick={() => {
                    playSound('select', { forceGesture: true });
                    setMaxPasses((v) => Math.min(10, v + 1));
                  }}
                  className="w-7 h-7 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 flex items-center justify-center hover:border-amber-400/60 disabled:opacity-40 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* 4. Pokémon Pool & Filters + Competition Format Explanation */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-2xl bg-[#090E1A] border border-slate-800 p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold uppercase tracking-wider text-slate-200">
                Pokémon Pool & Filters
              </span>
              <span className="font-mono-num text-[11px] font-bold text-amber-300">
                {poolInfo.loading
                  ? 'Checking pool...'
                  : `${poolInfo.totalCount ?? 0} eligible (need ${requiredPool})`}
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              Active filter: <strong className="text-slate-200">{formatActiveFilterSummary(filters)}</strong>
            </p>
            <button
              type="button"
              onClick={() => {
                playSound('click', { forceGesture: true });
                setFilterOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs font-bold text-cyan-200 hover:border-cyan-400/60 cursor-pointer"
            >
              <Filter className="w-3.5 h-3.5 text-cyan-300" />
              Configure Pool & Filters
            </button>
          </div>

          <div className="rounded-2xl bg-[#090E1A] border border-slate-800 p-4 space-y-1.5">
            <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-amber-300">
              <Trophy className="w-3.5 h-3.5" />
              Competition Format
            </div>
            <p className="text-xs text-slate-200 font-semibold">
              {getLocalCompetitionFormatLabel(playerCount)}
            </p>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              {playerCount === 2
                ? 'Player 1 and Player 2 battle head-to-head with full Pokédex moves, abilities, types, and stats.'
                : `Every trainer faces every other trainer using the real Battle Simulator. Wins award 3 tournament points, ranked by Points, Wins, KO Differential, and Battle Score.`}
            </p>
          </div>
        </div>

        {(nameErrors.length > 0 ||
          !poolValidation.valid ||
          !roleValidation.valid ||
          poolInfo.error ||
          startError) && (
          <div
            role="alert"
            className="rounded-xl bg-rose-500/15 border border-rose-500/40 px-4 py-3 text-xs text-rose-200 space-y-1"
          >
            {nameErrors.map((msg) => (
              <div key={msg}>{msg}</div>
            ))}
            {roleValidation.errors?.map((msg) => (
              <div key={msg}>{msg}</div>
            ))}
            {poolValidation.errors?.map((msg) => (
              <div key={msg}>{msg}</div>
            ))}
            {poolInfo.error && <div>{poolInfo.error}</div>}
            {startError && <div>{startError}</div>}
          </div>
        )}

        <PrimaryActionDock
          dockTestId="local-draft-start-dock"
          testId="local-draft-start-btn"
          variant="amber"
          disabled={!canStart}
          loading={starting}
          loadingLabel="LOADING POKÉMON POOL..."
          label={
            vsCpu
              ? `START DRAFT VS ${formatCpuTrainerName(cpuDifficulty).toUpperCase()}`
              : `START ${playerCount}-PLAYER LOCAL DRAFT`
          }
          disabledLabel={
            !hasActiveRoles
              ? 'SELECT AT LEAST 1 ROLE TO START DRAFT'
              : 'RESOLVE SETUP ISSUES TO START DRAFT'
          }
          trailingIcon={<ArrowRight className="w-4 h-4" />}
          onClick={handleStart}
        />
      </section>

      <div className="h-24" aria-hidden="true" />

      <PokemonPoolFilterModal
        open={filterOpen}
        initialFilters={filters}
        requiredPool={requiredPool}
        onClose={() => setFilterOpen(false)}
        onSave={(nextFilters) => {
          playSound('confirm', { forceGesture: true });
          setFilters(nextFilters);
          setFilterOpen(false);
        }}
      />
    </div>
  );
}
