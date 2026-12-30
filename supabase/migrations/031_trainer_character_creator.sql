-- =============================================================================
-- Pokémon Legends — Migration 031:
-- 2D Trainer Character Creation & Customization System
-- Sequential incremental migration preserving Migrations 001–030 completely.
-- Separates Human Trainer Character Appearance from Progression-Locked
-- Partner Pokémon Avatars (player_profiles.avatar_key / trainer_progression).
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.trainer_characters (
  trainer_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  gender TEXT NOT NULL DEFAULT 'male' CHECK (gender IN ('male', 'female')),
  config JSONB NOT NULL,
  custom_presets JSONB NOT NULL DEFAULT '[]'::jsonb,
  active_preset_id TEXT,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_trainer_characters_config_object CHECK (jsonb_typeof(config) = 'object'),
  CONSTRAINT chk_trainer_characters_presets_array CHECK (
    jsonb_typeof(custom_presets) = 'array' AND jsonb_array_length(custom_presets) <= 8
  )
);

CREATE INDEX IF NOT EXISTS idx_trainer_characters_updated_at
  ON public.trainer_characters(updated_at DESC);

DROP TRIGGER IF EXISTS trg_trainer_characters_updated_at ON public.trainer_characters;
CREATE TRIGGER trg_trainer_characters_updated_at
  BEFORE UPDATE ON public.trainer_characters
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.trainer_characters ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE ON public.trainer_characters TO authenticated;

-- Strict account isolation: trainers can only read/write their own character row
DROP POLICY IF EXISTS "trainer_characters_select_own" ON public.trainer_characters;
CREATE POLICY "trainer_characters_select_own"
  ON public.trainer_characters
  FOR SELECT
  TO authenticated
  USING (auth.uid() = trainer_id);

DROP POLICY IF EXISTS "trainer_characters_insert_own" ON public.trainer_characters;
CREATE POLICY "trainer_characters_insert_own"
  ON public.trainer_characters
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = trainer_id);

DROP POLICY IF EXISTS "trainer_characters_update_own" ON public.trainer_characters;
CREATE POLICY "trainer_characters_update_own"
  ON public.trainer_characters
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = trainer_id)
  WITH CHECK (auth.uid() = trainer_id);

-- -----------------------------------------------------------------------------
-- Server-Side Asset ID Validator (matches src/character/characterCatalog.js)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._validate_trainer_character_config(p_config JSONB)
RETURNS JSONB
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  v_gender TEXT;
  v_hair_style TEXT;
  v_hair_color TEXT;
  v_eye_style TEXT;
  v_eye_color TEXT;
  v_skin_tone TEXT;
  v_expression TEXT;
  v_facial_detail TEXT;
  v_shirt TEXT;
  v_shirt_color TEXT;
  v_outerwear TEXT;
  v_outerwear_color TEXT;
  v_pants TEXT;
  v_pants_color TEXT;
  v_shoes TEXT;
  v_shoes_color TEXT;
  v_acc JSONB;
  v_headwear TEXT;
  v_eyewear TEXT;
  v_neck TEXT;
  v_back TEXT;
  v_wrist TEXT;
  v_garment_colors TEXT[] := ARRAY['crimson', 'cyan', 'cobalt', 'obsidian', 'white', 'amber', 'emerald', 'violet', 'magenta'];
BEGIN
  IF p_config IS NULL OR jsonb_typeof(p_config) <> 'object' THEN
    RAISE EXCEPTION '[INVALID_CHARACTER_CONFIG] Character config must be a JSON object';
  END IF;

  v_gender := COALESCE(p_config ->> 'gender', '');
  IF v_gender NOT IN ('male', 'female') THEN
    RAISE EXCEPTION '[INVALID_GENDER] Gender must be male or female';
  END IF;

  v_hair_style := COALESCE(p_config ->> 'hairStyle', '');
  IF v_hair_style NOT IN ('short', 'medium', 'long', 'spiky', 'curly', 'layered', 'ponytail', 'side_swept') THEN
    RAISE EXCEPTION '[INVALID_HAIR_STYLE] Unsupported hairstyle: %', v_hair_style;
  END IF;

  v_hair_color := COALESCE(p_config ->> 'hairColor', '');
  IF v_hair_color NOT IN ('black', 'dark_brown', 'light_brown', 'blonde', 'white', 'silver', 'red', 'blue', 'green', 'purple', 'pink') THEN
    RAISE EXCEPTION '[INVALID_HAIR_COLOR] Unsupported hair colour: %', v_hair_color;
  END IF;

  v_eye_style := COALESCE(p_config ->> 'eyeStyle', '');
  IF v_eye_style NOT IN ('sharp', 'round', 'calm', 'intense', 'sparkle') THEN
    RAISE EXCEPTION '[INVALID_EYE_STYLE] Unsupported eye style: %', v_eye_style;
  END IF;

  v_eye_color := COALESCE(p_config ->> 'eyeColor', '');
  IF v_eye_color NOT IN ('black', 'brown', 'blue', 'green', 'grey', 'red', 'violet') THEN
    RAISE EXCEPTION '[INVALID_EYE_COLOR] Unsupported eye colour: %', v_eye_color;
  END IF;

  v_skin_tone := COALESCE(p_config ->> 'skinTone', '');
  IF v_skin_tone NOT IN ('fair', 'light', 'warm_peach', 'olive', 'tan', 'deep') THEN
    RAISE EXCEPTION '[INVALID_SKIN_TONE] Unsupported skin tone: %', v_skin_tone;
  END IF;

  v_expression := COALESCE(p_config ->> 'expression', '');
  IF v_expression NOT IN ('confident', 'neutral', 'cheerful', 'determined', 'cool') THEN
    RAISE EXCEPTION '[INVALID_EXPRESSION] Unsupported expression: %', v_expression;
  END IF;

  v_facial_detail := COALESCE(p_config ->> 'facialDetail', 'none');
  IF v_facial_detail NOT IN ('none', 'freckles', 'cheek_bandaid', 'crimson_mark') THEN
    RAISE EXCEPTION '[INVALID_FACIAL_DETAIL] Unsupported facial detail: %', v_facial_detail;
  END IF;

  v_shirt := COALESCE(p_config ->> 'shirt', '');
  IF v_shirt NOT IN ('tshirt', 'hoodie', 'sportswear', 'casual_shirt', 'sleeveless', 'trainer_tunic', 'mockneck') THEN
    RAISE EXCEPTION '[INVALID_SHIRT] Unsupported shirt: %', v_shirt;
  END IF;

  v_shirt_color := COALESCE(p_config ->> 'shirtColor', 'obsidian');
  IF NOT (v_shirt_color = ANY (v_garment_colors)) THEN
    RAISE EXCEPTION '[INVALID_SHIRT_COLOR] Unsupported shirt colour: %', v_shirt_color;
  END IF;

  v_outerwear := COALESCE(p_config ->> 'outerwear', 'none');
  IF v_outerwear NOT IN ('none', 'open_jacket', 'bomber_jacket', 'field_vest', 'long_coat', 'windbreaker') THEN
    RAISE EXCEPTION '[INVALID_OUTERWEAR] Unsupported outerwear: %', v_outerwear;
  END IF;

  v_outerwear_color := COALESCE(p_config ->> 'outerwearColor', 'crimson');
  IF NOT (v_outerwear_color = ANY (v_garment_colors)) THEN
    RAISE EXCEPTION '[INVALID_OUTERWEAR_COLOR] Unsupported outerwear colour: %', v_outerwear_color;
  END IF;

  v_pants := COALESCE(p_config ->> 'pants', '');
  IF v_pants NOT IN ('jeans', 'shorts', 'sports_trousers', 'casual_trousers', 'cargo_pants', 'ace_bottoms') THEN
    RAISE EXCEPTION '[INVALID_PANTS] Unsupported pants: %', v_pants;
  END IF;

  v_pants_color := COALESCE(p_config ->> 'pantsColor', 'obsidian');
  IF NOT (v_pants_color = ANY (v_garment_colors)) THEN
    RAISE EXCEPTION '[INVALID_PANTS_COLOR] Unsupported pants colour: %', v_pants_color;
  END IF;

  v_shoes := COALESCE(p_config ->> 'shoes', '');
  IF v_shoes NOT IN ('sneakers', 'sports_shoes', 'boots', 'casual_footwear', 'cyber_hitops') THEN
    RAISE EXCEPTION '[INVALID_SHOES] Unsupported shoes: %', v_shoes;
  END IF;

  v_shoes_color := COALESCE(p_config ->> 'shoesColor', 'crimson');
  IF NOT (v_shoes_color = ANY (v_garment_colors)) THEN
    RAISE EXCEPTION '[INVALID_SHOES_COLOR] Unsupported shoes colour: %', v_shoes_color;
  END IF;

  v_acc := COALESCE(p_config -> 'accessories', '{}'::jsonb);
  IF jsonb_typeof(v_acc) <> 'object' THEN
    RAISE EXCEPTION '[INVALID_ACCESSORIES] Accessories must be a JSON object';
  END IF;

  v_headwear := COALESCE(v_acc ->> 'headwear', 'none');
  IF v_headwear NOT IN ('none', 'trainer_cap', 'explorer_hat', 'knit_beanie', 'sport_visor') THEN
    RAISE EXCEPTION '[INVALID_HEADWEAR] Unsupported headwear: %', v_headwear;
  END IF;

  v_eyewear := COALESCE(v_acc ->> 'eyewear', 'none');
  IF v_eyewear NOT IN ('none', 'round_glasses', 'tactical_glasses', 'sport_sunglasses', 'arena_goggles') THEN
    RAISE EXCEPTION '[INVALID_EYEWEAR] Unsupported eyewear: %', v_eyewear;
  END IF;

  v_neck := COALESCE(v_acc ->> 'neck', 'none');
  IF v_neck NOT IN ('none', 'crimson_scarf', 'neckerchief', 'headphones', 'pendant') THEN
    RAISE EXCEPTION '[INVALID_NECK_ACCESSORY] Unsupported neck accessory: %', v_neck;
  END IF;

  v_back := COALESCE(v_acc ->> 'back', 'none');
  IF v_back NOT IN ('none', 'field_backpack', 'compact_sling', 'champion_pack') THEN
    RAISE EXCEPTION '[INVALID_BACK_ACCESSORY] Unsupported back accessory: %', v_back;
  END IF;

  v_wrist := COALESCE(v_acc ->> 'wrist', 'none');
  IF v_wrist NOT IN ('none', 'power_wristband', 'mega_bracelet', 'dual_gauntlet') THEN
    RAISE EXCEPTION '[INVALID_WRIST_ACCESSORY] Unsupported wrist accessory: %', v_wrist;
  END IF;

  RETURN jsonb_build_object(
    'gender', v_gender,
    'hairStyle', v_hair_style,
    'hairColor', v_hair_color,
    'eyeStyle', v_eye_style,
    'eyeColor', v_eye_color,
    'skinTone', v_skin_tone,
    'expression', v_expression,
    'facialDetail', v_facial_detail,
    'shirt', v_shirt,
    'shirtColor', v_shirt_color,
    'outerwear', v_outerwear,
    'outerwearColor', v_outerwear_color,
    'pants', v_pants,
    'pantsColor', v_pants_color,
    'shoes', v_shoes,
    'shoesColor', v_shoes_color,
    'accessories', jsonb_build_object(
      'headwear', v_headwear,
      'eyewear', v_eyewear,
      'neck', v_neck,
      'back', v_back,
      'wrist', v_wrist
    )
  );
END;
$$;

-- -----------------------------------------------------------------------------
-- RPC: Load Current Authenticated Trainer's Character
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_trainer_character()
RETURNS public.trainer_characters
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_row public.trainer_characters;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[UNAUTHENTICATED] Sign in required to fetch saved trainer character';
  END IF;

  SELECT * INTO v_row
  FROM public.trainer_characters
  WHERE trainer_id = v_uid;

  RETURN v_row;
END;
$$;

-- -----------------------------------------------------------------------------
-- RPC: Save Current Authenticated Trainer's Character (Strict Owner-Only)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.save_trainer_character(
  p_config JSONB,
  p_custom_presets JSONB DEFAULT NULL,
  p_active_preset_id TEXT DEFAULT NULL
)
RETURNS public.trainer_characters
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_clean_config JSONB;
  v_clean_presets JSONB := '[]'::jsonb;
  v_preset JSONB;
  v_idx INTEGER := 0;
  v_row public.trainer_characters;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[UNAUTHENTICATED] Sign in required to save trainer character';
  END IF;

  v_clean_config := public._validate_trainer_character_config(p_config);

  IF p_custom_presets IS NOT NULL THEN
    IF jsonb_typeof(p_custom_presets) <> 'array' THEN
      RAISE EXCEPTION '[INVALID_PRESETS] Custom presets must be an array';
    END IF;
    FOR v_preset IN SELECT * FROM jsonb_array_elements(p_custom_presets)
    LOOP
      EXIT WHEN v_idx >= 8;
      v_idx := v_idx + 1;
      v_clean_presets := v_clean_presets || jsonb_build_array(
        jsonb_build_object(
          'id', LEFT(COALESCE(NULLIF(TRIM(v_preset ->> 'id'), ''), 'custom_' || v_idx::TEXT), 48),
          'name', LEFT(COALESCE(NULLIF(TRIM(v_preset ->> 'name'), ''), 'Custom Look #' || v_idx::TEXT), 32),
          'config', public._validate_trainer_character_config(v_preset -> 'config'),
          'createdAt', COALESCE(v_preset ->> 'createdAt', NOW()::TEXT)
        )
      );
    END LOOP;
  END IF;

  INSERT INTO public.trainer_characters (
    trainer_id, gender, config, custom_presets, active_preset_id, version, updated_at
  ) VALUES (
    v_uid,
    v_clean_config ->> 'gender',
    v_clean_config,
    CASE WHEN p_custom_presets IS NULL THEN '[]'::jsonb ELSE v_clean_presets END,
    NULLIF(TRIM(COALESCE(p_active_preset_id, '')), ''),
    1,
    NOW()
  )
  ON CONFLICT (trainer_id) DO UPDATE SET
    gender = EXCLUDED.gender,
    config = EXCLUDED.config,
    custom_presets = CASE
      WHEN p_custom_presets IS NULL THEN public.trainer_characters.custom_presets
      ELSE EXCLUDED.custom_presets
    END,
    active_preset_id = EXCLUDED.active_preset_id,
    version = public.trainer_characters.version + 1,
    updated_at = NOW()
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION
  public._validate_trainer_character_config(JSONB),
  public.get_trainer_character(),
  public.save_trainer_character(JSONB, JSONB, TEXT)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
  public.get_trainer_character(),
  public.save_trainer_character(JSONB, JSONB, TEXT)
TO authenticated;
