import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/services/supabaseClient.js', () => ({
  isSupabaseConfigured: () => false,
  supabase: {
    auth: {
      getSession: vi.fn(async () => ({ data: { session: null }, error: null })),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: () => {} } } })),
    },
    from: vi.fn(() => {
      const chain = {
        select: vi.fn(() => chain),
        or: vi.fn(() => chain),
        eq: vi.fn(() => chain),
        is: vi.fn(() => chain),
        order: vi.fn(() => chain),
        range: vi.fn(async () => ({ data: [], count: 0, error: null })),
      };
      return chain;
    }),
  },
}));

const {
  getArena2DBackLabel,
  resolveArena2DFallbackParam,
  resolveArena2DParamFromScreen,
  resolveArena2DParentScreen,
  resolveArena2DResultContinueAction,
  resolveArena2DScreenFromParam,
} = await import('../src/arena2d/arena2dNavigation.js');
const { getStarterPokemonRoster } = await import('../src/arena2d/arena2dProgression.js');
const { resolveFallbackDestination } = await import('../src/hooks/useNavigationHistory.jsx');
const { AuthProvider } = await import('../src/hooks/useAuth.jsx');
const { ProgressionProvider } = await import('../src/hooks/useProgression.jsx');
const { default: Arena2DBattlePrep } = await import('../src/components/arena2d/Arena2DBattlePrep.jsx');
const { default: Arena2DMatchResults } = await import('../src/components/arena2d/Arena2DMatchResults.jsx');
const { default: Arena2DTeamBuilder } = await import('../src/components/arena2d/Arena2DTeamBuilder.jsx');
const { default: PokemonArena2DPage } = await import('../src/pages/PokemonArena2DPage.jsx');

function withAppProviders(node) {
  return renderToStaticMarkup(
    createElement(AuthProvider, null, createElement(ProgressionProvider, null, node))
  );
}

function makeReport({ winnerSide = 'A', winnerName = 'Trainer' } = {}) {
  const starters = getStarterPokemonRoster();
  return {
    winnerSide,
    winnerName,
    durationSeconds: 48,
    environment: { key: 'volcano', name: 'Volcano Caldera' },
    teamA: {
      name: 'Trainer',
      aliveCount: winnerSide === 'A' ? 2 : 0,
      faintedCount: winnerSide === 'A' ? 1 : 3,
      totalDamage: 410,
      criticalHits: 2,
      superEffectiveHits: 4,
      roster: [
        {
          slotNumber: 1,
          pokemonId: starters[0].id,
          displayName: starters[0].display_name,
          artworkUrl: starters[0].official_artwork_url,
          spriteUrl: starters[0].front_default_sprite,
          currentHp: winnerSide === 'A' ? 120 : 0,
          maxHp: 180,
          fainted: winnerSide !== 'A',
          kos: 2,
          damageDealt: 260,
        },
      ],
    },
    teamB: {
      name: 'PokéBot (HARD)',
      aliveCount: winnerSide === 'B' ? 2 : 0,
      faintedCount: winnerSide === 'B' ? 1 : 3,
      totalDamage: 320,
      criticalHits: 1,
      superEffectiveHits: 2,
      roster: [
        {
          slotNumber: 1,
          pokemonId: starters[1].id,
          displayName: starters[1].display_name,
          artworkUrl: starters[1].official_artwork_url,
          spriteUrl: starters[1].front_default_sprite,
          currentHp: winnerSide === 'B' ? 140 : 0,
          maxHp: 190,
          fainted: winnerSide !== 'B',
          kos: 1,
          damageDealt: 180,
        },
      ],
    },
  };
}

describe('Global Arena 2D Navigation — Continue & Context-Aware Back', () => {
  it('resolves nested Arena 2D screen <-> URL params and contextual fallbacks without bouncing to App Home', () => {
    expect(resolveArena2DScreenFromParam(null)).toEqual({ screen: 'home', builderMode: null });
    expect(resolveArena2DScreenFromParam('cpu')).toEqual({ screen: 'builder', builderMode: 'cpu' });
    expect(resolveArena2DScreenFromParam('prep')).toEqual({ screen: 'prep', builderMode: null });
    expect(resolveArena2DScreenFromParam('results')).toEqual({ screen: 'results', builderMode: null });

    expect(resolveArena2DParamFromScreen('home')).toBeNull();
    expect(resolveArena2DParamFromScreen('builder', 'cpu')).toBe('cpu');
    expect(resolveArena2DParamFromScreen('prep', 'cpu')).toBe('prep');

    expect(resolveArena2DParentScreen('results', { mode: 'cpu' })).toBe('prep');
    expect(resolveArena2DParentScreen('results', { mode: 'story' })).toBe('story');
    expect(resolveArena2DParentScreen('results', { mode: 'tower' })).toBe('tower');
    expect(resolveArena2DParentScreen('prep', { builderMode: 'cpu' })).toBe('builder');
    expect(resolveArena2DParentScreen('builder', { builderMode: 'cpu' })).toBe('home');
    expect(resolveArena2DParentScreen('builder', { builderMode: 'local-p2' })).toBe('handoff-p2');

    // Direct URL refresh fallbacks via global router
    expect(resolveFallbackDestination('arena-3d')).toEqual({ route: 'home', param: null });
    expect(resolveFallbackDestination('arena-3d', { roomId: 'prep' })).toEqual({
      route: 'arena-3d',
      param: 'quick',
    });
    expect(resolveFallbackDestination('arena-3d', { roomId: 'results' })).toEqual({
      route: 'arena-3d',
      param: 'prep',
    });
    expect(resolveFallbackDestination('arena-3d', { roomId: 'story' })).toEqual({
      route: 'arena-3d',
      param: null,
    });
    expect(resolveArena2DFallbackParam('handoff-p2')).toBe('online');
    expect(getArena2DBackLabel('prep')).toBe('Back to Battle Prep');
    expect(getArena2DBackLabel('results')).toBe('Back to Match Results');
  });

  it('computes mode-accurate Continue actions for Story, Endless Tower, Quick/CPU, and Online', () => {
    expect(
      resolveArena2DResultContinueAction({
        mode: 'story',
        didWin: true,
        storyChapter: { stage: 2 },
      })
    ).toMatchObject({ type: 'next-story-stage', label: 'Continue · Stage 3' });

    expect(
      resolveArena2DResultContinueAction({
        mode: 'story',
        didWin: true,
        storyChapter: { stage: 5 },
      })
    ).toMatchObject({ type: 'story-hub', label: 'Continue · Story Complete' });

    expect(
      resolveArena2DResultContinueAction({
        mode: 'story',
        didWin: false,
        storyChapter: { stage: 3 },
      })
    ).toMatchObject({ type: 'story-hub', label: 'Continue to Story Mode' });

    expect(
      resolveArena2DResultContinueAction({
        mode: 'tower',
        didWin: true,
        towerFloorClearedPrompt: { nextFloor: 4, rewardTokens: 1 },
      })
    ).toMatchObject({ type: 'next-tower-floor', nextFloor: 4, label: 'Continue · Floor #4' });

    expect(
      resolveArena2DResultContinueAction({
        mode: 'tower',
        didWin: false,
      })
    ).toMatchObject({ type: 'tower-hub', label: 'Continue to Endless Tower' });

    expect(resolveArena2DResultContinueAction({ mode: 'cpu', didWin: true })).toMatchObject({
      type: 'battle-prep',
      label: 'Continue',
    });
  });

  it('renders all 6 required navigation actions on both Victory and Defeat screens while preserving stats', () => {
    const victoryHtml = renderToStaticMarkup(
      createElement(Arena2DMatchResults, {
        report: makeReport({ winnerSide: 'A', winnerName: 'Trainer' }),
        arenaKey: 'volcano',
        vsCpu: true,
        cpuDifficulty: 'hard',
        mode: 'cpu',
        onRematch: vi.fn(),
        onContinue: vi.fn(),
        onBack: vi.fn(),
        onChangeTeam: vi.fn(),
        onChangeArena: vi.fn(),
        onReturnHome: vi.fn(),
      })
    );
    expect(victoryHtml).toContain('data-testid="victory-celebration"');
    expect(victoryHtml).toContain('data-winner-name="Trainer"');
    expect(victoryHtml).toContain('data-defeat="false"');
    expect(victoryHtml).toContain('data-earned-stars="2"');
    expect(victoryHtml).toContain('410');
    expect(victoryHtml).toContain('Continue');
    expect(victoryHtml).toContain('Rematch');
    expect(victoryHtml).toContain('Back');
    expect(victoryHtml).toContain('Change Team');
    expect(victoryHtml).toContain('Change Arena');
    expect(victoryHtml).toContain('Arena Home');

    const defeatHtml = renderToStaticMarkup(
      createElement(Arena2DMatchResults, {
        report: makeReport({ winnerSide: 'B', winnerName: 'PokéBot (HARD)' }),
        arenaKey: 'ice',
        vsCpu: true,
        cpuDifficulty: 'hard',
        mode: 'tower',
        onRematch: vi.fn(),
        onContinue: vi.fn(),
        onBack: vi.fn(),
        onChangeTeam: vi.fn(),
        onChangeArena: vi.fn(),
        onReturnHome: vi.fn(),
      })
    );
    expect(defeatHtml).toContain('data-winner-name="PokéBot (HARD)"');
    expect(defeatHtml).toContain('data-defeat="true"');
    expect(defeatHtml).toContain('data-earned-stars="0"');
    expect(defeatHtml).toContain('Continue to Endless Tower');
    expect(defeatHtml).toContain('Rematch');
    expect(defeatHtml).toContain('Back');
    expect(defeatHtml).toContain('Change Team');
    expect(defeatHtml).toContain('Change Arena');
    expect(defeatHtml).toContain('Arena Home');
  });

  it('renders Battle Preparation, Team Selection Continue, and Main Menu Continue cleanly', () => {
    const starters = getStarterPokemonRoster().slice(0, 3);

    const prepHtml = renderToStaticMarkup(
      createElement(Arena2DBattlePrep, {
        mode: 'cpu',
        teamA: starters.map((p) => ({ pokemon_id: p.id, pokemon: p })),
        initialArenaKey: 'volcano',
        initialCpuDifficulty: 'hard',
        hasLastResult: true,
        lastResultWon: true,
        onViewLastResult: vi.fn(),
        onBack: vi.fn(),
        onReturnHome: vi.fn(),
        onStartBattle: vi.fn(),
      })
    );
    expect(prepHtml).toContain('Back to Team Selection');
    expect(prepHtml).toContain('Continue · Start Battle');
    expect(prepHtml).toContain('Last Match (Victory)');
    expect(prepHtml).toContain('Volcano Caldera');
    expect(prepHtml).toContain('CPU Difficulty');

    const builderHtml = renderToStaticMarkup(
      createElement(Arena2DTeamBuilder, {
        mode: 'cpu',
        backLabel: 'Back to Arena Home',
        onBack: vi.fn(),
        onContinue: vi.fn(),
        onStartMatch: vi.fn(),
      })
    );
    expect(builderHtml).toContain('Back to Arena Home');
    expect(builderHtml).toContain('Continue');
    expect(builderHtml).toContain('FIGHT!');

    const mainHtml = withAppProviders(
      createElement(PokemonArena2DPage, { param: null, onNavigate: vi.fn() })
    );
    expect(mainHtml).toContain('Continue · Quick Battle');

    const prepRouteHtml = withAppProviders(
      createElement(PokemonArena2DPage, { param: 'prep', onNavigate: vi.fn() })
    );
    expect(prepRouteHtml).toContain('Continue · Start Battle');
    expect(prepRouteHtml).toContain('Back to Team Selection');

    const liveSrc = readFileSync(
      resolve(process.cwd(), 'src/components/arena2d/Arena2DLiveBattle.jsx'),
      'utf8'
    );
    expect(liveSrc).toContain('Continue Battle');
    expect(liveSrc).toContain('LEAVE ACTIVE BATTLE?');
    expect(liveSrc).toContain('Confirm Back');
  });
});
