import { afterEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

let mockSupabaseEnabled = false;
let mockRpcResult = { data: [], error: null };
let mockDraftSessionsResult = { data: [], error: null };

vi.mock('../src/services/supabaseClient.js', () => ({
  isSupabaseConfigured: () => mockSupabaseEnabled,
  supabase: {
    auth: {
      getSession: vi.fn(async () => ({ data: { session: null }, error: null })),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: () => {} } } })),
    },
    rpc: vi.fn(async () => mockRpcResult),
    from: vi.fn(() => {
      const chain = {
        select: vi.fn(() => chain),
        eq: vi.fn(() => chain),
        or: vi.fn(() => chain),
        order: vi.fn(() => chain),
        limit: vi.fn(async () => mockDraftSessionsResult),
      };
      return chain;
    }),
  },
}));

const { AuthProvider } = await import('../src/hooks/useAuth.jsx');
const { ProgressionProvider } = await import('../src/hooks/useProgression.jsx');
const {
  LOCAL_DRAFT_HISTORY_KEY,
  clearLocalDraftHistory,
  loadLocalDraftHistory,
  recordCompletedLocalDraftHistory,
} = await import('../src/utils/localDraftEngine.js');
const { fetchCombinedDraftHistory, fetchMyDraftHistory } = await import(
  '../src/services/roomService.js'
);
const { default: ProfilePage } = await import('../src/pages/ProfilePage.jsx');

function installMockStorage(initial = {}) {
  const store = new Map(Object.entries(initial));
  vi.stubGlobal('window', {
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    },
    sessionStorage: {
      getItem: () => null,
      setItem: () => {},
      removeItem: () => {},
    },
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => true,
  });
  return store;
}

describe('Draft History Persistence, Querying & Profile Display', () => {
  afterEach(() => {
    mockSupabaseEnabled = false;
    mockRpcResult = { data: [], error: null };
    mockDraftSessionsResult = { data: [], error: null };
    vi.unstubAllGlobals();
  });

  it('persists completed local/CPU drafts in localStorage and enriches without duplicating when battle completes', () => {
    const store = installMockStorage();

    const completedSession = {
      id: 'local-draft-101',
      phase: 'draft_complete',
      vsCpu: true,
      cpuDifficulty: 'hard',
      playerCount: 2,
      teamSize: 3,
      draftOrder: 'snake',
      createdAt: '2026-12-08T18:00:00.000Z',
      players: [
        { id: 'local-p1', name: 'Ash', isCpu: false },
        { id: 'local-cpu', name: 'PokéBot (Hard)', isCpu: true },
      ],
      teamsByPlayer: {
        'local-p1': [
          { pokemon_id: 6, pokemon: { display_name: 'Charizard' } },
          { pokemon_id: 25, pokemon: { display_name: 'Pikachu' } },
          { pokemon_id: 448, pokemon: { display_name: 'Lucario' } },
        ],
        'local-cpu': [
          { pokemon_id: 9, pokemon: { display_name: 'Blastoise' } },
        ],
      },
    };

    const first = recordCompletedLocalDraftHistory(completedSession);
    expect(first?.id).toBe('local-draft-101');
    expect(store.get(LOCAL_DRAFT_HISTORY_KEY)).toBeTruthy();

    // Update same draft id with battle result
    recordCompletedLocalDraftHistory(completedSession, {
      winnerName: 'Ash',
      scoreText: '3–1',
      didWin: true,
    });

    const loaded = loadLocalDraftHistory();
    expect(loaded).toHaveLength(1);
    expect(loaded[0].room_name).toBe('Ash vs PokéBot (Hard)');
    expect(loaded[0].score_text).toBe('3–1');
    expect(loaded[0].did_win).toBe(true);
    expect(loaded[0].players[0].pokemonNames).toEqual(['Charizard', 'Pikachu', 'Lucario']);

    clearLocalDraftHistory();
    expect(loadLocalDraftHistory()).toEqual([]);
  });

  it('merges Supabase completed rooms/drafts with local draft history and reports errors without hiding local records', async () => {
    installMockStorage();
    recordCompletedLocalDraftHistory({
      id: 'local-solo-1',
      phase: 'draft_complete',
      vsCpu: true,
      cpuDifficulty: 'normal',
      playerCount: 2,
      teamSize: 6,
      players: [
        { id: 'p1', name: 'Trainer', isCpu: false },
        { id: 'p2', name: 'PokéBot', isCpu: true },
      ],
      teamsByPlayer: { p1: [], p2: [] },
      createdAt: '2026-12-08T19:00:00.000Z',
    });

    mockSupabaseEnabled = true;
    mockRpcResult = {
      data: [
        {
          id: 'room-1',
          room_name: 'Indigo PokéDraft Cup',
          invite_code: 'PK884422',
          status: 'completed',
          game_mode: 'draft',
          is_cpu_match: false,
          created_at: '2026-12-08T17:00:00.000Z',
          completed_at: '2026-12-08T17:30:00.000Z',
        },
      ],
      error: null,
    };
    mockDraftSessionsResult = {
      data: [
        {
          room_id: 'room-2',
          status: 'completed',
          team_size: 6,
          draft_order: 'alternating',
          completed_at: '2026-12-08T18:30:00.000Z',
          rooms: {
            id: 'room-2',
            room_name: 'CPU Rematch Arena',
            invite_code: 'PK991100',
            status: 'in_draft',
            game_mode: 'draft',
            is_cpu_match: true,
            cpu_difficulty: 'expert',
            created_at: '2026-12-08T18:00:00.000Z',
          },
        },
      ],
      error: null,
    };

    const { items, remoteError } = await fetchCombinedDraftHistory({
      userId: 'user-123',
      isRegistered: true,
      limit: 20,
    });

    expect(remoteError).toBeNull();
    expect(items.map((x) => x.id)).toEqual(['local-solo-1', 'room-2', 'room-1']);

    // Verify fetchMyDraftHistory propagates error if both Supabase queries fail instead of failing silently
    mockRpcResult = { data: null, error: { message: 'RPC unavailable' } };
    mockDraftSessionsResult = { data: null, error: { message: 'RLS denied' } };

    const fallbackResult = await fetchCombinedDraftHistory({
      userId: 'user-123',
      isRegistered: true,
      limit: 20,
    });
    expect(fallbackResult.remoteError).toBeTruthy();
    expect(fallbackResult.items.some((x) => x.id === 'local-solo-1')).toBe(true);
    await expect(fetchMyDraftHistory('user-123')).rejects.toThrow();
  });

  it('renders Draft & Match History section cleanly in ProfilePage and wires LocalDraftPage & EsportsSidebar persistence', () => {
    const html = renderToStaticMarkup(
      createElement(
        AuthProvider,
        null,
        createElement(
          ProgressionProvider,
          null,
          createElement(ProfilePage, { onNavigate: () => {} })
        )
      )
    );

    expect(html).toContain('draft-history-section');
    expect(html).toContain('DRAFT HISTORY · COMPLETED ARENAS');
    expect(html).toContain('Draft &amp; Match History');
    expect(html).toContain('New Draft');

    const localDraftSource = readFileSync(
      resolve(process.cwd(), 'src/pages/LocalDraftPage.jsx'),
      'utf8'
    );
    expect(localDraftSource).toContain('recordCompletedLocalDraftHistory(session)');

    const sidebarSource = readFileSync(
      resolve(process.cwd(), 'src/components/EsportsSidebar.jsx'),
      'utf8'
    );
    expect(sidebarSource).toContain('poke_focus_draft_history');
    expect(sidebarSource).toContain('poke-focus-draft-history');

    const homeSource = readFileSync(
      resolve(process.cwd(), 'src/pages/GameHomePage.jsx'),
      'utf8'
    );
    expect(homeSource).toContain('fetchCombinedDraftHistory');
  });
});
