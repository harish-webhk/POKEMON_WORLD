import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Brain,
  Bug,
  Coins,
  Droplets,
  Feather,
  Flame,
  Ghost,
  Globe2,
  History,
  Layers,
  Leaf,
  Lock,
  Moon,
  Mountain,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Snowflake,
  Sparkles,
  Swords,
  Ticket,
  Trash2,
  Users,
  Zap,
} from 'lucide-react';
import BackButton from '../components/BackButton.jsx';
import HowItWorksButton from '../components/tutorials/HowItWorksButton.jsx';
import AudioControls from '../components/AudioControls.tsx';
import ExchangeBackdrop from '../components/exchange/ExchangeBackdrop.tsx';
import PrimaryActionDock from '../components/ui/PrimaryActionDock.tsx';
import CreateGtsListingPanel from '../components/exchange/CreateGtsListingPanel.jsx';
import DirectLinkTradeTab from '../components/exchange/DirectLinkTradeTab.jsx';
import TradeEvolutionModal from '../components/exchange/TradeEvolutionModal.jsx';
import TradeHistoryTab from '../components/exchange/TradeHistoryTab.jsx';
import TradeNotificationBell from '../components/exchange/TradeNotificationBell.jsx';
import TradeReceiptView from '../components/exchange/TradeReceiptView.jsx';
import WonderTradePortalTab from '../components/exchange/WonderTradePortalTab.jsx';
import {
  CAPSULE_BUBBLES,
  getCapsuleAccent,
  handleGlowPointerLeave,
  handleGlowPointerMove,
} from '../components/exchange/exchangeCapsuleHelpers.js';
import {
  playCapsuleSelect,
  playEvolutionChime,
  playSwapConfirm,
  playTabSwitch,
} from '../audio/exchangeSfx.ts';
import { TYPE_STYLES } from '../data/pokemonMeta.js';
import {
  getTradeEligibility,
  getTradeEvolutionPreview,
  matchesGtsRequirements,
} from '../exchange/pokeexchangeEngine.js';
import { useAuth } from '../hooks/useAuth.jsx';
import { usePokemonStorage } from '../hooks/usePokemonStorage.jsx';
import { playSound } from '../services/soundManager.js';
import {
  playPokemonCry,
  playSfx,
  playWonderCelebrateSfx,
  playWonderWarpSfx,
} from '../lib/audioEngine.ts';
import { useTradeNotifications } from '../hooks/useTradeNotifications.jsx';
import {
  cancelDirectTradeRoom,
  cancelGtsListing,
  createDirectTradeRoom,
  createGtsListing,
  executeGtsTrade,
  executeWonderTrade,
  fetchDirectTradeRoom,
  fetchGtsListings,
  fetchTradeReceiptById,
  finalizeDirectTradeRoom,
  joinDirectTradeRoom,
  loadTradeHistory,
  rollSoloPracticePartnerOffer,
  subscribeDirectTradeRoom,
  subscribeGtsListings,
  updateDirectTradeOffer,
} from '../services/pokeexchangeService.js';

const GTS_TYPE_OPTIONS = [
  'any',
  'fire',
  'water',
  'electric',
  'grass',
  'ghost',
  'dragon',
  'psychic',
  'fighting',
  'dark',
  'steel',
  'bug',
  'ice',
  'rock',
  'flying',
  'fairy',
];

const REGION_OPTIONS = [
  { id: 'all', label: 'ALL REGIONS' },
  { id: 'kanto', label: 'Kanto (#001–151)', min: 1, max: 151 },
  { id: 'johto', label: 'Johto (#152–251)', min: 152, max: 251 },
  { id: 'hoenn', label: 'Hoenn (#252–386)', min: 252, max: 386 },
  { id: 'sinnoh', label: 'Sinnoh (#387–493)', min: 387, max: 493 },
  { id: 'unova', label: 'Unova (#494–649)', min: 494, max: 649 },
  { id: 'kalos', label: 'Kalos (#650–721)', min: 650, max: 721 },
  { id: 'alola', label: 'Alola+ (#722+)', min: 722, max: 99999 },
];

const DEFAULT_GLOBAL_TICKER_SWAPS = [
  'Trainer_Gary swapped Machoke → Machamp with Trainer_Red',
  'Trainer_Dawn swapped Porygon → Porygon2',
  'Trainer_Brock traded Scyther → Scizor with @SteelCynthia',
  '@ShadowKoga linked Haunter → Gengar via Global Trade Station',
  '@WallaceHoenn evolved Feebas → Milotic in Wonder Trade Portal',
  '@SabrinaLab swapped Kadabra → Alakazam with @AuraRiley',
];

const TYPE_ICON_MAP = {
  fire: Flame,
  water: Droplets,
  electric: Zap,
  grass: Leaf,
  ghost: Ghost,
  psychic: Brain,
  dragon: Sparkles,
  dark: Moon,
  steel: Shield,
  fighting: Swords,
  bug: Bug,
  ice: Snowflake,
  rock: Mountain,
  ground: Mountain,
  flying: Feather,
  fairy: Sparkles,
};

function getRegionMatch(speciesId, regionId) {
  if (!regionId || regionId === 'all') return true;
  const reg = REGION_OPTIONS.find((r) => r.id === regionId);
  if (!reg) return true;
  const sid = Number(speciesId || 0);
  return sid >= reg.min && sid <= reg.max;
}

function formatShortTime(iso) {
  if (!iso) return 'Just now';
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return 'Just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

function TypeIconPill({ typeName }) {
  const key = String(typeName || '').toLowerCase();
  const style = TYPE_STYLES[key] || TYPE_STYLES.normal;
  const Icon = TYPE_ICON_MAP[key] || Sparkles;
  return (
    <span
      title={`${style.label} Type`}
      className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${style.bg} ${style.border} ${style.text}`}
    >
      <Icon className="w-4 h-4" />
    </span>
  );
}

export default function PokeExchangePage({ param = null, onNavigate }) {
  const { user, profile, isRegistered } = useAuth();
  const {
    caughtList,
    caughtSpeciesIds,
    pokecoins,
    completeTradeSwap,
    reconcileTradedPokemonFromHistory,
    addToSquad,
    pendingTradePokemonId,
    setPendingTradePokemonId,
  } = usePokemonStorage();
  const { pushNotification, refreshNotifications } = useTradeNotifications();

  // Reconcile any completed trade receipts missing from PokéBox immediately on /exchange mount
  useEffect(() => {
    void reconcileTradedPokemonFromHistory?.();
  }, [reconcileTradedPokemonFromHistory]);

  const receiptIdFromParam = useMemo(() => {
    const raw = String(param || '').trim();
    if (raw.startsWith('receipt/')) return raw.slice('receipt/'.length) || null;
    return null;
  }, [param]);

  const trainerName =
    profile?.display_name ||
    profile?.username ||
    user?.email?.split('@')[0] ||
    'Trainer';

  const [activeTab, setActiveTab] = useState('gts'); // 'gts' | 'direct' | 'wonder' | 'history'
  const [activeReceipt, setActiveReceipt] = useState(null);
  const [receiptLoading, setReceiptLoading] = useState(false);
  const [toast, setToast] = useState(null);
  const [tradeResult, setTradeResult] = useState(null);

  // GTS state
  const [gtsListings, setGtsListings] = useState([]);
  const [gtsLoading, setGtsLoading] = useState(false);
  const [gtsSearch, setGtsSearch] = useState('');
  const [gtsTypeFilter, setGtsTypeFilter] = useState('any');
  const [gtsRegionFilter, setGtsRegionFilter] = useState('all');
  const [gtsSpeciesFilter, setGtsSpeciesFilter] = useState('all');
  const [gtsGroupByPokemon, setGtsGroupByPokemon] = useState(false);
  const [gtsEvoOnly, setGtsEvoOnly] = useState(false);
  const [gtsSortBy, setGtsSortBy] = useState('recent');
  const [showPostForm, setShowPostForm] = useState(false);
  const [postPokemonId, setPostPokemonId] = useState('');
  const [postWantedType, setPostWantedType] = useState('any');
  const [postWantedName, setPostWantedName] = useState('');
  const [postWantedMinCp, setPostWantedMinCp] = useState(0);
  const [postNote, setPostNote] = useState('');
  const [acceptingListing, setAcceptingListing] = useState(null);
  const [selectedGtsOfferId, setSelectedGtsOfferId] = useState('');
  const [busyAction, setBusyAction] = useState(false);

  // Trade Pass counter (refills cleanly when low so trading stays fluid)
  const [tradePasses, setTradePasses] = useState(4);

  // Wonder Trade 4-stage state machine ('idle' | 'spinning' | 'celebrating' | 'revealed')
  const [wonderSelectedId, setWonderSelectedId] = useState('');
  const [wonderSpinning, setWonderSpinning] = useState(false);
  const [wonderPhase, setWonderPhase] = useState('idle');
  const [wonderSpinHalf, setWonderSpinHalf] = useState('outgoing');
  const [wonderActiveSwap, setWonderActiveSwap] = useState(null);
  const wonderTimersRef = useRef([]);
  const wonderInFlightRef = useRef(false);

  const clearWonderTimers = () => {
    wonderTimersRef.current.forEach((id) => window.clearTimeout(id));
    wonderTimersRef.current = [];
  };

  // Direct 1v1 Room state
  const [room, setRoom] = useState(null);
  const [myRoomRole, setMyRoomRole] = useState('host'); // 'host' | 'guest'
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [joinError, setJoinError] = useState(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [linkTradeAnim, setLinkTradeAnim] = useState(null);
  const animTimersRef = useRef([]);
  const completedRoomIdsRef = useRef(new Set());

  const clearAnimTimers = () => {
    animTimersRef.current.forEach((id) => window.clearTimeout(id));
    animTimersRef.current = [];
  };

  useEffect(
    () => () => {
      clearAnimTimers();
      clearWonderTimers();
    },
    []
  );

  const triggerLinkTradeAnimation = ({ mySent, res, stored }) => {
    clearAnimTimers();
    const finalResult = { ...res, receivedPokemon: stored };
    const baseAnim = {
      mySent,
      myReceived: stored,
      partnerName: res.partnerName,
      evolved: Boolean(res.evolved),
      fromName: res.fromName,
      toName: res.toName,
      finalResult,
    };

    setLinkTradeAnim({ ...baseAnim, phase: 'dematerialize' });
    animTimersRef.current = [
      window.setTimeout(() => {
        setLinkTradeAnim((prev) => (prev ? { ...prev, phase: 'beam' } : prev));
      }, 820),
      window.setTimeout(() => {
        setLinkTradeAnim((prev) => (prev ? { ...prev, phase: 'materialize' } : prev));
      }, 2520),
      window.setTimeout(() => {
        setLinkTradeAnim((prev) => (prev ? { ...prev, phase: 'celebrate' } : prev));
      }, 3360),
    ];
  };

  const handleDismissTradeAnim = () => {
    const current = linkTradeAnim;
    clearAnimTimers();
    setLinkTradeAnim(null);
    setRoom(null);
    if (current?.finalResult) {
      setTradeResult({
        ...current.finalResult,
        sentPokemon: current.mySent || current.finalResult.sentPokemon,
        skipWarp: true,
      });
    }
  };

  // Trade History state
  const [historyList, setHistoryList] = useState([]);

  const showToast = (text, tone = 'info') => {
    setToast({ text, tone });
    window.setTimeout(() => setToast(null), 3200);
  };

  const tradeablePokemon = useMemo(
    () => caughtList.filter((p) => getTradeEligibility(p).eligible),
    [caughtList]
  );

  // Pre-select Pokémon when coming from `/squad` Inspector "Trade on PokéExchange"
  useEffect(() => {
    if (!pendingTradePokemonId) return;
    const match = caughtList.find((p) => p.id === pendingTradePokemonId);
    if (match && getTradeEligibility(match).eligible) {
      setPostPokemonId(match.id);
      setWonderSelectedId(match.id);
      setShowPostForm(true);
      setActiveTab('gts');
    }
    setPendingTradePokemonId?.(null);
  }, [pendingTradePokemonId, caughtList, setPendingTradePokemonId]);

  const refreshGts = async () => {
    setGtsLoading(true);
    try {
      const list = await fetchGtsListings({ isRegistered });
      setGtsListings(list);
    } finally {
      setGtsLoading(false);
    }
  };

  const refreshHistory = async () => {
    const items = await loadTradeHistory({ userId: user?.id, isRegistered });
    setHistoryList(items);
  };

  // Load shared GTS listings & subscribe to Realtime updates; reset account-scoped state on account switch
  useEffect(() => {
    setRoom(null);
    setAcceptingListing(null);
    setSelectedGtsOfferId('');
    setPostPokemonId('');
    refreshGts();
    refreshHistory();

    const unsubscribeGts = subscribeGtsListings(() => {
      refreshGts();
    });
    return () => {
      unsubscribeGts?.();
    };
  }, [user?.id, isRegistered]);

  // Load dedicated Trade Receipt whenever URL points to /exchange/receipt/:id
  useEffect(() => {
    if (!receiptIdFromParam) {
      setActiveReceipt(null);
      setReceiptLoading(false);
      return undefined;
    }
    let cancelled = false;
    setActiveTab('history');
    setReceiptLoading(true);
    (async () => {
      try {
        const fetched = await fetchTradeReceiptById({
          receiptId: receiptIdFromParam,
          userId: user?.id,
          isRegistered,
        });
        if (!cancelled) {
          setActiveReceipt(fetched);
        }
      } finally {
        if (!cancelled) setReceiptLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [receiptIdFromParam, user?.id, isRegistered]);

  // Realtime + polling fallback listener for active Direct 1v1 room
  useEffect(() => {
    if (!room?.id || room.is_local) return undefined;

    const handleRoomUpdate = async (updated) => {
      if (!updated) return;
      if (updated.status === 'cancelled') {
        setRoom(null);
        showToast('The 1v1 Link Trade room was cancelled.', 'info');
        return;
      }
      if (updated.status === 'completed' && !completedRoomIdsRef.current.has(updated.id)) {
        completedRoomIdsRef.current.add(updated.id);
        setRoom(updated);
        try {
          const mySent = myRoomRole === 'host' ? updated.host_offer_snapshot : updated.guest_offer_snapshot;
          const res = await finalizeDirectTradeRoom({
            room: updated,
            myRole: myRoomRole,
            userId: user?.id,
            trainerName,
            isRegistered,
          });
          const outgoingId =
            myRoomRole === 'host' ? updated.host_offer_caught_id : updated.guest_offer_caught_id;
          const stored = await completeTradeSwap({
            outgoingId,
            incomingPokemon: res.receivedPokemon,
            persistedViaRpc: true,
          });
          triggerLinkTradeAnimation({ mySent, res, stored });
          await refreshHistory();
        } catch {
          // Already finalized
        }
        return;
      }
      setRoom((prev) => {
        if (!prev) return updated;
        if (
          prev.updated_at === updated.updated_at &&
          prev.status === updated.status &&
          prev.guest_user_id === updated.guest_user_id &&
          prev.host_confirmed === updated.host_confirmed &&
          prev.guest_confirmed === updated.guest_confirmed &&
          prev.host_offer_caught_id === updated.host_offer_caught_id &&
          prev.guest_offer_caught_id === updated.guest_offer_caught_id
        ) {
          return prev;
        }
        return updated;
      });
    };

    const unsubscribe = subscribeDirectTradeRoom(room.id, handleRoomUpdate);
    const pollId = window.setInterval(async () => {
      const latest = await fetchDirectTradeRoom(room.id);
      if (latest) handleRoomUpdate(latest);
    }, 2500);

    return () => {
      unsubscribe?.();
      window.clearInterval(pollId);
    };
  }, [room?.id, room?.is_local, myRoomRole, user?.id, trainerName, isRegistered]);

  const activeListedKeys = useMemo(() => {
    const keys = new Set();
    for (const item of gtsListings) {
      const ownerId = item.seller_user_id || item.seller_id;
      const isMine =
        (user?.id && ownerId === user.id) || (!isRegistered && ownerId === 'local-trainer');
      if (!isMine) continue;
      if (item.offered_pokemon_id) keys.add(String(item.offered_pokemon_id));
      const snap = item.offered_snapshot || {};
      if (snap.id) keys.add(String(snap.id));
      if (snap.origin_key) keys.add(String(snap.origin_key));
    }
    return keys;
  }, [gtsListings, user?.id, isRegistered]);

  const gtsSpeciesOptions = useMemo(() => {
    const map = new Map();
    for (const item of gtsListings) {
      const snap = item.offered_snapshot || {};
      const displayName = String(snap.display_name || snap.name || 'Pokémon').trim();
      const key = displayName.toLowerCase();
      const sid = Number(snap.species_id || snap.pokemon_id || 25);
      const existing = map.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(key, {
          key,
          displayName,
          speciesId: sid,
          artworkUrl:
            snap.artwork_url ||
            `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${sid}.png`,
          count: 1,
        });
      }
    }
    return Array.from(map.values()).sort(
      (a, b) => b.count - a.count || a.displayName.localeCompare(b.displayName)
    );
  }, [gtsListings]);

  const filteredGts = useMemo(() => {
    const list = gtsListings.filter((item) => {
      const snap = item.offered_snapshot || {};
      if (gtsSpeciesFilter !== 'all') {
        const key = String(snap.display_name || snap.name || '').trim().toLowerCase();
        if (key !== gtsSpeciesFilter) return false;
      }
      if (gtsTypeFilter !== 'any') {
        if (snap.primary_type !== gtsTypeFilter && snap.secondary_type !== gtsTypeFilter) {
          return false;
        }
      }
      if (!getRegionMatch(snap.species_id || snap.pokemon_id, gtsRegionFilter)) {
        return false;
      }
      if (gtsEvoOnly && !getTradeEvolutionPreview(snap)) {
        return false;
      }
      const q = gtsSearch.trim().toLowerCase();
      if (q) {
        const hay = `${snap.display_name || ''} ${snap.primary_type || ''} ${snap.secondary_type || ''} ${item.seller_display_name || ''} ${item.wanted_type || ''} ${item.wanted_species_name || ''} ${item.note || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (gtsSortBy === 'cp_desc') {
      return [...list].sort(
        (a, b) => Number(b.offered_snapshot?.cp || 0) - Number(a.offered_snapshot?.cp || 0)
      );
    }
    if (gtsSortBy === 'cp_asc') {
      return [...list].sort(
        (a, b) => Number(a.offered_snapshot?.cp || 0) - Number(b.offered_snapshot?.cp || 0)
      );
    }
    return list;
  }, [
    gtsListings,
    gtsSpeciesFilter,
    gtsTypeFilter,
    gtsRegionFilter,
    gtsEvoOnly,
    gtsSearch,
    gtsSortBy,
  ]);

  const groupedGtsListings = useMemo(() => {
    const map = new Map();
    for (const listing of filteredGts) {
      const snap = listing.offered_snapshot || {};
      const displayName = String(snap.display_name || snap.name || 'Pokémon').trim();
      const key = displayName.toLowerCase();
      const sid = Number(snap.species_id || snap.pokemon_id || 25);
      const cp = Number(snap.cp || 0);
      const existing = map.get(key);
      if (existing) {
        existing.listings.push(listing);
        if (cp > existing.topCp) existing.topCp = cp;
      } else {
        map.set(key, {
          key,
          displayName,
          speciesId: sid,
          primaryType: snap.primary_type || 'normal',
          secondaryType: snap.secondary_type || null,
          artworkUrl:
            snap.artwork_url ||
            `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${sid}.png`,
          topCp: cp,
          listings: [listing],
        });
      }
    }
    return Array.from(map.values()).sort(
      (a, b) => b.listings.length - a.listings.length || b.topCp - a.topCp
    );
  }, [filteredGts]);

  const myActiveListingsCount = useMemo(
    () =>
      gtsListings.filter((l) => {
        const ownerId = l.seller_user_id || l.seller_id;
        return (user?.id && ownerId === user.id) || (!isRegistered && ownerId === 'local-trainer');
      }).length,
    [gtsListings, user?.id, isRegistered]
  );

  const tickerEntries = useMemo(() => {
    const ownEntries = historyList.slice(0, 6).map((h) =>
      h.evolvedTo
        ? `${trainerName} swapped ${h.evolvedFrom} → ${h.evolvedTo} with ${h.partnerName}`
        : `${trainerName} traded ${h.sentPokemon?.display_name || 'Pokémon'} for ${h.receivedPokemon?.display_name || 'Pokémon'} with ${h.partnerName}`
    );
    const merged = [...ownEntries, ...DEFAULT_GLOBAL_TICKER_SWAPS];
    return [...merged, ...merged];
  }, [historyList, trainerName]);

  // ============================================================
  // GTS HANDLERS
  // ============================================================
  const handleCreateGtsListing = async (e) => {
    e.preventDefault();
    const chosen = tradeablePokemon.find((p) => p.id === postPokemonId) || tradeablePokemon[0];
    if (!chosen) {
      showToast('No trade-eligible Pokémon available. Unlock or remove one from Squad first.', 'error');
      return;
    }
    setBusyAction(true);
    try {
      await createGtsListing({
        offeredPokemon: chosen,
        wantedSpeciesName: postWantedName || null,
        wantedType: postWantedType,
        wantedMinCp: Number(postWantedMinCp || 0),
        note: postNote,
        userId: user?.id,
        sellerName: trainerName,
        isRegistered,
      });
      setShowPostForm(false);
      setPostNote('');
      setPostWantedName('');
      playSwapConfirm();
      playSound('trade.listing.created', { forceGesture: true });
      showToast(`Listed ${chosen.nickname || chosen.display_name} on the Global Trade Station!`, 'success');
      await refreshGts();
    } catch (err) {
      playSound('ui.error');
      showToast(err?.message || 'Could not post listing.', 'error');
    } finally {
      setBusyAction(false);
    }
  };

  const handleCancelListing = async (listingId) => {
    setBusyAction(true);
    try {
      await cancelGtsListing({ listingId, userId: user?.id, isRegistered });
      showToast('GTS listing cancelled.', 'info');
      await refreshGts();
    } catch (err) {
      showToast(err?.message || 'Could not cancel listing.', 'error');
    } finally {
      setBusyAction(false);
    }
  };

  const eligibleForAcceptingListing = useMemo(() => {
    if (!acceptingListing) return [];
    return tradeablePokemon.filter((p) => matchesGtsRequirements(acceptingListing, p));
  }, [acceptingListing, tradeablePokemon]);

  const handleExecuteGtsSwap = async () => {
    if (!acceptingListing) return;
    const myOffer =
      eligibleForAcceptingListing.find((p) => p.id === selectedGtsOfferId) ||
      eligibleForAcceptingListing[0];
    if (!myOffer) {
      showToast('No unlocked Pokémon in your box matches this listing.', 'error');
      return;
    }
    setBusyAction(true);
    try {
      const res = await executeGtsTrade({
        listing: acceptingListing,
        myOfferedPokemon: myOffer,
        buyerName: trainerName,
        userId: user?.id,
        isRegistered,
      });
      const incomingSpeciesId = Number(
        res.receivedPokemon?.species_id || res.receivedPokemon?.pokemon_id || 0
      );
      const isNewDexEntry =
        incomingSpeciesId > 0 && !(caughtSpeciesIds || []).includes(incomingSpeciesId);
      const stored = await completeTradeSwap({
        outgoingId: myOffer.id,
        incomingPokemon: res.receivedPokemon,
        persistedViaRpc: res.persistedViaRpc,
      });
      setTradePasses((prev) => (prev > 1 ? prev - 1 : 4));
      setAcceptingListing(null);
      setSelectedGtsOfferId('');
      playSwapConfirm();
      if (res.evolved) {
        playEvolutionChime();
      }
      setTradeResult({
        ...res,
        sentPokemon: myOffer,
        receivedPokemon: stored,
        isNewDexEntry,
      });
      if (res.notification) {
        pushNotification(res.notification);
      } else {
        refreshNotifications({ announceUnread: true });
      }
      await Promise.all([refreshGts(), refreshHistory()]);
    } catch (err) {
      showToast(err?.message || 'Trade failed.', 'error');
    } finally {
      setBusyAction(false);
    }
  };

  // ============================================================
  // WONDER TRADE HANDLER (4-STAGE STATE MACHINE + ATOMIC SWAP)
  // ============================================================
  const handleSelectWonderPokemon = (pokemonId) => {
    if (wonderInFlightRef.current || wonderPhase === 'spinning') return;
    clearWonderTimers();
    playCapsuleSelect();
    setWonderSelectedId(pokemonId);
    setWonderActiveSwap(null);
    setWonderPhase('idle');
    setWonderSpinHalf('outgoing');
  };

  const handleClaimWonderReward = () => {
    if (!wonderActiveSwap?.receivedPokemon) return;
    playSwapConfirm();
    setWonderActiveSwap((prev) => (prev ? { ...prev, claimed: true } : prev));
    setWonderPhase('revealed');
    showToast(
      `${wonderActiveSwap.receivedPokemon.display_name} claimed & saved in My Pokémon!`,
      'success'
    );
  };

  const handleResetWonderTrade = () => {
    if (wonderInFlightRef.current || wonderPhase === 'spinning') return;
    clearWonderTimers();
    playTabSwitch();
    setWonderActiveSwap(null);
    setWonderPhase('idle');
    setWonderSpinHalf('outgoing');
  };

  const handleStartWonderTrade = async (explicitPokemon = null) => {
    if (wonderInFlightRef.current || wonderPhase === 'spinning' || busyAction) return;

    if ((caughtList || []).length <= 1) {
      showToast('You must keep at least 1 Pokémon in My Pokémon before trading!', 'error');
      return;
    }

    const chosen =
      explicitPokemon ||
      tradeablePokemon.find((p) => p.id === wonderSelectedId) ||
      tradeablePokemon[0];
    if (!chosen) {
      showToast('Select an unlocked Pokémon from your PokéBox to Wonder Trade!', 'error');
      return;
    }

    const tradeId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `wonder-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;

    clearWonderTimers();
    wonderInFlightRef.current = true;
    setWonderSpinning(true);
    setBusyAction(true);
    setWonderPhase('spinning');
    setWonderSpinHalf('outgoing');
    setWonderActiveSwap({
      tradeId,
      sentPokemon: chosen,
      receivedPokemon: null,
      claimed: false,
    });

    // Play pressurized capsule seal + swirling cosmic warp whoosh SFX
    playSwapConfirm();
    playWonderWarpSfx();

    const spinStartedAt = Date.now();
    const SPIN_MIDPOINT_MS = 900;
    const SPIN_TOTAL_MS = 1800;
    const CELEBRATION_MS = 920;

    try {
      // Execute atomic swap using idempotent tradeId while the 3D portal spins
      const res = await executeWonderTrade({
        myOfferedPokemon: chosen,
        tradeId,
        userId: user?.id,
        trainerName,
        isRegistered,
      });

      const incomingSpeciesId = Number(
        res.receivedPokemon?.species_id || res.receivedPokemon?.pokemon_id || 0
      );
      const isNewDexEntry =
        incomingSpeciesId > 0 && !(caughtSpeciesIds || []).includes(incomingSpeciesId);

      // Persist received Pokémon atomically & remove sent Pokémon from My Pokémon
      const stored = await completeTradeSwap({
        outgoingId: chosen.id,
        incomingPokemon: res.receivedPokemon,
      });

      const resolvedSwap = {
        tradeId,
        sentPokemon: chosen,
        receivedPokemon: stored,
        rarity: res.rarity,
        evolved: Boolean(res.evolved),
        fromName: res.fromName,
        toName: res.toName,
        partnerName: res.partnerName,
        isNewDexEntry,
        claimed: false,
      };

      // Stage incoming specimen into state so midpoint silhouette appears seamlessly at ~0.9s
      const elapsedAfterSwap = Date.now() - spinStartedAt;
      const waitForMidpoint = Math.max(0, SPIN_MIDPOINT_MS - elapsedAfterSwap);
      if (waitForMidpoint > 0) {
        await new Promise((r) => {
          const tid = window.setTimeout(r, waitForMidpoint);
          wonderTimersRef.current.push(tid);
        });
      }
      setWonderActiveSwap(resolvedSwap);
      setWonderSpinHalf('incoming');

      // Finish deceleration arc (~1.8s total spin) before bursting into celebration & reveal
      const remainingSpin = Math.max(0, SPIN_TOTAL_MS - (Date.now() - spinStartedAt));
      if (remainingSpin > 0) {
        await new Promise((r) => {
          const tid = window.setTimeout(r, remainingSpin);
          wonderTimersRef.current.push(tid);
        });
      }

      setWonderSelectedId('');
      setWonderSpinning(false);
      setBusyAction(false);
      wonderInFlightRef.current = false;
      setWonderPhase('celebrating');

      // Trigger layered celebration chime + evolution harmonic arpeggio + authentic Pokémon cry
      playWonderCelebrateSfx();
      if (resolvedSwap.evolved) {
        playEvolutionChime();
      }
      if (incomingSpeciesId > 0) {
        const cryTid = window.setTimeout(() => {
          playPokemonCry(incomingSpeciesId, 0.95);
        }, 260);
        wonderTimersRef.current.push(cryTid);
      }

      if (res.notification) {
        pushNotification(res.notification);
      } else {
        refreshNotifications({ announceUnread: true });
      }
      void refreshHistory();

      // Transition from celebrating burst into steady revealed stage after ~0.9s
      const revealTid = window.setTimeout(() => {
        setWonderPhase((prev) => (prev === 'celebrating' ? 'revealed' : prev));
      }, CELEBRATION_MS);
      wonderTimersRef.current.push(revealTid);
    } catch (err) {
      clearWonderTimers();
      wonderInFlightRef.current = false;
      setWonderSpinning(false);
      setBusyAction(false);
      setWonderPhase('idle');
      setWonderSpinHalf('outgoing');
      setWonderActiveSwap(null);
      showToast(err?.message || 'Wonder Trade failed.', 'error');
    }
  };

  // ============================================================
  // DIRECT 1v1 TRADE ROOM HANDLERS
  // ============================================================
  const handleHostDirectRoom = async (initialOffer = null) => {
    setBusyAction(true);
    try {
      let created = await createDirectTradeRoom({
        hostUserId: user?.id,
        hostName: trainerName,
        isRegistered,
      });
      const defaultPick = initialOffer || tradeablePokemon[0] || null;
      if (defaultPick) {
        const withOffer = await updateDirectTradeOffer({
          room: created,
          role: 'host',
          pokemon: defaultPick,
          confirmed: false,
          userId: user?.id,
        });
        if (withOffer) created = withOffer;
      }
      setRoom(created);
      setMyRoomRole('host');
      showToast(
        `Room ${created.invite_code} open! Share the code or invite a Practice Partner.`,
        'success'
      );
      return created;
    } catch (err) {
      showToast(err?.message || 'Could not host room.', 'error');
      return null;
    } finally {
      setBusyAction(false);
    }
  };

  const handleJoinDirectRoom = async (codeOverride) => {
    const targetCode = typeof codeOverride === 'string' ? codeOverride : joinCodeInput;
    setJoinError(null);
    if (!targetCode?.trim()) {
      const msg = 'Enter a valid 4-character room code (e.g. TRADE-9KVY).';
      setJoinError(msg);
      showToast(msg, 'error');
      return;
    }
    setBusyAction(true);
    try {
      const joined = await joinDirectTradeRoom({
        inviteCode: targetCode,
        guestUserId: user?.id,
        guestName: trainerName,
        isRegistered,
      });
      setRoom(joined);
      setMyRoomRole((joined.host_user_id || joined.host_id) === user?.id ? 'host' : 'guest');
      setJoinCodeInput('');
      setJoinError(null);
      showToast(`Connected to Trade Room ${joined.invite_code}!`, 'success');
    } catch (err) {
      const msg = err?.message || 'Unable to join room.';
      setJoinError(msg);
      showToast(msg, 'error');
    } finally {
      setBusyAction(false);
    }
  };

  const handleInvitePracticePartner = async () => {
    let activeRoom = room;
    if (!activeRoom) {
      activeRoom = await handleHostDirectRoom();
      if (!activeRoom) return;
    }
    const excludeId = activeRoom.host_offer_snapshot?.species_id || 0;
    const rolled = rollSoloPracticePartnerOffer(excludeId);
    setRoom((prev) => {
      const base = prev || activeRoom;
      return {
        ...base,
        is_local: true,
        status: 'negotiating',
        guest_id: 'practice-partner',
        guest_display_name: rolled.partnerName,
        guest_offer_caught_id: `partner-${Date.now()}`,
        guest_offer_snapshot: rolled.pokemon,
        guest_confirmed: true,
      };
    });
    showToast(`${rolled.partnerName} joined with ${rolled.pokemon.display_name}!`, 'success');
  };

  const handleSelectDirectOffer = async (pokemon) => {
    if (!room) {
      await handleHostDirectRoom(pokemon);
      return;
    }
    const updated = await updateDirectTradeOffer({
      room,
      role: myRoomRole,
      pokemon,
      confirmed: false,
      userId: user?.id,
    });
    if (updated) setRoom(updated);
  };

  const handleToggleDirectReady = async () => {
    if (!room) return;
    const currentConfirmed = myRoomRole === 'host' ? Boolean(room.host_confirmed) : Boolean(room.guest_confirmed);
    const currentOffer = myRoomRole === 'host' ? room.host_offer_snapshot : room.guest_offer_snapshot;
    if (!currentOffer) return;
    const pokemonObj =
      caughtList.find(
        (p) => p.id === (myRoomRole === 'host' ? room.host_offer_caught_id : room.guest_offer_caught_id)
      ) || currentOffer;
    const updated = await updateDirectTradeOffer({
      room,
      role: myRoomRole,
      pokemon: pokemonObj,
      confirmed: !currentConfirmed,
      userId: user?.id,
    });
    if (updated) setRoom(updated);
  };

  const handleConfirmDirectTrade = async () => {
    if (!room) return;
    const myOffer = myRoomRole === 'host' ? room.host_offer_snapshot : room.guest_offer_snapshot;
    const partnerOffer = myRoomRole === 'host' ? room.guest_offer_snapshot : room.host_offer_snapshot;
    if (!myOffer || !partnerOffer) {
      showToast('Both pedestals need a Pokémon before confirming!', 'error');
      return;
    }

    setBusyAction(true);
    try {
      const confirmedRoom = await updateDirectTradeOffer({
        room,
        role: myRoomRole,
        pokemon:
          caughtList.find(
            (p) => p.id === (myRoomRole === 'host' ? room.host_offer_caught_id : room.guest_offer_caught_id)
          ) || myOffer,
        confirmed: true,
        userId: user?.id,
      });
      setRoom(confirmedRoom);

      const bothConfirmed =
        Boolean(confirmedRoom?.host_confirmed) && Boolean(confirmedRoom?.guest_confirmed);

      if (bothConfirmed) {
        completedRoomIdsRef.current.add(confirmedRoom.id);
        const res = await finalizeDirectTradeRoom({
          room: confirmedRoom,
          myRole: myRoomRole,
          userId: user?.id,
          trainerName,
          isRegistered,
        });
        const outgoingId =
          myRoomRole === 'host' ? confirmedRoom.host_offer_caught_id : confirmedRoom.guest_offer_caught_id;
        const stored = await completeTradeSwap({
          outgoingId,
          incomingPokemon: res.receivedPokemon,
          persistedViaRpc: res.persistedViaRpc,
        });
        triggerLinkTradeAnimation({ mySent: myOffer, res, stored });
        if (res.notification) {
          pushNotification(res.notification);
        } else {
          refreshNotifications({ announceUnread: true });
        }
        await refreshHistory();
      } else {
        showToast('Your offer is locked! Waiting for your partner to confirm.', 'info');
      }
    } catch (err) {
      showToast(err?.message || 'Trade confirmation failed.', 'error');
    } finally {
      setBusyAction(false);
    }
  };

  const myDirectOffer = room
    ? myRoomRole === 'host'
      ? room.host_offer_snapshot
      : room.guest_offer_snapshot
    : null;
  const partnerDirectOffer = room
    ? myRoomRole === 'host'
      ? room.guest_offer_snapshot
      : room.host_offer_snapshot
    : null;

  return (
    <main className="relative isolate min-h-dvh w-full flex-1 min-w-0 bg-transparent text-slate-100 flex flex-col overflow-x-clip">
      <ExchangeBackdrop />
      <div className="relative z-10 w-full max-w-[1600px] mx-auto px-4 sm:px-6 pt-4 pb-6 pl-dock-clearance flex-1 space-y-4">
        {/* 1. UNIFIED FROSTED GLASS COMMAND HEADER */}
        <header className="relative z-20 rounded-2xl border border-white/15 bg-[#0d1422]/65 backdrop-blur-md px-5 py-3.5 shadow-[0_8px_32px_rgba(0,0,0,0.45)]">
          <div className="relative z-10 flex flex-col xl:flex-row xl:items-center justify-between gap-3.5">
            <div className="flex items-center gap-3 min-w-0">
              <BackButton onNavigate={onNavigate} fallbackRoute="home" />
              <HowItWorksButton modeId="pokeexchange" onNavigate={onNavigate} />
              <div className="min-w-0">
                <h1
                  aria-label="PokéExchange Link Terminal"
                  className="font-display text-xl sm:text-2xl font-black tracking-tight leading-tight text-white"
                >
                  <span className="text-amber-300">PokéExchange</span>{' '}
                  <span className="text-white">Link Terminal</span>
                </h1>
                <p className="text-xs text-slate-300/85 mt-0.5 truncate sm:whitespace-normal">
                  Global Trade Station, Direct 1v1 Link &amp; Wonder Trade Portal • Instant Trade Evolutions Active
                </p>
              </div>
            </div>

            {/* Right Telemetry Pills + + CREATE NEW LISTING + Notifications + Audio Controls + Trainer Handle */}
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 border border-white/15 text-xs font-mono-num font-bold text-sky-200">
                <ArrowLeftRight className="w-3.5 h-3.5 text-sky-300" />
                Tradeable: {tradeablePokemon.length}
              </span>

              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 border border-white/15 text-xs font-mono-num font-bold text-amber-200">
                <Zap className="w-3.5 h-3.5 text-amber-300" />
                Active Trades: {myActiveListingsCount + gtsListings.length}
              </span>

              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 border border-white/15 text-xs font-mono-num font-bold text-violet-200">
                <Ticket className="w-3.5 h-3.5 text-violet-300" />
                Trade Pass: {tradePasses}
              </span>

              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 border border-amber-400/35 text-xs font-mono-num font-bold text-amber-200">
                <Coins className="w-3.5 h-3.5 text-amber-400" />
                {Number(pokecoins).toLocaleString()} Coins
              </span>

              <button
                type="button"
                onClick={() => onNavigate?.('squad')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/8 hover:bg-white/15 border border-white/15 text-xs font-bold text-slate-100 transition-colors cursor-pointer"
              >
                <Users className="w-3.5 h-3.5 text-amber-300" />
                My Squad &amp; Box
              </button>

              <button
                type="button"
                onPointerMove={handleGlowPointerMove}
                onPointerLeave={handleGlowPointerLeave}
                onClick={() => {
                  playCapsuleSelect();
                  if (receiptIdFromParam) onNavigate?.('exchange');
                  setActiveTab('gts');
                  setShowPostForm((v) => !v);
                }}
                className="pl-exchange-glow-surface pl-lane-gts inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-gradient-to-r from-teal-500 via-cyan-500 to-sky-600 hover:brightness-110 text-slate-950 text-xs font-black uppercase tracking-wider shadow-[0_0_24px_rgba(20,184,166,0.4)] transition-all cursor-pointer"
              >
                <Plus className="w-4 h-4 stroke-[2.6]" />
                CREATE NEW LISTING
              </button>

              <TradeNotificationBell
                variant="header"
                onOpenReceipt={(rid) => onNavigate?.('exchange', `receipt/${rid}`)}
              />

              <div className="hidden md:block">
                <AudioControls variant="compact" />
              </div>

              <button
                type="button"
                onClick={() => onNavigate?.('profile')}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/12 border border-white/15 text-xs font-bold text-slate-200 cursor-pointer transition-colors"
              >
                <span className="w-2 h-2 rounded-full bg-emerald-400" />
                @{trainerName}
              </button>
            </div>
          </div>
        </header>

        {/* 2. FOUR EQUAL-WIDTH COLOR-CODED GLASS LANE MODE CARDS */}
        <nav aria-label="PokéExchange Modes" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            {
              id: 'gts',
              label: 'Global Trade Station (GTS)',
              sub: `${gtsListings.length} active listings`,
              icon: Globe2,
              laneClass: 'pl-lane-gts',
              activeCardCls:
                'border-teal-400/85 bg-[#0d1422]/78 bg-gradient-to-r from-teal-500/22 via-cyan-500/12 to-sky-500/12 text-white shadow-[0_0_26px_rgba(20,184,166,0.28)]',
              activeIconCls: 'bg-teal-400/20 border-teal-300/75 text-teal-200',
              activeSubCls: 'text-teal-200 font-semibold',
              activeDotCls: 'bg-teal-300 shadow-[0_0_10px_rgba(20,184,166,0.95)]',
            },
            {
              id: 'direct',
              label: 'Direct 1v1 Link Trade',
              sub: room ? `Active Room: ${room.invite_code}` : 'Connect with Trainer',
              icon: ArrowLeftRight,
              laneClass: 'pl-lane-link',
              activeCardCls:
                'border-violet-400/85 bg-[#0d1422]/78 bg-gradient-to-r from-violet-500/22 via-indigo-500/12 to-purple-500/12 text-white shadow-[0_0_26px_rgba(139,92,246,0.28)]',
              activeIconCls: 'bg-violet-400/20 border-violet-300/75 text-violet-200',
              activeSubCls: 'text-violet-200 font-semibold',
              activeDotCls: 'bg-violet-300 shadow-[0_0_10px_rgba(139,92,246,0.95)]',
            },
            {
              id: 'wonder',
              label: 'Wonder Trade Portal',
              sub: 'Random instant swap',
              icon: Sparkles,
              laneClass: 'pl-lane-wonder',
              activeCardCls:
                'border-amber-400/85 bg-[#0d1422]/78 bg-gradient-to-r from-rose-500/22 via-amber-500/14 to-orange-500/14 text-white shadow-[0_0_26px_rgba(245,158,11,0.28)]',
              activeIconCls: 'bg-amber-400/20 border-amber-300/75 text-amber-200',
              activeSubCls: 'text-amber-200 font-semibold',
              activeDotCls: 'bg-amber-300 shadow-[0_0_10px_rgba(245,158,11,0.95)]',
            },
            {
              id: 'history',
              label: 'Trade History & Log',
              sub: `${historyList.length} completed`,
              icon: History,
              laneClass: 'pl-lane-history',
              activeCardCls:
                'border-amber-300/80 bg-[#0d1422]/78 bg-gradient-to-r from-slate-500/20 via-amber-400/12 to-cyan-500/10 text-white shadow-[0_0_24px_rgba(251,191,36,0.24)]',
              activeIconCls: 'bg-amber-400/20 border-amber-300/70 text-amber-300',
              activeSubCls: 'text-amber-200 font-semibold',
              activeDotCls: 'bg-amber-300 shadow-[0_0_10px_rgba(251,191,36,0.9)]',
            },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                data-lane={tab.id}
                onPointerMove={handleGlowPointerMove}
                onPointerLeave={handleGlowPointerLeave}
                onClick={() => {
                  playTabSwitch();
                  if (receiptIdFromParam) onNavigate?.('exchange');
                  setActiveTab(tab.id);
                }}
                className={`pl-exchange-glow-surface ${tab.laneClass} relative rounded-xl border px-4 py-3 text-left flex items-center gap-3.5 backdrop-blur-md transition-all cursor-pointer ${
                  active
                    ? tab.activeCardCls
                    : 'border-white/15 bg-[#0d1422]/60 hover:bg-[#131d32]/70 hover:border-white/25 text-slate-300 shadow-[0_8px_24px_rgba(0,0,0,0.3)]'
                }`}
              >
                <div
                  className={`relative z-10 w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${
                    active
                      ? tab.activeIconCls
                      : 'bg-white/5 border-white/15 text-slate-300'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </div>
                <div className="relative z-10 min-w-0 flex-1">
                  <div className="font-display text-sm font-black text-white truncate">
                    {tab.label}
                  </div>
                  <div
                    className={`text-[11px] truncate ${
                      active ? tab.activeSubCls : 'text-slate-400'
                    }`}
                  >
                    {tab.sub}
                  </div>
                </div>
                {active && (
                  <span className={`relative z-10 w-2 h-2 rounded-full shrink-0 ${tab.activeDotCls}`} />
                )}
              </button>
            );
          })}
        </nav>

        {toast && (
          <div
            className={`rounded-xl border px-4 py-2.5 text-xs font-bold ${
              toast.tone === 'error'
                ? 'bg-rose-950/60 border-rose-400/50 text-rose-200'
                : toast.tone === 'success'
                  ? 'bg-emerald-950/60 border-emerald-400/50 text-emerald-200'
                  : 'bg-cyan-950/60 border-cyan-400/50 text-cyan-200'
            }`}
          >
            {toast.text}
          </div>
        )}

        {/* ============================================================ */}
        {/* DEDICATED TRADE RECEIPT VIEW (/exchange/receipt/:id)         */}
        {/* ============================================================ */}
        {receiptIdFromParam && (
          <TradeReceiptView
            receipt={activeReceipt}
            loading={receiptLoading}
            currentTrainerName={trainerName}
            onBackToHistory={() => {
              onNavigate?.('exchange');
              setActiveTab('history');
            }}
            onNavigateSquad={() => onNavigate?.('squad')}
          />
        )}

        {/* ============================================================ */}
        {/* TAB 1: GLOBAL TRADE STATION (GTS) — 3-COLUMN HOLO CARDS      */}
        {/* ============================================================ */}
        {!receiptIdFromParam && activeTab === 'gts' && (
          <section aria-label="Global Trade Station" className="space-y-4">
            {/* Frosted Glass Filter Bar */}
            <div className="rounded-xl border border-white/15 bg-[#0d1422]/60 backdrop-blur-md px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 shadow-[0_8px_24px_rgba(0,0,0,0.35)]">
              <div className="flex flex-wrap items-center gap-2 flex-1">
                <div className="relative flex-1 min-w-[220px] max-w-sm">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={gtsSearch}
                    onChange={(e) => setGtsSearch(e.target.value)}
                    placeholder="Search Pokémon by name, type, or level..."
                    className="w-full pl-9 pr-3 py-1.5 rounded-lg bg-[#070d1a]/75 border border-white/15 text-xs text-white placeholder-slate-400 outline-none focus:border-amber-400"
                  />
                </div>

                <select
                  value={gtsTypeFilter}
                  onChange={(e) => setGtsTypeFilter(e.target.value)}
                  aria-label="Filter GTS by type"
                  className="px-3 py-1.5 rounded-lg bg-[#070d1a]/75 border border-white/15 text-xs font-bold text-slate-100 uppercase cursor-pointer outline-none focus:border-amber-400"
                >
                  {GTS_TYPE_OPTIONS.map((t) => (
                    <option key={t} value={t} className="bg-[#0d1422]">
                      {t === 'any' ? 'ALL TYPES' : t.toUpperCase()}
                    </option>
                  ))}
                </select>

                <select
                  value={gtsRegionFilter}
                  onChange={(e) => setGtsRegionFilter(e.target.value)}
                  aria-label="Filter GTS by region"
                  className="px-3 py-1.5 rounded-lg bg-[#070d1a]/75 border border-white/15 text-xs font-bold text-slate-100 uppercase cursor-pointer outline-none focus:border-amber-400"
                >
                  {REGION_OPTIONS.map((r) => (
                    <option key={r.id} value={r.id} className="bg-[#0d1422]">
                      {r.label}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  role="switch"
                  aria-checked={gtsEvoOnly}
                  onClick={() => setGtsEvoOnly((v) => !v)}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-extrabold uppercase tracking-wider inline-flex items-center gap-2 transition-all cursor-pointer ${
                    gtsEvoOnly
                      ? 'bg-amber-400/20 border-amber-400/80 text-amber-100 shadow-[0_0_16px_rgba(251,191,36,0.25)]'
                      : 'bg-[#070d1a]/75 border-white/15 text-slate-300 hover:border-amber-400/55 hover:text-white'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`w-7 h-4 rounded-full p-0.5 flex items-center transition-colors ${
                      gtsEvoOnly
                        ? 'bg-amber-400 justify-end'
                        : 'bg-slate-700 justify-start'
                    }`}
                  >
                    <span className="w-3 h-3 rounded-full bg-white shadow-sm" />
                  </span>
                  <span>TRADE EVOLUTIONS ONLY</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  role="switch"
                  aria-checked={gtsGroupByPokemon}
                  data-testid="gts-group-by-pokemon-toggle"
                  onClick={() => {
                    playCapsuleSelect();
                    setGtsGroupByPokemon((v) => !v);
                  }}
                  className={`px-3 py-1.5 rounded-lg border text-[11px] font-extrabold uppercase tracking-wider inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                    gtsGroupByPokemon
                      ? 'bg-cyan-400/20 border-cyan-300/80 text-cyan-100 shadow-[0_0_16px_rgba(34,211,238,0.25)]'
                      : 'bg-[#070d1a]/75 border-white/15 text-slate-300 hover:border-cyan-400/55 hover:text-white'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>Group by Pokémon</span>
                </button>

                <span className="text-xs font-mono-num font-bold text-slate-300">
                  <strong className="text-amber-300">{filteredGts.length}</strong> Open Trades
                </span>
                <select
                  value={gtsSortBy}
                  onChange={(e) => setGtsSortBy(e.target.value)}
                  aria-label="Sort GTS listings"
                  className="px-2.5 py-1.5 rounded-lg bg-[#070d1a]/75 border border-white/15 text-[11px] font-bold text-slate-100 uppercase cursor-pointer outline-none focus:border-amber-400"
                >
                  <option value="recent" className="bg-[#0d1422]">SORT BY: RECENT</option>
                  <option value="cp_desc" className="bg-[#0d1422]">SORT BY: HIGHEST CP</option>
                  <option value="cp_asc" className="bg-[#0d1422]">SORT BY: LOWEST CP</option>
                </select>
                <button
                  type="button"
                  onClick={refreshGts}
                  className="p-1.5 rounded-lg bg-white/8 hover:bg-white/15 border border-white/15 text-slate-200 cursor-pointer"
                  title="Refresh GTS listings"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${gtsLoading ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>

            {/* Expanded Create New GTS Listing Panel with Visual Pokémon Picker & Live Holographic Preview */}
            {showPostForm && (
              <CreateGtsListingPanel
                tradeablePokemon={tradeablePokemon}
                allPokemon={caughtList}
                activeListedKeys={activeListedKeys}
                postPokemonId={postPokemonId}
                setPostPokemonId={setPostPokemonId}
                postWantedType={postWantedType}
                setPostWantedType={setPostWantedType}
                postWantedName={postWantedName}
                setPostWantedName={setPostWantedName}
                postWantedMinCp={postWantedMinCp}
                setPostWantedMinCp={setPostWantedMinCp}
                postNote={postNote}
                setPostNote={setPostNote}
                busyAction={busyAction}
                typeOptions={GTS_TYPE_OPTIONS}
                onSubmit={handleCreateGtsListing}
                onClose={() => setShowPostForm(false)}
                onNavigate={onNavigate}
              />
            )}

            {/* Browse by Pokémon Species Filter Strip */}
            {gtsSpeciesOptions.length > 0 && (
              <div
                data-testid="gts-species-filter-strip"
                role="tablist"
                aria-label="Filter GTS by Pokémon species"
                className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={gtsSpeciesFilter === 'all'}
                  onPointerMove={handleGlowPointerMove}
                  onPointerLeave={handleGlowPointerLeave}
                  onClick={() => {
                    playCapsuleSelect();
                    setGtsSpeciesFilter('all');
                  }}
                  style={{ '--glow-rgb': '34, 211, 238' }}
                  className={`pl-exchange-glow-surface shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-black uppercase tracking-wider transition-all cursor-pointer ${
                    gtsSpeciesFilter === 'all'
                      ? 'bg-cyan-400/20 border-cyan-300/80 text-cyan-100 shadow-[0_0_16px_rgba(34,211,238,0.22)]'
                      : 'bg-[#0d1422]/70 border-white/15 text-slate-300 hover:border-cyan-400/50 hover:text-white'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5 text-cyan-300" />
                  <span>All Pokémon</span>
                  <span className="font-mono-num text-[10px] px-1.5 py-0.5 rounded bg-white/10 text-cyan-200">
                    {gtsListings.length}
                  </span>
                </button>

                {gtsSpeciesOptions.map((sp) => {
                  const active = gtsSpeciesFilter === sp.key;
                  return (
                    <button
                      key={sp.key}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      data-testid={`gts-species-pill-${sp.key}`}
                      onPointerMove={handleGlowPointerMove}
                      onPointerLeave={handleGlowPointerLeave}
                      onClick={() => {
                        playCapsuleSelect();
                        setGtsSpeciesFilter(active ? 'all' : sp.key);
                      }}
                      style={{ '--glow-rgb': '20, 184, 166' }}
                      className={`pl-exchange-glow-surface shrink-0 inline-flex items-center gap-2 px-2.5 py-1 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                        active
                          ? 'bg-teal-400/22 border-teal-300/85 text-white shadow-[0_0_16px_rgba(20,184,166,0.28)]'
                          : 'bg-[#0d1422]/70 border-white/15 text-slate-200 hover:border-teal-300/55 hover:text-white'
                      }`}
                    >
                      <img
                        src={sp.artworkUrl}
                        alt={sp.displayName}
                        onError={(e) => {
                          const el = e.currentTarget;
                          if (!el.dataset.fb) {
                            el.dataset.fb = '1';
                            el.src = `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${sp.speciesId}.png`;
                          }
                        }}
                        className="w-6 h-6 object-contain shrink-0"
                      />
                      <span className="whitespace-nowrap">{sp.displayName}</span>
                      <span className="font-mono-num text-[10px] font-black px-1.5 py-0.5 rounded bg-white/10 text-amber-200">
                        {sp.count}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* 3. REDESIGNED 3-COLUMN TRADE LISTING CARDS (FLAT OR GROUPED BY POKÉMON) */}
            {filteredGts.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-800 bg-[#0A1120]/70 py-14 text-center space-y-2">
                <Sparkles className="w-8 h-8 text-cyan-400/70 mx-auto" />
                <p className="text-sm font-bold text-slate-300">
                  No open GTS trades match your current filters.
                </p>
              </div>
            ) : (() => {
              const renderGtsCard = (listing) => {
                  const snap = listing.offered_snapshot || {};
                  const t1 = TYPE_STYLES[snap.primary_type] || TYPE_STYLES.normal;
                  const t2 = snap.secondary_type
                    ? TYPE_STYLES[snap.secondary_type] || TYPE_STYLES.normal
                    : null;
                  const evoPreview = getTradeEvolutionPreview(snap);
                  const capsuleAccent = getCapsuleAccent(snap, evoPreview);
                  const glowHex = capsuleAccent.hex;
                  const ownerId = listing.seller_user_id || listing.seller_id;
                  const isMine =
                    (user?.id && ownerId === user.id) ||
                    (!isRegistered && ownerId === 'local-trainer');
                  const matchingCandidates = tradeablePokemon.filter((p) =>
                    matchesGtsRequirements(listing, p)
                  );
                  const speciesId = Number(snap.species_id || snap.pokemon_id || 25);

                  return (
                    <article
                      key={listing.id}
                      data-gts-card={listing.id}
                      onPointerMove={handleGlowPointerMove}
                      onPointerLeave={handleGlowPointerLeave}
                      style={{ '--glow-rgb': capsuleAccent.rgb }}
                      className={`pl-exchange-glow-surface relative rounded-2xl border p-4 flex flex-col justify-between gap-3.5 backdrop-blur-md transition-all overflow-hidden shadow-[0_8px_32px_rgba(0,0,0,0.45)] ${
                        snap.is_shiny
                          ? 'border-amber-400/75 bg-amber-950/25 shadow-[0_0_30px_rgba(250,204,21,0.18)]'
                          : 'border-teal-400/25 hover:border-teal-300/65 bg-[#0d1422]/65'
                      }`}
                    >
                      {/* Top Header: Name, Dex #, CP/Level, Types & Trainer */}
                      <div className="relative z-10 space-y-1.5">
                        <div className="flex items-baseline justify-between gap-2">
                          <h3 className="font-display text-xl font-black text-white truncate leading-tight">
                            {snap.display_name || 'Pokémon'}
                          </h3>
                          <span className="font-mono-num text-xs font-bold text-slate-400 shrink-0">
                            #{String(speciesId).padStart(3, '0')}
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span
                              className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase border ${t1.bg} ${t1.text} ${t1.border}`}
                            >
                              {t1.label}
                            </span>
                            {t2 && (
                              <span
                                className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase border ${t2.bg} ${t2.text} ${t2.border}`}
                              >
                                {t2.label}
                              </span>
                            )}
                          </div>
                          <span className="font-mono-num text-xs font-black text-amber-300">
                            CP {Number(snap.cp || 0).toLocaleString()} • Lv.{snap.level || 20}
                          </span>
                        </div>

                        <div className="text-[11px] text-slate-300/85 truncate">
                          @{listing.seller_display_name || 'Trainer'} • {formatShortTime(listing.created_at)}
                        </div>
                      </div>

                      {/* Center Layered Glass-Capsule Cylinder (Metallic Caps, Specular Glass, Caustic Shimmer, Rising Micro-Bubbles) */}
                      <div className="relative z-10 mx-auto w-44 h-48 flex flex-col items-center justify-center my-1">
                        <div
                          className="pl-glass-capsule relative w-36 h-44 flex items-center justify-center"
                          style={{ '--capsule-rgb': capsuleAccent.rgb }}
                        >
                          <div className="pl-glass-capsule-cap-top" aria-hidden="true" />
                          <div className="pl-glass-capsule-cap-bottom" aria-hidden="true" />
                          <div className="pl-glass-capsule-specular" aria-hidden="true" />
                          <div className="pl-glass-capsule-caustic" aria-hidden="true" />
                          {evoPreview && <div className="pl-capsule-evo-sparks" aria-hidden="true" />}
                          {CAPSULE_BUBBLES.map((b, idx) => (
                            <span
                              key={idx}
                              aria-hidden="true"
                              className="pl-capsule-bubble"
                              style={{
                                left: b.left,
                                width: `${b.size}px`,
                                height: `${b.size}px`,
                                animationDelay: b.delay,
                                animationDuration: b.dur,
                              }}
                            />
                          ))}

                          {snap.is_shiny && (
                            <span className="absolute top-3.5 right-2 z-20 inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[9px] font-black uppercase tracking-wider shadow-[0_0_12px_rgba(250,204,21,0.7)]">
                              <Sparkles className="w-2.5 h-2.5" /> SHINY
                            </span>
                          )}

                          <img
                            src={snap.artwork_url}
                            alt={snap.display_name || 'Pokémon'}
                            className="relative z-10 w-32 h-32 object-contain drop-shadow-[0_10px_18px_rgba(0,0,0,0.75)] pokeexchange-float"
                          />
                        </div>

                        {/* Cylinder Pedestal Base Ring */}
                        <div
                          aria-hidden="true"
                          className="relative -mt-2 w-40 h-5 flex items-center justify-center pointer-events-none"
                        >
                          <div
                            className="absolute inset-0 rounded-[50%] border opacity-90"
                            style={{
                              borderColor: glowHex,
                              background: `radial-gradient(ellipse at center, ${glowHex}55 0%, transparent 75%)`,
                              boxShadow: `0 0 20px ${glowHex}66`,
                            }}
                          />
                        </div>
                      </div>

                      {/* Trade Evolution Callout OR Ready-to-Swap Banner */}
                      {evoPreview ? (
                        <div className="pokeexchange-evo-banner rounded-xl border border-amber-400/55 bg-gradient-to-r from-amber-500/20 via-amber-900/25 to-violet-500/20 px-3 py-2 flex items-center gap-2">
                          <Zap className="w-4 h-4 text-amber-300 fill-amber-300 shrink-0 animate-pulse" />
                          <div className="min-w-0 leading-tight">
                            <div className="text-[9px] font-black uppercase tracking-[0.14em] text-amber-300">
                              TRADE FOR EVOLUTION!
                            </div>
                            <div className="text-[11px] font-bold text-amber-50 truncate">
                              Evolving into{' '}
                              <span className="text-white underline decoration-amber-300/80">
                                {evoPreview.toDisplayName}
                              </span>{' '}
                              upon arrival!
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="rounded-xl border border-violet-400/45 bg-gradient-to-r from-blue-600/20 via-indigo-600/20 to-violet-600/25 px-3 py-2 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <Sparkles className="w-4 h-4 text-sky-300 shrink-0" />
                            <div className="min-w-0 leading-tight">
                              <div className="text-[9px] font-black uppercase tracking-[0.14em] text-sky-200">
                                READY FOR 1V1 LINK SWAP!
                              </div>
                              <div className="text-[11px] font-bold text-slate-200 truncate">
                                Verified PokéExchange Specimen
                              </div>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* SEEKING IN RETURN Box */}
                      <div className="rounded-xl bg-[#070d1a]/65 border border-white/12 px-3.5 py-2.5 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-[9px] font-black uppercase tracking-[0.16em] text-slate-400">
                            SEEKING IN RETURN
                          </div>
                          <div className="text-xs font-bold text-slate-100 truncate mt-0.5">
                            {listing.wanted_species_name
                              ? `${listing.wanted_species_name}`
                              : listing.wanted_type
                                ? `Any ${listing.wanted_type.charAt(0).toUpperCase() + listing.wanted_type.slice(1)}-Type`
                                : 'Any Pokémon'}{' '}
                            <span className="text-slate-400 font-mono-num">
                              ({Number(listing.wanted_min_cp || 0) > 0
                                ? `CP ${listing.wanted_min_cp}+`
                                : 'Any CP'})
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {listing.wanted_species_id ? (
                            <img
                              src={`https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${listing.wanted_species_id}.png`}
                              alt={listing.wanted_species_name || 'Target Pokémon'}
                              className="w-9 h-9 rounded-lg bg-white/5 border border-white/15 p-1 object-contain"
                            />
                          ) : listing.wanted_type ? (
                            <TypeIconPill typeName={listing.wanted_type} />
                          ) : (
                            <span
                              title="Any Pokémon Accepted"
                              className="w-8 h-8 rounded-lg bg-amber-400/15 border border-amber-400/45 text-amber-300 flex items-center justify-center"
                            >
                              <Sparkles className="w-4 h-4" />
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Full-Width High-Contrast Action Button */}
                      {isMine ? (
                        <button
                          type="button"
                          onClick={() => handleCancelListing(listing.id)}
                          className="w-full py-2.5 rounded-xl bg-rose-950/75 hover:bg-rose-700/85 border border-rose-500/60 text-xs font-black text-rose-100 inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Cancel My Listing
                        </button>
                      ) : (
                        <button
                          type="button"
                          onPointerMove={handleGlowPointerMove}
                          onPointerLeave={handleGlowPointerLeave}
                          onClick={() => {
                            playCapsuleSelect();
                            setAcceptingListing(listing);
                            setSelectedGtsOfferId(matchingCandidates[0]?.id || '');
                          }}
                          style={{ '--glow-rgb': capsuleAccent.rgb }}
                          className={`pl-exchange-glow-surface relative z-10 w-full py-2.5 rounded-xl font-black text-xs inline-flex items-center justify-center gap-2 transition-all cursor-pointer ${
                            matchingCandidates.length > 0
                              ? 'bg-gradient-to-r from-teal-400 via-cyan-400 to-sky-500 hover:brightness-110 text-slate-950 shadow-[0_0_24px_rgba(20,184,166,0.38)]'
                              : 'bg-white/10 hover:bg-white/15 border border-white/20 text-slate-100'
                          }`}
                        >
                          <span>
                            Accept &amp; Swap (1x Trade Pass)
                            {matchingCandidates.length > 0 ? ` • ${matchingCandidates.length} Ready` : ''}
                          </span>
                        </button>
                      )}
                    </article>
                  );
                };

              if (gtsGroupByPokemon) {
                return (
                  <div data-testid="gts-grouped-listings" className="space-y-6">
                    {groupedGtsListings.map((group) => {
                      const gt1 = TYPE_STYLES[group.primaryType] || TYPE_STYLES.normal;
                      const gt2 = group.secondaryType
                        ? TYPE_STYLES[group.secondaryType] || TYPE_STYLES.normal
                        : null;
                      return (
                        <div key={group.key} data-gts-species-group={group.key} className="space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-teal-400/35 bg-[#0d1422]/75 backdrop-blur-md px-3.5 py-2.5">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <img
                                src={group.artworkUrl}
                                alt={group.displayName}
                                className="w-9 h-9 rounded-lg bg-[#070d1a] border border-white/15 p-1 object-contain shrink-0"
                              />
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <h3 className="font-display text-base font-black text-white truncate">
                                    {group.displayName}
                                  </h3>
                                  <span className="font-mono-num text-[11px] font-bold text-slate-400">
                                    #{String(group.speciesId).padStart(3, '0')}
                                  </span>
                                </div>
                                <div className="flex items-center gap-1.5 mt-0.5">
                                  <span
                                    className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase border ${gt1.bg} ${gt1.text} ${gt1.border}`}
                                  >
                                    {gt1.label}
                                  </span>
                                  {gt2 && (
                                    <span
                                      className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase border ${gt2.bg} ${gt2.text} ${gt2.border}`}
                                    >
                                      {gt2.label}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                            <div className="font-mono-num text-xs font-bold text-slate-300">
                              <strong className="text-cyan-300">{group.listings.length}</strong>{' '}
                              {group.listings.length === 1 ? 'Listing' : 'Listings'} • Top CP{' '}
                              <strong className="text-amber-300">
                                {group.topCp.toLocaleString()}
                              </strong>
                            </div>
                          </div>
                          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                            {group.listings.map(renderGtsCard)}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              }

              return (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                  {filteredGts.map(renderGtsCard)}
                </div>
              );
            })()}

            {/* Bottom Primary Action Dock for GTS */}
            {!acceptingListing && !tradeResult && (
              <PrimaryActionDock
                dockTestId="exchange-gts-dock"
                testId="exchange-gts-primary-cta"
                variant="cyan"
                label={showPostForm ? 'CLOSE LISTING COMPOSER' : '+ CREATE NEW LISTING'}
                sublabel={`${filteredGts.length} Open GTS Trades • ${tradePasses} Trade Passes Available`}
                icon={<Plus className="w-4 h-4" />}
                onClick={() => {
                  playCapsuleSelect();
                  setShowPostForm((v) => !v);
                }}
              />
            )}
          </section>
        )}

        {/* ============================================================ */}
        {/* TAB 2: DIRECT 1v1 LINK TRADE                                 */}
        {/* ============================================================ */}
        {!receiptIdFromParam && activeTab === 'direct' && (
          <DirectLinkTradeTab
            room={room}
            myRoomRole={myRoomRole}
            trainerName={trainerName}
            tradeablePokemon={tradeablePokemon}
            myDirectOffer={myDirectOffer}
            partnerDirectOffer={partnerDirectOffer}
            joinCodeInput={joinCodeInput}
            setJoinCodeInput={(val) => {
              setJoinCodeInput(val);
              if (joinError) setJoinError(null);
            }}
            joinError={joinError}
            copiedCode={copiedCode}
            setCopiedCode={setCopiedCode}
            busyAction={busyAction}
            linkTradeAnim={linkTradeAnim}
            onDismissTradeAnim={handleDismissTradeAnim}
            onHostRoom={handleHostDirectRoom}
            onJoinRoom={handleJoinDirectRoom}
            onInvitePracticePartner={handleInvitePracticePartner}
            onSelectOffer={handleSelectDirectOffer}
            onToggleReady={handleToggleDirectReady}
            onConfirmTrade={handleConfirmDirectTrade}
            onCancelRoom={async () => {
              await cancelDirectTradeRoom({ room, userId: user?.id });
              setRoom(null);
              showToast('Direct 1v1 trade room closed.', 'info');
            }}
            showToast={showToast}
          />
        )}

        {/* ============================================================ */}
        {/* TAB 3: WONDER TRADE PORTAL                                   */}
        {/* ============================================================ */}
        {!receiptIdFromParam && activeTab === 'wonder' && (
          <WonderTradePortalTab
            tradeablePokemon={tradeablePokemon}
            wonderSelectedId={wonderSelectedId}
            setWonderSelectedId={handleSelectWonderPokemon}
            wonderSpinning={wonderSpinning}
            wonderPhase={wonderPhase}
            wonderSpinHalf={wonderSpinHalf}
            wonderActiveSwap={wonderActiveSwap}
            onClaimWonderReward={handleClaimWonderReward}
            onResetWonderTrade={handleResetWonderTrade}
            busyAction={busyAction}
            onLaunchWonderTrade={handleStartWonderTrade}
            typeOptions={GTS_TYPE_OPTIONS}
            regionOptions={REGION_OPTIONS}
            getRegionMatch={getRegionMatch}
          />
        )}

        {/* ============================================================ */}
        {/* TAB 4: TRADE HISTORY & LOG                                   */}
        {/* ============================================================ */}
        {!receiptIdFromParam && activeTab === 'history' && (
          <TradeHistoryTab
            historyList={historyList}
            formatShortTime={formatShortTime}
            onViewReceipt={(item) =>
              onNavigate?.('exchange', `receipt/${item.id || item.transactionId}`)
            }
          />
        )}
      </div>

      {/* 4. PINNED LIVE GLOBAL SWAPS TICKER BAR */}
      <aside
        aria-label="Live Global Swaps Ticker"
        data-testid="live-global-swaps-ticker"
        className="sticky bottom-[calc(64px+env(safe-area-inset-bottom,0px))] md:bottom-0 z-30 mt-6 border-t border-white/15 bg-[#0d1422]/70 backdrop-blur-xl"
      >
        <div className="w-full max-w-[1600px] mx-auto px-4 sm:px-6 py-2.5 flex items-center gap-4 overflow-hidden">
          <div className="inline-flex items-center gap-2 shrink-0 text-[11px] font-black uppercase tracking-wider text-rose-400">
            <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse shadow-[0_0_8px_rgba(244,63,94,0.85)]" />
            <span>LIVE GLOBAL SWAPS TICKER:</span>
          </div>

          <div className="flex-1 overflow-hidden">
            <div className="pokeexchange-ticker-track gap-10">
              {tickerEntries.map((entry, idx) => (
                <span
                  key={idx}
                  className="text-xs font-semibold text-slate-300 whitespace-nowrap inline-flex items-center gap-2"
                >
                  <span className="text-cyan-400">•</span>
                  <span>{entry}</span>
                </span>
              ))}
            </div>
          </div>
        </div>
      </aside>

      {/* GTS Accept & Pick Offer Modal */}
      {acceptingListing && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md"
          role="dialog"
          aria-modal="true"
          aria-label="Select Pokémon for GTS Trade"
          onClick={(e) => {
            if (e.target === e.currentTarget) setAcceptingListing(null);
          }}
        >
          <div className="w-full max-w-lg rounded-2xl border border-cyan-400/50 bg-[#0A1120] p-5 space-y-4 shadow-[0_0_50px_rgba(34,211,238,0.22)]">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-black text-white">
                Trade for {acceptingListing.offered_snapshot?.display_name}
              </h2>
              <button
                type="button"
                onClick={() => setAcceptingListing(null)}
                className="text-xs font-bold text-slate-400 hover:text-white cursor-pointer"
              >
                Close
              </button>
            </div>

            <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-3 text-xs text-slate-300 flex items-center justify-between">
              <span>
                Requirement:{' '}
                <strong className="text-cyan-300 uppercase">
                  {acceptingListing.wanted_type || 'Any Type'}
                </strong>{' '}
                •{' '}
                <strong className="text-amber-300">
                  {acceptingListing.wanted_min_cp > 0 ? `${acceptingListing.wanted_min_cp}+ CP` : 'Any CP'}
                </strong>
              </span>
              {getTradeEvolutionPreview(acceptingListing.offered_snapshot) && (
                <span className="text-violet-300 font-bold">
                  → {getTradeEvolutionPreview(acceptingListing.offered_snapshot).toDisplayName}!
                </span>
              )}
            </div>

            {eligibleForAcceptingListing.length === 0 ? (
              <div className="rounded-xl border border-amber-400/40 bg-amber-950/35 p-4 text-xs text-amber-200 space-y-2">
                <p className="font-bold">
                  None of your unlocked PokéBox Pokémon currently match this listing.
                </p>
                <p className="text-[11px] text-amber-200/80 inline-flex items-center gap-1">
                  <Lock className="w-3.5 h-3.5" />
                  Tip: Active Squad, Favorited, and Trade-Locked Pokémon are hidden for safety.
                </p>
              </div>
            ) : (
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {eligibleForAcceptingListing.map((p) => {
                  const chosen = (selectedGtsOfferId || eligibleForAcceptingListing[0]?.id) === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        playCapsuleSelect();
                        setSelectedGtsOfferId(p.id);
                      }}
                      className={`w-full rounded-xl border p-2.5 flex items-center justify-between transition-colors cursor-pointer ${
                        chosen
                          ? 'bg-cyan-500/20 border-cyan-400 text-white'
                          : 'bg-slate-950/80 border-slate-800 text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <img src={p.artwork_url} alt={p.display_name} className="w-10 h-10 object-contain" />
                        <div className="text-left">
                          <div className="text-xs font-black">{p.nickname || p.display_name}</div>
                          <div className="text-[10px] text-slate-400 uppercase">
                            {p.primary_type}
                            {p.secondary_type ? ` / ${p.secondary_type}` : ''} • Lv.{p.level}
                          </div>
                        </div>
                      </div>
                      <span className="font-mono-num text-xs font-black text-amber-300">
                        CP {p.cp}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAcceptingListing(null)}
                className="px-4 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs font-bold text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyAction || eligibleForAcceptingListing.length === 0}
                onClick={handleExecuteGtsSwap}
                className="px-5 py-2 rounded-xl bg-gradient-to-r from-cyan-400 to-fuchsia-500 disabled:opacity-40 text-slate-950 text-xs font-black cursor-pointer"
              >
                Confirm GTS Swap
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Celebratory Multi-Stage Trade Warp & Holo Trade Complete Showcase */}
      {tradeResult && (
        <TradeEvolutionModal
          result={tradeResult}
          isNewDexEntry={Boolean(tradeResult.isNewDexEntry)}
          onClose={() => setTradeResult(null)}
          onTradeAgain={() => setTradeResult(null)}
          onAddToSquad={async (pokemon) => {
            if (!addToSquad || !pokemon?.id) return false;
            const res = await addToSquad(pokemon.id);
            if (res?.ok === false) {
              showToast(res.error || 'Active Squad is full (6/6).', 'error');
              return false;
            }
            showToast(`${pokemon.display_name} added to your Active Squad!`, 'success');
            return true;
          }}
          onGoToSquad={() => {
            setTradeResult(null);
            onNavigate?.('squad');
          }}
        />
      )}
    </main>
  );
}
