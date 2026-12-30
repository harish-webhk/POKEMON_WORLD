import fs from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  buildFusedPokemon,
  buildOpponentFighter,
  computeFusedStats,
  createFusionDuelState,
  generateFusionName,
  resolveFusionDuelTurn,
  resolveFusionTypes,
  simulateFusionMatchupBatch,
} from '../src/fusion/fusionEngine.js';
import { GAME_GALLERY_ITEMS } from '../src/components/GameSelectionGallery.jsx';
import PokeFusionCard from '../src/components/PokeFusionCard.tsx';
import FusionChamberRenderer from '../src/components/fusion/FusionChamberRenderer.tsx';
import {
  MASTER_FUSION_BLUEPRINTS,
  findMasterFusionBlueprint,
} from '../src/fusion/masterFusionBlueprints.js';
import {
  buildFusionArtworkPrompt,
  getFusionArtworkCacheKey,
} from '../src/services/fusionArtworkService.ts';
import { resolveSecondaryGenomeProfile } from '../src/three/fusion/HybridPokemon3DBuilder.js';
import { resolveArenaPokemon3DDescriptor } from '../src/three/arena3d/Arena3DPokemonManager.js';
import { buildPathForRoute, parseHashRoute } from '../src/utils/routing.js';

vi.mock('../src/services/supabaseClient.js', () => ({
  isSupabaseConfigured: () => false,
  supabase: null,
}));

const { AuthProvider } = await import('../src/hooks/useAuth.jsx');
const { ProgressionProvider } = await import('../src/hooks/useProgression.jsx');
const { default: PokeFusionLab } = await import('../src/pages/PokeFusionLab.tsx');

const MEWTWO = {
  id: 150,
  species_id: 150,
  name: 'mewtwo',
  display_name: 'Mewtwo',
  primary_type: 'psychic',
  secondary_type: null,
  pokemon_stats: {
    hp: 106,
    attack: 110,
    defense: 90,
    special_attack: 154,
    special_defense: 90,
    speed: 130,
    base_stat_total: 680,
  },
  pokemon_abilities: [
    { is_hidden: false, abilities: { name: 'pressure', display_name: 'Pressure', short_effect: 'Increases PP usage.' } },
  ],
  pokemon_moves: [
    { moves: { name: 'psystrike', display_name: 'Psystrike', type_name: 'psychic', damage_class: 'special', power: 100, accuracy: 100, pp: 10, priority: 0 } },
    { moves: { name: 'aura-sphere', display_name: 'Aura Sphere', type_name: 'fighting', damage_class: 'special', power: 80, accuracy: 100, pp: 20, priority: 0 } },
  ],
};

const GENGAR = {
  id: 94,
  species_id: 94,
  name: 'gengar',
  display_name: 'Gengar',
  primary_type: 'ghost',
  secondary_type: 'poison',
  pokemon_stats: {
    hp: 60,
    attack: 65,
    defense: 60,
    special_attack: 130,
    special_defense: 75,
    speed: 110,
    base_stat_total: 500,
  },
  pokemon_abilities: [
    { is_hidden: false, abilities: { name: 'cursed-body', display_name: 'Cursed Body', short_effect: 'May disable a move.' } },
  ],
  pokemon_moves: [
    { moves: { name: 'shadow-ball', display_name: 'Shadow Ball', type_name: 'ghost', damage_class: 'special', power: 80, accuracy: 100, pp: 15, priority: 0 } },
    { moves: { name: 'sludge-bomb', display_name: 'Sludge Bomb', type_name: 'poison', damage_class: 'special', power: 90, accuracy: 100, pp: 10, priority: 0 } },
  ],
};

describe('PokéFusion Lab Engine & 3-State UI', () => {
  it('generates Mewgar for Mewtwo + Gengar and preserves Mega prefixes', () => {
    expect(generateFusionName('Mewtwo', 'Gengar')).toBe('Mewgar');
    expect(generateFusionName('Gengar', 'Mewtwo')).toBe('Gengtwo');
    expect(generateFusionName('Mega Charizard X', 'Lucario').startsWith('Mega ')).toBe(true);
  });

  it('implements the exact Gene Splicer 60/40 stat calculation formula', () => {
    const stats = computeFusedStats(MEWTWO, GENGAR, 'balanced');
    expect(stats.hp).toBe(Math.round((106 + 60) / 2));
    expect(stats.attack).toBe(Math.round(110 * 0.67 + 65 * 0.33));
    expect(stats.defense).toBe(Math.round(90 * 0.33 + 60 * 0.67));
    expect(stats.special_attack).toBe(Math.round(154 * 0.67 + 130 * 0.33));
    expect(stats.special_defense).toBe(Math.round(90 * 0.33 + 75 * 0.67));
    expect(stats.speed).toBe(Math.round((130 + 110) / 2));
    expect(stats.statDeltas.attack).toBe(30);
    expect(stats.statDeltas.special_attack).toBe(16);
  });

  it('produces PSYCHIC / GHOST, Sync Rate 94%, Shadow Pressure, and Spectral Psy-Blast for Mewgar', () => {
    const defaultTypes = resolveFusionTypes(MEWTWO, GENGAR);
    expect(defaultTypes.types).toEqual(['psychic', 'ghost']);

    const fusion = buildFusedPokemon(MEWTWO, GENGAR);
    expect(fusion.name).toBe('Mewgar');
    expect(fusion.dexPair).toBe('#150-094');
    expect(fusion.synergy.syncRate).toBe(94);
    expect(fusion.splicedAbility.display_name).toBe('Shadow Pressure');
    expect(fusion.signatureMove.display_name).toBe('Spectral Psy-Blast');
    expect(fusion.defensiveProfile.immunities).toContain('normal');
    expect(fusion.defensiveProfile.immunities).toContain('fighting');

    const opponent = buildOpponentFighter(GENGAR);
    let duel = createFusionDuelState(fusion, opponent);
    duel = resolveFusionDuelTurn(duel, fusion.completedMoves[2], null, () => 0.5);
    expect(duel.turn).toBe(2);

    const batch = simulateFusionMatchupBatch(fusion, opponent, null, 10);
    expect(batch.wins + batch.losses).toBe(10);
  });

  it('renders PokeFusionLab Step 1 Idle Chamber cleanly via SSR', () => {
    const html = renderToStaticMarkup(
      createElement(
        AuthProvider,
        null,
        createElement(
          ProgressionProvider,
          null,
          createElement(PokeFusionLab, { onNavigate: () => {} })
        )
      )
    );
    expect(html).toContain('PokéFusion Lab');
    expect(html).toContain('EXPERIMENTAL MODE');
    expect(html).toContain('DNA Crystals:');
    expect(html).toContain('1,420');
    expect(html).toContain('HEAD / PRIMARY (60% Stat Bias)');
    expect(html).toContain('BODY / SECONDARY (40% Stat Bias)');
    expect(html).toContain('SPECIMEN DOCK A // PRIMARY GENOME');
    expect(html).toContain('SPECIMEN DOCK B // SECONDARY GENOME');
    expect(html).toContain('REACTOR CORE');
    expect(html).toContain('CHAMBER STATUS: IDLE // CORE READY');
    expect(html).toContain('INSERT PRIMARY &amp; SECONDARY SPECIMENS');
    expect(html).toContain('INITIALIZE GENETIC SPLICING');
    expect(html).toContain('READY TO SPLICING CORE');
    expect(html).toContain('Randomize Selection');
    expect(html).toContain('CORE PRESSURE: 1.01 ATM // VOLTAGE: NOMINAL');
    expect(html).toContain('Fusion Breakdown &amp; Combat Profile');
  });

  it('renders standalone PokeFusionCard and preserves all 7 modes in gallery & routing', () => {
    const cardHtml = renderToStaticMarkup(createElement(PokeFusionCard, { onSelect: () => {} }));
    expect(cardHtml).toContain('GENE SPLICER');
    expect(cardHtml).toContain('PokéFusion Lab');
    expect(cardHtml).toContain('/images/card-fusion-lab.jpg');

    const ids = GAME_GALLERY_ITEMS.map((item) => item.id);
    expect(ids).toEqual(['pokedex', 'detail', 'draft-hub', 'auction-hub', 'arena-3d', 'scale', 'fusion', 'pokepacks', 'pokequiz', 'pokegrid', 'catch', 'exchange']);
    expect(parseHashRoute('/fusion').route).toBe('fusion');
    expect(buildPathForRoute('fusion')).toBe('/fusion');
  });

  it('builds Ken Sugimori Gemini fusion prompt, cache key, and renders FusionChamberRenderer cleanly', () => {
    const prompt = buildFusionArtworkPrompt(MEWTWO, GENGAR, 'Mewgar', ['psychic', 'ghost'], 'Shadow Pressure');
    expect(prompt).toContain('Ken Sugimori');
    expect(prompt).toContain('Mewgar');
    expect(prompt).toContain('Mewtwo');
    expect(prompt).toContain('Gengar');
    expect(prompt).toContain('Psychic/Ghost');
    expect(prompt).toContain('No text, no watermarks');
    expect(getFusionArtworkCacheKey(150, 94)).toBe('fusion_art_cache_150_94');

    const loadingHtml = renderToStaticMarkup(
      createElement(FusionChamberRenderer, {
        head: MEWTWO,
        body: GENGAR,
        fusedName: 'Mewgar',
        types: ['psychic', 'ghost'],
        ability: 'Shadow Pressure',
        isFusing: true,
        onFusionComplete: () => {},
      })
    );
    expect(loadingHtml).toContain('Splicing DNA &amp; Generating Hybrid Art...');
    expect(loadingHtml).toContain('Fusing Mewtwo + Gengar into Mewgar');

    const showcaseHtml = renderToStaticMarkup(
      createElement(FusionChamberRenderer, {
        head: MEWTWO,
        body: GENGAR,
        fusedName: 'Mewgar',
        types: ['psychic', 'ghost'],
        ability: 'Shadow Pressure',
        isFusing: false,
        isCompleted: true,
        onFusionComplete: () => {},
        onRequestAiEnhance: () => {},
      })
    );
    expect(showcaseHtml).toContain('data-testid="fusion-2d-hybrid-showcase"');
    expect(showcaseHtml).not.toContain('DRAG TO ROTATE');
    expect(showcaseHtml).not.toContain('official-artwork/94.png');
  });

  it('resolves unified 3D Hybrid models & genomes across multiple diverse Pokémon pairs (including Mega Luquaza) without pixel art', () => {
    const LUGIA = {
      id: 249,
      species_id: 249,
      name: 'lugia',
      display_name: 'Lugia',
      primary_type: 'psychic',
      secondary_type: 'flying',
      pokemon_stats: { hp: 106, attack: 90, defense: 130, special_attack: 90, special_defense: 154, speed: 110, base_stat_total: 680 },
      pokemon_abilities: [{ is_hidden: false, abilities: { name: 'pressure', display_name: 'Pressure' } }],
      pokemon_moves: [],
    };
    const MEGA_RAYQUAZA = {
      id: 10079,
      species_id: 384,
      name: 'rayquaza-mega',
      display_name: 'Mega Rayquaza',
      form_classification: 'mega',
      primary_type: 'dragon',
      secondary_type: 'flying',
      pokemon_stats: { hp: 105, attack: 180, defense: 100, special_attack: 180, special_defense: 100, speed: 115, base_stat_total: 780 },
      pokemon_abilities: [{ is_hidden: false, abilities: { name: 'delta-stream', display_name: 'Delta Stream' } }],
      pokemon_moves: [],
    };
    const CHARIZARD = {
      id: 6,
      species_id: 6,
      name: 'charizard',
      display_name: 'Charizard',
      primary_type: 'fire',
      secondary_type: 'flying',
      pokemon_stats: { hp: 78, attack: 84, defense: 78, special_attack: 109, special_defense: 85, speed: 100, base_stat_total: 534 },
      pokemon_abilities: [],
      pokemon_moves: [],
    };
    const LUCARIO = {
      id: 448,
      species_id: 448,
      name: 'lucario',
      display_name: 'Lucario',
      primary_type: 'fighting',
      secondary_type: 'steel',
      pokemon_stats: { hp: 70, attack: 110, defense: 70, special_attack: 115, special_defense: 70, speed: 90, base_stat_total: 525 },
      pokemon_abilities: [],
      pokemon_moves: [],
    };

    // 1. Lugia × Mega Rayquaza -> Mega Luquaza
    const megaLuquaza = buildFusedPokemon(LUGIA, MEGA_RAYQUAZA);
    expect(megaLuquaza.name).toBe('Mega Luquaza');
    expect(megaLuquaza.alpha.name).toBe('lugia');
    expect(megaLuquaza.beta.name).toBe('rayquaza-mega');

    const lugiaDesc = resolveArenaPokemon3DDescriptor({
      pokemonId: megaLuquaza.alpha.id,
      speciesId: megaLuquaza.alpha.species_id,
      name: megaLuquaza.alpha.name,
      displayName: megaLuquaza.alpha.display_name,
      types: [megaLuquaza.alpha.primary_type, megaLuquaza.alpha.secondary_type],
    });
    const rayDesc = resolveArenaPokemon3DDescriptor({
      pokemonId: megaLuquaza.beta.id,
      speciesId: megaLuquaza.beta.species_id,
      name: megaLuquaza.beta.name,
      displayName: megaLuquaza.beta.display_name,
      types: [megaLuquaza.beta.primary_type, megaLuquaza.beta.secondary_type],
    });
    expect(lugiaDesc.glbUrl).toContain('regular/249.glb');
    expect(rayDesc.glbUrl).toContain('mega/384.glb');

    const rayGenome = resolveSecondaryGenomeProfile(megaLuquaza.beta, rayDesc);
    expect(rayGenome.graftFamily).toBe('serpentine-dragon');
    expect(rayGenome.isMegaGenome).toBe(true);
    expect(rayGenome.primaryHex).toBe('#10B981');

    // 2. Charizard × Lucario
    const chariLucario = buildFusedPokemon(CHARIZARD, LUCARIO);
    const lucarioDesc = resolveArenaPokemon3DDescriptor({
      pokemonId: chariLucario.beta.id,
      speciesId: chariLucario.beta.species_id,
      name: chariLucario.beta.name,
      displayName: chariLucario.beta.display_name,
      types: [chariLucario.beta.primary_type, chariLucario.beta.secondary_type],
    });
    const lucarioGenome = resolveSecondaryGenomeProfile(chariLucario.beta, lucarioDesc);
    expect(lucarioDesc.glbUrl).toContain('regular/448.glb');
    expect(lucarioGenome.graftFamily).toBe('aura-hydro');

    // 3. Mewtwo × Gengar
    const gengarGenome = resolveSecondaryGenomeProfile(GENGAR);
    expect(gengarGenome.graftFamily).toBe('phantom-crown');

    // 4. All 16 Master Fusion Blueprints exist on disk & resolve order-agnostically
    expect(MASTER_FUSION_BLUEPRINTS).toHaveLength(16);
    for (const bp of MASTER_FUSION_BLUEPRINTS) {
      const diskPath = path.resolve(process.cwd(), 'public', bp.artworkUrl.replace(/^\//, ''));
      expect(fs.existsSync(diskPath)).toBe(true);
      expect(findMasterFusionBlueprint(bp.headId, bp.bodyId)?.id).toBe(bp.id);
      expect(findMasterFusionBlueprint(bp.bodyId, bp.headId)?.id).toBe(bp.id);
    }
  });
});
