import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { isSupabaseConfigured, supabase } from '../services/supabaseClient.js';
import { hydratePokemonSummary } from '../services/progressionService.js';
import {
  buildMilestoneCaughtPokemonPayload,
  extractMilestoneSyncKeyFromEntry,
  findMissingMilestoneCollectionItems,
} from '../utils/milestoneStorageSync.js';
import {
  inferObtainedFromLabel,
  inferPokemonSource,
  invalidateOwnedPokemonCache,
} from '../utils/unifiedCollection.js';
import {
  buildSafeCaughtPokemonInsertRow,
  buildTradedCaughtPokemonPayload,
  extractTradeOriginKey,
  findMissingTradedPokemonFromHistory,
  isValidUuid,
  readReleasedTradeOriginKeys,
  recordReleasedTradeOriginKey,
} from '../utils/tradeStorageSync.js';
import {
  findExistingOwnedMatch,
  isDuplicateConstraintError,
  normalizeOriginKey,
} from '../utils/pokemonDuplicateGuard.js';
import { loadTradeHistory } from '../services/pokeexchangeService.js';
import { NATIONAL_DEX_MAX } from '../data/nationalDex1025.js';
import { markDailyLoopStepCompleted } from '../utils/dailyLoopTracker.js';
import {
  formatRewardToastSubtitle,
  POKECOINS_CHANGED_EVENT,
  TRAINER_BAG_CHANGED_EVENT,
} from '../utils/crossModeEconomy.js';
import { playSfx } from '../lib/audioEngine.ts';
import { trackModeEvent } from '../lib/modeAnalytics.ts';
import { useAuth } from './useAuth.jsx';
import { useProgression } from './useProgression.jsx';

const ACTIVE_SQUAD_LIMIT = 6;
const STORAGE_MAX_CAPACITY = 500;
const DEFAULT_CATCH_INVENTORY = {
  'poke-ball': 124,
  'great-ball': 32,
  'ultra-ball': 15,
  'quick-ball': 8,
  'dusk-ball': 8,
  'premier-ball': 6,
  'master-ball': 2,
  'razz-berry': 6,
  'nanab-berry': 4,
  'pinap-berry': 5,
  'golden-razz-berry': 3,
  'silver-pinap-berry': 2,
};

const LOCAL_STORAGE_KEY = 'pda_caught_pokemon_storage_v1';
const LOCAL_INVENTORY_KEY = 'pda_catch_inventory_v1';
const LOCAL_POKEPACKS_STATE_KEY = 'pda_pokepacks_state_v1';
const LOCAL_CAUGHT_DEX_KEY = 'pda_caught_pokedex_registry_v1';
const LOCAL_RELEASED_MILESTONES_PREFIX = 'pda_milestone_released_keys_v1_';

function readReleasedMilestoneKeys(scope) {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(`${LOCAL_RELEASED_MILESTONES_PREFIX}${scope || 'guest'}`);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return new Set(Array.isArray(parsed) ? parsed : []);
  } catch {
    return new Set();
  }
}

function recordReleasedMilestoneKey(scope, syncKey) {
  if (typeof window === 'undefined' || !syncKey) return;
  try {
    const set = readReleasedMilestoneKeys(scope);
    set.add(syncKey);
    window.localStorage.setItem(
      `${LOCAL_RELEASED_MILESTONES_PREFIX}${scope || 'guest'}`,
      JSON.stringify(Array.from(set))
    );
  } catch {
    // Ignore storage quota issues
  }
}

function isMissingColumnError(error) {
  const code = String(error?.code || '');
  const msg = String(error?.message || error || '').toLowerCase();
  return (
    code === '42703' ||
    code === 'PGRST204' ||
    ((msg.includes('milestone_sync_key') ||
      msg.includes('obtained_from') ||
      msg.includes('origin_key') ||
      msg.includes('source')) &&
      (msg.includes('column') || msg.includes('schema cache') || msg.includes('could not find')))
  );
}

function isDuplicateKeyError(error) {
  const code = String(error?.code || '');
  const msg = String(error?.message || error || '').toLowerCase();
  return code === '23505' || msg.includes('duplicate key') || msg.includes('unique constraint');
}

function buildDexRecordFromPokemon(p, existing = null) {
  const sid = Number(p?.species_id || p?.pokemon_id || 0);
  if (!sid || sid <= 0) return null;
  const cleanName = String(p.display_name || p.name || `#${sid}`).replace(/^Shiny\s+/i, '');
  const isShiny = Boolean(p.is_shiny || p.isShiny || /^shiny\s+/i.test(String(p.display_name || '')));
  return {
    species_id: sid,
    name: p.name || cleanName.toLowerCase(),
    display_name: existing?.display_name || cleanName,
    primary_type: p.primary_type || existing?.primary_type || 'normal',
    secondary_type: p.secondary_type ?? existing?.secondary_type ?? null,
    artwork_url: `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${sid}.png`,
    best_cp: Math.max(Number(existing?.best_cp || 0), Number(p.cp || 0)),
    times_caught: Math.max(1, Number(existing?.times_caught || 0)),
    caught_shiny: Boolean(existing?.caught_shiny || isShiny),
    first_caught_at: existing?.first_caught_at || p.caught_at || new Date().toISOString(),
  };
}

function readLocalCaughtDex(seedList = []) {
  let stored = {};
  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(LOCAL_CAUGHT_DEX_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') stored = parsed;
      }
    } catch {
      stored = {};
    }
  }
  const merged = { ...stored };
  (seedList || []).forEach((p) => {
    if (p?.is_fusion) return;
    const sid = Number(p?.species_id || p?.pokemon_id || 0);
    if (!sid) return;
    const rec = buildDexRecordFromPokemon(p, merged[sid]);
    if (rec) merged[sid] = rec;
  });
  return merged;
}

function writeLocalCaughtDex(registry) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCAL_CAUGHT_DEX_KEY, JSON.stringify(registry));
  } catch {
    // Ignore storage quota issues
  }
}

const STARTER_SEED_POKEMON = [
  {
    id: 'seed-pikachu-25',
    pokemon_id: 25,
    species_id: 25,
    name: 'pikachu',
    display_name: 'Pikachu',
    nickname: 'Sparky',
    primary_type: 'electric',
    secondary_type: null,
    cp: 485,
    level: 16,
    is_favorite: true,
    trade_locked: false,
    is_shiny: false,
    tags: ['Starter'],
    notes: 'My first partner Pokémon!',
    original_trainer: null,
    in_squad: true,
    squad_slot: 1,
    is_fusion: false,
    fusion_data: null,
    caught_biome: 'Viridian Meadow',
    ball_used: 'Poké Ball',
    artwork_url:
      'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/25.png',
    weight_kg: 6.0,
    height_m: 0.4,
    gender: 'Male',
    caught_at: new Date(Date.now() - 1000 * 60 * 12).toISOString(),
  },
];

function normalizeCaughtEntry(p) {
  if (!p) return p;
  const pid = Number(p.pokemon_id || p.species_id || p.id || 0);
  const sid = Number(p.species_id || pid || 0);
  const rawName =
    (typeof p.display_name === 'string' && p.display_name.trim()) ||
    (typeof p.name === 'string' && p.name.trim()) ||
    (sid > 0 ? `Pokémon #${sid}` : 'Pokémon');
  return {
    ...p,
    pokemon_id: pid || p.pokemon_id || 25,
    species_id: sid || p.species_id || 25,
    name: (typeof p.name === 'string' && p.name.trim()) || rawName.toLowerCase(),
    display_name: rawName,
    primary_type: String(p.primary_type || 'normal').toLowerCase(),
    secondary_type: p.secondary_type ? String(p.secondary_type).toLowerCase() : null,
    cp: Number(p.cp || 300),
    level: Number(p.level || 10),
    weight_kg: Number(p.weight_kg ?? 6.0),
    height_m: Number(p.height_m ?? 0.4),
    gender: p.gender || 'Male',
    artwork_url:
      p.artwork_url ||
      `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${pid || 25}.png`,
    tags: Array.isArray(p.tags) ? p.tags : [],
    notes: typeof p.notes === 'string' ? p.notes : '',
    trade_locked: Boolean(p.trade_locked),
    is_shiny: Boolean(
      p.is_shiny ||
        p.isShiny ||
        String(rawName).toLowerCase().startsWith('shiny ')
    ),
    original_trainer: p.original_trainer || null,
    milestone_sync_key: p.milestone_sync_key || null,
    source: inferPokemonSource(p),
    obtained_from: inferObtainedFromLabel(p),
    origin_key: p.origin_key || p.milestone_sync_key || null,
  };
}

function isMissingMigrationError(error) {
  const msg = String(error?.message || error || '').toLowerCase();
  return (
    msg.includes('does not exist') ||
    msg.includes('relation') ||
    msg.includes('schema cache') ||
    msg.includes('42p01')
  );
}

function readLocalCaughtList() {
  if (typeof window === 'undefined') return STARTER_SEED_POKEMON.map(normalizeCaughtEntry);
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return STARTER_SEED_POKEMON.map(normalizeCaughtEntry);
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0
      ? parsed.map(normalizeCaughtEntry)
      : STARTER_SEED_POKEMON.map(normalizeCaughtEntry);
  } catch {
    return STARTER_SEED_POKEMON.map(normalizeCaughtEntry);
  }
}

function writeLocalCaughtList(list) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(list.slice(0, STORAGE_MAX_CAPACITY)));
  } catch {
    // Ignore storage quota issues
  }
}

function readLocalInventory() {
  if (typeof window === 'undefined') return { ...DEFAULT_CATCH_INVENTORY };
  try {
    const raw = window.localStorage.getItem(LOCAL_INVENTORY_KEY);
    if (!raw) return { ...DEFAULT_CATCH_INVENTORY };
    return { ...DEFAULT_CATCH_INVENTORY, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_CATCH_INVENTORY };
  }
}

function writeLocalInventory(inv) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCAL_INVENTORY_KEY, JSON.stringify(inv));
  } catch {
    // Ignore
  }
}

function getScopedPokepacksKeys(userId = null) {
  const keys = [LOCAL_POKEPACKS_STATE_KEY];
  if (userId) keys.unshift(`${LOCAL_POKEPACKS_STATE_KEY}:${userId}`);
  return keys;
}

function readPokepacksSpeciesIds(userId = null) {
  const ids = new Set();
  if (typeof window === 'undefined') return ids;
  for (const key of getScopedPokepacksKeys(userId)) {
    try {
      const raw = window.localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      const col = Array.isArray(parsed?.collection) ? parsed.collection : [];
      col.forEach((entry) => {
        const sid = Number(entry?.card?.pokemon_id || entry?.pokemon_id || 0);
        if (sid >= 1 && sid <= NATIONAL_DEX_MAX) ids.add(sid);
      });
    } catch {
      // Ignore malformed local cache
    }
  }
  return ids;
}

function syncLocalPokeCoins(delta, userId = null) {
  if (typeof window === 'undefined' || !delta) return null;
  let latestBalance = null;
  for (const key of getScopedPokepacksKeys(userId)) {
    try {
      const raw = window.localStorage.getItem(key);
      const parsed = raw ? JSON.parse(raw) : { wallet: { pokecoins: 2450 } };
      const current = Number(parsed?.wallet?.pokecoins ?? 2450);
      const nextCoins = Math.max(0, current + delta);
      parsed.wallet = { ...(parsed.wallet || {}), pokecoins: nextCoins };
      window.localStorage.setItem(key, JSON.stringify(parsed));
      if (latestBalance === null) latestBalance = nextCoins;
    } catch {
      // Ignore storage quota errors
    }
  }
  if (latestBalance !== null) {
    try {
      window.dispatchEvent(
        new CustomEvent(POKECOINS_CHANGED_EVENT, { detail: { pokecoins: latestBalance } })
      );
    } catch {
      // Ignore dispatch errors
    }
  }
  return latestBalance;
}

function getLocalPokeCoins(userId = null) {
  if (typeof window === 'undefined') return 2450;
  for (const key of getScopedPokepacksKeys(userId)) {
    try {
      const raw = window.localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (parsed?.wallet && typeof parsed.wallet.pokecoins === 'number') {
        return Number(parsed.wallet.pokecoins);
      }
    } catch {
      // Ignore
    }
  }
  return 2450;
}

const PokemonStorageContext = createContext(null);

export function PokemonStorageProvider({ children }) {
  const { user, isRegistered } = useAuth();
  const { bundle: progressionBundle, pushToast: pushProgressionToast } = useProgression();
  const [caughtList, setCaughtList] = useState(() => readLocalCaughtList());
  const [caughtDexRegistry, setCaughtDexRegistry] = useState(() =>
    readLocalCaughtDex(readLocalCaughtList())
  );
  const [inventory, setInventory] = useState(() => readLocalInventory());
  const [pokecoins, setPokecoins] = useState(() => getLocalPokeCoins(isRegistered ? user?.id : null));
  const [pokepacksVersion, setPokepacksVersion] = useState(0);
  const [loading, setLoading] = useState(false);
  const [storageHydrated, setStorageHydrated] = useState(false);
  const [storageSource, setStorageSource] = useState('local');
  const [pendingFusionHeadId, setPendingFusionHeadId] = useState(null);
  const [pendingArenaDeployPokemon, setPendingArenaDeployPokemon] = useState(null);
  const [pendingTradePokemonId, setPendingTradePokemonId] = useState(null);

  const caughtListRef = useRef(caughtList);
  useEffect(() => {
    caughtListRef.current = caughtList;
  }, [caughtList]);

  const milestoneSyncInFlightRef = useRef(false);
  const pendingMilestoneSyncRef = useRef(null);
  const lastMilestoneFingerprintRef = useRef('');
  const tradeReconcileScopeRef = useRef('');
  const tradeReconcileInFlightRef = useRef(false);

  const refreshStorage = useCallback(async () => {
    if (!isRegistered || !user?.id || !isSupabaseConfigured() || !supabase) {
      setStorageSource('local');
      setStorageHydrated(true);
      return caughtListRef.current;
    }

    setLoading(true);
    try {
      const [caughtRes, invRes] = await Promise.all([
        supabase
          .from('caught_pokemon')
          .select('*')
          .eq('user_id', user.id)
          .order('caught_at', { ascending: false })
          .limit(STORAGE_MAX_CAPACITY),
        supabase
          .from('trainer_catch_inventory')
          .select('*')
          .eq('user_id', user.id)
          .maybeSingle(),
      ]);

      if (caughtRes.error) {
        if (isMissingMigrationError(caughtRes.error)) {
          setStorageSource('local');
          return caughtListRef.current;
        }
        throw caughtRes.error;
      }

      let latestList = caughtListRef.current;
      if (Array.isArray(caughtRes.data)) {
        if (caughtRes.data.length > 0) {
          const normalized = caughtRes.data.map(normalizeCaughtEntry);
          latestList = normalized;
          caughtListRef.current = normalized;
          setCaughtList(normalized);
          writeLocalCaughtList(normalized);
          setCaughtDexRegistry((prev) => {
            const next = { ...prev };
            normalized.forEach((p) => {
              if (p.is_fusion) return;
              const sid = Number(p.species_id || p.pokemon_id || 0);
              if (!sid) return;
              const rec = buildDexRecordFromPokemon(p, next[sid]);
              if (rec) next[sid] = rec;
            });
            writeLocalCaughtDex(next);
            return next;
          });
        }
      }
      if (invRes.data && !invRes.error) {
        const nextInv = {
          'poke-ball': Number(invRes.data.poke_balls ?? DEFAULT_CATCH_INVENTORY['poke-ball']),
          'great-ball': Number(invRes.data.great_balls ?? DEFAULT_CATCH_INVENTORY['great-ball']),
          'ultra-ball': Number(invRes.data.ultra_balls ?? DEFAULT_CATCH_INVENTORY['ultra-ball']),
          'razz-berry': Number(invRes.data.razz_berries ?? DEFAULT_CATCH_INVENTORY['razz-berry']),
          'nanab-berry': Number(invRes.data.nanab_berries ?? DEFAULT_CATCH_INVENTORY['nanab-berry']),
        };
        setInventory(nextInv);
        writeLocalInventory(nextInv);
      }
      setStorageSource('supabase');
      return latestList;
    } catch {
      setStorageSource('local');
      return caughtListRef.current;
    } finally {
      setLoading(false);
      setStorageHydrated(true);
    }
  }, [isRegistered, user?.id]);

  // Sync from Supabase `caught_pokemon` & `trainer_catch_inventory` when signed in
  useEffect(() => {
    setStorageHydrated(false);
    setPokecoins(getLocalPokeCoins(isRegistered ? user?.id : null));
    refreshStorage();
  }, [refreshStorage, isRegistered, user?.id]);

  // Keep shared PokéCoins, Trainer's Bag inventory & PokéPacks species synced live across modes
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const handleCoinsSync = (evt) => {
      const explicit = evt?.detail?.pokecoins;
      if (typeof explicit === 'number' && Number.isFinite(explicit)) {
        setPokecoins(Math.max(0, Math.round(explicit)));
      } else {
        setPokecoins(getLocalPokeCoins(isRegistered ? user?.id : null));
      }
      setPokepacksVersion((v) => v + 1);
    };
    const handleBagSync = () => {
      setInventory(readLocalInventory());
    };
    window.addEventListener(POKECOINS_CHANGED_EVENT, handleCoinsSync);
    window.addEventListener(TRAINER_BAG_CHANGED_EVENT, handleBagSync);
    window.addEventListener('storage', handleCoinsSync);
    window.addEventListener('storage', handleBagSync);
    return () => {
      window.removeEventListener(POKECOINS_CHANGED_EVENT, handleCoinsSync);
      window.removeEventListener(TRAINER_BAG_CHANGED_EVENT, handleBagSync);
      window.removeEventListener('storage', handleCoinsSync);
      window.removeEventListener('storage', handleBagSync);
    };
  }, [isRegistered, user?.id]);

  const activeSquad = useMemo(() => {
    return caughtList
      .filter((p) => Boolean(p.in_squad))
      .sort((a, b) => Number(a.squad_slot || 99) - Number(b.squad_slot || 99))
      .slice(0, ACTIVE_SQUAD_LIMIT);
  }, [caughtList]);

  const squadPower = useMemo(
    () => activeSquad.reduce((sum, p) => sum + Number(p.cp || 0), 0),
    [activeSquad]
  );

  const registerSpeciesInDex = useCallback((pokemon, incrementCount = true) => {
    if (!pokemon || pokemon.is_fusion) return;
    const sid = Number(pokemon.species_id || pokemon.pokemon_id || 0);
    if (!sid || sid <= 0) return;
    setCaughtDexRegistry((prev) => {
      const existing = prev[sid] || null;
      const base = buildDexRecordFromPokemon(pokemon, existing);
      if (!base) return prev;
      const next = {
        ...prev,
        [sid]: {
          ...base,
          times_caught: incrementCount
            ? Number(existing?.times_caught || 0) + 1
            : Math.max(1, Number(existing?.times_caught || 1)),
        },
      };
      writeLocalCaughtDex(next);
      return next;
    });
  }, []);

  const uniqueSpeciesSet = useMemo(() => {
    const set = new Set();
    Object.keys(caughtDexRegistry || {}).forEach((k) => {
      const n = Number(k);
      if (n >= 1 && n <= NATIONAL_DEX_MAX) set.add(n);
    });
    caughtList.forEach((p) => {
      if (!p.is_fusion) {
        const n = Number(p.species_id || p.pokemon_id || 0);
        if (n >= 1 && n <= NATIONAL_DEX_MAX) set.add(n);
      }
    });
    (progressionBundle?.collection || []).forEach((item) => {
      const n = Number(item?.species_id || item?.pokemon_id || item?.id || 0);
      if (n >= 1 && n <= NATIONAL_DEX_MAX) set.add(n);
    });
    const packIds = readPokepacksSpeciesIds(isRegistered ? user?.id : null);
    packIds.forEach((n) => set.add(n));
    return set;
  }, [caughtDexRegistry, caughtList, progressionBundle?.collection, isRegistered, user?.id, pokepacksVersion]);

  const boxCountsBySpecies = useMemo(() => {
    const counts = {};
    caughtList.forEach((p) => {
      if (p.is_fusion) return;
      const sid = Number(p.species_id || p.pokemon_id || 0);
      if (sid > 0) counts[sid] = (counts[sid] || 0) + 1;
    });
    return counts;
  }, [caughtList]);

  const totalBallsCount = useMemo(
    () =>
      Number(inventory['poke-ball'] || 0) +
      Number(inventory['great-ball'] || 0) +
      Number(inventory['ultra-ball'] || 0) +
      Number(inventory['quick-ball'] || 0) +
      Number(inventory['dusk-ball'] || 0) +
      Number(inventory['premier-ball'] || 0) +
      Number(inventory['master-ball'] || 0),
    [inventory]
  );

  const adjustPokeCoins = useCallback(
    (delta) => {
      const safeDelta = Math.round(Number(delta || 0));
      if (!safeDelta) return;
      const synced = syncLocalPokeCoins(safeDelta, isRegistered ? user?.id : null);
      setPokecoins((prev) =>
        typeof synced === 'number' ? synced : Math.max(0, prev + safeDelta)
      );
    },
    [isRegistered, user?.id]
  );

  const persistInventory = useCallback(
    (nextInv, totalCaughtCount) => {
      writeLocalInventory(nextInv);
      if (isRegistered && user?.id && isSupabaseConfigured() && supabase && storageSource === 'supabase') {
        supabase
          .from('trainer_catch_inventory')
          .upsert({
            user_id: user.id,
            poke_balls: nextInv['poke-ball'],
            great_balls: nextInv['great-ball'],
            ultra_balls: nextInv['ultra-ball'],
            razz_berries: nextInv['razz-berry'],
            nanab_berries: nextInv['nanab-berry'],
            total_caught: totalCaughtCount,
            updated_at: new Date().toISOString(),
          })
          .then(() => {})
          .catch(() => {});
      }
    },
    [isRegistered, user?.id, storageSource]
  );

  const consumeCatchItem = useCallback(
    (itemId) => {
      setInventory((prev) => {
        const cur = Number(prev[itemId] || 0);
        if (cur <= 0) return prev;
        const next = { ...prev, [itemId]: cur - 1 };
        writeLocalInventory(next);
        return next;
      });
      if (isRegistered && user?.id && isSupabaseConfigured() && supabase) {
        supabase
          .rpc('consume_trainer_bag_item_rpc', { p_item_id: itemId, p_qty: 1 })
          .then(() => {})
          .catch(() => {});
      }
    },
    [isRegistered, user?.id]
  );

  const restockFreeBalls = useCallback(() => {
    setInventory((prev) => {
      const next = {
        ...prev,
        'poke-ball': Math.max(Number(prev['poke-ball'] || 0), 25),
        'great-ball': Math.max(Number(prev['great-ball'] || 0), 6),
        'razz-berry': Math.max(Number(prev['razz-berry'] || 0), 4),
        'pinap-berry': Math.max(Number(prev['pinap-berry'] || 0), 3),
      };
      persistInventory(next, caughtList.length);
      return next;
    });
  }, [persistInventory, caughtList.length]);

  const grantCatchItems = useCallback(
    (itemsMap = {}) => {
      const entries = Object.entries(itemsMap || {}).filter(
        ([, rawQty]) => Math.floor(Number(rawQty || 0)) > 0
      );
      if (entries.length === 0) return;
      setInventory((prev) => {
        const next = { ...prev };
        for (const [itemId, rawQty] of entries) {
          const qty = Math.floor(Number(rawQty || 0));
          next[itemId] = Math.max(0, Number(next[itemId] || 0) + qty);
        }
        persistInventory(next, caughtListRef.current.length);
        if (typeof window !== 'undefined') {
          try {
            window.dispatchEvent(
              new CustomEvent(TRAINER_BAG_CHANGED_EVENT, { detail: { items: itemsMap } })
            );
          } catch {
            // Ignore
          }
        }
        return next;
      });
    },
    [persistInventory]
  );

  const grantCrossModeReward = useCallback(
    ({
      coins = 0,
      xp = 0,
      items = null,
      title = 'Reward Earned!',
      dailyStepId = 'step_3_battle',
      silent = false,
    } = {}) => {
      const safeCoins = Math.max(0, Math.round(Number(coins || 0)));
      const hasItems =
        items && Object.values(items).some((q) => Math.floor(Number(q || 0)) > 0);
      if (safeCoins > 0) adjustPokeCoins(safeCoins);
      if (hasItems) grantCatchItems(items);
      if (isRegistered && user?.id && isSupabaseConfigured() && supabase && (safeCoins > 0 || hasItems)) {
        supabase
          .rpc('award_cross_mode_reward_rpc', {
            p_source: title || 'cross_mode',
            p_coins: safeCoins,
            p_items: items || {},
          })
          .then(() => {})
          .catch(() => {});
      }
      if (dailyStepId) {
        markDailyLoopStepCompleted(dailyStepId, isRegistered ? user?.id : null);
      }
      trackModeEvent('battle_finished', title || 'battle');
      if (!silent && (safeCoins > 0 || hasItems || Number(xp || 0) > 0)) {
        playSfx('sfx-reward-coins', { forceGesture: true, volumeScale: 0.75 });
        const subtitle = formatRewardToastSubtitle({
          coins: safeCoins,
          xp,
          items,
        });
        pushProgressionToast?.({
          kind: 'reward',
          title,
          subtitle,
        });
      }
    },
    [adjustPokeCoins, grantCatchItems, isRegistered, user?.id, pushProgressionToast]
  );

  /**
   * Registers a wild `/catch` capture in the Pokédex (`caughtDexRegistry`) and
   * awards PokéCoins WITHOUT adding it to My Pokémon (`caughtList` / `caught_pokemon`).
   */
  const registerPokedexCatchOnly = useCallback(
    (specimen, { coinsEarned = 0 } = {}) => {
      const normalized = normalizeCaughtEntry({
        ...specimen,
        in_squad: false,
        squad_slot: null,
        source: 'caught',
      });
      registerSpeciesInDex(normalized, true);
      markDailyLoopStepCompleted('step_1_collect', isRegistered ? user?.id : null);
      trackModeEvent('catch_completed', 'catch');
      if (coinsEarned > 0) {
        adjustPokeCoins(coinsEarned);
      }
      return normalized;
    },
    [registerSpeciesInDex, adjustPokeCoins, isRegistered, user?.id]
  );

  const addCaughtPokemon = useCallback(
    async (
      encounter,
      {
        ballName = 'Poké Ball',
        autoAddToSquad = false,
        coinsEarned = 0,
        suppressDuplicateToast = false,
        checkSpeciesOwnership = false,
      } = {}
    ) => {
      const normalizedOriginKey = normalizeOriginKey(encounter?.origin_key);
      const rawSource = String(encounter?.source || (encounter?.is_fusion ? 'fusion' : 'caught'))
        .trim()
        .toLowerCase();
      const canonicalSource = rawSource === 'pokepacks' || rawSource === 'packs' ? 'pack' : rawSource;

      // Pre-mutation duplicate guard: abort cleanly before mutating local state or firing an insert
      if (normalizedOriginKey || checkSpeciesOwnership) {
        const dupCheck = findExistingOwnedMatch(
          caughtListRef.current,
          { ...encounter, origin_key: normalizedOriginKey, source: canonicalSource },
          caughtListRef.current.filter((p) => Boolean(p?.in_squad)),
          { checkSpeciesOwnership }
        );
        if (dupCheck.duplicate && dupCheck.existing) {
          if (!suppressDuplicateToast) {
            pushProgressionToast?.({
              kind: 'info',
              title: 'Not possible — already added',
              subtitle: `${dupCheck.existing.display_name || encounter?.display_name || 'This Pokémon'} is already in your binder/squad.`,
            });
          }
          return { ...dupCheck.existing, __duplicate: true };
        }
      }

      const currentSquadCount = caughtListRef.current.filter((p) => p.in_squad).length;
      const shouldJoinSquad = autoAddToSquad && currentSquadCount < ACTIVE_SQUAD_LIMIT;
      const usedSlots = new Set(caughtListRef.current.filter((p) => p.in_squad).map((p) => p.squad_slot));
      let nextSlot = null;
      if (shouldJoinSquad) {
        for (let s = 1; s <= ACTIVE_SQUAD_LIMIT; s += 1) {
          if (!usedSlots.has(s)) {
            nextSlot = s;
            break;
          }
        }
      }

      const localId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `caught-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;

      const entry = normalizeCaughtEntry({
        id: localId,
        pokemon_id: Number(encounter.pokemon_id || encounter.id),
        species_id: Number(encounter.species_id || encounter.pokemon_id || encounter.id),
        name: encounter.name || String(encounter.display_name || 'pokemon').toLowerCase(),
        display_name: encounter.display_name || encounter.name || 'Pokémon',
        nickname: encounter.nickname || null,
        primary_type: String(encounter.primary_type || 'normal').toLowerCase(),
        secondary_type: encounter.secondary_type
          ? String(encounter.secondary_type).toLowerCase()
          : null,
        cp: Number.isFinite(Number(encounter.cp)) ? Math.max(10, Number(encounter.cp)) : 400,
        level: Number.isFinite(Number(encounter.level)) ? Math.min(100, Math.max(1, Number(encounter.level))) : 15,
        is_favorite: false,
        trade_locked: false,
        is_shiny: Boolean(encounter.is_shiny || encounter.isShiny),
        tags: Array.isArray(encounter.tags) ? encounter.tags : [],
        notes: encounter.notes || '',
        original_trainer: encounter.original_trainer || null,
        in_squad: shouldJoinSquad,
        squad_slot: nextSlot,
        is_fusion: Boolean(encounter.is_fusion),
        fusion_data: encounter.fusion_data || null,
        caught_biome: encounter.biomeName || encounter.caught_biome || (canonicalSource === 'pack' ? 'PokéPacks' : 'Viridian Meadow'),
        ball_used: ballName,
        artwork_url:
          encounter.artwork_url ||
          `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${encounter.pokemon_id || encounter.id}.png`,
        weight_kg: Number(encounter.weight_kg || 6.0),
        height_m: Number(encounter.height_m || 0.4),
        gender: encounter.gender || 'Male',
        caught_at: new Date().toISOString(),
        source: canonicalSource,
        obtained_from:
          encounter.obtained_from ||
          (encounter.is_fusion
            ? 'PokéFusion Lab'
            : encounter.biomeName || encounter.caught_biome || 'Pokémon Catch'),
        origin_key: normalizedOriginKey,
      });

      setCaughtList((prev) => {
        if (normalizedOriginKey && prev.some((item) => normalizeOriginKey(item?.origin_key) === normalizedOriginKey)) {
          return prev;
        }
        const next = [entry, ...prev].slice(0, STORAGE_MAX_CAPACITY);
        caughtListRef.current = next;
        writeLocalCaughtList(next);
        return next;
      });
      registerSpeciesInDex(entry, true);
      invalidateOwnedPokemonCache(user?.id);

      if (coinsEarned > 0) {
        adjustPokeCoins(coinsEarned);
      }

      if (isRegistered && user?.id && isSupabaseConfigured() && supabase) {
        try {
          let res = await supabase
            .from('caught_pokemon')
            .insert(buildSafeCaughtPokemonInsertRow(entry, user.id, 'full'))
            .select()
            .single();

          if (res.error && isMissingColumnError(res.error)) {
            res = await supabase
              .from('caught_pokemon')
              .insert(buildSafeCaughtPokemonInsertRow(entry, user.id, 'mig040'))
              .select()
              .single();
          }

          if (res.error && isMissingColumnError(res.error)) {
            res = await supabase
              .from('caught_pokemon')
              .insert(buildSafeCaughtPokemonInsertRow(entry, user.id, 'core'))
              .select()
              .single();
          }

          // Idempotent Postgres 23505 / uq_caught_pokemon_user_origin_key conflict handling:
          // Never leave optimistic duplicates in local state and never emit raw DB constraint toasts.
          if (res.error && (isDuplicateKeyError(res.error) || isDuplicateConstraintError(res.error))) {
            let reconciled = null;
            if (normalizedOriginKey) {
              const { data: existingRow } = await supabase
                .from('caught_pokemon')
                .select('*')
                .eq('user_id', user.id)
                .eq('origin_key', normalizedOriginKey)
                .maybeSingle();
              if (existingRow) {
                reconciled = normalizeCaughtEntry(existingRow);
              }
            }

            setCaughtList((prev) => {
              const withoutOptimistic = prev.filter((item) => item.id !== localId);
              if (reconciled && !withoutOptimistic.some((item) => item.id === reconciled.id)) {
                const next = [reconciled, ...withoutOptimistic].slice(0, STORAGE_MAX_CAPACITY);
                caughtListRef.current = next;
                writeLocalCaughtList(next);
                return next;
              }
              caughtListRef.current = withoutOptimistic;
              writeLocalCaughtList(withoutOptimistic);
              return withoutOptimistic;
            });
            invalidateOwnedPokemonCache(user.id);

            if (!suppressDuplicateToast) {
              pushProgressionToast?.({
                kind: 'info',
                title: 'Not possible — already added',
                subtitle: `${entry.display_name} is already in your binder/squad.`,
              });
            }
            return { ...(reconciled || entry), __duplicate: true };
          }

          if (res.error) {
            throw res.error;
          }

          if (res.data) {
            const norm = normalizeCaughtEntry(res.data);
            setCaughtList((prev) => {
              const updated = prev.map((item) => (item.id === localId ? norm : item));
              caughtListRef.current = updated;
              writeLocalCaughtList(updated);
              return updated;
            });
            invalidateOwnedPokemonCache(user.id);
            return norm;
          }
        } catch (err) {
          if (isDuplicateKeyError(err) || isDuplicateConstraintError(err)) {
            setCaughtList((prev) => {
              const withoutOptimistic = prev.filter((item) => item.id !== localId);
              caughtListRef.current = withoutOptimistic;
              writeLocalCaughtList(withoutOptimistic);
              return withoutOptimistic;
            });
            if (!suppressDuplicateToast) {
              pushProgressionToast?.({
                kind: 'info',
                title: 'Not possible — already added',
                subtitle: `${entry.display_name} is already in your binder/squad.`,
              });
            }
            return { ...entry, __duplicate: true };
          }
          console.error('[CollectionSync]', {
            source: entry.source || 'caught',
            id: entry.pokemon_id,
            error: err,
          });
          pushProgressionToast?.({
            kind: 'error',
            title: `Could not sync ${entry.display_name} to Cloud Storage`,
            subtitle: 'Saved locally — retry when back online.',
          });
        }
      }

      return entry;
    },
    [isRegistered, user?.id, adjustPokeCoins, registerSpeciesInDex, pushProgressionToast]
  );

  /**
   * Syncs a Pokémon row that was ALREADY persisted server-side by `catch_attempt` RPC.
   * Deduplicates by `id` / `encounter_id` so the client state and Pokédex update cleanly
   * without issuing a duplicate INSERT into `public.caught_pokemon`.
   */
  const syncServerCaughtPokemon = useCallback(
    (serverRow, { coinsEarned = 0 } = {}) => {
      if (!serverRow) return null;
      const norm = normalizeCaughtEntry(serverRow);
      setCaughtList((prev) => {
        const already = prev.some(
          (item) =>
            item.id === norm.id ||
            (norm.encounter_id && item.encounter_id === norm.encounter_id)
        );
        const next = already
          ? prev.map((item) => (item.id === norm.id ? norm : item))
          : [norm, ...prev].slice(0, STORAGE_MAX_CAPACITY);
        writeLocalCaughtList(next);
        return next;
      });
      registerSpeciesInDex(norm, true);
      invalidateOwnedPokemonCache(user?.id);
      if (coinsEarned > 0) adjustPokeCoins(coinsEarned);
      return norm;
    },
    [registerSpeciesInDex, adjustPokeCoins, user?.id]
  );

  const addFusedPokemonToStorage = useCallback(
    async (fusion, artworkUrl = null) => {
      if (!fusion) return null;
      const headId = Number(fusion.alpha?.species_id || fusion.alpha?.id || 150);
      const bodyId = Number(fusion.beta?.species_id || fusion.beta?.id || 94);
      const hybridName = String(fusion.name || 'Hybrid').trim() || 'Hybrid';
      const resolvedArt =
        artworkUrl ||
        fusion.generatedArtworkUrl ||
        fusion.alpha?.artworkUrl ||
        `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${headId}.png`;
      const cp = Math.max(100, Math.round(Number(fusion.synergy?.combatPower || 12000) / 5));
      const fusionParents = {
        headId,
        bodyId,
        headName: fusion.alpha?.display_name || fusion.alpha?.name || `#${headId}`,
        bodyName: fusion.beta?.display_name || fusion.beta?.name || `#${bodyId}`,
      };
      const fusionStats = {
        hp: Number(fusion.stats?.hp || 80),
        atk: Number(fusion.stats?.attack || 85),
        def: Number(fusion.stats?.defense || 80),
        spatk: Number(fusion.stats?.special_attack || 90),
        spdef: Number(fusion.stats?.special_defense || 85),
        speed: Number(fusion.stats?.speed || 85),
        bst: Number(fusion.stats?.base_stat_total || 505),
      };
      const entry = await addCaughtPokemon(
        {
          id: `fusion_${headId}_${bodyId}_${Date.now()}`,
          pokemon_id: headId,
          species_id: headId,
          name: hybridName.toLowerCase(),
          display_name: hybridName,
          primary_type: String(fusion.types?.[0] || 'psychic').toLowerCase(),
          secondary_type: fusion.types?.[1] ? String(fusion.types[1]).toLowerCase() : null,
          cp,
          level: 50,
          is_fusion: true,
          fusion_parents: fusionParents,
          stats: fusionStats,
          signature_ability: fusion.splicedAbility?.display_name || null,
          signature_move: fusion.signatureMove?.display_name || null,
          sprite: resolvedArt,
          image_url: resolvedArt,
          fusion_data: {
            ...fusionParents,
            dexPair: fusion.dexPair,
            ability: fusion.splicedAbility?.display_name || null,
            signatureMove: fusion.signatureMove?.display_name || null,
            stats: fusionStats,
            bst: fusionStats.bst,
            syncRate: fusion.synergy?.syncRate,
          },
          caught_biome: 'PokéFusion Lab',
          artwork_url: resolvedArt,
        },
        { ballName: 'DNA Core', autoAddToSquad: false }
      );

      if (artworkUrl && isRegistered && user?.id && isSupabaseConfigured() && supabase) {
        supabase
          .from('fused_pokemon')
          .upsert({
            pair_key: `${headId}-${bodyId}`,
            head_id: headId,
            body_id: bodyId,
            fused_name: fusion.name,
            types: fusion.types || ['psychic'],
            ability_name: fusion.splicedAbility?.display_name || null,
            artwork_url: artworkUrl,
            source: 'fusion-lab',
            created_by: user.id,
          })
          .then(() => {})
          .catch(() => {});
      }

      return entry;
    },
    [addCaughtPokemon, isRegistered, user?.id]
  );

  const addToSquad = useCallback(
    async (entryId) => {
      let assignedSlot = null;
      setCaughtList((prev) => {
        const active = prev.filter((p) => p.in_squad);
        if (active.length >= ACTIVE_SQUAD_LIMIT) return prev;
        const usedSlots = new Set(active.map((p) => p.squad_slot));
        for (let s = 1; s <= ACTIVE_SQUAD_LIMIT; s += 1) {
          if (!usedSlots.has(s)) {
            assignedSlot = s;
            break;
          }
        }
        const next = prev.map((item) =>
          item.id === entryId
            ? { ...item, in_squad: true, squad_slot: assignedSlot }
            : item
        );
        writeLocalCaughtList(next);
        return next;
      });

      if (assignedSlot) {
        markDailyLoopStepCompleted('step_2_squad', isRegistered ? user?.id : null);
      }
      if (assignedSlot && isRegistered && user?.id && isSupabaseConfigured() && supabase && storageSource === 'supabase') {
        supabase
          .from('caught_pokemon')
          .update({ in_squad: true, squad_slot: assignedSlot })
          .eq('id', entryId)
          .eq('user_id', user.id)
          .then(() => {})
          .catch(() => {});
      }
      return Boolean(assignedSlot);
    },
    [isRegistered, user?.id, storageSource]
  );

  const removeFromSquad = useCallback(
    async (entryId) => {
      setCaughtList((prev) => {
        const next = prev.map((item) =>
          item.id === entryId ? { ...item, in_squad: false, squad_slot: null } : item
        );
        writeLocalCaughtList(next);
        return next;
      });

      if (isRegistered && user?.id && isSupabaseConfigured() && supabase && storageSource === 'supabase') {
        supabase
          .from('caught_pokemon')
          .update({ in_squad: false, squad_slot: null })
          .eq('id', entryId)
          .eq('user_id', user.id)
          .then(() => {})
          .catch(() => {});
      }
    },
    [isRegistered, user?.id, storageSource]
  );

  const toggleFavorite = useCallback(
    async (entryId) => {
      let nextFav = false;
      setCaughtList((prev) => {
        const next = prev.map((item) => {
          if (item.id === entryId) {
            nextFav = !item.is_favorite;
            return { ...item, is_favorite: nextFav };
          }
          return item;
        });
        writeLocalCaughtList(next);
        return next;
      });

      if (isRegistered && user?.id && isSupabaseConfigured() && supabase && storageSource === 'supabase') {
        supabase
          .from('caught_pokemon')
          .update({ is_favorite: nextFav })
          .eq('id', entryId)
          .eq('user_id', user.id)
          .then(() => {})
          .catch(() => {});
      }
    },
    [isRegistered, user?.id, storageSource]
  );

  const updatePokemonDetails = useCallback(
    async (entryId, updates = {}) => {
      const cleanPatch = {};
      if ('nickname' in updates) {
        const trimmed = String(updates.nickname || '').trim().slice(0, 24);
        cleanPatch.nickname = trimmed || null;
      }
      if ('tags' in updates && Array.isArray(updates.tags)) {
        cleanPatch.tags = [...new Set(updates.tags.map((t) => String(t).trim()).filter(Boolean))].slice(0, 8);
      }
      if ('notes' in updates) {
        cleanPatch.notes = String(updates.notes || '').trim().slice(0, 180);
      }
      if ('trade_locked' in updates) {
        cleanPatch.trade_locked = Boolean(updates.trade_locked);
      }
      if ('is_favorite' in updates) {
        cleanPatch.is_favorite = Boolean(updates.is_favorite);
      }

      setCaughtList((prev) => {
        const next = prev.map((item) =>
          item.id === entryId ? normalizeCaughtEntry({ ...item, ...cleanPatch }) : item
        );
        writeLocalCaughtList(next);
        return next;
      });

      if (isRegistered && user?.id && isSupabaseConfigured() && supabase && storageSource === 'supabase') {
        // Persist base columns first, then extended columns (graceful if migration 040 pending)
        supabase
          .from('caught_pokemon')
          .update(cleanPatch)
          .eq('id', entryId)
          .eq('user_id', user.id)
          .then(({ error }) => {
            if (error && ('nickname' in cleanPatch || 'is_favorite' in cleanPatch)) {
              const baseOnly = {};
              if ('nickname' in cleanPatch) baseOnly.nickname = cleanPatch.nickname;
              if ('is_favorite' in cleanPatch) baseOnly.is_favorite = cleanPatch.is_favorite;
              supabase
                .from('caught_pokemon')
                .update(baseOnly)
                .eq('id', entryId)
                .eq('user_id', user.id)
                .then(() => {})
                .catch(() => {});
            }
          })
          .catch(() => {});
      }
    },
    [isRegistered, user?.id, storageSource]
  );

  const powerUpPokemon = useCallback(
    async (entryId) => {
      const target = caughtList.find((p) => p.id === entryId);
      if (!target) return { ok: false, error: 'Pokémon not found.' };
      const { calculatePowerUpPreview } = await import('../exchange/pokeexchangeEngine.js');
      const preview = calculatePowerUpPreview(target);
      if (!preview.canPowerUp) {
        return { ok: false, error: 'Already at max Level 100!' };
      }
      if (pokecoins < preview.costCoins) {
        return {
          ok: false,
          error: `Need ${preview.costCoins} PokéCoins (you have ${pokecoins}).`,
        };
      }

      adjustPokeCoins(-preview.costCoins);
      setCaughtList((prev) => {
        const next = prev.map((item) =>
          item.id === entryId
            ? { ...item, level: preview.nextLevel, cp: preview.nextCp }
            : item
        );
        writeLocalCaughtList(next);
        return next;
      });

      if (isRegistered && user?.id && isSupabaseConfigured() && supabase && storageSource === 'supabase') {
        supabase
          .from('caught_pokemon')
          .update({ level: preview.nextLevel, cp: preview.nextCp })
          .eq('id', entryId)
          .eq('user_id', user.id)
          .then(() => {})
          .catch(() => {});
      }

      return { ok: true, ...preview };
    },
    [caughtList, pokecoins, adjustPokeCoins, isRegistered, user?.id, storageSource]
  );

  /**
   * Idempotently syncs claimed Milestone / Starter / Evolution / Mystery Vault
   * Pokémon into PokéBox Storage (`public.caught_pokemon` + local cache) so
   * every claimed reward (e.g. Cobalion) immediately appears on `/squad`.
   */
  const syncMilestoneCollectionToStorage = useCallback(
    async (collectionItems, { forceRefreshFirst = false } = {}) => {
      if (!Array.isArray(collectionItems) || collectionItems.length === 0) {
        return { synced: [], errors: [] };
      }
      if (milestoneSyncInFlightRef.current) {
        pendingMilestoneSyncRef.current = { collectionItems, forceRefreshFirst };
        return { synced: [], errors: [] };
      }

      milestoneSyncInFlightRef.current = true;
      const scope = isRegistered && user?.id ? user.id : 'guest';
      const releasedKeys = readReleasedMilestoneKeys(scope);
      const syncedEntries = [];
      const syncErrors = [];

      try {
        let baseList = caughtListRef.current;
        if (forceRefreshFirst && isRegistered && user?.id && isSupabaseConfigured() && supabase) {
          const refreshed = await refreshStorage();
          if (Array.isArray(refreshed)) baseList = refreshed;
        }

        const missingItems = findMissingMilestoneCollectionItems(
          collectionItems,
          baseList,
          releasedKeys
        );
        if (missingItems.length === 0) {
          return { synced: [], errors: [] };
        }

        // Batch-fetch authentic Pokédex metadata from public.pokemon when signed in
        const dbMetaByPokemonId = new Map();
        const canWriteSupabase = Boolean(
          isRegistered && user?.id && isSupabaseConfigured() && supabase
        );

        if (canWriteSupabase) {
          try {
            const missingIds = missingItems
              .map((item) => Number(item?.pokemon_id ?? item?.id ?? 0))
              .filter((n) => Number.isFinite(n) && n > 0);
            if (missingIds.length > 0) {
              const { data: pokeRows } = await supabase
                .from('pokemon')
                .select(
                  'id, species_id, name, display_name, primary_type, secondary_type, base_stat_total, official_artwork_url, front_default_sprite, weight, height'
                )
                .in('id', missingIds);
              if (Array.isArray(pokeRows)) {
                pokeRows.forEach((row) => dbMetaByPokemonId.set(Number(row.id), row));
              }
            }
          } catch (metaErr) {
            console.warn('[MilestoneStorageSync] Optional metadata lookup skipped:', metaErr);
          }
        }

        let milestoneColumnUnsupported = false;

        for (const item of missingItems) {
          const pid = Number(item?.pokemon_id ?? item?.id ?? 0);
          if (!Number.isFinite(pid) || pid <= 0) continue;

          const fallbackMeta = hydratePokemonSummary(pid);
          const payload = buildMilestoneCaughtPokemonPayload(item, {
            dbPokemonMeta: dbMetaByPokemonId.get(pid) || null,
            fallbackMeta,
          });
          if (!payload) continue;

          if (canWriteSupabase) {
            try {
              const rowToInsert = { ...payload, user_id: user.id };
              if (milestoneColumnUnsupported) {
                delete rowToInsert.milestone_sync_key;
              }

              let insertRes = await supabase
                .from('caught_pokemon')
                .insert(rowToInsert)
                .select()
                .single();

              // Graceful fallback if Migration 060 has not been run yet in Supabase SQL Editor
              if (insertRes.error && isMissingColumnError(insertRes.error)) {
                milestoneColumnUnsupported = true;
                const { milestone_sync_key: _omitKey, ...fallbackRow } = rowToInsert;
                insertRes = await supabase
                  .from('caught_pokemon')
                  .insert(fallbackRow)
                  .select()
                  .single();
              }

              if (insertRes.error) {
                if (isDuplicateKeyError(insertRes.error)) {
                  // Row already exists in DB (e.g. inserted by SQL trigger concurrently)
                  continue;
                }
                throw insertRes.error;
              }

              if (insertRes.data) {
                syncedEntries.push(normalizeCaughtEntry(insertRes.data));
              }
            } catch (err) {
              console.error('[MilestoneStorageSync] Failed to persist milestone reward:', {
                pokemonId: pid,
                name: payload.display_name,
                error: err,
              });
              syncErrors.push({
                pokemonId: pid,
                name: payload.display_name,
                message: err?.message || 'Unable to sync milestone Pokémon to PokéBox Storage.',
              });
            }
          } else {
            const localId =
              typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
                ? crypto.randomUUID()
                : `milestone-${pid}-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
            syncedEntries.push(normalizeCaughtEntry({ ...payload, id: localId }));
          }
        }

        if (syncedEntries.length > 0) {
          setCaughtList((prev) => {
            const existingIds = new Set(prev.map((p) => p.id));
            const existingSyncKeys = new Set(
              prev.map((p) => extractMilestoneSyncKeyFromEntry(p)).filter(Boolean)
            );
            const uniqueNew = syncedEntries.filter((entry) => {
              if (existingIds.has(entry.id)) return false;
              const k = extractMilestoneSyncKeyFromEntry(entry);
              if (k && existingSyncKeys.has(k)) return false;
              return true;
            });
            if (uniqueNew.length === 0) return prev;
            const next = [...uniqueNew, ...prev].slice(0, STORAGE_MAX_CAPACITY);
            caughtListRef.current = next;
            writeLocalCaughtList(next);
            return next;
          });

          syncedEntries.forEach((entry) => registerSpeciesInDex(entry, true));
          invalidateOwnedPokemonCache(user?.id);
        }

        if (syncErrors.length > 0) {
          const firstErr = syncErrors[0];
          pushProgressionToast?.({
            kind: 'error',
            title: `Could not sync ${firstErr.name} to PokéBox`,
            subtitle: `${firstErr.message} (Check Migration 060 / Storage sync).`,
          });
        }

        return { synced: syncedEntries, errors: syncErrors };
      } finally {
        milestoneSyncInFlightRef.current = false;
        const queued = pendingMilestoneSyncRef.current;
        if (queued) {
          pendingMilestoneSyncRef.current = null;
          void syncMilestoneCollectionToStorage(queued.collectionItems, {
            forceRefreshFirst: queued.forceRefreshFirst,
          });
        }
      }
    },
    [isRegistered, user?.id, refreshStorage, registerSpeciesInDex, pushProgressionToast]
  );

  // Automatically reconcile progression milestones/collection into PokéBox Storage
  // both on initial load (backfilling Cobalion etc.) and immediately after any claim.
  const progressionCollection = Array.isArray(progressionBundle?.collection)
    ? progressionBundle.collection
    : [];

  const progressionCollectionFingerprint = useMemo(
    () =>
      progressionCollection
        .map(
          (c) =>
            `${Number(c?.pokemon_id ?? c?.id ?? 0)}:${c?.unlock_source || ''}:${c?.milestone_level ?? ''}`
        )
        .sort()
        .join('|'),
    [progressionCollection]
  );

  useEffect(() => {
    if (!storageHydrated) return;
    if (progressionCollection.length === 0) return;

    const scope = isRegistered && user?.id ? user.id : 'guest';
    const scopedFingerprint = `${scope}::${progressionCollectionFingerprint}`;
    if (lastMilestoneFingerprintRef.current === scopedFingerprint) return;

    const hadPriorForScope = lastMilestoneFingerprintRef.current.startsWith(`${scope}::`);
    lastMilestoneFingerprintRef.current = scopedFingerprint;

    syncMilestoneCollectionToStorage(progressionCollection, {
      forceRefreshFirst: hadPriorForScope,
    });
  }, [
    storageHydrated,
    isRegistered,
    user?.id,
    progressionCollection,
    progressionCollectionFingerprint,
    syncMilestoneCollectionToStorage,
  ]);

  const deletePokemon = useCallback(
    async (entryId) => {
      const target = caughtList.find((p) => p.id === entryId);
      if (!target) return { ok: false, error: 'Pokémon not found.' };

      // Guarantee its species stays PERMANENTLY registered in Catch Pokédex before deleting!
      registerSpeciesInDex(target, false);

      // If this was a milestone-synced Pokémon, remember intentional release so
      // client reconciliation does not resurrect it on the next render.
      const scope = isRegistered && user?.id ? user.id : 'guest';
      const milestoneSyncKey = extractMilestoneSyncKeyFromEntry(target);
      if (milestoneSyncKey) {
        recordReleasedMilestoneKey(scope, milestoneSyncKey);
      }
      const tradeOriginKey = extractTradeOriginKey(target);
      if (tradeOriginKey) {
        recordReleasedTradeOriginKey(scope, tradeOriginKey);
      }

      const { calculateReleaseReward } = await import('../exchange/pokeexchangeEngine.js');
      const coinsEarned = calculateReleaseReward(target);
      setCaughtList((prev) => {
        const next = prev.filter((item) => item.id !== entryId);
        caughtListRef.current = next;
        writeLocalCaughtList(next);
        return next;
      });
      invalidateOwnedPokemonCache(user?.id);
      adjustPokeCoins(coinsEarned);

      if (isRegistered && user?.id && isSupabaseConfigured() && supabase && storageSource === 'supabase') {
        supabase
          .from('caught_pokemon')
          .delete()
          .eq('id', entryId)
          .eq('user_id', user.id)
          .then(() => {})
          .catch(() => {});
      }

      return { ok: true, coinsEarned, deletedPokemon: target };
    },
    [caughtList, adjustPokeCoins, isRegistered, user?.id, storageSource, registerSpeciesInDex]
  );

  const releasePokemon = useCallback(
    async (entryId) => {
      const target = caughtList.find((p) => p.id === entryId);
      if (!target) return { ok: false, error: 'Pokémon not found.' };
      if (target.in_squad) {
        return { ok: false, error: 'Remove from Active Squad before releasing.' };
      }
      if (target.trade_locked || target.is_favorite) {
        return { ok: false, error: 'Unlock and unfavorite before releasing.' };
      }
      return deletePokemon(entryId);
    },
    [caughtList, deletePokemon]
  );

  const completeTradeSwap = useCallback(
    async ({ outgoingId, incomingPokemon, persistedViaRpc = false }) => {
      const scope = isRegistered && user?.id ? user.id : 'guest';
      const originKey = extractTradeOriginKey(incomingPokemon) || incomingPokemon?.origin_key || null;

      // Check existing memory + local storage by origin_key for strict idempotency
      if (originKey) {
        const existingInMemory = caughtListRef.current.find(
          (item) => extractTradeOriginKey(item) === originKey || item?.origin_key === originKey
        );
        if (existingInMemory) {
          return existingInMemory;
        }
        const existingLocal = readLocalCaughtList().find(
          (item) => extractTradeOriginKey(item) === originKey || item?.origin_key === originKey
        );
        if (existingLocal) {
          return existingLocal;
        }
      }

      // If the outgoing Pokémon was itself previously received via trade, record its
      // origin_key as released/transferred so history reconciliation never resurrects it.
      const outgoingEntry = caughtListRef.current.find((item) => item.id === outgoingId);
      const outgoingTradeKey = extractTradeOriginKey(outgoingEntry);
      if (outgoingTradeKey) {
        recordReleasedTradeOriginKey(scope, outgoingTradeKey);
      }

      const localId =
        incomingPokemon?.id && persistedViaRpc && isValidUuid(incomingPokemon.id)
          ? incomingPokemon.id
          : typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : `traded-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;

      const existingTags = Array.isArray(incomingPokemon?.tags) ? incomingPokemon.tags : [];
      const nextTags = existingTags.some((t) => String(t).toLowerCase() === 'traded')
        ? existingTags
        : [...existingTags, 'Traded'];
      const partnerName = String(incomingPokemon?.original_trainer || '').trim();

      const storedIncoming = normalizeCaughtEntry({
        ...incomingPokemon,
        id: localId,
        origin_key: originKey,
        in_squad: false,
        squad_slot: null,
        is_favorite: false,
        trade_locked: false,
        source: 'traded',
        obtained_from:
          incomingPokemon?.obtained_from ||
          (partnerName ? `Trade with ${partnerName}` : 'PokéExchange Trade'),
        tags: nextTags,
        caught_at: new Date().toISOString(),
      });

      setCaughtList((prev) => {
        if (
          originKey &&
          prev.some((item) => extractTradeOriginKey(item) === originKey || item?.origin_key === originKey)
        ) {
          return prev;
        }
        const withoutOut = prev.filter((item) => item.id !== outgoingId && item.id !== localId);
        const next = [storedIncoming, ...withoutOut].slice(0, STORAGE_MAX_CAPACITY);
        caughtListRef.current = next;
        writeLocalCaughtList(next);
        return next;
      });
      registerSpeciesInDex(storedIncoming, true);
      markDailyLoopStepCompleted('step_2_squad', isRegistered ? user?.id : null);
      invalidateOwnedPokemonCache(user?.id);

      if (persistedViaRpc && isRegistered && user?.id) {
        // Pull authoritative post-trade ownership cleanly so both sender & receiver match DB
        void refreshStorage();
        return storedIncoming;
      }

      if (!persistedViaRpc && isRegistered && user?.id && isSupabaseConfigured() && supabase) {
        try {
          // 1. Insert the strictly schema-whitelisted incoming Pokémon FIRST so a bad/missing
          //    outgoing UUID can NEVER abort saving the received Pokémon (e.g. Tyranitar).
          let insRes = await supabase
            .from('caught_pokemon')
            .insert(buildSafeCaughtPokemonInsertRow(storedIncoming, user.id, 'full'))
            .select()
            .single();

          if (insRes.error && isMissingColumnError(insRes.error)) {
            insRes = await supabase
              .from('caught_pokemon')
              .insert(buildSafeCaughtPokemonInsertRow(storedIncoming, user.id, 'mig040'))
              .select()
              .single();
          }

          if (insRes.error && isMissingColumnError(insRes.error)) {
            insRes = await supabase
              .from('caught_pokemon')
              .insert(buildSafeCaughtPokemonInsertRow(storedIncoming, user.id, 'core'))
              .select()
              .single();
          }

          let persistedEntry = null;
          if (insRes.error && isDuplicateKeyError(insRes.error) && originKey) {
            const { data: existingRow } = await supabase
              .from('caught_pokemon')
              .select('*')
              .eq('user_id', user.id)
              .eq('origin_key', originKey)
              .maybeSingle();
            if (existingRow) {
              persistedEntry = normalizeCaughtEntry(existingRow);
            }
          } else if (insRes.error) {
            throw insRes.error;
          } else if (insRes.data) {
            persistedEntry = normalizeCaughtEntry(insRes.data);
          }

          // 2. Delete the outgoing Pokémon only if it has a real DB UUID (non-fatal if already gone)
          if (outgoingId && isValidUuid(outgoingId)) {
            const delRes = await supabase
              .from('caught_pokemon')
              .delete()
              .eq('id', outgoingId)
              .eq('user_id', user.id);
            if (delRes.error) {
              console.warn('[CollectionSync] Outgoing trade delete skipped:', delRes.error);
            }
          }

          if (persistedEntry) {
            setCaughtList((prev) => {
              const next = prev.map((item) => (item.id === localId ? persistedEntry : item));
              caughtListRef.current = next;
              writeLocalCaughtList(next);
              return next;
            });
            invalidateOwnedPokemonCache(user.id);
            return persistedEntry;
          }
        } catch (err) {
          console.error('[CollectionSync]', {
            source: 'traded',
            id: storedIncoming.pokemon_id,
            error: err,
          });
          pushProgressionToast?.({
            kind: 'error',
            title: `Trade Sync Warning (${storedIncoming.display_name})`,
            subtitle: err?.message || 'Could not confirm trade transfer in Cloud Storage.',
          });
        }
      }

      return storedIncoming;
    },
    [isRegistered, user?.id, registerSpeciesInDex, refreshStorage, pushProgressionToast]
  );

  /**
   * Idempotent Trade-History Reconciliation Guard:
   * Scans completed PokéExchange receipts (Wonder Trade, GTS, Direct Link) and
   * safely backfills any received Pokémon missing from `caught_pokemon` / PokéBox
   * (e.g. a Tyranitar dropped by an earlier schema mismatch), keyed strictly by
   * `origin_key` so zero duplicates are ever minted and released/re-traded Pokémon
   * are never resurrected.
   */
  const reconcileTradedPokemonFromHistory = useCallback(async () => {
    if (tradeReconcileInFlightRef.current) return { synced: [] };
    tradeReconcileInFlightRef.current = true;
    const scope = isRegistered && user?.id ? user.id : 'guest';
    const syncedEntries = [];

    try {
      const history = await loadTradeHistory({ userId: user?.id, isRegistered });
      if (!Array.isArray(history) || history.length === 0) {
        return { synced: [] };
      }

      const releasedKeys = readReleasedTradeOriginKeys(scope);
      const missingReceipts = findMissingTradedPokemonFromHistory(
        history,
        caughtListRef.current,
        releasedKeys
      );
      if (missingReceipts.length === 0) {
        return { synced: [] };
      }

      const canWriteSupabase = Boolean(
        isRegistered && user?.id && isSupabaseConfigured() && supabase
      );

      for (const receipt of missingReceipts) {
        const payload = buildTradedCaughtPokemonPayload(receipt);
        if (!payload) continue;

        if (canWriteSupabase) {
          try {
            let insRes = await supabase
              .from('caught_pokemon')
              .insert(buildSafeCaughtPokemonInsertRow(payload, user.id, 'full'))
              .select()
              .single();

            if (insRes.error && isMissingColumnError(insRes.error)) {
              insRes = await supabase
                .from('caught_pokemon')
                .insert(buildSafeCaughtPokemonInsertRow(payload, user.id, 'mig040'))
                .select()
                .single();
            }

            if (insRes.error && isMissingColumnError(insRes.error)) {
              insRes = await supabase
                .from('caught_pokemon')
                .insert(buildSafeCaughtPokemonInsertRow(payload, user.id, 'core'))
                .select()
                .single();
            }

            if (insRes.error) {
              if (isDuplicateKeyError(insRes.error)) continue;
              console.warn('[TradeHistoryReconcile] Skipped receipt:', {
                originKey: payload.origin_key,
                error: insRes.error,
              });
              continue;
            }
            if (insRes.data) {
              syncedEntries.push(normalizeCaughtEntry(insRes.data));
            }
          } catch (err) {
            console.warn('[TradeHistoryReconcile] Insert failed:', err);
          }
        } else {
          const localId =
            typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
              ? crypto.randomUUID()
              : `traded-reconcile-${payload.species_id}-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
          syncedEntries.push(normalizeCaughtEntry({ ...payload, id: localId }));
        }
      }

      if (syncedEntries.length > 0) {
        setCaughtList((prev) => {
          const existingIds = new Set(prev.map((p) => p.id));
          const existingKeys = new Set(
            prev.map((p) => extractTradeOriginKey(p)).filter(Boolean)
          );
          const uniqueNew = syncedEntries.filter((entry) => {
            if (existingIds.has(entry.id)) return false;
            const k = extractTradeOriginKey(entry);
            if (k && existingKeys.has(k)) return false;
            return true;
          });
          if (uniqueNew.length === 0) return prev;
          const next = [...uniqueNew, ...prev].slice(0, STORAGE_MAX_CAPACITY);
          caughtListRef.current = next;
          writeLocalCaughtList(next);
          return next;
        });
        syncedEntries.forEach((entry) => registerSpeciesInDex(entry, true));
        invalidateOwnedPokemonCache(user?.id);
      }

      return { synced: syncedEntries };
    } finally {
      tradeReconcileInFlightRef.current = false;
    }
  }, [isRegistered, user?.id, registerSpeciesInDex]);

  // Automatically reconcile missing completed trade Pokémon once per user scope after storage hydrates
  useEffect(() => {
    if (!storageHydrated) return;
    const scope = isRegistered && user?.id ? user.id : 'guest';
    if (tradeReconcileScopeRef.current === scope) return;
    tradeReconcileScopeRef.current = scope;
    void reconcileTradedPokemonFromHistory();
  }, [storageHydrated, isRegistered, user?.id, reconcileTradedPokemonFromHistory]);

  const value = useMemo(
    () => ({
      caughtList,
      caughtDexRegistry,
      activeSquad,
      squadPower,
      uniqueSpeciesCount: uniqueSpeciesSet.size,
      registeredSpeciesCount: uniqueSpeciesSet.size,
      isSpeciesCaught: (speciesId) => uniqueSpeciesSet.has(Number(speciesId)),
      getSpeciesBoxCount: (speciesId) => Number(boxCountsBySpecies[Number(speciesId)] || 0),
      inventory,
      totalBallsCount,
      pokecoins,
      adjustPokeCoins,
      loading,
      storageSource,
      refreshStorage,
      registerPokedexCatchOnly,
      addCaughtPokemon,
      syncServerCaughtPokemon,
      syncMilestoneCollectionToStorage,
      addFusedPokemonToStorage,
      addToSquad,
      removeFromSquad,
      toggleFavorite,
      updatePokemonDetails,
      powerUpPokemon,
      releasePokemon,
      deletePokemon,
      completeTradeSwap,
      reconcileTradedPokemonFromHistory,
      consumeCatchItem,
      grantCatchItems,
      grantCrossModeReward,
      restockFreeBalls,
      pendingFusionHeadId,
      setPendingFusionHeadId,
      pendingArenaDeployPokemon,
      setPendingArenaDeployPokemon,
      pendingTradePokemonId,
      setPendingTradePokemonId,
    }),
    [
      caughtList,
      caughtDexRegistry,
      activeSquad,
      squadPower,
      uniqueSpeciesSet,
      boxCountsBySpecies,
      inventory,
      totalBallsCount,
      pokecoins,
      adjustPokeCoins,
      loading,
      storageSource,
      refreshStorage,
      registerPokedexCatchOnly,
      addCaughtPokemon,
      syncServerCaughtPokemon,
      syncMilestoneCollectionToStorage,
      addFusedPokemonToStorage,
      addToSquad,
      removeFromSquad,
      toggleFavorite,
      updatePokemonDetails,
      powerUpPokemon,
      releasePokemon,
      deletePokemon,
      completeTradeSwap,
      reconcileTradedPokemonFromHistory,
      consumeCatchItem,
      grantCatchItems,
      grantCrossModeReward,
      restockFreeBalls,
      pendingFusionHeadId,
      pendingArenaDeployPokemon,
      pendingTradePokemonId,
    ]
  );

  return (
    <PokemonStorageContext.Provider value={value}>
      {children}
    </PokemonStorageContext.Provider>
  );
}

export function usePokemonStorage() {
  const ctx = useContext(PokemonStorageContext);
  if (!ctx) {
    return {
      caughtList: STARTER_SEED_POKEMON.map(normalizeCaughtEntry),
      caughtDexRegistry: readLocalCaughtDex(STARTER_SEED_POKEMON),
      activeSquad: STARTER_SEED_POKEMON.map(normalizeCaughtEntry),
      squadPower: 485,
      uniqueSpeciesCount: 1,
      registeredSpeciesCount: 1,
      isSpeciesCaught: (sid) => Number(sid) === 25,
      getSpeciesBoxCount: (sid) => (Number(sid) === 25 ? 1 : 0),
      inventory: { ...DEFAULT_CATCH_INVENTORY },
      totalBallsCount: 171,
      pokecoins: 4850,
      adjustPokeCoins: () => {},
      loading: false,
      storageSource: 'local',
      refreshStorage: async () => {},
      registerPokedexCatchOnly: (specimen) => specimen,
      addCaughtPokemon: async () => null,
      syncServerCaughtPokemon: () => null,
      syncMilestoneCollectionToStorage: async () => ({ synced: [], errors: [] }),
      addFusedPokemonToStorage: async () => null,
      addToSquad: async () => false,
      removeFromSquad: async () => {},
      toggleFavorite: async () => {},
      updatePokemonDetails: async () => {},
      powerUpPokemon: async () => ({ ok: false }),
      releasePokemon: async () => ({ ok: false }),
      deletePokemon: async () => ({ ok: false }),
      completeTradeSwap: async () => null,
      reconcileTradedPokemonFromHistory: async () => ({ synced: [] }),
      consumeCatchItem: () => {},
      grantCatchItems: () => {},
      grantCrossModeReward: () => {},
      restockFreeBalls: () => {},
      pendingFusionHeadId: null,
      setPendingFusionHeadId: () => {},
      pendingArenaDeployPokemon: null,
      setPendingArenaDeployPokemon: () => {},
      pendingTradePokemonId: null,
      setPendingTradePokemonId: () => {},
    };
  }
  return ctx;
}
