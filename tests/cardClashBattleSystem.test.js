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
  },
}));

const {
  CLASH_PHASES,
  buildClashSequenceKey,
  clearPlayedClashesForTests,
  getClashTimelineSteps,
  getClashVictoryTier,
  hasClashPlayed,
  markClashPlayed,
} = await import('../src/components/battle/clash/CardClashAnimationController.js');
const { CardCrackOverlay } = await import('../src/components/battle/clash/CardShatterEffect.jsx');
const { default: ImpactShockwave } = await import(
  '../src/components/battle/clash/ImpactShockwave.jsx'
);
const { default: CardClashArena } = await import(
  '../src/components/battle/clash/CardClashArena.jsx'
);
const { setSoundEnabled } = await import('../src/services/soundManager.js');

describe('Cinematic Card Clash Battle & Draw Animation System', () => {
  it('builds deterministic timelines for decisive wins, equal-stat draws, speed multipliers, and reduced-motion mode', () => {
    const winTimeline = getClashTimelineSteps({ winnerSide: 'left', speedMultiplier: 1 });
    expect(winTimeline.map((s) => s.phase)).toEqual([
      CLASH_PHASES.REVEAL,
      CLASH_PHASES.WINNER_CHARGE,
      CLASH_PHASES.WINNER_ATTACK,
      CLASH_PHASES.IMPACT,
      CLASH_PHASES.LOSER_SHATTER,
      CLASH_PHASES.VICTORY,
      CLASH_PHASES.ROUND_RESULT,
    ]);

    const oppWinTimeline = getClashTimelineSteps({ winnerSide: 'right', speedMultiplier: 2 });
    expect(oppWinTimeline[oppWinTimeline.length - 1].atMs).toBeLessThan(
      winTimeline[winTimeline.length - 1].atMs
    );

    const drawTimeline = getClashTimelineSteps({ winnerSide: 'tie', speedMultiplier: 1 });
    expect(drawTimeline.map((s) => s.phase)).toEqual([
      CLASH_PHASES.REVEAL,
      CLASH_PHASES.DRAW_CHARGE,
      CLASH_PHASES.DRAW_ATTACK,
      CLASH_PHASES.DRAW_COLLISION,
      CLASH_PHASES.DRAW_ENERGY_CLASH,
      CLASH_PHASES.DRAW_RETURN,
      CLASH_PHASES.ROUND_RESULT,
    ]);
    expect(drawTimeline.some((s) => s.phase === CLASH_PHASES.LOSER_SHATTER)).toBe(false);

    const reducedWin = getClashTimelineSteps({ winnerSide: 'left', reducedMotion: true });
    expect(reducedWin.length).toBeLessThan(winTimeline.length);
    const reducedDraw = getClashTimelineSteps({ winnerSide: 'tie', reducedMotion: true });
    expect(reducedDraw.some((s) => s.phase === CLASH_PHASES.LOSER_SHATTER)).toBe(false);
  });

  it('deduplicates replayed Realtime events cleanly without blocking subsequent rounds', () => {
    clearPlayedClashesForTests();
    const r1 = buildClashSequenceKey({
      battleSessionId: 'room-42',
      roundId: 1,
      leftName: 'Arceus',
      rightName: 'Deoxys',
      leftStat: 120,
      rightStat: 150,
      winnerSide: 'right',
    });
    const r2 = buildClashSequenceKey({
      battleSessionId: 'room-42',
      roundId: 2,
      leftName: 'Charizard',
      rightName: 'Blastoise',
      leftStat: 100,
      rightStat: 85,
      winnerSide: 'left',
    });

    expect(hasClashPlayed(r1)).toBe(false);
    markClashPlayed(r1);
    expect(hasClashPlayed(r1)).toBe(true);
    expect(hasClashPlayed(r2)).toBe(false);
  });

  it('renders CardCrackOverlay and ImpactShockwave cleanly for both directional strikes and central draw clashes', () => {
    const crackHtml = renderToStaticMarkup(
      createElement(CardCrackOverlay, { intensity: 'heavy', accentColor: '#F97316', strikeOrigin: 'right' })
    );
    expect(crackHtml).toContain('card-crack-overlay');

    const strikeHtml = renderToStaticMarkup(
      createElement(ImpactShockwave, {
        phase: CLASH_PHASES.IMPACT,
        winnerSide: 'right',
        attackTheme: { primary: '#EC4899', core: '#FCE7F3' },
      })
    );
    expect(strikeHtml).toContain('clash-impact-shockwave');

    const drawHtml = renderToStaticMarkup(
      createElement(ImpactShockwave, {
        phase: CLASH_PHASES.DRAW_ENERGY_CLASH,
        winnerSide: 'tie',
      })
    );
    expect(drawHtml).toContain('clash-impact-shockwave');
    expect(drawHtml).toContain('#20E6F0');
    expect(drawHtml).toContain('#8B5CF6');
  });

  it('renders opponent wins (right->left attack), player wins (left->right attack), and equal-stat DRAW states faithfully', () => {
    clearPlayedClashesForTests();
    setSoundEnabled(false);

    const sampleLeft = {
      name: 'King of monsters',
      pokemon: { display_name: 'Arceus', primary_type: 'normal' },
      statValue: 120,
    };
    const sampleRight = {
      name: 'PokéBot (Normal)',
      pokemon: { display_name: 'Deoxys', primary_type: 'psychic' },
      statValue: 150,
    };

    const prePlayedKey = buildClashSequenceKey({
      battleSessionId: 'ssr-test-opp',
      roundId: 1,
      leftName: 'Arceus',
      rightName: 'Deoxys',
      leftStat: 120,
      rightStat: 150,
      winnerSide: 'right',
    });
    markClashPlayed(prePlayedKey);

    const oppWinHtml = renderToStaticMarkup(
      createElement(CardClashArena, {
        battleSessionId: 'ssr-test-opp',
        roundId: 1,
        roundLabel: 'Round 1 Reveal · Speed Battle',
        statLabel: 'SPEED',
        leftPlayer: sampleLeft,
        rightPlayer: sampleRight,
        winnerSide: 'right',
        isRevealed: true,
        actionButton: { label: 'Next Round', onClick: () => {} },
      })
    );

    expect(oppWinHtml).toContain('data-card-role="loser"');
    expect(oppWinHtml).toContain('data-card-role="winner"');
    expect(oppWinHtml).toContain('data-card-state="shattered"');
    expect(oppWinHtml).toContain('DEOXYS WINS THE ROUND!');
    expect(oppWinHtml).toContain('Next Round');

    const drawKey = buildClashSequenceKey({
      battleSessionId: 'ssr-test-draw',
      roundId: 2,
      leftName: 'Arceus',
      rightName: 'Deoxys',
      leftStat: 150,
      rightStat: 150,
      winnerSide: 'tie',
    });
    markClashPlayed(drawKey);

    const drawHtml = renderToStaticMarkup(
      createElement(CardClashArena, {
        battleSessionId: 'ssr-test-draw',
        roundId: 2,
        roundLabel: 'Round 2 Reveal · Speed Battle',
        statLabel: 'SPEED',
        leftPlayer: { ...sampleLeft, statValue: 150 },
        rightPlayer: { ...sampleRight, statValue: 150 },
        winnerSide: 'tie',
        isRevealed: true,
        actionButton: { label: 'Next Round', onClick: () => {} },
      })
    );

    expect(drawHtml).toContain('DRAW — EQUAL POWER!');
    expect(drawHtml).toContain('NEITHER POKÉMON WON. BOTH HAVE EQUAL POWER.');
    expect(drawHtml).toContain('data-card-state="draw-intact"');
    expect(drawHtml).not.toContain('data-card-role="loser"');
    expect(drawHtml).not.toContain('Shattered');

    setSoundEnabled(true);
  });

  it('classifies authentic victory tiers and integrates CardClashArena via shared ClassicBattleView across both PokéAuction and PokéDraft', () => {
    expect(getClashVictoryTier({ leftStat: 150, rightStat: 90, winnerSide: 'left' })).toBe('dominant');
    expect(getClashVictoryTier({ leftStat: 105, rightStat: 100, winnerSide: 'left' })).toBe('close');
    expect(getClashVictoryTier({ leftStat: 120, rightStat: 100, winnerSide: 'left' })).toBe('normal');
    expect(getClashVictoryTier({ leftStat: 100, rightStat: 100, winnerSide: 'tie' })).toBe('tie');

    const sharedClassicSrc = readFileSync(
      resolve('src/components/battle/classic/ClassicBattleView.jsx'),
      'utf8'
    );
    expect(sharedClassicSrc).toContain("from '../clash/CardClashArena.jsx'");
    expect(sharedClassicSrc).toContain('<CardClashArena');

    const auctionSrc = readFileSync(
      resolve('src/components/auction/AuctionClassicBattleStage.jsx'),
      'utf8'
    );
    expect(auctionSrc).toContain("from '../battle/classic/ClassicBattleView.jsx'");
    expect(auctionSrc).toContain('<ClassicBattleView');

    const localAuctionSrc = readFileSync(resolve('src/pages/LocalAuctionPage.jsx'), 'utf8');
    expect(localAuctionSrc).toContain("from '../components/battle/classic/ClassicBattleView.jsx'");
    expect(localAuctionSrc).toContain('<ClassicBattleView');

    const draftSrc = readFileSync(resolve('src/pages/PokemonComparisonPage.jsx'), 'utf8');
    expect(draftSrc).toContain("from '../components/battle/classic/ClassicBattleView.jsx'");
    expect(draftSrc).toContain('<ClassicBattleView');

    const localDraftSrc = readFileSync(resolve('src/pages/LocalDraftPage.jsx'), 'utf8');
    expect(localDraftSrc).toContain('battleSessionId=');
  });

  it('keeps all React hooks above the early empty-matchups return in ClassicBattleView (Rules of Hooks)', async () => {
    const sharedClassicSrc = readFileSync(
      resolve('src/components/battle/classic/ClassicBattleView.jsx'),
      'utf8'
    );
    const guardIdx = sharedClassicSrc.indexOf('if (!matchups.length)');
    expect(guardIdx).toBeGreaterThan(-1);
    const afterGuard = sharedClassicSrc.slice(guardIdx);
    expect(afterGuard).not.toMatch(/\buse(State|Effect|Memo|Callback|Ref)\s*\(/);

    const { default: ClassicBattleView } = await import(
      '../src/components/battle/classic/ClassicBattleView.jsx'
    );

    const emptyHtml = renderToStaticMarkup(
      createElement(ClassicBattleView, {
        resolvedTeamA: [],
        resolvedTeamB: [],
        nameA: 'Trainer A',
        nameB: 'Trainer B',
      })
    );
    expect(emptyHtml).toContain('Waiting for both teams to be initialized');

    const loadedHtml = renderToStaticMarkup(
      createElement(ClassicBattleView, {
        resolvedTeamA: [
          {
            pokemon_id: 6,
            pokemon_name: 'Charizard',
            display_name: 'Charizard',
            primary_type: 'fire',
            base_stats: { hp: 78, attack: 84, defense: 78, special_attack: 109, special_defense: 85, speed: 100 },
          },
        ],
        resolvedTeamB: [
          {
            pokemon_id: 9,
            pokemon_name: 'Blastoise',
            display_name: 'Blastoise',
            primary_type: 'water',
            base_stats: { hp: 79, attack: 83, defense: 100, special_attack: 85, special_defense: 105, speed: 78 },
          },
        ],
        nameA: 'Trainer A',
        nameB: 'Trainer B',
      })
    );
    expect(loadedHtml).toContain('POKÉDRAFT // CLASSIC BATTLE');
    expect(loadedHtml).toContain('Charizard');
    expect(loadedHtml).toContain('Blastoise');
  });
});
