import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ACTIVE_ROOM_STATUSES,
  TERMINAL_ROOM_STATUSES,
  chooseCpuBattleAction,
  chooseCpuBattleLead,
  chooseCpuDraftDecision,
  chooseCpuForcedSwitch,
  evaluateCpuAuctionBid,
  filterActiveRooms,
  filterCompletedRooms,
  getRoomResumeRoute,
  getRoomStageLabel,
  isRoomStatusActive,
  isRoomStatusTerminal,
} from '../src/battle/cpuDecisionEngine.js';
import { getMinimumValidBid, validateBidPrecheck } from '../src/services/auctionService.js';

const TYPE_MATRIX_ROWS = [
  { attacking_type: 'fire', defending_type: 'grass', multiplier: 2 },
  { attacking_type: 'water', defending_type: 'fire', multiplier: 2 },
  { attacking_type: 'electric', defending_type: 'ground', multiplier: 0 },
  { attacking_type: 'electric', defending_type: 'water', multiplier: 2 },
  { attacking_type: 'ghost', defending_type: 'normal', multiplier: 0 },
  { attacking_type: 'normal', defending_type: 'ghost', multiplier: 0 },
];

describe('Room Lifecycle & Active vs Terminal Room Filtering', () => {
  it('accepts strictly active statuses and excludes completed/closed/cancelled/expired/archived rooms', () => {
    for (const st of ACTIVE_ROOM_STATUSES) {
      expect(isRoomStatusActive(st)).toBe(true);
      expect(isRoomStatusTerminal(st)).toBe(false);
    }
    for (const st of TERMINAL_ROOM_STATUSES) {
      expect(isRoomStatusActive(st)).toBe(false);
      expect(isRoomStatusTerminal(st)).toBe(true);
    }

    const mixedRooms = [
      { id: '1', status: 'waiting', game_mode: 'auction' },
      { id: '2', status: 'pre_auction', game_mode: 'auction' },
      { id: '3', status: 'in_draft', game_mode: 'draft' },
      { id: '4', status: 'in_auction', game_mode: 'auction' },
      { id: '5', status: 'in_battle', game_mode: 'draft' },
      { id: '6', status: 'completed', game_mode: 'auction' },
      { id: '7', status: 'closed', game_mode: 'draft' },
      { id: '8', status: 'cancelled', game_mode: 'auction' },
      { id: '9', status: 'expired', game_mode: 'draft' },
      { id: '10', status: 'archived', game_mode: 'draft' },
    ];

    const activeAll = filterActiveRooms(mixedRooms);
    expect(activeAll.map((r) => r.id)).toEqual(['1', '2', '3', '4', '5']);

    const activeAuction = filterActiveRooms(mixedRooms, 'auction');
    expect(activeAuction.map((r) => r.id)).toEqual(['1', '2', '4']);

    const terminalHistory = filterCompletedRooms(mixedRooms);
    expect(terminalHistory.map((r) => r.id)).toEqual(['6', '7', '8', '9', '10']);
  });

  it('maps room stages and resume routes cleanly for active and read-only completed rooms', () => {
    expect(getRoomResumeRoute({ status: 'waiting', game_mode: 'auction' })).toBe('lobby');
    expect(getRoomResumeRoute({ status: 'in_auction', game_mode: 'auction' })).toBe('auction');
    expect(getRoomResumeRoute({ status: 'in_draft', game_mode: 'draft' })).toBe('draft');
    expect(getRoomResumeRoute({ status: 'in_battle', game_mode: 'draft' })).toBe('battle');
    expect(getRoomResumeRoute({ status: 'completed', game_mode: 'draft' })).toBe('results');
    expect(getRoomStageLabel({ status: 'in_battle' })).toBe('6v6 Battle in Progress');
  });
});

describe('CPU Opponent Decisions (Draft, Auction, 6v6 Battle)', () => {
  it('differentiates Easy, Normal, and Hard Draft skip/placement thresholds', () => {
    const weakDraw = { display_name: 'Caterpie', base_stat_total: 195, speed: 45 };
    const midDraw = { display_name: 'Pikachu', base_stat_total: 320, speed: 105 };

    expect(
      chooseCpuDraftDecision({
        difficulty: 'easy',
        revealedPokemon: weakDraw,
        allowPass: true,
        passesRemaining: 3,
      }).action
    ).toBe('place');

    expect(
      chooseCpuDraftDecision({
        difficulty: 'normal',
        revealedPokemon: midDraw,
        allowPass: true,
        passesRemaining: 3,
      }).action
    ).toBe('skip');

    expect(
      chooseCpuDraftDecision({
        difficulty: 'hard',
        revealedPokemon: { display_name: 'Aerodactyl', base_stat_total: 515, speed: 130 },
        openSlotNumbers: [2, 4, 6],
        allowPass: true,
        passesRemaining: 3,
      })
    ).toMatchObject({ action: 'place', slotNumber: 2 });
  });

  it('enforces auction budget reserves for remaining open CPU roster slots and never self-outbids', () => {
    const resBid = evaluateCpuAuctionBid({
      difficulty: 'hard',
      pokemon: { base_stat_total: 600 },
      wallet: { available_balance: 25, pokemon_count: 1 },
      lot: { starting_price: 1, current_bid: 5, highest_bidder_id: 'u1', highest_bidder_is_cpu: false },
      session: { max_pokemon_per_player: 6, min_bid_increment: 1, min_starting_bid: 1 },
    });
    expect(resBid.shouldBid).toBe(true);
    expect(resBid.amount).toBe(6);
    // Max allowed reserve = 25 - (6 - 1 - 1) = 21
    expect(resBid.valuationCap).toBeLessThanOrEqual(21);

    const alreadyLeading = evaluateCpuAuctionBid({
      difficulty: 'hard',
      pokemon: { base_stat_total: 600 },
      wallet: { available_balance: 50, pokemon_count: 1 },
      lot: { starting_price: 1, current_bid: 6, highest_bidder_id: null, highest_bidder_is_cpu: true },
      session: { max_pokemon_per_player: 6, min_bid_increment: 1, min_starting_bid: 1 },
    });
    expect(alreadyLeading.shouldBid).toBe(false);
  });

  it('handles CPU lead selection, immune move avoidance, tactical switching & human outbid helper compatibility', () => {
    const cpuSlots = [
      { slot_number: 1, fainted: false, current_hp: 100, battle_spe: 60, primary_type: 'water' },
      { slot_number: 2, fainted: false, current_hp: 100, battle_spe: 130, primary_type: 'fire' },
    ];
    expect(chooseCpuBattleLead({ difficulty: 'easy', cpuSlots })).toBe(1);
    expect(chooseCpuBattleLead({ difficulty: 'hard', cpuSlots })).toBe(2);

    const actionVsGround = chooseCpuBattleAction({
      difficulty: 'normal',
      cpuActiveSlot: {
        slot_number: 1,
        primary_type: 'electric',
        battle_atk: 90,
        battle_spa: 120,
        moves: [
          { name: 'thunderbolt', type_name: 'electric', damage_class: 'special', power: 90, pp: 15 },
          { name: 'flamethrower', type_name: 'fire', damage_class: 'special', power: 90, pp: 15 },
        ],
      },
      opponentActiveSlot: {
        primary_type: 'ground',
        battle_def: 90,
        battle_spd: 90,
      },
      typeEffectiveness: TYPE_MATRIX_ROWS,
    });
    expect(actionVsGround).toEqual({ actionType: 'move', moveIndex: 1 });

    const forced = chooseCpuForcedSwitch({
      difficulty: 'hard',
      cpuSlots,
      opponentActiveSlot: { primary_type: 'fire', secondary_type: null },
      typeEffectiveness: TYPE_MATRIX_ROWS,
    });
    expect(forced).toBe(1);

    // Auction client helpers handle CPU highest bidder correctly
    const cpuLeadingLot = {
      status: 'active',
      starting_price: 1,
      current_bid: 8,
      highest_bidder_id: null,
      highest_bidder_is_cpu: true,
      expires_at: new Date(Date.now() + 20000).toISOString(),
    };
    expect(getMinimumValidBid(cpuLeadingLot, { min_starting_bid: 1, min_bid_increment: 1 })).toBe(9);
    const precheck = validateBidPrecheck({
      lot: cpuLeadingLot,
      session: { status: 'active', min_starting_bid: 1, min_bid_increment: 1, max_pokemon_per_player: 6 },
      wallet: { pokemon_count: 0, available_balance: 100 },
      playerId: 'human-1',
      amount: 9,
    });
    expect(precheck.valid).toBe(true);
  });
});

describe('Migration 012 SQL Lifecycle, CPU Server Authority & Scalability Contracts', () => {
  const sql = readFileSync(
    resolve(process.cwd(), 'supabase/migrations/012_room_lifecycle_cpu_scalability.sql'),
    'utf8'
  );

  it('defines complete lifecycle statuses, server active-room filter, and battle-completed room trigger', () => {
    expect(sql).toContain("'in_draft'");
    expect(sql).toContain("'in_battle'");
    expect(sql).toContain("'cancelled'");
    expect(sql).toContain("'expired'");
    expect(sql).toContain("'archived'");
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.is_room_status_active');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.get_my_active_rooms');
    expect(sql).toContain('WHERE rm.player_id = v_uid');
    expect(sql).toContain('AND public.is_room_status_active(r.status)');
    expect(sql).toContain('CREATE TRIGGER trg_rooms_sync_battle_completed');
  });

  it('implements atomic human matchmaking queue and zero-fake-profile server CPU RPCs', () => {
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.matchmaking_queue');
    expect(sql).toContain('FOR UPDATE SKIP LOCKED');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.create_cpu_room');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.execute_cpu_draft_step');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.execute_cpu_auction_step');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public._battle_pick_cpu_action_locked');
    expect(sql).not.toMatch(/INSERT INTO\s+auth\.users/i);
    expect(sql).not.toMatch(/INSERT INTO\s+public\.player_profiles/i);
  });

  it('includes partial and composite scalability indexes for 500 to 1,000+ concurrent users', () => {
    expect(sql).toContain('idx_rooms_active_status_mode_created');
    expect(sql).toContain('idx_room_members_player_active_lookup');
    expect(sql).toContain('idx_mm_searching_mode_fifo');
    expect(sql).toContain('idx_auction_bids_lot_amount_desc');
    expect(sql).toContain('idx_battle_matches_room_active');
    expect(sql).toContain('idx_battle_events_battle_seq');
  });

  it('tracks draw_number and remaining_pool_count safely in _issue_private_draft_turn_locked (012 & 014)', () => {
    const sql14 = readFileSync(
      resolve(process.cwd(), 'supabase/migrations/014_fix_draft_draw_number_and_realtime.sql'),
      'utf8'
    );
    for (const src of [sql, sql14]) {
      expect(src).toContain('draw_number');
      expect(src).toContain('v_next_draw_num');
      expect(src).toContain('current_draw_number = v_next_draw_num');
      expect(src).toContain('remaining_pool_count');
    }
  });
});
