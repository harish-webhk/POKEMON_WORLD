-- =============================================================================
-- Pokémon Draft Arena — Migration 029:
-- 100-Level Pokémon Collection Roadmap, 24 Milestone Progression,
-- Server-Side Secret Mystery Reward Vault & Secure Reveal RPCs
-- Preserves all user data and builds sequentially on Migration 028.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Safely widen collection & milestone constraints without dropping user data
-- -----------------------------------------------------------------------------
DO $$
DECLARE
  v_cname TEXT;
BEGIN
  SELECT conname INTO v_cname
  FROM pg_constraint
  WHERE conrelid = 'public.trainer_pokemon_collection'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(oid) LIKE '%unlock_source%';
  IF v_cname IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.trainer_pokemon_collection DROP CONSTRAINT %I', v_cname);
  END IF;

  SELECT conname INTO v_cname
  FROM pg_constraint
  WHERE conrelid = 'public.trainer_milestone_rewards'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(oid) LIKE '%milestone_level%';
  IF v_cname IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.trainer_milestone_rewards DROP CONSTRAINT %I', v_cname);
  END IF;
END
$$;

ALTER TABLE public.trainer_pokemon_collection
  ADD CONSTRAINT trainer_pokemon_collection_unlock_source_check
  CHECK (unlock_source IN (
    'starter',
    'milestone',
    'evolution',
    'collection_roadmap',
    'mystery_reward',
    'level_100',
    'guest_migration'
  ));

ALTER TABLE public.trainer_milestone_rewards
  ADD CONSTRAINT trainer_milestone_rewards_milestone_level_check
  CHECK (milestone_level BETWEEN 1 AND 100);

-- Prevent premature Arceus spoiler on Level 100 achievement description
UPDATE public.achievement_definitions
SET description = 'Reach Trainer Level 100 and unlock the Ultimate Mystery Reward.'
WHERE id = 'level_100_master';

-- -----------------------------------------------------------------------------
-- 2. Public Collection Reward Catalog (Mystery rows strictly masked: pokemon_id = NULL)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.collection_reward_catalog (
  reward_id TEXT PRIMARY KEY,
  required_level INTEGER NOT NULL CHECK (required_level BETWEEN 1 AND 100),
  pokemon_id INTEGER REFERENCES public.pokemon(id) ON DELETE SET NULL,
  reward_category TEXT NOT NULL,
  rarity_tier TEXT NOT NULL DEFAULT 'basic',
  is_mystery BOOLEAN NOT NULL DEFAULT FALSE,
  is_ultimate_mystery BOOLEAN NOT NULL DEFAULT FALSE,
  mystery_label TEXT,
  mystery_subtitle TEXT,
  sort_order INTEGER NOT NULL DEFAULT 100,
  CONSTRAINT chk_mystery_masked_pokemon CHECK (
    (is_mystery = FALSE AND pokemon_id IS NOT NULL)
    OR (is_mystery = TRUE AND pokemon_id IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_collection_reward_catalog_level
  ON public.collection_reward_catalog (required_level ASC, sort_order ASC);

ALTER TABLE public.collection_reward_catalog ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "collection_reward_catalog_public_read" ON public.collection_reward_catalog;
CREATE POLICY "collection_reward_catalog_public_read"
  ON public.collection_reward_catalog FOR SELECT TO anon, authenticated USING (true);

GRANT SELECT ON public.collection_reward_catalog TO anon, authenticated;

-- -----------------------------------------------------------------------------
-- 3. Server-Only Secret Mystery Reward Vault (Zero client SELECT access)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.secret_milestone_vault (
  milestone_level INTEGER PRIMARY KEY CHECK (milestone_level IN (25, 35, 75, 80, 90, 100)),
  reward_id TEXT NOT NULL UNIQUE REFERENCES public.collection_reward_catalog(reward_id) ON DELETE CASCADE,
  secret_pokemon_id INTEGER NOT NULL REFERENCES public.pokemon(id),
  rarity_tier TEXT NOT NULL,
  category_label TEXT NOT NULL,
  title_tag TEXT NOT NULL
);

ALTER TABLE public.secret_milestone_vault ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "secret_milestone_vault_deny_all" ON public.secret_milestone_vault;
CREATE POLICY "secret_milestone_vault_deny_all"
  ON public.secret_milestone_vault FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);

REVOKE ALL ON public.secret_milestone_vault FROM PUBLIC, anon, authenticated;

-- Seed non-mystery curated progression roadmap (Lv.2..95) + masked mystery slots (Lv.25, 35, 75, 80, 90, 100)
INSERT INTO public.collection_reward_catalog (
  reward_id, required_level, pokemon_id, reward_category, rarity_tier,
  is_mystery, is_ultimate_mystery, mystery_label, mystery_subtitle, sort_order
)
SELECT
  v.reward_id,
  v.required_level,
  CASE WHEN v.is_mystery THEN NULL
       WHEN EXISTS (SELECT 1 FROM public.pokemon p WHERE p.id = v.pid) THEN v.pid
       ELSE NULL
  END,
  v.reward_category,
  v.rarity_tier,
  v.is_mystery,
  v.is_ultimate_mystery,
  v.mystery_label,
  v.mystery_subtitle,
  v.sort_order
FROM (VALUES
  ('col_02_eevee', 2, 133, 'Basic Partner', 'basic', FALSE, FALSE, NULL, NULL, 20),
  ('col_03_vaporeon', 3, 134, 'Eeveelution', 'evolution', FALSE, FALSE, NULL, NULL, 30),
  ('col_05_jolteon', 5, 135, 'Eeveelution', 'evolution', FALSE, FALSE, NULL, NULL, 50),
  ('col_07_flareon', 7, 136, 'Eeveelution', 'evolution', FALSE, FALSE, NULL, NULL, 70),
  ('col_10_raichu', 10, 26, 'Evolved Partner', 'evolved', FALSE, FALSE, NULL, NULL, 100),
  ('col_12_gengar', 12, 94, 'Evolved Ace', 'evolved', FALSE, FALSE, NULL, NULL, 120),
  ('col_15_lucario', 15, 448, 'Aura Guardian', 'evolved', FALSE, FALSE, NULL, NULL, 150),
  ('col_17_arcanine', 17, 59, 'Evolved Guardian', 'evolved', FALSE, FALSE, NULL, NULL, 170),
  ('col_18_scizor', 18, 212, 'Tactical Steel', 'evolved', FALSE, FALSE, NULL, NULL, 180),
  ('col_20_gyarados', 20, 130, 'Atrocious Evolution', 'powerful', FALSE, FALSE, NULL, NULL, 200),
  ('col_22_aegislash', 22, 681, 'Royal Blade', 'powerful', FALSE, FALSE, NULL, NULL, 220),
  ('col_24_zoroark', 24, 571, 'Illusion Master', 'powerful', FALSE, FALSE, NULL, NULL, 240),
  ('ms_25_mystery', 25, NULL::INTEGER, 'Mystery Discovery', 'mystery', TRUE, FALSE, 'MYSTERY POKÉMON', '???', 250),
  ('col_27_greninja', 27, 658, 'Shadow Shinobi', 'powerful', FALSE, FALSE, NULL, NULL, 270),
  ('col_28_haxorus', 28, 612, 'Axe Jaw Dragon', 'powerful', FALSE, FALSE, NULL, NULL, 280),
  ('col_30_volcarona', 30, 637, 'Sun Flame', 'powerful', FALSE, FALSE, NULL, NULL, 300),
  ('col_33_dragonite', 33, 149, 'Pseudo-Legendary', 'pseudo_legendary', FALSE, FALSE, NULL, NULL, 330),
  ('ms_35_mystery', 35, NULL::INTEGER, 'Mystery Discovery', 'mystery', TRUE, FALSE, 'MYSTERY POKÉMON', '???', 350),
  ('col_37_tyranitar', 37, 248, 'Pseudo-Legendary', 'pseudo_legendary', FALSE, FALSE, NULL, NULL, 370),
  ('col_39_salamence', 39, 373, 'Pseudo-Legendary', 'pseudo_legendary', FALSE, FALSE, NULL, NULL, 390),
  ('col_40_metagross', 40, 376, 'Pseudo-Legendary', 'pseudo_legendary', FALSE, FALSE, NULL, NULL, 400),
  ('col_42_hydreigon', 42, 635, 'Pseudo-Legendary', 'pseudo_legendary', FALSE, FALSE, NULL, NULL, 420),
  ('col_44_goodra', 44, 706, 'Pseudo-Legendary', 'pseudo_legendary', FALSE, FALSE, NULL, NULL, 440),
  ('col_45_kommo_o', 45, 784, 'Pseudo-Legendary', 'pseudo_legendary', FALSE, FALSE, NULL, NULL, 450),
  ('col_47_dragapult', 47, 887, 'Pseudo-Legendary', 'pseudo_legendary', FALSE, FALSE, NULL, NULL, 470),
  ('col_50_mega_charizard_x', 50, 10034, 'Mega Evolution', 'mega_evolution', FALSE, FALSE, NULL, NULL, 500),
  ('col_52_mega_gyarados', 52, 10041, 'Mega Evolution', 'mega_evolution', FALSE, FALSE, NULL, NULL, 520),
  ('col_54_mega_lucario', 54, 10059, 'Mega Evolution', 'mega_evolution', FALSE, FALSE, NULL, NULL, 540),
  ('col_55_mega_charizard_y', 55, 10035, 'Mega Evolution', 'mega_evolution', FALSE, FALSE, NULL, NULL, 550),
  ('col_57_mega_garchomp', 57, 10058, 'Mega Evolution', 'mega_evolution', FALSE, FALSE, NULL, NULL, 570),
  ('col_58_mega_tyranitar', 58, 10049, 'Mega Evolution', 'mega_evolution', FALSE, FALSE, NULL, NULL, 580),
  ('col_59_mega_metagross', 59, 10076, 'Mega Evolution', 'mega_evolution', FALSE, FALSE, NULL, NULL, 590),
  ('col_60_mega_salamence', 60, 10089, 'Mega Evolution', 'mega_evolution', FALSE, FALSE, NULL, NULL, 600),
  ('col_61_zygarde_10', 61, 10181, 'Legendary Forme', 'special_form', FALSE, FALSE, NULL, NULL, 610),
  ('col_62_diancie', 62, 719, 'Mythical Jewel', 'mythical', FALSE, FALSE, NULL, NULL, 620),
  ('col_64_necrozma', 64, 800, 'Prism Legendary', 'legendary', FALSE, FALSE, NULL, NULL, 640),
  ('col_65_lugia', 65, 249, 'Tower Guardian', 'legendary', FALSE, FALSE, NULL, NULL, 650),
  ('col_66_ho_oh', 66, 250, 'Rainbow Guardian', 'legendary', FALSE, FALSE, NULL, NULL, 660),
  ('col_67_reshiram', 67, 643, 'Vast White', 'legendary', FALSE, FALSE, NULL, NULL, 670),
  ('col_68_zekrom', 68, 644, 'Deep Black', 'legendary', FALSE, FALSE, NULL, NULL, 680),
  ('col_69_kyurem', 69, 646, 'Boundary Dragon', 'legendary', FALSE, FALSE, NULL, NULL, 690),
  ('col_70_xerneas', 70, 716, 'Life Legendary', 'legendary', FALSE, FALSE, NULL, NULL, 700),
  ('col_71_yveltal', 71, 717, 'Destruction Legendary', 'legendary', FALSE, FALSE, NULL, NULL, 710),
  ('col_72_zygarde_50', 72, 718, 'Order Legendary', 'legendary', FALSE, FALSE, NULL, NULL, 720),
  ('col_73_solgaleo', 73, 791, 'Sun Emissary', 'legendary', FALSE, FALSE, NULL, NULL, 730),
  ('col_74_lunala', 74, 792, 'Moon Emissary', 'legendary', FALSE, FALSE, NULL, NULL, 740),
  ('ms_75_mystery', 75, NULL::INTEGER, 'Mystery Legendary Form', 'mystery', TRUE, FALSE, 'MYSTERY POKÉMON', '???', 750),
  ('col_76_dialga', 76, 483, 'Temporal Sovereign', 'elite_legendary', FALSE, FALSE, NULL, NULL, 760),
  ('col_77_palkia', 77, 484, 'Spatial Sovereign', 'elite_legendary', FALSE, FALSE, NULL, NULL, 770),
  ('col_78_giratina', 78, 487, 'Renegade Sovereign', 'elite_legendary', FALSE, FALSE, NULL, NULL, 780),
  ('col_79_kyogre', 79, 382, 'Sea Basin', 'elite_legendary', FALSE, FALSE, NULL, NULL, 790),
  ('ms_80_mystery', 80, NULL::INTEGER, 'Elite Mystery Anomaly', 'mystery', TRUE, FALSE, 'MYSTERY POKÉMON', '???', 800),
  ('col_82_groudon', 82, 383, 'Continent Titan', 'elite_legendary', FALSE, FALSE, NULL, NULL, 820),
  ('col_84_primal_groudon', 84, 10078, 'Primal Reversion', 'ultimate_form', FALSE, FALSE, NULL, NULL, 840),
  ('col_85_rayquaza', 85, 384, 'Sky High Sovereign', 'elite_legendary', FALSE, FALSE, NULL, NULL, 850),
  ('col_86_origin_giratina', 86, 10007, 'Distortion Forme', 'ultimate_form', FALSE, FALSE, NULL, NULL, 860),
  ('col_87_black_kyurem', 87, 10022, 'Overdrive Fusion', 'ultimate_form', FALSE, FALSE, NULL, NULL, 870),
  ('col_88_white_kyurem', 88, 10023, 'Overdrive Fusion', 'ultimate_form', FALSE, FALSE, NULL, NULL, 880),
  ('col_89_mewtwo', 89, 150, 'Genetic Sovereign', 'elite_legendary', FALSE, FALSE, NULL, NULL, 890),
  ('ms_90_mystery', 90, NULL::INTEGER, 'Apex Mystery Legend', 'mystery', TRUE, FALSE, 'MYSTERY POKÉMON', '???', 900),
  ('col_91_dusk_necrozma', 91, 10155, 'Solar Fusion', 'ultimate_form', FALSE, FALSE, NULL, NULL, 910),
  ('col_92_dawn_necrozma', 92, 10156, 'Lunar Fusion', 'ultimate_form', FALSE, FALSE, NULL, NULL, 920),
  ('col_93_complete_zygarde', 93, 10120, 'Complete Forme', 'ultimate_form', FALSE, FALSE, NULL, NULL, 930),
  ('col_94_crowned_zacian', 94, 10188, 'Crowned Sword', 'ultimate_form', FALSE, FALSE, NULL, NULL, 940),
  ('col_95_ultra_necrozma', 95, 10157, 'Blinding One', 'ultimate_form', FALSE, FALSE, NULL, NULL, 950),
  ('ms_100_ultimate', 100, NULL::INTEGER, 'Ultimate Final Reward', 'mystery', TRUE, TRUE, 'ULTIMATE MYSTERY REWARD', 'THE FINAL DISCOVERY AWAITS', 1000)
) AS v(
  reward_id, required_level, pid, reward_category, rarity_tier,
  is_mystery, is_ultimate_mystery, mystery_label, mystery_subtitle, sort_order
)
WHERE v.is_mystery = TRUE
   OR EXISTS (SELECT 1 FROM public.pokemon p WHERE p.id = v.pid)
ON CONFLICT (reward_id) DO UPDATE SET
  required_level = EXCLUDED.required_level,
  pokemon_id = EXCLUDED.pokemon_id,
  reward_category = EXCLUDED.reward_category,
  rarity_tier = EXCLUDED.rarity_tier,
  is_mystery = EXCLUDED.is_mystery,
  is_ultimate_mystery = EXCLUDED.is_ultimate_mystery,
  mystery_label = EXCLUDED.mystery_label,
  mystery_subtitle = EXCLUDED.mystery_subtitle,
  sort_order = EXCLUDED.sort_order;

-- Populate locked server-side Secret Vault (Levels 25, 35, 75, 80, 90, 100)
INSERT INTO public.secret_milestone_vault (
  milestone_level, reward_id, secret_pokemon_id, rarity_tier, category_label, title_tag
)
SELECT v.ms_lvl, v.rid, v.pid, v.rtier, v.cat, v.ttag
FROM (VALUES
  (25, 'ms_25_mystery', 10117, 'special_form', 'Special Form Mystery', 'BOND PHENOMENON'),
  (35, 'ms_35_mystery', 445, 'pseudo_legendary', 'Pseudo-Legendary Mystery', 'MACH DRAGON APEX'),
  (75, 'ms_75_mystery', 10075, 'mega_mythical', 'Mythical Mega Mystery', 'ROYAL DIAMOND PRINCESS'),
  (80, 'ms_80_mystery', 10077, 'ultimate_form', 'Primal Reversion Mystery', 'PRIMORDIAL SEA TITAN'),
  (90, 'ms_90_mystery', 10079, 'ultimate_form', 'Apex Mega Mystery', 'EMPEROR OF THE SKY'),
  (100, 'ms_100_ultimate', 493, 'ultimate_deity', 'Ultimate Reward', 'THE ULTIMATE POKÉMON')
) AS v(ms_lvl, rid, pid, rtier, cat, ttag)
WHERE EXISTS (SELECT 1 FROM public.pokemon p WHERE p.id = v.pid)
ON CONFLICT (milestone_level) DO UPDATE SET
  reward_id = EXCLUDED.reward_id,
  secret_pokemon_id = EXCLUDED.secret_pokemon_id,
  rarity_tier = EXCLUDED.rarity_tier,
  category_label = EXCLUDED.category_label,
  title_tag = EXCLUDED.title_tag;

-- -----------------------------------------------------------------------------
-- 4. Upgrade Milestone Choice Picker (excludes roadmap + secret vault IDs)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._prog_pick_milestone_choices(
  p_trainer_id UUID,
  p_milestone_level INTEGER
)
RETURNS INTEGER[]
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ids INTEGER[] := '{}'::integer[];
  v_fallback INTEGER[];
  v_fid INTEGER;
BEGIN
  -- Secret Mystery & Level 100 milestones NEVER pre-populate options in client-readable rows
  IF p_milestone_level IN (25, 35, 75, 80, 90, 100) THEN
    RETURN '{}'::integer[];
  END IF;

  IF p_milestone_level IN (2, 3, 5, 7, 15, 45, 55, 65, 85, 95) THEN
    SELECT ARRAY_AGG(pokemon_id)
    INTO v_ids
    FROM public.collection_reward_catalog
    WHERE required_level = p_milestone_level AND is_mystery = FALSE AND pokemon_id IS NOT NULL;
    RETURN COALESCE(v_ids, '{}'::integer[]);
  END IF;

  SELECT ARRAY_AGG(sub.id)
  INTO v_ids
  FROM (
    SELECT p.id
    FROM public.pokemon p
    INNER JOIN public.pokemon_species s ON s.id = p.species_id
    WHERE NOT EXISTS (
      SELECT 1 FROM public.trainer_pokemon_collection c
      WHERE c.trainer_id = p_trainer_id AND c.pokemon_id = p.id
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.collection_reward_catalog rc
      WHERE rc.pokemon_id = p.id
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.secret_milestone_vault sv
      WHERE sv.secret_pokemon_id = p.id
    )
    AND p.id NOT IN (1, 2, 3, 4, 5, 6, 7, 8, 9, 25, 26, 493, 10033, 10034, 10035, 10036, 10100)
    AND (
      (p_milestone_level = 10 AND s.is_legendary = FALSE AND s.is_mythical = FALSE AND p.form_classification = 'default' AND p.base_stat_total BETWEEN 460 AND 550)
      OR (p_milestone_level IN (20, 30) AND s.is_legendary = TRUE AND s.is_mythical = FALSE AND p.form_classification = 'default')
      OR (p_milestone_level = 40 AND s.is_legendary = TRUE AND p.base_stat_total >= 580)
      OR (p_milestone_level = 50 AND (s.is_legendary = TRUE OR s.is_mythical = TRUE) AND p.base_stat_total >= 580)
      OR (p_milestone_level IN (60, 70) AND p.form_classification <> 'battle-only' AND (p.base_stat_total >= 570 OR p.form_classification = 'mega' OR s.is_legendary = TRUE))
    )
    ORDER BY md5(p_trainer_id::TEXT || ':' || p_milestone_level::TEXT || ':' || p.id::TEXT)
    LIMIT 3
  ) sub;

  v_ids := COALESCE(v_ids, '{}'::integer[]);

  v_fallback := CASE p_milestone_level
    WHEN 10 THEN ARRAY[65,143,282,468,475,196,197,214,229,359]
    WHEN 20 THEN ARRAY[144,145,146,243,244,245,377,378,379,480,481,482]
    WHEN 30 THEN ARRAY[144,145,146,243,244,245,380,381,485,488,638,639,640]
    WHEN 40 THEN ARRAY[380,381,485,486,488,641,642,645,785,786,787,788]
    WHEN 50 THEN ARRAY[151,251,385,386,491,492,494,647,648,649]
    WHEN 60 THEN ARRAY[998,1005,1006,987,10037,10038,10046,10051,793,794]
    WHEN 70 THEN ARRAY[793,794,796,798,987,1005,1006,10037,10062,10063]
    ELSE ARRAY[65,143,282]
  END;

  IF COALESCE(array_length(v_ids, 1), 0) < 3 THEN
    FOREACH v_fid IN ARRAY v_fallback LOOP
      IF NOT (v_fid = ANY(v_ids))
        AND EXISTS (SELECT 1 FROM public.pokemon WHERE id = v_fid)
        AND NOT EXISTS (SELECT 1 FROM public.secret_milestone_vault WHERE secret_pokemon_id = v_fid)
        AND NOT EXISTS (
          SELECT 1 FROM public.trainer_pokemon_collection
          WHERE trainer_id = p_trainer_id AND pokemon_id = v_fid
        )
      THEN
        v_ids := array_append(v_ids, v_fid);
      END IF;
      EXIT WHEN COALESCE(array_length(v_ids, 1), 0) >= 3;
    END LOOP;
  END IF;

  RETURN v_ids[1:3];
END;
$$;

-- -----------------------------------------------------------------------------
-- 5. Sync Starter Evolutions, Expanded 1-100 Collection Unlocks, & Mystery Slots
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._prog_sync_milestones_and_evolutions(p_trainer_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_prog public.trainer_progression;
  v_ms INTEGER;
  v_tier TEXT;
  v_choices INTEGER[];
  v_evo RECORD;
  v_col RECORD;
  v_secret RECORD;
BEGIN
  SELECT * INTO v_prog FROM public.trainer_progression WHERE trainer_id = p_trainer_id;
  IF v_prog.trainer_id IS NULL THEN RETURN; END IF;

  -- Unlock canonical starter evolution stages & forms
  IF v_prog.starter_pokemon_id IS NOT NULL THEN
    FOR v_evo IN
      SELECT * FROM (VALUES
        (1, 2, 14), (1, 3, 28), (1, 10033, 50),
        (4, 5, 14), (4, 6, 28), (4, 10034, 50), (4, 10035, 55),
        (7, 8, 14), (7, 9, 28), (7, 10036, 50),
        (25, 26, 10), (25, 10100, 46)
      ) AS t(starter_id, target_pid, req_lvl)
      WHERE t.starter_id = v_prog.starter_pokemon_id
        AND v_prog.level >= t.req_lvl
    LOOP
      IF EXISTS (SELECT 1 FROM public.pokemon WHERE id = v_evo.target_pid) THEN
        INSERT INTO public.trainer_pokemon_collection (
          trainer_id, pokemon_id, unlock_source, is_starter, milestone_level
        )
        VALUES (
          p_trainer_id, v_evo.target_pid, 'evolution', FALSE, v_evo.req_lvl
        )
        ON CONFLICT (trainer_id, pokemon_id) DO NOTHING;
      END IF;
    END LOOP;
  END IF;

  -- Unlock all non-mystery Collection Roadmap rewards earned by current level
  FOR v_col IN
    SELECT required_level, pokemon_id, reward_id
    FROM public.collection_reward_catalog
    WHERE is_mystery = FALSE
      AND pokemon_id IS NOT NULL
      AND required_level <= v_prog.level
    ORDER BY required_level ASC, sort_order ASC
  LOOP
    INSERT INTO public.trainer_pokemon_collection (
      trainer_id, pokemon_id, unlock_source, is_starter, milestone_level, metadata
    )
    VALUES (
      p_trainer_id,
      v_col.pokemon_id,
      'collection_roadmap',
      FALSE,
      v_col.required_level,
      jsonb_build_object('reward_id', v_col.reward_id)
    )
    ON CONFLICT (trainer_id, pokemon_id) DO NOTHING;
  END LOOP;

  -- Sync all 24 Main Milestones (2..100)
  FOREACH v_ms IN ARRAY ARRAY[2,3,5,7,10,15,20,25,30,35,40,45,50,55,60,65,70,75,80,85,90,95,100] LOOP
    EXIT WHEN v_prog.level < v_ms;
    IF NOT EXISTS (
      SELECT 1 FROM public.trainer_milestone_rewards
      WHERE trainer_id = p_trainer_id AND milestone_level = v_ms
    ) THEN
      IF v_ms = 100 THEN
        -- Level 100 resolves from server secret vault when earned
        SELECT * INTO v_secret FROM public.secret_milestone_vault WHERE milestone_level = 100;
        IF v_secret.secret_pokemon_id IS NOT NULL THEN
          INSERT INTO public.trainer_milestone_rewards (
            trainer_id, milestone_level, tier_key, option_pokemon_ids, selected_pokemon_id, status, claimed_at
          )
          VALUES (
            p_trainer_id, 100, 'ultimate_mystery', ARRAY[v_secret.secret_pokemon_id], v_secret.secret_pokemon_id, 'claimed', NOW()
          )
          ON CONFLICT (trainer_id, milestone_level) DO NOTHING;

          INSERT INTO public.trainer_pokemon_collection (
            trainer_id, pokemon_id, unlock_source, is_starter, milestone_level, metadata
          )
          VALUES (
            p_trainer_id,
            v_secret.secret_pokemon_id,
            'level_100',
            FALSE,
            100,
            jsonb_build_object('reward_id', v_secret.reward_id, 'title_tag', v_secret.title_tag)
          )
          ON CONFLICT (trainer_id, pokemon_id) DO NOTHING;
        END IF;
      ELSIF v_ms IN (25, 35, 75, 80, 90) THEN
        -- Mystery milestones stay pending & empty until player triggers secure reveal RPC
        INSERT INTO public.trainer_milestone_rewards (
          trainer_id, milestone_level, tier_key, option_pokemon_ids, status
        )
        VALUES (
          p_trainer_id, v_ms, 'mystery', '{}'::integer[], 'pending'
        )
        ON CONFLICT (trainer_id, milestone_level) DO NOTHING;
      ELSIF v_ms IN (2, 3, 5, 7, 15, 45, 55, 65, 85, 95) THEN
        -- Direct signature collection milestone auto-claimed upon unlock
        v_choices := public._prog_pick_milestone_choices(p_trainer_id, v_ms);
        INSERT INTO public.trainer_milestone_rewards (
          trainer_id, milestone_level, tier_key, option_pokemon_ids, selected_pokemon_id, status, claimed_at
        )
        VALUES (
          p_trainer_id,
          v_ms,
          'direct_collection',
          v_choices,
          v_choices[1],
          'claimed',
          NOW()
        )
        ON CONFLICT (trainer_id, milestone_level) DO NOTHING;
      ELSE
        -- 3-Option Bonus Partner Draft milestones (10, 20, 30, 40, 50, 60, 70)
        v_tier := CASE v_ms
          WHEN 10 THEN 'standard_partner'
          WHEN 20 THEN 'legendary'
          WHEN 30 THEN 'legendary'
          WHEN 40 THEN 'legendary'
          WHEN 50 THEN 'major_legendary_mythical'
          WHEN 60 THEN 'rare'
          WHEN 70 THEN 'rare'
          ELSE 'standard_partner'
        END;
        v_choices := public._prog_pick_milestone_choices(p_trainer_id, v_ms);
        INSERT INTO public.trainer_milestone_rewards (
          trainer_id, milestone_level, tier_key, option_pokemon_ids, status
        )
        VALUES (
          p_trainer_id, v_ms, v_tier, v_choices, 'pending'
        )
        ON CONFLICT (trainer_id, milestone_level) DO NOTHING;
      END IF;
    END IF;
  END LOOP;
END;
$$;

-- -----------------------------------------------------------------------------
-- 6. Secure Server-Authoritative Mystery Reward Reveal RPC
-- Validates auth.uid(), verifies trainer level >= milestone_level, resolves vault,
-- unlocks Pokémon idempotently, and returns revealed identity ONLY after unlock.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.reveal_mystery_milestone(p_milestone_level INTEGER)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_prog public.trainer_progression;
  v_vault public.secret_milestone_vault;
  v_ms public.trainer_milestone_rewards;
  v_poke JSONB;
  v_already BOOLEAN := FALSE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[AUTH_REQUIRED] Sign in required to reveal mystery rewards.';
  END IF;

  SELECT * INTO v_prog
  FROM public.trainer_progression
  WHERE trainer_id = v_uid
  FOR UPDATE;

  IF v_prog.trainer_id IS NULL OR v_prog.level < p_milestone_level THEN
    RAISE EXCEPTION '[MILESTONE_LOCKED] Reach Trainer Level % before unlocking this mystery reward.', p_milestone_level;
  END IF;

  SELECT * INTO v_vault
  FROM public.secret_milestone_vault
  WHERE milestone_level = p_milestone_level;

  IF v_vault.milestone_level IS NULL THEN
    RAISE EXCEPTION '[INVALID_MYSTERY] Level % is not a configured mystery milestone.', p_milestone_level;
  END IF;

  PERFORM public._prog_sync_milestones_and_evolutions(v_uid);

  SELECT * INTO v_ms
  FROM public.trainer_milestone_rewards
  WHERE trainer_id = v_uid AND milestone_level = p_milestone_level
  FOR UPDATE;

  v_already := (v_ms.status = 'claimed' AND v_ms.selected_pokemon_id IS NOT NULL);

  INSERT INTO public.trainer_pokemon_collection (
    trainer_id, pokemon_id, unlock_source, is_starter, milestone_level, metadata
  )
  VALUES (
    v_uid,
    v_vault.secret_pokemon_id,
    CASE WHEN p_milestone_level = 100 THEN 'level_100' ELSE 'mystery_reward' END,
    FALSE,
    p_milestone_level,
    jsonb_build_object(
      'reward_id', v_vault.reward_id,
      'title_tag', v_vault.title_tag,
      'revealed_at', NOW()
    )
  )
  ON CONFLICT (trainer_id, pokemon_id) DO NOTHING;

  UPDATE public.trainer_milestone_rewards
  SET
    option_pokemon_ids = ARRAY[v_vault.secret_pokemon_id],
    selected_pokemon_id = v_vault.secret_pokemon_id,
    status = 'claimed',
    claimed_at = COALESCE(claimed_at, NOW())
  WHERE trainer_id = v_uid AND milestone_level = p_milestone_level;

  PERFORM public._prog_sync_achievements(v_uid);

  SELECT jsonb_build_object(
    'reward_id', v_vault.reward_id,
    'required_level', v_vault.milestone_level,
    'pokemon_id', p.id,
    'species_id', p.species_id,
    'name', p.name,
    'display_name', p.display_name,
    'primary_type', p.primary_type,
    'secondary_type', p.secondary_type,
    'base_stat_total', p.base_stat_total,
    'form_classification', p.form_classification,
    'official_artwork_url', p.official_artwork_url,
    'front_default_sprite', p.front_default_sprite,
    'is_legendary', s.is_legendary,
    'is_mythical', s.is_mythical,
    'rarity_tier', v_vault.rarity_tier,
    'category_label', v_vault.category_label,
    'title_tag', v_vault.title_tag
  )
  INTO v_poke
  FROM public.pokemon p
  INNER JOIN public.pokemon_species s ON s.id = p.species_id
  WHERE p.id = v_vault.secret_pokemon_id;

  RETURN jsonb_build_object(
    'revealed', TRUE,
    'already_revealed', v_already,
    'revealed_pokemon', v_poke,
    'bundle', public.get_trainer_progression_bundle()
  );
END;
$$;

-- -----------------------------------------------------------------------------
-- 7. Upgrade get_trainer_progression_bundle() — Zero Mystery Identity Leaks
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_trainer_progression_bundle()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_utc_day DATE := (NOW() AT TIME ZONE 'UTC')::DATE;
  v_utc_week DATE := date_trunc('week', NOW() AT TIME ZONE 'UTC')::DATE;
  v_prog public.trainer_progression;
  v_profile public.player_profiles;
  v_collection JSONB;
  v_roadmap JSONB;
  v_milestones JSONB;
  v_daily JSONB;
  v_weekly JSONB;
  v_achievements JSONB;
  v_ledger JSONB;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[AUTH_REQUIRED] Authentication required.';
  END IF;

  v_prog := public._prog_ensure_trainer_row(v_uid);
  PERFORM public._prog_sync_milestones_and_evolutions(v_uid);
  PERFORM public._prog_ensure_period_missions(p_trainer_id => v_uid);
  PERFORM public._prog_sync_achievements(v_uid);

  SELECT * INTO v_prog FROM public.trainer_progression WHERE trainer_id = v_uid;
  SELECT * INTO v_profile FROM public.player_profiles WHERE id = v_uid;

  SELECT COALESCE(jsonb_agg(row_to_json(c) ORDER BY c.unlocked_at DESC), '[]'::jsonb)
  INTO v_collection
  FROM (
    SELECT
      tpc.pokemon_id,
      tpc.unlock_source,
      tpc.is_starter,
      tpc.milestone_level,
      tpc.metadata,
      tpc.unlocked_at,
      p.species_id,
      p.display_name,
      p.name,
      p.primary_type,
      p.secondary_type,
      p.base_stat_total,
      p.form_classification,
      p.official_artwork_url,
      p.front_default_sprite,
      s.is_legendary,
      s.is_mythical,
      s.generation_id
    FROM public.trainer_pokemon_collection tpc
    INNER JOIN public.pokemon p ON p.id = tpc.pokemon_id
    INNER JOIN public.pokemon_species s ON s.id = p.species_id
    WHERE tpc.trainer_id = v_uid
  ) c;

  -- Strictly mask locked/unclaimed mystery rows in roadmap output
  SELECT COALESCE(jsonb_agg(row_to_json(rm) ORDER BY rm.required_level ASC, rm.sort_order ASC), '[]'::jsonb)
  INTO v_roadmap
  FROM (
    SELECT
      rc.reward_id,
      rc.required_level,
      rc.reward_category,
      rc.rarity_tier,
      rc.is_mystery,
      rc.is_ultimate_mystery,
      rc.sort_order,
      CASE
        WHEN rc.is_mystery = FALSE THEN rc.pokemon_id
        WHEN tmr.status = 'claimed' AND tpc.pokemon_id IS NOT NULL THEN tpc.pokemon_id
        ELSE NULL
      END AS pokemon_id,
      CASE
        WHEN rc.is_mystery = FALSE THEN p.species_id
        WHEN tmr.status = 'claimed' AND p.id IS NOT NULL THEN p.species_id
        ELSE NULL
      END AS species_id,
      CASE
        WHEN rc.is_mystery = FALSE THEN p.name
        WHEN tmr.status = 'claimed' AND p.id IS NOT NULL THEN p.name
        ELSE NULL
      END AS name,
      CASE
        WHEN rc.is_mystery = FALSE THEN p.display_name
        WHEN tmr.status = 'claimed' AND p.id IS NOT NULL THEN p.display_name
        ELSE COALESCE(rc.mystery_label, 'MYSTERY POKÉMON')
      END AS display_name,
      CASE
        WHEN rc.is_mystery = FALSE THEN p.primary_type
        WHEN tmr.status = 'claimed' AND p.id IS NOT NULL THEN p.primary_type
        ELSE NULL
      END AS primary_type,
      CASE
        WHEN rc.is_mystery = FALSE THEN p.secondary_type
        WHEN tmr.status = 'claimed' AND p.id IS NOT NULL THEN p.secondary_type
        ELSE NULL
      END AS secondary_type,
      CASE
        WHEN rc.is_mystery = FALSE THEN p.base_stat_total
        WHEN tmr.status = 'claimed' AND p.id IS NOT NULL THEN p.base_stat_total
        ELSE NULL
      END AS base_stat_total,
      CASE
        WHEN rc.is_mystery = FALSE THEN p.form_classification
        WHEN tmr.status = 'claimed' AND p.id IS NOT NULL THEN p.form_classification
        ELSE NULL
      END AS form_classification,
      CASE
        WHEN rc.is_mystery = FALSE THEN p.official_artwork_url
        WHEN tmr.status = 'claimed' AND p.id IS NOT NULL THEN p.official_artwork_url
        ELSE NULL
      END AS official_artwork_url,
      CASE
        WHEN rc.is_mystery = FALSE THEN COALESCE(s.is_legendary, FALSE)
        WHEN tmr.status = 'claimed' AND p.id IS NOT NULL THEN COALESCE(s.is_legendary, FALSE)
        ELSE FALSE
      END AS is_legendary,
      CASE
        WHEN rc.is_mystery = FALSE THEN COALESCE(s.is_mythical, FALSE)
        WHEN tmr.status = 'claimed' AND p.id IS NOT NULL THEN COALESCE(s.is_mythical, FALSE)
        ELSE FALSE
      END AS is_mythical,
      rc.mystery_label,
      rc.mystery_subtitle,
      (tpc.pokemon_id IS NOT NULL) AS is_owned,
      (v_prog.level >= rc.required_level) AS level_reached,
      COALESCE(tmr.status, 'locked') AS milestone_status
    FROM public.collection_reward_catalog rc
    LEFT JOIN public.trainer_milestone_rewards tmr
      ON tmr.trainer_id = v_uid AND tmr.milestone_level = rc.required_level
    LEFT JOIN public.trainer_pokemon_collection tpc
      ON tpc.trainer_id = v_uid
      AND tpc.pokemon_id = COALESCE(rc.pokemon_id, tmr.selected_pokemon_id)
    LEFT JOIN public.pokemon p
      ON p.id = COALESCE(
        CASE WHEN rc.is_mystery = FALSE THEN rc.pokemon_id ELSE NULL END,
        CASE WHEN tmr.status = 'claimed' THEN tpc.pokemon_id ELSE NULL END
      )
    LEFT JOIN public.pokemon_species s ON s.id = p.species_id
  ) rm;

  -- Mask pending mystery milestone IDs & options in milestones array
  SELECT COALESCE(jsonb_agg(row_to_json(m) ORDER BY m.milestone_level ASC), '[]'::jsonb)
  INTO v_milestones
  FROM (
    SELECT
      tmr.trainer_id,
      tmr.milestone_level,
      tmr.tier_key,
      CASE
        WHEN tmr.tier_key IN ('mystery', 'ultimate_mystery') AND tmr.status <> 'claimed' THEN '{}'::integer[]
        ELSE tmr.option_pokemon_ids
      END AS option_pokemon_ids,
      CASE
        WHEN tmr.tier_key IN ('mystery', 'ultimate_mystery') AND tmr.status <> 'claimed' THEN NULL
        ELSE tmr.selected_pokemon_id
      END AS selected_pokemon_id,
      tmr.status,
      tmr.unlocked_at,
      tmr.claimed_at,
      CASE
        WHEN tmr.tier_key IN ('mystery', 'ultimate_mystery') AND tmr.status <> 'claimed' THEN '[]'::jsonb
        ELSE COALESCE((
          SELECT jsonb_agg(jsonb_build_object(
            'id', p.id,
            'display_name', p.display_name,
            'primary_type', p.primary_type,
            'secondary_type', p.secondary_type,
            'base_stat_total', p.base_stat_total,
            'official_artwork_url', p.official_artwork_url,
            'is_legendary', s.is_legendary,
            'is_mythical', s.is_mythical
          ) ORDER BY array_position(tmr.option_pokemon_ids, p.id))
          FROM public.pokemon p
          INNER JOIN public.pokemon_species s ON s.id = p.species_id
          WHERE p.id = ANY(tmr.option_pokemon_ids)
        ), '[]'::jsonb)
      END AS options_detail
    FROM public.trainer_milestone_rewards tmr
    WHERE tmr.trainer_id = v_uid
  ) m;

  SELECT COALESCE(jsonb_agg(row_to_json(d) ORDER BY d.created_at ASC), '[]'::jsonb)
  INTO v_daily
  FROM public.trainer_daily_missions d
  WHERE d.trainer_id = v_uid AND d.utc_day = v_utc_day;

  SELECT COALESCE(jsonb_agg(row_to_json(w) ORDER BY w.created_at ASC), '[]'::jsonb)
  INTO v_weekly
  FROM public.trainer_weekly_challenges w
  WHERE w.trainer_id = v_uid AND w.utc_week_start = v_utc_week;

  SELECT COALESCE(jsonb_agg(row_to_json(a) ORDER BY a.sort_order ASC), '[]'::jsonb)
  INTO v_achievements
  FROM (
    SELECT
      ad.id,
      ad.name,
      ad.description,
      ad.condition_label,
      ad.metric,
      ad.target,
      ad.xp_reward,
      ad.tier,
      ad.sort_order,
      COALESCE(ta.progress, 0) AS progress,
      COALESCE(ta.xp_awarded, 0) AS xp_awarded,
      ta.unlocked_at,
      (ta.unlocked_at IS NOT NULL) AS is_unlocked
    FROM public.achievement_definitions ad
    LEFT JOIN public.trainer_achievements ta
      ON ta.achievement_id = ad.id AND ta.trainer_id = v_uid
  ) a;

  SELECT COALESCE(jsonb_agg(row_to_json(l) ORDER BY l.created_at DESC), '[]'::jsonb)
  INTO v_ledger
  FROM (
    SELECT * FROM public.trainer_xp_ledger
    WHERE trainer_id = v_uid
    ORDER BY created_at DESC
    LIMIT 30
  ) l;

  RETURN jsonb_build_object(
    'profile', row_to_json(v_profile),
    'progression', row_to_json(v_prog),
    'collection', v_collection,
    'collectionRoadmap', v_roadmap,
    'milestones', v_milestones,
    'dailyMissions', v_daily,
    'weeklyChallenges', v_weekly,
    'achievements', v_achievements,
    'recentLedger', v_ledger,
    'serverUtcNow', NOW()
  );
END;
$$;

REVOKE ALL ON FUNCTION public.reveal_mystery_milestone(INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reveal_mystery_milestone(INTEGER) TO authenticated;
