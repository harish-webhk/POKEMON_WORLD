/**
 * Duplicate Ownership & Idempotent Cloud-Sync Guard for PokéPacks Binder / Squad
 *
 * Prevents adding extra copies of an already-owned Pokémon (e.g. Fezandipiti)
 * by normalizing `origin_key` and fallback ownership keys before mutating state
 * or firing Supabase inserts, and cleanly classifies Postgres `23505` /
 * `uq_caught_pokemon_user_origin_key` conflicts.
 */

export function normalizeOriginKey(key) {
  const clean = String(key || '').trim().toLowerCase();
  return clean || null;
}

/**
 * Returns all normalized candidate keys (canonical `pack:<id>` and legacy raw `<id>`)
 * so existing rows created before key prefixing are still detected accurately.
 */
export function getOriginKeyCandidates(entry) {
  const keys = new Set();
  if (!entry || typeof entry !== 'object') return keys;

  const rawOrigin = normalizeOriginKey(entry.origin_key);
  if (rawOrigin) {
    keys.add(rawOrigin);
    if (rawOrigin.startsWith('pack:')) {
      keys.add(rawOrigin.slice('pack:'.length));
    } else if (rawOrigin.startsWith('pack-card:')) {
      keys.add(rawOrigin.slice('pack-card:'.length));
    } else if (!rawOrigin.includes(':')) {
      keys.add(`pack:${rawOrigin}`);
      keys.add(`pack-card:${rawOrigin}`);
    }
  }

  const rawCollectionId = normalizeOriginKey(entry.collection_id || entry.source_collection_id);
  if (rawCollectionId) {
    keys.add(rawCollectionId);
    keys.add(`pack:${rawCollectionId}`);
  }

  return keys;
}

export function isDuplicateConstraintError(error) {
  if (!error) return false;
  const code = String(error?.code || '').trim();
  const msg = String(error?.message || error?.details || error || '').toLowerCase();
  return (
    code === '23505' ||
    msg.includes('23505') ||
    msg.includes('duplicate key') ||
    msg.includes('uq_caught_pokemon_user_origin_key') ||
    msg.includes('unique constraint')
  );
}

/**
 * Checks whether `candidate` is already owned in `caughtList` (or `activeSquad`)
 * using normalized `origin_key` first, then fallback ownership keys (active squad
 * membership, pack-card species match, or explicit species ownership check for
 * `/catch` "Move to My Pokémon").
 */
export function findExistingOwnedMatch(
  caughtList = [],
  candidate = {},
  activeSquad = [],
  { checkSpeciesOwnership = false } = {}
) {
  const safeList = Array.isArray(caughtList) ? caughtList : [];
  const safeSquad = Array.isArray(activeSquad) ? activeSquad : [];
  const candidateKeys = getOriginKeyCandidates(candidate);
  const candidateSpeciesId = Number(candidate?.species_id || candidate?.pokemon_id || candidate?.id || 0);
  const candidateShiny = Boolean(candidate?.is_shiny || candidate?.isShiny);

  // 1. Exact normalized origin_key match (covers canonical + legacy raw UUID/card_id)
  if (candidateKeys.size > 0) {
    for (const owned of safeList) {
      const ownedKeys = getOriginKeyCandidates(owned);
      for (const ck of candidateKeys) {
        if (ownedKeys.has(ck)) {
          return {
            duplicate: true,
            existing: owned,
            reason: 'origin_key',
            alreadyInSquad: Boolean(owned?.in_squad),
          };
        }
      }
    }
  }

  // 2. Fallback ownership check: already present in Active Squad with same species
  if (candidateSpeciesId > 0) {
    const squadMatch = safeSquad.find(
      (p) =>
        Number(p?.species_id || p?.pokemon_id || 0) === candidateSpeciesId &&
        (!checkSpeciesOwnership || Boolean(p?.is_shiny) === candidateShiny)
    );
    if (squadMatch) {
      return {
        duplicate: true,
        existing: squadMatch,
        reason: 'active_squad',
        alreadyInSquad: true,
      };
    }

    // 3. Explicit species ownership check (used by `/catch` "Move to My Pokémon")
    if (checkSpeciesOwnership) {
      const ownedSpeciesMatch = safeList.find(
        (p) =>
          !p?.is_fusion &&
          Number(p?.species_id || p?.pokemon_id || 0) === candidateSpeciesId &&
          Boolean(p?.is_shiny) === candidateShiny
      );
      if (ownedSpeciesMatch) {
        return {
          duplicate: true,
          existing: ownedSpeciesMatch,
          reason: 'owned_species',
          alreadyInSquad: Boolean(ownedSpeciesMatch?.in_squad),
        };
      }
    }

    // 4. Fallback ownership check for pack claims: already claimed in PokéBox from PokéPacks
    const candidateSource = String(candidate?.source || '').toLowerCase();
    if (candidateSource === 'pack' || candidateSource === 'pokepacks') {
      const boxPackMatch = safeList.find((p) => {
        const sid = Number(p?.species_id || p?.pokemon_id || 0);
        if (sid !== candidateSpeciesId) return false;
        if (Boolean(p?.is_shiny) !== candidateShiny) return false;
        const pSource = String(p?.source || '').toLowerCase();
        const pFrom = String(p?.obtained_from || p?.caught_biome || '').toLowerCase();
        const pTags = Array.isArray(p?.tags) ? p.tags.map((t) => String(t).toLowerCase()) : [];
        return (
          pSource === 'pack' ||
          pSource === 'pokepacks' ||
          pFrom.includes('poképacks') ||
          pFrom.includes('pokepacks') ||
          pTags.includes('pack-card')
        );
      });
      if (boxPackMatch) {
        return {
          duplicate: true,
          existing: boxPackMatch,
          reason: 'pack_species',
          alreadyInSquad: Boolean(boxPackMatch?.in_squad),
        };
      }
    }
  }

  return {
    duplicate: false,
    existing: null,
    reason: null,
    alreadyInSquad: false,
  };
}
