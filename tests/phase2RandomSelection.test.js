import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const rpcMock = vi.fn();
const fromMock = vi.fn();
const removeChannelMock = vi.fn();
const registeredHandlers = [];
let statusCb = null;

const channelMock = {
  on: vi.fn((type, filter, handler) => {
    registeredHandlers.push({ type, filter, handler });
    return channelMock;
  }),
  subscribe: vi.fn((cb) => {
    statusCb = cb;
    cb?.('SUBSCRIBED');
    return channelMock;
  }),
};

const mockSupabase = {
  rpc: rpcMock,
  from: fromMock,
  channel: vi.fn(() => channelMock),
  removeChannel: removeChannelMock,
};

vi.mock('../src/services/supabaseClient.js', () => ({
  isSupabaseConfigured: () => true,
  supabase: mockSupabase,
}));

const {
  DEFAULT_SELECTION_FILTERS,
  matchesSelectionFilters,
  normalizeSelectionFilters,
  validateSelectionFilters,
} = await import('../src/utils/pokemonSelectionFilters.js');

const {
  clearSelectionPreviewCache,
  drawNextRandomPokemon,
  fetchMatchSelectionState,
  parseRandomSelectionError,
  previewEligiblePokemonPool,
  saveRoomSelectionFilters,
  subscribeToRandomSelection,
} = await import('../src/services/randomSelectionService.js');

const { getActiveSelectionBridge } = await import(
  '../src/services/randomAuctionBridge.js'
);

const SAMPLE_VARIETIES = [
  {
    id: 6,
    species_id: 6,
    display_name: 'Charizard',
    form_classification: 'default',
    primary_type: 'fire',
    secondary_type: 'flying',
    base_stat_total: 534,
    generation_id: 1,
    is_legendary: false,
    is_mythical: false,
    hp: 78,
    attack: 84,
    defense: 78,
    special_attack: 109,
    special_defense: 85,
    speed: 100,
  },
  {
    id: 10034,
    species_id: 6,
    display_name: 'Mega Charizard X',
    form_classification: 'mega',
    primary_type: 'fire',
    secondary_type: 'dragon',
    base_stat_total: 634,
    generation_id: 1,
    is_legendary: false,
    is_mythical: false,
    hp: 78,
    attack: 130,
    defense: 111,
    special_attack: 130,
    special_defense: 85,
    speed: 100,
  },
  {
    id: 10301,
    species_id: 718,
    display_name: 'Mega Zygarde',
    form_classification: 'mega',
    primary_type: 'dragon',
    secondary_type: 'ground',
    base_stat_total: 778,
    generation_id: 6,
    is_legendary: true,
    is_mythical: false,
    hp: 216,
    attack: 70,
    defense: 91,
    special_attack: 216,
    special_defense: 85,
    speed: 100,
  },
  {
    id: 151,
    species_id: 151,
    display_name: 'Mew',
    form_classification: 'default',
    primary_type: 'psychic',
    secondary_type: null,
    base_stat_total: 600,
    generation_id: 1,
    is_legendary: false,
    is_mythical: true,
    hp: 100,
    attack: 100,
    defense: 100,
    special_attack: 100,
    special_defense: 100,
    speed: 100,
  },
  {
    id: 10100,
    species_id: 26,
    display_name: 'Alolan Raichu',
    form_classification: 'regional',
    primary_type: 'electric',
    secondary_type: 'psychic',
    base_stat_total: 485,
    generation_id: 1,
    is_legendary: false,
    is_mythical: false,
    hp: 60,
    attack: 85,
    defense: 50,
    special_attack: 95,
    special_defense: 85,
    speed: 110,
  },
  {
    id: 10200,
    species_id: 6,
    display_name: 'Gigantamax Charizard',
    form_classification: 'gmax',
    primary_type: 'fire',
    secondary_type: 'flying',
    base_stat_total: 534,
    generation_id: 1,
    is_legendary: false,
    is_mythical: false,
    hp: 78,
    attack: 84,
    defense: 78,
    special_attack: 109,
    special_defense: 85,
    speed: 100,
  },
  {
    id: 146,
    species_id: 146,
    display_name: 'Moltres',
    form_classification: 'default',
    primary_type: 'fire',
    secondary_type: 'flying',
    base_stat_total: 580,
    generation_id: 1,
    is_legendary: true,
    is_mythical: false,
    hp: 90,
    attack: 100,
    defense: 90,
    special_attack: 125,
    special_defense: 85,
    speed: 90,
  },
];

describe('Phase 2: Random Pokémon Selection Engine & Advanced Filter System', () => {
  beforeEach(() => {
    rpcMock.mockReset();
    fromMock.mockReset();
    removeChannelMock.mockReset();
    channelMock.on.mockClear();
    channelMock.subscribe.mockClear();
    mockSupabase.channel.mockClear();
    registeredHandlers.length = 0;
    statusCb = null;
    clearSelectionPreviewCache();
  });

  it('filters complete pool, category combinations, Mega/Legendary/Mythical/Regional/Alternate forms, generations, types (any vs all), and stat thresholds', () => {
    // 1. All Pokémon
    expect(
      SAMPLE_VARIETIES.filter((p) => matchesSelectionFilters(p, DEFAULT_SELECTION_FILTERS))
    ).toHaveLength(SAMPLE_VARIETIES.length);

    // 2. Legendary + Fire
    expect(
      SAMPLE_VARIETIES.filter((p) =>
        matchesSelectionFilters(p, {
          ...DEFAULT_SELECTION_FILTERS,
          filter_categories: ['legendary'],
          filter_types: ['fire'],
          type_match_mode: 'any',
        })
      ).map((p) => p.id)
    ).toEqual([146]);

    // 3. Mega Evolution + Generation 6
    expect(
      SAMPLE_VARIETIES.filter((p) =>
        matchesSelectionFilters(p, {
          ...DEFAULT_SELECTION_FILTERS,
          filter_categories: ['mega'],
          filter_generations: [6],
        })
      ).map((p) => p.id)
    ).toEqual([10301]);

    // 4. Powerful + Dragon type (non-legendary Mega Charizard X + Mega Zygarde)
    expect(
      SAMPLE_VARIETIES.filter((p) =>
        matchesSelectionFilters(p, {
          ...DEFAULT_SELECTION_FILTERS,
          filter_categories: ['powerful'],
          filter_types: ['dragon'],
          power_min_bst: 600,
        })
      ).map((p) => p.id)
    ).toEqual([10034, 10301]);

    // 5. Mythical + Psychic
    expect(
      SAMPLE_VARIETIES.filter((p) =>
        matchesSelectionFilters(p, {
          ...DEFAULT_SELECTION_FILTERS,
          filter_categories: ['mythical'],
          filter_types: ['psychic'],
        })
      ).map((p) => p.id)
    ).toEqual([151]);

    // 6. Regional vs Alternate/Gmax
    expect(
      SAMPLE_VARIETIES.filter((p) =>
        matchesSelectionFilters(p, { ...DEFAULT_SELECTION_FILTERS, filter_categories: ['regional'] })
      ).map((p) => p.id)
    ).toEqual([10100]);

    expect(
      SAMPLE_VARIETIES.filter((p) =>
        matchesSelectionFilters(p, { ...DEFAULT_SELECTION_FILTERS, filter_categories: ['alternate'] })
      ).map((p) => p.id)
    ).toEqual([10200]);

    // 7. Type match mode: ANY vs ALL
    expect(
      SAMPLE_VARIETIES.filter((p) =>
        matchesSelectionFilters(p, {
          ...DEFAULT_SELECTION_FILTERS,
          filter_types: ['fire', 'dragon'],
          type_match_mode: 'any',
        })
      ).map((p) => p.id)
    ).toEqual([6, 10034, 10301, 10200, 146]);

    expect(
      SAMPLE_VARIETIES.filter((p) =>
        matchesSelectionFilters(p, {
          ...DEFAULT_SELECTION_FILTERS,
          filter_types: ['fire', 'dragon'],
          type_match_mode: 'all',
        })
      ).map((p) => p.id)
    ).toEqual([10034]);

    // 8. Individual stat, Speed, HP thresholds (non-legendary Alolan Raichu qualifies for Speed >= 110)
    expect(
      SAMPLE_VARIETIES.filter((p) =>
        matchesSelectionFilters(p, {
          ...DEFAULT_SELECTION_FILTERS,
          power_min_speed: 110,
        })
      ).map((p) => p.id)
    ).toEqual([10100]);

    expect(
      SAMPLE_VARIETIES.filter((p) =>
        matchesSelectionFilters(p, {
          ...DEFAULT_SELECTION_FILTERS,
          power_min_hp: 100,
          power_min_stat: 130,
          power_min_stat_key: 'special_attack',
        })
      ).map((p) => p.id)
    ).toEqual([10301]);
  });

  it('validates empty pool and insufficient pool against team-building requirements', () => {
    expect(validateSelectionFilters(DEFAULT_SELECTION_FILTERS, 12, 0)).toEqual({
      valid: false,
      errors: [
        'No Pokémon match your current selection filters. Reset or relax categories, types, generations, or stat thresholds.',
      ],
    });

    const tooSmall = validateSelectionFilters(DEFAULT_SELECTION_FILTERS, 12, 7);
    expect(tooSmall.valid).toBe(false);
    expect(tooSmall.errors[0]).toMatch(/Eligible pool \(7\) is smaller than required draft slots \(12\)/);

    const normalized = normalizeSelectionFilters({
      filter_categories: ['mega', 'legendary'],
      filter_types: ['dragon', 'invalid_type'],
      type_match_mode: 'all',
      filter_generations: [1, 6, 99],
      power_min_bst: 600,
    });
    expect(normalized.filter_categories).toEqual(['mega', 'legendary']);
    expect(normalized.filter_types).toEqual(['dragon']);
    expect(normalized.filter_generations).toEqual([1, 6]);
    expect(normalized.type_match_mode).toBe('all');
  });

  it('caches paginated pool previews and invokes host filter save + idempotent random draw RPCs', async () => {
    rpcMock.mockResolvedValueOnce({
      data: { total_count: 7, limit: 8, offset: 0, items: [{ id: 10043, display_name: 'Mega Mewtwo X' }] },
      error: null,
    });

    const p1 = await previewEligiblePokemonPool(
      { filter_categories: ['mega', 'legendary'] },
      { limit: 8, offset: 0 }
    );
    const p2 = await previewEligiblePokemonPool(
      { filter_categories: ['mega', 'legendary'] },
      { limit: 8, offset: 0 }
    );
    expect(p1.totalCount).toBe(7);
    expect(p2.items[0].id).toBe(10043);
    // Second identical call served cleanly from previewCache
    expect(rpcMock).toHaveBeenCalledTimes(1);

    rpcMock.mockResolvedValueOnce({
      data: { room_id: 'r-1', filter_config_version: 2 },
      error: null,
    });
    const saved = await saveRoomSelectionFilters('r-1', {
      ...DEFAULT_SELECTION_FILTERS,
      filter_categories: ['powerful'],
      filter_types: ['dragon'],
      power_min_bst: 550,
    });
    expect(saved.filter_config_version).toBe(2);

    // Non-host error & empty pool error handling
    rpcMock.mockResolvedValueOnce({
      data: null,
      error: { message: '[HOST_ONLY] Only the room host can modify Pokémon selection rules' },
    });
    await expect(saveRoomSelectionFilters('r-1', DEFAULT_SELECTION_FILTERS)).rejects.toThrow(
      /Only the room host/i
    );

    rpcMock.mockResolvedValueOnce({
      data: {
        session: { id: 'sel-1', current_draw_number: 2 },
        draw: { id: 'draw-2', draw_number: 2, pokemon_id: 149, remaining_pool_count: 50 },
        pokemon: { id: 149, display_name: 'Dragonite' },
      },
      error: null,
    });
    const drawn = await drawNextRandomPokemon('r-1', '11111111-1111-4111-8111-111111111111');
    expect(drawn.draw.pokemon_id).toBe(149);
    expect(rpcMock).toHaveBeenCalledWith('draw_next_random_pokemon', {
      p_room_id: 'r-1',
      p_client_request_id: '11111111-1111-4111-8111-111111111111',
    });

    rpcMock.mockResolvedValueOnce({
      data: null,
      error: { message: '[NOT_ROOM_MEMBER] Only active members of this room can request a random draw' },
    });
    await expect(drawNextRandomPokemon('r-private')).rejects.toThrow(/active members/i);

    expect(parseRandomSelectionError({ message: '[NO_ELIGIBLE_POKEMON] Pool empty' })).toEqual({
      code: 'NO_ELIGIBLE_POKEMON',
      message: 'Pool empty',
    });
  });

  it('restores draw history cleanly on reconnect and adapts draw state for Phase 3 auction bridge', async () => {
    const sessionRow = {
      id: 'sel-1',
      room_id: 'room-1',
      required_total_slots: 12,
      eligible_pool_count: 80,
      status: 'active',
      current_draw_number: 2,
      filter_snapshot: { filter_categories: ['powerful'] },
    };
    const drawsRows = [
      {
        id: 'd-2',
        draw_number: 2,
        pokemon_id: 384,
        remaining_pool_count: 78,
        selection_status: 'revealed',
        pokemon: { id: 384, display_name: 'Rayquaza', primary_type: 'dragon', secondary_type: 'flying' },
      },
      {
        id: 'd-1',
        draw_number: 1,
        pokemon_id: 150,
        remaining_pool_count: 79,
        selection_status: 'revealed',
        pokemon: { id: 150, display_name: 'Mewtwo', primary_type: 'psychic', secondary_type: null },
      },
    ];

    fromMock.mockImplementation((table) => {
      if (table === 'match_selection_sessions') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: vi.fn().mockResolvedValue({ data: sessionRow, error: null }),
            }),
          }),
        };
      }
      if (table === 'match_random_draws') {
        return {
          select: () => ({
            eq: () => ({
              order: vi.fn().mockResolvedValue({ data: drawsRows, error: null }),
            }),
          }),
        };
      }
      return {};
    });

    const restored = await fetchMatchSelectionState('room-1');
    expect(restored.draws).toHaveLength(2);
    expect(restored.currentDraw.draw_number).toBe(2);
    expect(restored.currentPokemon.display_name).toBe('Rayquaza');

    const bridge = await getActiveSelectionBridge('room-1');
    expect(bridge.ready).toBe(true);
    expect(bridge.currentPokemonId).toBe(384);
    expect(bridge.drawNumber).toBe(2);
    expect(bridge.remainingPoolCount).toBe(78);
  });

  it('subscribes to Realtime random selection updates, deduplicates, reconnects, and cleans up channel', () => {
    const onSessionEvent = vi.fn();
    const onDrawEvent = vi.fn();
    const onStatusChange = vi.fn();

    const unsub = subscribeToRandomSelection({
      roomId: 'room-7',
      onSessionEvent,
      onDrawEvent,
      onStatusChange,
    });

    expect(mockSupabase.channel).toHaveBeenCalledWith('random-selection:room-7');
    expect(onStatusChange).toHaveBeenCalledWith('SUBSCRIBED');
    expect(registeredHandlers.map((h) => h.filter.table)).toEqual([
      'match_selection_sessions',
      'match_random_draws',
    ]);

    statusCb?.('CHANNEL_ERROR');
    statusCb?.('SUBSCRIBED');
    expect(onStatusChange).toHaveBeenCalledWith('CHANNEL_ERROR');

    const drawHandler = registeredHandlers.find((h) => h.filter.table === 'match_random_draws').handler;
    const dupDraw = {
      eventType: 'INSERT',
      new: { id: 'draw-5', draw_number: 5, selected_at: '2026-12-02T14:00:00Z' },
    };
    drawHandler(dupDraw);
    drawHandler(dupDraw);
    expect(onDrawEvent).toHaveBeenCalledTimes(1);

    unsub();
    expect(removeChannelMock).toHaveBeenCalledWith(channelMock);
  });

  it('enforces server-authoritative concurrency, duplicate prevention, RLS, and strict Phase 2 boundaries', () => {
    const sql007 = fs.readFileSync(
      path.resolve(process.cwd(), 'supabase/migrations/007_phase2_random_pokemon_engine.sql'),
      'utf8'
    );

    expect(sql007).toContain('UNIQUE (selection_session_id, pokemon_id)');
    expect(sql007).toContain('idx_match_random_draws_idempotency');
    expect(sql007).toContain('FOR UPDATE');
    expect(sql007).toContain('extensions.gen_random_bytes(4)');
    expect(sql007).toContain('public.is_active_room_member');
    expect(sql007).toContain('ENABLE ROW LEVEL SECURITY');
    expect(sql007).toContain('REVOKE ALL ON FUNCTION');
    expect(sql007).toContain('POOL_TOO_SMALL');
    expect(sql007).toContain('filter_snapshot');
    expect(sql007).toContain("ALTER PUBLICATION supabase_realtime ADD TABLE public.%I");

    // Strict Scope Boundaries: no second auction engine or battle simulator tables in 007
    expect(sql007).not.toContain('battle_matches');
    expect(sql007).not.toContain('execute_battle_move');
    expect(sql007).not.toContain('CREATE TABLE IF NOT EXISTS public.auction_');

    // No manual nomination UI in main gameplay experience
    const arenaSource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/pages/AuctionArenaPage.jsx'),
      'utf8'
    );
    expect(arenaSource).not.toContain('PokemonNominationPanel');
    expect(arenaSource).not.toContain('Nominate Next Pokémon');
  });
});
