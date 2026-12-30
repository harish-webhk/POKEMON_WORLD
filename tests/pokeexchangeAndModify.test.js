import fs from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  COMMUNITY_GTS_SEED_LISTINGS,
  PRESET_BOX_TAGS,
  applyTradeEvolutionIfEligible,
  calculatePowerUpPreview,
  calculateReleaseReward,
  createTradeRoomCode,
  getTradeEligibility,
  getTradeEvolutionPreview,
  matchesGtsRequirements,
  rollWonderTradePartnerPokemon,
} from '../src/exchange/pokeexchangeEngine.js';
import { buildPathForRoute, parseHashRoute } from '../src/utils/routing.js';

vi.mock('../src/services/supabaseClient.js', () => ({
  isSupabaseConfigured: () => false,
  supabase: null,
}));

const { AuthProvider } = await import('../src/hooks/useAuth.jsx');
const { PokemonStorageProvider } = await import('../src/hooks/usePokemonStorage.jsx');
const { default: SquadStoragePage } = await import('../src/pages/SquadStoragePage.jsx');
const { default: PokeExchangePage } = await import('../src/pages/PokeExchangePage.jsx');
const { default: CatchMiniPokedex } = await import('../src/components/squad/CatchMiniPokedex.jsx');
const { default: CreateGtsListingPanel } = await import('../src/components/exchange/CreateGtsListingPanel.jsx');
const { default: DirectLinkTradeTab } = await import('../src/components/exchange/DirectLinkTradeTab.jsx');
const { default: WonderTradePortalTab } = await import('../src/components/exchange/WonderTradePortalTab.jsx');
const { default: TradeHistoryTab } = await import('../src/components/exchange/TradeHistoryTab.jsx');

describe('PokéExchange Trading Hub & Upgraded Squad Storage', () => {
  it('triggers classic Trade Evolutions accurately with CP & level boosts', () => {
    const haunter = {
      pokemon_id: 93,
      species_id: 93,
      name: 'haunter',
      display_name: 'Haunter',
      primary_type: 'ghost',
      secondary_type: 'poison',
      cp: 1000,
      level: 30,
      is_shiny: false,
    };

    expect(getTradeEvolutionPreview(haunter)?.toDisplayName).toBe('Gengar');
    const evolved = applyTradeEvolutionIfEligible(haunter);
    expect(evolved.evolved).toBe(true);
    expect(evolved.fromName).toBe('Haunter');
    expect(evolved.toName).toBe('Gengar');
    expect(evolved.pokemon.species_id).toBe(94);
    expect(evolved.pokemon.cp).toBeGreaterThan(1000);
    expect(evolved.pokemon.level).toBe(32);

    // Non-trade-evolvable species remain unchanged
    const pikachu = { species_id: 25, display_name: 'Pikachu', cp: 485, level: 16 };
    const noEvo = applyTradeEvolutionIfEligible(pikachu);
    expect(noEvo.evolved).toBe(false);
    expect(noEvo.pokemon.display_name).toBe('Pikachu');
  });

  it('enforces Trade-Lock, Favorite, and Active Squad protection rules', () => {
    expect(getTradeEligibility({ in_squad: true }).eligible).toBe(false);
    expect(getTradeEligibility({ trade_locked: true }).eligible).toBe(false);
    expect(getTradeEligibility({ is_favorite: true }).eligible).toBe(false);
    expect(
      getTradeEligibility({ in_squad: false, trade_locked: false, is_favorite: false }).eligible
    ).toBe(true);
  });

  it('calculates Power-Up upgrades, Release rewards, GTS matching, and Wonder Trade rolls', () => {
    const pUp = calculatePowerUpPreview({ level: 20, cp: 800 });
    expect(pUp.canPowerUp).toBe(true);
    expect(pUp.nextLevel).toBe(21);
    expect(pUp.nextCp).toBeGreaterThan(800);
    expect(pUp.costCoins).toBeGreaterThan(0);

    expect(calculatePowerUpPreview({ level: 100, cp: 3500 }).canPowerUp).toBe(false);

    const normalRelease = calculateReleaseReward({ level: 20, cp: 800, is_shiny: false });
    const shinyRelease = calculateReleaseReward({ level: 20, cp: 800, is_shiny: true });
    expect(shinyRelease).toBeGreaterThan(normalRelease);

    expect(createTradeRoomCode()).toMatch(/^TRADE-[A-Z0-9]{4}$/);
    expect(PRESET_BOX_TAGS.length).toBeGreaterThanOrEqual(5);

    const electricListing = COMMUNITY_GTS_SEED_LISTINGS[0];
    expect(
      matchesGtsRequirements(electricListing, {
        primary_type: 'electric',
        cp: 500,
        in_squad: false,
        is_favorite: false,
        trade_locked: false,
      })
    ).toBe(true);
    expect(
      matchesGtsRequirements(electricListing, {
        primary_type: 'water',
        cp: 900,
        in_squad: false,
        is_favorite: false,
        trade_locked: false,
      })
    ).toBe(false);

    const wonder = rollWonderTradePartnerPokemon(25, () => 0.01);
    expect(wonder.partnerName).toContain('@');
    expect(wonder.pokemon.is_shiny).toBe(true);
  });

  it('routes /exchange cleanly and SSR-renders PokeExchangePage and upgraded SquadStoragePage', () => {
    expect(parseHashRoute('/exchange').route).toBe('exchange');
    expect(parseHashRoute('/pokeexchange').route).toBe('exchange');
    expect(buildPathForRoute('exchange')).toBe('/exchange');

    const exchangeHtml = renderToStaticMarkup(
      createElement(
        AuthProvider,
        null,
        createElement(
          PokemonStorageProvider,
          null,
          createElement(PokeExchangePage, { onNavigate: () => {} })
        )
      )
    );
    expect(exchangeHtml).toContain('PokéExchange Link Terminal');
    expect(exchangeHtml).toContain('max-w-[1600px]');
    expect(exchangeHtml).toContain('CREATE NEW LISTING');
    expect(exchangeHtml).toContain('Trade Pass:');
    expect(exchangeHtml).toContain('ALL REGIONS');
    expect(exchangeHtml).toContain('TRADE EVOLUTIONS ONLY');
    expect(exchangeHtml).toContain('LIVE GLOBAL SWAPS TICKER:');
    expect(exchangeHtml).toContain('Global Trade Station (GTS)');
    expect(exchangeHtml).toContain('Direct 1v1 Link Trade');
    expect(exchangeHtml).toContain('Wonder Trade Portal');
    expect(exchangeHtml).toContain('Trade History');

    const squadHtml = renderToStaticMarkup(
      createElement(
        AuthProvider,
        null,
        createElement(
          PokemonStorageProvider,
          null,
          createElement(SquadStoragePage, { onNavigate: () => {} })
        )
      )
    );
    expect(squadHtml).toContain('max-w-[1920px]');
    expect(squadHtml).toContain('Open PokéExchange');
    expect(squadHtml).toContain('Show Shinies');
    expect(squadHtml).toContain('Tradeable Only');
    expect(squadHtml).toContain('ALL TYPES');
    expect(squadHtml).toContain('ALL BIOMES');
    expect(squadHtml).toContain('SORT BY CP');
    expect(squadHtml).toContain('Modify / Power Up');
    expect(squadHtml).toContain('Arena 3D');
    expect(squadHtml).toContain('Fusion Lab');
    expect(squadHtml).toContain('lg:grid-cols-4');
    expect(squadHtml).toContain('Send to Lab');
    expect(squadHtml).toContain('Release');
    expect(squadHtml).toContain('Delete Pokémon');
    expect(squadHtml).toContain('Catch Pokédex Tracker');
    expect(squadHtml).toContain('data-dex-caught="true"');
    expect(squadHtml).toContain('data-dex-caught="false"');
    expect(squadHtml).toContain('brightness-0');
    expect(squadHtml).toContain('???');

    // Verify permanent Caught registration survives deleting all copies from box (boxCount === 0)
    const deletedStillRegisteredHtml = renderToStaticMarkup(
      createElement(CatchMiniPokedex, {
        caughtDexRegistry: {
          150: { species_id: 150, display_name: 'Mewtwo', times_caught: 1 },
        },
        isSpeciesCaught: (sid) => Number(sid) === 150,
        getSpeciesBoxCount: () => 0,
        onSelectSpecies: () => {},
      })
    );
    expect(deletedStillRegisteredHtml).toContain('Mewtwo');
    expect(deletedStillRegisteredHtml).toContain('Caught ✓');
    expect(deletedStillRegisteredHtml).toContain('data-dex-species="150" data-dex-caught="true"');
    expect(deletedStillRegisteredHtml).toContain('data-dex-species="4" data-dex-caught="false"');
  });

  it('ships valid SQL migration 040 with proper REVOKE FROM PUBLIC syntax and card artwork', () => {
    const sqlPath = path.resolve(
      process.cwd(),
      'supabase/migrations/040_pokeexchange_trading_system.sql'
    );
    const sql = fs.readFileSync(sqlPath, 'utf8');
    expect(sql).toContain('pokeexchange_rooms');
    expect(sql).toContain('pokeexchange_gts_listings');
    expect(sql).toContain('pokeexchange_wonder_pool');
    expect(sql).toContain('pokeexchange_history');
    expect(sql).toContain('accept_pokeexchange_gts_listing');
    expect(sql).toContain('finalize_pokeexchange_direct_trade');
    expect(sql).toContain('FROM PUBLIC');
    expect(sql).not.toMatch(/REVOKE\s+ALL\s+ON\s+FUNCTION[^\n]*\bTO\s+PUBLIC/i);

    const cardArt = path.resolve(process.cwd(), 'public/images/card-pokeexchange.jpg');
    expect(fs.existsSync(cardArt)).toBe(true);
  });

  it('renders all 3 redesigned PokéExchange tabs (Direct 1v1 Link, Wonder Trade Portal, Trade History)', () => {
    const sampleCharizard = {
      id: 'p1',
      species_id: 6,
      display_name: 'Charizard',
      primary_type: 'fire',
      secondary_type: 'flying',
      cp: 2450,
      level: 54,
      artwork_url: 'https://example.com/6.png',
    };
    const sampleScyther = {
      id: 'p2',
      species_id: 123,
      display_name: 'Scyther',
      primary_type: 'bug',
      secondary_type: 'flying',
      cp: 1439,
      level: 28,
      artwork_url: 'https://example.com/123.png',
    };

    const directHtml = renderToStaticMarkup(
      createElement(DirectLinkTradeTab, {
        room: {
          id: 'room-1',
          invite_code: 'TRADE-8842',
          host_confirmed: true,
          guest_confirmed: true,
          guest_display_name: '@TrainerAsh',
        },
        myRoomRole: 'host',
        trainerName: 'mango_brave',
        tradeablePokemon: [sampleCharizard],
        myDirectOffer: sampleCharizard,
        partnerDirectOffer: sampleScyther,
        joinCodeInput: 'TRADE-7842',
        setJoinCodeInput: () => {},
        copiedCode: false,
        setCopiedCode: () => {},
        busyAction: false,
        onHostRoom: () => {},
        onJoinRoom: () => {},
        onInvitePracticePartner: () => {},
        onSelectOffer: () => {},
        onToggleReady: () => {},
        onConfirmTrade: () => {},
        onCancelRoom: () => {},
        showToast: () => {},
      })
    );
    expect(directHtml).toContain('HOST LINK ROOM');
    expect(directHtml).toContain('TRADE-8842');
    expect(directHtml).toContain('JOIN FRIEND ROOM');
    expect(directHtml).toContain('LINK ROOM LOBBY');
    expect(directHtml).toContain('YOUR OFFER SLOT');
    expect(directHtml).toContain('FRIEND OFFER SLOT');
    expect(directHtml).toContain('WILL EVOLVE INTO SCIZOR UPON TRADE');
    expect(directHtml).toContain('CONFIRM &amp; LOCK TRADE');
    expect(directHtml).toContain('CANCEL TRADE');

    const wonderHtml = renderToStaticMarkup(
      createElement(WonderTradePortalTab, {
        tradeablePokemon: [sampleCharizard, sampleScyther],
        wonderSelectedId: 'p1',
        setWonderSelectedId: () => {},
        wonderSpinning: false,
        busyAction: false,
        onLaunchWonderTrade: () => {},
        typeOptions: ['any', 'fire', 'bug'],
        regionOptions: [{ id: 'all', label: 'ALL REGIONS' }],
        getRegionMatch: () => true,
      })
    );
    expect(wonderHtml).toContain('OUTGOING SPECIMEN TELEMETRY');
    expect(wonderHtml).toContain('12% SHINY CHANCE (BOOSTED)');
    expect(wonderHtml).toContain('WARP STABILITY:');
    expect(wonderHtml).toContain('99.8% (READY)');
    expect(wonderHtml).toContain('POSSIBLE MYSTERY POOL');
    expect(wonderHtml).toContain('MYSTERY REWARD ODDS:');
    expect(wonderHtml).toContain('55%');
    expect(wonderHtml).toContain('30%');
    expect(wonderHtml).toContain('12%');
    expect(wonderHtml).toContain('3%');
    expect(wonderHtml).toContain('INITIATE WONDER TRADE SWAP');
    expect(wonderHtml).toContain('CHOOSE POKÉMON TO SEND');
    expect(wonderHtml).toContain('SORT BY CP');

    const historyHtml = renderToStaticMarkup(
      createElement(TradeHistoryTab, {
        historyList: [
          {
            id: 'h1',
            mode: 'wonder',
            partnerName: '@BrunoChamp',
            sentPokemon: { display_name: 'Bulbasaur', cp: 480, artwork_url: 'https://example.com/1.png' },
            receivedPokemon: { display_name: 'Machamp', cp: 2450, is_shiny: true, artwork_url: 'https://example.com/68.png' },
            evolvedFrom: 'Machoke',
            evolvedTo: 'Machamp',
            created_at: new Date().toISOString(),
          },
        ],
        formatShortTime: () => 'Just now',
      })
    );
    expect(historyHtml).toContain('TOTAL TRADES COMPLETED');
    expect(historyHtml).toContain('TRADE EVOLUTIONS TRIGGERED');
    expect(historyHtml).toContain('SHINIES RECEIVED');
    expect(historyHtml).toContain('FAVOURITE MODE');
    expect(historyHtml).toContain('COMPLETED TRADE LEDGER (1)');
    expect(historyHtml).toContain('All Trades');
    expect(historyHtml).toContain('Pokémon Received');
    expect(historyHtml).toContain('Pokémon Sent');
    expect(historyHtml).toContain('Global Trades');
    expect(historyHtml).toContain('Direct Trades');
    expect(historyHtml).toContain('Wonder Trades');
    expect(historyHtml).toContain('Evolutions Only');
    expect(historyHtml).toContain('View Receipt');
    expect(historyHtml).toContain('WONDER');
    expect(historyHtml).toContain('Evolved: Machoke → Machamp');
    expect(historyHtml).toContain('+1,970 CP');
    expect(historyHtml).toContain('SHINY');
    expect(historyHtml).toContain('@BrunoChamp');

    const createPanelHtml = renderToStaticMarkup(
      createElement(CreateGtsListingPanel, {
        tradeablePokemon: [
          {
            id: 'umbreon-shiny',
            species_id: 197,
            display_name: 'Shiny Umbreon',
            primary_type: 'dark',
            cp: 1860,
            level: 44,
            is_shiny: true,
            ability: 'Synchronize',
            artwork_url: 'https://example.com/197.png',
          },
        ],
        postPokemonId: 'umbreon-shiny',
        setPostPokemonId: () => {},
        postWantedType: 'any',
        setPostWantedType: () => {},
        postWantedName: '',
        setPostWantedName: () => {},
        postWantedMinCp: 1500,
        setPostWantedMinCp: () => {},
        postNote: 'Trade evo ready! Open to fair offers.',
        setPostNote: () => {},
        busyAction: false,
        typeOptions: ['any', 'dark', 'ghost'],
        onSubmit: () => {},
        onClose: () => {},
        onNavigate: () => {},
      })
    );
    expect(createPanelHtml).toContain('OFFERED POKÉMON');
    expect(createPanelHtml).toContain('Create New GTS Listing');
    expect(createPanelHtml).toContain('SHINY');
    expect(createPanelHtml).toContain('Lv.44');
    expect(createPanelHtml).toContain('CP 1,860');
    expect(createPanelHtml).toContain('Synchronize');
    expect(createPanelHtml).toContain('ANY TYPE');
    expect(createPanelHtml).toContain('PUBLISH LISTING');
  });

  it('enforces cross-account GTS schema alignment, Realtime, and migration 043 security rules', () => {
    const serviceSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/services/pokeexchangeService.js'),
      'utf8'
    );
    // Must use exact DB column `seller_user_id` (not mismatched `seller_id`) and RPC param `p_buyer_name`
    expect(serviceSrc).toContain('seller_user_id: userId');
    expect(serviceSrc).toContain(".eq('seller_user_id', userId)");
    expect(serviceSrc).toContain('p_buyer_name:');
    expect(serviceSrc).not.toContain('p_buyer_display_name');
    expect(serviceSrc).toContain('export function subscribeGtsListings');

    // Public GTS fetch must filter ONLY by status='open' (never by seller_user_id / user_id)
    const fetchMatch = serviceSrc.match(/export async function fetchGtsListings[\s\S]*?return \[\.\.\.localListings/);
    expect(fetchMatch).toBeTruthy();
    expect(fetchMatch[0]).toContain(".eq('status', 'open')");
    expect(fetchMatch[0]).not.toMatch(/\.eq\(['"](?:seller_user_id|seller_id|user_id)['"]/);

    // Verify Migration 043 exists with ownership-validated INSERT RLS, owner-only UPDATE/DELETE, and Realtime
    const sql043 = fs.readFileSync(
      path.resolve(process.cwd(), 'supabase/migrations/043_pokeexchange_global_gts_rls_and_realtime.sql'),
      'utf8'
    );
    expect(sql043).toContain('pokeexchange_gts_listings');
    expect(sql043).toContain('cp.user_id = auth.uid()');
    expect(sql043).toContain('idx_pokeexchange_gts_unique_open_pokemon');
    expect(sql043).toContain('ALTER PUBLICATION supabase_realtime ADD TABLE public.pokeexchange_gts_listings');
    expect(sql043).toContain('ALTER PUBLICATION supabase_realtime ADD TABLE public.pokeexchange_rooms');
    expect(sql043).toContain('pokeexchange_wonder_pool');
  });
});
