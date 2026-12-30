import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { simulateBattle, validateBattleTeams } from '../src/battle/battleEngine.js';
import {
  AUCTION_BATTLE_MODES,
  computePointsBattleScoreDifference,
  extractRoundSideSnapshot,
  previewFighterBattlePower,
} from '../src/utils/auctionConfig.js';
import { buildTypeMatrix } from '../src/utils/typeEffectiveness.js';
import { TYPE_RELATIONS_FIXTURE } from './fixtures/typeRelationsFixture.js';

const rpcMock = vi.fn();

vi.mock('../src/services/supabaseClient.js', () => ({
  isSupabaseConfigured: () => true,
  supabase: {
    rpc: rpcMock,
    channel: vi.fn(() => ({
      on: vi.fn().mockReturnThis(),
      subscribe: vi.fn().mockReturnThis(),
    })),
    removeChannel: vi.fn(),
    getChannels: () => [],
  },
}));

const {
  completeAuctionAutoBattle,
  completeAuctionClassicBattle,
  selectAuctionBattleMode,
} = await import('../src/services/sealedAuctionService.js');
const {
  createSeededRng,
  normalizeDraftSlotToFighter,
} = await import('../src/components/draft/AutoBattleArena.tsx');
const { getFallbackSpriteUrls } = await import('../src/lib/battleSprites.ts');

function makeMockPokemon(id, name, primaryType, stats) {
  return {
    slot_number: id,
    pokemon_id: id,
    pokemon: {
      id,
      species_id: id,
      display_name: name,
      primary_type: primaryType,
      secondary_type: null,
      official_artwork_url: `https://example.com/${id}.png`,
      front_default_sprite: `https://example.com/sprite/${id}.png`,
      pokemon_stats: {
        hp: stats.hp,
        attack: stats.attack,
        defense: stats.defense,
        special_attack: stats.special_attack,
        special_defense: stats.special_defense,
        speed: stats.speed,
        base_stat_total:
          stats.hp +
          stats.attack +
          stats.defense +
          stats.special_attack +
          stats.special_defense +
          stats.speed,
      },
      pokemon_abilities: [
        { slot: 1, is_hidden: false, abilities: { name: 'blaze', display_name: 'Blaze' } },
      ],
      pokemon_moves: [
        {
          moves: {
            id: 10 + id,
            name: 'flamethrower',
            display_name: 'Flamethrower',
            type_name: primaryType,
            damage_class: 'special',
            power: 90,
            accuracy: 100,
            pp: 15,
            priority: 0,
            effect_chance: 10,
            short_effect: '10% chance to burn.',
          },
        },
      ],
    },
  };
}

describe('PokéAuction Dedicated Battle Mode Selection & Modes', () => {
  beforeEach(() => {
    rpcMock.mockReset();
  });

  it('defines three distinct Battle Mode cards (Arena, Classic, Auto Battle)', () => {
    expect(AUCTION_BATTLE_MODES.map((m) => m.key)).toEqual(['arena', 'classic', 'autobattle']);
    const images = new Set(AUCTION_BATTLE_MODES.map((m) => m.imageUrl));
    expect(images.size).toBe(3);
    for (const mode of AUCTION_BATTLE_MODES) {
      expect(mode.title.length).toBeGreaterThan(4);
      expect(mode.description.length).toBeGreaterThan(20);
      expect(mode.ctaLabel.length).toBeGreaterThan(5);
    }
    const autoMode = AUCTION_BATTLE_MODES.find((m) => m.key === 'autobattle');
    expect(autoMode.title).toBe('AUTO BATTLE');
    expect(autoMode.subtitle).toBe('FAST 2.5D ANIMATED SHOWDOWN');
    expect(autoMode.ctaLabel).toBe('PLAY AUTO BATTLE ▶');
  });

  it('calls select_auction_battle_mode & complete_auction_classic_battle RPCs and parses server guards', async () => {
    rpcMock.mockResolvedValueOnce({
      data: { phase: 'battle', selected_battle_mode: 'arena' },
      error: null,
    });
    const res = await selectAuctionBattleMode({ roomId: 'room-1', battleMode: 'arena' });
    expect(rpcMock).toHaveBeenCalledWith('select_auction_battle_mode', {
      p_room_id: 'room-1',
      p_battle_mode: 'arena',
    });
    expect(res.selected_battle_mode).toBe('arena');

    rpcMock.mockResolvedValueOnce({
      data: { phase: 'results', idempotent: false },
      error: null,
    });
    await completeAuctionClassicBattle({
      roomId: 'room-1',
      report: { winnerSide: 'A', teamASurviving: 2, teamBSurviving: 0 },
    });
    expect(rpcMock).toHaveBeenCalledWith('complete_auction_classic_battle', {
      p_room_id: 'room-1',
      p_report: { winnerSide: 'A', teamASurviving: 2, teamBSurviving: 0 },
    });

    rpcMock.mockResolvedValueOnce({
      data: null,
      error: { message: '[HOST_ONLY] Only the room host can choose the battle mode' },
    });
    await expect(
      selectAuctionBattleMode({ roomId: 'room-1', battleMode: 'classic' })
    ).rejects.toMatchObject({ code: 'HOST_ONLY' });

    rpcMock.mockResolvedValueOnce({
      data: { phase: 'results', idempotent: false },
      error: null,
    });
    await completeAuctionAutoBattle({
      roomId: 'room-1',
      report: { winnerSide: 'A', teamAScore: 2, teamBScore: 1 },
    });
    expect(rpcMock).toHaveBeenCalledWith('complete_auction_auto_battle', {
      p_room_id: 'room-1',
      p_report: { winnerSide: 'A', teamAScore: 2, teamBScore: 1 },
    });

    rpcMock.mockResolvedValueOnce({
      data: null,
      error: { message: '[AUCTION_NOT_COMPLETE] Both players must fill their 3 Pokémon team before battle' },
    });
    await expect(
      selectAuctionBattleMode({ roomId: 'room-1', battleMode: 'autobattle' })
    ).rejects.toMatchObject({ code: 'AUCTION_NOT_COMPLETE' });
  });

  it('runs deterministic Classic Battle simulation cleanly for auction rosters (including > 6 teams)', () => {
    const typeMatrix = buildTypeMatrix(TYPE_RELATIONS_FIXTURE);
    const teamA = Array.from({ length: 7 }, (_, i) =>
      makeMockPokemon(i + 1, `Flaremon-${i + 1}`, 'fire', {
        hp: 85,
        attack: 95,
        defense: 80,
        special_attack: 105,
        special_defense: 85,
        speed: 95,
      })
    );
    const teamB = Array.from({ length: 7 }, (_, i) =>
      makeMockPokemon(i + 101, `Leafmon-${i + 1}`, 'grass', {
        hp: 80,
        attack: 82,
        defense: 78,
        special_attack: 90,
        special_defense: 80,
        speed: 80,
      })
    );

    // Default PokéDraft 6-slot enforcement remains intact
    expect(() => validateBattleTeams(teamA, teamB)).toThrow(/cannot exceed 6/);

    // PokéAuction Classic Battle simulation supports full configured team sizes deterministically
    const run1 = simulateBattle({
      teamA,
      teamB,
      teamAMeta: { trainerName: 'HostTrainer' },
      teamBMeta: { trainerName: 'GuestTrainer' },
      typeMatrix,
      seed: 'session-uuid-123',
      maxTeamSize: 7,
    });
    const run2 = simulateBattle({
      teamA,
      teamB,
      teamAMeta: { trainerName: 'HostTrainer' },
      teamBMeta: { trainerName: 'GuestTrainer' },
      typeMatrix,
      seed: 'session-uuid-123',
      maxTeamSize: 7,
    });

    expect(run1.events.length).toBeGreaterThan(5);
    expect(run1.finalReport.winnerSide).toBe('A');
    expect(run1.events.map((e) => e.message)).toEqual(run2.events.map((e) => e.message));
  });

  it('computes authoritative Points Battle score difference consistently without altering base scores', () => {
    const mon = {
      id: 250,
      primary_type: 'fire',
      pokemon_stats: {
        hp: 106,
        attack: 130,
        defense: 90,
        special_attack: 110,
        special_defense: 154,
        speed: 90,
      },
    };
    const preview = previewFighterBattlePower(mon, null);
    expect(preview.basePower).toBe(466.3);

    const snapA = extractRoundSideSnapshot({
      fighter_name: 'Ho-Oh',
      base_power: preview.basePower,
      type_mult: 1.86,
      type_bonus: 161.68,
      support_bonus: 0,
      final_score: 627.98,
    });
    const snapB = extractRoundSideSnapshot({
      fighter_name: 'Wellspring Mask Ogerpon',
      base_power: 441.2,
      type_mult: 1.76,
      type_bonus: 167.41,
      support_bonus: 0,
      final_score: 608.61,
    });

    expect(snapA.basePower).toBe(preview.basePower);
    expect(computePointsBattleScoreDifference(snapA.finalScore, snapB.finalScore)).toBe(19.37);
  });

  it('enforces battle_select flow in Migration 021, AuctionArenaPage, and SealedAuctionStage', () => {
    const sql = readFileSync(
      resolve(process.cwd(), 'supabase/migrations/021_pokeauction_battle_mode_selection.sql'),
      'utf8'
    );
    expect(sql).toContain("phase IN ('auction', 'incomplete', 'battle_select', 'battle', 'results')");
    expect(sql).toContain("selected_battle_mode IN ('arena', 'classic', 'points')");
    expect(sql).toContain("phase = 'battle_select'");
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.select_auction_battle_mode');
    expect(sql).toContain('[HOST_ONLY]');
    expect(sql).toContain('[AUCTION_NOT_COMPLETE]');
    expect(sql).toContain("IF v_session.phase IN ('battle', 'results') AND v_session.selected_battle_mode IS NOT NULL");
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.complete_auction_classic_battle');

    const arenaPage = readFileSync(
      resolve(process.cwd(), 'src/pages/AuctionArenaPage.jsx'),
      'utf8'
    );
    expect(arenaPage).toContain("phase === 'battle_select'");
    expect(arenaPage).toContain('AuctionBattleModeSelection');
    expect(arenaPage).toContain('AuctionArenaBattleStage');
    expect(arenaPage).toContain('AuctionClassicBattleStage');
    expect(arenaPage).toContain('AutoBattleArena');
    expect(arenaPage).toContain('returnLabel="Back to Auction"');
    expect(arenaPage).not.toContain('AuctionBattleStage');
    expect(arenaPage).not.toContain('AuctionResultsStage');

    const sql057 = readFileSync(
      resolve(process.cwd(), 'supabase/migrations/057_pokeauction_auto_battle_mode.sql'),
      'utf8'
    );
    expect(sql057).toContain("('arena', 'classic', 'autobattle', 'points')");
    expect(sql057).toContain('CREATE OR REPLACE FUNCTION public.complete_auction_auto_battle');
    expect(sql057).toContain("ELSIF v_mode = 'autobattle'");
    const dollarCount057 = (sql057.match(/\$\$/g) || []).length;
    expect(dollarCount057 % 2).toBe(0);

    // Deterministic seeded RNG produces identical combat rolls for Host & Guest
    const rngHost = createSeededRng('room-sync-1:session-1:autobattle:round:0');
    const rngGuest = createSeededRng('room-sync-1:session-1:autobattle:round:0');
    for (let i = 0; i < 12; i += 1) {
      expect(rngHost()).toBe(rngGuest());
    }

    // Mega/Regional auction fighter preserves form ID + base species fallback + neutral non-role label
    const megaScizor = normalizeDraftSlotToFighter(
      {
        pokemon_id: 10046,
        pokemon: {
          id: 10046,
          species_id: 212,
          display_name: 'Mega Scizor',
          primary_type: 'bug',
          secondary_type: 'steel',
          pokemon_stats: { hp: 70, attack: 150, defense: 140, special_attack: 65, special_defense: 100, speed: 75 },
        },
      },
      0,
      [],
      { neutralRoles: true }
    );
    expect(megaScizor.pokemonId).toBe(10046);
    expect(megaScizor.baseSpeciesId).toBe(212);
    expect(megaScizor.roleLabel).toBe('ROUND 1');
    const megaFallbacks = getFallbackSpriteUrls(10046, null, 212);
    expect(megaFallbacks.some((u) => u.includes('/10046.png'))).toBe(true);
    expect(megaFallbacks.some((u) => u.includes('/212.png'))).toBe(true);

    const sealedStage = readFileSync(
      resolve(process.cwd(), 'src/components/auction/SealedAuctionStage.jsx'),
      'utf8'
    );
    expect(sealedStage).toContain('Choose Battle Mode');
    expect(sealedStage).not.toContain('Start Battle Phase');
  });
});
