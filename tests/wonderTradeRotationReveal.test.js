import fs from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  WONDER_REWARD_ODDS,
  WONDER_SHINY_CHANCE,
  inferWonderRarity,
  rollWonderRarityTier,
  rollWonderTradePartnerPokemon,
} from '../src/exchange/pokeexchangeEngine.js';
import { SFX_MANIFEST } from '../src/lib/audioEngine.ts';

vi.mock('../src/services/supabaseClient.js', () => ({
  isSupabaseConfigured: () => false,
  supabase: null,
}));

const { executeWonderTrade } = await import('../src/services/pokeexchangeService.js');
const { default: WonderTradePortalTab } = await import(
  '../src/components/exchange/WonderTradePortalTab.jsx'
);

const ROOT = path.resolve(process.cwd());

const SAMPLE_OUTGOING = {
  id: 'out-rayquaza',
  pokemon_id: 384,
  species_id: 384,
  display_name: 'Rayquaza',
  primary_type: 'dragon',
  secondary_type: 'flying',
  cp: 2855,
  level: 55,
  in_squad: false,
  is_favorite: false,
  trade_locked: false,
  artwork_url: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/384.png',
};

const SAMPLE_SHINY_GIRATINA = {
  id: 'in-shiny-giratina',
  pokemon_id: 487,
  species_id: 487,
  display_name: 'Shiny Giratina',
  primary_type: 'ghost',
  secondary_type: 'dragon',
  cp: 3150,
  level: 60,
  rarity: 'legendary',
  is_shiny: true,
  artwork_url: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/shiny/487.png',
};

const BASE_PROPS = {
  tradeablePokemon: [SAMPLE_OUTGOING],
  wonderSelectedId: 'out-rayquaza',
  setWonderSelectedId: () => {},
  busyAction: false,
  onLaunchWonderTrade: () => {},
  onClaimWonderReward: () => {},
  onResetWonderTrade: () => {},
  typeOptions: ['any', 'dragon', 'ghost'],
  regionOptions: [{ id: 'all', label: 'ALL REGIONS' }],
  getRegionMatch: () => true,
};

describe('PokéExchange — Wonder Trade 4-Stage Rotation, Celebration & Reveal', () => {
  it('implements exact Mystery Reward Odds (55% Common, 30% Rare, 12% Epic, 3% Legendary) and 12% Shiny Chance', () => {
    expect(WONDER_REWARD_ODDS).toEqual({
      common: 0.55,
      rare: 0.3,
      epic: 0.12,
      legendary: 0.03,
    });
    expect(WONDER_SHINY_CHANCE).toBe(0.12);

    expect(rollWonderRarityTier(() => 0.01)).toBe('legendary');
    expect(rollWonderRarityTier(() => 0.029)).toBe('legendary');
    expect(rollWonderRarityTier(() => 0.05)).toBe('epic');
    expect(rollWonderRarityTier(() => 0.149)).toBe('epic');
    expect(rollWonderRarityTier(() => 0.25)).toBe('rare');
    expect(rollWonderRarityTier(() => 0.449)).toBe('rare');
    expect(rollWonderRarityTier(() => 0.5)).toBe('common');
    expect(rollWonderRarityTier(() => 0.99)).toBe('common');

    // Deterministic legendary + shiny roll
    const seq = [0.01, 0.0, 0.05, 0.5, 0.6];
    let i = 0;
    const rolled = rollWonderTradePartnerPokemon(384, () => seq[i++] ?? 0.5);
    expect(rolled.rarity).toBe('legendary');
    expect(rolled.pokemon.is_shiny).toBe(true);
    expect(rolled.pokemon.display_name).toContain('Shiny ');
    expect(inferWonderRarity(SAMPLE_SHINY_GIRATINA)).toBe('legendary');
  });

  it('renders all 4 trade phases cleanly (idle -> spinning -> celebrating -> revealed)', () => {
    // 1. IDLE
    const idleHtml = renderToStaticMarkup(
      createElement(WonderTradePortalTab, {
        ...BASE_PROPS,
        wonderPhase: 'idle',
        wonderSpinning: false,
      })
    );
    expect(idleHtml).toContain('data-wonder-phase="idle"');
    expect(idleHtml).toContain('SELECTED SPECIMEN:');
    expect(idleHtml).toContain('Rayquaza');
    expect(idleHtml).toContain('INITIATE WONDER TRADE SWAP');
    expect(idleHtml).toContain('99.8% (READY)');

    // 2. SPINNING
    const spinHtml = renderToStaticMarkup(
      createElement(WonderTradePortalTab, {
        ...BASE_PROPS,
        wonderPhase: 'spinning',
        wonderSpinning: true,
        wonderSpinHalf: 'outgoing',
        wonderActiveSwap: { sentPokemon: SAMPLE_OUTGOING, receivedPokemon: null, claimed: false },
      })
    );
    expect(spinHtml).toContain('data-wonder-phase="spinning"');
    expect(spinHtml).toContain('WARPING SPECIMEN...');
    expect(spinHtml).toContain('100.0% (WARPING...)');
    expect(spinHtml).toContain('wonder-portal-spin-3d');
    expect(spinHtml).toContain('wonder-ribbon-spin');
    expect(spinHtml).toContain('wonder-telemetry-bar');
    expect(spinHtml).toContain('wonder-odds-row-pulse');

    // 3. CELEBRATING (burst + Shiny Giratina reveal + Claim CTA)
    const celebrateHtml = renderToStaticMarkup(
      createElement(WonderTradePortalTab, {
        ...BASE_PROPS,
        wonderPhase: 'celebrating',
        wonderSpinning: false,
        wonderActiveSwap: {
          tradeId: 'tx-1',
          sentPokemon: SAMPLE_OUTGOING,
          receivedPokemon: SAMPLE_SHINY_GIRATINA,
          rarity: 'legendary',
          evolved: false,
          claimed: false,
        },
      })
    );
    expect(celebrateHtml).toContain('data-wonder-phase="celebrating"');
    expect(celebrateHtml).toContain('WONDER TRADE COMPLETE! RECEIVED:');
    expect(celebrateHtml).toContain('Shiny Giratina');
    expect(celebrateHtml).toContain('CP 3,150');
    expect(celebrateHtml).toContain('SHINY');
    expect(celebrateHtml).toContain('LEGENDARY');
    expect(celebrateHtml).toContain('GHOST • DRAGON');
    expect(celebrateHtml).toContain('data-testid="wonder-celebration-burst"');
    expect(celebrateHtml).toContain('wonder-shockwave');
    expect(celebrateHtml).toContain('wonder-confetti-piece');
    expect(celebrateHtml).toContain('wonder-star-sparkle');
    expect(celebrateHtml).toContain('CLAIM &amp; ADD TO MY POKÉMON');

    // 4. REVEALED (with Instant Trade Evolution badge & Claimed -> TRADE AGAIN CTA)
    const revealedHtml = renderToStaticMarkup(
      createElement(WonderTradePortalTab, {
        ...BASE_PROPS,
        wonderPhase: 'revealed',
        wonderSpinning: false,
        wonderActiveSwap: {
          tradeId: 'tx-2',
          sentPokemon: SAMPLE_OUTGOING,
          receivedPokemon: {
            ...SAMPLE_SHINY_GIRATINA,
            display_name: 'Gengar',
            is_shiny: false,
            rarity: 'common',
          },
          rarity: 'common',
          evolved: true,
          fromName: 'Haunter',
          toName: 'Gengar',
          claimed: true,
        },
      })
    );
    expect(revealedHtml).toContain('data-wonder-phase="revealed"');
    expect(revealedHtml).toContain('INSTANT TRADE EVOLUTION!');
    expect(revealedHtml).toContain('Haunter → Gengar');
    expect(revealedHtml).toContain('TRADE AGAIN');
  });

  it('enforces idempotent Wonder Trade execution by tradeId (zero duplicates on replay)', async () => {
    const txId = `wonder-idempotent-${Date.now()}`;
    const first = await executeWonderTrade({
      myOfferedPokemon: SAMPLE_OUTGOING,
      tradeId: txId,
      trainerName: 'Ash',
      isRegistered: false,
    });
    const second = await executeWonderTrade({
      myOfferedPokemon: SAMPLE_OUTGOING,
      tradeId: txId,
      trainerName: 'Ash',
      isRegistered: false,
    });

    expect(first.tradeId).toBe(txId);
    expect(second.tradeId).toBe(txId);
    expect(second.receivedPokemon.species_id).toBe(first.receivedPokemon.species_id);
    expect(second.receivedPokemon.origin_key).toBe(`wonder:${txId}`);
    expect(second.receiptId).toBe(first.receiptId);
  });

  it('registers layered Web Audio SFX and 3D rotation/confetti CSS keyframes', () => {
    expect(SFX_MANIFEST['sfx-wonder-warp']).toBeDefined();
    expect(SFX_MANIFEST['sfx-wonder-warp'].proceduralOnly).toBe(true);
    expect(SFX_MANIFEST['sfx-wonder-celebrate']).toBeDefined();
    expect(SFX_MANIFEST['sfx-wonder-celebrate'].proceduralOnly).toBe(true);

    const css = fs.readFileSync(path.join(ROOT, 'src/styles/index.css'), 'utf8');
    expect(css).toContain('@keyframes wonderPortalSpin3D');
    expect(css).toContain('rotateY(1080deg)');
    expect(css).toContain('@keyframes wonderConfettiBurst');
    expect(css).toContain('@keyframes wonderShockwaveBurst');
  });
});
