import { afterEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

let mockSupabaseEnabled = true;

vi.mock('../src/services/supabaseClient.js', () => ({
  isSupabaseConfigured: () => mockSupabaseEnabled,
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

const { AuthProvider } = await import('../src/hooks/useAuth.jsx');
const { ProgressionProvider } = await import('../src/hooks/useProgression.jsx');
const { getStarterPokemonRoster } = await import('../src/arena2d/arena2dProgression.js');
const { default: PokemonArena2DPage } = await import('../src/pages/PokemonArena2DPage.jsx');
const { default: Arena2DTeamBuilder } = await import('../src/components/arena2d/Arena2DTeamBuilder.jsx');

function renderArena2D(param = null) {
  return renderToStaticMarkup(
    createElement(
      AuthProvider,
      null,
      createElement(
        ProgressionProvider,
        null,
        createElement(PokemonArena2DPage, {
          param,
          typeMatrix: [],
          onNavigate: () => {},
        })
      )
    )
  );
}

describe('Pokémon Arena 2D Main Menu Redesign', () => {
  afterEach(() => {
    mockSupabaseEnabled = true;
  });

  it('renders top control bar, circular holographic Pokémon showcase, and all 7 mode rows with Quick Battle active', () => {
    const html = renderArena2D();

    // Category badge & top controls
    expect(html).toContain('POKÉMON DRAFT ARENA · REAL-TIME 3D ARENA');
    expect(html).toContain('Back to Main App');
    expect(html).toContain('How to Play');
    expect(html).toContain('Settings');
    expect(html).toContain('LIVE DATA');
    expect(html).toContain('Connected');
    expect(html).toContain('Exit');

    // Center holographic title & ring showcase
    expect(html).toContain('Circular Holographic Pokémon Showcase');
    expect(html).toContain('REAL-TIME 3D ARENA');
    expect(html).toContain('POKÉMON');
    expect(html).toContain('ARENA 3D');
    expect(html).toContain('Real-Time Movement • Typed Skillshots • Tactical Teams');
    expect(html).toContain('arena2d-holo-spin');
    expect(html).toContain('arena2d-float');

    // All 10 perimeter Pokémon from starter roster rendered with valid artwork
    const ringRoster = getStarterPokemonRoster().slice(0, 10);
    expect(ringRoster).toHaveLength(10);
    for (const mon of ringRoster) {
      expect(html).toContain(mon.display_name);
      expect(html).toContain(`official-artwork/${mon.id}.png`);
    }

    // Mode Selection Panel & corner brackets
    expect(html).toContain('esports-corner-tl');
    expect(html).toContain('esports-corner-tr');
    expect(html).toContain('esports-corner-bl');
    expect(html).toContain('esports-corner-br');
    expect(html).toContain('SELECT MODE');
    expect(html).toContain('KING OF MONSTERS');

    const expectedModes = [
      ['Quick Battle', 'Pick squad &amp; fight fast.'],
      ['VS CPU', 'Easy • Normal • Hard • Expert'],
      ['Story Mode', '5 Arena Guardian chapters.'],
      ['Endless Tower', 'Climb ascending floors.'],
      ['Your Teams', 'Build, edit &amp; save squads.'],
      ['Online', 'Private Rooms • Invite Codes'],
    ];
    for (const [label, desc] of expectedModes) {
      expect(html).toContain(label);
      expect(html).toContain(desc);
    }
    expect(html).not.toContain('Card Packs');
    expect(html).not.toContain('Unlock cards with tokens');
    expect(html).not.toContain('Local Pass &amp; Play');

    // Quick Battle highlighted by default & accurate real format footer
    expect(html).toContain('aria-current="true"');
    expect(html).toContain('FORMAT: 3 VS 3 + WASD + IJKL + H');
    expect(html).toContain('REAL-TIME');
  });

  it('shows Offline and Disconnected when Supabase is not configured', () => {
    mockSupabaseEnabled = false;
    const html = renderArena2D();

    expect(html).toContain('Offline');
    expect(html).toContain('Disconnected');
    expect(html).not.toContain('LIVE DATA');
  });

  it('preserves all connected Arena 3D mode sub-views (builder, story, tower, teams, redesigned online)', () => {
    const cpuBuilderHtml = renderArena2D('cpu');
    expect(cpuBuilderHtml).toContain('FIGHT!');
    expect(cpuBuilderHtml).toContain('Save Team');
    expect(renderArena2D('story')).toContain('STORY CAMPAIGN');
    expect(renderArena2D('tower')).toContain('Endless Battle Tower');
    expect(renderArena2D('teams')).toContain('Create New Team');

    // /arena-3d/packs redirects safely back to Arena Home (Card Packs removed)
    expect(renderArena2D('packs')).toContain('SELECT MODE');
    expect(renderArena2D('packs')).not.toContain('Pack Tokens:');

    // /arena-3d/online renders the Pro Max dual frosted-glass lobby with zero Local/One-Device tab
    const onlineHtml = renderArena2D('online');
    expect(onlineHtml).toContain('ARENA 3D // ONLINE MULTIPLAYER');
    expect(onlineHtml).toContain('ONLINE SERVERS READY');
    expect(onlineHtml).toContain('CREATE ONLINE ROOM');
    expect(onlineHtml).toContain('JOIN WITH CODE');
    expect(onlineHtml).toContain('6v6 RECOMMENDED');
    expect(onlineHtml).toContain('3v3');
    expect(onlineHtml).toContain('CREATE ROOM &amp; GET CODE');
    expect(onlineHtml).toContain('ENTER ROOM CODE...');
    expect(onlineHtml).toContain('JOIN BATTLE ROOM');
    expect(onlineHtml).toContain('draft-stadium-bg.png');
    expect(onlineHtml).toContain('Real-time 3D Battles');
    expect(onlineHtml).not.toContain('Local / One-Device');
    expect(onlineHtml).not.toContain('Pass &amp; Play');
  });

  it('includes reduced-motion safe animations in CSS and avoids duplicating the sidebar inside PokemonArena2DPage', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/styles/index.css'), 'utf8');
    expect(css).toContain('@keyframes arena2dFloat');
    expect(css).toContain('@keyframes arena2dSpinSlow');
    expect(css).toContain('prefers-reduced-motion: reduce');
    expect(css).toContain('.arena2d-holo-spin,.arena2d-float');

    const pageSource = readFileSync(
      resolve(process.cwd(), 'src/pages/PokemonArena2DPage.jsx'),
      'utf8'
    );
    expect(pageSource).not.toContain('EsportsSidebar');

    const appSource = readFileSync(resolve(process.cwd(), 'src/App.jsx'), 'utf8');
    expect(appSource).toContain("'arena-3d'");
    expect(appSource).not.toContain('<EsportsSidebar');
  });

  it('renders visible labels and hints on all 4 buttons inside Select CPU Difficulty modal', () => {
    const modalHtml = renderToStaticMarkup(
      createElement(Arena2DTeamBuilder, {
        mode: 'cpu',
        onBack: () => {},
        onStartMatch: () => {},
        initialShowDifficultyModal: true,
      })
    );

    expect(modalHtml).toContain('Select CPU Difficulty');
    for (const [label, hint] of [
      ['Easy', 'Relaxed pacing · Basic spacing'],
      ['Normal', 'Balanced AI · Strafes &amp; attacks'],
      ['Hard', 'Tactical AI · Dodges projectiles'],
      ['Expert', 'Peak AI · Dodges &amp; timed Protect'],
    ]) {
      expect(modalHtml).toContain(`>${label}<`);
      expect(modalHtml).toContain(hint);
    }
  });
});
