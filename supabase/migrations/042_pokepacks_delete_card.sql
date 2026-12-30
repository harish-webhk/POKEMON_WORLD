-- ============================================================================
-- Migration 042: PokéPacks Showcase Binder Card Deletion & Salvage Payout
-- Allows trainers to delete unwanted or duplicate cards from their Showcase
-- Binder and receive an authoritative PokéCoins salvage reward.
-- ============================================================================

DROP POLICY IF EXISTS "Owner delete own collection cards" ON public.player_card_collection;
CREATE POLICY "Owner delete own collection cards"
  ON public.player_card_collection FOR DELETE
  USING (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.delete_pokepack_owned_card(
  p_collection_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_row public.player_card_collection%ROWTYPE;
  v_card public.pokepack_cards%ROWTYPE;
  v_salvage INTEGER := 10;
  v_new_balance INTEGER := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required to delete a card.';
  END IF;

  SELECT * INTO v_row
  FROM public.player_card_collection
  WHERE id = p_collection_id AND user_id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Card not found in your collection.';
  END IF;

  SELECT * INTO v_card
  FROM public.pokepack_cards
  WHERE id = v_row.card_id;

  v_salvage := GREATEST(10, ROUND(COALESCE(v_card.market_value, 40) * 0.40)::INTEGER);

  -- Cancel any active listing tied to this copy before deletion
  UPDATE public.pokepack_card_listings
  SET status = 'cancelled'
  WHERE collection_id = p_collection_id AND seller_id = v_uid AND status = 'active';

  -- Remove the card copy (trainer_showcase_binders.featured_collection_id is ON DELETE SET NULL)
  DELETE FROM public.player_card_collection
  WHERE id = p_collection_id AND user_id = v_uid;

  -- Credit salvage PokéCoins into trainer wallet
  INSERT INTO public.trainer_pokecoin_wallets (user_id, pokecoins)
  VALUES (v_uid, 2450 + v_salvage)
  ON CONFLICT (user_id)
  DO UPDATE SET
    pokecoins = public.trainer_pokecoin_wallets.pokecoins + v_salvage,
    updated_at = now()
  RETURNING pokecoins INTO v_new_balance;

  INSERT INTO public.pokepack_transactions (
    user_id,
    tx_type,
    coins_delta,
    tickets_delta,
    balance_after,
    reference_id,
    metadata
  ) VALUES (
    v_uid,
    'reward_grant',
    v_salvage,
    0,
    COALESCE(v_new_balance, 0),
    'card-delete-' || p_collection_id::TEXT,
    jsonb_build_object(
      'source', 'pokepacks_card_delete',
      'card_id', v_row.card_id,
      'card_name', COALESCE(v_card.name, v_row.card_id)
    )
  );

  RETURN jsonb_build_object(
    'deleted', true,
    'collection_id', p_collection_id,
    'coins_awarded', v_salvage,
    'pokecoins', v_new_balance
  );
END;
$$;

REVOKE ALL ON FUNCTION public.delete_pokepack_owned_card(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.delete_pokepack_owned_card(UUID) TO authenticated;
