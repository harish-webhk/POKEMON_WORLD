import { fetchMultiplePokemonDetails } from './pokemonService.js';
import { isSupabaseConfigured, supabase } from './supabaseClient.js';

function assertSupabase() {
  if (!isSupabaseConfigured() || !supabase) {
    throw new Error(
      'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env.'
    );
  }
  return supabase;
}

/**
 * Verify wallet & ownership consistency from database records.
 */
export function reconcilePlayerWallet(wallet, playerOwnerships = []) {
  if (!wallet) {
    return {
      isReconciled: false,
      expectedSpent: 0,
      actualSpent: 0,
      expectedCount: 0,
      actualCount: 0,
      remainingBalance: 0,
    };
  }
  const expectedSpent = playerOwnerships.reduce(
    (sum, o) => sum + (o.purchase_price ?? 0),
    0
  );
  const expectedCount = playerOwnerships.length;
  const remainingBalance = (wallet.initial_balance ?? 100) - expectedSpent;
  const isReconciled =
    wallet.spent_balance === expectedSpent &&
    wallet.available_balance === remainingBalance &&
    wallet.pokemon_count === expectedCount;

  return {
    isReconciled,
    expectedSpent,
    actualSpent: wallet.spent_balance,
    expectedCount,
    actualCount: wallet.pokemon_count,
    remainingBalance: wallet.available_balance,
  };
}

/**
 * Build chronological auction history from existing auction_lots and ownership records.
 */
export function buildPlayerAuctionHistory({
  lots = [],
  ownerships = [],
  wallet = null,
  playerId = null,
  walletsByPlayer = new Map(),
}) {
  const ownershipByLotId = new Map(ownerships.map((o) => [o.lot_id, o]));

  const entries = (lots || [])
    .slice()
    .sort((a, b) => (a.lot_number || 0) - (b.lot_number || 0))
    .map((lot) => {
      const ownership = ownershipByLotId.get(lot.id) || null;
      const winnerWallet = lot.winner_id ? walletsByPlayer.get(lot.winner_id) : null;
      const winnerProfile = winnerWallet?.player_profiles || null;
      const wonByTarget = Boolean(playerId && lot.winner_id === playerId);

      return {
        lotId: lot.id,
        lotNumber: lot.lot_number,
        status: lot.status,
        pokemon: lot.pokemon || ownership?.pokemon || null,
        pokemonId: lot.pokemon_id,
        startingPrice: lot.starting_price,
        finalPrice: lot.final_price ?? ownership?.purchase_price ?? null,
        winnerId: lot.winner_id || ownership?.owner_id || null,
        winnerUsername: winnerProfile?.username || null,
        winnerDisplayName: winnerProfile?.display_name || null,
        wonByTarget,
        settledAt: lot.settled_at || ownership?.acquired_at || null,
      };
    });

  const wonEntries = entries.filter((e) => e.wonByTarget && e.status === 'sold');
  const unsoldEntries = entries.filter((e) => e.status === 'unsold');
  const totalSpent = wonEntries.reduce((sum, e) => sum + (e.finalPrice ?? 0), 0);

  return {
    entries,
    wonEntries,
    unsoldEntries,
    totalSpent,
    remainingPoints: wallet?.available_balance ?? Math.max(0, 100 - totalSpent),
    initialBalance: wallet?.initial_balance ?? 100,
  };
}

/**
 * Load all active players' teams, wallets, ownerships, hydrated Pokémon data
 * (stats, abilities, moves), and auction history for a room.
 */
export async function fetchRoomTeamsSnapshot(roomId) {
  const client = assertSupabase();

  const { data: room, error: roomErr } = await client
    .from('rooms')
    .select('*')
    .eq('id', roomId)
    .maybeSingle();

  if (roomErr) throw new Error(roomErr.message);
  if (!room) {
    return {
      room: null,
      session: null,
      wallets: [],
      ownerships: [],
      lots: [],
      teamsByPlayer: new Map(),
      walletsByPlayer: new Map(),
      reconciliationByPlayer: new Map(),
    };
  }

  const { data: session, error: sessErr } = await client
    .from('auction_sessions')
    .select('*')
    .eq('room_id', roomId)
    .maybeSingle();

  if (sessErr) throw new Error(sessErr.message);
  if (!session) {
    // Support completed/active private turn-based draft rooms seamlessly
    const [draftRes, membersRes, slotsRes] = await Promise.all([
      client.from('draft_sessions').select('*').eq('room_id', roomId).maybeSingle(),
      client
        .from('room_members')
        .select(
          `
          player_id,
          role,
          player_profiles (
            id,
            username,
            display_name,
            avatar_key,
            avatar_url
          )
        `
        )
        .eq('room_id', roomId)
        .eq('status', 'active')
        .order('joined_at', { ascending: true }),
      client
        .from('draft_team_slots')
        .select('*')
        .eq('room_id', roomId)
        .order('slot_number', { ascending: true }),
    ]);

    if (draftRes.error || !draftRes.data) {
      return {
        room,
        session: null,
        wallets: [],
        ownerships: [],
        lots: [],
        teamsByPlayer: new Map(),
        walletsByPlayer: new Map(),
        reconciliationByPlayer: new Map(),
      };
    }

    const draftSession = draftRes.data;
    const rawSlots = slotsRes.data || [];
    const members = membersRes.data || [];
    const slotPokemonIds = rawSlots.map((s) => s.pokemon_id);
    const fullDetails = await fetchMultiplePokemonDetails(slotPokemonIds);
    const detailById = new Map(fullDetails.map((d) => [d.id, d]));

    const hydratedOwnerships = rawSlots.map((s) => ({
      id: s.id,
      room_id: s.room_id,
      owner_id: s.is_cpu ? 'cpu' : s.player_id,
      is_cpu: Boolean(s.is_cpu),
      pokemon_id: s.pokemon_id,
      slot_number: s.slot_number,
      purchase_price: 0,
      acquired_at: s.placed_at,
      pokemon: detailById.get(s.pokemon_id) || null,
    }));

    const teamsByPlayer = new Map();
    const wallets = members.map((m) => {
      const playerTeam = hydratedOwnerships.filter((o) => !o.is_cpu && o.owner_id === m.player_id);
      teamsByPlayer.set(m.player_id, playerTeam);
      return {
        id: `draft-wallet-${m.player_id}`,
        player_id: m.player_id,
        initial_balance: 100,
        spent_balance: 0,
        available_balance: 100,
        pokemon_count: playerTeam.length,
        player_profiles: m.player_profiles,
      };
    });

    const cpuTeam = hydratedOwnerships.filter((o) => o.is_cpu);
    if (room?.is_cpu_match || cpuTeam.length > 0) {
      teamsByPlayer.set('cpu', cpuTeam);
    }

    const walletsByPlayer = new Map(wallets.map((w) => [w.player_id, w]));
    const reconciliationByPlayer = new Map();
    for (const w of wallets) {
      reconciliationByPlayer.set(
        w.player_id,
        reconcilePlayerWallet(w, teamsByPlayer.get(w.player_id) || [])
      );
    }

    return {
      room,
      session: draftSession,
      wallets,
      ownerships: hydratedOwnerships,
      lots: [],
      teamsByPlayer,
      walletsByPlayer,
      reconciliationByPlayer,
    };
  }

  const [walletsRes, ownershipsRes, lotsRes] = await Promise.all([
    client
      .from('player_wallets')
      .select(
        `
        *,
        player_profiles (
          id,
          username,
          display_name,
          avatar_key,
          avatar_url
        )
      `
      )
      .eq('auction_session_id', session.id)
      .order('created_at', { ascending: true }),
    client
      .from('player_pokemon_ownership')
      .select('*')
      .eq('auction_session_id', session.id)
      .order('acquired_at', { ascending: true }),
    client
      .from('auction_lots')
      .select(
        `
        *,
        pokemon (
          id,
          species_id,
          name,
          display_name,
          primary_type,
          secondary_type,
          official_artwork_url,
          front_default_sprite
        )
      `
      )
      .eq('auction_session_id', session.id)
      .order('lot_number', { ascending: true }),
  ]);

  if (walletsRes.error) throw new Error(walletsRes.error.message);
  if (ownershipsRes.error) throw new Error(ownershipsRes.error.message);
  if (lotsRes.error) throw new Error(lotsRes.error.message);

  const wallets = walletsRes.data || [];
  const rawOwnerships = ownershipsRes.data || [];
  const lots = lotsRes.data || [];

  // Hydrate full Pokémon details (stats, abilities, moves) via cached Phase 2 service
  const ownedIds = rawOwnerships.map((o) => o.pokemon_id);
  const fullDetails = await fetchMultiplePokemonDetails(ownedIds);
  const detailById = new Map(fullDetails.map((d) => [d.id, d]));

  const hydratedOwnerships = rawOwnerships.map((o) => ({
    ...o,
    pokemon: detailById.get(o.pokemon_id) || null,
  }));

  const teamsByPlayer = new Map();
  for (const w of wallets) {
    teamsByPlayer.set(w.player_id, []);
  }
  for (const own of hydratedOwnerships) {
    if (!teamsByPlayer.has(own.owner_id)) {
      teamsByPlayer.set(own.owner_id, []);
    }
    teamsByPlayer.get(own.owner_id).push(own);
  }

  const walletsByPlayer = new Map(wallets.map((w) => [w.player_id, w]));
  const reconciliationByPlayer = new Map();
  for (const w of wallets) {
    reconciliationByPlayer.set(
      w.player_id,
      reconcilePlayerWallet(w, teamsByPlayer.get(w.player_id) || [])
    );
  }

  return {
    room,
    session,
    wallets,
    ownerships: hydratedOwnerships,
    lots,
    teamsByPlayer,
    walletsByPlayer,
    reconciliationByPlayer,
  };
}
