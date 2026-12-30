import { fetchMatchSelectionState } from './randomSelectionService.js';

/**
 * Clean Phase 3 Integration Adapter:
 * Exposes the server-selected random Pokémon and draw metadata without
 * duplicating existing Phase 4 wallet, bid, or settlement logic.
 */
export async function getActiveSelectionBridge(roomId) {
  const state = await fetchMatchSelectionState(roomId);
  if (!state.session) {
    return {
      ready: false,
      selectionSessionId: null,
      currentDraw: null,
      currentPokemonId: null,
      currentPokemon: null,
      drawNumber: 0,
      remainingPoolCount: 0,
      requiredTotalSlots: 0,
      isPoolExhausted: false,
      filterSnapshot: null,
    };
  }

  const currentDraw = state.currentDraw;
  const remainingPoolCount =
    currentDraw?.remaining_pool_count ?? state.session.eligible_pool_count ?? 0;

  return {
    ready: Boolean(currentDraw && currentDraw.pokemon_id),
    selectionSessionId: state.session.id,
    currentDraw,
    currentPokemonId: currentDraw?.pokemon_id ?? null,
    currentPokemon: state.currentPokemon,
    drawNumber: currentDraw?.draw_number ?? state.session.current_draw_number ?? 0,
    remainingPoolCount,
    requiredTotalSlots: state.session.required_total_slots ?? 0,
    isPoolExhausted: remainingPoolCount === 0 && state.session.status === 'completed',
    filterSnapshot: state.session.filter_snapshot || null,
  };
}
