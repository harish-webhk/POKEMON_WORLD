import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getStarterPokemonRoster } from '../src/arena2d/arena2dProgression.js';
import ScaleComparisonTable from '../src/components/scale/ScaleComparisonTable.jsx';
import ScaleGameplayView from '../src/components/scale/ScaleGameplayView.jsx';
import ScaleHeatMeter from '../src/components/scale/ScaleHeatMeter.jsx';
import ScaleResultsView from '../src/components/scale/ScaleResultsView.jsx';
import ScaleSetupFlow from '../src/components/scale/ScaleSetupFlow.jsx';
import { AuthProvider } from '../src/hooks/useAuth.jsx';
import PokemonScalePage from '../src/pages/PokemonScalePage.jsx';
import {
  DEFAULT_SCALE_CONFIG,
  buildLocalMatchResults,
  computeAttributeComparison,
  computeScaleDeductionState,
  computeScaleHeatScore,
  createLocalScaleMatchState,
  evaluateScaleGuess,
  filterScalePool,
  getLatestScaleGuess,
  normalizeScalePokemon,
  proceedToNextLocalRound,
  resumeFromHandoff,
  sortScaleGuesses,
  submitLocalScaleGuess,
} from '../src/scale/scaleEngine.js';
import {
  BUILTIN_SCALE_CHALLENGES,
  clearActiveLocalScaleMatch,
  decodeScaleChallengeConfig,
  deleteLocalScalePreset,
  encodeScaleChallengeConfig,
  loadActiveLocalScaleMatch,
  loadLocalScalePresets,
  recordSoloScaleProgress,
  saveActiveLocalScaleMatch,
  saveLocalScalePreset,
} from '../src/scale/scalePresets.js';
import { buildPathForRoute, parseHashRoute } from '../src/utils/routing.js';
import { buildRouteSeo, isIndexableRoute } from '../src/utils/seo.js';

function makeCatalogue() {
  const base = getStarterPokemonRoster().map((raw) => {
    const isMewtwo = raw.id === 150;
    return normalizeScalePokemon({
      ...raw,
      height: isMewtwo ? 20 : 12,
      weight: isMewtwo ? 1220 : 600,
      generation_id: raw.id === 448 ? 4 : 1,
      evolves_from_species_id: [6, 9, 3, 94, 149].includes(raw.id) ? raw.id - 1 : null,
      primary_ability: raw.pokemon_abilities?.[0]?.abilities?.display_name || 'Blaze',
    });
  });

  // Add a Mega + Mythical + Water Legendary for full category coverage
  const extra = [
    normalizeScalePokemon({
      id: 151,
      species_id: 151,
      name: 'mew',
      display_name: 'Mew',
      primary_type: 'psychic',
      secondary_type: null,
      generation_id: 1,
      is_mythical: true,
      height: 4,
      weight: 40,
      hp: 100,
      attack: 100,
      defense: 100,
      special_attack: 100,
      special_defense: 100,
      speed: 100,
      base_stat_total: 600,
      primary_ability: 'Synchronize',
    }),
    normalizeScalePokemon({
      id: 10034,
      species_id: 6,
      name: 'charizard-mega-x',
      display_name: 'Mega Charizard X',
      primary_type: 'fire',
      secondary_type: 'dragon',
      generation_id: 6,
      form_classification: 'mega',
      height: 17,
      weight: 1105,
      hp: 78,
      attack: 130,
      defense: 111,
      special_attack: 130,
      special_defense: 85,
      speed: 100,
      base_stat_total: 634,
      primary_ability: 'Tough Claws',
    }),
  ];
  return [...base, ...extra];
}

describe('Pokémon Scale — Engine, Comparison, Heat Meter, Modes, Database & UI Suite', () => {
  beforeEach(() => {
    const store = new Map();
    globalThis.window = {
      localStorage: {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => store.set(k, String(v)),
        removeItem: (k) => store.delete(k),
      },
    };
  });

  it('routes /scale cleanly and indexes SEO metadata without breaking existing routes', () => {
    expect(parseHashRoute('/scale')).toEqual({ route: 'scale', pokemonId: null, roomId: null });
    expect(parseHashRoute('/scale/abc123')).toEqual({ route: 'scale', pokemonId: null, roomId: 'abc123' });
    expect(buildPathForRoute('scale')).toBe('/scale');
    expect(isIndexableRoute('scale')).toBe(true);
    expect(buildRouteSeo('scale').title).toContain('Pokémon Scale');
  });

  it('filters pools accurately (All, Legendary, Mythical, Mega, Starter, Type, Custom Include/Exclude & Empty validation)', () => {
    const cat = makeCatalogue();
    expect(filterScalePool(cat, DEFAULT_SCALE_CONFIG).length).toBe(cat.length);

    const legs = filterScalePool(cat, { pool: { presetCategory: 'legendary', legendaryOnly: true } });
    expect(legs.every((m) => m.isLegendary)).toBe(true);
    expect(legs.some((m) => m.id === 150)).toBe(true);

    const myths = filterScalePool(cat, { pool: { presetCategory: 'mythical', mythicalOnly: true } });
    expect(myths.map((m) => m.id)).toEqual([151]);

    const megas = filterScalePool(cat, { pool: { presetCategory: 'mega', megaOnly: true } });
    expect(megas.every((m) => m.isMega)).toBe(true);

    const starters = filterScalePool(cat, { pool: { presetCategory: 'starter', starterOnly: true } });
    expect(starters.every((m) => m.isStarter)).toBe(true);

    const fireOnly = filterScalePool(cat, { pool: { presetCategory: 'all', types: ['fire'] } });
    expect(fireOnly.every((m) => m.types.includes('fire'))).toBe(true);

    const customOnly = filterScalePool(cat, {
      pool: { presetCategory: 'custom', includeIds: [6, 25], excludeIds: [25] },
    });
    expect(customOnly.map((m) => m.id)).toEqual([6]);

    // Empty pool throws clean validation error
    expect(() =>
      createLocalScaleMatchState({
        catalogue: cat,
        config: { pool: { presetCategory: 'all', types: ['fairy'] } },
      })
    ).toThrow(/No Pokémon match/);
  });

  it('computes all numeric/categorical comparisons and deterministic Heat Score (100 = exact, <= 99 otherwise)', () => {
    const cat = makeCatalogue();
    const charizard = cat.find((m) => m.id === 6);
    const megaX = cat.find((m) => m.id === 10034);
    const mewtwo = cat.find((m) => m.id === 150);

    // Exact match -> 100
    expect(computeScaleHeatScore(mewtwo, mewtwo, DEFAULT_SCALE_CONFIG)).toBe(100);
    // Non-exact -> bounded [1..99], closer Pokémon scores higher than distant one
    const closeHeat = computeScaleHeatScore(megaX, charizard, DEFAULT_SCALE_CONFIG);
    const farHeat = computeScaleHeatScore(mewtwo, charizard, DEFAULT_SCALE_CONFIG);
    expect(closeHeat).toBeGreaterThanOrEqual(1);
    expect(closeHeat).toBeLessThanOrEqual(99);
    expect(closeHeat).toBeGreaterThan(farHeat);

    // Categorical comparisons
    const typePartial = computeAttributeComparison(megaX, charizard, 'types');
    expect(typePartial.status).toBe('close'); // Both share Fire!
    const typeExact = computeAttributeComparison(charizard, charizard, 'types');
    expect(typeExact.status).toBe('exact');

    // Numeric directional arrows (Mega Charizard X BST 634 > Charizard BST 534)
    const bstCompare = computeAttributeComparison(charizard, megaX, 'bst');
    expect(bstCompare.direction).toBe('up');
    const bstReverse = computeAttributeComparison(megaX, charizard, 'bst');
    expect(bstReverse.direction).toBe('down');

    // Evaluated guess returns full 18 attributes cleanly
    const ev = evaluateScaleGuess(charizard, mewtwo, DEFAULT_SCALE_CONFIG);
    expect(Object.keys(ev.comparisons)).toHaveLength(18);
    expect(ev.isExactMatch).toBe(false);
  });

  it('runs complete Solo game, prevents duplicates/out-of-pool guesses, avoids secret repeats, and completes results', () => {
    const cat = makeCatalogue();
    const state1 = createLocalScaleMatchState({
      mode: 'solo',
      catalogue: cat,
      players: [{ id: 'solo', name: 'Ash' }],
      config: {
        rounds: 2,
        maxAttempts: 2,
        allowRepeats: false,
        restrictGuessesToPool: true,
        secretMode: 'custom_secret',
        customSecretIds: [6, 9],
      },
    });

    const firstSecretId = state1.roundSecret.id;
    const decoy = cat.find((m) => m.id !== firstSecretId && m.id !== 10034);

    // Out-of-pool check when filtered to Gen 1 only
    const gen1State = createLocalScaleMatchState({
      mode: 'solo',
      catalogue: cat,
      config: { restrictGuessesToPool: true, pool: { presetCategory: 'all', generations: [1] } },
    });
    const outPoolRes = submitLocalScaleGuess(gen1State, 448); // Lucario is Gen 4
    expect(outPoolRes.ok).toBe(false);
    expect(outPoolRes.reason).toContain('outside the allowed pool');

    // Wrong guess
    const r1 = submitLocalScaleGuess(state1, decoy.id);
    expect(r1.ok).toBe(true);
    expect(r1.entry.isExactMatch).toBe(false);

    // Duplicate guess blocked
    const dup = submitLocalScaleGuess(r1.nextState, decoy.id);
    expect(dup.ok).toBe(false);
    expect(dup.reason).toContain('already guessed');

    // Solve on 2nd attempt -> transitions to round_reveal
    const r2 = submitLocalScaleGuess(r1.nextState, firstSecretId);
    expect(r2.ok).toBe(true);
    expect(r2.entry.isExactMatch).toBe(true);
    expect(r2.nextState.phase).toBe('round_reveal');

    // Next round selects non-duplicate second secret
    const stateRound2 = proceedToNextLocalRound(r2.nextState);
    expect(stateRound2.currentRound).toBe(2);
    expect(stateRound2.roundSecret.id).not.toBe(firstSecretId);

    // Exhaust attempts on round 2 -> reveals & finishes match
    const wrongs = cat.filter((m) => m.id !== stateRound2.roundSecret.id).slice(0, 2);
    const w1 = submitLocalScaleGuess(stateRound2, wrongs[0].id);
    const w2 = submitLocalScaleGuess(w1.nextState, wrongs[1].id);
    expect(w2.nextState.phase).toBe('round_reveal');

    const finalState = proceedToNextLocalRound(w2.nextState);
    expect(finalState.phase).toBe('match_complete');
    const results = buildLocalMatchResults(finalState);
    expect(results.winner.name).toBe('Ash');
    expect(results.roundSummaries).toHaveLength(2);
  });

  it('runs Two Players One-Device pass & play with Privacy Handoff Curtain and isolated guess lists', () => {
    const cat = makeCatalogue();
    let st = createLocalScaleMatchState({
      mode: 'one_device',
      catalogue: cat,
      players: [
        { id: 'p1', name: 'Red' },
        { id: 'p2', name: 'Blue' },
      ],
      config: { rounds: 1, maxAttempts: 3 },
    });

    // Player 1 finds mystery Pokémon -> Privacy Handoff triggers before Player 2 starts!
    const p1Guess = submitLocalScaleGuess(st, st.roundSecret.id);
    expect(p1Guess.ok).toBe(true);
    expect(p1Guess.nextState.phase).toBe('handoff');
    expect(p1Guess.nextState.activePlayerIndex).toBe(1);

    st = resumeFromHandoff(p1Guess.nextState);
    expect(st.phase).toBe('playing');
    expect(st.playerStates.p2.guesses).toHaveLength(0);

    // Player 2 finishes on 2nd attempt -> Round Reveal shows BOTH players
    const wrongMon = cat.find((m) => m.id !== st.roundSecret.id);
    st = submitLocalScaleGuess(st, wrongMon.id).nextState;
    st = submitLocalScaleGuess(st, st.roundSecret.id).nextState;
    expect(st.phase).toBe('round_reveal');

    const finalRes = buildLocalMatchResults(proceedToNextLocalRound(st));
    expect(finalRes.winner.name).toBe('Red'); // Found in fewer attempts!
    expect(finalRes.rankings[0].score).toBeGreaterThan(finalRes.rankings[1].score);
  });

  it('persists presets, shareable codes, solo progress, and verifies SSR UI + server-authoritative SQL migration', () => {
    expect(BUILTIN_SCALE_CHALLENGES.length).toBeGreaterThanOrEqual(5);
    saveLocalScalePreset({ name: 'Speed Trial', config: { rounds: 3 } });
    expect(loadLocalScalePresets()).toHaveLength(1);
    const id = loadLocalScalePresets()[0].id;
    expect(deleteLocalScalePreset(id)).toHaveLength(0);

    const token = encodeScaleChallengeConfig({ rounds: 7, maxAttempts: 4 });
    const decoded = decodeScaleChallengeConfig(token);
    expect(decoded.rounds).toBe(7);
    expect(decoded.maxAttempts).toBe(4);

    const prog = recordSoloScaleProgress({ score: 310, correctCount: 2, totalRounds: 5, bestHeatOverall: 100 });
    expect(prog.highestScore).toBe(310);

    // Server migration security guarantees
    const sql = readFileSync(resolve('supabase/migrations/027_pokemon_scale_mode.sql'), 'utf8');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.scale_round_secrets');
    expect(sql).toContain('FOR UPDATE SKIP LOCKED');
    expect(sql).toContain('submit_scale_guess');
    expect(sql).toContain('join_scale_matchmaking');
    expect(sql).toContain('scale_secrets_deny_all');
    expect(sql).toContain('USING (FALSE)');

    // SSR rendering checks
    const cat = makeCatalogue();
    expect(renderToStaticMarkup(createElement(ScaleHeatMeter, { bestHeat: 84, lastHeat: 84 }))).toContain('84');
    expect(
      renderToStaticMarkup(
        createElement(ScaleComparisonTable, {
          guesses: [{ attemptNumber: 1, ...evaluateScaleGuess(cat[0], cat[1], DEFAULT_SCALE_CONFIG) }],
          visibleAttributes: DEFAULT_SCALE_CONFIG.visibleAttributes,
        })
      )
    ).toContain('Charizard');
    expect(
      renderToStaticMarkup(createElement(ScaleSetupFlow, { catalogue: cat, soloStats: prog }))
    ).toContain('Start Mystery Challenge');
    expect(
      renderToStaticMarkup(
        createElement(ScaleGameplayView, {
          currentRound: 1,
          totalRounds: 5,
          players: [{ id: 'p1', name: 'Ash', score: 0 }],
          activePlayer: { id: 'p1', name: 'Ash' },
          config: DEFAULT_SCALE_CONFIG,
          searchablePool: cat,
        })
      )
    ).toContain('Type a Pokémon name to guess...');
    const resHtml = renderToStaticMarkup(
      createElement(ScaleResultsView, {
        results: {
          winner: { id: 'p1', name: 'Ash', score: 300, correctCount: 2, bestHeatOverall: 100, avgHeat: 85, totalAttempts: 4 },
          rankings: [{ id: 'p1', name: 'Ash', score: 300, correctCount: 2, bestHeatOverall: 100, avgHeat: 85, totalAttempts: 4 }],
          totalRounds: 5,
          roundSummaries: [],
        },
      })
    );
    expect(resHtml).toContain('data-winner-name="Ash"');
    expect(resHtml).toContain('Final Standings');
    const scalePageHtml = renderToStaticMarkup(
      createElement(AuthProvider, null, createElement(PokemonScalePage, { onNavigate: vi.fn() }))
    );
    expect(scalePageHtml).toContain('POKÉMON <span class="text-emerald-300">SCALE</span>');
    expect(scalePageHtml).toContain('bg-transparent');
    expect(scalePageHtml).toContain('max-w-[1920px]');
  });

  it('computes live weight/height narrowing bounds and the 3 classic progressive clues (Types/Stage, Gen/Region, Power/Speed)', () => {
    const cat = makeCatalogue();
    const popularPool = filterScalePool(cat, { ...DEFAULT_SCALE_CONFIG, popularOnly: true, presetCategory: 'popular' });
    expect(popularPool.length).toBeGreaterThan(0);

    const secret = cat.find((m) => m.id === 150); // Mewtwo (122 kg, 2.0 m, psychic)
    const pikachu = cat.find((m) => m.id === 25); // Pikachu (6 kg, 0.4 m)

    const initialDeduction = computeScaleDeductionState({
      secret,
      guesses: [],
      searchablePool: cat,
      revealedCluesCount: 0,
      difficulty: 'normal',
    });
    expect(initialDeduction.minWeightKg).toBe(0);
    expect(initialDeduction.progressiveClues).toHaveLength(3);
    expect(initialDeduction.cluesTotal).toBe(3);
    expect(initialDeduction.cluesRemaining).toBe(3);
    expect(initialDeduction.smartCandidates).toBeUndefined();

    // Clue 1: Types & Evolution Stage
    expect(initialDeduction.progressiveClues[0].text).toContain('Stage: Standalone');
    expect(initialDeduction.progressiveClues[0].text).toContain('Type: Psychic');
    // Clue 2: Generation & Region
    expect(initialDeduction.progressiveClues[1].text).toBe('Gen 1 • Kanto');
    // Clue 3: Power & Speed (Mewtwo BST 680, Atk 110 High Atk, Speed 130 Blazing)
    expect(initialDeduction.progressiveClues[2].text).toBe(
      'Power: 680 BST (High Atk) • Speed: 130 (Blazing)'
    );

    const g1 = evaluateScaleGuess(pikachu, secret, DEFAULT_SCALE_CONFIG, 1);
    const updated = computeScaleDeductionState({
      secret,
      guesses: [g1],
      searchablePool: cat,
      revealedCluesCount: 3,
      difficulty: 'normal',
    });
    expect(updated.cluesRevealed).toBe(3);
    expect(updated.cluesRemaining).toBe(0);
    expect(updated.minWeightKg).toBeGreaterThanOrEqual(pikachu.weight / 10);
    expect(updated.minHeightM).toBeGreaterThanOrEqual(pikachu.height / 10);

    // Classic clues still render in the SSR clue panel, without narrowed-candidate chips.
    const html = renderToStaticMarkup(
      createElement(ScaleGameplayView, {
        currentRound: 1,
        totalRounds: 5,
        phase: 'playing',
        players: [{ id: 'p1', name: 'Ash', score: 0 }],
        activePlayer: { id: 'p1', name: 'Ash' },
        config: DEFAULT_SCALE_CONFIG,
        roundSecret: secret,
        searchablePool: cat,
      })
    );
    expect(html).toContain('Reveal Next Clue (0/3)');
    expect(html).toContain('Types &amp; Evolution Stage');
    expect(html).toContain('Generation &amp; Region');
    expect(html).toContain('Power &amp; Speed');
    expect(html).not.toContain('Narrowed Candidates');
  });

  it('produces fresh immutable guess arrays on every submission, sorts Newest / Highest Heat / Attempt # deterministically, and persists active matches across refresh', () => {
    const cat = makeCatalogue();
    const secret = cat.find((m) => m.id === 150); // Mewtwo
    const pikachu = cat.find((m) => m.id === 25);
    const charizard = cat.find((m) => m.id === 6);
    const dragonite = cat.find((m) => m.id === 149);
    const mew = cat.find((m) => m.id === 151);

    let st = createLocalScaleMatchState({
      catalogue: cat,
      config: { rounds: 2, maxAttempts: 10, difficulty: 'normal' },
      players: [{ id: 'p1', name: 'Ash' }],
    });
    st = { ...st, roundSecret: secret };

    const g0Ref = st.playerStates.p1.guesses;
    const r1 = submitLocalScaleGuess(st, pikachu);
    expect(r1.ok).toBe(true);
    // Must allocate a brand-new array reference so React useMemo re-renders immediately
    expect(r1.nextState.playerStates.p1.guesses).not.toBe(g0Ref);

    const r2 = submitLocalScaleGuess(r1.nextState, dragonite);
    expect(r2.ok).toBe(true);
    expect(r2.nextState.playerStates.p1.guesses).not.toBe(r1.nextState.playerStates.p1.guesses);

    const r3 = submitLocalScaleGuess(r2.nextState, charizard);
    const r4 = submitLocalScaleGuess(r3.nextState, mew);
    const guesses = r4.nextState.playerStates.p1.guesses;
    expect(guesses.length).toBe(4);

    // Latest guess check
    expect(getLatestScaleGuess(guesses)?.displayName).toBe('Mew');

    // Newest sorting: #4 Mew -> #3 Charizard -> #2 Dragonite -> #1 Pikachu
    const byNewest = sortScaleGuesses(guesses, 'latest');
    expect(byNewest.map((g) => g.attemptNumber)).toEqual([4, 3, 2, 1]);

    // Highest Heat sorting (ties broken by newest attempt)
    const sampleTie = [
      { attemptNumber: 1, sequence: 1, heatScore: 56, pokemonId: 25, displayName: 'Pikachu' },
      { attemptNumber: 2, sequence: 2, heatScore: 92, pokemonId: 150, displayName: 'Mewtwo' },
      { attemptNumber: 3, sequence: 3, heatScore: 78, pokemonId: 149, displayName: 'Dragonite' },
      { attemptNumber: 4, sequence: 4, heatScore: 78, pokemonId: 6, displayName: 'Charizard' },
    ];
    const byHeat = sortScaleGuesses(sampleTie, 'heat');
    expect(byHeat.map((g) => g.displayName)).toEqual(['Mewtwo', 'Charizard', 'Dragonite', 'Pikachu']);

    // Attempt # sorting preserves original sequential #1..#4
    const byAttempt = sortScaleGuesses(byHeat, 'oldest');
    expect(byAttempt.map((g) => g.attemptNumber)).toEqual([1, 2, 3, 4]);

    // Persistence round-trip
    saveActiveLocalScaleMatch(r4.nextState);
    const restored = loadActiveLocalScaleMatch();
    expect(restored?.id).toBe(r4.nextState.id);
    expect(restored?.playerStates?.p1?.guesses?.length).toBe(4);
    clearActiveLocalScaleMatch();
    expect(loadActiveLocalScaleMatch()).toBeNull();
  });
});
