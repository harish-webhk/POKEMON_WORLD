-- =============================================================================
-- 070_battle_deterministic_damage_audit.sql
-- Server-authoritative parity with `src/battle/battleDamageCalculator.js`:
-- 1. Adds optional `damage_breakdown` JSONB audit column on `battle_events`.
-- 2. Updates `_battle_execute_move_action_locked` with:
--    - Full recoil move list (including `wave-crash`, `volt-tackle`, etc.)
--    - Implemented `reckless` and `defeatist` hooks (no accidental multipliers on
--      unimplemented abilities)
--    - Anti-desync OHKO Sanity Guard preventing unflagged single-hit neutral
--      OHKOs (`finalDamage >= max_hp` without crit, 4x weakness, OHKO move, or
--      >= +2 setup stages)
--    - Structured multiplier breakdown (`base`, `stab`, `typeMult`, `abilityMult`,
--      `crit`, `roll`, `finalDamage`, `ohkoFlagged`) stored on `attack_hit` events.
-- =============================================================================

ALTER TABLE public.battle_events
  ADD COLUMN IF NOT EXISTS damage_breakdown JSONB;

CREATE OR REPLACE FUNCTION public._battle_execute_move_action_locked(
  p_battle_id UUID,
  p_round INTEGER,
  p_atk_side TEXT,
  p_move_index INTEGER
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_battle public.battle_matches;
  v_atk public.battle_slots;
  v_def public.battle_slots;
  v_def_side TEXT := CASE WHEN p_atk_side = 'A' THEN 'B' ELSE 'A' END;
  v_move JSONB;
  v_move_name TEXT;
  v_move_disp TEXT;
  v_move_type TEXT;
  v_dmg_class TEXT;
  v_power INTEGER;
  v_accuracy INTEGER;
  v_effect_chance INTEGER;
  v_short_effect TEXT;
  v_pp INTEGER;
  v_no_guard BOOLEAN;
  v_acc_mult DOUBLE PRECISION := 1.0;
  v_type_mult DOUBLE PRECISION := 1.0;
  v_is_crit BOOLEAN := FALSE;
  v_crit_chance DOUBLE PRECISION;
  v_crit_mult DOUBLE PRECISION := 1.0;
  v_atk_stage INTEGER;
  v_def_stage INTEGER;
  v_setup_stages INTEGER := 0;
  v_atk_stat DOUBLE PRECISION;
  v_def_stat DOUBLE PRECISION;
  v_move_power DOUBLE PRECISION;
  v_base_dmg DOUBLE PRECISION;
  v_mod DOUBLE PRECISION := 1.0;
  v_stab_mult DOUBLE PRECISION := 1.0;
  v_ability_mult DOUBLE PRECISION := 1.0;
  v_status_mult DOUBLE PRECISION := 1.0;
  v_weather_mult DOUBLE PRECISION := 1.0;
  v_roll DOUBLE PRECISION;
  v_final_dmg INTEGER := 0;
  v_dealt INTEGER := 0;
  v_sturdy BOOLEAN := FALSE;
  v_ohko_flagged BOOLEAN := FALSE;
  v_is_ohko_move BOOLEAN := FALSE;
  v_is_recoil_move BOOLEAN := FALSE;
  v_heal_amt INTEGER := 0;
  v_recoil INTEGER := 0;
  v_weather_neg BOOLEAN;
  v_inflict_status TEXT := NULL;
  v_sec_status TEXT := NULL;
  v_sec_chance INTEGER := 0;
  v_eff_text TEXT := '';
  v_new_hp INTEGER;
  v_tmp_stage INTEGER;
  v_rules JSONB;
  v_abilities_on BOOLEAN;
  v_type_eff_on BOOLEAN;
  v_stab_on BOOLEAN;
  v_status_on BOOLEAN;
  v_weather_on BOOLEAN;
  v_stages_on BOOLEAN;
  v_breakdown JSONB;
BEGIN
  SELECT * INTO v_battle FROM public.battle_matches WHERE id = p_battle_id FOR UPDATE;
  v_rules := COALESCE(v_battle.battle_rules, '{}'::jsonb);
  v_abilities_on := COALESCE((v_rules ->> 'abilities_enabled')::BOOLEAN, TRUE)
                    AND COALESCE(v_rules ->> 'battle_mode', 'full') <> 'simplified';
  v_type_eff_on := COALESCE((v_rules ->> 'enable_type_effectiveness')::BOOLEAN, TRUE);
  v_stab_on := COALESCE((v_rules ->> 'enable_stab')::BOOLEAN, TRUE);
  v_status_on := COALESCE((v_rules ->> 'enable_status_effects')::BOOLEAN, TRUE)
                 AND COALESCE(v_rules ->> 'battle_mode', 'full') <> 'simplified';
  v_weather_on := COALESCE((v_rules ->> 'enable_weather')::BOOLEAN, TRUE)
                  AND COALESCE(v_rules ->> 'battle_mode', 'full') <> 'simplified';
  v_stages_on := COALESCE((v_rules ->> 'enable_stat_stages')::BOOLEAN, TRUE)
                 AND COALESCE(v_rules ->> 'battle_mode', 'full') <> 'simplified';

  SELECT * INTO v_atk FROM public.battle_slots
  WHERE battle_id = p_battle_id AND side = p_atk_side
    AND slot_number = (CASE WHEN p_atk_side = 'A' THEN v_battle.team_a_active_slot ELSE v_battle.team_b_active_slot END)
  FOR UPDATE;
  SELECT * INTO v_def FROM public.battle_slots
  WHERE battle_id = p_battle_id AND side = v_def_side
    AND slot_number = (CASE WHEN v_def_side = 'A' THEN v_battle.team_a_active_slot ELSE v_battle.team_b_active_slot END)
  FOR UPDATE;

  IF v_atk.id IS NULL OR v_atk.fainted OR v_def.id IS NULL OR v_def.fainted THEN
    RETURN;
  END IF;

  IF v_status_on THEN
    IF v_atk.flinched THEN
      UPDATE public.battle_slots SET flinched = FALSE WHERE id = v_atk.id;
      PERFORM public._battle_append_event_locked(
        p_battle_id, v_battle.room_id, p_round, 'status_blocked', p_atk_side, NULL,
        NULL, NULL, 0, NULL, FALSE, NULL, format('%s flinched and couldn''t move!', v_atk.pokemon_name)
      );
      RETURN;
    END IF;

    IF v_atk.status = 'sleep' THEN
      IF v_atk.sleep_turns > 0 THEN
        UPDATE public.battle_slots SET sleep_turns = sleep_turns - 1 WHERE id = v_atk.id;
        PERFORM public._battle_append_event_locked(
          p_battle_id, v_battle.room_id, p_round, 'status_blocked', p_atk_side, NULL,
          NULL, NULL, 0, NULL, FALSE, 'sleep', format('%s is fast asleep.', v_atk.pokemon_name)
        );
        RETURN;
      END IF;
      UPDATE public.battle_slots SET status = NULL, sleep_turns = 0 WHERE id = v_atk.id;
      v_atk.status := NULL;
    END IF;

    IF v_atk.status = 'freeze' THEN
      IF public._battle_next_rng_locked(p_battle_id) >= 0.2 THEN
        PERFORM public._battle_append_event_locked(
          p_battle_id, v_battle.room_id, p_round, 'status_blocked', p_atk_side, NULL,
          NULL, NULL, 0, NULL, FALSE, 'freeze', format('%s is frozen solid!', v_atk.pokemon_name)
        );
        RETURN;
      END IF;
      UPDATE public.battle_slots SET status = NULL WHERE id = v_atk.id;
      v_atk.status := NULL;
    END IF;

    IF v_atk.status = 'paralysis' AND public._battle_next_rng_locked(p_battle_id) < 0.25 THEN
      PERFORM public._battle_append_event_locked(
        p_battle_id, v_battle.room_id, p_round, 'status_blocked', p_atk_side, NULL,
        NULL, NULL, 0, NULL, FALSE, 'paralysis', format('%s is paralyzed and can''t move!', v_atk.pokemon_name)
      );
      RETURN;
    END IF;
  END IF;

  IF p_move_index >= 0 AND p_move_index < jsonb_array_length(v_atk.moves) THEN
    v_move := v_atk.moves -> p_move_index;
    v_pp := COALESCE((v_move ->> 'pp')::INTEGER, 0);
  ELSE
    v_pp := 0;
  END IF;

  IF v_move IS NULL OR v_pp <= 0 THEN
    v_move := jsonb_build_object(
      'id', -1, 'name', 'struggle', 'display_name', 'Struggle',
      'type_name', 'typeless', 'damage_class', 'physical', 'power', 50,
      'accuracy', NULL, 'pp', 99, 'is_fallback', TRUE
    );
  ELSE
    UPDATE public.battle_slots
    SET moves = jsonb_set(moves, ARRAY[p_move_index::text, 'pp'], to_jsonb(GREATEST(0, v_pp - 1)))
    WHERE id = v_atk.id;
  END IF;

  v_move_name := LOWER(v_move ->> 'name');
  v_move_disp := v_move ->> 'display_name';
  v_move_type := LOWER(COALESCE(v_move ->> 'type_name', 'normal'));
  v_dmg_class := LOWER(COALESCE(v_move ->> 'damage_class', 'physical'));
  v_power := NULLIF(v_move ->> 'power', '')::INTEGER;
  v_accuracy := NULLIF(v_move ->> 'accuracy', '')::INTEGER;
  v_effect_chance := NULLIF(v_move ->> 'effect_chance', '')::INTEGER;
  v_short_effect := LOWER(COALESCE(v_move ->> 'short_effect', ''));
  v_is_ohko_move := v_move_name IN ('fissure', 'guillotine', 'horn-drill', 'sheer-cold');
  v_is_recoil_move := (
    v_move_name = 'struggle'
    OR v_short_effect LIKE '%recoil%'
    OR v_move_name IN (
      'flare-blitz', 'brave-bird', 'double-edge', 'wood-hammer',
      'wild-charge', 'head-smash', 'wave-crash', 'volt-tackle',
      'take-down', 'submission', 'head-charge', 'chloroblast'
    )
  );

  IF v_abilities_on AND v_atk.ability_name IN ('protean', 'libero') AND v_move_type <> 'typeless' THEN
    UPDATE public.battle_slots SET primary_type = v_move_type, secondary_type = NULL WHERE id = v_atk.id;
    v_atk.primary_type := v_move_type;
    v_atk.secondary_type := NULL;
  END IF;

  PERFORM public._battle_append_event_locked(
    p_battle_id, v_battle.room_id, p_round, 'move_use', p_atk_side, v_def_side,
    v_move_disp, v_move_type, 0, NULL, FALSE, NULL,
    format('%s used %s!', v_atk.pokemon_name, v_move_disp)
  );

  v_no_guard := v_abilities_on AND (v_atk.ability_name = 'no-guard' OR v_def.ability_name = 'no-guard');
  IF NOT v_no_guard AND v_accuracy IS NOT NULL AND v_accuracy < 100 THEN
    IF v_abilities_on AND v_atk.ability_name = 'compound-eyes' THEN v_acc_mult := v_acc_mult * 1.3; END IF;
    IF v_abilities_on AND v_atk.ability_name = 'hustle' AND v_dmg_class = 'physical' THEN v_acc_mult := v_acc_mult * 0.8; END IF;
    IF public._battle_next_rng_locked(p_battle_id) > LEAST(1.0, (v_accuracy / 100.0) * v_acc_mult) THEN
      PERFORM public._battle_append_event_locked(
        p_battle_id, v_battle.room_id, p_round, 'attack_miss', p_atk_side, v_def_side,
        v_move_disp, v_move_type, 0, NULL, FALSE, NULL,
        format('%s''s %s missed!', v_atk.pokemon_name, v_move_disp)
      );
      RETURN;
    END IF;
  END IF;

  IF v_dmg_class = 'status' THEN
    UPDATE public.battle_slots SET successful_moves = successful_moves + 1 WHERE id = v_atk.id;

    IF v_move_name IN ('recover','roost','slack-off','soft-boiled','milk-drink','moonlight','synthesis','morning-sun','shore-up') THEN
      v_heal_amt := LEAST(v_atk.max_hp - v_atk.current_hp, GREATEST(1, FLOOR(v_atk.max_hp * 0.5)::INTEGER));
      UPDATE public.battle_slots SET current_hp = current_hp + v_heal_amt WHERE id = v_atk.id;
      PERFORM public._battle_append_event_locked(
        p_battle_id, v_battle.room_id, p_round, 'heal', p_atk_side, p_atk_side,
        v_move_disp, v_move_type, 0, NULL, FALSE, NULL,
        format('%s restored %s HP!', v_atk.pokemon_name, v_heal_amt)
      );
      RETURN;
    END IF;

    IF v_stages_on AND v_move_name IN ('swords-dance','nasty-plot','tail-glow','dragon-dance','calm-mind','bulk-up','quiver-dance','agility','iron-defense','amnesia','shell-smash') THEN
      IF v_move_name = 'swords-dance' THEN
        v_tmp_stage := LEAST(6, COALESCE((v_atk.stages ->> 'atk')::INTEGER, 0) + 2);
        UPDATE public.battle_slots SET stages = jsonb_set(stages, '{atk}', to_jsonb(v_tmp_stage)) WHERE id = v_atk.id;
      ELSIF v_move_name IN ('nasty-plot', 'tail-glow') THEN
        v_tmp_stage := LEAST(6, COALESCE((v_atk.stages ->> 'spa')::INTEGER, 0) + CASE WHEN v_move_name = 'tail-glow' THEN 3 ELSE 2 END);
        UPDATE public.battle_slots SET stages = jsonb_set(stages, '{spa}', to_jsonb(v_tmp_stage)) WHERE id = v_atk.id;
      ELSIF v_move_name = 'dragon-dance' THEN
        UPDATE public.battle_slots SET stages = jsonb_set(jsonb_set(stages, '{atk}', to_jsonb(LEAST(6, COALESCE((stages ->> 'atk')::INTEGER, 0) + 1))), '{spe}', to_jsonb(LEAST(6, COALESCE((stages ->> 'spe')::INTEGER, 0) + 1))) WHERE id = v_atk.id;
      ELSIF v_move_name = 'calm-mind' THEN
        UPDATE public.battle_slots SET stages = jsonb_set(jsonb_set(stages, '{spa}', to_jsonb(LEAST(6, COALESCE((stages ->> 'spa')::INTEGER, 0) + 1))), '{spd}', to_jsonb(LEAST(6, COALESCE((stages ->> 'spd')::INTEGER, 0) + 1))) WHERE id = v_atk.id;
      ELSIF v_move_name = 'bulk-up' THEN
        UPDATE public.battle_slots SET stages = jsonb_set(jsonb_set(stages, '{atk}', to_jsonb(LEAST(6, COALESCE((stages ->> 'atk')::INTEGER, 0) + 1))), '{def}', to_jsonb(LEAST(6, COALESCE((stages ->> 'def')::INTEGER, 0) + 1))) WHERE id = v_atk.id;
      ELSIF v_move_name = 'quiver-dance' THEN
        UPDATE public.battle_slots SET stages = jsonb_set(jsonb_set(jsonb_set(stages, '{spa}', to_jsonb(LEAST(6, COALESCE((stages ->> 'spa')::INTEGER, 0) + 1))), '{spd}', to_jsonb(LEAST(6, COALESCE((stages ->> 'spd')::INTEGER, 0) + 1))), '{spe}', to_jsonb(LEAST(6, COALESCE((stages ->> 'spe')::INTEGER, 0) + 1))) WHERE id = v_atk.id;
      ELSIF v_move_name = 'agility' THEN
        v_tmp_stage := LEAST(6, COALESCE((v_atk.stages ->> 'spe')::INTEGER, 0) + 2);
        UPDATE public.battle_slots SET stages = jsonb_set(stages, '{spe}', to_jsonb(v_tmp_stage)) WHERE id = v_atk.id;
      ELSIF v_move_name = 'iron-defense' THEN
        v_tmp_stage := LEAST(6, COALESCE((v_atk.stages ->> 'def')::INTEGER, 0) + 2);
        UPDATE public.battle_slots SET stages = jsonb_set(stages, '{def}', to_jsonb(v_tmp_stage)) WHERE id = v_atk.id;
      ELSIF v_move_name = 'amnesia' THEN
        v_tmp_stage := LEAST(6, COALESCE((v_atk.stages ->> 'spd')::INTEGER, 0) + 2);
        UPDATE public.battle_slots SET stages = jsonb_set(stages, '{spd}', to_jsonb(v_tmp_stage)) WHERE id = v_atk.id;
      ELSIF v_move_name = 'shell-smash' THEN
        UPDATE public.battle_slots SET stages = jsonb_build_object(
          'atk', LEAST(6, COALESCE((stages ->> 'atk')::INTEGER, 0) + 2),
          'spa', LEAST(6, COALESCE((stages ->> 'spa')::INTEGER, 0) + 2),
          'spe', LEAST(6, COALESCE((stages ->> 'spe')::INTEGER, 0) + 2),
          'def', GREATEST(-6, COALESCE((stages ->> 'def')::INTEGER, 0) - 1),
          'spd', GREATEST(-6, COALESCE((stages ->> 'spd')::INTEGER, 0) - 1)
        ) WHERE id = v_atk.id;
      END IF;
      PERFORM public._battle_append_event_locked(
        p_battle_id, v_battle.room_id, p_round, 'stat_change', p_atk_side, p_atk_side,
        v_move_disp, v_move_type, 0, NULL, FALSE, NULL,
        format('%s boosted its stats with %s!', v_atk.pokemon_name, v_move_disp)
      );
      RETURN;
    END IF;

    IF v_status_on THEN
      v_inflict_status := CASE
        WHEN v_move_name = 'will-o-wisp' THEN 'burn'
        WHEN v_move_name IN ('thunder-wave', 'glare', 'stun-spore') THEN 'paralysis'
        WHEN v_move_name = 'toxic' THEN 'toxic'
        WHEN v_move_name IN ('poison-powder', 'poison-gas') THEN 'poison'
        WHEN v_move_name IN ('spore', 'sleep-powder', 'hypnosis') THEN 'sleep'
        WHEN v_move_name = 'confuse-ray' THEN 'confusion'
        ELSE NULL
      END;

      IF v_inflict_status IS NOT NULL THEN
        IF (v_inflict_status <> 'confusion' AND v_def.status IS NOT NULL)
           OR (v_inflict_status = 'burn' AND 'fire' IN (v_def.primary_type, COALESCE(v_def.secondary_type,'')))
           OR (v_inflict_status IN ('poison','toxic') AND (v_def.primary_type IN ('poison','steel') OR COALESCE(v_def.secondary_type,'') IN ('poison','steel')))
           OR (v_inflict_status = 'paralysis' AND ('electric' IN (v_def.primary_type, COALESCE(v_def.secondary_type,'')) OR (v_type_eff_on AND public._battle_type_mult('electric', v_def.primary_type, v_def.secondary_type) = 0))) THEN
          PERFORM public._battle_append_event_locked(
            p_battle_id, v_battle.room_id, p_round, 'status_blocked', p_atk_side, v_def_side,
            v_move_disp, v_move_type, 0, NULL, FALSE, v_inflict_status,
            format('It doesn''t affect %s!', v_def.pokemon_name)
          );
          RETURN;
        END IF;

        IF v_inflict_status = 'confusion' THEN
          UPDATE public.battle_slots SET confused_turns = 2 + FLOOR(public._battle_next_rng_locked(p_battle_id) * 3)::INTEGER WHERE id = v_def.id;
        ELSIF v_inflict_status = 'sleep' THEN
          UPDATE public.battle_slots SET status = 'sleep', sleep_turns = 1 + FLOOR(public._battle_next_rng_locked(p_battle_id) * 3)::INTEGER WHERE id = v_def.id;
        ELSE
          UPDATE public.battle_slots SET status = v_inflict_status, toxic_counter = CASE WHEN v_inflict_status = 'toxic' THEN 1 ELSE 0 END WHERE id = v_def.id;
        END IF;

        PERFORM public._battle_append_event_locked(
          p_battle_id, v_battle.room_id, p_round, 'status_inflict', p_atk_side, v_def_side,
          v_move_disp, v_move_type, 0, NULL, FALSE, v_inflict_status,
          format('%s was afflicted with %s!', v_def.pokemon_name, v_inflict_status)
        );
        RETURN;
      END IF;
    END IF;
    RETURN;
  END IF;

  IF v_abilities_on AND v_move_type <> 'typeless' AND (
    (v_def.ability_name = 'levitate' AND v_move_type = 'ground')
    OR (v_def.ability_name IN ('water-absorb','dry-skin','storm-drain') AND v_move_type = 'water')
    OR (v_def.ability_name IN ('volt-absorb','lightning-rod','motor-drive') AND v_move_type = 'electric')
    OR (v_def.ability_name = 'flash-fire' AND v_move_type = 'fire')
    OR (v_def.ability_name = 'sap-sipper' AND v_move_type = 'grass')
  ) THEN
    PERFORM public._battle_append_event_locked(
      p_battle_id, v_battle.room_id, p_round, 'attack_immune', p_atk_side, v_def_side,
      v_move_disp, v_move_type, 0, 0, FALSE, NULL,
      format('%s is immune due to %s!', v_def.pokemon_name, v_def.ability_display_name)
    );
    RETURN;
  END IF;

  v_type_mult := CASE WHEN v_type_eff_on THEN public._battle_type_mult(v_move_type, v_def.primary_type, v_def.secondary_type) ELSE 1.0 END;
  IF v_type_mult = 0 THEN
    PERFORM public._battle_append_event_locked(
      p_battle_id, v_battle.room_id, p_round, 'attack_immune', p_atk_side, v_def_side,
      v_move_disp, v_move_type, 0, 0, FALSE, NULL,
      format('It doesn''t affect %s!', v_def.pokemon_name)
    );
    RETURN;
  END IF;

  IF v_abilities_on AND v_def.ability_name IN ('battle-armor', 'shell-armor') THEN
    v_crit_chance := 0;
  ELSIF COALESCE(v_rules ->> 'battle_mode', 'full') = 'simplified' THEN
    v_crit_chance := 0;
  ELSE
    v_crit_chance := 1.0 / 24.0;
  END IF;
  v_is_crit := public._battle_next_rng_locked(p_battle_id) < v_crit_chance;

  v_atk_stage := CASE WHEN v_stages_on THEN COALESCE((v_atk.stages ->> (CASE WHEN v_dmg_class = 'physical' THEN 'atk' ELSE 'spa' END))::INTEGER, 0) ELSE 0 END;
  v_def_stage := CASE WHEN v_stages_on THEN COALESCE((v_def.stages ->> (CASE WHEN v_dmg_class = 'physical' THEN 'def' ELSE 'spd' END))::INTEGER, 0) ELSE 0 END;
  IF v_is_crit THEN
    v_atk_stage := GREATEST(0, v_atk_stage);
    v_def_stage := LEAST(0, v_def_stage);
  END IF;
  v_setup_stages := GREATEST(0, v_atk_stage) + GREATEST(0, -v_def_stage);

  v_atk_stat := GREATEST(1.0, (CASE WHEN v_dmg_class = 'physical' THEN v_atk.battle_atk ELSE v_atk.battle_spa END)) * public._battle_stage_mult(v_atk_stage);
  v_def_stat := GREATEST(1.0, (CASE WHEN v_dmg_class = 'physical' THEN v_def.battle_def ELSE v_def.battle_spd END)) * public._battle_stage_mult(v_def_stage);

  IF v_abilities_on THEN
    IF v_dmg_class = 'physical' AND v_atk.ability_name IN ('huge-power', 'pure-power') THEN
      v_atk_stat := v_atk_stat * 2.0;
      v_ability_mult := v_ability_mult * 2.0;
    END IF;
    IF v_dmg_class = 'physical' AND v_atk.ability_name = 'hustle' THEN
      v_atk_stat := v_atk_stat * 1.5;
      v_ability_mult := v_ability_mult * 1.5;
    END IF;
    IF v_dmg_class = 'physical' AND v_atk.ability_name = 'guts' AND v_atk.status IS NOT NULL THEN
      v_atk_stat := v_atk_stat * 1.5;
      v_ability_mult := v_ability_mult * 1.5;
    END IF;
    IF v_atk.ability_name = 'defeatist' AND v_atk.current_hp <= (v_atk.max_hp * 0.5) THEN
      v_atk_stat := v_atk_stat * 0.5;
      v_ability_mult := v_ability_mult * 0.5;
    END IF;
    IF v_dmg_class = 'physical' AND v_def.ability_name = 'marvel-scale' AND v_def.status IS NOT NULL THEN
      v_def_stat := v_def_stat * 1.5;
      v_ability_mult := v_ability_mult / 1.5;
    END IF;
  END IF;

  v_weather_neg := NOT v_weather_on OR (v_abilities_on AND (v_atk.ability_name IN ('cloud-nine','air-lock') OR v_def.ability_name IN ('cloud-nine','air-lock')));

  v_move_power := GREATEST(1, COALESCE(v_power, 50));
  IF v_abilities_on THEN
    IF v_atk.ability_name = 'technician' AND v_move_power <= 60 THEN
      v_move_power := v_move_power * 1.5;
      v_ability_mult := v_ability_mult * 1.5;
    END IF;
    IF v_atk.ability_name = 'sheer-force' AND v_effect_chance IS NOT NULL THEN
      v_move_power := v_move_power * 1.3;
      v_ability_mult := v_ability_mult * 1.3;
    END IF;
    IF v_atk.ability_name = 'reckless' AND v_is_recoil_move THEN
      v_move_power := v_move_power * 1.2;
      v_ability_mult := v_ability_mult * 1.2;
    END IF;
    IF v_atk.ability_name = 'water-bubble' AND v_move_type = 'water' THEN
      v_move_power := v_move_power * 2.0;
      v_ability_mult := v_ability_mult * 2.0;
    END IF;
  END IF;

  v_base_dmg := FLOOR((22.0 * v_move_power * v_atk_stat) / GREATEST(1.0, v_def_stat) / 50.0 + 2.0);

  IF NOT v_weather_neg AND v_battle.weather = 'rain' THEN
    IF v_move_type = 'water' THEN v_weather_mult := 1.5; ELSIF v_move_type = 'fire' THEN v_weather_mult := 0.5; END IF;
  ELSIF NOT v_weather_neg AND v_battle.weather = 'sun' THEN
    IF v_move_type = 'fire' THEN v_weather_mult := 1.5; ELSIF v_move_type = 'water' THEN v_weather_mult := 0.5; END IF;
  END IF;
  v_mod := v_mod * v_weather_mult;

  IF v_is_crit THEN
    v_crit_mult := CASE WHEN v_abilities_on AND v_atk.ability_name = 'sniper' THEN 2.25 ELSE 1.5 END;
    v_mod := v_mod * v_crit_mult;
  END IF;

  v_roll := ROUND((0.85 + public._battle_next_rng_locked(p_battle_id) * 0.15)::numeric, 3)::double precision;
  v_mod := v_mod * v_roll;

  IF v_stab_on AND v_move_type <> 'typeless' AND v_move_type IN (v_atk.primary_type, COALESCE(v_atk.secondary_type,'')) THEN
    v_stab_mult := CASE WHEN v_abilities_on AND v_atk.ability_name = 'adaptability' THEN 2.0 ELSE 1.5 END;
    v_mod := v_mod * v_stab_mult;
  END IF;

  v_mod := v_mod * v_type_mult;
  IF v_abilities_on THEN
    IF v_atk.ability_name = 'tinted-lens' AND v_type_mult < 1.0 THEN
      v_mod := v_mod * 2.0;
      v_ability_mult := v_ability_mult * 2.0;
    END IF;
    IF v_def.ability_name = 'thick-fat' AND v_move_type IN ('fire','ice') THEN
      v_mod := v_mod * 0.5;
      v_ability_mult := v_ability_mult * 0.5;
    END IF;
    IF v_def.ability_name IN ('filter','solid-rock','prism-armor') AND v_type_mult > 1.0 THEN
      v_mod := v_mod * 0.75;
      v_ability_mult := v_ability_mult * 0.75;
    END IF;
    IF v_def.ability_name IN ('multiscale','shadow-shield') AND v_def.current_hp = v_def.max_hp THEN
      v_mod := v_mod * 0.5;
      v_ability_mult := v_ability_mult * 0.5;
    END IF;
  END IF;
  IF v_status_on AND v_dmg_class = 'physical' AND v_atk.status = 'burn' AND NOT (v_abilities_on AND v_atk.ability_name = 'guts') THEN
    v_status_mult := 0.5;
    v_mod := v_mod * v_status_mult;
  END IF;

  IF v_is_ohko_move THEN
    v_final_dmg := v_def.current_hp;
  ELSE
    v_final_dmg := GREATEST(1, FLOOR(v_base_dmg * v_mod)::INTEGER);
  END IF;

  IF v_abilities_on AND v_def.ability_name = 'sturdy' AND v_def.current_hp = v_def.max_hp AND v_final_dmg >= v_def.current_hp THEN
    v_final_dmg := GREATEST(0, v_def.current_hp - 1);
    v_sturdy := TRUE;
  END IF;

  -- Anti-desync OHKO Sanity Guard matching client calculateBattleDamage()
  IF NOT v_sturdy
     AND v_def.max_hp > 0
     AND v_final_dmg >= v_def.max_hp
     AND NOT (v_is_crit OR v_type_mult >= 4.0 OR v_is_ohko_move OR v_setup_stages >= 2) THEN
    v_ohko_flagged := TRUE;
    IF v_type_mult <= 1.0 THEN
      v_final_dmg := LEAST(v_final_dmg, GREATEST(1, LEAST(v_def.max_hp - 1, FLOOR(v_def.max_hp * 0.85)::INTEGER)));
    END IF;
  END IF;

  v_dealt := LEAST(v_def.current_hp, v_final_dmg);
  UPDATE public.battle_slots
  SET current_hp = GREATEST(0, current_hp - v_dealt), damage_taken = damage_taken + v_dealt, fainted = (current_hp - v_dealt <= 0)
  WHERE id = v_def.id RETURNING current_hp INTO v_new_hp;

  UPDATE public.battle_slots
  SET damage_dealt = damage_dealt + v_dealt, successful_moves = successful_moves + 1,
      critical_hits = critical_hits + (CASE WHEN v_is_crit THEN 1 ELSE 0 END),
      kos = kos + (CASE WHEN v_new_hp <= 0 THEN 1 ELSE 0 END)
  WHERE id = v_atk.id;

  v_eff_text := CASE
    WHEN NOT v_type_eff_on THEN ''
    WHEN v_type_mult >= 4 THEN ' It''s doubly super effective!'
    WHEN v_type_mult >= 2 THEN ' It''s super effective!'
    WHEN v_type_mult <= 0.25 THEN ' It''s barely effective...'
    WHEN v_type_mult < 1 THEN ' It''s not very effective...'
    ELSE ''
  END;

  v_breakdown := jsonb_build_object(
    'base', v_base_dmg,
    'stab', v_stab_mult,
    'typeMult', v_type_mult,
    'abilityMult', ROUND(v_ability_mult::numeric, 3),
    'statusMult', v_status_mult,
    'weatherMult', v_weather_mult,
    'crit', v_crit_mult,
    'roll', v_roll,
    'finalDamage', v_dealt,
    'ohkoFlagged', v_ohko_flagged
  );

  PERFORM public._battle_append_event_locked(
    p_battle_id, v_battle.room_id, p_round, 'attack_hit', p_atk_side, v_def_side,
    v_move_disp, v_move_type, v_dealt, v_type_mult::numeric, v_is_crit, NULL,
    trim(format('%s dealt %s dmg to %s!%s%s%s',
      v_move_disp, v_dealt, v_def.pokemon_name,
      CASE WHEN v_is_crit THEN ' Critical hit!' ELSE '' END,
      v_eff_text,
      CASE WHEN v_sturdy THEN format(' %s endured with Sturdy!', v_def.pokemon_name) ELSE '' END
    ))
  );

  -- Attach auditable damage_breakdown payload to the just-inserted attack_hit event
  UPDATE public.battle_events
  SET damage_breakdown = v_breakdown
  WHERE id = (
    SELECT id FROM public.battle_events
    WHERE battle_id = p_battle_id AND event_type = 'attack_hit'
    ORDER BY seq DESC
    LIMIT 1
  );

  IF (v_short_effect LIKE '%drains%' OR v_move_name IN ('giga-drain','drain-punch','leech-life','horn-leech','bitter-blade')) AND v_dealt > 0 THEN
    v_heal_amt := LEAST(v_atk.max_hp - v_atk.current_hp, GREATEST(1, FLOOR(v_dealt * 0.5)::INTEGER));
    IF v_heal_amt > 0 THEN
      UPDATE public.battle_slots SET current_hp = LEAST(max_hp, current_hp + v_heal_amt) WHERE id = v_atk.id;
      PERFORM public._battle_append_event_locked(
        p_battle_id, v_battle.room_id, p_round, 'heal', p_atk_side, p_atk_side,
        v_move_disp, v_move_type, 0, NULL, FALSE, NULL,
        format('%s drained %s HP!', v_atk.pokemon_name, v_heal_amt)
      );
    END IF;
  END IF;

  IF v_is_recoil_move AND v_dealt > 0 THEN
    v_recoil := CASE
      WHEN v_move_name = 'struggle' THEN GREATEST(1, FLOOR(v_atk.max_hp * 0.25)::INTEGER)
      WHEN v_move_name IN ('head-smash', 'chloroblast') THEN GREATEST(1, FLOOR(v_dealt * 0.5)::INTEGER)
      ELSE GREATEST(1, FLOOR(v_dealt * 0.33)::INTEGER)
    END;
    UPDATE public.battle_slots
    SET current_hp = GREATEST(0, current_hp - LEAST(current_hp, v_recoil)),
        damage_taken = damage_taken + LEAST(current_hp, v_recoil),
        fainted = (current_hp - LEAST(current_hp, v_recoil) <= 0)
    WHERE id = v_atk.id;
    PERFORM public._battle_append_event_locked(
      p_battle_id, v_battle.room_id, p_round, 'recoil', p_atk_side, p_atk_side,
      v_move_disp, v_move_type, v_recoil, NULL, FALSE, NULL,
      format('%s was hit by recoil (-%s HP)!', v_atk.pokemon_name, v_recoil)
    );
  END IF;

  IF v_status_on AND v_new_hp > 0 AND v_def.status IS NULL AND NOT (v_abilities_on AND (v_atk.ability_name = 'sheer-force' OR v_def.ability_name = 'shield-dust')) THEN
    v_sec_status := CASE
      WHEN v_short_effect LIKE '%chance to burn%' THEN 'burn'
      WHEN v_short_effect LIKE '%chance to paralyze%' THEN 'paralysis'
      WHEN v_short_effect LIKE '%chance to badly poison%' THEN 'toxic'
      WHEN v_short_effect LIKE '%chance to poison%' THEN 'poison'
      WHEN v_short_effect LIKE '%chance to freeze%' THEN 'freeze'
      ELSE NULL
    END;
    v_sec_chance := COALESCE(v_effect_chance, 0) * (CASE WHEN v_abilities_on AND v_atk.ability_name = 'serene-grace' THEN 2 ELSE 1 END);
    IF v_sec_status IS NOT NULL AND v_sec_chance > 0 AND public._battle_next_rng_locked(p_battle_id) < (LEAST(100, v_sec_chance) / 100.0) THEN
      UPDATE public.battle_slots SET status = v_sec_status WHERE id = v_def.id;
      PERFORM public._battle_append_event_locked(
        p_battle_id, v_battle.room_id, p_round, 'status_inflict', p_atk_side, v_def_side,
        v_move_disp, v_move_type, 0, NULL, FALSE, v_sec_status,
        format('%s was afflicted with %s!', v_def.pokemon_name, v_sec_status)
      );
    END IF;
  END IF;

  IF v_new_hp <= 0 THEN
    PERFORM public._battle_append_event_locked(
      p_battle_id, v_battle.room_id, p_round, 'faint', p_atk_side, v_def_side,
      NULL, NULL, 0, NULL, FALSE, NULL, format('%s fainted!', v_def.pokemon_name)
    );
    IF v_abilities_on AND v_stages_on AND v_atk.ability_name = 'moxie' THEN
      UPDATE public.battle_slots SET stages = jsonb_set(stages, '{atk}', to_jsonb(LEAST(6, COALESCE((stages ->> 'atk')::INTEGER, 0) + 1)))
      WHERE id = v_atk.id AND NOT fainted;
    END IF;
  END IF;
END;
$$;
