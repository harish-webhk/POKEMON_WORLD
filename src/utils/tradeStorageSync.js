/**
 * PokéExchange -> PokéBox Storage Schema Sanitizer & Idempotent Reconciliation
 *
 * Guarantees that every Pokémon received from Wonder Trade, GTS, or Direct 1v1
 * Link Trade persists cleanly into `public.caught_pokemon` (zero PGRST204
 * unknown-column failures from non-schema fields like `rarity` or `partner`),
 * and safely reconciles any previously completed trade receipt whose incoming
 * Pokémon is missing from the trainer's box (e.g. Tyranitar #248) with strict
 * idempotency keyed by `origin_key` / `trade_id`.
 */

const RELEASED_TRADE_KEYS_PREFIX = 'pda_released_trade_origin_keys_v1:';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isValidUuid(value) {
  return UUID_RE.test(String(value || '').trim());
}

/**
 * Exact column whitelists matching `public.caught_pokemon` across migrations:
 * - core: Migration 039
 * - mig040: Migration 039 + 040 (tags, notes, trade_locked, is_shiny, original_trainer)
 * - full: Migration 039 + 040 + 060/062 (source, obtained_from, origin_key, milestone_sync_key)
 */
export const CAUGHT_POKEMON_CORE_COLUMNS = Object.freeze([
  'id',
  'user_id',
  'pokemon_id',
  'species_id',
  'name',
  'display_name',
  'nickname',
  'primary_type',
  'secondary_type',
  'cp',
  'level',
  'is_favorite',
  'in_squad',
  'squad_slot',
  'is_fusion',
  'fusion_data',
  'caught_biome',
  'ball_used',
  'artwork_url',
  'weight_kg',
  'height_m',
  'gender',
  'caught_at',
]);

export const CAUGHT_POKEMON_MIG040_COLUMNS = Object.freeze([
  ...CAUGHT_POKEMON_CORE_COLUMNS,
  'tags',
  'notes',
  'trade_locked',
  'is_shiny',
  'original_trainer',
]);

export const CAUGHT_POKEMON_FULL_COLUMNS = Object.freeze([
  ...CAUGHT_POKEMON_MIG040_COLUMNS,
  'source',
  'obtained_from',
  'origin_key',
  'milestone_sync_key',
]);

function normalizeSpeciesId(entry) {
  const sid = Number(entry?.species_id ?? entry?.pokemon_id ?? entry?.dex_number ?? 0);
  if (Number.isFinite(sid) && sid > 0) return Math.trunc(sid);
  const pid = Number(entry?.pokemon_id ?? 0);
  if (Number.isFinite(pid) && pid > 0) return Math.trunc(pid);
  return 25;
}

function normalizeDisplayName(entry, sid) {
  const raw =
    (typeof entry?.display_name === 'string' && entry.display_name.trim()) ||
    (typeof entry?.species_name === 'string' && entry.species_name.trim()) ||
    (typeof entry?.name === 'string' && entry.name.trim()) ||
    `Pokémon #${sid}`;
  if (raw === raw.toLowerCase() && !raw.startsWith('Pokémon')) {
    return raw
      .split('-')
      .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : part))
      .join('-');
  }
  return raw;
}

/**
 * Builds a strictly whitelisted insert row for `public.caught_pokemon`.
 * Strips any UI/exchange-only fields (`rarity`, `partner`, `isShiny`, `held_item`,
 * `status`, etc.) that would otherwise trigger PostgREST PGRST204 schema errors.
 */
export function buildSafeCaughtPokemonInsertRow(entry, userId, schemaLevel = 'full') {
  const sid = normalizeSpeciesId(entry);
  const pid = Number(entry?.pokemon_id || sid) || sid;
  const displayName = normalizeDisplayName(entry, sid);
  const lowerName = String(entry?.name || entry?.species_name || displayName)
    .trim()
    .toLowerCase()
    .replace(/^shiny\s+/i, '');
  const isShiny = Boolean(
    entry?.is_shiny || entry?.isShiny || displayName.toLowerCase().startsWith('shiny ')
  );
  const artworkUrl =
    entry?.artwork_url ||
    (isShiny
      ? `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/shiny/${sid}.png`
      : `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${sid}.png`);

  const allowedSet = new Set(
    schemaLevel === 'core'
      ? CAUGHT_POKEMON_CORE_COLUMNS
      : schemaLevel === 'mig040'
        ? CAUGHT_POKEMON_MIG040_COLUMNS
        : CAUGHT_POKEMON_FULL_COLUMNS
  );

  const partnerName = String(entry?.original_trainer || '').trim();
  const rawSource = String(entry?.source || 'traded').trim().toLowerCase();
  const normalizedSource =
    rawSource === 'pokepacks' || rawSource === 'packs'
      ? 'pack'
      : ['caught', 'traded', 'gift', 'milestone', 'fusion', 'pack', 'raid'].includes(rawSource)
        ? rawSource
        : 'caught';

  const baseTags = Array.isArray(entry?.tags)
    ? entry.tags.map((t) => String(t || '').trim()).filter(Boolean)
    : [];
  const tags =
    normalizedSource === 'traded'
      ? baseTags.some((t) => t.toLowerCase() === 'traded')
        ? baseTags
        : [...baseTags, 'Traded']
      : baseTags;

  const fullCandidate = {
    id: isValidUuid(entry?.id) ? entry.id : undefined,
    user_id: userId,
    pokemon_id: pid,
    species_id: sid,
    name: lowerName || `pokemon-${sid}`,
    display_name: displayName,
    nickname: typeof entry?.nickname === 'string' && entry.nickname.trim() ? entry.nickname.trim() : null,
    primary_type: String(entry?.primary_type || 'normal').trim().toLowerCase() || 'normal',
    secondary_type:
      typeof entry?.secondary_type === 'string' && entry.secondary_type.trim()
        ? entry.secondary_type.trim().toLowerCase()
        : null,
    cp: Math.max(10, Math.round(Number(entry?.cp || 400) || 400)),
    level: Math.min(100, Math.max(1, Math.round(Number(entry?.level || 15) || 15))),
    is_favorite: Boolean(entry?.is_favorite),
    in_squad: Boolean(entry?.in_squad),
    squad_slot:
      entry?.in_squad && Number.isInteger(Number(entry?.squad_slot))
        ? Math.min(6, Math.max(1, Number(entry.squad_slot)))
        : null,
    is_fusion: Boolean(entry?.is_fusion),
    fusion_data: entry?.fusion_data || null,
    caught_biome:
      typeof entry?.caught_biome === 'string' && entry.caught_biome.trim()
        ? entry.caught_biome.trim()
        : normalizedSource === 'pack'
          ? 'PokéPacks'
          : 'PokéExchange',
    ball_used:
      typeof entry?.ball_used === 'string' && entry.ball_used.trim()
        ? entry.ball_used.trim()
        : 'Link Ball',
    artwork_url: artworkUrl,
    weight_kg: Number.isFinite(Number(entry?.weight_kg)) ? Number(entry.weight_kg) : 20.0,
    height_m: Number.isFinite(Number(entry?.height_m)) ? Number(entry.height_m) : 1.0,
    gender: typeof entry?.gender === 'string' && entry.gender.trim() ? entry.gender.trim() : 'Male',
    caught_at: entry?.caught_at || new Date().toISOString(),
    tags,
    notes: typeof entry?.notes === 'string' ? entry.notes : '',
    trade_locked: Boolean(entry?.trade_locked),
    is_shiny: isShiny,
    original_trainer: partnerName || null,
    source: normalizedSource,
    obtained_from:
      entry?.obtained_from ||
      (normalizedSource === 'pack'
        ? 'PokéPacks'
        : partnerName
          ? `Trade with ${partnerName}`
          : 'PokéExchange Trade'),
    origin_key: entry?.origin_key || null,
    milestone_sync_key: entry?.milestone_sync_key || null,
  };

  const sanitized = {};
  for (const [k, v] of Object.entries(fullCandidate)) {
    if (!allowedSet.has(k)) continue;
    if (v === undefined) continue;
    sanitized[k] = v;
  }
  return sanitized;
}

/**
 * Extracts a canonical idempotency origin key for any traded Pokémon or trade receipt.
 */
export function extractTradeOriginKey(entry) {
  if (!entry || typeof entry !== 'object') return null;

  const direct = String(entry.origin_key || '').trim();
  if (direct && /^(wonder|gts|direct|trade):/i.test(direct)) {
    return direct.toLowerCase();
  }

  const ref = String(entry.sourceTradeRef || entry.source_trade_ref || '').trim();
  if (ref) {
    return ref.includes(':') ? ref.toLowerCase() : `trade:${ref.toLowerCase()}`;
  }

  const txId = String(entry.transactionId || entry.transaction_id || entry.id || '').trim();
  if (txId && (entry.trade_mode || entry.mode || entry.receivedPokemon || entry.received_pokemon)) {
    const mode = String(entry.trade_mode || entry.mode || 'trade').trim().toLowerCase();
    return `${mode}:${txId.toLowerCase()}`;
  }

  return null;
}

export function readReleasedTradeOriginKeys(scope = 'guest') {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(`${RELEASED_TRADE_KEYS_PREFIX}${scope}`);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return new Set(
      (Array.isArray(parsed) ? parsed : []).map((v) => String(v || '').trim().toLowerCase()).filter(Boolean)
    );
  } catch {
    return new Set();
  }
}

export function recordReleasedTradeOriginKey(scope = 'guest', originKey) {
  const clean = String(originKey || '').trim().toLowerCase();
  if (!clean || typeof window === 'undefined') return;
  try {
    const existing = readReleasedTradeOriginKeys(scope);
    existing.add(clean);
    window.localStorage.setItem(
      `${RELEASED_TRADE_KEYS_PREFIX}${scope}`,
      JSON.stringify(Array.from(existing).slice(-250))
    );
  } catch {
    // Ignore storage quota issues
  }
}

/**
 * Builds a normalized `caught_pokemon` payload from a completed trade history receipt.
 */
export function buildTradedCaughtPokemonPayload(receipt) {
  const recv = receipt?.receivedPokemon || receipt?.received_pokemon;
  if (!recv || typeof recv !== 'object') return null;

  const originKey = extractTradeOriginKey(receipt);
  const sid = normalizeSpeciesId(recv);
  const displayName = normalizeDisplayName(recv, sid);
  const mode = String(receipt?.mode || receipt?.trade_mode || 'wonder').toLowerCase();
  const partnerName = String(
    receipt?.partnerName || receipt?.partner_name || recv?.original_trainer || 'Global Trainer'
  ).trim();
  const biomeLabel =
    mode === 'wonder'
      ? 'Wonder Trade'
      : mode === 'direct'
        ? 'Direct Link Trade'
        : 'PokéExchange GTS';
  const obtainedLabel =
    mode === 'wonder'
      ? `Wonder Trade with ${partnerName}`
      : `Trade with ${partnerName}`;

  const isShiny = Boolean(
    recv.is_shiny || recv.isShiny || displayName.toLowerCase().startsWith('shiny ')
  );

  return {
    pokemon_id: Number(recv.pokemon_id || sid) || sid,
    species_id: sid,
    name: String(recv.name || displayName)
      .trim()
      .toLowerCase()
      .replace(/^shiny\s+/i, ''),
    display_name: displayName,
    nickname: recv.nickname || null,
    primary_type: String(recv.primary_type || 'normal').trim().toLowerCase() || 'normal',
    secondary_type: recv.secondary_type ? String(recv.secondary_type).trim().toLowerCase() : null,
    cp: Math.max(10, Math.round(Number(recv.cp || 400) || 400)),
    level: Math.min(100, Math.max(1, Math.round(Number(recv.level || 15) || 15))),
    is_favorite: false,
    in_squad: false,
    squad_slot: null,
    trade_locked: false,
    is_shiny: isShiny,
    is_fusion: Boolean(recv.is_fusion),
    fusion_data: recv.fusion_data || null,
    caught_biome: recv.caught_biome || biomeLabel,
    ball_used: recv.ball_used || 'Link Ball',
    original_trainer: partnerName || null,
    artwork_url:
      recv.artwork_url ||
      (isShiny
        ? `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/shiny/${sid}.png`
        : `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${sid}.png`),
    weight_kg: Number.isFinite(Number(recv.weight_kg)) ? Number(recv.weight_kg) : 20.0,
    height_m: Number.isFinite(Number(recv.height_m)) ? Number(recv.height_m) : 1.0,
    gender: recv.gender || 'Male',
    source: 'traded',
    obtained_from: obtainedLabel,
    origin_key: originKey,
    tags: ['Traded'],
    notes: '',
    caught_at: receipt?.created_at || new Date().toISOString(),
  };
}

/**
 * Reconciles completed trade history receipts against the user's current owned
 * PokéBox (`currentBoxList`) and returns ONLY missing incoming Pokémon that:
 *  1. Have a valid `receivedPokemon` and `status === 'completed'`.
 *  2. Are NOT already present in `currentBoxList` (checked by `origin_key`,
 *     `receivedPokemonId`, or legacy same-species traded row match).
 *  3. Were NOT intentionally released/deleted (`releasedOriginKeys`).
 *  4. Were NOT subsequently traded away in a newer completed trade receipt.
 *
 * Strictly idempotent: re-running with the same history & box never duplicates.
 */
export function findMissingTradedPokemonFromHistory(
  historyEntries = [],
  currentBoxList = [],
  releasedOriginKeys = new Set()
) {
  if (!Array.isArray(historyEntries) || historyEntries.length === 0) return [];

  const safeBox = Array.isArray(currentBoxList) ? currentBoxList : [];
  const releasedSet =
    releasedOriginKeys instanceof Set
      ? releasedOriginKeys
      : new Set(Array.isArray(releasedOriginKeys) ? releasedOriginKeys : []);

  const boxIds = new Set(safeBox.map((p) => String(p?.id || '')).filter(Boolean));
  const boxOriginKeys = new Set(
    safeBox.map((p) => extractTradeOriginKey(p)).filter(Boolean)
  );

  // Track legacy traded box rows (from older schema without origin_key) to avoid duplicates
  const availableLegacyTraded = safeBox
    .filter((p) => {
      const hasTradeOrigin = Boolean(extractTradeOriginKey(p));
      if (hasTradeOrigin) return false;
      const biome = String(p?.caught_biome || p?.obtained_from || '').toLowerCase();
      const tags = Array.isArray(p?.tags) ? p.tags.map((t) => String(t).toLowerCase()) : [];
      return (
        String(p?.source || '').toLowerCase() === 'traded' ||
        tags.includes('traded') ||
        biome.includes('trade') ||
        biome.includes('pokéexchange') ||
        Boolean(p?.original_trainer)
      );
    })
    .map((p) => ({
      speciesId: normalizeSpeciesId(p),
      cp: Number(p?.cp || 0),
      ot: String(p?.original_trainer || '').trim().toLowerCase(),
      consumed: false,
    }));

  // Sort chronological (oldest -> newest) so we can also detect if a received Pokémon
  // was later sent away in a subsequent trade!
  const completedSorted = historyEntries
    .filter((h) => {
      if (!h || typeof h !== 'object') return false;
      const st = String(h.status || 'completed').toLowerCase();
      if (st !== 'completed') return false;
      return Boolean(h.receivedPokemon || h.received_pokemon);
    })
    .sort(
      (a, b) => new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime()
    );

  // Collect IDs and (species + timestamp) of Pokémon sent away in subsequent trades
  const sentPokemonIds = new Set();
  const sentOriginKeys = new Set();
  for (const h of completedSorted) {
    const sent = h.sentPokemon || h.sent_pokemon;
    const sentId = String(h.sentPokemonId || h.sent_pokemon_id || sent?.id || '').trim();
    if (sentId) sentPokemonIds.add(sentId);
    const sentKey = extractTradeOriginKey(sent);
    if (sentKey) sentOriginKeys.add(sentKey);
  }

  const missing = [];
  const seenKeys = new Set();

  for (let i = 0; i < completedSorted.length; i++) {
    const receipt = completedSorted[i];
    const originKey = extractTradeOriginKey(receipt);
    if (!originKey || seenKeys.has(originKey)) continue;
    seenKeys.add(originKey);

    if (releasedSet.has(originKey) || sentOriginKeys.has(originKey)) continue;
    if (boxOriginKeys.has(originKey)) continue;

    const recv = receipt.receivedPokemon || receipt.received_pokemon;
    const recvId = String(
      receipt.receivedPokemonId || receipt.received_pokemon_id || recv?.id || ''
    ).trim();
    if (recvId && (boxIds.has(recvId) || sentPokemonIds.has(recvId))) continue;

    const recvSpeciesId = normalizeSpeciesId(recv);
    const recvTimeMs = new Date(receipt.created_at || 0).getTime();

    // Check if the user traded away this exact received species+CP in a later receipt
    let tradedAwayLater = false;
    for (let j = i + 1; j < completedSorted.length; j++) {
      const later = completedSorted[j];
      const laterSent = later.sentPokemon || later.sent_pokemon;
      if (!laterSent) continue;
      const laterSentSid = normalizeSpeciesId(laterSent);
      const laterTimeMs = new Date(later.created_at || 0).getTime();
      if (
        laterTimeMs >= recvTimeMs &&
        laterSentSid === recvSpeciesId &&
        Math.abs(Number(laterSent.cp || 0) - Number(recv.cp || 0)) <= 20
      ) {
        tradedAwayLater = true;
        break;
      }
    }
    if (tradedAwayLater) continue;

    // Check if an existing legacy traded row (without origin_key) already accounts for this receipt
    const partnerLower = String(
      receipt.partnerName || receipt.partner_name || recv.original_trainer || ''
    )
      .trim()
      .toLowerCase();
    const legacyMatch = availableLegacyTraded.find(
      (row) =>
        !row.consumed &&
        row.speciesId === recvSpeciesId &&
        (Math.abs(row.cp - Number(recv.cp || 0)) <= 120 ||
          (partnerLower && row.ot && row.ot === partnerLower))
    );
    if (legacyMatch) {
      legacyMatch.consumed = true;
      continue;
    }

    missing.push(receipt);
  }

  return missing;
}
