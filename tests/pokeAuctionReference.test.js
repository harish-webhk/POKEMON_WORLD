import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AUCTION_COUNTS,
  AUCTION_POOL_PRESETS,
  AUCTION_TIMERS,
  BATTLE_FIRST_TO_OPTIONS,
  DEFAULT_AUCTION_SETTINGS,
  STARTING_COIN_PRESETS,
  TEAM_SIZE_PRESETS,
  extractRoundSideSnapshot,
  formatBattleScore,
  getAuctionBattleCategory,
  getFighterCooldownState,
  previewFighterBattlePower,
  summarizeAuctionSettings,
  validateAuctionSettings,
} from '../src/utils/auctionConfig.js';
import { computeRemainingSeconds } from '../src/utils/auctionMath.js';

const rpcMock = vi.fn();
const removeChannelMock = vi.fn();
const channelMock = {
  on: vi.fn(() => channelMock),
  subscribe: vi.fn((cb) => {
    cb?.('SUBSCRIBED');
    return channelMock;
  }),
};

vi.mock('../src/services/supabaseClient.js', () => ({
  isSupabaseConfigured: () => true,
  supabase: {
    rpc: rpcMock,
    channel: vi.fn(() => channelMock),
    removeChannel: removeChannelMock,
    getChannels: () => [],
  },
}));

const {
  advanceSealedAuction,
  createAuctionRoom,
  getSealedAuctionState,
  parseSealedAuctionError,
  rematchAuctionSession,
  resolveAuctionBattleRound,
  resolveSealedAuctionLot,
  startSealedAuctionMatch,
  submitAuctionBattleSelection,
  submitSealedBid,
  triggerCpuAuctionBid,
} = await import('../src/services/sealedAuctionService.js');

describe('PokéAuction Reference Engine, Config, Validation & Sealed RPCs', () => {
  beforeEach(() => {
    rpcMock.mockReset();
  });

  it('exposes reference presets, timers, coin budgets, counts and pool cards', () => {
    expect(AUCTION_TIMERS).toEqual([15, 20, 30]);
    expect(AUCTION_COUNTS).toEqual([10, 15, 20, 30]);
    expect(TEAM_SIZE_PRESETS).toEqual([3, 5, 7, 10]);
    expect(STARTING_COIN_PRESETS).toEqual([3000, 5000, 8000, 10000]);
    expect(BATTLE_FIRST_TO_OPTIONS.map((o) => o.value)).toEqual([3, 5, 10]);
    expect(AUCTION_POOL_PRESETS.length).toBeGreaterThanOrEqual(8);
  });

  it('validates budget, team size, auction count >= 2x team size and eligible pool count', () => {
    expect(validateAuctionSettings(DEFAULT_AUCTION_SETTINGS, 50).valid).toBe(true);

    const lowBudget = validateAuctionSettings(
      { ...DEFAULT_AUCTION_SETTINGS, auction_count: 30, team_size: 10, starting_budget: 20 },
      100
    );
    expect(lowBudget.valid).toBe(false);

    const smallAuctionPoolForTeams = validateAuctionSettings(
      { ...DEFAULT_AUCTION_SETTINGS, team_size: 5, auction_count: 8 },
      100
    );
    expect(smallAuctionPoolForTeams.valid).toBe(false);

    const smallPool = validateAuctionSettings(
      { ...DEFAULT_AUCTION_SETTINGS, auction_count: 20, team_size: 5 },
      12
    );
    expect(smallPool.valid).toBe(false);
  });

  it('computes fighter power with support synergy boost and battle categories deterministically', () => {
    const fighter = {
      primary_type: 'psychic',
      pokemon_stats: {
        hp: 137,
        attack: 137,
        defense: 107,
        special_attack: 113,
        special_defense: 89,
        speed: 97,
      },
    };
    const support = {
      primary_type: 'water',
      pokemon_stats: {
        hp: 100,
        attack: 50,
        defense: 80,
        special_attack: 60,
        special_defense: 80,
        speed: 50,
      },
    };

    const solo = previewFighterBattlePower(fighter, null);
    const paired = previewFighterBattlePower(fighter, support);
    expect(paired.basePower).toBe(solo.basePower);
    expect(paired.supportBonus).toBeGreaterThan(0);
    expect(paired.total).toBeGreaterThan(solo.total);

    expect(getAuctionBattleCategory(1).label).toBe('PHYSICAL CLASH');
    expect(getAuctionBattleCategory(2).label).toBe('SPECIAL CLASH');
  });

  it('computes server-clock-adjusted countdown without negative values', () => {
    const now = 1_700_000_000_000;
    const exp = new Date(now + 12400).toISOString();
    expect(computeRemainingSeconds(exp, 0, now)).toBe(13);
    expect(computeRemainingSeconds(exp, 15000, now)).toBe(0);
  });

  it('routes all sealed auction RPCs cleanly and parses structured server errors', async () => {
    rpcMock.mockResolvedValue({ data: { ok: true }, error: null });

    await createAuctionRoom({ starting_budget: 5000, auction_count: 10 });
    await startSealedAuctionMatch('r-1');
    await submitSealedBid({ lotId: 'lot-1', amount: 500, clientRequestId: 'req-1' });
    await triggerCpuAuctionBid('lot-1');
    await resolveSealedAuctionLot('lot-1');
    await advanceSealedAuction('r-1');
    await submitAuctionBattleSelection({
      roundId: 'rnd-1',
      fighterOwnershipId: 'own-1',
      supportOwnershipId: 'own-2',
    });
    await resolveAuctionBattleRound('rnd-1');
    await getSealedAuctionState('r-1');
    await rematchAuctionSession('r-1');

    expect(rpcMock.mock.calls.map((c) => c[0])).toEqual([
      'create_auction_room',
      'start_sealed_auction_match',
      'submit_sealed_bid',
      'trigger_cpu_auction_bid',
      'resolve_sealed_auction_lot',
      'advance_sealed_auction',
      'submit_auction_battle_selection',
      'resolve_auction_battle_round',
      'get_sealed_auction_state',
      'rematch_auction_session',
    ]);

    expect(parseSealedAuctionError({ message: '[ALREADY_LOCKED] Locked' })).toEqual({
      code: 'ALREADY_LOCKED',
      message: 'Locked',
    });
  });

  it('keeps PokéDraft and PokéAuction routes separate and retains Migration 017 privacy RLS', () => {
    const appSrc = readFileSync(resolve(process.cwd(), 'src/App.jsx'), 'utf8');
    const sql017 = readFileSync(
      resolve(process.cwd(), 'supabase/migrations/017_pokeauction_reference_engine.sql'),
      'utf8'
    );

    expect(appSrc).toContain("route === 'auction-hub'");
    expect(appSrc).toContain('<AuctionEntryPage');
    expect(appSrc).toContain("route === 'draft-hub'");
    expect(appSrc).toContain('<ModeLauncherHubPage mode="draft"');
    expect(sql017).toContain('CREATE TABLE IF NOT EXISTS public.auction_sealed_bids');
    expect(sql017).toContain('AND (player_id = auth.uid() OR revealed = TRUE)');
    expect(sql017).toContain('CREATE TABLE IF NOT EXISTS public.auction_battle_rounds');

    const sql018 = readFileSync(
      resolve(process.cwd(), 'supabase/migrations/018_pokeauction_team_limits_and_bid_state.sql'),
      'utf8'
    );
    expect(sql018).toContain('trigger_cpu_auction_bid');
    expect(sql018).toContain('my_bid_state');
    expect(sql018).toContain('TEAM_FULL');
    expect(sql018).toContain('incomplete');

    const sql019 = readFileSync(
      resolve(process.cwd(), 'supabase/migrations/019_pokeauction_one_round_cooldown.sql'),
      'utf8'
    );
    expect(sql019).toContain('last_fighter_round');
    expect(sql019).toContain('[FIGHTER_COOLDOWN]');
    expect(sql019).toContain('[ALREADY_LOCKED]');
  });

  it('enforces exact one-round fighter cooldown across 4 consecutive rounds (N -> N+1 off, N+2 ready)', () => {
    // Round 1: pick Gouging Fire
    let gf = { id: 'own-gf', last_fighter_round: null };
    let pk = { id: 'own-pk', last_fighter_round: null };
    let mh = { id: 'own-mh', last_fighter_round: null };

    expect(getFighterCooldownState({ ownership: gf, currentRoundNumber: 1, resolvedRounds: [], isHost: true, teamSize: 3 }).onCooldown).toBe(false);
    expect(getFighterCooldownState({ ownership: pk, currentRoundNumber: 1, resolvedRounds: [], isHost: true, teamSize: 3 }).onCooldown).toBe(false);
    expect(getFighterCooldownState({ ownership: mh, currentRoundNumber: 1, resolvedRounds: [], isHost: true, teamSize: 3 }).onCooldown).toBe(false);

    // Round 2: Gouging Fire used in Round 1 -> unavailable ONLY in Round 2
    gf = { id: 'own-gf', last_fighter_round: 1 };
    const r1 = [{ round_number: 1, side_a_fighter_ownership_id: 'own-gf' }];
    expect(getFighterCooldownState({ ownership: gf, currentRoundNumber: 2, resolvedRounds: r1, isHost: true, teamSize: 3 }).onCooldown).toBe(true);
    expect(getFighterCooldownState({ ownership: pk, currentRoundNumber: 2, resolvedRounds: r1, isHost: true, teamSize: 3 }).onCooldown).toBe(false);
    expect(getFighterCooldownState({ ownership: mh, currentRoundNumber: 2, resolvedRounds: r1, isHost: true, teamSize: 3 }).onCooldown).toBe(false);

    // Round 3: Primal Kyogre used in Round 2 -> Gouging Fire is AVAILABLE again! Primal Kyogre disabled
    pk = { id: 'own-pk', last_fighter_round: 2 };
    const r2 = [...r1, { round_number: 2, side_a_fighter_ownership_id: 'own-pk' }];
    expect(getFighterCooldownState({ ownership: gf, currentRoundNumber: 3, resolvedRounds: r2, isHost: true, teamSize: 3 }).onCooldown).toBe(false);
    expect(getFighterCooldownState({ ownership: pk, currentRoundNumber: 3, resolvedRounds: r2, isHost: true, teamSize: 3 }).onCooldown).toBe(true);
    expect(getFighterCooldownState({ ownership: mh, currentRoundNumber: 3, resolvedRounds: r2, isHost: true, teamSize: 3 }).onCooldown).toBe(false);

    // Round 4: Mega Houndoom used in Round 3 -> Gouging Fire & Primal Kyogre BOTH available! Mega Houndoom disabled
    mh = { id: 'own-mh', last_fighter_round: 3 };
    const r3 = [...r2, { round_number: 3, side_a_fighter_ownership_id: 'own-mh' }];
    expect(getFighterCooldownState({ ownership: gf, currentRoundNumber: 4, resolvedRounds: r3, isHost: true, teamSize: 3 }).onCooldown).toBe(false);
    expect(getFighterCooldownState({ ownership: pk, currentRoundNumber: 4, resolvedRounds: r3, isHost: true, teamSize: 3 }).onCooldown).toBe(false);
    expect(getFighterCooldownState({ ownership: mh, currentRoundNumber: 4, resolvedRounds: r3, isHost: true, teamSize: 3 }).onCooldown).toBe(true);
  });

  it('summarizes reference settings accurately', () => {
    const sum = summarizeAuctionSettings(DEFAULT_AUCTION_SETTINGS, 'Powerful (500+)');
    expect(sum.coins).toBe('5,000');
    expect(sum.bidTimer).toBe('20s');
    expect(sum.battleFormat).toBe('Best of 3');
    expect(sum.teamSize).toBe(3);
    expect(sum.auctions).toBe(10);
  });

  it('reconciles Base Battle Power, Type Bonus, Support Bonus and Final Battle Score cleanly (Ho-Oh reference)', () => {
    const hoOh = {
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
    const preview = previewFighterBattlePower(hoOh, null);
    expect(preview.basePower).toBe(466.3);
    expect(formatBattleScore(preview.basePower)).toBe('466.30');

    const snapshot = extractRoundSideSnapshot({
      fighter_name: 'Ho-Oh',
      fighter_form: 'default',
      base_power: 466.3,
      type_mult: 1.86,
      type_bonus: 161.68,
      support_bonus: 0,
      final_score: 627.98,
    });
    expect(snapshot.basePower).toBe(466.3);
    expect(snapshot.typeBonus).toBe(161.68);
    expect(snapshot.finalScore).toBe(627.98);
    expect(snapshot.basePower + snapshot.typeBonus + snapshot.supportBonus).toBeCloseTo(
      snapshot.finalScore,
      2
    );

    const sql020 = readFileSync(
      resolve(process.cwd(), 'supabase/migrations/020_pokeauction_authoritative_battle_scoring.sql'),
      'utf8'
    );
    expect(sql020).toContain('_calc_auction_base_power');
    expect(sql020).toContain('_calc_auction_support_bonus');
    expect(sql020).toContain('support_bonuses');
    expect(sql020).toContain('base_battle_power');
    expect(sql020).toContain('v2_authoritative');
  });
});
