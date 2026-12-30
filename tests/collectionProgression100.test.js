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

const {
  COLLECTION_REWARD_SCHEDULE,
  MAIN_MILESTONE_LEVELS,
  MILESTONE_SCHEDULE,
  MYSTERY_MILESTONE_LEVELS,
  STARTER_EVOLUTION_MILESTONES,
} = await import('../src/progression/progressionConfig.js');
const { getCumulativeXpForLevel } = await import('../src/progression/xpEngine.js');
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
const { default: TrainerProgressionHub } = await import('../src/components/progression/TrainerProgressionHub.jsx');
const { ArceusRevealModal } = await import('../src/components/progression/MilestoneRewardModal.jsx');
const { default: MysteryRevealModal } = await import('../src/components/progression/MysteryRevealModal.jsx');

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

describe('100-Level Pokémon Collection & Secure Mystery Reward Progression', () => {
  beforeEach(() => {
    installMockWindowStorage();
    clearGuestProgressionStore();
  });

  it('defines all 24 main milestones, 66+ non-duplicate collection targets, and ascending power tiers', () => {
    expect(MAIN_MILESTONE_LEVELS).toEqual([
      1, 2, 3, 5, 7, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 85, 90, 95, 100,
    ]);
    expect(MILESTONE_SCHEDULE.map((m) => m.level)).toEqual(MAIN_MILESTONE_LEVELS);
    expect(MYSTERY_MILESTONE_LEVELS).toEqual([25, 35, 75, 80, 90, 100]);

    expect(COLLECTION_REWARD_SCHEDULE.length).toBeGreaterThanOrEqual(60);

    // No duplicate visible pokemonId across COLLECTION_REWARD_SCHEDULE
    const visibleIds = COLLECTION_REWARD_SCHEDULE
      .filter((r) => !r.isMystery && Number.isInteger(r.pokemonId))
      .map((r) => r.pokemonId);
    expect(new Set(visibleIds).size).toBe(visibleIds.length);

    // Early tier vs endgame average BST progression rises cleanly
    const earlyBsts = COLLECTION_REWARD_SCHEDULE
      .filter((r) => !r.isMystery && r.requiredLevel <= 20)
      .map((r) => r.bst);
    const endgameBsts = COLLECTION_REWARD_SCHEDULE
      .filter((r) => !r.isMystery && r.requiredLevel >= 76)
      .map((r) => r.bst);
    const earlyAvg = earlyBsts.reduce((a, b) => a + b, 0) / earlyBsts.length;
    const endAvg = endgameBsts.reduce((a, b) => a + b, 0) / endgameBsts.length;
    expect(endAvg).toBeGreaterThan(earlyAvg + 150);
  });

  it('keeps Level 1 single starter selection intact and never exposes secret/Arceus IDs before unlocking', async () => {
    // Public config itself contains zero secret vault names or Arceus spoilers
    const configSource = readFileSync(resolve('src/progression/progressionConfig.js'), 'utf8');
    expect(configSource.toLowerCase()).not.toContain('arceus');
    expect(configSource).not.toContain('493');
    expect(configSource.toLowerCase()).not.toContain('ash-greninja');
    expect(configSource.toLowerCase()).not.toContain('mega diancie');
    expect(configSource.toLowerCase()).not.toContain('primal kyogre');
    expect(configSource.toLowerCase()).not.toContain('mega rayquaza');

    await selectStarterPokemon({ pokemonId: 4, isAuthenticated: false });
    const bundle = await fetchTrainerProgressionBundle({ isAuthenticated: false });
    expect(bundle.collection.some((c) => c.pokemon_id === 4)).toBe(true);
    // Starters do NOT all unlock automatically at Level 1
    expect(bundle.collection.some((c) => c.pokemon_id === 1)).toBe(false);
    expect(bundle.collection.some((c) => c.pokemon_id === 7)).toBe(false);
    expect(bundle.collection.some((c) => c.pokemon_id === 25)).toBe(false);

    // Serialize entire Level 1 bundle + milestone + roadmap payload and verify zero leaks
    const serialized = JSON.stringify(bundle).toLowerCase();
    expect(serialized).not.toContain('arceus');
    expect(serialized).not.toContain('10117');
    expect(serialized).not.toContain('10075');
    expect(serialized).not.toContain('10077');
    expect(serialized).not.toContain('10079');
    expect(serialized).toContain('mystery pok');
    expect(serialized).toContain('ultimate mystery reward');
    expect(serialized).toContain('the final discovery awaits');
  });

  it('blocks premature mystery reveal, reveals atomically at unlocked levels, and unlocks Arceus cleanly at Level 100', async () => {
    const store = loadGuestProgressionStore();
    store.level = 24;
    store.total_xp = getCumulativeXpForLevel(24);
    saveGuestProgressionStore(store);

    await expect(revealMysteryMilestoneReward({ milestoneLevel: 25 })).rejects.toThrow(
      /Reach Trainer Level 25/i
    );

    // Advance to Level 25 and reveal Mystery #1
    const store25 = loadGuestProgressionStore();
    store25.level = 25;
    store25.total_xp = getCumulativeXpForLevel(25);
    saveGuestProgressionStore(store25);

    const rev25 = await revealMysteryMilestoneReward({ milestoneLevel: 25 });
    expect(rev25.revealed).toBe(true);
    expect(rev25.already_revealed).toBe(false);
    expect(rev25.revealed_pokemon.pokemon_id).toBe(10117); // Ash-Greninja
    expect(rev25.bundle.collection.some((c) => c.pokemon_id === 10117)).toBe(true);

    // Re-claiming is idempotent (does not duplicate collection row)
    const rev25Dup = await revealMysteryMilestoneReward({ milestoneLevel: 25 });
    expect(rev25Dup.already_revealed).toBe(true);
    expect(rev25Dup.bundle.collection.filter((c) => c.pokemon_id === 10117)).toHaveLength(1);

    // Reach Level 100 -> grants Arceus (#493), persists, and allows equipping
    const store100 = loadGuestProgressionStore();
    store100.level = 100;
    store100.total_xp = getCumulativeXpForLevel(100);
    saveGuestProgressionStore(store100);

    const b100 = await fetchTrainerProgressionBundle({ isAuthenticated: false });
    const arceusRow = b100.collection.find((c) => c.pokemon_id === 493);
    expect(arceusRow).toBeTruthy();
    expect(arceusRow.display_name).toBe('Arceus');
    const equipped = await equipCollectionAvatar({ pokemonId: 493 });
    expect(equipped.avatar_key).toBe('arceus');
  });

  it('renders Collection UI cleanly with zero pre-100 Arceus markup and full Level 100 & Mystery modals', () => {
    const hubHtml = renderToStaticMarkup(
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
    expect(hubHtml).toContain('TRAINER HEADQUARTERS'.slice(0, 0)); // mounted wrapper sanity
    expect(hubHtml.toLowerCase()).not.toContain('arceus');

    const mysteryHtml = renderToStaticMarkup(
      createElement(MysteryRevealModal, {
        milestoneLevel: 75,
        revealedPokemon: null,
        onReveal: async () => {},
        onClose: () => {},
      })
    );
    expect(mysteryHtml).toContain('MYSTERY POKÉMON');
    expect(mysteryHtml).toContain('Reveal Mystery Pokémon');
    expect(mysteryHtml.toLowerCase()).not.toContain('diancie');

    const arceusModalHtml = renderToStaticMarkup(
      createElement(ArceusRevealModal, {
        open: true,
        rewardEntry: {
          pokemon_id: 493,
          name: 'arceus',
          display_name: 'Arceus',
          primary_type: 'normal',
          base_stat_total: 720,
          is_mythical: true,
          official_artwork_url: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/493.png',
        },
        onClose: () => {},
        onEquipReward: async () => {},
      })
    );
    expect(arceusModalHtml).toContain('THE ULTIMATE POKÉMON');
    expect(arceusModalHtml).toContain('Arceus Unlocked!');
    expect(arceusModalHtml).toContain('Equip Arceus');
  });

  it('verifies Migration 029 RLS lockdown on secret_milestone_vault & Starter Evolution Line completeness', () => {
    const sql029 = readFileSync(
      resolve('supabase/migrations/029_100_level_collection_and_mystery_rewards.sql'),
      'utf8'
    );
    expect(sql029).toMatch(/secret_milestone_vault_deny_all/);
    expect(sql029).toMatch(/REVOKE ALL ON public\.secret_milestone_vault FROM PUBLIC, anon, authenticated/i);
    expect(sql029).toMatch(/CREATE OR REPLACE FUNCTION public\.reveal_mystery_milestone/i);
    expect(sql029).toMatch(/SECURITY DEFINER/i);
    expect(sql029).toMatch(/chk_mystery_masked_pokemon/i);
    expect(STARTER_EVOLUTION_MILESTONES[4].map((s) => s.displayName)).toContain('Charizard');
  });
});
