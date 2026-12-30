-- =============================================================================
-- Pokémon Draft Arena — Phase 2 Database Optimization & Catalogue View
-- Preserves all Phase 1 tables; adds stat sorting indexes and a read-only view
-- for single-query sorting/filtering across pokemon, species, and stats.
-- =============================================================================

-- Indexes on pokemon_stats for fast individual stat sorting
CREATE INDEX IF NOT EXISTS idx_pokemon_stats_hp ON public.pokemon_stats(hp DESC);
CREATE INDEX IF NOT EXISTS idx_pokemon_stats_attack ON public.pokemon_stats(attack DESC);
CREATE INDEX IF NOT EXISTS idx_pokemon_stats_defense ON public.pokemon_stats(defense DESC);
CREATE INDEX IF NOT EXISTS idx_pokemon_stats_spa ON public.pokemon_stats(special_attack DESC);
CREATE INDEX IF NOT EXISTS idx_pokemon_stats_spd ON public.pokemon_stats(special_defense DESC);
CREATE INDEX IF NOT EXISTS idx_pokemon_stats_speed ON public.pokemon_stats(speed DESC);

-- Composite index for primary/secondary type filtering
CREATE INDEX IF NOT EXISTS idx_pokemon_primary_secondary_type
  ON public.pokemon(primary_type, secondary_type);

-- Unified read-only view for paginated catalogue search, filtering, and stat sorting
CREATE OR REPLACE VIEW public.pokemon_catalogue_view
WITH (security_invoker = true) AS
SELECT
  p.id,
  p.species_id,
  p.name,
  p.display_name,
  p.form_name,
  p.form_classification,
  p.is_default,
  p.height,
  p.weight,
  p.primary_type,
  p.secondary_type,
  p.base_stat_total,
  p.has_cosmetic_forms,
  p.official_artwork_url,
  p.official_artwork_shiny_url,
  p.is_artwork_fallback,
  p.has_official_artwork,
  p.front_default_sprite,
  p.front_shiny_sprite,
  s.name AS species_name,
  s.display_name AS species_display_name,
  s.genus,
  s.generation_id,
  s.generation_name,
  s.is_legendary,
  s.is_mythical,
  s.is_baby,
  st.hp,
  st.attack,
  st.defense,
  st.special_attack,
  st.special_defense,
  st.speed
FROM public.pokemon p
INNER JOIN public.pokemon_species s ON s.id = p.species_id
LEFT JOIN public.pokemon_stats st ON st.pokemon_id = p.id;

GRANT SELECT ON public.pokemon_catalogue_view TO anon, authenticated;
