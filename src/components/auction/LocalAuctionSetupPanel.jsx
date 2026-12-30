import { useEffect, useMemo, useState } from 'react';
import {
  Coins,
  Filter,
  Gavel,
  Loader2,
  Monitor,
  Play,
  Shuffle,
  Sparkles,
  Trophy,
  Users,
} from 'lucide-react';
import BackButton from '../BackButton.jsx';
import PokemonPoolFilterModal from '../PokemonPoolFilterModal.jsx';
import {
  fetchEligibleLocalPokemonIds,
  fetchSinglePokemonForLocalReveal,
  previewEligiblePokemonPool,
} from '../../services/randomSelectionService.js';
import { playSound } from '../../services/soundManager.js';
import { AUCTION_POOL_PRESETS, formatCoins, loadAuctionHubPoolDraft } from '../../utils/auctionConfig.js';
import { getLocalCompetitionFormatLabel, shuffleLocalPlayers } from '../../utils/localDraftEngine.js';
import {
  DEFAULT_LOCAL_AUCTION_SETTINGS,
  LOCAL_AUCTION_INCREMENTS,
  LOCAL_AUCTION_MIN_BIDS,
  LOCAL_AUCTION_PLAYER_COUNTS,
  LOCAL_AUCTION_STARTING_COINS,
  LOCAL_AUCTION_TEAM_SIZES,
  LOCAL_AUCTION_TIMERS,
  buildDefaultLocalAuctionPlayers,
  calculateMinimumLocalAuctionPool,
  validateLocalAuctionSettings,
} from '../../utils/localAuctionEngine.js';
import {
  DEFAULT_SELECTION_FILTERS,
  SELECTION_CATEGORIES,
} from '../../utils/pokemonSelectionFilters.js';

function formatActiveFilterSummary(filters = DEFAULT_SELECTION_FILTERS) {
  const catMap = Object.fromEntries(SELECTION_CATEGORIES.map((c) => [c.value, c.label]));
  const cats = (filters.filter_categories || ['all']).map((c) => catMap[c] || c);
  const parts = [cats.join(', ')];
  if (filters.filter_types?.length) parts.push(`Types: ${filters.filter_types.join(', ')}`);
  if (filters.filter_generations?.length) parts.push(`Gen ${filters.filter_generations.join(', ')}`);
  if (filters.power_min_bst) parts.push(`BST ≥ ${filters.power_min_bst}`);
  return parts.join(' · ');
}

function PillOption({ active, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
        active
          ? 'bg-amber-400 text-slate-950 shadow-[0_0_16px_rgba(251,191,36,0.3)]'
          : 'bg-[#0B0F17] border border-slate-800 text-slate-300 hover:border-slate-600'
      }`}
    >
      {children}
    </button>
  );
}

export default function LocalAuctionSetupPanel({
  initialPlayerCount = 2,
  defaultPlayerOneName = '',
  savedSummary = null,
  onResumeSaved,
  onClearSaved,
  onStartAuction,
  onBack,
}) {
  const [playerCount, setPlayerCount] = useState(
    Math.max(2, Math.min(4, Number(initialPlayerCount) || 2))
  );
  const [players, setPlayers] = useState(() =>
    buildDefaultLocalAuctionPlayers(
      initialPlayerCount,
      defaultPlayerOneName ? [defaultPlayerOneName] : []
    )
  );
  const [settings, setSettings] = useState(() => {
    const pCount = Math.max(2, Math.min(4, Number(initialPlayerCount) || 2));
    const minLots = calculateMinimumLocalAuctionPool(pCount, DEFAULT_LOCAL_AUCTION_SETTINGS.teamSize);
    const hubDraft = loadAuctionHubPoolDraft();
    return {
      ...DEFAULT_LOCAL_AUCTION_SETTINGS,
      ...(hubDraft?.poolPresetKey ? { poolPresetKey: hubDraft.poolPresetKey } : {}),
      ...(hubDraft?.filters ? { filters: { ...DEFAULT_SELECTION_FILTERS, ...hubDraft.filters } } : {}),
      playerCount: pCount,
      auctionCount: Math.max(DEFAULT_LOCAL_AUCTION_SETTINGS.auctionCount, minLots + 2),
    };
  });
  const [filterOpen, setFilterOpen] = useState(false);
  const [poolInfo, setPoolInfo] = useState({ totalCount: null, loading: true, error: null });
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState(null);

  const handlePlayerCountChange = (count) => {
    playSound('click', { forceGesture: true });
    setPlayerCount(count);
    setPlayers((prev) =>
      buildDefaultLocalAuctionPlayers(
        count,
        prev.map((p) => p.name)
      )
    );
    setSettings((prev) => {
      const minLots = calculateMinimumLocalAuctionPool(count, prev.teamSize);
      return {
        ...prev,
        playerCount: count,
        auctionCount: Math.max(prev.auctionCount, minLots),
      };
    });
  };

  const handleTeamSizeChange = (nextTeamSize) => {
    const safe = Math.max(1, Math.min(15, Number(nextTeamSize) || 3));
    setSettings((prev) => {
      const minLots = calculateMinimumLocalAuctionPool(playerCount, safe);
      return {
        ...prev,
        teamSize: safe,
        auctionCount: Math.max(prev.auctionCount, minLots),
      };
    });
  };

  const handleSelectPreset = (preset) => {
    playSound('click', { forceGesture: true });
    setSettings((prev) => ({
      ...prev,
      poolPresetKey: preset.key,
      filters: {
        ...DEFAULT_SELECTION_FILTERS,
        ...(preset.filters || {}),
      },
    }));
  };

  useEffect(() => {
    let cancelled = false;
    setPoolInfo((prev) => ({ ...prev, loading: true, error: null }));
    previewEligiblePokemonPool(settings.filters, { limit: 1, offset: 0 })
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
  }, [settings.filters]);

  const minLotsRequired = calculateMinimumLocalAuctionPool(playerCount, settings.teamSize);
  const lotCountOptions = useMemo(() => {
    const raw = [
      minLotsRequired,
      Math.max(minLotsRequired + 2, 10),
      Math.max(minLotsRequired + 4, 15),
      Math.max(minLotsRequired + 8, 20),
    ];
    return Array.from(new Set(raw.filter((n) => n <= 60))).sort((a, b) => a - b);
  }, [minLotsRequired]);

  const validation = useMemo(
    () =>
      validateLocalAuctionSettings(
        { ...settings, playerCount },
        poolInfo.loading ? null : poolInfo.totalCount
      ),
    [settings, playerCount, poolInfo.loading, poolInfo.totalCount]
  );

  const nameErrors = useMemo(
    () =>
      players
        .map((p, idx) => (!String(p.name || '').trim() ? `Player ${idx + 1} needs a display name.` : null))
        .filter(Boolean),
    [players]
  );

  const canStart =
    !starting &&
    !poolInfo.loading &&
    poolInfo.totalCount !== null &&
    validation.valid &&
    nameErrors.length === 0;

  const handleStart = async () => {
    if (!canStart) {
      playSound('warning', { forceGesture: true });
      return;
    }
    setStarting(true);
    setStartError(null);
    try {
      const { totalCount, shuffledIds } = await fetchEligibleLocalPokemonIds(settings.filters);
      if (totalCount < settings.auctionCount || shuffledIds.length < settings.auctionCount) {
        throw new Error(
          `Only ${totalCount} Pokémon match these filters (need at least ${settings.auctionCount} lots).`
        );
      }
      const firstLotPokemon = await fetchSinglePokemonForLocalReveal(shuffledIds[0]);

      playSound('battleStart', { forceGesture: true });
      onStartAuction({
        players,
        startingBalance: settings.startingBalance,
        teamSize: settings.teamSize,
        auctionCount: settings.auctionCount,
        lotDurationSeconds: settings.lotDurationSeconds,
        minStartingBid: settings.minStartingBid,
        minBidIncrement: settings.minBidIncrement,
        hiddenStatMode: settings.hiddenStatMode,
        rebidTies: settings.rebidTies,
        poolPresetKey: settings.poolPresetKey,
        filters: settings.filters,
        shuffledPoolIds: shuffledIds,
        eligibleTotalCount: totalCount,
        initialLotPokemon: firstLotPokemon,
      });
    } catch (err) {
      playSound('error', { forceGesture: true });
      setStartError(err.message || 'Unable to start local PokéAuction.');
    } finally {
      setStarting(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <BackButton
          label="Back to PokéAuction"
          onClick={() => {
            playSound('navigate', { forceGesture: true });
            onBack();
          }}
        />

        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-400/15 border border-amber-400/40 text-[11px] font-black uppercase tracking-wider text-amber-300">
          <Monitor className="w-3.5 h-3.5" />
          One-Device PokéAuction
        </div>
      </div>

      {savedSummary && (
        <div className="rounded-2xl bg-gradient-to-r from-amber-400/15 via-[#111827] to-cyan-500/10 border border-amber-400/45 p-4 flex flex-wrap items-center justify-between gap-3 shadow-xl">
          <div className="space-y-0.5 text-xs">
            <div className="font-black uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" />
              Saved Local PokéAuction Found
            </div>
            <p className="text-slate-200">
              {savedSummary.players.map((p) => p.name).join(' vs ')} · Lot {savedSummary.lotNumber}/
              {savedSummary.auctionCount} ({savedSummary.acquiredCount} sold)
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onResumeSaved}
              className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs uppercase tracking-wider cursor-pointer"
            >
              Resume Auction
            </button>
            <button
              type="button"
              onClick={onClearSaved}
              className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs font-bold text-slate-300 hover:text-white cursor-pointer"
            >
              Discard
            </button>
          </div>
        </div>
      )}

      <section className="rounded-2xl bg-[#111827]/95 backdrop-blur border border-slate-800/90 p-5 sm:p-7 space-y-6 shadow-2xl">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-[0.2em] text-amber-300">
            <Gavel className="w-3.5 h-3.5" />
            Pass-and-Bid Local Auction + Battle
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-black text-white">
            One-Device PokéAuction Setup
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 max-w-2xl">
            Play with 2 to 4 friends on this device without an account. Every player manages private
            bidding coins behind privacy handoff screens, then clashes in Classic Simulation or Live Arena Battle.
          </p>
        </div>

        {/* 1. Player Count & Editable Names */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-black uppercase tracking-wider text-slate-200 flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-amber-300" />
                Local Trainers ({playerCount} Players)
              </div>
              <p className="text-[11px] text-slate-400">
                Customize trainer names or shuffle first-bidder seating order.
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              {LOCAL_AUCTION_PLAYER_COUNTS.map((cnt) => (
                <PillOption
                  key={cnt}
                  active={playerCount === cnt}
                  onClick={() => handlePlayerCountChange(cnt)}
                >
                  {cnt} Players
                </PillOption>
              ))}
              <button
                type="button"
                onClick={() => {
                  playSound('click', { forceGesture: true });
                  setPlayers((prev) => shuffleLocalPlayers(prev));
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0B0F17] border border-slate-800 text-[11px] font-bold text-slate-300 hover:border-cyan-400/50 cursor-pointer"
                title="Randomize bidding seating order"
              >
                <Shuffle className="w-3 h-3 text-cyan-300" />
                Shuffle
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {players.map((p, idx) => (
              <div
                key={p.id}
                className={`rounded-xl bg-[#0B0F17] border p-3 space-y-1.5 ${p.ringClass}`}
              >
                <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider">
                  <span className={p.accentText}>Seat #{idx + 1}</span>
                  <span className={`w-2 h-2 rounded-full ${p.dotBg}`} />
                </div>
                <input
                  type="text"
                  maxLength={24}
                  value={p.name}
                  onChange={(e) => {
                    const val = e.target.value;
                    setPlayers((prev) =>
                      prev.map((pl, i) => (i === idx ? { ...pl, name: val } : pl))
                    );
                  }}
                  aria-label={`Player ${idx + 1} name`}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-xs font-bold text-white focus:outline-none focus:border-amber-400"
                />
              </div>
            ))}
          </div>
        </div>

        {/* 2. Economy, Roster Size, Lots & Bidding Rules */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-800/80">
          {/* Starting Coins */}
          <div className="rounded-xl bg-[#0B0F17] border border-slate-800 p-4 space-y-2.5">
            <div className="text-[11px] font-black uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
              <Coins className="w-3.5 h-3.5" />
              Starting Bidding Points
            </div>
            <div className="flex flex-wrap gap-1.5">
              {LOCAL_AUCTION_STARTING_COINS.map((coins) => (
                <PillOption
                  key={coins}
                  active={Number(settings.startingBalance) === coins}
                  onClick={() => setSettings((s) => ({ ...s, startingBalance: coins }))}
                >
                  {formatCoins(coins)}
                </PillOption>
              ))}
              <input
                type="number"
                min={200}
                max={100000}
                step={100}
                aria-label="Custom starting bidding points"
                value={settings.startingBalance}
                onChange={(e) => {
                  const v = Number.parseInt(e.target.value, 10);
                  if (Number.isFinite(v)) setSettings((s) => ({ ...s, startingBalance: v }));
                }}
                className="w-24 px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-center font-mono-num text-xs font-bold text-white focus:outline-none focus:border-amber-400"
              />
            </div>
          </div>

          {/* Max Pokémon per player */}
          <div className="rounded-xl bg-[#0B0F17] border border-slate-800 p-4 space-y-2.5">
            <div className="text-[11px] font-black uppercase tracking-wider text-emerald-300">
              Max Pokémon per Player
            </div>
            <div className="flex flex-wrap gap-1.5">
              {LOCAL_AUCTION_TEAM_SIZES.map((sz) => (
                <PillOption
                  key={sz}
                  active={Number(settings.teamSize) === sz}
                  onClick={() => handleTeamSizeChange(sz)}
                >
                  {sz} Pokémon
                </PillOption>
              ))}
            </div>
          </div>

          {/* Total Auction Lots */}
          <div className="rounded-xl bg-[#0B0F17] border border-slate-800 p-4 space-y-2.5">
            <div className="text-[11px] font-black uppercase tracking-wider text-slate-200">
              Total Pokémon Auction Lots
            </div>
            <div className="flex flex-wrap gap-1.5">
              {lotCountOptions.map((cnt) => (
                <PillOption
                  key={cnt}
                  active={Number(settings.auctionCount) === cnt}
                  onClick={() => setSettings((s) => ({ ...s, auctionCount: cnt }))}
                >
                  {cnt} Lots
                </PillOption>
              ))}
              <input
                type="number"
                min={minLotsRequired}
                max={60}
                aria-label="Custom total auction lots"
                value={settings.auctionCount}
                onChange={(e) => {
                  const v = Number.parseInt(e.target.value, 10);
                  if (Number.isFinite(v)) setSettings((s) => ({ ...s, auctionCount: v }));
                }}
                className="w-20 px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-center font-mono-num text-xs font-bold text-white focus:outline-none focus:border-amber-400"
              />
            </div>
          </div>

          {/* Timer & Min Bid / Increment */}
          <div className="rounded-xl bg-[#0B0F17] border border-slate-800 p-4 space-y-2.5">
            <div className="text-[11px] font-black uppercase tracking-wider text-slate-200">
              Turn Timer · Min Bid · Step
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {LOCAL_AUCTION_TIMERS.map((secs) => (
                <PillOption
                  key={secs}
                  active={Number(settings.lotDurationSeconds) === secs}
                  onClick={() => setSettings((s) => ({ ...s, lotDurationSeconds: secs }))}
                >
                  {secs}s
                </PillOption>
              ))}
              <select
                aria-label="Minimum starting bid"
                value={settings.minStartingBid}
                onChange={(e) =>
                  setSettings((s) => ({ ...s, minStartingBid: Number(e.target.value) }))
                }
                className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs font-bold text-amber-300"
              >
                {LOCAL_AUCTION_MIN_BIDS.map((min) => (
                  <option key={min} value={min}>
                    Min Bid: {min}
                  </option>
                ))}
              </select>
              <select
                aria-label="Minimum bid increment"
                value={settings.minBidIncrement}
                onChange={(e) =>
                  setSettings((s) => ({ ...s, minBidIncrement: Number(e.target.value) }))
                }
                className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs font-bold text-cyan-300"
              >
                {LOCAL_AUCTION_INCREMENTS.map((inc) => (
                  <option key={inc} value={inc}>
                    Step: +{inc}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Toggles */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setSettings((s) => ({ ...s, rebidTies: !s.rebidTies }))}
            className={`rounded-xl border px-4 py-3 text-left transition-colors cursor-pointer ${
              settings.rebidTies
                ? 'bg-amber-400/12 border-amber-400/50 text-amber-100'
                : 'bg-[#0B0F17] border-slate-800 text-slate-300'
            }`}
          >
            <div className="text-xs font-bold">
              Rebid Tied High Bids: {settings.rebidTies ? 'ON' : 'OFF'}
            </div>
            <div className="text-[11px] text-slate-400">
              {settings.rebidTies
                ? `Tied highest bidders enter a tie-break rebid (+${settings.minBidIncrement} min increment).`
                : 'Exact high-bid ties go unsold without a rebid round.'}
            </div>
          </button>

          <button
            type="button"
            onClick={() => setSettings((s) => ({ ...s, hiddenStatMode: !s.hiddenStatMode }))}
            className={`rounded-xl border px-4 py-3 text-left transition-colors cursor-pointer ${
              settings.hiddenStatMode
                ? 'bg-cyan-500/12 border-cyan-400/50 text-cyan-100'
                : 'bg-[#0B0F17] border-slate-800 text-slate-300'
            }`}
          >
            <div className="text-xs font-bold">
              Hidden Stat Mode: {settings.hiddenStatMode ? 'ON' : 'OFF'}
            </div>
            <div className="text-[11px] text-slate-400">
              {settings.hiddenStatMode
                ? 'Base stats stay hidden until lot settlement.'
                : 'Show full Pokémon stats during bidding.'}
            </div>
          </button>
        </div>

        {/* 3. Pokémon Pool Presets & Filter Modal */}
        <div className="space-y-2.5 pt-2 border-t border-slate-800/80">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-black uppercase tracking-wider text-slate-200">
                Pokémon Pool &amp; Filters
              </div>
              <p className="text-[11px] text-slate-400">
                {formatActiveFilterSummary(settings.filters)} ·{' '}
                <strong className="text-amber-300">
                  {poolInfo.loading
                    ? 'Counting...'
                    : poolInfo.totalCount != null
                      ? `${poolInfo.totalCount} eligible`
                      : 'Unavailable'}
                </strong>
              </p>
            </div>
            <button
              type="button"
              onClick={() => setFilterOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0B0F17] border border-amber-400/45 text-xs font-bold text-amber-300 hover:bg-amber-400/15 cursor-pointer"
            >
              <Filter className="w-3.5 h-3.5" />
              Filter Pool
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {AUCTION_POOL_PRESETS.map((preset) => (
              <PillOption
                key={preset.key}
                active={settings.poolPresetKey === preset.key}
                onClick={() => handleSelectPreset(preset)}
              >
                {preset.label}
              </PillOption>
            ))}
          </div>
        </div>

        {/* Summary & Format */}
        <div className="rounded-xl bg-[#0B0F17]/95 border border-slate-800 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-slate-300">
            <Trophy className="w-4 h-4 text-amber-300 shrink-0" />
            <span>{getLocalCompetitionFormatLabel(playerCount)}</span>
          </div>
          <div className="font-mono-num text-[11px] text-amber-300 font-bold">
            {formatCoins(settings.startingBalance)} coins · Up to {settings.teamSize}/team ·{' '}
            {settings.auctionCount} lots
          </div>
        </div>

        {(nameErrors[0] || validation.errors[0] || poolInfo.error || startError) && (
          <div
            role="alert"
            className="rounded-xl bg-rose-500/15 border border-rose-500/40 px-4 py-2.5 text-xs text-rose-200"
          >
            {nameErrors[0] || validation.errors[0] || poolInfo.error || startError}
          </div>
        )}

        <button
          type="button"
          disabled={!canStart}
          onClick={handleStart}
          className="w-full py-3.5 rounded-xl bg-gradient-to-r from-amber-400 to-yellow-300 hover:from-amber-300 hover:to-yellow-200 text-slate-950 font-black text-sm uppercase tracking-wider disabled:opacity-45 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2 shadow-xl cursor-pointer"
        >
          {starting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Shuffling Auction Pool...
            </>
          ) : (
            <>
              <Play className="w-4 h-4" />
              Start {playerCount}-Player Local PokéAuction
            </>
          )}
        </button>
      </section>

      <PokemonPoolFilterModal
        open={filterOpen}
        initialFilters={settings.filters}
        requiredPool={settings.auctionCount}
        saving={false}
        onClose={() => setFilterOpen(false)}
        onSave={(nextFilters) => {
          setSettings((s) => ({
            ...s,
            poolPresetKey: 'custom',
            filters: { ...DEFAULT_SELECTION_FILTERS, ...nextFilters },
          }));
          setFilterOpen(false);
        }}
      />
    </div>
  );
}
