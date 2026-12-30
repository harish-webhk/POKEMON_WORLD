import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const rpcMock = vi.fn();
const fromMock = vi.fn();

vi.mock('../src/services/supabaseClient.js', () => ({
  isSupabaseConfigured: () => true,
  supabase: {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: { user: { id: 'host-1' } } } }),
    },
    rpc: rpcMock,
    from: fromMock,
  },
}));

const { default: PokemonPoolFilterModal } = await import(
  '../src/components/PokemonPoolFilterModal.jsx'
);
const {
  DEFAULT_SELECTION_FILTERS,
  matchesSelectionFilters,
  normalizeSelectionFilters,
} = await import('../src/utils/pokemonSelectionFilters.js');
const {
  clearSelectionPreviewCache,
  fetchEligibleLocalPokemonIds,
  previewEligiblePokemonPool,
  saveRoomSelectionFilters,
} = await import('../src/services/randomSelectionService.js');

function readFile(rel) {
  return fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
}

const CATALOGUE_SAMPLE = [
  {
    id: 6,
    species_id: 6,
    name: 'charizard',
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
    name: 'charizard-mega-x',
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
    id: 146,
    species_id: 146,
    name: 'moltres',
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
  {
    id: 10301,
    species_id: 718,
    name: 'zygarde-mega',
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
    id: 10100,
    species_id: 26,
    name: 'raichu-alola',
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
];

describe('PokéDraft Pool Filter Restoration', () => {
  beforeEach(() => {
    rpcMock.mockReset();
    fromMock.mockReset();
    clearSelectionPreviewCache();
  });

  it('reuses existing PokemonPoolFilterModal in TrainerMatchupPage with immediate count & portal safety', () => {
    const matchupSrc = readFile('src/pages/TrainerMatchupPage.jsx');
    const modalSrc = readFile('src/components/PokemonPoolFilterModal.jsx');
    const hookSrc = readFile('src/hooks/useMatchSetup.js');

    // Reuses PokemonPoolFilterModal directly next to POKÉMON POOL count
    expect(matchupSrc).toContain("import PokemonPoolFilterModal from '../components/PokemonPoolFilterModal.jsx'");
    expect(matchupSrc).toContain('POKÉMON POOL');
    expect(matchupSrc).toContain('setPoolModalOpen(true)');
    expect(matchupSrc).toContain('Filter Pool');
    expect(matchupSrc).toContain("room.game_mode === 'draft'");

    // Fixes zero-count fallback bug so filtered count = 0 displays "0" instead of "1,351"
    expect(matchupSrc).toContain("if (typeof livePoolCount === 'number') {");
    expect(matchupSrc).not.toContain("typeof livePoolCount === 'number' && livePoolCount > 0");

    // Ensures Modal portals out of overflow-hidden ancestors & supports Escape + backdrop close
    expect(modalSrc).toContain('createPortal(modalContent, document.body)');
    expect(modalSrc).toContain("event.key === 'Escape'");
    expect(modalSrc).toContain('onClick={() => onClose?.()}');
    expect(modalSrc).toContain('Clear All Filters');
    expect(modalSrc).toContain('Apply Pool Filters');

    // Ensures useMatchSetup.saveFilters updates rawConfig immediately even during silent poll overlap
    expect(hookSrc).toContain('saveRoomSelectionFilters(roomId, nextFilters)');
    expect(hookSrc).toContain('setRawConfig(updated)');
  });

  it('renders PokemonPoolFilterModal closed as empty and open with full categories, types, generations, stats & actions', () => {
    const closedHtml = renderToStaticMarkup(
      React.createElement(PokemonPoolFilterModal, {
        open: false,
        initialFilters: DEFAULT_SELECTION_FILTERS,
        requiredPool: 12,
        onClose: () => {},
        onSave: () => {},
      })
    );
    expect(closedHtml).toBe('');

    const openHtml = renderToStaticMarkup(
      React.createElement(PokemonPoolFilterModal, {
        open: true,
        initialFilters: {
          ...DEFAULT_SELECTION_FILTERS,
          filter_categories: ['mega'],
          filter_types: ['fire', 'dragon'],
          filter_generations: [1],
          power_min_bst: 600,
        },
        requiredPool: 12,
        readOnly: false,
        onClose: () => {},
        onSave: () => {},
      })
    );

    expect(openHtml).toContain('Pokémon Pool Selector');
    expect(openHtml).toContain('Clear All Filters');
    expect(openHtml).toContain('Mega Evolution');
    expect(openHtml).toContain('Gen I — Kanto');
    expect(openHtml).toContain('Custom Min BST');
    expect(openHtml).toContain('Min Speed');
    expect(openHtml).toContain('Min HP');
    expect(openHtml).toContain('Apply Pool Filters');
    expect(openHtml).not.toContain('No Pokémon match your current selection filters');

    const readOnlyHtml = renderToStaticMarkup(
      React.createElement(PokemonPoolFilterModal, {
        open: true,
        initialFilters: DEFAULT_SELECTION_FILTERS,
        requiredPool: 12,
        readOnly: true,
        onClose: () => {},
        onSave: () => {},
      })
    );
    expect(readOnlyHtml).toContain('Host controls active filters');
    expect(readOnlyHtml).not.toContain('Apply Pool Filters');
  });

  it('falls back cleanly on preview RPC permission denied and filters out-of-filter Pokémon at draft start', async () => {
    rpcMock.mockResolvedValueOnce({
      data: null,
      error: { code: '42501', message: 'permission denied for function preview_eligible_pokemon_pool' },
    });

    fromMock.mockImplementation((table) => {
      if (table !== 'pokemon_catalogue_view') return {};
      return {
        select: () => ({
          order: () => ({
            order: () => ({
              range: (from) =>
                Promise.resolve({
                  data: from === 0 ? CATALOGUE_SAMPLE : [],
                  error: null,
                }),
            }),
          }),
        }),
      };
    });

    const multiCriteria = normalizeSelectionFilters({
      filter_categories: ['mega'],
      filter_types: ['fire'],
      filter_generations: [1],
      power_min_bst: 600,
    });

    // Live preview updates pool count & matches strictly Mega Charizard X (#10034)
    const preview = await previewEligiblePokemonPool(multiCriteria, { limit: 48, offset: 0 });
    expect(preview.totalCount).toBe(1);
    expect(preview.items.map((p) => p.id)).toEqual([10034]);

    // Clearing filters restores all sample Pokémon
    rpcMock.mockResolvedValueOnce({
      data: null,
      error: { code: '42501', message: 'permission denied for function preview_eligible_pokemon_pool' },
    });
    const cleared = await previewEligiblePokemonPool(DEFAULT_SELECTION_FILTERS, {
      limit: 48,
      offset: 0,
    });
    expect(cleared.totalCount).toBe(CATALOGUE_SAMPLE.length);

    // Local draft deck excludes all out-of-filter Pokémon (charizard, moltres, mega zygarde, alolan raichu)
    const localDeck = await fetchEligibleLocalPokemonIds(multiCriteria);
    expect(localDeck.totalCount).toBe(1);
    expect(localDeck.shuffledIds).toEqual([10034]);
    for (const id of localDeck.shuffledIds) {
      const mon = CATALOGUE_SAMPLE.find((p) => p.id === id);
      expect(matchesSelectionFilters(mon, multiCriteria)).toBe(true);
    }

    // Saving & clearing filters via RPC forwards exact parameters
    rpcMock.mockResolvedValueOnce({
      data: { room_id: 'room-1', ...multiCriteria, filter_config_version: 2 },
      error: null,
    });
    const saved = await saveRoomSelectionFilters('room-1', multiCriteria);
    expect(saved.filter_categories).toEqual(['mega']);
    expect(saved.filter_types).toEqual(['fire']);
    expect(saved.filter_generations).toEqual([1]);

    rpcMock.mockResolvedValueOnce({
      data: { room_id: 'room-1', ...DEFAULT_SELECTION_FILTERS, filter_config_version: 3 },
      error: null,
    });
    const clearedSaved = await saveRoomSelectionFilters('room-1', DEFAULT_SELECTION_FILTERS);
    expect(clearedSaved.filter_categories).toEqual(['all']);
    expect(clearedSaved.filter_types).toEqual([]);
  });

  it('enforces applied filters when starting online and CPU PokéDraft sessions in SQL migrations', () => {
    const sql012 = readFile('supabase/migrations/012_room_lifecycle_cpu_scalability.sql');
    const sql014 = readFile('supabase/migrations/014_fix_draft_draw_number_and_realtime.sql');
    const sql022 = readFile('supabase/migrations/022_pokedraft_battle_mechanic_roles.sql');

    expect(sql012).toContain('PERFORM public.initialize_private_draft(p_room_id, v_uid)');
    expect(sql022).toContain('FROM public._query_eligible_pokemon_ids');
    expect(sql022).toContain('v_cfg.filter_categories');
    expect(sql022).toContain("'filter_types', to_jsonb(v_cfg.filter_types)");
    expect(sql014).toContain('FROM public._query_eligible_pokemon_ids(');
    expect(sql014).toContain('v_sel.filter_snapshot');
  });
});
