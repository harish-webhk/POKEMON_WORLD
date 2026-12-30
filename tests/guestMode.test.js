import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const authCalls = [];

const mockSupabase = {
  auth: {
    getSession: vi.fn(async () => ({ data: { session: null }, error: null })),
    signInAnonymously: vi.fn(async () => ({
      data: { user: null, session: null },
      error: { message: 'Anonymous sign-ins are disabled' },
    })),
    updateUser: vi.fn(async () => ({ data: { user: { id: 'u-1' } }, error: null })),
    signInWithPassword: vi.fn(async (args) => {
      authCalls.push(['signIn', args]);
      return {
        data: {
          user: { id: 'u-registered', email: args.email },
          session: { access_token: 'tok', user: { id: 'u-registered', email: args.email } },
        },
        error: null,
      };
    }),
    signOut: vi.fn(async () => ({ error: null })),
  },
  rpc: vi.fn(),
  from: vi.fn(),
};

vi.mock('../src/services/supabaseClient.js', () => ({
  isSupabaseConfigured: () => true,
  supabase: mockSupabase,
}));

const {
  GUEST_SESSION_STORAGE_KEY,
  clearGuestSession,
  generateDefaultGuestName,
  generateGuestId,
  getOrCreateGuestSession,
  hasEligibleGuestProgress,
  isValidGuestId,
  loadGuestSession,
  recordGuestMatchResult,
  sanitizeGuestDisplayName,
  sanitizeGuestSession,
  updateGuestProfile,
} = await import('../src/services/guestSession.js');

const {
  linkAnonymousGuestToEmail,
  signInAsAnonymousGuest,
} = await import('../src/services/authService.js');

const {
  buildLocalCpuPlayers,
  commitLocalSurprisePick,
  createLocalDraftSession,
  decideLocalCpuDraftStep,
  getNextLocalSurprisePokemonId,
} = await import('../src/utils/localDraftEngine.js');

const { buildInitialEngineState } = await import(
  '../src/hooks/useLocalInteractiveBattle.js'
);

function installMockWindowStorage(initialEntries = {}) {
  const store = new Map(Object.entries(initialEntries));
  globalThis.window = {
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
      _dump: () => Object.fromEntries(store.entries()),
    },
  };
  return store;
}

function makeMockPokemon(id, bst = 530) {
  return {
    id,
    species_id: id,
    name: `mon-${id}`,
    display_name: `MockMon ${id}`,
    primary_type: 'fire',
    secondary_type: 'flying',
    hp: 90,
    attack: 100,
    defense: 85,
    special_attack: 95,
    special_defense: 85,
    speed: 95,
    base_stat_total: bst,
    pokemon_stats: {
      hp: 90,
      attack: 100,
      defense: 85,
      special_attack: 95,
      special_defense: 85,
      speed: 95,
      base_stat_total: bst,
    },
    official_artwork_url: `https://example.com/${id}.png`,
    front_default_sprite: `https://example.com/s/${id}.png`,
    pokemon_moves: [{ move_id: 1, name: 'flamethrower', display_name: 'Flamethrower', power: 90, accuracy: 100, type: 'fire', damage_class: 'special', pp: 15 }],
  };
}

function readFile(rel) {
  return fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
}

describe('Guest Mode + Optional Sign-In Comprehensive Verification', () => {
  beforeEach(() => {
    installMockWindowStorage();
    clearGuestSession();
    authCalls.length = 0;
  });

  it('1, 6, 11, 12. creates persistent unique guest identities, survives refreshes, isolates separate sessions, and resets cleanly', () => {
    // Session A enters as guest
    const sessionA1 = getOrCreateGuestSession({ entryChosen: true });
    expect(isValidGuestId(sessionA1.id)).toBe(true);
    expect(sessionA1.displayName).toMatch(/^Trainer_\d{4}$/);
    expect(sessionA1.isGuest).toBe(true);
    expect(sessionA1.entryChosen).toBe(true);

    // Customize display name + avatar and record a CPU match
    updateGuestProfile({ displayName: 'AshGuest', avatarKey: 'charizard' });
    recordGuestMatchResult({
      id: 'match-1',
      teamSize: 6,
      playerScore: 5,
      oppScore: 1,
      opponentName: 'PokéBot (Normal)',
      didWin: true,
      vsCpu: true,
      difficulty: 'normal',
    });

    // Simulate page refresh -> exact same guest ID & customized profile preserved (no duplication)
    const afterRefresh = getOrCreateGuestSession();
    expect(afterRefresh.id).toBe(sessionA1.id);
    expect(afterRefresh.displayName).toBe('AshGuest');
    expect(afterRefresh.avatarKey).toBe('charizard');
    expect(afterRefresh.stats.matchesPlayed).toBe(1);
    expect(afterRefresh.stats.wins).toBe(1);
    expect(hasEligibleGuestProgress(afterRefresh)).toBe(true);

    // Never stores sensitive JWT / access tokens in browser storage
    const storedRaw = globalThis.window.localStorage.getItem(GUEST_SESSION_STORAGE_KEY);
    expect(storedRaw).toBeTruthy();
    expect(storedRaw).not.toContain('access_token');
    expect(storedRaw).not.toContain('refresh_token');

    // Second independent browser session (Session B) gets a distinct guest ID
    const storeB = installMockWindowStorage();
    const sessionB = getOrCreateGuestSession({ entryChosen: true });
    expect(sessionB.id).not.toBe(sessionA1.id);
    expect(sessionB.displayName).toMatch(/^Trainer_\d{4}$/);
    expect(storeB.size).toBe(1);

    // Reset / logout clears session and mints fresh guest identity
    clearGuestSession();
    expect(loadGuestSession()).toBeNull();
    const freshAfterReset = getOrCreateGuestSession();
    expect(freshAfterReset.id).not.toBe(sessionB.id);
  });

  it('10. prevents guest impersonation and rejects tampered or malformed guest IDs', () => {
    expect(sanitizeGuestDisplayName('@red_kanto')).toBe('red_kanto');
    expect(sanitizeGuestDisplayName('   \n\t  ', 'Trainer_4821')).toBe('Trainer_4821');
    expect(isValidGuestId('00000000-0000-0000-0000-000000000001')).toBe(false);
    expect(isValidGuestId(generateGuestId())).toBe(true);
    expect(generateDefaultGuestName()).toMatch(/^Trainer_\d{4}$/);

    // Reject forged non-guest UUID inside storage payload
    expect(
      sanitizeGuestSession({
        id: '00000000-0000-0000-0000-000000000001',
        displayName: 'Imposter',
      })
    ).toBeNull();
  });

  it('3 & 4. supports Guest vs CPU PokéDraft drafting and interactive battle engine without an account', () => {
    const players = buildLocalCpuPlayers('GuestAsh', 'hard');
    expect(players[0].isCpu).toBe(false);
    expect(players[0].name).toBe('GuestAsh');
    expect(players[1].isCpu).toBe(true);
    expect(players[1].name).toBe('PokéBot (Hard)');

    const poolIds = Array.from({ length: 16 }, (_, i) => 200 + i);
    let draft = createLocalDraftSession({
      players,
      teamSize: 2,
      draftOrder: 'alternating',
      allowPass: true,
      maxPassesPerPlayer: 2,
      shuffledPoolIds: poolIds,
      eligibleTotalCount: poolIds.length,
      initialRevealPokemon: makeMockPokemon(200, 560),
      vsCpu: true,
      cpuDifficulty: 'hard',
    });

    expect(draft.vsCpu).toBe(true);

    // Guest makes Pick #1
    const nextId1 = getNextLocalSurprisePokemonId(draft, { ignoreCurrent: true });
    draft = commitLocalSurprisePick(draft, {
      playerId: players[0].id,
      slotNumber: 1,
      nextRevealPokemonRaw: makeMockPokemon(nextId1, 580),
    });

    // Turn advances to CPU ('local-cpu') and CPU picks role slot autonomously
    expect(draft.activePlayerId).toBe('local-cpu');
    const cpuDecision = decideLocalCpuDraftStep(draft);
    expect(cpuDecision.action).toBe('place');
    const nextId2 = getNextLocalSurprisePokemonId(draft, { ignoreCurrent: true });
    draft = commitLocalSurprisePick(draft, {
      playerId: 'local-cpu',
      slotNumber: cpuDecision.slotNumber,
      nextRevealPokemonRaw: makeMockPokemon(nextId2, 540),
    });
    expect(draft.teamsByPlayer['local-cpu']).toHaveLength(1);

    // Local interactive battle state initializes cleanly with vsCpu flag for CPU AI turns
    const battleEngine = buildInitialEngineState({
      matchKey: 'guest-cpu-1',
      teamAEntries: [{ slot_number: 1, pokemon_id: 200, pokemon: makeMockPokemon(200, 560) }],
      teamBEntries: [{ slot_number: 1, pokemon_id: 201, pokemon: makeMockPokemon(201, 580) }],
      playerA: players[0],
      playerB: players[1],
      vsCpu: true,
      cpuDifficulty: 'hard',
    });
    expect(battleEngine.vsCpu).toBe(true);
    expect(battleEngine.cpuDifficulty).toBe('hard');
  });

  it('7 & 8. handles Supabase anonymous auth fallback cleanly and checks optional account linking & security boundaries', async () => {
    await expect(signInAsAnonymousGuest({ displayName: 'GuestOne' })).rejects.toMatchObject({
      code: 'ANON_AUTH_DISABLED',
    });

    // Reject linking when session is not a Supabase anonymous session
    await expect(
      linkAnonymousGuestToEmail({ email: 'new@arena.gg', password: 'password123' })
    ).rejects.toThrow(/No active anonymous Supabase session/i);

    // When active anonymous Supabase session exists, updateUser links safely without duplicating user ID
    mockSupabase.auth.getSession.mockResolvedValueOnce({
      data: { session: { user: { id: 'anon-1', is_anonymous: true } } },
      error: null,
    });
    const linked = await linkAnonymousGuestToEmail({
      email: 'new@arena.gg',
      password: 'password123',
    });
    expect(linked.user.id).toBe('u-1');
  });

  it('2, 5, 8, 9. verifies UI routes, guest UX badges, CPU unlock, and strict RLS preservation', () => {
    const appSrc = readFile('src/App.jsx');
    const navbarSrc = readFile('src/components/Navbar.jsx');
    const homeSrc = readFile('src/pages/GameHomePage.jsx');
    const hubSrc = readFile('src/pages/ModeLauncherHubPage.jsx');
    const profileSrc = readFile('src/pages/ProfilePage.jsx');
    const loginSrc = readFile('src/pages/LoginPage.jsx');
    const registerSrc = readFile('src/pages/RegisterPage.jsx');
    const protectedSrc = readFile('src/components/ProtectedRoute.jsx');
    const sql003 = readFile('supabase/migrations/003_phase3_auth_rooms_lobby.sql');

    // Profile route is accessible to guests (no ProtectedRoute wall)
    expect(appSrc).toContain("{route === 'profile' && <ProfilePage onNavigate={navigate} />}");

    // Navbar displays Guest trainer name + Guest label + Sign In / Register
    expect(navbarSrc).toContain('activeTrainer.displayName');
    expect(navbarSrc).toContain('Guest');
    expect(navbarSrc).toContain('Sign In');

    // Login & Register provide prominent 1-click Continue as Guest entry
    expect(loginSrc).toContain('Continue as Guest');
    expect(registerSrc).toContain('Continue as Guest');
    expect(protectedSrc).toContain('Continue as Guest (vs CPU)');

    // Home & Launcher let guests reach PokéDraft & play vs CPU immediately without login redirect
    expect(homeSrc).toContain("route: 'draft-hub'");
    expect(hubSrc).toContain("onNavigate('draft-local', `cpu:${cpuDifficulty}`)");

    // Guest Profile shows temporary progress notice; Registered Profile never overwrites saved data
    expect(profileSrc).toContain('Guest · Not Saved Permanently');
    expect(profileSrc).toContain('Temporary Session Progress');
    expect(profileSrc).toContain('pendingGuestMigration');
    expect(profileSrc).toContain('was not overwritten');

    // RLS & server auth boundaries remain untouched and strict
    expect(sql003).toContain('host_id = auth.uid()');
    expect(sql003).toContain('public.is_active_room_member(id, auth.uid())');
  });
});
