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
const { default: PokeDraftLanding } = await import('../src/components/draft/PokeDraftLanding.jsx');
const { default: ModeLauncherHubPage } = await import('../src/pages/ModeLauncherHubPage.jsx');

const SAMPLE_FEATURED = [
  {
    id: 384,
    species_id: 384,
    name: 'rayquaza',
    display_name: 'Rayquaza',
    form_classification: 'default',
    primary_type: 'dragon',
    secondary_type: 'flying',
    official_artwork_url: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/384.png',
    pokemon_stats: {
      hp: 105,
      attack: 150,
      defense: 90,
      special_attack: 150,
      special_defense: 90,
      speed: 95,
      base_stat_total: 680,
    },
  },
];

function renderLanding(props = {}) {
  return renderToStaticMarkup(
    createElement(
      AuthProvider,
      null,
      createElement(
        ProgressionProvider,
        null,
        createElement(PokeDraftLanding, {
          onNavigate: () => {},
          queueState: 'idle',
          queueSeconds: 0,
          queueError: null,
          inviteCode: '',
          onInviteCodeChange: () => {},
          joining: false,
          joinError: null,
          onJoinSubmit: () => {},
          onFindHumanMatch: () => {},
          onCancelMatchmaking: () => {},
          cpuDifficulty: 'normal',
          onCpuDifficultyChange: () => {},
          startingCpu: false,
          cpuError: null,
          onStartCpuMatch: () => {},
          savedLocalDraft: null,
          initialFeaturedList: SAMPLE_FEATURED,
          ...props,
        })
      )
    )
  );
}

describe('PokéDraft Lobby UI Redesign', () => {
  afterEach(() => {
    mockSupabaseEnabled = true;
  });

  it('renders the hero header, live badges, quick actions, 3 game mode panels, featured showcase, and how-to-play cards', () => {
    const html = renderLanding();

    // Hero Header
    expect(html).toContain('POKÉMON DRAFT ARENA · POKÉDRAFT');
    expect(html).toContain('BUILD YOUR');
    expect(html).toContain('DREAM TEAM');
    expect(html).toContain('Choose your Pokémon. Challenge your friends. Become the Champion.');
    expect(html).toContain('LIVE DATA');
    expect(html).toContain('Connected');
    expect(html).toContain('Exit');

    // Quick Actions deduplicated into ONE unified Arena-3D master bottom dock (no duplicate top-right start bar)
    expect(html).not.toContain('SAVED LOCAL GAME IN PROGRESS');
    expect(html).not.toContain('PLAY LOCAL MULTIPLAYER (2–4P)');
    expect(html).not.toContain('Create Online Room');
    expect(html).toContain('data-testid="pokedraft-master-dock"');
    expect(html).toContain('START DRAFT · LOCAL MULTIPLAYER');

    // Online Multiplayer Panel
    expect(html).toContain('ONLINE MULTIPLAYER');
    expect(html).toContain('Remote 1v1');
    expect(html).toContain('Quick Matchmaking');
    expect(html).toContain('Enter Invite Code...');
    expect(html).toContain('>JOIN<');

    // Local Multiplayer Panel
    expect(html).toContain('LOCAL MULTIPLAYER');
    expect(html).toContain('Game Device: Pass &amp; Play');
    expect(html).toContain('2 Players');
    expect(html).toContain('3 Players');
    expect(html).toContain('4 Players');

    // Player vs CPU Panel
    expect(html).toContain('PLAYER VS CPU');
    expect(html).toContain('Solo Arena AI');
    for (const diff of ['EASY', 'NORMAL', 'HARD', 'EXPERT']) {
      expect(html).toContain(`>${diff}<`);
    }

    // Featured Pokémon Showcase (dynamic real catalogue stats, never hardcoded Eternamax Eternatus)
    expect(html).toContain('FEATURED POKÉMON');
    expect(html).toContain('Rayquaza');
    expect(html).toContain('#0384');
    expect(html).not.toContain('Eternamax Eternatus');
    expect(html).toContain('>HP<');
    expect(html).toContain('>ATK<');
    expect(html).toContain('>DEF<');
    expect(html).toContain('>SPA<');
    expect(html).toContain('>SPD<');
    expect(html).toContain('>SPE<');
    expect(html).toContain('>BST<');
    expect(html).toContain('105'); // HP
    expect(html).toContain('150'); // ATK / SPA
    expect(html).toContain('90');  // DEF / SPD
    expect(html).toContain('95');  // SPE
    expect(html).toContain('680'); // Computed BST

    // Bottom 3 Instructional Cards
    expect(html).toContain('01');
    expect(html).toContain('Create or join a game');
    expect(html).toContain('02');
    expect(html).toContain('Take turns selecting Pokémon');
    expect(html).toContain('03');
    expect(html).toContain('Complete your team and battle');
  });

  it('displays real Saved Local Game in Progress banner only for active sessions and supports CPU difficulty label updates', () => {
    const activeHtml = renderLanding({
      cpuDifficulty: 'expert',
      savedLocalDraft: {
        id: 'local-1',
        phase: 'drafting',
        players: [{ name: 'P1' }, { name: 'P2' }, { name: 'P3' }],
        currentRound: 4,
        picksCount: 8,
        totalPicks: 18,
      },
    });

    expect(activeHtml).toContain('SAVED LOCAL GAME IN PROGRESS');
    expect(activeHtml).toContain('3 Players');
    expect(activeHtml).toContain('Round');
    expect(activeHtml).toContain('8/18 picks');
    expect(activeHtml).toContain('CONTINUE LOCAL GAME');
    expect(activeHtml).toContain('Championship AI · targets 490+ BST');
    expect(activeHtml).toContain('aria-pressed="true"');

    const completedHtml = renderLanding({
      savedLocalDraft: {
        id: 'local-done',
        phase: 'results',
        players: [{ name: 'P1' }, { name: 'P2' }],
        currentRound: 6,
        picksCount: 12,
        totalPicks: 12,
      },
    });
    expect(completedHtml).not.toContain('SAVED LOCAL GAME IN PROGRESS');
  });

  it('shows Offline/Disconnected truthfully and renders matchmaking waiting and error states accurately', () => {
    mockSupabaseEnabled = false;

    const offlineHtml = renderLanding({
      queueState: 'searching',
      queueSeconds: 14,
      queueError: 'Sign in required for online queue.',
      joinError: 'Invalid invite code.',
      cpuError: 'Failed to initialize room.',
      initialFeaturedList: [],
    });

    expect(offlineHtml).toContain('Offline');
    expect(offlineHtml).toContain('Disconnected');
    expect(offlineHtml).not.toContain('LIVE DATA');
    expect(offlineHtml).toContain('Searching opponent...');
    expect(offlineHtml).toContain('14s');
    expect(offlineHtml).toContain('Cancel Matchmaking');
    expect(offlineHtml).toContain('Sign in required for online queue.');
    expect(offlineHtml).toContain('Invalid invite code.');
    expect(offlineHtml).toContain('Failed to initialize room.');
  });

  it('preserves ModeLauncherHubPage draft integration and reuses single shared App sidebar without duplication', () => {
    const landingSource = readFileSync(
      resolve(process.cwd(), 'src/components/draft/PokeDraftLanding.jsx'),
      'utf8'
    );
    expect(landingSource).toContain("formClassification: 'default'");
    expect(landingSource).not.toContain('Eternamax Eternatus');
    expect(landingSource).not.toContain('EsportsSidebar');

    const appSource = readFileSync(resolve(process.cwd(), 'src/App.jsx'), 'utf8');
    expect(appSource).toContain("'draft-hub'");
    expect(appSource).not.toContain('<EsportsSidebar');

    const hubHtml = renderToStaticMarkup(
      createElement(
        AuthProvider,
        null,
        createElement(
          ProgressionProvider,
          null,
          createElement(ModeLauncherHubPage, {
            mode: 'draft',
            onNavigate: () => {},
          })
        )
      )
    );
    expect(hubHtml).toContain('BUILD YOUR');
    expect(hubHtml).toContain('ONLINE MULTIPLAYER');
    expect(hubHtml).toContain('LOCAL MULTIPLAYER');
    expect(hubHtml).toContain('PLAYER VS CPU');
  });
});
