-- ============================================================================
-- Migration 037: PokéPacks Trading Card Booster & Showcase Binder System
-- Authoritative server-side pack opening, PokéCoins wallet, Showcase Binder,
-- Card Marketplace (PokéAuction / Trade listings), Achievements, and RLS.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Authoritative Trainer PokéCoins & Pack Tickets Wallet
CREATE TABLE IF NOT EXISTS public.trainer_pokecoin_wallets (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  pokecoins INTEGER NOT NULL DEFAULT 2450 CHECK (pokecoins >= 0),
  pack_tickets INTEGER NOT NULL DEFAULT 3 CHECK (pack_tickets >= 0),
  daily_free_pack_claimed_at TIMESTAMPTZ,
  total_packs_opened INTEGER NOT NULL DEFAULT 0 CHECK (total_packs_opened >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Configurable Booster Pack Definitions
CREATE TABLE IF NOT EXISTS public.pokepack_definitions (
  slug TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  tagline TEXT NOT NULL,
  description TEXT NOT NULL,
  price_coins INTEGER NOT NULL CHECK (price_coins >= 0),
  cards_per_pack INTEGER NOT NULL DEFAULT 5 CHECK (cards_per_pack BETWEEN 1 AND 10),
  badge_label TEXT,
  accent_theme TEXT NOT NULL DEFAULT 'amber',
  rarity_weights JSONB NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. Custom Pokémon Legends Trading Card Pool
CREATE TABLE IF NOT EXISTS public.pokepack_cards (
  id TEXT PRIMARY KEY,
  set_slug TEXT NOT NULL REFERENCES public.pokepack_definitions(slug) ON DELETE CASCADE,
  pokemon_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  card_number TEXT NOT NULL,
  set_name TEXT NOT NULL,
  rarity TEXT NOT NULL CHECK (rarity IN (
    'common', 'uncommon', 'rare', 'holo_rare', 'secret_rare', 'shiny_vault', 'promo'
  )),
  is_holo BOOLEAN NOT NULL DEFAULT false,
  is_shiny BOOLEAN NOT NULL DEFAULT false,
  hp INTEGER NOT NULL DEFAULT 100,
  card_type TEXT NOT NULL DEFAULT 'normal',
  ability_json JSONB,
  attacks_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  weakness TEXT,
  resistance TEXT,
  retreat_cost INTEGER NOT NULL DEFAULT 1,
  market_value INTEGER NOT NULL DEFAULT 50 CHECK (market_value >= 0),
  pull_weight NUMERIC(8, 4) NOT NULL DEFAULT 1.0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_pokepack_cards_set_rarity
  ON public.pokepack_cards (set_slug, rarity);

-- 4. Pack Openings & Auditable Transaction Ledger
CREATE TABLE IF NOT EXISTS public.pokepack_openings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  pack_slug TEXT NOT NULL REFERENCES public.pokepack_definitions(slug),
  payment_method TEXT NOT NULL CHECK (payment_method IN ('coins', 'ticket', 'daily_free')),
  coins_spent INTEGER NOT NULL DEFAULT 0 CHECK (coins_spent >= 0),
  idempotency_key TEXT NOT NULL,
  pulled_card_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  highest_rarity TEXT NOT NULL DEFAULT 'common',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_pokepack_openings_user_created
  ON public.pokepack_openings (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.pokepack_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  tx_type TEXT NOT NULL CHECK (tx_type IN (
    'pack_purchase', 'ticket_redeem', 'daily_free_pack', 'market_sale', 'market_purchase', 'reward_grant'
  )),
  coins_delta INTEGER NOT NULL DEFAULT 0,
  tickets_delta INTEGER NOT NULL DEFAULT 0,
  balance_after INTEGER NOT NULL DEFAULT 0,
  reference_id TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_pokepack_transactions_user_created
  ON public.pokepack_transactions (user_id, created_at DESC);

-- 5. Owned Player Card Collection
CREATE TABLE IF NOT EXISTS public.player_card_collection (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  card_id TEXT NOT NULL REFERENCES public.pokepack_cards(id) ON DELETE CASCADE,
  pack_opening_id UUID REFERENCES public.pokepack_openings(id) ON DELETE SET NULL,
  pulled_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  is_listed BOOLEAN NOT NULL DEFAULT false,
  listing_type TEXT CHECK (listing_type IN ('auction', 'trade') OR listing_type IS NULL)
);

CREATE INDEX IF NOT EXISTS idx_player_card_collection_user_pulled
  ON public.player_card_collection (user_id, pulled_at DESC);

-- 6. Trainer Showcase Binder Configuration
CREATE TABLE IF NOT EXISTS public.trainer_showcase_binders (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  featured_collection_id UUID REFERENCES public.player_card_collection(id) ON DELETE SET NULL,
  show_on_profile BOOLEAN NOT NULL DEFAULT true,
  is_public BOOLEAN NOT NULL DEFAULT true,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 7. Card Auction & Trade Listings (Integrated with PokéAuction)
CREATE TABLE IF NOT EXISTS public.pokepack_card_listings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  collection_id UUID NOT NULL REFERENCES public.player_card_collection(id) ON DELETE CASCADE,
  card_id TEXT NOT NULL REFERENCES public.pokepack_cards(id) ON DELETE CASCADE,
  seller_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  listing_type TEXT NOT NULL CHECK (listing_type IN ('auction', 'trade')),
  asking_price INTEGER NOT NULL CHECK (asking_price >= 10),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'sold', 'cancelled')),
  buyer_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_pokepack_active_listing_per_card
  ON public.pokepack_card_listings (collection_id)
  WHERE status = 'active';

-- 8. PokéPacks Collection Achievements
CREATE TABLE IF NOT EXISTS public.pokepack_achievements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  achievement_key TEXT NOT NULL,
  unlocked_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, achievement_key)
);

-- ============================================================================
-- SEED BOOSTER PACK DEFINITIONS
-- ============================================================================

INSERT INTO public.pokepack_definitions (slug, name, tagline, description, price_coins, cards_per_pack, badge_label, accent_theme, rarity_weights, sort_order)
VALUES
  (
    'kanto-classics',
    'Kanto Classics',
    'Original icons & classic holos',
    'Hunt timeless Kanto favorites including Holographic Charizard, Blastoise, Venusaur, Gengar, and Dragonite.',
    100,
    5,
    NULL,
    'amber',
    '{"common": 42, "uncommon": 28, "rare": 16, "holo_rare": 9.5, "secret_rare": 2.5, "shiny_vault": 1.2, "promo": 0.8}'::jsonb,
    1
  ),
  (
    'legendary-clash',
    'Legendary Clash',
    'Mythic titans & secret gold rares',
    'Packed with apex Legendaries like Rayquaza, Mewtwo, Lugia, Giratina, and Secret Rare Shiny Charizard.',
    200,
    5,
    'POPULAR',
    'cyan',
    '{"common": 30, "uncommon": 25, "rare": 19, "holo_rare": 15, "secret_rare": 6.5, "shiny_vault": 3.0, "promo": 1.5}'::jsonb,
    2
  ),
  (
    'shiny-vault',
    'Shiny Vault',
    'Elevated Shiny Vault & Secret odds',
    'High-stakes premium vault pack featuring boosted Shiny Vault Umbreon, Shiny Rayquaza, Shiny Mewtwo, and Secret Rares.',
    500,
    5,
    'HIGH ODDS',
    'purple',
    '{"common": 14, "uncommon": 18, "rare": 20, "holo_rare": 22, "secret_rare": 11, "shiny_vault": 12.5, "promo": 2.5}'::jsonb,
    3
  )
ON CONFLICT (slug) DO UPDATE SET
  name = EXCLUDED.name,
  tagline = EXCLUDED.tagline,
  description = EXCLUDED.description,
  price_coins = EXCLUDED.price_coins,
  cards_per_pack = EXCLUDED.cards_per_pack,
  badge_label = EXCLUDED.badge_label,
  accent_theme = EXCLUDED.accent_theme,
  rarity_weights = EXCLUDED.rarity_weights,
  sort_order = EXCLUDED.sort_order;

-- ============================================================================
-- SEED CUSTOM POKÉMON LEGENDS TRADING CARDS (42 UNIQUE CARDS ACROSS 3 SETS)
-- ============================================================================

INSERT INTO public.pokepack_cards (id, set_slug, pokemon_id, name, card_number, set_name, rarity, is_holo, is_shiny, hp, card_type, ability_json, attacks_json, weakness, resistance, retreat_cost, market_value)
VALUES
  -- KANTO CLASSICS
  ('kc-001', 'kanto-classics', 1, 'Bulbasaur', '#001/150', 'Kanto Classics', 'common', false, false, 70, 'grass', NULL, '[{"name":"Vine Lash","damage":"20","cost":["grass"]},{"name":"Razor Leaf","damage":"40","cost":["grass","normal"]}]'::jsonb, 'fire', NULL, 1, 35),
  ('kc-004', 'kanto-classics', 4, 'Charmander', '#004/150', 'Kanto Classics', 'common', false, false, 70, 'fire', NULL, '[{"name":"Ember Spark","damage":"20","cost":["fire"]},{"name":"Flame Tail","damage":"40","cost":["fire","normal"]}]'::jsonb, 'water', NULL, 1, 45),
  ('kc-007', 'kanto-classics', 7, 'Squirtle', '#007/150', 'Kanto Classics', 'common', false, false, 70, 'water', NULL, '[{"name":"Bubble Jet","damage":"20","cost":["water"]},{"name":"Water Pulse","damage":"40","cost":["water","normal"]}]'::jsonb, 'electric', NULL, 1, 40),
  ('kc-025', 'kanto-classics', 25, 'Pikachu', '#025/150', 'Kanto Classics', 'uncommon', false, false, 70, 'electric', '{"name":"Static Charge","text":"Attach 1 Electric energy when this Pokémon enters play."}'::jsonb, '[{"name":"Thunder Jolt","damage":"40","cost":["electric","normal"]}]'::jsonb, 'ground', 'steel', 1, 95),
  ('kc-133', 'kanto-classics', 133, 'Eevee', '#133/150', 'Kanto Classics', 'common', false, false, 60, 'normal', NULL, '[{"name":"Quick Dash","damage":"30","cost":["normal"]}]'::jsonb, 'fighting', NULL, 1, 40),
  ('kc-059', 'kanto-classics', 59, 'Arcanine', '#059/150', 'Kanto Classics', 'uncommon', false, false, 130, 'fire', NULL, '[{"name":"Blazing Charge","damage":"90","cost":["fire","fire","normal"]}]'::jsonb, 'water', NULL, 2, 110),
  ('kc-130', 'kanto-classics', 130, 'Gyarados', '#130/150', 'Kanto Classics', 'rare', true, false, 160, 'water', NULL, '[{"name":"Hydro Tempest","damage":"120","cost":["water","water","normal"]}]'::jsonb, 'electric', NULL, 3, 280),
  ('kc-143', 'kanto-classics', 143, 'Snorlax', '#143/150', 'Kanto Classics', 'rare', false, false, 170, 'normal', '{"name":"Heavy Slumber","text":"Reduces incoming attack damage by 20."}'::jsonb, '[{"name":"Body Crash","damage":"110","cost":["normal","normal","normal"]}]'::jsonb, 'fighting', NULL, 4, 210),
  ('kc-003', 'kanto-classics', 3, 'Venusaur', '#003/150', 'Kanto Classics', 'holo_rare', true, false, 180, 'grass', '{"name":"Solar Bloom","text":"Once per turn, heal 30 damage from your active Pokémon."}'::jsonb, '[{"name":"Frenzy Plant","damage":"150","cost":["grass","grass","normal"]}]'::jsonb, 'fire', NULL, 3, 620),
  ('kc-009', 'kanto-classics', 9, 'Blastoise', '#009/150', 'Kanto Classics', 'holo_rare', true, false, 180, 'water', '{"name":"Hydro Pump Drive","text":"Attach an extra Water energy each turn."}'::jsonb, '[{"name":"Cannon Surge","damage":"160","cost":["water","water","normal"]}]'::jsonb, 'electric', NULL, 3, 680),
  ('kc-094', 'kanto-classics', 94, 'Gengar', '#010/150', 'Kanto Classics', 'holo_rare', true, false, 170, 'psychic', '{"name":"Shadow Veil","text":"Once per turn, place 2 damage counters on any opponent."}'::jsonb, '[{"name":"Poltergeist Shock","damage":"130","cost":["psychic","psychic"]}]'::jsonb, 'dark', 'fighting', 1, 790),
  ('kc-149', 'kanto-classics', 149, 'Dragonite', '#002/150', 'Kanto Classics', 'holo_rare', true, false, 170, 'dragon', '{"name":"Jet Stream","text":"Once per turn, attach 1 Lightning or Water energy from discard."}'::jsonb, '[{"name":"Draco Gale","damage":"160","cost":["dragon","electric","water"]}]'::jsonb, 'fairy', NULL, 2, 840),
  ('kc-006', 'kanto-classics', 6, 'Charizard EX', '#006/150', 'Kanto Classics', 'secret_rare', true, false, 220, 'fire', '{"name":"Infernal Reign","text":"Search your deck for up to 3 Fire energy and attach them."}'::jsonb, '[{"name":"Dragon Blast","damage":"220","cost":["fire","fire","fire"]}]'::jsonb, 'water', NULL, 2, 2400),
  ('kc-151', 'kanto-classics', 151, 'Mew', '#151/150', 'Kanto Classics', 'promo', true, false, 120, 'psychic', '{"name":"Mysterious Tail","text":"Look at the top 6 cards of your deck and draw 1."}'::jsonb, '[{"name":"Psybeam Nova","damage":"90","cost":["psychic","normal"]}]'::jsonb, 'dark', 'fighting', 0, 1250),

  -- LEGENDARY CLASH
  ('lc-065', 'legendary-clash', 65, 'Alakazam', '#014/183', 'Legendary Clash', 'common', false, false, 120, 'psychic', NULL, '[{"name":"Mind Bend","damage":"60","cost":["psychic","normal"]}]'::jsonb, 'dark', NULL, 1, 50),
  ('lc-212', 'legendary-clash', 212, 'Scizor', '#032/183', 'Legendary Clash', 'common', false, false, 130, 'steel', NULL, '[{"name":"Bullet Claw","damage":"70","cost":["steel","normal"]}]'::jsonb, 'fire', 'grass', 1, 65),
  ('lc-248', 'legendary-clash', 248, 'Tyranitar', '#048/183', 'Legendary Clash', 'uncommon', false, false, 170, 'dark', NULL, '[{"name":"Mountain Crusher","damage":"130","cost":["dark","dark","normal"]}]'::jsonb, 'fighting', NULL, 3, 145),
  ('lc-448', 'legendary-clash', 448, 'Lucario', '#010/183', 'Legendary Clash', 'uncommon', true, false, 170, 'fighting', '{"name":"Aura Focus","text":"Your Fighting attacks deal +20 damage."}'::jsonb, '[{"name":"Aura Sphere","damage":"120","cost":["fighting","fighting"]}]'::jsonb, 'psychic', NULL, 1, 290),
  ('lc-282', 'legendary-clash', 282, 'Gardevoir', '#062/183', 'Legendary Clash', 'rare', true, false, 150, 'psychic', '{"name":"Psychic Embrace","text":"Accelerate Psychic energy from discard to your team."}'::jsonb, '[{"name":"Moonblast Gleam","damage":"120","cost":["psychic","psychic"]}]'::jsonb, 'steel', NULL, 2, 340),
  ('lc-445', 'legendary-clash', 445, 'Garchomp', '#088/183', 'Legendary Clash', 'rare', true, false, 180, 'dragon', NULL, '[{"name":"Sonic Claw","damage":"150","cost":["fighting","water","normal"]}]'::jsonb, 'fairy', NULL, 1, 390),
  ('lc-249', 'legendary-clash', 249, 'Lugia', '#112/183', 'Legendary Clash', 'holo_rare', true, false, 210, 'psychic', '{"name":"Tempest Summon","text":"Draw 2 cards when Lugia enters the active spot."}'::jsonb, '[{"name":"Aeroblast","damage":"180","cost":["normal","normal","psychic"]}]'::jsonb, 'electric', 'fighting', 2, 920),
  ('lc-250', 'legendary-clash', 250, 'Ho-Oh', '#113/183', 'Legendary Clash', 'holo_rare', true, false, 210, 'fire', '{"name":"Sacred Revival","text":"Recover 40 HP at the start of your turn."}'::jsonb, '[{"name":"Sacred Fire","damage":"170","cost":["fire","fire","normal"]}]'::jsonb, 'water', NULL, 2, 880),
  ('lc-150', 'legendary-clash', 150, 'Mewtwo', '#150/183', 'Legendary Clash', 'holo_rare', true, false, 220, 'psychic', '{"name":"Psionic Pressure","text":"Opponent attacks cost 1 additional Colorless energy."}'::jsonb, '[{"name":"Psystrike","damage":"190","cost":["psychic","psychic","normal"]}]'::jsonb, 'dark', 'fighting', 2, 1150),
  ('lc-487', 'legendary-clash', 487, 'Giratina', '#144/183', 'Legendary Clash', 'holo_rare', true, false, 230, 'ghost', NULL, '[{"name":"Shadow Force","damage":"210","cost":["psychic","grass","normal"]}]'::jsonb, 'dark', NULL, 2, 1220),
  ('lc-384', 'legendary-clash', 384, 'Rayquaza', '#170/183', 'Legendary Clash', 'secret_rare', true, false, 240, 'dragon', '{"name":"Azure Pulse","text":"Discard your hand and draw 4 cards once per turn."}'::jsonb, '[{"name":"Dragon Ascent","damage":"240","cost":["fire","electric","dragon"]}]'::jsonb, 'fairy', NULL, 2, 3400),
  ('lc-006s', 'legendary-clash', 6, 'Shiny Charizard', '#170/183', 'Legendary Clash', 'secret_rare', true, true, 250, 'fire', '{"name":"Blaze Overdrive","text":"Deals +40 extra damage against Legendary foes."}'::jsonb, '[{"name":"Burning Vortex","damage":"280","cost":["fire","fire","fire"]}]'::jsonb, 'water', NULL, 2, 4800),
  ('lc-493', 'legendary-clash', 493, 'Arceus VSTAR', '#183/183', 'Legendary Clash', 'secret_rare', true, false, 280, 'normal', '{"name":"Starbirth","text":"Search your deck for any 2 cards and put them into your hand."}'::jsonb, '[{"name":"Trinity Nova","damage":"220","cost":["normal","normal","normal"]}]'::jsonb, 'fighting', NULL, 2, 4200),
  ('lc-151p', 'legendary-clash', 151, 'Mew Radiant', '#PR-010', 'Legendary Clash', 'promo', true, true, 140, 'psychic', '{"name":"Holo Aura","text":"All your bench Pokémon take 20 less damage."}'::jsonb, '[{"name":"Starlight Nova","damage":"110","cost":["psychic","psychic"]}]'::jsonb, 'dark', NULL, 0, 1650),

  -- SHINY VAULT
  ('sv-131', 'shiny-vault', 131, 'Lapras', '#SV-004', 'Shiny Vault', 'common', false, false, 130, 'water', NULL, '[{"name":"Frost Wave","damage":"60","cost":["water","normal"]}]'::jsonb, 'electric', NULL, 2, 70),
  ('sv-350', 'shiny-vault', 350, 'Milotic', '#SV-008', 'Shiny Vault', 'uncommon', true, false, 140, 'water', NULL, '[{"name":"Prism Tide","damage":"90","cost":["water","water"]}]'::jsonb, 'electric', NULL, 2, 180),
  ('sv-376', 'shiny-vault', 376, 'Metagross', '#SV-012', 'Shiny Vault', 'rare', true, false, 180, 'steel', '{"name":"Magnetic Core","text":"Reduce retreat cost of all Steel Pokémon by 2."}'::jsonb, '[{"name":"Meteor Mash","damage":"150","cost":["steel","steel","normal"]}]'::jsonb, 'fire', 'grass', 3, 460),
  ('sv-658', 'shiny-vault', 658, 'Greninja', '#SV-018', 'Shiny Vault', 'rare', true, false, 160, 'water', '{"name":"Concealed Cards","text":"Discard 1 Energy to draw 2 cards."}'::jsonb, '[{"name":"Water Shuriken","damage":"130","cost":["water","dark"]}]'::jsonb, 'electric', NULL, 1, 520),
  ('sv-382', 'shiny-vault', 382, 'Kyogre', '#SV-022', 'Shiny Vault', 'holo_rare', true, false, 220, 'water', NULL, '[{"name":"Origin Pulse","damage":"190","cost":["water","water","water"]}]'::jsonb, 'electric', NULL, 3, 1080),
  ('sv-383', 'shiny-vault', 383, 'Groudon', '#SV-023', 'Shiny Vault', 'holo_rare', true, false, 230, 'ground', NULL, '[{"name":"Precipice Blades","damage":"200","cost":["fighting","fighting","normal"]}]'::jsonb, 'grass', NULL, 3, 1100),
  ('sv-483', 'shiny-vault', 483, 'Dialga', '#SV-029', 'Shiny Vault', 'holo_rare', true, false, 220, 'steel', NULL, '[{"name":"Roar of Time","damage":"210","cost":["steel","steel","normal"]}]'::jsonb, 'fire', 'grass', 2, 1290),
  ('sv-484', 'shiny-vault', 484, 'Palkia', '#SV-030', 'Shiny Vault', 'holo_rare', true, false, 220, 'water', NULL, '[{"name":"Spacial Rend","damage":"200","cost":["water","water","normal"]}]'::jsonb, 'electric', NULL, 2, 1260),
  ('sv-197s', 'shiny-vault', 197, 'Shiny Umbreon', '#SV-010', 'Shiny Vault', 'shiny_vault', true, true, 190, 'dark', '{"name":"Dark Signal","text":"Switch one of your opponent''s benched Pokémon to active."}'::jsonb, '[{"name":"Moonlight Fang","damage":"160","cost":["dark","dark"]}]'::jsonb, 'grass', NULL, 1, 2950),
  ('sv-448s', 'shiny-vault', 448, 'Shiny Lucario', '#SV-044', 'Shiny Vault', 'shiny_vault', true, true, 190, 'fighting', '{"name":"Golden Aura","text":"Boosts attack power by +30 when below half HP."}'::jsonb, '[{"name":"Aura Storm","damage":"170","cost":["fighting","steel"]}]'::jsonb, 'psychic', NULL, 1, 2300),
  ('sv-658s', 'shiny-vault', 658, 'Shiny Greninja', '#SV-065', 'Shiny Vault', 'shiny_vault', true, true, 200, 'dark', '{"name":"Eclipse Veil","text":"Prevent all effects of opponent abilities on this Pokémon."}'::jsonb, '[{"name":"Night Shuriken","damage":"180","cost":["dark","water"]}]'::jsonb, 'grass', NULL, 0, 2750),
  ('sv-150s', 'shiny-vault', 150, 'Shiny Mewtwo', '#SV-099', 'Shiny Vault', 'shiny_vault', true, true, 240, 'psychic', '{"name":"Emerald Mind","text":"Draw until you have 6 cards in hand once per match."}'::jsonb, '[{"name":"Psystrike EX","damage":"230","cost":["psychic","psychic","normal"]}]'::jsonb, 'dark', 'fighting', 2, 3900),
  ('sv-384s', 'shiny-vault', 384, 'Shiny Mega Rayquaza', '#SV-100', 'Shiny Vault', 'secret_rare', true, true, 280, 'dragon', '{"name":"Delta Stream","text":"Eliminates all weaknesses for your Dragon & Flying team."}'::jsonb, '[{"name":"Emerald Ascent","damage":"300","cost":["fire","electric","dragon"]}]'::jsonb, NULL, NULL, 1, 5600),
  ('sv-025p', 'shiny-vault', 25, 'Golden Crown Pikachu', '#PR-025', 'Shiny Vault', 'promo', true, true, 150, 'electric', '{"name":"Champion Spark","text":"Grants +100 bonus PokéCoins on showcase flex."}'::jsonb, '[{"name":"Volt Crown","damage":"140","cost":["electric","electric"]}]'::jsonb, 'ground', NULL, 1, 2100)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  rarity = EXCLUDED.rarity,
  is_holo = EXCLUDED.is_holo,
  is_shiny = EXCLUDED.is_shiny,
  hp = EXCLUDED.hp,
  card_type = EXCLUDED.card_type,
  ability_json = EXCLUDED.ability_json,
  attacks_json = EXCLUDED.attacks_json,
  market_value = EXCLUDED.market_value;

-- ============================================================================
-- ROW LEVEL SECURITY (STRICT SERVER-AUTHORITATIVE ECONOMY)
-- ============================================================================

ALTER TABLE public.trainer_pokecoin_wallets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pokepack_definitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pokepack_cards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pokepack_openings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pokepack_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.player_card_collection ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trainer_showcase_binders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pokepack_card_listings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pokepack_achievements ENABLE ROW LEVEL SECURITY;

-- Public read of pack definitions & card catalog
DROP POLICY IF EXISTS "Public read pokepack definitions" ON public.pokepack_definitions;
CREATE POLICY "Public read pokepack definitions"
  ON public.pokepack_definitions FOR SELECT USING (true);

DROP POLICY IF EXISTS "Public read pokepack cards" ON public.pokepack_cards;
CREATE POLICY "Public read pokepack cards"
  ON public.pokepack_cards FOR SELECT USING (true);

-- Wallet: owner can read ONLY; all mutations happen inside SECURITY DEFINER RPCs
DROP POLICY IF EXISTS "Owner read pokecoin wallet" ON public.trainer_pokecoin_wallets;
CREATE POLICY "Owner read pokecoin wallet"
  ON public.trainer_pokecoin_wallets FOR SELECT
  USING (auth.uid() = user_id);

-- Pack openings & transactions: owner reads own; recent rare openings readable for live feed
DROP POLICY IF EXISTS "Authenticated read pack openings" ON public.pokepack_openings;
CREATE POLICY "Authenticated read pack openings"
  ON public.pokepack_openings FOR SELECT
  USING (auth.uid() = user_id OR highest_rarity IN ('holo_rare', 'secret_rare', 'shiny_vault', 'promo'));

DROP POLICY IF EXISTS "Owner read pokepack transactions" ON public.pokepack_transactions;
CREATE POLICY "Owner read pokepack transactions"
  ON public.pokepack_transactions FOR SELECT
  USING (auth.uid() = user_id);

-- Player card collection: owner or public binder viewers can read; NO direct client inserts/updates
DROP POLICY IF EXISTS "Read own or public binder cards" ON public.player_card_collection;
CREATE POLICY "Read own or public binder cards"
  ON public.player_card_collection FOR SELECT
  USING (
    auth.uid() = user_id
    OR EXISTS (
      SELECT 1 FROM public.trainer_showcase_binders b
      WHERE b.user_id = player_card_collection.user_id
        AND b.is_public = true
    )
  );

-- Showcase binder config: owner or public
DROP POLICY IF EXISTS "Read own or public binder config" ON public.trainer_showcase_binders;
CREATE POLICY "Read own or public binder config"
  ON public.trainer_showcase_binders FOR SELECT
  USING (auth.uid() = user_id OR is_public = true);

-- Marketplace listings: anyone can read active listings
DROP POLICY IF EXISTS "Public read card listings" ON public.pokepack_card_listings;
CREATE POLICY "Public read card listings"
  ON public.pokepack_card_listings FOR SELECT
  USING (status = 'active' OR auth.uid() = seller_id OR auth.uid() = buyer_id);

-- Achievements: owner or public binder
DROP POLICY IF EXISTS "Read own or public pokepack achievements" ON public.pokepack_achievements;
CREATE POLICY "Read own or public pokepack achievements"
  ON public.pokepack_achievements FOR SELECT
  USING (auth.uid() = user_id OR true);

-- ============================================================================
-- AUTHORITATIVE SERVER-SIDE RPC FUNCTIONS
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_or_init_pokepacks_wallet()
RETURNS public.trainer_pokecoin_wallets
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_wallet public.trainer_pokecoin_wallets;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  INSERT INTO public.trainer_pokecoin_wallets (user_id)
  VALUES (v_uid)
  ON CONFLICT (user_id) DO NOTHING;

  INSERT INTO public.trainer_showcase_binders (user_id)
  VALUES (v_uid)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT * INTO v_wallet
  FROM public.trainer_pokecoin_wallets
  WHERE user_id = v_uid;

  RETURN v_wallet;
END;
$$;

CREATE OR REPLACE FUNCTION public.open_pokepack_secure(
  p_pack_slug TEXT,
  p_payment_method TEXT DEFAULT 'coins',
  p_idempotency_key TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_pack public.pokepack_definitions;
  v_wallet public.trainer_pokecoin_wallets;
  v_idem TEXT := COALESCE(NULLIF(trim(p_idempotency_key), ''), gen_random_uuid()::TEXT);
  v_existing public.pokepack_openings;
  v_opening_id UUID;
  v_coins_spent INTEGER := 0;
  v_tickets_delta INTEGER := 0;
  v_tx_type TEXT := 'pack_purchase';
  v_slot INTEGER;
  v_roll NUMERIC;
  v_cum NUMERIC;
  v_rarity TEXT;
  v_card public.pokepack_cards;
  v_collection_id UUID;
  v_pulled_cards JSONB := '[]'::jsonb;
  v_pulled_ids JSONB := '[]'::jsonb;
  v_highest_rank INTEGER := 0;
  v_highest_rarity TEXT := 'common';
  v_rarity_rank INTEGER;
  v_featured_id UUID := NULL;
  v_total_owned INTEGER := 0;
  v_r_key TEXT;
  v_r_weight NUMERIC;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required to open packs';
  END IF;

  SELECT * INTO v_pack
  FROM public.pokepack_definitions
  WHERE slug = p_pack_slug AND is_active = true;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid or inactive booster pack: %', p_pack_slug;
  END IF;

  -- Idempotency guard against duplicate clicks / retries
  SELECT * INTO v_existing
  FROM public.pokepack_openings
  WHERE user_id = v_uid AND idempotency_key = v_idem;

  IF FOUND THEN
    SELECT * INTO v_wallet FROM public.trainer_pokecoin_wallets WHERE user_id = v_uid;
    RETURN jsonb_build_object(
      'opening_id', v_existing.id,
      'duplicate', true,
      'wallet', to_jsonb(v_wallet),
      'highest_rarity', v_existing.highest_rarity
    );
  END IF;

  -- Initialize & lock wallet row atomically
  INSERT INTO public.trainer_pokecoin_wallets (user_id)
  VALUES (v_uid)
  ON CONFLICT (user_id) DO NOTHING;

  INSERT INTO public.trainer_showcase_binders (user_id)
  VALUES (v_uid)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT * INTO v_wallet
  FROM public.trainer_pokecoin_wallets
  WHERE user_id = v_uid
  FOR UPDATE;

  IF p_payment_method = 'daily_free' THEN
    IF v_wallet.daily_free_pack_claimed_at IS NOT NULL
       AND (v_wallet.daily_free_pack_claimed_at AT TIME ZONE 'UTC')::date = (now() AT TIME ZONE 'UTC')::date THEN
      RAISE EXCEPTION 'Daily Free Pack already claimed today';
    END IF;
    v_tx_type := 'daily_free_pack';
    UPDATE public.trainer_pokecoin_wallets
    SET daily_free_pack_claimed_at = now(),
        total_packs_opened = total_packs_opened + 1,
        updated_at = now()
    WHERE user_id = v_uid
    RETURNING * INTO v_wallet;
  ELSIF p_payment_method = 'ticket' THEN
    IF v_wallet.pack_tickets < 1 THEN
      RAISE EXCEPTION 'No Pack Tickets available';
    END IF;
    v_tickets_delta := -1;
    v_tx_type := 'ticket_redeem';
    UPDATE public.trainer_pokecoin_wallets
    SET pack_tickets = pack_tickets - 1,
        total_packs_opened = total_packs_opened + 1,
        updated_at = now()
    WHERE user_id = v_uid
    RETURNING * INTO v_wallet;
  ELSE
    IF v_wallet.pokecoins < v_pack.price_coins THEN
      RAISE EXCEPTION 'Insufficient PokéCoins (need %, have %)', v_pack.price_coins, v_wallet.pokecoins;
    END IF;
    v_coins_spent := v_pack.price_coins;
    v_tx_type := 'pack_purchase';
    UPDATE public.trainer_pokecoin_wallets
    SET pokecoins = pokecoins - v_pack.price_coins,
        total_packs_opened = total_packs_opened + 1,
        updated_at = now()
    WHERE user_id = v_uid
    RETURNING * INTO v_wallet;
  END IF;

  INSERT INTO public.pokepack_openings (user_id, pack_slug, payment_method, coins_spent, idempotency_key)
  VALUES (v_uid, v_pack.slug, p_payment_method, v_coins_spent, v_idem)
  RETURNING id INTO v_opening_id;

  -- Server-side weighted card generation (5 cards per pack)
  FOR v_slot IN 1..v_pack.cards_per_pack LOOP
    v_roll := random() * 100.0;
    v_cum := 0;
    v_rarity := 'common';

    FOR v_r_key, v_r_weight IN
      SELECT key, value::numeric FROM jsonb_each_text(v_pack.rarity_weights)
    LOOP
      v_cum := v_cum + v_r_weight;
      IF v_roll <= v_cum THEN
        v_rarity := v_r_key;
        EXIT;
      END IF;
    END LOOP;

    -- Select a matching card from this pack (falling back to any card in the pack if a rarity bucket is empty)
    SELECT * INTO v_card
    FROM public.pokepack_cards
    WHERE set_slug = v_pack.slug AND rarity = v_rarity
    ORDER BY random()
    LIMIT 1;

    IF NOT FOUND THEN
      SELECT * INTO v_card
      FROM public.pokepack_cards
      WHERE set_slug = v_pack.slug
      ORDER BY random()
      LIMIT 1;
    END IF;

    INSERT INTO public.player_card_collection (user_id, card_id, pack_opening_id)
    VALUES (v_uid, v_card.id, v_opening_id)
    RETURNING id INTO v_collection_id;

    v_rarity_rank := CASE v_card.rarity
      WHEN 'common' THEN 1
      WHEN 'uncommon' THEN 2
      WHEN 'rare' THEN 3
      WHEN 'holo_rare' THEN 4
      WHEN 'promo' THEN 5
      WHEN 'shiny_vault' THEN 6
      WHEN 'secret_rare' THEN 7
      ELSE 1
    END;

    IF v_rarity_rank >= v_highest_rank THEN
      v_highest_rank := v_rarity_rank;
      v_highest_rarity := v_card.rarity;
      v_featured_id := v_collection_id;
    END IF;

    v_pulled_ids := v_pulled_ids || to_jsonb(v_card.id);
    v_pulled_cards := v_pulled_cards || jsonb_build_object(
      'collection_id', v_collection_id,
      'pulled_at', now(),
      'card', to_jsonb(v_card)
    );
  END LOOP;

  UPDATE public.pokepack_openings
  SET pulled_card_ids = v_pulled_ids,
      highest_rarity = v_highest_rarity
  WHERE id = v_opening_id;

  INSERT INTO public.pokepack_transactions (user_id, tx_type, coins_delta, tickets_delta, balance_after, reference_id, metadata)
  VALUES (v_uid, v_tx_type, -v_coins_spent, v_tickets_delta, v_wallet.pokecoins, v_opening_id::TEXT, jsonb_build_object('pack_slug', v_pack.slug, 'highest_rarity', v_highest_rarity));

  -- Auto-feature the highest pull if user has no featured card yet
  IF v_featured_id IS NOT NULL THEN
    UPDATE public.trainer_showcase_binders
    SET featured_collection_id = COALESCE(featured_collection_id, v_featured_id),
        updated_at = now()
    WHERE user_id = v_uid;
  END IF;

  -- Unlock Collection Achievements
  INSERT INTO public.pokepack_achievements (user_id, achievement_key)
  VALUES (v_uid, 'pack_pioneer')
  ON CONFLICT (user_id, achievement_key) DO NOTHING;

  IF v_highest_rarity IN ('secret_rare', 'shiny_vault') THEN
    INSERT INTO public.pokepack_achievements (user_id, achievement_key)
    VALUES (v_uid, 'secret_hunter')
    ON CONFLICT (user_id, achievement_key) DO NOTHING;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.player_card_collection c
    JOIN public.pokepack_cards k ON k.id = c.card_id
    WHERE c.user_id = v_uid AND k.id = 'lc-006s'
  ) THEN
    INSERT INTO public.pokepack_achievements (user_id, achievement_key)
    VALUES (v_uid, 'fire_starter')
    ON CONFLICT (user_id, achievement_key) DO NOTHING;
  END IF;

  SELECT COUNT(DISTINCT card_id) INTO v_total_owned
  FROM public.player_card_collection
  WHERE user_id = v_uid;

  IF v_total_owned >= 15 THEN
    INSERT INTO public.pokepack_achievements (user_id, achievement_key)
    VALUES (v_uid, 'master_collector')
    ON CONFLICT (user_id, achievement_key) DO NOTHING;
  END IF;

  RETURN jsonb_build_object(
    'opening_id', v_opening_id,
    'pack_slug', v_pack.slug,
    'highest_rarity', v_highest_rarity,
    'wallet', to_jsonb(v_wallet),
    'pulls', v_pulled_cards
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.set_showcase_binder_settings(
  p_featured_collection_id UUID DEFAULT NULL,
  p_show_on_profile BOOLEAN DEFAULT NULL,
  p_is_public BOOLEAN DEFAULT NULL
)
RETURNS public.trainer_showcase_binders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_binder public.trainer_showcase_binders;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF p_featured_collection_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.player_card_collection
      WHERE id = p_featured_collection_id AND user_id = v_uid
    ) THEN
      RAISE EXCEPTION 'Cannot feature a card you do not own';
    END IF;
  END IF;

  INSERT INTO public.trainer_showcase_binders (user_id)
  VALUES (v_uid)
  ON CONFLICT (user_id) DO NOTHING;

  UPDATE public.trainer_showcase_binders
  SET featured_collection_id = COALESCE(p_featured_collection_id, featured_collection_id),
      show_on_profile = COALESCE(p_show_on_profile, show_on_profile),
      is_public = COALESCE(p_is_public, is_public),
      updated_at = now()
  WHERE user_id = v_uid
  RETURNING * INTO v_binder;

  RETURN v_binder;
END;
$$;

CREATE OR REPLACE FUNCTION public.list_pokepack_card_market(
  p_collection_id UUID,
  p_listing_type TEXT,
  p_asking_price INTEGER
)
RETURNS public.pokepack_card_listings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_owned public.player_card_collection;
  v_listing public.pokepack_card_listings;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF p_listing_type NOT IN ('auction', 'trade') THEN
    RAISE EXCEPTION 'Invalid listing type';
  END IF;

  SELECT * INTO v_owned
  FROM public.player_card_collection
  WHERE id = p_collection_id AND user_id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Card not found in your collection';
  END IF;

  IF v_owned.is_listed THEN
    RAISE EXCEPTION 'Card is already listed on the marketplace';
  END IF;

  INSERT INTO public.pokepack_card_listings (collection_id, card_id, seller_id, listing_type, asking_price)
  VALUES (v_owned.id, v_owned.card_id, v_uid, p_listing_type, GREATEST(10, p_asking_price))
  RETURNING * INTO v_listing;

  UPDATE public.player_card_collection
  SET is_listed = true, listing_type = p_listing_type
  WHERE id = v_owned.id;

  RETURN v_listing;
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_pokepack_card_listing(p_listing_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_listing public.pokepack_card_listings;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_listing
  FROM public.pokepack_card_listings
  WHERE id = p_listing_id AND seller_id = v_uid AND status = 'active'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Active listing not found';
  END IF;

  UPDATE public.pokepack_card_listings
  SET status = 'cancelled', updated_at = now()
  WHERE id = v_listing.id;

  UPDATE public.player_card_collection
  SET is_listed = false, listing_type = NULL
  WHERE id = v_listing.collection_id;

  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.purchase_pokepack_card_listing(p_listing_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_listing public.pokepack_card_listings;
  v_buyer_wallet public.trainer_pokecoin_wallets;
  v_seller_wallet public.trainer_pokecoin_wallets;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_listing
  FROM public.pokepack_card_listings
  WHERE id = p_listing_id AND status = 'active'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Listing is no longer available';
  END IF;

  IF v_listing.seller_id = v_uid THEN
    RAISE EXCEPTION 'You cannot purchase your own card listing';
  END IF;

  INSERT INTO public.trainer_pokecoin_wallets (user_id) VALUES (v_uid) ON CONFLICT DO NOTHING;
  INSERT INTO public.trainer_pokecoin_wallets (user_id) VALUES (v_listing.seller_id) ON CONFLICT DO NOTHING;

  SELECT * INTO v_buyer_wallet FROM public.trainer_pokecoin_wallets WHERE user_id = v_uid FOR UPDATE;
  IF v_buyer_wallet.pokecoins < v_listing.asking_price THEN
    RAISE EXCEPTION 'Insufficient PokéCoins to complete this trade/auction';
  END IF;

  UPDATE public.trainer_pokecoin_wallets
  SET pokecoins = pokecoins - v_listing.asking_price, updated_at = now()
  WHERE user_id = v_uid
  RETURNING * INTO v_buyer_wallet;

  UPDATE public.trainer_pokecoin_wallets
  SET pokecoins = pokecoins + v_listing.asking_price, updated_at = now()
  WHERE user_id = v_listing.seller_id
  RETURNING * INTO v_seller_wallet;

  UPDATE public.player_card_collection
  SET user_id = v_uid, is_listed = false, listing_type = NULL, pulled_at = now()
  WHERE id = v_listing.collection_id;

  UPDATE public.pokepack_card_listings
  SET status = 'sold', buyer_id = v_uid, updated_at = now()
  WHERE id = v_listing.id;

  INSERT INTO public.pokepack_transactions (user_id, tx_type, coins_delta, balance_after, reference_id)
  VALUES
    (v_uid, 'market_purchase', -v_listing.asking_price, v_buyer_wallet.pokecoins, v_listing.id::TEXT),
    (v_listing.seller_id, 'market_sale', v_listing.asking_price, v_seller_wallet.pokecoins, v_listing.id::TEXT);

  RETURN jsonb_build_object('ok', true, 'buyer_balance', v_buyer_wallet.pokecoins);
END;
$$;

REVOKE ALL ON FUNCTION public.get_or_init_pokepacks_wallet() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_or_init_pokepacks_wallet() TO authenticated;

REVOKE ALL ON FUNCTION public.open_pokepack_secure(TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.open_pokepack_secure(TEXT, TEXT, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.set_showcase_binder_settings(UUID, BOOLEAN, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_showcase_binder_settings(UUID, BOOLEAN, BOOLEAN) TO authenticated;

REVOKE ALL ON FUNCTION public.list_pokepack_card_market(UUID, TEXT, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_pokepack_card_market(UUID, TEXT, INTEGER) TO authenticated;

REVOKE ALL ON FUNCTION public.cancel_pokepack_card_listing(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cancel_pokepack_card_listing(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.purchase_pokepack_card_listing(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.purchase_pokepack_card_listing(UUID) TO authenticated;
