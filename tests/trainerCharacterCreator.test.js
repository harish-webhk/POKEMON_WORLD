import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockSupabaseState = {
  configured: false,
  rpcCalls: [],
  remoteRow: null,
};

vi.mock('../src/services/supabaseClient.js', () => ({
  isSupabaseConfigured: () => mockSupabaseState.configured,
  supabase: {
    auth: {
      getSession: vi.fn(async () => ({ data: { session: null }, error: null })),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: () => {} } } })),
    },
    rpc: vi.fn(async (fnName, params) => {
      mockSupabaseState.rpcCalls.push({ fnName, params });
      if (fnName === 'get_trainer_character') {
        return { data: mockSupabaseState.remoteRow, error: null };
      }
      if (fnName === 'save_trainer_character') {
        mockSupabaseState.remoteRow = {
          trainer_id: 'user-a',
          config: params.p_config,
          custom_presets: params.p_custom_presets || [],
          active_preset_id: params.p_active_preset_id || null,
          updated_at: '2026-12-11T00:00:00.000Z',
        };
        return { data: mockSupabaseState.remoteRow, error: null };
      }
      return { data: null, error: null };
    }),
  },
}));

const {
  ACCESSORY_SLOTS,
  EYE_COLORS,
  EYE_STYLES,
  FACIAL_DETAILS,
  FACIAL_EXPRESSIONS,
  GARMENT_COLORS,
  HAIR_COLORS,
  HAIR_STYLES,
  OUTFIT_PRESETS,
  OUTERWEAR_STYLES,
  PANTS_STYLES,
  SHIRT_STYLES,
  SHOE_STYLES,
  SKIN_TONES,
} = await import('../src/character/characterCatalog.js');
const {
  applyOutfitPreset,
  areCharacterConfigsEqual,
  createDefaultCharacterConfig,
  randomizeCharacterConfig,
  sanitizeCharacterConfig,
  summarizeTrainerOutfit,
} = await import('../src/character/characterValidation.js');
const { loadTrainerCharacter, saveTrainerCharacter } = await import(
  '../src/services/characterService.js'
);
const { resolveFallbackDestination } = await import('../src/hooks/useNavigationHistory.jsx');
const { buildPathForRoute, parseHashRoute } = await import('../src/utils/routing.js');
const { AuthProvider } = await import('../src/hooks/useAuth.jsx');
const { ProgressionProvider } = await import('../src/hooks/useProgression.jsx');
const { default: TrainerCharacterPreview } = await import(
  '../src/components/character/TrainerCharacterPreview.jsx'
);
const { default: TrainerCreatorPage } = await import('../src/pages/TrainerCreatorPage.jsx');
const { default: ProfilePage } = await import('../src/pages/ProfilePage.jsx');

function installMockStorage() {
  const store = new Map();
  globalThis.window = {
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    },
  };
}

describe('Pokémon Legends Trainer Character Creator System', () => {
  beforeEach(() => {
    installMockStorage();
    mockSupabaseState.configured = false;
    mockSupabaseState.rpcCalls = [];
    mockSupabaseState.remoteRow = null;
  });

  it('exposes complete modular catalog options across hair, eyes, skin, clothing, shoes, accessories & presets', () => {
    expect(HAIR_STYLES).toHaveLength(8);
    expect(HAIR_COLORS).toHaveLength(11);
    expect(EYE_STYLES).toHaveLength(5);
    expect(EYE_COLORS).toHaveLength(7);
    expect(SKIN_TONES).toHaveLength(6);
    expect(FACIAL_EXPRESSIONS).toHaveLength(5);
    expect(FACIAL_DETAILS).toHaveLength(4);
    expect(SHIRT_STYLES).toHaveLength(7);
    expect(OUTERWEAR_STYLES).toHaveLength(6);
    expect(PANTS_STYLES).toHaveLength(6);
    expect(SHOE_STYLES).toHaveLength(5);
    expect(GARMENT_COLORS).toHaveLength(9);
    expect(OUTFIT_PRESETS).toHaveLength(5);
    expect(ACCESSORY_SLOTS.headwear.length).toBeGreaterThanOrEqual(4);
    expect(ACCESSORY_SLOTS.eyewear.length).toBeGreaterThanOrEqual(4);
    expect(ACCESSORY_SLOTS.neck.length).toBeGreaterThanOrEqual(4);
    expect(ACCESSORY_SLOTS.back.length).toBeGreaterThanOrEqual(4);
    expect(ACCESSORY_SLOTS.wrist.length).toBeGreaterThanOrEqual(4);
  });

  it('validates asset IDs, isolates layer edits, randomizes safely, and applies outfit presets cleanly', () => {
    const maleDefault = createDefaultCharacterConfig('male');
    const femaleDefault = createDefaultCharacterConfig('female');
    expect(maleDefault.gender).toBe('male');
    expect(femaleDefault.gender).toBe('female');

    // Forged invalid values sanitize back cleanly to valid catalog items
    const sanitized = sanitizeCharacterConfig({
      gender: 'invalid_base',
      hairStyle: 'nonexistent_hair',
      hairColor: 'neon_plaid',
      shirt: 'hoodie',
      shoes: 'fake_boots',
      accessories: { headwear: 'illegal_crown', eyewear: 'sport_sunglasses' },
    });
    expect(sanitized.gender).toBe('male');
    expect(sanitized.hairStyle).toBe(maleDefault.hairStyle);
    expect(sanitized.shirt).toBe('hoodie');
    expect(sanitized.shoes).toBe(maleDefault.shoes);
    expect(sanitized.accessories.headwear).toBe(maleDefault.accessories.headwear);
    expect(sanitized.accessories.eyewear).toBe('sport_sunglasses');

    // Independent layer edits preserve all other selections
    const afterHairChange = sanitizeCharacterConfig({
      ...femaleDefault,
      hairStyle: 'ponytail',
      hairColor: 'pink',
    });
    expect(afterHairChange.shirt).toBe(femaleDefault.shirt);
    expect(afterHairChange.pants).toBe(femaleDefault.pants);
    expect(afterHairChange.shoes).toBe(femaleDefault.shoes);
    expect(afterHairChange.accessories).toEqual(femaleDefault.accessories);

    // Randomize produces valid config & preset preserves hair/face/gender
    const rand = randomizeCharacterConfig(femaleDefault, { preserveGender: true });
    expect(rand.gender).toBe('female');
    expect(areCharacterConfigsEqual(rand, sanitizeCharacterConfig(rand))).toBe(true);

    const withPreset = applyOutfitPreset(afterHairChange, OUTFIT_PRESETS[1]);
    expect(withPreset.hairStyle).toBe('ponytail');
    expect(withPreset.hairColor).toBe('pink');
    expect(withPreset.outerwear).toBe('field_vest');
  });

  it('renders layered Male & Female previews in Front, Back & Portrait views without clipping or missing layers', () => {
    const maleFront = renderToStaticMarkup(
      createElement(TrainerCharacterPreview, {
        config: createDefaultCharacterConfig('male'),
        view: 'front',
        variant: 'full',
      })
    );
    expect(maleFront).toContain('data-gender="male"');
    expect(maleFront).toContain('data-view="front"');
    expect(maleFront).toContain('data-layer="body_base"');
    expect(maleFront).toContain('data-layer="hair_front"');
    expect(maleFront).toContain('data-layer="outerwear"');

    const femaleBack = renderToStaticMarkup(
      createElement(TrainerCharacterPreview, {
        config: {
          ...createDefaultCharacterConfig('female'),
          accessories: {
            ...createDefaultCharacterConfig('female').accessories,
            back: 'champion_pack',
          },
        },
        view: 'back',
        variant: 'full',
      })
    );
    expect(femaleBack).toContain('data-gender="female"');
    expect(femaleBack).toContain('data-view="back"');
    expect(femaleBack).toContain('data-layer="hair_back"');
    expect(femaleBack).toContain('data-layer="back_accessory_front"');
    expect(femaleBack).not.toContain('data-layer="eyes"');

    const portraitHtml = renderToStaticMarkup(
      createElement(TrainerCharacterPreview, {
        config: createDefaultCharacterConfig('female'),
        variant: 'portrait',
      })
    );
    expect(portraitHtml).toContain('viewBox="62 28 236 226"');
  });

  it('persists appearances isolated by account and guest ID, and syncs via Supabase RPC when configured', async () => {
    // Guest isolation
    await saveTrainerCharacter({
      config: { ...createDefaultCharacterConfig('female'), hairColor: 'pink' },
      guestId: 'guest_one',
    });
    await saveTrainerCharacter({
      config: { ...createDefaultCharacterConfig('male'), hairColor: 'blue' },
      guestId: 'guest_two',
    });

    const g1 = await loadTrainerCharacter({ guestId: 'guest_one' });
    const g2 = await loadTrainerCharacter({ guestId: 'guest_two' });
    expect(g1.config.gender).toBe('female');
    expect(g1.config.hairColor).toBe('pink');
    expect(g2.config.gender).toBe('male');
    expect(g2.config.hairColor).toBe('blue');

    // Registered Supabase RPC save & load + cross-account isolation
    mockSupabaseState.configured = true;
    const savedRemote = await saveTrainerCharacter({
      config: { ...createDefaultCharacterConfig('female'), hairStyle: 'layered', hairColor: 'purple' },
      customPresets: [
        { id: 'c1', name: 'Midnight Look', config: createDefaultCharacterConfig('female') },
      ],
      activePresetId: 'c1',
      isRegistered: true,
      userId: 'user-a',
    });
    expect(savedRemote.source).toBe('supabase');
    expect(mockSupabaseState.rpcCalls.some((c) => c.fnName === 'save_trainer_character')).toBe(true);

    const loadedRemote = await loadTrainerCharacter({ isRegistered: true, userId: 'user-a' });
    expect(loadedRemote.config.hairStyle).toBe('layered');
    expect(loadedRemote.config.hairColor).toBe('purple');
    expect(loadedRemote.customPresets).toHaveLength(1);

    // Another account with its own remote state does not inherit user-a's local cache
    mockSupabaseState.remoteRow = null;
    const userB = await loadTrainerCharacter({ isRegistered: true, userId: 'user-b' });
    expect(userB.exists).toBe(false);
    expect(userB.config.gender).toBe('male');
  });

  it('integrates Character Studio route, Profile HQ portrait, and Migration 031 RLS cleanly', () => {
    expect(parseHashRoute('/character-creator')).toEqual({
      route: 'character-creator',
      pokemonId: null,
      roomId: null,
    });
    expect(buildPathForRoute('character-creator')).toBe('/character-creator');
    expect(resolveFallbackDestination('character-creator')).toEqual({
      route: 'profile',
      param: null,
    });

    const studioHtml = renderToStaticMarkup(
      createElement(
        AuthProvider,
        null,
        createElement(
          ProgressionProvider,
          null,
          createElement(TrainerCreatorPage, { onNavigate: vi.fn() })
        )
      )
    );
    expect(studioHtml).toContain('CHARACTER STUDIO');
    expect(studioHtml).toContain('Save Appearance');
    expect(studioHtml).toContain('Randomize');
    expect(studioHtml).toContain('Front View');
    expect(studioHtml).toContain('♂ Male');
    expect(studioHtml).toContain('♀ Female');

    const profileHtml = renderToStaticMarkup(
      createElement(
        AuthProvider,
        null,
        createElement(
          ProgressionProvider,
          null,
          createElement(ProfilePage, { onNavigate: vi.fn() })
        )
      )
    );
    expect(profileHtml).toContain('profile-character-portrait');
    expect(profileHtml).toContain('Create Character');
    expect(profileHtml).toContain(summarizeTrainerOutfit(createDefaultCharacterConfig('male')).summaryLine);

    const sql = readFileSync(
      resolve('supabase/migrations/031_trainer_character_creator.sql'),
      'utf8'
    );
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.trainer_characters');
    expect(sql).toContain('auth.uid() = trainer_id');
    expect(sql).toContain('public._validate_trainer_character_config(JSONB)');
    expect(sql).toContain('public.save_trainer_character(JSONB, JSONB, TEXT)');
  });
});
