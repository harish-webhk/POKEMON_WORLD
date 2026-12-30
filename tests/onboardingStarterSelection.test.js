import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { LEVEL_1_STARTERS } from '../src/progression/progressionConfig.js';

vi.mock('../src/hooks/useAuth.jsx', () => ({
  useAuth: () => ({
    profile: { username: '', display_name: 'Trainer' },
    guestSession: null,
    pendingGuestMigration: null,
    completeOnboarding: vi.fn(),
  }),
}));

vi.mock('../src/hooks/useProgression.jsx', () => ({
  useProgression: () => ({
    selectStarter: vi.fn(),
    refreshProgression: vi.fn(),
  }),
}));

vi.mock('../src/hooks/useNavigationHistory.jsx', () => ({
  NavigationHistoryContext: null,
  useNavigationHistory: () => null,
}));

describe('New Account Onboarding — Classic Starter Pokémon Selection', () => {
  it('renders CHOOSE YOUR STARTER POKÉMON with exactly the 4 classic starters and no preselection', async () => {
    const { default: OnboardingPage } = await import('../src/pages/OnboardingPage.jsx');
    const html = renderToStaticMarkup(
      createElement(OnboardingPage, { onNavigate: () => {} })
    );

    expect(html).toContain('CHOOSE YOUR STARTER POKÉMON');
    expect(html).toContain('Every great journey begins with a partner. Choose your first Pokémon!');

    // Exactly 4 starter cards
    expect(html).toContain('starter-card-pikachu');
    expect(html).toContain('starter-card-charmander');
    expect(html).toContain('starter-card-bulbasaur');
    expect(html).toContain('starter-card-squirtle');

    // Type badges
    expect(html).toContain('>electric<');
    expect(html).toContain('>fire<');
    expect(html).toContain('>grass<');
    expect(html).toContain('>poison<');
    expect(html).toContain('>water<');

    // Removed non-starter options must not appear
    expect(html).not.toContain('Select Partner Avatar');
    for (const removed of [
      'Charizard',
      'Blastoise',
      'Venusaur',
      'Gengar',
      'Eevee',
      'Mewtwo',
      'Umbreon',
      'Gardevoir',
      'Rayquaza',
      'Lucario',
      'Greninja',
    ]) {
      expect(html).not.toContain(removed);
    }

    // No starter preselected & submit button disabled initially
    expect(html).not.toContain('aria-pressed="true"');
    expect(html).toContain('disabled=""');
    expect(html).toContain('Select a Starter Pokémon to Continue');
  }, 15000);

  it('maps all 4 classic starters to their official IDs and persistence RPC', () => {
    expect(LEVEL_1_STARTERS.map((s) => s.id).sort((a, b) => a - b)).toEqual([1, 4, 7, 25]);
    const sql = readFileSync(resolve('supabase/migrations/028_trainer_progression_system.sql'), 'utf8');
    expect(sql).toContain('IF p_pokemon_id NOT IN (1, 4, 7, 25)');
    expect(sql).toContain('SET starter_pokemon_id = p_pokemon_id');
  });
});
