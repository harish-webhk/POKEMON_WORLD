import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  CLASH_PHASES,
  DUEL_STRIKE_STAGES,
  getClashTimelineSteps,
  getSpeedDurationFactor,
  mapPhaseToStrikeStage,
} from '../src/components/battle/clash/CardClashAnimationController.js';
import BattlePokemonCard from '../src/components/battle/clash/BattlePokemonCard.jsx';
import ImpactShockwave from '../src/components/battle/clash/ImpactShockwave.jsx';

const readSrc = (rel) => readFileSync(resolve(process.cwd(), rel), 'utf8');

describe('/comparison/* Duel Strike Choreography & Synced SFX', () => {
  it('enforces exact phase durations (0-180ms charge, 180-340ms lunge, 340-560ms impact+45ms hitstop, 560-700ms settle) and 1x/2x/3x speed scaling', () => {
    expect(getSpeedDurationFactor(1)).toBe(1.0);
    expect(getSpeedDurationFactor(2)).toBe(0.65);
    expect(getSpeedDurationFactor(3)).toBe(0.42);

    const steps1x = getClashTimelineSteps({ winnerSide: 'left', speedMultiplier: 1, viewerLost: false });
    const byPhase = Object.fromEntries(steps1x.map((s) => [s.phase, s]));
    expect(byPhase[CLASH_PHASES.REVEAL]).toMatchObject({ atMs: 0, stage: 'charge', sound: 'chargeTick' });
    expect(byPhase[CLASH_PHASES.WINNER_ATTACK]).toMatchObject({ atMs: 180, stage: 'lunge' });
    expect(byPhase[CLASH_PHASES.IMPACT]).toMatchObject({ atMs: 340, stage: 'impact', sound: 'attackHit' });
    expect(byPhase[CLASH_PHASES.LOSER_SHATTER]).toMatchObject({ atMs: 385, stage: 'impact' }); // 45ms hitstop
    expect(byPhase[CLASH_PHASES.VICTORY]).toMatchObject({ atMs: 560, stage: 'settle', sound: 'classicWin' });
    expect(byPhase[CLASH_PHASES.ROUND_RESULT]).toMatchObject({ atMs: 700, stage: 'settle' });

    const steps2x = getClashTimelineSteps({ winnerSide: 'right', speedMultiplier: 2, viewerLost: true });
    expect(steps2x[steps2x.length - 1].atMs).toBe(Math.round(700 * 0.65));

    const steps3x = getClashTimelineSteps({ winnerSide: 'right', speedMultiplier: 3, viewerLost: true });
    expect(steps3x[steps3x.length - 1].atMs).toBe(Math.round(700 * 0.42));

    expect(mapPhaseToStrikeStage(CLASH_PHASES.IDLE)).toBe(DUEL_STRIKE_STAGES.IDLE);
    expect(mapPhaseToStrikeStage(CLASH_PHASES.WINNER_CHARGE)).toBe(DUEL_STRIKE_STAGES.CHARGE);
    expect(mapPhaseToStrikeStage(CLASH_PHASES.WINNER_ATTACK)).toBe(DUEL_STRIKE_STAGES.LUNGE);
    expect(mapPhaseToStrikeStage(CLASH_PHASES.IMPACT)).toBe(DUEL_STRIKE_STAGES.IMPACT);
    expect(mapPhaseToStrikeStage(CLASH_PHASES.ROUND_RESULT)).toBe(DUEL_STRIKE_STAGES.SETTLE);
  });

  it('elevates winning card to z-30 during charge/lunge, mirrors P1/P2 lunge animations, clears transforms on settle, and honors reduced-motion', () => {
    const sampleMon = { display_name: 'Rayquaza', primary_type: 'dragon' };

    const chargeHtml = renderToStaticMarkup(
      createElement(BattlePokemonCard, {
        side: 'left',
        pokemon: sampleMon,
        role: 'winner',
        phase: CLASH_PHASES.WINNER_CHARGE,
        strikeStage: DUEL_STRIKE_STAGES.CHARGE,
        speedMultiplier: 1,
        reducedMotion: false,
      })
    );
    expect(chargeHtml).toContain('z-30');
    expect(chargeHtml).toContain('animate-duel-charge');
    expect(chargeHtml).toContain('scale(1.18)');

    const p1LungeHtml = renderToStaticMarkup(
      createElement(BattlePokemonCard, {
        side: 'left',
        pokemon: sampleMon,
        role: 'winner',
        phase: CLASH_PHASES.WINNER_ATTACK,
        strikeStage: DUEL_STRIKE_STAGES.LUNGE,
        reducedMotion: false,
      })
    );
    expect(p1LungeHtml).toContain('z-30');
    expect(p1LungeHtml).toContain('animate-duel-lunge-right');

    const p2LungeHtml = renderToStaticMarkup(
      createElement(BattlePokemonCard, {
        side: 'right',
        pokemon: sampleMon,
        role: 'winner',
        phase: CLASH_PHASES.WINNER_ATTACK,
        strikeStage: DUEL_STRIKE_STAGES.LUNGE,
        reducedMotion: false,
      })
    );
    expect(p2LungeHtml).toContain('z-30');
    expect(p2LungeHtml).toContain('animate-duel-lunge-left');

    const settleHtml = renderToStaticMarkup(
      createElement(BattlePokemonCard, {
        side: 'left',
        pokemon: sampleMon,
        role: 'winner',
        phase: CLASH_PHASES.ROUND_RESULT,
        strikeStage: DUEL_STRIKE_STAGES.SETTLE,
        reducedMotion: false,
      })
    );
    expect(settleHtml).toContain('translate3d(0, 0, 0) scale(1)');
    expect(settleHtml).not.toContain('animate-duel-lunge');
    expect(settleHtml).toContain('Winner');

    const reducedHtml = renderToStaticMarkup(
      createElement(BattlePokemonCard, {
        side: 'left',
        pokemon: sampleMon,
        role: 'winner',
        phase: CLASH_PHASES.WINNER_ATTACK,
        strikeStage: DUEL_STRIKE_STAGES.LUNGE,
        reducedMotion: true,
      })
    );
    expect(reducedHtml).not.toContain('animate-duel-lunge');
    expect(reducedHtml).not.toContain('animate-duel-charge');
  });

  it('renders expanding impact ring + 8 directional spark rays over loser card and defines GPU-only keyframes & pl-dock-clearance', () => {
    const impactHtml = renderToStaticMarkup(
      createElement(ImpactShockwave, {
        phase: CLASH_PHASES.IMPACT,
        winnerSide: 'left',
        attackTheme: { primary: '#f97316', core: '#fef08a' },
        reducedMotion: false,
      })
    );
    expect(impactHtml).toContain('data-testid="duel-impact-burst"');
    expect(impactHtml).toContain('animate-duel-impact-ring');
    expect(impactHtml.match(/animate-duel-impact-spark/g)?.length).toBe(8);
    expect(impactHtml).toContain('pointer-events-none');

    const css = readSrc('src/styles/index.css');
    expect(css).toContain('@keyframes duelChargeVibrate');
    expect(css).toContain('translate3d(-2.5px, -1.5px, 0)');
    expect(css).toContain('scale(1.18)');
    expect(css).toContain('@keyframes duelLungeRight');
    expect(css).toContain('@keyframes duelLungeLeft');
    expect(css).toContain('rotate(5deg)');
    expect(css).toContain('rotate(-5deg)');
    expect(css).toContain('@keyframes duelImpactRing');
    expect(css).toContain('@keyframes duelImpactSpark');

    const classicViewSrc = readSrc('src/components/battle/classic/ClassicBattleView.jsx');
    expect(classicViewSrc).toContain('pl-dock-clearance');
  });
});
