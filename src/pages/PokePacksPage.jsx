import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Coins,
  Eye,
  Gift,
  Layers,
  Loader2,
  PackageOpen,
  Sparkles,
  Ticket,
  User,
  X,
} from 'lucide-react';
import BackButton from '../components/BackButton.jsx';
import PrimaryActionDock from '../components/ui/PrimaryActionDock.tsx';
import HowItWorksButton from '../components/tutorials/HowItWorksButton.jsx';
import PokePacksBackdrop from '../components/pokepacks/PokePacksBackdrop.tsx';
import BoosterPackSimulatorView from '../components/pokepacks/BoosterPackSimulatorView.jsx';
import {
  CardInspectorModal,
  CardMarketListingModal,
} from '../components/pokepacks/PokePacksModals.jsx';
import ShowcaseBinderView from '../components/pokepacks/ShowcaseBinderView.jsx';
import PokemonPickerModal from '../components/pokepacks/PokemonPickerModal.jsx';
import { getAvatarUrl } from '../data/avatars.js';
import { useAuth } from '../hooks/useAuth.jsx';
import { usePokemonStorage } from '../hooks/usePokemonStorage.jsx';
import {
  BOOSTER_PACKS,
  POKEPACK_CARDS,
  POKEPACK_CARD_MAP,
  computeBinderMetrics,
  getCardArtworkUrl,
  isDailyFreePackAvailable,
} from '../pokepacks/pokepacksCatalog.js';
import {
  computeCardSalvageValue,
  deleteOwnedCard,
  fetchPokePacksDashboard,
  fetchPublicBinderByUserId,
  listOwnedCardOnMarket,
  openBoosterPack,
  updateShowcaseBinder,
} from '../services/pokepacksService.js';
import { playSound } from '../services/soundManager.js';
import { playSfx } from '../lib/audioEngine.ts';
import {
  findExistingOwnedMatch,
  normalizeOriginKey,
} from '../utils/pokemonDuplicateGuard.js';
import {
  handleGlowPointerLeave,
  handleGlowPointerMove,
} from '../components/exchange/exchangeCapsuleHelpers.js';

const PACK_CARD_THEMES = {
  amber: {
    card: 'border-amber-400/50 bg-[#0d1422]/60 backdrop-blur-md shadow-[0_8px_32px_rgba(0,0,0,0.45)] hover:border-amber-400/90 hover:shadow-[0_0_34px_rgba(245,158,11,0.28)]',
    badge: 'bg-amber-400 text-slate-950',
    glow: 'from-amber-500/20',
  },
  cyan: {
    card: 'border-cyan-400/50 bg-[#0d1422]/60 backdrop-blur-md shadow-[0_8px_32px_rgba(0,0,0,0.45)] hover:border-cyan-300/90 hover:shadow-[0_0_34px_rgba(34,211,238,0.28)]',
    badge: 'bg-emerald-400 text-slate-950 shadow-[0_0_12px_rgba(52,211,153,0.45)]',
    glow: 'from-cyan-400/20',
  },
  purple: {
    card: 'border-fuchsia-400/50 bg-[#0d1422]/60 backdrop-blur-md shadow-[0_8px_32px_rgba(0,0,0,0.45)] hover:border-fuchsia-400/90 hover:shadow-[0_0_34px_rgba(217,70,239,0.3)]',
    badge: 'bg-fuchsia-500 text-white shadow-[0_0_12px_rgba(217,70,239,0.45)]',
    glow: 'from-fuchsia-500/20',
  },
};

function parsePokePacksSubRoute(param) {
  const raw = String(param || '').trim();
  if (!raw) return { view: 'home', targetId: null };
  if (raw === 'open') return { view: 'open', targetId: null };
  if (raw === 'binder') return { view: 'binder', targetId: null };
  if (raw.startsWith('binder/')) {
    return { view: 'public-binder', targetId: decodeURIComponent(raw.slice(7)) };
  }
  if (raw.startsWith('card/')) {
    return {
      view: 'binder',
      targetId: decodeURIComponent(raw.slice(5)),
      inspectCardId: decodeURIComponent(raw.slice(5)),
    };
  }
  return { view: 'home', targetId: null };
}

export default function PokePacksPage({ param = null, onNavigate }) {
  const { user, profile, isRegistered, activeTrainer } = useAuth();
  const { caughtList, caughtDexRegistry, activeSquad, addCaughtPokemon, addToSquad, removeFromSquad } = usePokemonStorage();
  const parsed = useMemo(() => parsePokePacksSubRoute(param), [param]);

  const [loading, setLoading] = useState(true);
  const [migrationPending, setMigrationPending] = useState(false);
  const [preferredPackSlug, setPreferredPackSlug] = useState('legendary-clash');
  const [dailyTriggerNonce, setDailyTriggerNonce] = useState(0);
  const [wallet, setWallet] = useState({
    pokecoins: 2450,
    pack_tickets: 3,
    daily_free_pack_claimed_at: null,
    total_packs_opened: 0,
  });
  const [collection, setCollection] = useState([]);
  const [binder, setBinder] = useState({
    featured_collection_id: null,
    show_on_profile: true,
    is_public: true,
  });
  const [achievements, setAchievements] = useState([]);
  const [activity, setActivity] = useState([]);
  const [openingBusy, setOpeningBusy] = useState(false);
  const [error, setError] = useState(null);
  const [toast, setToast] = useState(null);
  const [duplicateNotice, setDuplicateNotice] = useState(null);
  const [sharedNotice, setSharedNotice] = useState(false);

  // Public Shared Binder state
  const [publicBinderData, setPublicBinderData] = useState(null);

  // Modals
  const [inspectedEntry, setInspectedEntry] = useState(null);
  const [listingModalState, setListingModalState] = useState(null);
  const [deleteTargetEntry, setDeleteTargetEntry] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);

  const ownerHandle = profile?.username
    ? `@${profile.username}`
    : activeTrainer?.displayName || '@trainer';
  const avatarSrc = getAvatarUrl(activeTrainer?.avatarKey, activeTrainer?.avatarUrl);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (parsed.view === 'public-binder' && parsed.targetId) {
        const pub = await fetchPublicBinderByUserId(parsed.targetId);
        setPublicBinderData(pub);
      } else {
        const data = await fetchPokePacksDashboard({
          userId: user?.id || null,
          isRegistered,
        });
        setWallet(data.wallet);
        setCollection(data.collection || []);
        setBinder(data.binder);
        setAchievements(data.achievements || []);
        setActivity(data.activity || []);
        setMigrationPending(Boolean(data.migrationPending));

        if (parsed.inspectCardId) {
          const found =
            (data.collection || []).find(
              (c) => c.id === parsed.inspectCardId || c.card_id === parsed.inspectCardId
            ) ||
            (POKEPACK_CARD_MAP.has(parsed.inspectCardId)
              ? {
                  id: parsed.inspectCardId,
                  card_id: parsed.inspectCardId,
                  pulled_at: new Date().toISOString(),
                  card: POKEPACK_CARD_MAP.get(parsed.inspectCardId),
                }
              : null);
          if (found) setInspectedEntry(found);
        }
      }
    } catch (err) {
      setError(err?.message || 'Unable to load PokéPacks data.');
    } finally {
      setLoading(false);
    }
  }, [parsed.view, parsed.targetId, parsed.inspectCardId, user?.id, isRegistered]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const showToast = (msg) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2600);
  };

  const showDuplicatePopup = useCallback((pokemonName, detail = null) => {
    const cleanName = String(pokemonName || 'This Pokémon').trim();
    playSfx('sfx-ui-error');
    setDuplicateNotice({
      title: 'Not possible — already added',
      message: detail || `${cleanName} is already in your binder/squad.`,
      pokemonName: cleanName,
    });
  }, []);

  useEffect(() => {
    if (!duplicateNotice) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setDuplicateNotice(null);
    };
    const tid = window.setTimeout(() => setDuplicateNotice(null), 4200);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(tid);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [duplicateNotice]);

  const metrics = useMemo(
    () =>
      computeBinderMetrics(
        parsed.view === 'public-binder' ? publicBinderData?.collection || [] : collection,
        parsed.view === 'public-binder' ? publicBinderData?.achievements || [] : achievements
      ),
    [parsed.view, publicBinderData, collection, achievements]
  );

  const handleOpenPack = async ({ packSlug, paymentMethod }) => {
    setError(null);
    setOpeningBusy(true);
    playSound('navigate', { forceGesture: true });
    try {
      const idempotencyKey = `pp-${packSlug}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const discoveredIds = new Set();
      Object.keys(caughtDexRegistry || {}).forEach((k) => {
        const n = Number(k);
        if (Number.isFinite(n) && n > 0) discoveredIds.add(n);
      });
      (caughtList || []).forEach((p) => {
        const n = Number(p?.species_id || p?.pokemon_id || 0);
        if (Number.isFinite(n) && n > 0) discoveredIds.add(n);
      });
      const res = await openBoosterPack({
        packSlug,
        paymentMethod,
        idempotencyKey,
        userId: user?.id || null,
        isRegistered,
        discoveredIds,
      });
      setWallet(res.wallet);
      await loadDashboard();
      if (['secret_rare', 'shiny_vault', 'promo'].includes(res.highestRarity)) {
        playSound('victory', { forceGesture: true });
      }
      return res;
    } catch (err) {
      setError(err?.message || 'Pack opening failed.');
      throw err;
    } finally {
      setOpeningBusy(false);
    }
  };

  const handleSetFeatured = async (collectionId) => {
    try {
      const next = await updateShowcaseBinder({
        featuredCollectionId: collectionId,
        showOnProfile: true,
        userId: user?.id || null,
        isRegistered,
      });
      setBinder(next);
      showToast('Featured card updated & synced to Trainer Profile!');
    } catch (err) {
      setError(err?.message || 'Unable to update featured card.');
    }
  };

  const cardToPokemon = useCallback((source) => {
    const card = source?.card || source || {};
    const speciesId = Number(card.pokemon_id || card.species_id || card.id || 25);
    const type = String(card.card_type || card.primary_type || 'normal').toLowerCase();
    const moves = Array.isArray(card.attacks_json) ? card.attacks_json.map((attack) => attack?.name).filter(Boolean) : [];
    const rawOrigin = source?.id || card.id || null;
    return {
      pokemon_id: speciesId,
      species_id: speciesId,
      name: String(card.name || `pokemon-${speciesId}`).toLowerCase().replace(/[^a-z0-9-]+/g, '-'),
      display_name: card.name || `Pokémon #${speciesId}`,
      primary_type: type,
      secondary_type: null,
      cp: Math.max(10, Number(card.hp || 100) * 2),
      level: 50,
      is_shiny: Boolean(card.is_shiny),
      artwork_url: card.artwork_url || getCardArtworkUrl(card),
      source: 'pack',
      obtained_from: 'PokéPacks',
      origin_key: normalizeOriginKey(rawOrigin),
      collection_id: source?.id || null,
      tags: ['pack-card', card.form || card.rarity].filter(Boolean),
    };
  }, []);

  const claimPokemon = useCallback(async (source, toSquad = false, { silentDuplicate = false } = {}) => {
    const candidate = cardToPokemon(source);
    const pokemonName = candidate.display_name || source?.card?.name || source?.name || 'Pokémon';

    // 1. Pre-mutation duplicate guard: abort immediately before state mutation or DB insert
    const dupCheck = findExistingOwnedMatch(caughtList, candidate, activeSquad);
    if (dupCheck.duplicate) {
      if (!silentDuplicate) {
        showDuplicatePopup(pokemonName, `${pokemonName} is already in your binder/squad.`);
      }
      return { ...dupCheck.existing, __duplicate: true };
    }

    // 2. Idempotent insert (catches 23505 / uq_caught_pokemon_user_origin_key cleanly without raw DB toast)
    const entry = await addCaughtPokemon(candidate, {
      autoAddToSquad: false,
      ballName: 'PokéPacks Claim',
      suppressDuplicateToast: true,
    });
    if (entry?.__duplicate) {
      if (!silentDuplicate) {
        showDuplicatePopup(pokemonName, `${pokemonName} is already in your binder/squad.`);
      }
      return entry;
    }

    if (entry && toSquad) await addToSquad(entry.id);
    showToast(`${pokemonName} added to My Pokémon${toSquad ? ' and Active Squad' : ''}.`);
    return entry;
  }, [caughtList, activeSquad, addCaughtPokemon, addToSquad, cardToPokemon, showDuplicatePopup]);

  const handleAddCardToSquad = useCallback(async (source) => {
    await claimPokemon(source, true);
  }, [claimPokemon]);

  const handlePickerPick = useCallback(async (pokemon) => {
    const res = await claimPokemon(pokemon, true);
    if (!res?.__duplicate) {
      setPickerOpen(false);
    }
  }, [claimPokemon]);

  const handleClaimAll = useCallback(async (pulls = []) => {
    let addedCount = 0;
    let skippedCount = 0;
    for (const pull of pulls) {
      const res = await claimPokemon(pull, false, { silentDuplicate: true });
      if (res?.__duplicate) skippedCount += 1;
      else if (res) addedCount += 1;
    }
    if (addedCount > 0) {
      showToast(
        skippedCount > 0
          ? `${addedCount} pulled Pokémon added to My Pokémon (${skippedCount} already owned).`
          : `${addedCount} pulled Pokémon claimed to My Pokémon.`
      );
    } else if (skippedCount > 0) {
      showDuplicatePopup('All pulled cards', 'All pulled Pokémon are already in your binder/squad.');
    }
  }, [claimPokemon, showDuplicatePopup]);

  const handleToggleProfileShowcase = async (enabled) => {
    try {
      const next = await updateShowcaseBinder({
        showOnProfile: enabled,
        userId: user?.id || null,
        isRegistered,
      });
      setBinder(next);
      showToast(enabled ? 'Profile Showcase Flex enabled.' : 'Profile Showcase Flex hidden.');
    } catch (err) {
      setError(err?.message || 'Unable to update profile showcase setting.');
    }
  };

  const handleTogglePublicBinder = async (isPublic) => {
    try {
      const next = await updateShowcaseBinder({
        isPublic,
        userId: user?.id || null,
        isRegistered,
      });
      setBinder(next);
      showToast(isPublic ? 'Showcase Binder is now Public.' : 'Showcase Binder set to Private.');
    } catch (err) {
      setError(err?.message || 'Unable to update binder privacy.');
    }
  };

  const handleSubmitListing = async ({ collectionId, listingType, askingPrice }) => {
    await listOwnedCardOnMarket({
      collectionId,
      listingType,
      askingPrice,
      userId: user?.id || null,
      isRegistered,
    });
    await loadDashboard();
    showToast(
      listingType === 'auction'
        ? `Listed on PokéAuction for ${askingPrice} PokéCoins!`
        : `Published to Community Trade Board (${askingPrice} PokéCoins)!`
    );
  };

  const handleConfirmDeleteCard = async () => {
    if (!deleteTargetEntry || deleteBusy) return;
    setDeleteBusy(true);
    setError(null);
    try {
      const res = await deleteOwnedCard({
        collectionId: deleteTargetEntry.id,
        card: deleteTargetEntry.card,
        userId: user?.id || null,
        isRegistered,
      });
      setCollection((prev) => prev.filter((item) => item.id !== deleteTargetEntry.id));
      if (typeof res.newBalance === 'number') {
        setWallet((prev) => ({ ...prev, pokecoins: res.newBalance }));
      } else if (res.coinsAwarded > 0) {
        setWallet((prev) => ({
          ...prev,
          pokecoins: Number(prev?.pokecoins || 0) + res.coinsAwarded,
        }));
      }
      if (binder?.featured_collection_id === deleteTargetEntry.id) {
        setBinder((prev) => ({ ...prev, featured_collection_id: null }));
      }
      if (inspectedEntry?.id === deleteTargetEntry.id) {
        setInspectedEntry(null);
      }
      const deletedName = deleteTargetEntry.card?.name || 'Card';
      setDeleteTargetEntry(null);
      showToast(`Deleted ${deletedName} (+${res.coinsAwarded} PokéCoins)!`);
    } catch (err) {
      setError(err?.message || 'Unable to delete card.');
    } finally {
      setDeleteBusy(false);
    }
  };

  const handleShareBinder = async () => {
    const shareId = user?.id || profile?.username || 'showcase';
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const shareUrl = `${origin}/pokepacks/binder/${encodeURIComponent(shareId)}`;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
      }
    } catch {
      // Non-blocking clipboard error
    }
    setSharedNotice(true);
    showToast(`Copied Showcase Binder link: /pokepacks/binder/${shareId}`);
    window.setTimeout(() => setSharedNotice(false), 2000);
  };

  const handleQuickOpenPack = (slug) => {
    setPreferredPackSlug(slug);
    onNavigate?.('pokepacks', 'open');
  };

  const dailyReady = isDailyFreePackAvailable(wallet?.daily_free_pack_claimed_at);
  const isBinderView = parsed.view === 'binder' || parsed.view === 'public-binder';

  const renderTabSwitcher = () => (
    <div className="inline-flex items-center rounded-xl border border-slate-700/75 bg-[#0C1424]/90 p-1 gap-1 backdrop-blur-md">
      {[
        { id: 'home', label: 'PokéPacks Home', param: null },
        { id: 'open', label: 'Open Packs', param: 'open' },
        { id: 'binder', label: 'Showcase Binder', param: 'binder' },
      ].map((tab) => {
        const active =
          parsed.view === tab.id || (tab.id === 'binder' && parsed.view === 'public-binder');
        let activeCls =
          'bg-slate-800/95 border border-slate-600/80 text-white shadow-sm';
        if (active && tab.id === 'open') {
          activeCls =
            'bg-gradient-to-r from-amber-500 to-orange-500 border border-amber-300/60 text-slate-950 shadow-[0_0_16px_rgba(245,158,11,0.35)]';
        } else if (active && tab.id === 'binder') {
          activeCls =
            'bg-amber-500/15 border border-amber-400/70 text-amber-200 shadow-[0_0_14px_rgba(245,158,11,0.18)]';
        }
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => onNavigate?.('pokepacks', tab.param)}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer border ${
              active
                ? activeCls
                : 'border-transparent text-slate-300 hover:text-white hover:bg-slate-800/60'
            }`}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );

  return (
    <main className="relative isolate min-h-dvh w-full flex-1 min-w-0 bg-transparent text-slate-100 pl-mobile-nav-clearance overflow-x-hidden">
      {/* Permanent Exclusive 10-Card Mega/Primal EX Grid Background */}
      <PokePacksBackdrop />

      {/* Clean Top Utility Bar for Home & Open Packs (Matches Reference Images 1 & 3) */}
      {!isBinderView && (
        <header className="relative z-20 border-b border-white/15 bg-[#0d1422]/60 backdrop-blur-md">
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <BackButton
                onNavigate={onNavigate}
                fallbackRoute={parsed.view === 'home' ? 'home' : 'pokepacks'}
              />
              {renderTabSwitcher()}
              <HowItWorksButton modeId="pokepacks" onNavigate={onNavigate} />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#101829]/90 border border-amber-400/50 text-xs font-bold shadow-[0_0_16px_rgba(245,158,11,0.12)]">
                <Coins className="w-3.5 h-3.5 text-amber-400" />
                <span className="font-mono-num font-black text-amber-100">
                  {Number(wallet?.pokecoins || 0).toLocaleString()}
                </span>
                <span className="text-[11px] font-semibold text-amber-200/80">PokéCoins</span>
              </div>

              <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#101829]/90 border border-sky-400/45 text-xs font-bold shadow-[0_0_14px_rgba(56,189,248,0.1)]">
                <Ticket className="w-3.5 h-3.5 text-sky-300" />
                <span className="font-mono-num font-black text-sky-100">
                  {Number(wallet?.pack_tickets || 0)}
                </span>
                <span className="text-[11px] font-semibold text-sky-200/80">
                  {parsed.view === 'open' ? 'Pack Tickets' : 'Tickets'}
                </span>
              </div>

              {parsed.view === 'open' && (
                <button
                  type="button"
                  disabled={!dailyReady || openingBusy}
                  onClick={() => setDailyTriggerNonce((n) => n + 1)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-bold transition-all ${
                    dailyReady
                      ? 'bg-emerald-950/75 border-emerald-400/65 text-emerald-200 hover:bg-emerald-900/75 cursor-pointer shadow-[0_0_16px_rgba(52,211,153,0.22)]'
                      : 'bg-emerald-950/35 border-emerald-500/35 text-emerald-300/85 cursor-default'
                  }`}
                >
                  <Gift className="w-3.5 h-3.5 text-emerald-400" />
                  <span>
                    Daily Free Pack:{' '}
                    <strong className="uppercase tracking-wide">
                      {dailyReady ? 'READY TO OPEN' : 'CLAIMED TODAY'}
                    </strong>
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() => onNavigate?.('profile')}
                aria-label="Open Trainer Profile"
                className="w-8 h-8 rounded-full border border-slate-700/90 bg-slate-900 overflow-hidden flex items-center justify-center hover:border-cyan-400/70 transition-colors cursor-pointer shrink-0"
              >
                {avatarSrc ? (
                  <img src={avatarSrc} alt="" className="w-6 h-6 object-contain" />
                ) : (
                  <User className="w-4 h-4 text-slate-300" />
                )}
              </button>
            </div>
          </div>
        </header>
      )}

      <div className="relative z-10 max-w-[1440px] mx-auto px-4 sm:px-6 pt-5 space-y-5">
        {toast && (
          <div className="fixed bottom-[calc(88px+env(safe-area-inset-bottom,0px))] md:bottom-24 right-5 z-[60] px-4 py-2.5 rounded-xl bg-emerald-950/95 border border-emerald-400/65 text-xs font-bold text-emerald-200 shadow-[0_10px_30px_rgba(0,0,0,0.5)] backdrop-blur-md">
            {toast}
          </div>
        )}

        {duplicateNotice && (
          <div
            role="alert"
            aria-live="assertive"
            data-testid="pokepacks-duplicate-popup"
            onPointerMove={handleGlowPointerMove}
            onPointerLeave={handleGlowPointerLeave}
            style={{ '--glow-rgb': '245, 158, 11' }}
            className="pl-exchange-glow-surface fixed top-[max(1.25rem,env(safe-area-inset-top))] right-4 z-[60] w-[min(360px,calc(100vw-2rem))] rounded-2xl border border-amber-400/65 bg-[#0d1422]/92 backdrop-blur-xl px-4 py-3.5 shadow-[0_16px_44px_rgba(0,0,0,0.65),0_0_28px_rgba(245,158,11,0.22)]"
          >
            <div className="relative z-10 flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-amber-400/18 border border-amber-300/60 flex items-center justify-center shrink-0 mt-0.5">
                <AlertTriangle className="w-4 h-4 text-amber-300" />
              </div>
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="font-display text-sm font-black text-amber-200 tracking-wide">
                  {duplicateNotice.title}
                </div>
                <p className="text-xs font-semibold text-slate-200 leading-snug">
                  {duplicateNotice.message}
                </p>
              </div>
              <button
                type="button"
                aria-label="Dismiss duplicate notice"
                onClick={() => setDuplicateNotice(null)}
                className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 border border-white/15 text-slate-300 hover:text-white transition-colors cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {migrationPending && (
          <div className="rounded-xl border border-amber-500/45 bg-amber-950/35 px-4 py-2.5 text-xs text-amber-200">
            <strong>PokéPacks SQL Migration Ready:</strong> Run{' '}
            <code className="text-amber-100">supabase/migrations/037_pokepacks_tcg_system.sql</code>{' '}
            in your Supabase SQL Editor to activate server-authoritative PokéCoins &amp; cloud binder sync. Local persistence is active in the meantime.
          </div>
        )}

        {loading && collection.length === 0 && parsed.view !== 'home' ? (
          <div className="py-20 flex flex-col items-center justify-center gap-3 text-slate-400">
            <Loader2 className="w-8 h-8 animate-spin text-amber-400" />
            <span className="text-xs font-bold uppercase tracking-widest">
              Loading PokéPacks Vault...
            </span>
          </div>
        ) : null}

        {/* ============================================================ */}
        {/* VIEW 1: POKÉPACKS HOME (MATCHES REFERENCE IMAGE 3)           */}
        {/* ============================================================ */}
        {parsed.view === 'home' && (
          <div className="space-y-6 pl-dock-clearance">
            <section
              aria-label="PokéPacks Promotional Hero"
              className="relative overflow-hidden rounded-3xl border border-white/15 bg-[#0d1422]/60 backdrop-blur-md shadow-[0_8px_32px_rgba(0,0,0,0.45)]"
            >
              {/* Atmospheric Full-Bleed Artwork Stage with Seamless Dark Vignette */}
              <div className="relative w-full min-h-[340px] sm:min-h-[430px] lg:min-h-[470px] flex items-end overflow-hidden">
                <img
                  src="/images/pokepacks-hero.jpg"
                  alt="PokéPacks — Card Reveal featuring Mewtwo, Hoopa Unbound, and Rayquaza"
                  className="absolute inset-0 w-full h-full object-cover object-center scale-[1.01]"
                />
                {/* Soft Cinematic Blending Overlays (Matches Image 3 open cosmic presentation) */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0"
                  style={{
                    background:
                      'linear-gradient(180deg, rgba(7,12,23,0.42) 0%, rgba(7,12,23,0.06) 34%, rgba(7,12,23,0.68) 76%, #070C17 100%)',
                  }}
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0"
                  style={{
                    background:
                      'linear-gradient(90deg, #070C17 0%, rgba(7,12,23,0.22) 18%, rgba(7,12,23,0.04) 50%, rgba(7,12,23,0.22) 82%, #070C17 100%)',
                  }}
                />

                {/* Subtle Top-Left BOOSTER PACKS Label */}
                <div className="absolute top-4 left-4 sm:top-5 sm:left-6 z-10">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-amber-950/75 border border-amber-400/50 backdrop-blur-md text-[10px] font-black uppercase tracking-[0.2em] text-amber-300">
                    <Sparkles className="w-3 h-3 text-amber-400" />
                    BOOSTER PACKS
                  </span>
                </div>

                {/* Bottom Hero Title & Subtitle (Primary CTA unified in bottom dock) */}
                <div className="relative z-10 w-full px-5 sm:px-8 pb-5 pt-28 flex flex-col lg:flex-row lg:items-end justify-between gap-5">
                  <div className="space-y-1.5 max-w-xl">
                    <h1 className="font-display text-4xl sm:text-5xl font-black uppercase tracking-tight bg-gradient-to-b from-amber-100 via-amber-300 to-orange-400 bg-clip-text text-transparent drop-shadow-[0_4px_24px_rgba(245,158,11,0.35)] leading-none">
                      PokéPacks
                    </h1>
                    <p className="text-sm sm:text-base font-extrabold uppercase tracking-[0.06em] text-slate-100">
                      Rip packs, collect rare holographic cards.
                    </p>
                    <p className="text-xs sm:text-sm text-slate-300/90 leading-relaxed max-w-lg">
                      Open themed booster packs, hunt for ultra-rare secret shinies, and build your ultimate showcase binder.
                    </p>
                  </div>

                  <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#0D1526]/80 backdrop-blur-md border border-white/15 text-xs font-bold text-slate-200 shrink-0">
                    <Eye className="w-4 h-4 text-sky-300" />
                    <span>{metrics.totalCardsOwned} Cards Collected</span>
                  </div>
                </div>
              </div>
            </section>

            {/* Bottom Section: Booster Packs Row (Matches Image 3) */}
            <section aria-label="Booster Packs" className="space-y-3 px-1 sm:px-2">
              <h2 className="font-display text-sm sm:text-base font-bold text-slate-200 tracking-wide">
                Booster Packs
              </h2>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                {BOOSTER_PACKS.map((pack) => {
                  const theme = PACK_CARD_THEMES[pack.accent_theme] || PACK_CARD_THEMES.amber;
                  return (
                    <button
                      key={pack.slug}
                      type="button"
                      onClick={() => handleQuickOpenPack(pack.slug)}
                      className={`relative rounded-2xl border p-4 text-left flex items-center gap-4 transition-all duration-200 cursor-pointer group overflow-hidden ${theme.card}`}
                    >
                      <div
                        aria-hidden="true"
                        className={`pointer-events-none absolute -left-8 -top-8 w-36 h-36 rounded-full bg-gradient-to-br ${theme.glow} to-transparent blur-2xl opacity-75`}
                      />

                      {/* Foil Pack Miniature */}
                      <div
                        className={`relative z-10 w-[72px] h-[104px] rounded-xl bg-gradient-to-br ${pack.foilGradient} p-1 shadow-[0_8px_20px_rgba(0,0,0,0.45)] flex flex-col items-center justify-between shrink-0 group-hover:scale-105 transition-transform`}
                      >
                        <div className="w-full h-1.5 rounded-t bg-slate-950/45" />
                        <div className="flex-1 w-full rounded bg-slate-950/65 border border-white/20 flex items-center justify-center p-1">
                          <img
                            src={getCardArtworkUrl({
                              pokemon_id: pack.coverPokemonId,
                              is_shiny: pack.slug === 'shiny-vault',
                            })}
                            alt={pack.name}
                            className="w-12 h-12 object-contain drop-shadow-[0_0_8px_rgba(255,255,255,0.35)]"
                          />
                        </div>
                        <div className="w-full h-1.5 rounded-b bg-slate-950/45" />
                      </div>

                      <div className="relative z-10 min-w-0 flex-1 flex flex-col justify-between h-full py-0.5 space-y-2">
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-display text-base font-black text-white truncate">
                              {pack.name}
                            </span>
                            {pack.badge_label && (
                              <span
                                className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider shrink-0 ${theme.badge}`}
                              >
                                {pack.badge_label}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-300/85 line-clamp-3 leading-relaxed mt-1">
                            {pack.description}
                          </p>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-1">
                          <span className="font-mono-num text-xs font-black text-amber-300">
                            {pack.price_coins} PokéCoins
                          </span>
                          <span className="text-[11px] font-extrabold uppercase tracking-wider text-cyan-300 group-hover:translate-x-0.5 transition-transform">
                            {dailyReady ? 'FREE READY →' : 'OPEN NOW →'}
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            <PrimaryActionDock
              dockTestId="pokepacks-home-dock"
              testId="pokepacks-open-booster-btn"
              variant="amber"
              label="OPEN BOOSTER PACK"
              sublabel="Open Packs · Choose a themed set & hunt ultra-rare holos"
              icon={<PackageOpen className="w-4 h-4" />}
              onClick={() => onNavigate?.('pokepacks', 'open')}
              secondaryActions={
                <button
                  type="button"
                  onClick={() => onNavigate?.('pokepacks', 'binder')}
                  className="min-h-[46px] px-4 rounded-xl bg-sky-500/18 hover:bg-sky-500/28 border border-sky-400/75 text-sky-100 font-black text-xs uppercase tracking-wider inline-flex items-center gap-2 cursor-pointer transition-all"
                >
                  <Layers className="w-4 h-4 text-sky-300" />
                  <span>My Showcase Binder ({metrics.totalCardsOwned})</span>
                </button>
              }
            />
          </div>
        )}

        {/* ============================================================ */}
        {/* VIEW 2: BOOSTER PACK SIMULATOR (MATCHES REFERENCE IMAGE 1)   */}
        {/* ============================================================ */}
        {parsed.view === 'open' && (
          <BoosterPackSimulatorView
            initialPackSlug={preferredPackSlug}
            dailyTriggerNonce={dailyTriggerNonce}
            wallet={wallet}
            collection={collection}
            metrics={metrics}
            activity={activity}
            onOpenPack={handleOpenPack}
            onInspectCard={(entry) => setInspectedEntry(entry)}
            onGoToBinder={() => onNavigate?.('pokepacks', 'binder')}
            onAddFeaturedToBinder={handleSetFeatured}
            onClaimPull={(entry) => claimPokemon(entry, false)}
            onClaimAll={handleClaimAll}
            openingBusy={openingBusy}
            error={error}
          />
        )}

        {/* ============================================================ */}
        {/* VIEW 3: SHOWCASE BINDER (MATCHES REFERENCE IMAGE 2)          */}
        {/* ============================================================ */}
        {parsed.view === 'binder' && (
          <ShowcaseBinderView
            ownerLabel={ownerHandle}
            isReadOnly={false}
            wallet={wallet}
            collection={collection}
            binder={binder}
            metrics={metrics}
            backControl={
              <BackButton onNavigate={onNavigate} fallbackRoute="pokepacks" />
            }
            tabControl={renderTabSwitcher()}
            onOpenMorePacks={() => onNavigate?.('pokepacks', 'open')}
            onInspectCard={(entry) => setInspectedEntry(entry)}
            onOpenListingModal={(entry, type) => setListingModalState({ entry, type })}
            onRequestDeleteCard={(entry) => setDeleteTargetEntry(entry)}
            onSetFeatured={handleSetFeatured}
            onToggleProfileShowcase={handleToggleProfileShowcase}
            onTogglePublicBinder={handleTogglePublicBinder}
            onShareBinder={handleShareBinder}
            sharedNotice={sharedNotice}
            onOpenSquadPicker={() => setPickerOpen(true)}
            onAddCardToSquad={handleAddCardToSquad}
            onRemoveFromSquad={removeFromSquad}
            squad={activeSquad}
          />
        )}

        {/* VIEW 4: PUBLIC / COMMUNITY SHARED BINDER (/pokepacks/binder/:userId) */}
        {parsed.view === 'public-binder' &&
          (publicBinderData?.isPrivate ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2.5">
                <BackButton onNavigate={onNavigate} fallbackRoute="pokepacks" />
                {renderTabSwitcher()}
              </div>
              <div className="rounded-2xl border border-slate-800 bg-[#0B1222]/90 p-12 text-center space-y-2">
                <h2 className="font-display text-xl font-black text-white">
                  This Showcase Binder Is Private
                </h2>
                <p className="text-xs text-slate-400">
                  The owner has restricted public sharing on their PokéPacks binder.
                </p>
              </div>
            </div>
          ) : (
            <ShowcaseBinderView
              ownerLabel={
                publicBinderData?.owner?.username
                  ? `@${publicBinderData.owner.username}`
                  : publicBinderData?.owner?.display_name || '@trainer'
              }
              isReadOnly
              wallet={wallet}
              collection={publicBinderData?.collection || []}
              binder={publicBinderData?.binder}
              metrics={metrics}
              backControl={
                <BackButton onNavigate={onNavigate} fallbackRoute="pokepacks" />
              }
              tabControl={renderTabSwitcher()}
              onInspectCard={(entry) => setInspectedEntry(entry)}
              onShareBinder={handleShareBinder}
              sharedNotice={sharedNotice}
            />
          ))}
      </div>

      <PokemonPickerModal
        open={pickerOpen}
        candidates={POKEPACK_CARDS}
        onClose={() => setPickerOpen(false)}
        onPick={handlePickerPick}
      />

      {/* Card Full-Art Inspector Modal */}
      {inspectedEntry && (
        <CardInspectorModal
          entry={inspectedEntry}
          isReadOnly={parsed.view === 'public-binder'}
          onClose={() => setInspectedEntry(null)}
          onSetFeatured={handleSetFeatured}
          onOpenListing={(entry, type) => setListingModalState({ entry, type })}
          onRequestDelete={(entry) => {
            setInspectedEntry(null);
            setDeleteTargetEntry(entry);
          }}
        />
      )}

      {/* List on PokéAuction / Trade Modal */}
      {listingModalState && (
        <CardMarketListingModal
          entry={listingModalState.entry}
          initialType={listingModalState.type}
          onClose={() => setListingModalState(null)}
          onSubmitListing={handleSubmitListing}
        />
      )}

      {/* Confirm Delete Card Modal */}
      {deleteTargetEntry?.card && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirm Delete Card"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-md p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget && !deleteBusy) setDeleteTargetEntry(null);
          }}
        >
          <div className="w-full max-w-md rounded-2xl border border-rose-500/55 bg-[#0B1222] p-5 shadow-2xl space-y-4">
            <div className="space-y-1">
              <div className="text-[10px] font-black uppercase tracking-widest text-rose-300">
                Delete Card From Binder
              </div>
              <h3 className="font-display text-lg font-black text-white">
                Delete {deleteTargetEntry.card.name}?
              </h3>
              <p className="text-xs text-slate-400">
                {deleteTargetEntry.card.card_number} • {deleteTargetEntry.card.set_name}
              </p>
            </div>

            <div className="rounded-xl border border-amber-400/35 bg-amber-950/25 p-3 text-xs text-amber-100">
              Deleting this copy removes it from your Showcase Binder and grants{' '}
              <strong className="text-amber-300 font-mono-num">
                +{computeCardSalvageValue(deleteTargetEntry.card)} PokéCoins
              </strong>{' '}
              salvage value.
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={deleteBusy}
                onClick={() => setDeleteTargetEntry(null)}
                className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleteBusy}
                onClick={handleConfirmDeleteCard}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-black cursor-pointer"
              >
                {deleteBusy
                  ? 'Deleting...'
                  : `Yes, Delete (+${computeCardSalvageValue(deleteTargetEntry.card)} 🪙)`}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
