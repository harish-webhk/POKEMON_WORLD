import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  POKEMON_ANIMATION_TYPES,
  classifyEffectivenessBanner,
  getTypeEffectTheme,
  resolveMoveAnimationMeta,
} from '../src/components/battle/animations/typeEffectConfig.js';
import TypeEffectRenderer from '../src/components/battle/animations/TypeEffectRenderer.jsx';
import ProjectileEffect from '../src/components/battle/animations/ProjectileEffect.jsx';
import PokemonAttackAnimation from '../src/components/battle/animations/PokemonAttackAnimation.jsx';
import PokemonHitReaction from '../src/components/battle/animations/PokemonHitReaction.jsx';
import CriticalHitEffect from '../src/components/battle/animations/CriticalHitEffect.jsx';
import ProtectShieldEffect from '../src/components/battle/animations/ProtectShieldEffect.jsx';
import DamageNumber from '../src/components/battle/animations/DamageNumber.jsx';
import HPBarAnimation from '../src/components/battle/animations/HPBarAnimation.jsx';
import PokemonFaintAnimation from '../src/components/battle/animations/PokemonFaintAnimation.jsx';
import BattleVictorySequence from '../src/components/battle/animations/BattleVictorySequence.jsx';
import BattleDefeatSequence from '../src/components/battle/animations/BattleDefeatSequence.jsx';
import Arena2DBattlefield from '../src/components/arena2d/Arena2DBattlefield.jsx';
import Arena2DLiveBattle from '../src/components/arena2d/Arena2DLiveBattle.jsx';
import PokemonBattleArena from '../src/pages/PokemonBattleArena.jsx';
import {
  createArena2DBattleState,
  fireArena2DMove,
  stepArena2DBattle,
  triggerArena2DProtect,
} from '../src/arena2d/arena2dBattleEngine.js';
import { getStarterPokemonRoster } from '../src/arena2d/arena2dProgression.js';
import { buildTypeMatrix } from '../src/utils/typeEffectiveness.js';

const TEST_MATRIX = buildTypeMatrix([
  { attacking_type: 'water', defending_type: 'fire', multiplier: 2 },
  { attacking_type: 'fire', defending_type: 'grass', multiplier: 2 },
  { attacking_type: 'electric', defending_type: 'ground', multiplier: 0 },
]);

describe('Cinematic Battle Animation System', () => {
  it('supports all 18 Pokémon types and distinct move metadata classification', () => {
    expect(POKEMON_ANIMATION_TYPES).toHaveLength(18);
    for (const typeName of POKEMON_ANIMATION_TYPES) {
      const theme = getTypeEffectTheme(typeName);
      expect(theme.type).toBe(typeName);
      expect(theme.primary).toBeTruthy();
      expect(theme.glow).toBeTruthy();

      const markup = renderToStaticMarkup(
        createElement(TypeEffectRenderer, {
          moveType: typeName,
          variant: 'projectile',
          size: 48,
        })
      );
      expect(markup).toContain(`data-type="${typeName}"`);
    }

    const shuriken = resolveMoveAnimationMeta({
      moveName: 'Water Shuriken',
      moveType: 'water',
      damageClass: 'special',
    });
    expect(shuriken.delivery).toBe('multi_hit');
    expect(shuriken.isMultiHit).toBe(true);
    expect(shuriken.motif).toBe('shuriken');

    const beam = resolveMoveAnimationMeta({
      moveName: 'Flamethrower',
      moveType: 'fire',
      damageClass: 'special',
    });
    expect(beam.delivery).toBe('beam');
    expect(beam.motif).toBe('fireball');

    const aoe = resolveMoveAnimationMeta({
      moveName: 'Leaf Storm',
      moveType: 'grass',
      damageClass: 'special',
    });
    expect(aoe.delivery).toBe('aoe');
    expect(aoe.motif).toBe('leaf');

    const protect = resolveMoveAnimationMeta({
      moveName: 'Protect',
      moveType: 'normal',
      damageClass: 'status',
    });
    expect(protect.delivery).toBe('protect');
  });

  it('classifies critical, effectiveness, immunity, miss, and protect banners accurately', () => {
    expect(classifyEffectivenessBanner({ isCrit: true, effectiveness: 2 })).toEqual([
      { text: 'CRITICAL HIT!', tone: 'crit' },
      { text: 'SUPER EFFECTIVE!', tone: 'super' },
    ]);
    expect(classifyEffectivenessBanner({ effectiveness: 0.5 })).toEqual([
      { text: 'NOT VERY EFFECTIVE!', tone: 'resist' },
    ]);
    expect(classifyEffectivenessBanner({ isImmune: true })).toEqual([
      { text: 'IT HAD NO EFFECT!', tone: 'immune' },
    ]);
    expect(classifyEffectivenessBanner({ isProtected: true })).toEqual([
      { text: 'PROTECTED!', tone: 'guard' },
    ]);
    expect(classifyEffectivenessBanner({ isMissed: true })).toEqual([
      { text: 'MISSED!', tone: 'miss' },
    ]);
  });

  it('renders reusable animation primitives cleanly in SSR', () => {
    const projHtml = renderToStaticMarkup(
      createElement(ProjectileEffect, {
        projectile: {
          id: 'p1',
          moveName: 'Water Shuriken',
          moveType: 'water',
          damageClass: 'special',
          actorSide: 'A',
          targetSide: 'B',
        },
      })
    );
    expect(projHtml).toContain('stage-projectile-flight');
    expect(projHtml).toContain('data-motif="shuriken"');

    const dmgHtml = renderToStaticMarkup(
      createElement(DamageNumber, {
        eventKey: 'e1',
        damage: 72,
        effectiveness: 2,
        isCrit: true,
      })
    );
    expect(dmgHtml).toContain('-72');
    expect(dmgHtml).toContain('CRITICAL HIT!');
    expect(dmgHtml).toContain('SUPER EFFECTIVE!');

    const shieldHtml = renderToStaticMarkup(
      createElement(ProtectShieldEffect, {
        active: true,
        rippling: true,
        showBadge: true,
        label: 'PROTECTED!',
      })
    );
    expect(shieldHtml).toContain('protect-shield-effect');
    expect(shieldHtml).toContain('protect-shield-ripple');
    expect(shieldHtml).toContain('PROTECTED!');

    const hpHtml = renderToStaticMarkup(
      createElement(HPBarAnimation, { currentHp: 83, maxHp: 155 })
    );
    expect(hpHtml).toContain('role="progressbar"');
    expect(hpHtml).toContain('aria-valuenow="83"');

    const faintHtml = renderToStaticMarkup(
      createElement(
        PokemonFaintAnimation,
        { fainted: true, pokemonName: 'Charizard' },
        createElement('span', null, 'Sprite')
      )
    );
    expect(faintHtml).toContain('pokemon-faint-animation');
    expect(faintHtml).toContain('Charizard Fainted');

    const atkHitHtml = renderToStaticMarkup(
      createElement(
        PokemonAttackAnimation,
        { active: true, side: 'A', moveType: 'electric', isChargeMove: true },
        createElement(
          PokemonHitReaction,
          { hitEvent: { id: 'h1', moveType: 'fire', isCrit: true }, side: 'A' },
          createElement('span', null, 'Unit')
        )
      )
    );
    expect(atkHitHtml).toContain('attack-aura-highlight');
    expect(atkHitHtml).toContain('pokemon-hit-reaction');

    const critHtml = renderToStaticMarkup(
      createElement(CriticalHitEffect, { active: true, triggerKey: 'c1' })
    );
    expect(critHtml).toContain('critical-hit-effect');

    const winHtml = renderToStaticMarkup(
      createElement(BattleVictorySequence, {
        winnerName: 'Trainer Ash',
        pokemon: { displayName: 'Greninja' },
      })
    );
    expect(winHtml).toContain('VICTORY!');
    expect(winHtml).toContain('Greninja stands triumphant!');

    const loseHtml = renderToStaticMarkup(
      createElement(BattleDefeatSequence, {
        winnerName: 'PokéBot',
        pokemon: { displayName: 'Charizard' },
      })
    );
    expect(loseHtml).toContain('DEFEAT');
  });

  it('tracks non-intrusive Protect ripple and hit telemetry in Arena 2D engine and renders battlefield + ArenaBattle cleanly', () => {
    const starters = getStarterPokemonRoster();
    const state = createArena2DBattleState({
      teamA: [{ pokemon_id: 6, pokemon: starters[0] }],
      teamB: [{ pokemon_id: 9, pokemon: starters[1] }],
      arenaKey: 'seaside',
      vsCpu: true,
      cpuDifficulty: 'normal',
      typeMatrix: TEST_MATRIX,
      seed: 'anim-test-2d',
    });

    const unitB = state.teamB[0];
    const hpBefore = unitB.currentHp;
    const protRes = triggerArena2DProtect(state, 'B');
    expect(protRes.ok).toBe(true);
    expect(unitB.protectRemainingMs).toBeGreaterThan(0);

    // Move unit A close and fire a move -> blocked cleanly with protectRippleMs set, HP intact
    state.teamA[0].position.x = unitB.position.x - 90;
    state.teamA[0].position.y = unitB.position.y;
    const moveRes = fireArena2DMove(state, 'A', 0);
    expect(moveRes.ok).toBe(true);
    stepArena2DBattle(state, 120, {});
    expect(unitB.currentHp).toBe(hpBefore);

    const bfHtml = renderToStaticMarkup(
      createElement(Arena2DBattlefield, {
        fighterA: state.teamA[0],
        fighterB: state.teamB[0],
        environment: state.environment,
        projectiles: state.projectiles,
        effects: state.effects,
        popups: state.popups,
        cameraShakeMs: 120,
      })
    );
    expect(bfHtml).toContain('animate-battle-crit-shake');
    expect(bfHtml).toContain('protect-shield-effect');

    const live2dHtml = renderToStaticMarkup(
      createElement(Arena2DLiveBattle, {
        teamA: [{ pokemon_id: 6, pokemon: starters[0] }],
        teamB: [{ pokemon_id: 9, pokemon: starters[1] }],
        arenaKey: 'seaside',
        typeMatrix: TEST_MATRIX,
      })
    );
    expect(live2dHtml).toContain('PROTECT');
    expect(live2dHtml).toContain('[H]');

    const turnArenaHtml = renderToStaticMarkup(
      createElement(PokemonBattleArena, {
        battle: {
          battleMatch: { id: 'b1', phase: 'battle', current_round: 1, winner_side: null },
          teamASlots: [
            {
              slot_number: 1,
              pokemon_id: 6,
              pokemon_name: 'Charizard',
              primary_type: 'fire',
              secondary_type: 'flying',
              current_hp: 150,
              max_hp: 150,
              fainted: false,
              ability_display_name: 'Blaze',
              moves: [
                { id: 53, name: 'flamethrower', display_name: 'Flamethrower', type_name: 'fire', damage_class: 'special', power: 90, accuracy: 100, pp: 15, max_pp: 15 },
              ],
            },
          ],
          teamBSlots: [
            {
              slot_number: 1,
              pokemon_id: 9,
              pokemon_name: 'Blastoise',
              primary_type: 'water',
              current_hp: 160,
              max_hp: 160,
              fainted: false,
              ability_display_name: 'Torrent',
              moves: [],
            },
          ],
          mySlots: [
            {
              slot_number: 1,
              pokemon_id: 6,
              pokemon_name: 'Charizard',
              primary_type: 'fire',
              secondary_type: 'flying',
              current_hp: 150,
              max_hp: 150,
              fainted: false,
              ability_display_name: 'Blaze',
              moves: [
                { id: 53, name: 'flamethrower', display_name: 'Flamethrower', type_name: 'fire', damage_class: 'special', power: 90, accuracy: 100, pp: 15, max_pp: 15 },
              ],
            },
          ],
          oppSlots: [
            {
              slot_number: 1,
              pokemon_id: 9,
              pokemon_name: 'Blastoise',
              primary_type: 'water',
              current_hp: 160,
              max_hp: 160,
              fainted: false,
              ability_display_name: 'Torrent',
              moves: [],
            },
          ],
          myActiveSlot: {
            slot_number: 1,
            pokemon_id: 6,
            pokemon_name: 'Charizard',
            primary_type: 'fire',
            secondary_type: 'flying',
            current_hp: 150,
            max_hp: 150,
            fainted: false,
            ability_display_name: 'Blaze',
            moves: [
              { id: 53, name: 'flamethrower', display_name: 'Flamethrower', type_name: 'fire', damage_class: 'special', power: 90, accuracy: 100, pp: 15, max_pp: 15 },
            ],
          },
          oppActiveSlot: {
            slot_number: 1,
            pokemon_id: 9,
            pokemon_name: 'Blastoise',
            primary_type: 'water',
            current_hp: 160,
            max_hp: 160,
            fainted: false,
            ability_display_name: 'Torrent',
            moves: [],
          },
          mySide: 'A',
          oppSide: 'B',
          events: [],
        },
        roomId: 'room-1',
      })
    );
    expect(turnArenaHtml).toContain('Flamethrower');
    expect(turnArenaHtml).toContain('role="progressbar"');
  });
});
