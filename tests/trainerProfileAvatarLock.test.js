import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

vi.mock('../src/services/supabaseClient.js', () => ({
  isSupabaseConfigured: () => false,
  supabase: {
    auth: {
      getSession: vi.fn(async () => ({ data: { session: null }, error: null })),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: () => {} } } })),
    },
  },
}));

const { getCumulativeXpForLevel, getTrainerRankMeta } = await import('../src/progression/xpEngine.js');
const { loadGuestSession, updateGuestProfile } = await import('../src/services/guestSession.js');
const {
  clearGuestProgressionStore,
  equipCollectionAvatar,
  fetchTrainerProgressionBundle,
  loadGuestProgressionStore,
  revealMysteryMilestoneReward,
  saveGuestProgressionStore,
  selectStarterPokemon,
} = await import('../src/services/progressionService.js');
const { AuthProvider } = await import('../src/hooks/useAuth.jsx');
const { ProgressionProvider } = await import('../src/hooks/useProgression.jsx');
const { default: ProfilePage } = await import('../src/pages/ProfilePage.jsx');
const { default: TrainerProgressionHub } = await import('../src/components/progression/TrainerProgressionHub.jsx');

function installMockWindowStorage() {
  const store = new Map();
  globalThis.window = {
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    },
  };
}

describe('Trainer Headquarters Identity Lock & Level-Unlocked Avatar Enforcement', () => {
  beforeEach(() => {
    installMockWindowStorage();
    clearGuestProgressionStore();
  });

  it('completely removes Edit Trainer Identity, Custom Avatar URL, and manual preset picker from ProfilePage source & UI', () => {
    const src = readFileSync(resolve('src/pages/ProfilePage.jsx'), 'utf8');
    expect(src).not.toContain('Edit Trainer Identity');
    expect(src).not.toContain('Customize Guest Identity');
    expect(src).not.toContain('Custom Avatar URL');
    expect(src).not.toContain('AVATAR_PRESETS');
    expect(src).not.toContain('prof-username');
    expect(src).not.toContain('prof-display');
    expect(src).not.toContain('prof-avatar-url');
    expect(src).not.toContain('Save Changes');
    expect(src).not.toContain('Edit Profile');
    expect(src).not.toContain('Customize Guest');

    // Read-only identity + Create/Join room controls + TrainerProgressionHub remain intact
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

    expect(html).not.toContain('Edit Trainer Identity');
    expect(html).not.toContain('Custom Avatar URL');
    expect(html).not.toContain('Edit Profile');
    expect(html).not.toContain('Customize Guest');
    expect(html).toContain('GUEST TRAINER SESSION');
    expect(html).toContain('LV 1');
    expect(html).toContain('TRAINER LEVEL');
    expect(html).toContain('Draft &amp; Match History');
  });

  it('prominently renders Trainer Level, Rank, Trainer ID, XP bar, Next Milestone, and stats outside tab panels', async () => {
    const store8 = loadGuestProgressionStore();
    store8.total_xp = getCumulativeXpForLevel(8) + 60;
    store8.level = 8;
    saveGuestProgressionStore(store8);

    const b8 = await fetchTrainerProgressionBundle({ isAuthenticated: false });
    expect(b8.progression.level).toBe(8);
    expect(b8.progression.xpIntoLevel).toBe(60);

    const hubSrc = readFileSync(resolve('src/components/progression/TrainerProgressionHub.jsx'), 'utf8');
    const levelCardIdx = hubSrc.indexOf('data-testid="trainer-level-card"');
    const tabsIdx = hubSrc.indexOf('{/* Navigation Tabs */}');
    expect(levelCardIdx).toBeGreaterThan(-1);
    expect(tabsIdx).toBeGreaterThan(levelCardIdx);
    expect(hubSrc).toContain('LEVEL ${level} → LEVEL ${level + 1}');
    expect(hubSrc).toContain('Total Lifetime XP:');
    expect(hubSrc).toContain('Next Milestone:');
    expect(hubSrc).toContain('{rankMeta.title}');
    expect(getTrainerRankMeta(8).title.length).toBeGreaterThan(0);
    for (const statLabel of ['Matches', 'Wins', 'Losses', 'Draws', 'Win Rate', 'Pokémon', 'Badges']) {
      expect(hubSrc).toContain(statLabel);
    }

    const html = renderToStaticMarkup(
      createElement(
        AuthProvider,
        null,
        createElement(
          ProgressionProvider,
          null,
          createElement(TrainerProgressionHub, { onNavigate: () => {} })
        )
      )
    );
    expect(html).toContain('TRAINER LEVEL');
  });

  it('enforces equipping only unlocked collection Pokémon, blocks locked & unrevealed mystery rewards, and persists equipped avatar', async () => {
    await fetchTrainerProgressionBundle({ isAuthenticated: false });

    // Starter selection unlocks Charmander (#4) and equips it automatically
    await selectStarterPokemon({ pokemonId: 4, isAuthenticated: false });
    expect(loadGuestSession()?.avatarKey).toBe('charmander');

    // Cannot equip locked Pokémon (#6 Charizard, #445 Garchomp, or #493 Arceus)
    await expect(equipCollectionAvatar({ pokemonId: 6 })).rejects.toThrow(/Unlock this Pokémon/i);
    await expect(equipCollectionAvatar({ pokemonId: 445 })).rejects.toThrow(/Unlock this Pokémon/i);
    await expect(equipCollectionAvatar({ pokemonId: 493 })).rejects.toThrow(/Unlock this Pokémon/i);

    // Cannot equip unrevealed Mystery Pokémon (Lv.25 Ash-Greninja #10117) even at Lv.25 before reveal
    const store25 = loadGuestProgressionStore();
    store25.level = 25;
    store25.total_xp = getCumulativeXpForLevel(25);
    saveGuestProgressionStore(store25);
    await fetchTrainerProgressionBundle({ isAuthenticated: false });
    await expect(equipCollectionAvatar({ pokemonId: 10117 })).rejects.toThrow(/Unlock this Pokémon/i);

    // Once Lv.25 Mystery is revealed & unlocked, Ash-Greninja becomes equippable and persists
    await revealMysteryMilestoneReward({ milestoneLevel: 25, isAuthenticated: false });
    const equippedMystery = await equipCollectionAvatar({ pokemonId: 10117 });
    expect(equippedMystery.avatar_key).toBe('greninja-ash');
    expect(loadGuestSession()?.avatarKey).toBe('greninja-ash');

    // Tampered collection row for Level 100 Arceus while under Level 100 is still blocked
    const tampered = loadGuestProgressionStore();
    tampered.collection.push({
      pokemon_id: 493,
      name: 'arceus',
      display_name: 'Arceus',
      unlock_source: 'level_100',
      milestone_level: 100,
    });
    saveGuestProgressionStore(tampered);
    await expect(equipCollectionAvatar({ pokemonId: 493 })).rejects.toThrow(/Reach Trainer Level 100/i);

    // Reaching Level 100 unlocks Arceus cleanly and allows equipping & persisting across session loads
    const store100 = loadGuestProgressionStore();
    store100.collection = store100.collection.filter((c) => Number(c.pokemon_id) !== 493);
    store100.level = 100;
    store100.total_xp = getCumulativeXpForLevel(100);
    saveGuestProgressionStore(store100);

    await fetchTrainerProgressionBundle({ isAuthenticated: false });
    const equippedArceus = await equipCollectionAvatar({ pokemonId: 493 });
    expect(equippedArceus.avatar_key).toBe('arceus');
    expect(equippedArceus.avatar_url).toContain('/493.png');
    expect(loadGuestSession()?.avatarKey).toBe('arceus');

    // Preserve pre-existing non-default avatarKey unless explicitly changed via collection
    updateGuestProfile({ displayName: 'ChampionRed' });
    expect(loadGuestSession()?.avatarKey).toBe('arceus');
    expect(loadGuestSession()?.displayName).toBe('ChampionRed');
  });
});
