import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/services/supabaseClient.js', () => ({
  isSupabaseConfigured: () => false,
  supabase: null,
}));

const { AuthProvider } = await import('../src/hooks/useAuth.jsx');
const { ProgressionProvider } = await import('../src/hooks/useProgression.jsx');
const { default: PokeDraftLanding, FALLBACK_FEATURED_POKEMON } = await import(
  '../src/components/draft/PokeDraftLanding.jsx'
);
const { default: AuctionEntryPage } = await import('../src/pages/AuctionEntryPage.jsx');
const { default: AuctionSettingsControls } = await import(
  '../src/components/auction/AuctionSettingsControls.jsx'
);
const { default: PokePacksPage } = await import('../src/pages/PokePacksPage.jsx');
const { default: PokeQuizPage } = await import('../src/pages/PokeQuizPage.jsx');
const { DEFAULT_AUCTION_SETTINGS } = await import('../src/utils/auctionConfig.js');

const wrap = (node) =>
  renderToStaticMarkup(
    createElement(AuthProvider, null, createElement(ProgressionProvider, null, node))
  );

describe('Master CTA Deduplication, Arena-3D Dock & PokéDraft Featured Loader', () => {
  it('enforces Arena-3D Master Dock geometry (60px height, scale 0.98, cursor glow, SFX click, >=96px clearance)', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/styles/index.css'), 'utf8');
    expect(css).toContain('min-height: 60px;');
    expect(css).toContain('transform: scale(0.98);');
    expect(css).toContain('.pl-dock-clearance');

    const dockSrc = readFileSync(
      resolve(process.cwd(), 'src/components/ui/PrimaryActionDock.tsx'),
      'utf8'
    );
    expect(dockSrc).toContain("playSfx('sfx-ui-select'");
    expect(dockSrc).toContain('--glow-x');
    expect(dockSrc).toContain('--glow-y');
  });

  it('deduplicates /pokedraft start actions into ONE master dock and hydrates Featured Pokémon without infinite loader', () => {
    expect(FALLBACK_FEATURED_POKEMON.length).toBeGreaterThanOrEqual(6);

    // Render WITHOUT preloaded list and with Supabase unconfigured: must render interactive featured card, never stuck loading
    const html = wrap(
      createElement(PokeDraftLanding, {
        onNavigate: () => {},
        queueState: 'idle',
        queueSeconds: 0,
        inviteCode: '',
        onInviteCodeChange: () => {},
        joining: false,
        onJoinSubmit: () => {},
        onFindHumanMatch: () => {},
        onCancelMatchmaking: () => {},
        cpuDifficulty: 'normal',
        onCpuDifficultyChange: () => {},
        startingCpu: false,
        onStartCpuMatch: () => {},
      })
    );

    expect(html).not.toContain('Loading featured Pokémon from catalogue...');
    expect(html).not.toContain('PLAY LOCAL MULTIPLAYER (2–4P)');
    expect(html).not.toContain('Create Online Room');
    expect(html).toContain('data-testid="pokedraft-master-dock"');
    expect(html).toContain('START DRAFT · LOCAL MULTIPLAYER');
    expect(html).toContain('pl-dock-clearance');
    expect(html).toContain('Rayquaza');
    expect(html).toContain('#0384');
    expect(html).toContain('official-artwork/384.png');

    const src = readFileSync(
      resolve(process.cwd(), 'src/components/draft/PokeDraftLanding.jsx'),
      'utf8'
    );
    expect(src).toContain('FEATURED_FETCH_TIMEOUT_MS');
    expect(src).toContain('Promise.race');
    expect(src).toContain('handleRetryFeatured');
  });

  it('purges duplicate /auction-hub bottom bar and extra numeric echo boxes beneath presets', () => {
    const entryHtml = wrap(createElement(AuctionEntryPage, { onNavigate: () => {} }));
    expect(entryHtml).toContain('data-testid="auction-entry-action-dock"');
    expect(entryHtml).toContain('ENTER AUCTION · VS CPU');
    expect(entryHtml).not.toContain('Play vs CPU');
    expect(entryHtml).toContain('pl-dock-clearance');

    const entrySrc = readFileSync(
      resolve(process.cwd(), 'src/pages/AuctionEntryPage.jsx'),
      'utf8'
    );
    // Ensure screen === 'cpu' only uses PrimaryActionDock, not a duplicate inline Start Match! row
    expect(entrySrc).toContain('dockTestId="auction-cpu-action-dock"');
    expect(entrySrc).toContain('label="START MATCH!"');
    expect(entrySrc.match(/onClick=\{handleStartCpuMatch\}/g)?.length).toBe(1);

    const controlsHtml = renderToStaticMarkup(
      createElement(AuctionSettingsControls, {
        settings: DEFAULT_AUCTION_SETTINGS,
        onChange: () => {},
        poolLabel: 'All Pokémon',
      })
    );
    expect(controlsHtml).not.toContain('type="number"');
    expect(controlsHtml).not.toContain('Custom starting coins');
    expect(controlsHtml).not.toContain('Custom required Pokémon per player');
    expect(controlsHtml).not.toContain('Custom total Pokémon in auction');
    expect(controlsHtml).toContain('Settings Summary');
    expect(controlsHtml).toContain('5,000');
  });

  it('moves /gauntlet stage Challenge CTA into ONE Arena-3D bottom dock while keeping Abandon Run in header', () => {
    const src = readFileSync(resolve(process.cwd(), 'src/pages/GymGauntletPage.jsx'), 'utf8');
    expect(src).toContain('dockTestId="gauntlet-stage-action-dock"');
    expect(src).toContain('label={`CHALLENGE ${currentStage.leaderName.toUpperCase()}`}');
    expect(src.match(/onClick=\{handleLaunchStageBattle\}/g)?.length).toBe(1);
    expect(src).toContain('Abandon Run');
  });

  it('consolidates /pokepacks home hero CTAs into ONE bottom dock + Showcase Binder while preserving exclusive EX grid', () => {
    const html = wrap(createElement(PokePacksPage, { param: null, onNavigate: () => {} }));
    expect(html).toContain('data-testid="pokepacks-home-dock"');
    expect(html).toContain('OPEN BOOSTER PACK');
    expect(html).toContain('Open Packs');
    expect(html).toContain('My Showcase Binder');
    expect(html).not.toContain('View My Collection (');
    expect(html).toContain('pl-dock-clearance');
    expect(html).toContain('/assets/pokepacks/pokepacks-ex-grid-bg.png');
  });

  it('deduplicates /pokequiz hub start buttons into ONE bottom dock while preserving dynamic arcade background', () => {
    const html = wrap(createElement(PokeQuizPage, { onNavigate: () => {} }));
    expect(html).toContain('data-testid="pokequiz-start-quiz-dock"');
    expect(html).toContain('START QUIZ · 10-ROUND BLITZ');
    expect(html).not.toContain('PLAY 10-ROUND BLITZ');
    expect(html).not.toContain('START ENDLESS STREAK');
    expect(html).toContain('pl-dock-clearance');
    expect(html).toContain('/assets/quiz/pokequiz-dynamic-bg.jpg');
  });
});
