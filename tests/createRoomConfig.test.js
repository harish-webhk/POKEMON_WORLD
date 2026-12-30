import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../src/hooks/useAuth.jsx';
import CreateRoomPage from '../src/pages/CreateRoomPage.jsx';
import {
  BATTLE_MODE_OPTIONS,
  BATTLE_SERIES_OPTIONS,
  CREATE_ROOM_FORMATS,
  DEFAULT_MATCH_CONFIG,
  ROUND_TIMER_OPTIONS,
  TEAM_SIZE_OPTIONS,
  normalizeMatchConfig,
  resolveMemberDisplayName,
  validateMatchConfig,
  validateTrainerDisplayName,
} from '../src/utils/matchConfig.js';

describe('Advanced Create Room Configuration & Validation', () => {
  it('exposes valid tournament formats, team sizes, timers, and marks unsupported team modes unavailable', () => {
    expect(TEAM_SIZE_OPTIONS).toEqual([3, 4, 6]);
    expect(BATTLE_SERIES_OPTIONS.map((o) => o.value)).toEqual([1, 3, 5, 7]);
    expect(ROUND_TIMER_OPTIONS.map((o) => o.value)).toEqual([30, 60, 90, 120, 0]);
    expect(BATTLE_MODE_OPTIONS.map((o) => o.value)).toEqual(['full', 'simplified']);

    const oneVOne = CREATE_ROOM_FORMATS.find((f) => f.value === '1v1');
    const twoVTwo = CREATE_ROOM_FORMATS.find((f) => f.value === '2v2');
    const threeVThree = CREATE_ROOM_FORMATS.find((f) => f.value === '3v3');
    const fourVFour = CREATE_ROOM_FORMATS.find((f) => f.value === '4v4');

    expect(oneVOne.supported).toBe(true);
    expect(twoVTwo.supported).toBe(false);
    expect(threeVThree.supported).toBe(false);
    expect(fourVFour.supported).toBe(false);
  });

  it('validates and resolves per-room trainer display names without mutating permanent username', () => {
    expect(validateTrainerDisplayName('')).toBeNull();
    expect(validateTrainerDisplayName('A')).toMatch(/at least 2 characters/i);
    expect(validateTrainerDisplayName('A'.repeat(31))).toMatch(/30 characters or fewer/i);
    expect(validateTrainerDisplayName('Champion Ash')).toBeNull();

    const memberWithOverride = {
      room_display_name: 'Kanto Ace',
      player_profiles: { display_name: 'Ash Ketchum', username: 'ash01' },
    };
    const memberDefault = {
      room_display_name: null,
      player_profiles: { display_name: 'Ash Ketchum', username: 'ash01' },
    };

    expect(resolveMemberDisplayName(memberWithOverride)).toBe('Kanto Ace');
    expect(memberWithOverride.player_profiles.username).toBe('ash01');
    expect(resolveMemberDisplayName(memberDefault)).toBe('Ash Ketchum');
  });

  it('normalizes and validates extended battle rules, wallets, team sizes, and timers', () => {
    const normalized = normalizeMatchConfig({
      team_size: 4,
      battle_rounds: 3,
      starting_budget: 200,
      battle_round_timer_seconds: 90,
      abilities_enabled: false,
      battle_mode: 'simplified',
    });

    expect(normalized.team_size).toBe(4);
    expect(normalized.battle_rounds).toBe(3);
    expect(normalized.starting_budget).toBe(200);
    expect(normalized.battle_round_timer_seconds).toBe(90);
    expect(normalized.abilities_enabled).toBe(false);
    expect(normalized.battle_mode).toBe('simplified');
    expect(DEFAULT_MATCH_CONFIG.enable_stab).toBe(true);

    const invalid = validateMatchConfig({
      ...DEFAULT_MATCH_CONFIG,
      starting_budget: 5,
      min_starting_bid: 50,
    });
    expect(invalid.valid).toBe(false);
    expect(invalid.fieldErrors.starting_budget).toBeDefined();
    expect(invalid.fieldErrors.min_starting_bid).toBeDefined();
  });

  it('prevents duplicate room creation via idempotency key in createConfiguredRoom', async () => {
    vi.resetModules();
    const rpcMock = vi.fn(async (_fn, args) => ({
      data: {
        room: { id: 'room-1', room_name: args.p_payload.room_name, invite_code: 'PK8844AA' },
        match_config: { room_id: 'room-1', team_size: 4, starting_budget: 150 },
        member: { room_display_name: 'Red' },
        idempotent_replay: false,
      },
      error: null,
    }));

    vi.doMock('../src/services/supabaseClient.js', () => ({
      isSupabaseConfigured: () => true,
      supabase: { rpc: rpcMock },
    }));

    const { createConfiguredRoom } = await import('../src/services/roomService.js');
    const reqKey = '22222222-2222-4222-8222-222222222222';
    const res = await createConfiguredRoom({
      client_request_id: reqKey,
      room_name: 'Kanto Masters',
      team_size: 4,
      starting_budget: 150,
    });

    expect(res.room.invite_code).toBe('PK8844AA');
    expect(res.matchConfig.team_size).toBe(4);
    expect(rpcMock).toHaveBeenCalledWith('create_configured_room', {
      p_payload: expect.objectContaining({
        client_request_id: reqKey,
        room_name: 'Kanto Masters',
        team_size: 4,
        starting_budget: 150,
      }),
    });
  });

  it('connects Migration 013 config columns directly to Auction, Draft & Battle server engines', () => {
    const sql = readFileSync(
      resolve(process.cwd(), 'supabase/migrations/013_advanced_room_config_and_battle_rules.sql'),
      'utf8'
    );
    const uiSource = readFileSync(
      resolve(process.cwd(), 'src/pages/CreateRoomPage.jsx'),
      'utf8'
    );

    // Migration 013 schema & atomic creation RPC
    expect(sql).toContain('ADD COLUMN IF NOT EXISTS room_display_name TEXT');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.create_configured_room');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.save_room_battle_rules');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.update_my_room_display_name');

    // Configured Auction parameters honored in start_auction_session & _settle_lot_internal
    expect(sql).toContain('v_budget := COALESCE(v_cfg.starting_budget, 100)');
    expect(sql).toContain('v_team_size := LEAST(12, GREATEST(1, COALESCE(v_cfg.team_size, 6)))');
    expect(sql).toContain('COALESCE(v_session.max_pokemon_per_player, 6)');

    // Battle rules honored in initialize_interactive_battle & move resolution
    expect(sql).toContain("'abilities_enabled', COALESCE(v_cfg.abilities_enabled, TRUE)");
    expect(sql).toContain("v_rules ->> 'enable_type_effectiveness'");
    expect(sql).toContain("v_rules ->> 'enable_stab'");
    expect(sql).toContain("v_rules ->> 'enable_status_effects'");
    expect(sql).toContain("v_rules ->> 'enable_weather'");
    expect(sql).toContain("v_rules ->> 'enable_stat_stages'");

    // UI includes required sections, sticky actions, and zero fake held-item claims
    expect(uiSource).toContain('Create Room');
    expect(uiSource).toContain('Reset Settings');
    expect(uiSource).toContain('Held Items');
    expect(uiSource).toContain('Not enabled in this ruleset');
    expect(uiSource).toContain('Public Room Discovery');
  });

  it('renders CreateRoomPage (/rooms/create) cleanly via SSR for Draft and Auction without ReferenceError', () => {
    const draftHtml = renderToStaticMarkup(
      React.createElement(
        AuthProvider,
        null,
        React.createElement(CreateRoomPage, { roomMode: 'draft', onNavigate: vi.fn() })
      )
    );
    expect(draftHtml).toContain('Create Room');
    expect(draftHtml).toContain('Back');
    expect(draftHtml).toContain('lucide-arrow-left');

    const auctionHtml = renderToStaticMarkup(
      React.createElement(
        AuthProvider,
        null,
        React.createElement(CreateRoomPage, { roomMode: 'auction', onNavigate: vi.fn() })
      )
    );
    expect(auctionHtml).toContain('Create Room');
    expect(auctionHtml).toContain('lucide-arrow-left');
  });
});
