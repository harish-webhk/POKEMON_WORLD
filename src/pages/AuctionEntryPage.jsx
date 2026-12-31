import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  Check,
  Filter,
  Gavel,
  HelpCircle,
  Loader2,
  Monitor,
  Play,
  Sparkles,
  Trophy,
  Users,
} from 'lucide-react';
import AuctionBackdrop from '../components/auction/AuctionBackdrop.jsx';
import BackButton from '../components/BackButton.jsx';
import PrimaryActionDock from '../components/ui/PrimaryActionDock.tsx';
import HowItWorksButton from '../components/tutorials/HowItWorksButton.jsx';
import PokemonPoolFilterModal from '../components/PokemonPoolFilterModal.jsx';
import PokemonImage from '../components/PokemonImage.jsx';
import AuctionSettingsControls from '../components/auction/AuctionSettingsControls.jsx';
import { useAuth } from '../hooks/useAuth.jsx';
import { useNavigationHistory } from '../hooks/useNavigationHistory.jsx';
import { previewEligiblePokemonPool } from '../services/randomSelectionService.js';
import { joinRoomByCode, normalizeInviteCode, validateInviteCode } from '../services/roomService.js';
import { createAuctionRoom, fetchAuctionShowcasePokemon, startSealedAuctionMatch } from '../services/sealedAuctionService.js';
import {
  AUCTION_CPU_DIFFICULTIES,
  AUCTION_POOL_PRESETS,
  DEFAULT_AUCTION_SETTINGS,
  saveAuctionHubPoolDraft,
  validateAuctionSettings,
} from '../utils/auctionConfig.js';

function GoldHudCorners() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl">
      <span className="absolute top-0 left-0 w-7 h-7 border-t-[2.5px] border-l-[2.5px] border-amber-400 rounded-tl-2xl drop-shadow-[0_0_8px_rgba(251,191,36,0.55)]" />
      <span className="absolute top-0 right-0 w-7 h-7 border-t-[2.5px] border-r-[2.5px] border-amber-400 rounded-tr-2xl drop-shadow-[0_0_8px_rgba(251,191,36,0.55)]" />
      <span className="absolute bottom-0 left-0 w-7 h-7 border-b-[2.5px] border-l-[2.5px] border-amber-400 rounded-bl-2xl drop-shadow-[0_0_8px_rgba(251,191,36,0.55)]" />
      <span className="absolute bottom-0 right-0 w-7 h-7 border-b-[2.5px] border-r-[2.5px] border-amber-400 rounded-br-2xl drop-shadow-[0_0_8px_rgba(251,191,36,0.55)]" />
    </div>
  );
}

const AUCTION_ENTRY_DRAFT_KEY = 'pokedraft_auction_entry_draft_v1';

function loadSavedAuctionEntryDraft() {
  if (typeof window === 'undefined' || !window.sessionStorage) return null;
  try {
    const raw = window.sessionStorage.getItem(AUCTION_ENTRY_DRAFT_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export default function AuctionEntryPage({ onNavigate }) {
  const { isRegistered, profile, activeTrainer } = useAuth();
  const navHistory = useNavigationHistory();
  const isAuthenticated = Boolean(isRegistered);
  const restoredDraft = useMemo(() => {
    if (!navHistory?.isReturningBack?.()) return null;
    return loadSavedAuctionEntryDraft();
  }, []);

  // 'entry' | 'cpu' | 'multiplayer'
  const [screen, setScreen] = useState(() => restoredDraft?.screen || 'entry');
  const [mpTab, setMpTab] = useState(() => restoredDraft?.mpTab || 'host'); // 'host' | 'join'
  const [showHowItWorks, setShowHowItWorks] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);

  const [settings, setSettings] = useState(
    () => (restoredDraft?.settings ? { ...DEFAULT_AUCTION_SETTINGS, ...restoredDraft.settings } : DEFAULT_AUCTION_SETTINGS)
  );
  const [displayName, setDisplayName] = useState(
    profile?.display_name || activeTrainer?.displayName || ''
  );
  const [joinCode, setJoinCode] = useState('');
  const [showcaseMap, setShowcaseMap] = useState(() => new Map());
  const [eligibleCount, setEligibleCount] = useState(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const reqIdRef = useRef(null);

  useEffect(() => {
    if (profile?.display_name && !displayName) {
      setDisplayName(profile.display_name);
    }
  }, [profile?.display_name, displayName]);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.sessionStorage) return;
    try {
      window.sessionStorage.setItem(
        AUCTION_ENTRY_DRAFT_KEY,
        JSON.stringify({ screen, mpTab, settings })
      );
    } catch {
      // Ignore storage errors
    }
  }, [screen, mpTab, settings]);

  // Load real showcase Pokémon artwork from Pokédex DB
  useEffect(() => {
    let cancelled = false;
    const ids = AUCTION_POOL_PRESETS.map((p) => p.showcasePokemonId);
    fetchAuctionShowcasePokemon(ids).then((rows) => {
      if (cancelled) return;
      const map = new Map();
      for (const r of rows) map.set(r.id, r);
      setShowcaseMap(map);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Refresh live eligible Pokémon pool count whenever filters change
  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const res = await previewEligiblePokemonPool(
          {
            filter_categories: settings.filter_categories,
            filter_types: settings.filter_types,
            type_match_mode: settings.type_match_mode,
            filter_generations: settings.filter_generations,
            power_min_bst: settings.power_min_bst,
            power_max_bst: settings.power_max_bst,
            power_min_stat: settings.power_min_stat,
            power_min_stat_key: settings.power_min_stat_key,
            power_min_speed: settings.power_min_speed,
            power_min_hp: settings.power_min_hp,
          },
          { limit: 1, offset: 0 }
        );
        if (!cancelled) setEligibleCount(res?.totalCount ?? null);
      } catch {
        if (!cancelled) setEligibleCount(null);
      }
    }, 150);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    settings.filter_categories,
    settings.filter_types,
    settings.type_match_mode,
    settings.filter_generations,
    settings.power_min_bst,
    settings.power_max_bst,
    settings.power_min_stat,
    settings.power_min_stat_key,
    settings.power_min_speed,
    settings.power_min_hp,
  ]);

  const activePreset = useMemo(
    () =>
      AUCTION_POOL_PRESETS.find((p) => p.key === settings.poolPresetKey) || AUCTION_POOL_PRESETS[0],
    [settings.poolPresetKey]
  );

  const validation = useMemo(
    () => validateAuctionSettings(settings, eligibleCount),
    [settings, eligibleCount]
  );

  const updateSettings = (patch) => {
    setError(null);
    if (
      patch.filter_categories ||
      patch.filter_types ||
      patch.filter_generations ||
      Object.prototype.hasOwnProperty.call(patch, 'power_min_bst') ||
      Object.prototype.hasOwnProperty.call(patch, 'power_max_bst') ||
      Object.prototype.hasOwnProperty.call(patch, 'power_min_stat') ||
      Object.prototype.hasOwnProperty.call(patch, 'power_min_speed') ||
      Object.prototype.hasOwnProperty.call(patch, 'power_min_hp')
    ) {
      setEligibleCount(null);
    }
    setSettings((prev) => ({ ...prev, ...patch }));
  };

  const selectPoolPreset = (preset) => {
    setError(null);
    setEligibleCount(null);
    reqIdRef.current = null;
    setSettings((prev) => ({
      ...prev,
      poolPresetKey: preset.key,
      ...preset.filters,
      power_max_bst: '',
      power_min_stat: '',
      power_min_stat_key: 'any',
      power_min_speed: '',
      power_min_hp: '',
      type_match_mode: 'any',
    }));
  };

  const handleOpenLocalAuction = (playerCount) => {
    saveAuctionHubPoolDraft(settings.poolPresetKey, settings);
    onNavigate('auction-local', String(playerCount));
  };

  const requireAuth = () => {
    if (!isAuthenticated) {
      setError(
        'Live Sealed-Bid PokéAuction rooms require a registered Trainer account for server-side bid & coin validation. Sign in / Register to host auctions, or play PokéDraft vs CPU immediately as a Guest!'
      );
      return false;
    }
    return true;
  };

  const buildRoomPayload = (isCpu) => {
    if (!reqIdRef.current && typeof crypto !== 'undefined' && crypto.randomUUID) {
      reqIdRef.current = crypto.randomUUID();
    }
    return {
      client_request_id: reqIdRef.current,
      room_name: isCpu ? `PokéAuction vs CPU` : `PokéAuction Arena`,
      trainer_display_name: displayName.trim() || null,
      is_cpu_match: isCpu,
      cpu_difficulty: settings.cpu_difficulty,
      bid_duration_seconds: Number(settings.bid_duration_seconds),
      battle_first_to: Number(settings.battle_first_to),
      hidden_stat_mode: Boolean(settings.hidden_stat_mode),
      rebid_ties: Boolean(settings.rebid_ties),
      coin_rewards: Boolean(settings.coin_rewards),
      starting_budget: Number(settings.starting_budget),
      team_size: Number(settings.team_size ?? 3),
      auction_count: Number(settings.auction_count),
      filter_categories: settings.filter_categories,
      filter_types: settings.filter_types,
      type_match_mode: settings.type_match_mode,
      filter_generations: settings.filter_generations,
      power_min_bst: settings.power_min_bst,
    };
  };

  const handleStartCpuMatch = async () => {
    if (!requireAuth() || submitting || !validation.valid) return;
    setSubmitting(true);
    setError(null);
    try {
      const created = await createAuctionRoom(buildRoomPayload(true));
      reqIdRef.current = null;
      await startSealedAuctionMatch(created.room.id);
      onNavigate('auction', created.room.id);
    } catch (err) {
      reqIdRef.current = null;
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateMultiplayerRoom = async () => {
    if (!requireAuth() || submitting || !validation.valid) return;
    setSubmitting(true);
    setError(null);
    try {
      const created = await createAuctionRoom(buildRoomPayload(false));
      reqIdRef.current = null;
      onNavigate('auction', created.room.id);
    } catch (err) {
      reqIdRef.current = null;
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleJoinRoom = async (e) => {
    e.preventDefault();
    if (!requireAuth() || submitting) return;
    const codeErr = validateInviteCode(joinCode);
    if (codeErr) {
      setError(codeErr);
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const room = await joinRoomByCode(normalizeInviteCode(joinCode));
      onNavigate('auction', room.id);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const renderPoolGrid = () => (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-slate-300">
          Select Pool
        </span>
        <div className="flex items-center gap-2.5">
          {typeof eligibleCount === 'number' && (
            <span className="font-mono-num text-[11px] font-semibold text-slate-300">
              <strong className="text-emerald-400 font-bold">{eligibleCount}</strong> Pokémon
            </span>
          )}
          {settings.poolPresetKey === 'custom' && (
            <span className="px-2 py-0.5 rounded-full bg-amber-400/15 border border-amber-400/40 text-[10px] font-bold text-amber-300">
              Custom
            </span>
          )}
          <button
            type="button"
            onClick={() => setFilterOpen(true)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#101829]/90 border border-slate-700/85 text-[11px] font-semibold text-slate-200 hover:border-amber-400/65 hover:text-amber-200 transition-colors cursor-pointer"
          >
            <Filter className="w-3 h-3 text-amber-300" />
            Custom Filters
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
        {AUCTION_POOL_PRESETS.map((preset) => {
          const selected = settings.poolPresetKey === preset.key;
          const poke = showcaseMap.get(preset.showcasePokemonId);
          return (
            <button
              key={preset.key}
              type="button"
              onClick={() => selectPoolPreset(preset)}
              className={`group relative flex flex-col items-center justify-between rounded-xl px-2 py-2.5 text-center transition-all duration-200 cursor-pointer overflow-hidden border ${
                selected
                  ? 'bg-gradient-to-b from-amber-400/18 via-amber-500/8 to-[#0E1627]/95 border-amber-400 ring-1 ring-amber-400/75 shadow-[0_0_24px_rgba(251,191,36,0.24)]'
                  : 'bg-[#0F172A]/85 border-slate-700/65 hover:border-amber-400/45 hover:bg-[#141E33]/95 hover:-translate-y-0.5'
              }`}
            >
              <div className="relative flex items-center justify-center h-14 w-full">
                {selected && (
                  <span
                    aria-hidden="true"
                    className="absolute w-11 h-11 rounded-full bg-amber-400/20 blur-md"
                  />
                )}
                <PokemonImage
                  officialArtworkUrl={poke?.official_artwork_url}
                  frontSpriteUrl={poke?.front_default_sprite}
                  alt={preset.label}
                  className="relative z-10 w-12 h-12 drop-shadow-[0_4px_10px_rgba(0,0,0,0.65)] transition-transform duration-200 group-hover:scale-105"
                />
              </div>
              <div className="mt-1.5 w-full text-center">
                <div className="text-[11px] font-bold text-slate-100 leading-tight truncate">
                  {preset.label}
                </div>
                <div className="text-[9px] text-slate-400 leading-tight mt-0.5 truncate">
                  {preset.subtitle}
                </div>
              </div>
              {selected && (
                <span className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full bg-amber-400 text-slate-950 flex items-center justify-center shadow-sm">
                  <Check className="w-2.5 h-2.5 stroke-[3]" />
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="relative isolate min-h-dvh bg-[#070b14] pt-5 sm:pt-9 px-3.5 sm:px-4 flex flex-col items-center justify-start sm:justify-center overflow-x-clip pl-dock-clearance">
      <AuctionBackdrop />
      <div className="relative z-20 w-full flex flex-col items-center">
      {screen === 'entry' && (
        <div className="w-full max-w-3xl space-y-5 text-center">
          <div className="flex items-center justify-between gap-2">
            <BackButton fallbackRoute="home" onNavigate={onNavigate} />
            <HowItWorksButton modeId="pokeauction" onNavigate={onNavigate} />
          </div>
          {/* Reference Screen 1: Title + Tagline + Pool Grid + Primary Entry Actions */}
          <div className="space-y-2">
            <div className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-amber-400/10 border border-amber-400/40 text-amber-300 text-[11px] font-black uppercase tracking-[0.2em] shadow-[0_0_24px_rgba(251,191,36,0.18)]">
              <Sparkles className="w-3.5 h-3.5" />
              Pokémon Blind Auction
            </div>
            <h1 className="font-display text-4xl sm:text-5xl font-black tracking-tight text-white drop-shadow-[0_4px_18px_rgba(0,0,0,0.65)]">
              POKÉ<span className="text-amber-400 drop-shadow-[0_0_22px_rgba(251,191,36,0.3)]">AUCTION</span>
            </h1>
            <p className="text-xs sm:text-sm text-slate-300/90 max-w-md mx-auto">
              Bid your coins, build your team, battle it out. Every auction is a mind game.
            </p>
          </div>

          <div className="relative rounded-2xl bg-[#0d1422]/60 backdrop-blur-md border border-amber-400/25 ring-1 ring-inset ring-white/10 p-5 sm:p-6 shadow-[0_12px_36px_rgba(0,0,0,0.4)] space-y-5">
            <GoldHudCorners />
            {renderPoolGrid()}

            {error && (
              <div
                role="alert"
                className="rounded-xl bg-amber-500/12 border border-amber-400/40 p-3.5 text-xs text-amber-100 space-y-2.5 text-left"
              >
                <div>{error}</div>
                {!isAuthenticated && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => onNavigate('draft-local', 'cpu:normal')}
                      className="px-3 py-1.5 rounded-lg bg-emerald-400 text-slate-950 font-black text-[11px] uppercase cursor-pointer"
                    >
                      Play PokéDraft vs CPU (Guest)
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigate('login')}
                      className="px-3 py-1.5 rounded-lg bg-amber-400 text-slate-950 font-black text-[11px] uppercase cursor-pointer"
                    >
                      Sign In
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigate('register')}
                      className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 font-bold text-[11px] uppercase cursor-pointer"
                    >
                      Create Account
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="max-w-[390px] mx-auto space-y-2.5 pt-1">
              <div className="rounded-xl bg-[#0B1726]/90 border border-cyan-500/40 p-3.5 space-y-2.5 text-left shadow-[0_0_24px_rgba(6,182,212,0.10)]">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-cyan-300">
                    <Monitor className="w-3.5 h-3.5" />
                    One-Device Multiplayer
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/45 text-[9px] font-black uppercase tracking-wider text-emerald-300">
                    No Login Needed
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Pass &amp; bid locally with 2–4 friends on this device with private bidding handoffs.
                </p>
                <div className="grid grid-cols-3 gap-2">
                  {[2, 3, 4].map((cnt) => (
                    <button
                      key={cnt}
                      type="button"
                      onClick={() => handleOpenLocalAuction(cnt)}
                      className="py-2 rounded-lg bg-[#0F2434]/85 border border-cyan-400/40 text-cyan-100 hover:bg-cyan-500/25 hover:border-cyan-300 font-bold text-xs cursor-pointer transition-colors"
                    >
                      {cnt} Players
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowHowItWorks((v) => !v)}
                className="w-full py-1.5 text-xs font-semibold text-slate-400 hover:text-amber-300 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <HelpCircle className="w-3.5 h-3.5" />
                How It Works
              </button>
            </div>

            {showHowItWorks && (
              <div className="rounded-xl bg-[#0B111E]/95 border border-amber-400/25 p-4 text-left text-xs text-slate-300 space-y-3">
                <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-2">
                  <span className="font-black uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                    <Gavel className="w-3.5 h-3.5" />
                    How PokéAuction Works
                  </span>
                  <span className="text-[10px] font-semibold text-slate-400">
                    Sealed Bidding → Independent Battle Modes
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-[11px]">
                  <div className="rounded-lg bg-slate-900/70 border border-slate-800 p-2.5">
                    <div className="font-bold text-amber-300 mb-1">1. Select Pool &amp; Filters</div>
                    Pick from 10 curated pools or refine by Generation, Category, Type, and BST range.
                  </div>
                  <div className="rounded-lg bg-slate-900/70 border border-slate-800 p-2.5">
                    <div className="font-bold text-amber-300 mb-1">2. Equal Coin Budgets</div>
                    All trainers start with identical coin wallets and bid secretly during each timed lot.
                  </div>
                  <div className="rounded-lg bg-slate-900/70 border border-slate-800 p-2.5">
                    <div className="font-bold text-amber-300 mb-1">3. Ties &amp; Unsold Refunds</div>
                    Winning bids spend coins immediately; non-winners pay nothing and tied bids can trigger instant rebids.
                  </div>
                  <div className="rounded-lg bg-slate-900/70 border border-slate-800 p-2.5">
                    <div className="font-bold text-amber-300 mb-1">4. Battle With Your Squad</div>
                    Once rosters lock, clash in Arena Battle, Classic Battle, or Auto Battle to earn Trainer XP.
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {screen === 'cpu' && (
        <div className="relative w-full max-w-lg rounded-2xl bg-[#0B1220]/90 backdrop-blur-xl border border-amber-400/35 p-6 sm:p-7 space-y-5 shadow-2xl">
          <GoldHudCorners />
          {/* Reference Screen 2: CPU Match Settings */}
          <div className="text-center space-y-1">
            <h1 className="font-display text-2xl font-black text-white">CPU Match Settings</h1>
            <p className="text-xs text-slate-400">
              Pool: <strong className="text-amber-300">{activePreset.label}</strong>
              {typeof eligibleCount === 'number' ? ` (${eligibleCount} eligible)` : ''}
            </p>
          </div>

          <div className="space-y-1.5 text-center">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              CPU Difficulty
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              {AUCTION_CPU_DIFFICULTIES.map((diff) => (
                <button
                  key={diff.value}
                  type="button"
                  onClick={() => updateSettings({ cpu_difficulty: diff.value })}
                  className={`px-3.5 py-2 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                    settings.cpu_difficulty === diff.value
                      ? 'bg-amber-400 text-slate-950'
                      : 'bg-[#070b14]/55 backdrop-blur-sm border border-white/10 text-slate-200 hover:border-amber-400/40'
                  }`}
                >
                  {diff.label}
                </button>
              ))}
            </div>
          </div>

          <AuctionSettingsControls
            settings={settings}
            onChange={updateSettings}
            poolLabel={activePreset.label}
            validationErrors={validation.errors}
          />

          {error && (
            <div role="alert" className="rounded-xl bg-rose-500/15 border border-rose-500/40 px-3.5 py-2.5 text-xs text-rose-200 text-center">
              {error}
            </div>
          )}
        </div>
      )}

      {screen === 'multiplayer' && (
        <div className="relative w-full max-w-xl rounded-2xl bg-[#0B1220]/90 backdrop-blur-xl border border-amber-400/35 p-6 sm:p-7 space-y-5 shadow-2xl">
          <GoldHudCorners />
          {/* Reference Screen 3: Host Game | Join Game */}
          <div className="flex justify-center gap-2">
            {[
              { key: 'host', label: 'Host Game' },
              { key: 'join', label: 'Join Game' },
            ].map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => {
                  setError(null);
                  setMpTab(t.key);
                }}
                className={`px-5 py-2 rounded-xl text-xs font-black uppercase tracking-wider cursor-pointer transition-colors ${
                  mpTab === t.key
                    ? 'bg-amber-400 text-slate-950'
                    : 'bg-[#070b14]/55 backdrop-blur-sm border border-white/10 text-slate-200 hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {mpTab === 'host' ? (
            <div className="space-y-5">
              <div className="rounded-xl bg-[#0B0F17] border border-slate-800 p-4 text-center space-y-2.5">
                <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                  Room Code
                </div>
                <div className="font-mono-num text-2xl font-black tracking-[0.25em] text-slate-500">
                  ******
                </div>
                <div className="text-[11px] text-slate-400">Create a room to get a code</div>
                <button
                  type="button"
                  disabled={!validation.valid || submitting}
                  onClick={handleCreateMultiplayerRoom}
                  className="px-6 py-2.5 rounded-xl bg-amber-400 text-slate-950 font-black text-xs hover:bg-amber-300 disabled:opacity-45 cursor-pointer inline-flex items-center gap-2"
                >
                  {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                  {submitting ? 'Creating Room...' : 'Create Room'}
                </button>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                  Display Name
                </label>
                <input
                  type="text"
                  maxLength={30}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Trainer Name"
                  className="w-full px-3.5 py-2 rounded-xl bg-[#0B0F17] border border-slate-800 text-xs text-slate-100 focus:outline-none focus:border-amber-400/60"
                />
              </div>

              {renderPoolGrid()}

              <AuctionSettingsControls
                settings={settings}
                onChange={updateSettings}
                poolLabel={activePreset.label}
                validationErrors={validation.errors}
              />

              {error && (
                <div role="alert" className="rounded-xl bg-rose-500/15 border border-rose-500/40 px-3.5 py-2.5 text-xs text-rose-200 text-center">
                  {error}
                </div>
              )}

              <div className="flex items-center gap-3">
                <BackButton onClick={() => setScreen('entry')} className="py-2.5" />
                <button
                  type="button"
                  disabled={!validation.valid || submitting}
                  onClick={handleCreateMultiplayerRoom}
                  className="flex-1 py-2.5 rounded-xl bg-amber-400 text-slate-950 font-black text-sm hover:bg-amber-300 disabled:opacity-45 cursor-pointer"
                >
                  {submitting ? 'Creating...' : 'Create Room & Invite Friend'}
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleJoinRoom} className="space-y-4">
              <div>
                <label
                  htmlFor="auction-join-code"
                  className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5"
                >
                  Enter Room Code
                </label>
                <input
                  id="auction-join-code"
                  type="text"
                  maxLength={10}
                  value={joinCode}
                  onChange={(e) => {
                    setError(null);
                    setJoinCode(e.target.value.toUpperCase());
                  }}
                  placeholder="e.g. 3215AA"
                  className="w-full px-4 py-3 rounded-xl bg-[#0B0F17] border border-slate-800 text-center font-mono-num text-lg font-black tracking-[0.2em] text-amber-300 uppercase focus:outline-none focus:border-amber-400/60"
                />
              </div>

              {error && (
                <div role="alert" className="rounded-xl bg-rose-500/15 border border-rose-500/40 px-3.5 py-2.5 text-xs text-rose-200 text-center">
                  {error}
                </div>
              )}

              <div className="flex items-center gap-3">
                <BackButton onClick={() => setScreen('entry')} className="py-2.5" />
                <button
                  type="submit"
                  disabled={submitting || !joinCode.trim()}
                  className="flex-1 py-2.5 rounded-xl bg-amber-400 text-slate-950 font-black text-sm hover:bg-amber-300 disabled:opacity-45 cursor-pointer inline-flex items-center justify-center gap-2"
                >
                  {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                  {submitting ? 'Joining...' : 'Join Game'}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      <PokemonPoolFilterModal
        open={filterOpen}
        initialFilters={{
          filter_categories: settings.filter_categories,
          filter_types: settings.filter_types,
          type_match_mode: settings.type_match_mode,
          filter_generations: settings.filter_generations,
          power_min_bst: settings.power_min_bst,
          power_max_bst: settings.power_max_bst ?? '',
          power_min_stat: settings.power_min_stat ?? '',
          power_min_stat_key: settings.power_min_stat_key || 'any',
          power_min_speed: settings.power_min_speed ?? '',
          power_min_hp: settings.power_min_hp ?? '',
        }}
        requiredPool={settings.auction_count}
        saving={false}
        onClose={() => setFilterOpen(false)}
        onSave={(nextFilters) => {
          updateSettings({ ...nextFilters, poolPresetKey: 'custom' });
          setFilterOpen(false);
        }}
      />
      {screen === 'entry' && (
        <PrimaryActionDock
          dockTestId="auction-entry-action-dock"
          testId="auction-enter-cta"
          variant="amber"
          label="ENTER AUCTION · VS CPU"
          sublabel={`Pool: ${activePreset.label} · Instant Live Wallet Bidding vs PokéBot`}
          icon={<Trophy className="w-4 h-4" />}
          onClick={() => {
            if (requireAuth()) {
              setError(null);
              setScreen('cpu');
            }
          }}
          secondaryActions={
            <button
              type="button"
              onClick={() => {
                if (requireAuth()) {
                  setError(null);
                  setMpTab('host');
                  setScreen('multiplayer');
                }
              }}
              className="min-h-[46px] px-4 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/45 text-cyan-200 text-xs font-extrabold uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Users className="w-3.5 h-3.5 text-cyan-300" />
              Online Multiplayer
            </button>
          }
        />
      )}

      {screen === 'cpu' && (
        <PrimaryActionDock
          dockTestId="auction-cpu-action-dock"
          testId="auction-start-cpu-btn"
          variant="amber"
          disabled={!validation.valid || submitting}
          loading={submitting}
          loadingLabel="STARTING MATCH..."
          label="START MATCH!"
          sublabel={`${activePreset.label} · ${Number(settings.starting_budget || 0).toLocaleString()} Coins · ${settings.team_size || 3} Pokémon/player`}
          disabledLabel="FIX SETTINGS TO START MATCH"
          icon={<Play className="w-4 h-4 fill-current" />}
          onClick={handleStartCpuMatch}
          secondaryActions={
            <BackButton onClick={() => setScreen('entry')} className="!min-h-[46px] !rounded-xl" />
          }
        />
      )}

      </div>
    </div>
  );
}
