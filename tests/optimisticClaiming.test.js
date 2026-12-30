import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  applyOptimisticDailyClaims,
  applyOptimisticMilestoneClaim,
  applyOptimisticWeeklyClaims,
  isAlreadyClaimedError,
  reconcileFastMilestoneDelta,
  reconcileFastMissionDelta,
  revertOptimisticMilestoneClaim,
  revertOptimisticMissionClaims,
} from '../src/utils/optimisticClaimEngine.js';

const ROOT = path.resolve(process.cwd());
const MIGRATION_061_PATH = path.join(
  ROOT,
  'supabase',
  'migrations',
  '061_fast_mission_milestone_claims.sql'
);

function makeSampleBundle() {
  return {
    progression: {
      level: 5,
      total_xp: 600,
      xpIntoLevel: 50,
      xpForNextLevel: 200,
      xpToNextLevel: 150,
      progressPercent: 25,
      isMaxLevel: false,
    },
    dailyMissions: [
      {
        mission_key: 'daily_complete_battle_1',
        title: 'Battle Ready',
        xp_reward: 25,
        progress: 1,
        target: 1,
        is_completed: true,
        claimed_at: null,
      },
      {
        mission_key: 'daily_inspect_pokedex_5',
        title: 'Field Researcher',
        xp_reward: 30,
        progress: 5,
        target: 5,
        is_completed: true,
        claimed_at: null,
      },
      {
        mission_key: 'daily_win_battles_2',
        title: 'Double Victory',
        xp_reward: 45,
        progress: 1,
        target: 2,
        is_completed: false,
        claimed_at: null,
      },
    ],
    weeklyChallenges: [
      {
        challenge_key: 'weekly_pokeauction_3',
        title: 'Auction Syndicate',
        xp_reward: 150,
        progress: 3,
        target: 3,
        is_completed: true,
        claimed_at: null,
      },
      {
        challenge_key: 'weekly_pokedraft_5',
        title: 'Seasoned Drafter',
        xp_reward: 160,
        progress: 5,
        target: 5,
        is_completed: true,
        claimed_at: null,
      },
    ],
    milestones: [
      {
        milestone_level: 20,
        tier_key: 'legendary',
        status: 'pending',
        option_pokemon_ids: [638, 639, 640],
        selected_pokemon_id: null,
        claimed_at: null,
      },
    ],
    collection: [
      {
        pokemon_id: 25,
        display_name: 'Pikachu',
        unlock_source: 'starter',
      },
    ],
    recentLedger: [],
  };
}

describe('Instant Optimistic Claiming (Missions, Weekly, Claim All & Milestones)', () => {
  it('optimistically claims Daily Missions on Frame 1 with exact XP bump and ledger entry', () => {
    const bundle = makeSampleBundle();
    const { nextBundle, appliedKeys, xpDelta } = applyOptimisticDailyClaims(bundle, [
      'daily_complete_battle_1',
    ]);

    expect(appliedKeys).toEqual(['daily_complete_battle_1']);
    expect(xpDelta).toBe(25);
    expect(nextBundle.progression.total_xp).toBe(625);
    expect(nextBundle.dailyMissions[0].claimed_at).toBeTruthy();
    expect(nextBundle.dailyMissions[1].claimed_at).toBeNull();
    expect(nextBundle.recentLedger[0].xp_amount).toBe(25);
  });

  it('supports rapid back-to-back concurrent claims and surgically rolls back ONLY a failed item', () => {
    const base = makeSampleBundle();
    // Claim Mission A (+25) -> 625
    const afterA = applyOptimisticDailyClaims(base, ['daily_complete_battle_1'], {
      effectiveTotalXp: 625,
    }).nextBundle;
    // Immediately claim Mission B (+30) before A finishes -> 655
    const afterAB = applyOptimisticDailyClaims(afterA, ['daily_inspect_pokedex_5'], {
      effectiveTotalXp: 655,
    }).nextBundle;

    expect(afterAB.progression.total_xp).toBe(655);
    expect(afterAB.dailyMissions[0].claimed_at).toBeTruthy();
    expect(afterAB.dailyMissions[1].claimed_at).toBeTruthy();

    // Suppose Mission A fails offline while Mission B is still valid (effectiveTotalXp = 600 + 30 = 630)
    const rolledBackA = revertOptimisticMissionClaims(afterAB, {
      dailyKeys: ['daily_complete_battle_1'],
      effectiveTotalXp: 630,
    });

    expect(rolledBackA.dailyMissions[0].claimed_at).toBeNull();
    expect(rolledBackA.dailyMissions[1].claimed_at).toBeTruthy();
    expect(rolledBackA.progression.total_xp).toBe(630);
    expect(rolledBackA.recentLedger.some((l) => l.match_ref === 'daily_complete_battle_1')).toBe(false);
    expect(rolledBackA.recentLedger.some((l) => l.match_ref === 'daily_inspect_pokedex_5')).toBe(true);
  });

  it('optimistically claims ALL ready Weekly Challenges in one batch and reconciles server delta', () => {
    const base = makeSampleBundle();
    const { nextBundle, appliedKeys, xpDelta } = applyOptimisticWeeklyClaims(base, [
      'weekly_pokeauction_3',
      'weekly_pokedraft_5',
    ]);

    expect(appliedKeys).toEqual(['weekly_pokeauction_3', 'weekly_pokedraft_5']);
    expect(xpDelta).toBe(310);
    expect(nextBundle.progression.total_xp).toBe(910);
    expect(nextBundle.weeklyChallenges.every((c) => Boolean(c.claimed_at))).toBe(true);

    const reconciled = reconcileFastMissionDelta(nextBundle, {
      weeklyKeys: appliedKeys,
      effectiveTotalXp: 910,
    });
    expect(reconciled.progression.total_xp).toBe(910);
    expect(reconciled.weeklyChallenges.every((c) => Boolean(c.claimed_at))).toBe(true);
  });

  it('optimistically claims a Milestone Pokémon and cleanly rolls back ONLY on error', () => {
    const base = makeSampleBundle();
    const { nextBundle, existedInCollectionBefore } = applyOptimisticMilestoneClaim(
      base,
      20,
      638,
      {
        chosenMeta: {
          display_name: 'Cobalion',
          primary_type: 'steel',
          secondary_type: 'fighting',
          base_stat_total: 580,
          is_legendary: true,
        },
      }
    );

    expect(existedInCollectionBefore).toBe(false);
    expect(nextBundle.milestones[0].status).toBe('claimed');
    expect(nextBundle.milestones[0].selected_pokemon_id).toBe(638);
    expect(nextBundle.collection.some((c) => c.pokemon_id === 638)).toBe(true);

    // Server fast-delta reconciliation clears _optimistic flag
    const reconciled = reconcileFastMilestoneDelta(nextBundle, {
      milestoneLevel: 20,
      selectedPokemonId: 638,
      claimedAt: '2026-12-23T15:10:00.000Z',
      unlockedPokemon: { pokemon_id: 638, display_name: 'Cobalion' },
    });
    expect(reconciled.collection.find((c) => c.pokemon_id === 638)._optimistic).toBe(false);

    // Rollback restores pending milestone & removes optimistic Cobalion without touching Pikachu
    const reverted = revertOptimisticMilestoneClaim(nextBundle, 20, 638, existedInCollectionBefore);
    expect(reverted.milestones[0].status).toBe('pending');
    expect(reverted.milestones[0].selected_pokemon_id).toBeNull();
    expect(reverted.collection.map((c) => c.pokemon_id)).toEqual([25]);
  });

  it('recognizes idempotent ALREADY_CLAIMED server errors cleanly', () => {
    expect(isAlreadyClaimedError({ code: 'ALREADY_CLAIMED', message: 'Already claimed' })).toBe(true);
    expect(isAlreadyClaimedError(new Error('Milestone 20 reward has already been claimed.'))).toBe(true);
    expect(isAlreadyClaimedError(new Error('Network request failed'))).toBe(false);
  });

  it('ships Migration 061 with progression indexes, InitPlan RLS, and 4 atomic fast RPCs', () => {
    expect(fs.existsSync(MIGRATION_061_PATH)).toBe(true);
    const sql = fs.readFileSync(MIGRATION_061_PATH, 'utf8');

    expect(sql).toContain('idx_perf_trainer_daily_missions_lookup');
    expect(sql).toContain('idx_perf_trainer_weekly_challenges_lookup');
    expect(sql).toContain('idx_perf_trainer_milestone_rewards_lookup');
    expect(sql).toContain('idx_perf_trainer_xp_ledger_trainer_created');
    expect(sql).toContain('(SELECT auth.uid())');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.claim_daily_mission_fast');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.claim_weekly_challenge_fast');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.claim_all_ready_missions_fast');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.claim_milestone_fast');
    expect(sql).toContain('FOR UPDATE');
    expect(sql).toContain('AND claimed_at IS NULL');
  });

  it('wires per-item claimingIds lock, sfx-reward-coins, fastCache, CLAIM ALL, and Retry toasts', () => {
    const hookSrc = fs.readFileSync(path.join(ROOT, 'src', 'hooks', 'useProgression.jsx'), 'utf8');
    expect(hookSrc).toContain('claimingIdsRef');
    expect(hookSrc).toContain('isClaimingKey');
    expect(hookSrc).toContain('claimAllReadyMissions');
    expect(hookSrc).toContain("playSfx('sfx-reward-coins')");
    expect(hookSrc).toContain('PROFILE_CACHE_KEY');
    expect(hookSrc).toContain("console.error('[Claim]'");
    expect(hookSrc).toContain('scheduleBackgroundProgressionSync');

    const hubSrc = fs.readFileSync(
      path.join(ROOT, 'src', 'components', 'progression', 'TrainerProgressionHub.jsx'),
      'utf8'
    );
    expect(hubSrc).toContain('claim-all-daily-btn');
    expect(hubSrc).toContain('claim-all-weekly-btn');
    expect(hubSrc).toContain('min-h-[44px]');
    expect(hubSrc).toContain('isClaimingKey?.(`daily:');
    expect(hubSrc).toContain('isClaimingKey?.(`weekly:');

    const toastSrc = fs.readFileSync(
      path.join(ROOT, 'src', 'components', 'progression', 'ProgressionToastHost.jsx'),
      'utf8'
    );
    expect(toastSrc).toContain('toast.actionLabel');
    expect(toastSrc).toContain('toast.onAction');
  });
});
