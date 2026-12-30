-- =============================================================================
-- Pokémon Draft Arena — Phase 1 Database Foundation
-- Normalized PostgreSQL Schema with RLS for Public Catalogue Read Access
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Shared updated_at trigger helper
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- -----------------------------------------------------------------------------
-- 1. pokemon_species (National Pokédex Species)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.pokemon_species (
  id INTEGER PRIMARY KEY, -- PokéAPI pokemon-species ID / National Dex #
  name TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  genus TEXT,
  generation_id INTEGER NOT NULL CHECK (generation_id >= 1),
  generation_name TEXT NOT NULL,
  is_legendary BOOLEAN NOT NULL DEFAULT FALSE,
  is_mythical BOOLEAN NOT NULL DEFAULT FALSE,
  is_baby BOOLEAN NOT NULL DEFAULT FALSE,
  evolution_chain_id INTEGER,
  evolves_from_species_id INTEGER REFERENCES public.pokemon_species(id) ON DELETE SET NULL DEFERRABLE INITIALLY DEFERRED,
  previous_evolution JSONB,
  next_evolutions JSONB NOT NULL DEFAULT '[]'::jsonb,
  evolution_chain JSONB,
  flavor_text TEXT,
  color TEXT,
  habitat TEXT,
  capture_rate INTEGER,
  base_happiness INTEGER,
  growth_rate TEXT,
  egg_groups TEXT[] NOT NULL DEFAULT '{}'::text[],
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pokemon_species_generation ON public.pokemon_species(generation_id);
CREATE INDEX IF NOT EXISTS idx_pokemon_species_legendary ON public.pokemon_species(is_legendary) WHERE is_legendary = TRUE;
CREATE INDEX IF NOT EXISTS idx_pokemon_species_mythical ON public.pokemon_species(is_mythical) WHERE is_mythical = TRUE;
CREATE INDEX IF NOT EXISTS idx_pokemon_species_evo_chain ON public.pokemon_species(evolution_chain_id);
CREATE INDEX IF NOT EXISTS idx_pokemon_species_evolves_from ON public.pokemon_species(evolves_from_species_id);

DROP TRIGGER IF EXISTS trg_pokemon_species_updated_at ON public.pokemon_species;
CREATE TRIGGER trg_pokemon_species_updated_at
  BEFORE UPDATE ON public.pokemon_species
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 2. pokemon (Battle Varieties: Default, Mega, Regional, Gmax, Battle-only, Alternate)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.pokemon (
  id INTEGER PRIMARY KEY, -- PokéAPI pokemon variety ID
  species_id INTEGER NOT NULL REFERENCES public.pokemon_species(id) ON DELETE CASCADE,
  name TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  form_name TEXT,
  form_classification TEXT NOT NULL DEFAULT 'default'
    CHECK (form_classification IN ('default', 'mega', 'gmax', 'regional', 'battle-only', 'alternate')),
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  height INTEGER NOT NULL CHECK (height >= 0), -- decimetres
  weight INTEGER NOT NULL CHECK (weight >= 0), -- hectograms
  base_experience INTEGER,
  sort_order INTEGER,
  primary_type TEXT NOT NULL,
  secondary_type TEXT,
  base_stat_total INTEGER NOT NULL DEFAULT 0,
  has_cosmetic_forms BOOLEAN NOT NULL DEFAULT FALSE,
  official_artwork_url TEXT,
  official_artwork_shiny_url TEXT,
  is_artwork_fallback BOOLEAN NOT NULL DEFAULT FALSE,
  has_official_artwork BOOLEAN NOT NULL DEFAULT FALSE,
  front_default_sprite TEXT,
  front_shiny_sprite TEXT,
  back_default_sprite TEXT,
  back_shiny_sprite TEXT,
  cries_latest TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pokemon_species_id ON public.pokemon(species_id);
CREATE INDEX IF NOT EXISTS idx_pokemon_primary_type ON public.pokemon(primary_type);
CREATE INDEX IF NOT EXISTS idx_pokemon_secondary_type ON public.pokemon(secondary_type);
CREATE INDEX IF NOT EXISTS idx_pokemon_form_classification ON public.pokemon(form_classification);
CREATE INDEX IF NOT EXISTS idx_pokemon_bst ON public.pokemon(base_stat_total DESC);
CREATE INDEX IF NOT EXISTS idx_pokemon_is_default ON public.pokemon(is_default);
CREATE INDEX IF NOT EXISTS idx_pokemon_has_cosmetic ON public.pokemon(has_cosmetic_forms) WHERE has_cosmetic_forms = TRUE;
CREATE INDEX IF NOT EXISTS idx_pokemon_display_name_trgm ON public.pokemon USING gin (display_name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_pokemon_name_trgm ON public.pokemon USING gin (name gin_trgm_ops);

DROP TRIGGER IF EXISTS trg_pokemon_updated_at ON public.pokemon;
CREATE TRIGGER trg_pokemon_updated_at
  BEFORE UPDATE ON public.pokemon
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 3. pokemon_forms (All Forms including Cosmetic Forms linked to a Variety)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.pokemon_forms (
  id INTEGER PRIMARY KEY, -- PokéAPI pokemon-form ID
  pokemon_id INTEGER NOT NULL REFERENCES public.pokemon(id) ON DELETE CASCADE,
  name TEXT NOT NULL UNIQUE,
  form_name TEXT,
  display_name TEXT NOT NULL,
  form_classification TEXT NOT NULL DEFAULT 'default'
    CHECK (form_classification IN ('default', 'mega', 'gmax', 'regional', 'battle-only', 'cosmetic', 'alternate')),
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  is_battle_only BOOLEAN NOT NULL DEFAULT FALSE,
  is_mega BOOLEAN NOT NULL DEFAULT FALSE,
  form_order INTEGER,
  sort_order INTEGER,
  version_group TEXT,
  official_artwork_url TEXT,
  official_artwork_shiny_url TEXT,
  front_default_sprite TEXT,
  front_shiny_sprite TEXT,
  back_default_sprite TEXT,
  back_shiny_sprite TEXT,
  types TEXT[] NOT NULL DEFAULT '{}'::text[],
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pokemon_forms_pokemon_id ON public.pokemon_forms(pokemon_id);
CREATE INDEX IF NOT EXISTS idx_pokemon_forms_classification ON public.pokemon_forms(form_classification);
CREATE INDEX IF NOT EXISTS idx_pokemon_forms_is_mega ON public.pokemon_forms(is_mega) WHERE is_mega = TRUE;
CREATE INDEX IF NOT EXISTS idx_pokemon_forms_is_battle_only ON public.pokemon_forms(is_battle_only) WHERE is_battle_only = TRUE;

DROP TRIGGER IF EXISTS trg_pokemon_forms_updated_at ON public.pokemon_forms;
CREATE TRIGGER trg_pokemon_forms_updated_at
  BEFORE UPDATE ON public.pokemon_forms
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 4. pokemon_types (Normalized Type Slots per Variety)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.pokemon_types (
  pokemon_id INTEGER NOT NULL REFERENCES public.pokemon(id) ON DELETE CASCADE,
  slot SMALLINT NOT NULL CHECK (slot IN (1, 2)),
  type_name TEXT NOT NULL,
  PRIMARY KEY (pokemon_id, slot)
);

CREATE INDEX IF NOT EXISTS idx_pokemon_types_type_name ON public.pokemon_types(type_name);

-- -----------------------------------------------------------------------------
-- 5. pokemon_stats (Base Battle Statistics per Variety)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.pokemon_stats (
  pokemon_id INTEGER PRIMARY KEY REFERENCES public.pokemon(id) ON DELETE CASCADE,
  hp INTEGER NOT NULL CHECK (hp >= 0),
  attack INTEGER NOT NULL CHECK (attack >= 0),
  defense INTEGER NOT NULL CHECK (defense >= 0),
  special_attack INTEGER NOT NULL CHECK (special_attack >= 0),
  special_defense INTEGER NOT NULL CHECK (special_defense >= 0),
  speed INTEGER NOT NULL CHECK (speed >= 0),
  base_stat_total INTEGER GENERATED ALWAYS AS (hp + attack + defense + special_attack + special_defense + speed) STORED
);

CREATE INDEX IF NOT EXISTS idx_pokemon_stats_bst ON public.pokemon_stats(base_stat_total DESC);

-- -----------------------------------------------------------------------------
-- 6. abilities (Shared Ability Reference)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.abilities (
  id INTEGER PRIMARY KEY, -- PokéAPI ability ID
  name TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  generation_id INTEGER,
  is_main_series BOOLEAN NOT NULL DEFAULT TRUE,
  short_effect TEXT,
  effect TEXT,
  flavor_text TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_abilities_name ON public.abilities(name);

DROP TRIGGER IF EXISTS trg_abilities_updated_at ON public.abilities;
CREATE TRIGGER trg_abilities_updated_at
  BEFORE UPDATE ON public.abilities
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 7. pokemon_abilities (Variety <-> Ability Mapping)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.pokemon_abilities (
  pokemon_id INTEGER NOT NULL REFERENCES public.pokemon(id) ON DELETE CASCADE,
  ability_id INTEGER NOT NULL REFERENCES public.abilities(id) ON DELETE CASCADE,
  slot SMALLINT NOT NULL CHECK (slot >= 1),
  is_hidden BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (pokemon_id, slot)
);

CREATE INDEX IF NOT EXISTS idx_pokemon_abilities_ability_id ON public.pokemon_abilities(ability_id);
CREATE INDEX IF NOT EXISTS idx_pokemon_abilities_hidden ON public.pokemon_abilities(is_hidden);

-- -----------------------------------------------------------------------------
-- 8. moves (Shared Move Reference)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.moves (
  id INTEGER PRIMARY KEY, -- PokéAPI move ID
  name TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  type_name TEXT NOT NULL,
  damage_class TEXT NOT NULL CHECK (damage_class IN ('physical', 'special', 'status')),
  power INTEGER,
  accuracy INTEGER,
  pp INTEGER,
  priority SMALLINT NOT NULL DEFAULT 0,
  effect_chance INTEGER,
  short_effect TEXT,
  effect TEXT,
  flavor_text TEXT,
  generation_id INTEGER,
  target TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_moves_type_name ON public.moves(type_name);
CREATE INDEX IF NOT EXISTS idx_moves_damage_class ON public.moves(damage_class);
CREATE INDEX IF NOT EXISTS idx_moves_power ON public.moves(power DESC NULLS LAST);

DROP TRIGGER IF EXISTS trg_moves_updated_at ON public.moves;
CREATE TRIGGER trg_moves_updated_at
  BEFORE UPDATE ON public.moves
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 9. pokemon_moves (Variety <-> Move Mapping, compacted across version groups)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.pokemon_moves (
  pokemon_id INTEGER NOT NULL REFERENCES public.pokemon(id) ON DELETE CASCADE,
  move_id INTEGER NOT NULL REFERENCES public.moves(id) ON DELETE CASCADE,
  primary_learn_method TEXT NOT NULL,
  learn_methods TEXT[] NOT NULL DEFAULT '{}'::text[],
  level_learned_at INTEGER NOT NULL DEFAULT 0,
  version_groups TEXT[] NOT NULL DEFAULT '{}'::text[],
  PRIMARY KEY (pokemon_id, move_id)
);

CREATE INDEX IF NOT EXISTS idx_pokemon_moves_move_id ON public.pokemon_moves(move_id);
CREATE INDEX IF NOT EXISTS idx_pokemon_moves_method ON public.pokemon_moves(primary_learn_method);

-- -----------------------------------------------------------------------------
-- 10. type_effectiveness (PokéAPI Type Damage Relations Matrix)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.type_effectiveness (
  attacking_type TEXT NOT NULL,
  defending_type TEXT NOT NULL,
  multiplier NUMERIC(4, 2) NOT NULL CHECK (multiplier IN (0, 0.5, 1, 2)),
  type_id INTEGER,
  PRIMARY KEY (attacking_type, defending_type)
);

CREATE INDEX IF NOT EXISTS idx_type_effectiveness_defending ON public.type_effectiveness(defending_type);

-- =============================================================================
-- Row Level Security (Read-only public access for Pokémon catalogue)
-- =============================================================================
ALTER TABLE public.pokemon_species ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pokemon ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pokemon_forms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pokemon_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pokemon_stats ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.abilities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pokemon_abilities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.moves ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pokemon_moves ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.type_effectiveness ENABLE ROW LEVEL SECURITY;

GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT ON public.pokemon_species,
  public.pokemon,
  public.pokemon_forms,
  public.pokemon_types,
  public.pokemon_stats,
  public.abilities,
  public.pokemon_abilities,
  public.moves,
  public.pokemon_moves,
  public.type_effectiveness
TO anon, authenticated;

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'pokemon_species',
    'pokemon',
    'pokemon_forms',
    'pokemon_types',
    'pokemon_stats',
    'abilities',
    'pokemon_abilities',
    'moves',
    'pokemon_moves',
    'type_effectiveness'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS "Public read access" ON public.%I;', tbl);
    EXECUTE format(
      'CREATE POLICY "Public read access" ON public.%I FOR SELECT TO anon, authenticated USING (true);',
      tbl
    );
  END LOOP;
END;
$$;
