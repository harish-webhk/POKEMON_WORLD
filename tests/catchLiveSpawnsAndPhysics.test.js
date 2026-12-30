import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  isAlternateForm,
  createEncounterIndex,
  generateEncounters,
} from '../src/catch/world/habitatEngine.js';
import { GENERATION_RANGES } from '../src/data/nationalDex1025.js';
import {
  MIN_THROW_DRAG_PX,
  CURVEBALL_SPIN_THRESHOLD,
  CURVEBALL_MULTIPLIER,
  DEPTH_TARGET_PROFILES,
  evaluatePrecisionRing,
  getRingColorMeta,
  computeSpinChargeFromSamples,
  computeThrowFromPointerSamples,
  evaluateThrowOutcome,
  sampleBallArcPosition,
} from '../src/catch/throwPhysicsEngine.js';
import { computeCaptureChance, resolveCaptureLocally } from '../src/catch/world/captureEngine.js';

function buildFull1025SupabaseCatalog() {
  const types = [
    'grass', 'fire', 'water', 'electric', 'psychic', 'ghost', 'dragon', 'steel',
    'fairy', 'dark', 'fighting', 'rock', 'ground', 'ice', 'bug', 'flying', 'poison', 'normal',
  ];
  const rows = [];
  for (let id = 1; id <= 1025; id += 1) {
    rows.push({
      id,
      species_id: id,
      name: `pokemon-${id}`,
      display_name: `Pokemon #${id}`,
      primary_type: types[id % types.length],
      secondary_type: id % 3 === 0 ? types[(id + 5) % types.length] : null,
      is_legendary: id === 150 || id === 483 || id === 1007,
      is_mythical: id === 151 || id === 493 || id === 1025,
      // Real Supabase `pokemon_catalogue_view` uses form_classification = 'default'!
      form_classification: 'default',
      base_stat_total: 320 + (id % 280),
      official_artwork_url: null,
    });
  }
  return rows;
}

describe('PokéCatch Gen 1–9 Live Spawns (Full 1,025 Dex, Zero 0-Nearby)', () => {
  it('accepts Supabase form_classification="default" as base species while rejecting mega/gmax/regional', () => {
    expect(isAlternateForm({ form_classification: 'default' })).toBe(false);
    expect(isAlternateForm({ form_classification: 'standard' })).toBe(false);
    expect(isAlternateForm({ form_classification: 'base' })).toBe(false);
    expect(isAlternateForm({ form_classification: '' })).toBe(false);
    expect(isAlternateForm({ form_classification: 'mega' })).toBe(true);
    expect(isAlternateForm({ form_classification: 'gmax' })).toBe(true);
    expect(isAlternateForm({ form_classification: 'regional' })).toBe(true);
  });

  it('spawns 5 live encounters in EVERY generation (Gen 1–9) with strict Dex bounds and zero 0-nearby', () => {
    const catalog = buildFull1025SupabaseCatalog();
    const index = createEncounterIndex(catalog);

    for (const gen of GENERATION_RANGES) {
      const spawns = generateEncounters(
        index,
        { destinationId: gen.id, season: 'spring', weather: 'sunny', timeSlot: 'afternoon' },
        5,
        { explorationLevel: 4, caughtSpeciesIds: new Set() }
      );
      expect(spawns.length).toBe(5);
      for (const sp of spawns) {
        expect(sp.species_id).toBeGreaterThanOrEqual(gen.minDex);
        expect(sp.species_id).toBeLessThanOrEqual(gen.maxDex);
        expect(['near', 'mid', 'far']).toContain(sp.distanceTier);
        expect(sp.level).toBeGreaterThanOrEqual(1);
        expect(sp.level).toBeLessThanOrEqual(50);
        expect(sp.cp).toBeGreaterThan(0);
        expect(typeof sp.zTarget).toBe('number');
      }
    }
  });

  it('prioritizes uncollected species in Gen 4 (Sinnoh) and never leaks Kanto #131 Lapras', () => {
    const catalog = buildFull1025SupabaseCatalog();
    const index = createEncounterIndex(catalog);
    const caughtSinnoh = new Set();
    for (let id = 387; id <= 480; id += 1) caughtSinnoh.add(id);

    const spawns = generateEncounters(
      index,
      { destinationId: 'gen-4', season: 'winter', weather: 'snow', timeSlot: 'night' },
      5,
      { explorationLevel: 6, caughtSpeciesIds: caughtSinnoh }
    );
    expect(spawns.length).toBe(5);
    expect(spawns.every((sp) => sp.species_id >= 387 && sp.species_id <= 493)).toBe(true);
    expect(spawns.some((sp) => sp.species_id === 131)).toBe(false);
    const uncollectedHits = spawns.filter((sp) => !caughtSinnoh.has(sp.species_id)).length;
    expect(uncollectedHits).toBeGreaterThanOrEqual(3);
  });

  it('strips baked-in Pokémon backdrop images from WorldAtmosphereOverlay.jsx', () => {
    const overlaySrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/catch/WorldAtmosphereOverlay.jsx'),
      'utf8'
    );
    expect(overlaySrc).not.toMatch(/backdropImage/);
    expect(overlaySrc).not.toMatch(/<img\b/);
    expect(overlaySrc).not.toMatch(/zone-frostpeak-cavern/);
  });
});

describe('PokéCatch Real Manual Throw Physics (Drag, Spin/Curveball, Distance & Ring)', () => {
  it('completely rejects plain clicks / tiny taps (no click-to-auto-catch)', () => {
    const clickAttempt = computeThrowFromPointerSamples({
      startPoint: { x: 200, y: 600, t: 1000 },
      endPoint: { x: 202, y: 595, t: 1040 },
      samples: [
        { x: 200, y: 600, t: 1000 },
        { x: 202, y: 595, t: 1040 },
      ],
      spinCharge: 0,
    });
    expect(clickAttempt.validThrow).toBe(false);
    expect(MIN_THROW_DRAG_PX).toBeGreaterThanOrEqual(30);
  });

  it('resolves weak upward flick as SHORT miss (consumes ball, does not hit)', () => {
    const samples = [
      { x: 200, y: 600, t: 1000 },
      { x: 200, y: 572, t: 1080 },
      { x: 200, y: 548, t: 1160 },
    ];
    const weakThrow = computeThrowFromPointerSamples({
      startPoint: samples[0],
      endPoint: samples[2],
      samples,
      spinCharge: 0,
    });
    expect(weakThrow.validThrow).toBe(true);
    const result = evaluateThrowOutcome({
      throwInput: weakThrow,
      distanceTier: 'far',
      anchorX: 0,
      pokemonAttacking: false,
      isMasterBall: false,
    });
    expect(result.isHit).toBe(false);
    expect(result.outcome).toBe('short');
  });

  it('resolves calibrated straight swipe onto mid-range target as HIT with ring precision bonus', () => {
    const samples = [
      { x: 200, y: 600, t: 1000 },
      { x: 200, y: 525, t: 1050 },
      { x: 200, y: 445, t: 1100 },
    ];
    const calibratedThrow = computeThrowFromPointerSamples({
      startPoint: samples[0],
      endPoint: samples[2],
      samples,
      spinCharge: 0,
    });
    expect(calibratedThrow.validThrow).toBe(true);
    expect(calibratedThrow.isCurveball).toBe(false);

    const outcome = evaluateThrowOutcome({
      throwInput: calibratedThrow,
      distanceTier: 'mid',
      anchorX: 0,
      pokemonAttacking: false,
      isMasterBall: false,
    });
    expect(outcome.isHit).toBe(true);
    expect(outcome.outcome).toBe('hit');
    const precision = evaluatePrecisionRing(0.25, outcome.hitOffsetNormalized);
    expect(precision.tier).toBe('excellent');
    expect(precision.multiplier).toBe(1.85);
  });

  it('resolves wild horizontal throw as WIDE miss, excessive throw on near target as OVER, and attacking target as DEFLECTED', () => {
    const wideSamples = [
      { x: 200, y: 600, t: 1000 },
      { x: 380, y: 525, t: 1050 },
      { x: 560, y: 445, t: 1100 },
    ];
    const wideThrow = computeThrowFromPointerSamples({
      startPoint: wideSamples[0],
      endPoint: wideSamples[2],
      samples: wideSamples,
      spinCharge: 0,
      viewportWidth: 1000,
    });
    const wideRes = evaluateThrowOutcome({
      throwInput: wideThrow,
      distanceTier: 'mid',
      anchorX: 0,
    });
    expect(wideRes.isHit).toBe(false);
    expect(wideRes.outcome).toBe('wide_right');

    const overSamples = [
      { x: 200, y: 600, t: 1000 },
      { x: 200, y: 380, t: 1040 },
      { x: 200, y: 120, t: 1080 },
    ];
    const overThrow = computeThrowFromPointerSamples({
      startPoint: overSamples[0],
      endPoint: overSamples[2],
      samples: overSamples,
      spinCharge: 0,
    });
    const overRes = evaluateThrowOutcome({
      throwInput: overThrow,
      distanceTier: 'near',
      anchorX: 0,
    });
    expect(overRes.isHit).toBe(false);
    expect(overRes.outcome).toBe('over');

    const midSamples = [
      { x: 200, y: 600, t: 1000 },
      { x: 200, y: 525, t: 1050 },
      { x: 200, y: 445, t: 1100 },
    ];
    const midThrow = computeThrowFromPointerSamples({
      startPoint: midSamples[0],
      endPoint: midSamples[2],
      samples: midSamples,
      spinCharge: 0,
    });
    const deflectRes = evaluateThrowOutcome({
      throwInput: midThrow,
      distanceTier: 'mid',
      anchorX: 0,
      pokemonAttacking: true,
    });
    expect(deflectRes.isHit).toBe(false);
    expect(deflectRes.outcome).toBe('deflected');
  });

  it('builds spinCharge from circular motion and curves 3D trajectory with CURVEBALL (+1.7x)', () => {
    const circleSamples = [];
    for (let i = 0; i < 16; i += 1) {
      const angle = (i / 16) * Math.PI * 2.5;
      circleSamples.push({
        x: 200 + Math.cos(angle) * 42,
        y: 600 + Math.sin(angle) * 42,
        t: 1000 + i * 20,
      });
    }
    const spinCharge = computeSpinChargeFromSamples(circleSamples);
    expect(Math.abs(spinCharge)).toBeGreaterThanOrEqual(CURVEBALL_SPIN_THRESHOLD);

    // Release angled slightly left so a clockwise curve (+spinCharge) hooks cleanly into center
    const releaseSamples = [
      { x: 200, y: 600, t: 1400 },
      { x: 160, y: 525, t: 1450 },
      { x: 120, y: 445, t: 1500 },
    ];
    const curvedThrow = computeThrowFromPointerSamples({
      startPoint: releaseSamples[0],
      endPoint: releaseSamples[2],
      samples: releaseSamples,
      spinCharge,
    });
    expect(curvedThrow.validThrow).toBe(true);
    expect(curvedThrow.isCurveball).toBe(true);

    const outcome = evaluateThrowOutcome({
      throwInput: curvedThrow,
      distanceTier: 'mid',
      anchorX: 0,
    });
    expect(outcome.isHit).toBe(true);
    expect(outcome.isCurveball).toBe(true);
    expect(outcome.curveMultiplier).toBe(CURVEBALL_MULTIPLIER);

    // Verify 3D trajectory bows laterally mid-flight at u=0.5
    const midStraight = sampleBallArcPosition(0.5, {
      landX: 0,
      landY: 0.28,
      zTarget: DEPTH_TARGET_PROFILES.mid.zTarget,
      lateralCurve: 0,
      arcBoost: 1.4,
    });
    const midCurved = sampleBallArcPosition(0.5, outcome);
    expect(Math.abs(midCurved.x - midStraight.x)).toBeGreaterThan(0.15);
  });

  it('evaluates shrinking target ring thresholds and color difficulty bands accurately', () => {
    expect(evaluatePrecisionRing(0.24, 0.1).tier).toBe('excellent');
    expect(evaluatePrecisionRing(0.24, 0.1).multiplier).toBe(1.85);
    expect(evaluatePrecisionRing(0.52, 0.2).tier).toBe('great');
    expect(evaluatePrecisionRing(0.52, 0.2).multiplier).toBe(1.5);
    expect(evaluatePrecisionRing(0.84, 0.3).tier).toBe('nice');
    expect(evaluatePrecisionRing(0.84, 0.3).multiplier).toBe(1.2);
    expect(evaluatePrecisionRing(0.22, 0.65).tier).toBe('hit');
    expect(evaluatePrecisionRing(0.22, 0.65).multiplier).toBe(1.0);

    expect(getRingColorMeta(0.75).label).toBe('EASY');
    expect(getRingColorMeta(0.50).label).toBe('MEDIUM');
    expect(getRingColorMeta(0.30).label).toBe('HARD');
    expect(getRingColorMeta(0.12).label).toBe('VERY HARD');
  });

  it('applies Curveball 1.7x bonus & Master Ball 100% guarantee in captureEngine', () => {
    const enc = { rarity: 'legendary', level: 42, bst: 680 };
    const baseChance = computeCaptureChance({
      rarity: enc.rarity,
      ballId: 'poke-ball',
      throwTier: 'great',
      curveMultiplier: 1.0,
    });
    const curvedChance = computeCaptureChance({
      rarity: enc.rarity,
      ballId: 'poke-ball',
      throwTier: 'great',
      curveMultiplier: 1.7,
    });
    expect(curvedChance).toBeGreaterThan(baseChance);

    const masterChance = computeCaptureChance({
      rarity: 'legendary',
      ballId: 'master-ball',
      throwTier: 'hit',
    });
    expect(masterChance).toBe(1.0);

    const masterRes = resolveCaptureLocally({
      encounter: enc,
      ballId: 'master-ball',
      berryId: null,
      throwTier: 'hit',
      isNewSpecies: true,
      curveMultiplier: 1.0,
      isCurveball: false,
      rng: () => 0.99,
    });
    expect(masterRes.success).toBe(true);
    expect(masterRes.shakesBeforeBreak).toBe(3);
  });

  it('wires non-overlapping Wild Pokémon HUD card, touchAction none, and manual throw hint in PokemonCatch.tsx', () => {
    const catchSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/pages/PokemonCatch.tsx'),
      'utf8'
    );
    expect(catchSrc).toContain('data-testid="wild-pokemon-info-card"');
    expect(catchSrc).toContain("touchAction: 'none'");
    expect(catchSrc).toContain('DRAG & THROW · SPIN FOR CURVEBALL');
    expect(catchSrc).toContain('data-testid="catch-field-back-btn"');
    expect(catchSrc).toContain('data-testid="catch-field-bag-btn"');
    expect(catchSrc).toContain('CURVEBALL! (+1.7×)');
  });
});
