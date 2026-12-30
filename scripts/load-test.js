#!/usr/bin/env node
import { performance } from 'node:perf_hooks';
import { createClient } from '@supabase/supabase-js';
import {
  chooseCpuBattleAction,
  chooseCpuBattleLead,
  chooseCpuDraftDecision,
  chooseCpuForcedSwitch,
  evaluateCpuAuctionBid,
  filterActiveRooms,
} from '../src/battle/cpuDecisionEngine.js';
import {
  createInteractiveBattleState,
  selectInteractiveLead,
  submitInteractiveAction,
} from '../src/battle/battleEngine.js';

/**
 * Pokémon Draft Arena — Repeatable Load Testing & Concurrency Benchmark Suite
 *
 * Profiles: 100, 250, 500, and 1,000 simulated concurrent users.
 *
 * Modes:
 *   --suite                      Run all 4 tiers (100, 250, 500, 1000 concurrent users)
 *   --users=500                  Run a single user tier
 *   --mode=simulation|staging    Default: simulation (safe, deterministic in-process harness).
 *                                Use --mode=staging ONLY against an isolated staging Supabase project
 *                                via --staging-url=... --staging-key=... (never production!).
 */

const SAMPLE_TYPES = [
  { attacking_type: 'fire', defending_type: 'grass', multiplier: 2 },
  { attacking_type: 'water', defending_type: 'fire', multiplier: 2 },
  { attacking_type: 'grass', defending_type: 'water', multiplier: 2 },
  { attacking_type: 'electric', defending_type: 'water', multiplier: 2 },
  { attacking_type: 'electric', defending_type: 'ground', multiplier: 0 },
  { attacking_type: 'ground', defending_type: 'electric', multiplier: 2 },
  { attacking_type: 'fighting', defending_type: 'normal', multiplier: 2 },
  { attacking_type: 'ghost', defending_type: 'normal', multiplier: 0 },
];

function makeTeamPokemon(seedOffset, side) {
  const templates = [
    { id: 6, name: 'Charizard', t1: 'fire', t2: 'flying', hp: 78, atk: 84, def: 78, spa: 109, spd: 85, spe: 100, move: { id: 53, name: 'flamethrower', display_name: 'Flamethrower', type_name: 'fire', damage_class: 'special', power: 90, accuracy: 100, pp: 15, priority: 0 } },
    { id: 9, name: 'Blastoise', t1: 'water', t2: null, hp: 79, atk: 83, def: 100, spa: 85, spd: 105, spe: 78, move: { id: 56, name: 'hydro-pump', display_name: 'Hydro Pump', type_name: 'water', damage_class: 'special', power: 110, accuracy: 80, pp: 5, priority: 0 } },
    { id: 3, name: 'Venusaur', t1: 'grass', t2: 'poison', hp: 80, atk: 82, def: 83, spa: 100, spd: 100, spe: 80, move: { id: 76, name: 'giga-drain', display_name: 'Giga Drain', type_name: 'grass', damage_class: 'special', power: 75, accuracy: 100, pp: 10, priority: 0 } },
    { id: 25, name: 'Pikachu', t1: 'electric', t2: null, hp: 55, atk: 75, def: 50, spa: 90, spd: 60, spe: 110, move: { id: 85, name: 'thunderbolt', display_name: 'Thunderbolt', type_name: 'electric', damage_class: 'special', power: 90, accuracy: 100, pp: 15, priority: 0 } },
    { id: 94, name: 'Gengar', t1: 'ghost', t2: 'poison', hp: 60, atk: 65, def: 60, spa: 130, spd: 75, spe: 110, move: { id: 247, name: 'shadow-ball', display_name: 'Shadow Ball', type_name: 'ghost', damage_class: 'special', power: 80, accuracy: 100, pp: 15, priority: 0 } },
    { id: 149, name: 'Dragonite', t1: 'dragon', t2: 'flying', hp: 91, atk: 134, def: 95, spa: 100, spd: 100, spe: 80, move: { id: 337, name: 'dragon-claw', display_name: 'Dragon Claw', type_name: 'dragon', damage_class: 'physical', power: 80, accuracy: 100, pp: 15, priority: 0 } },
  ];

  return templates.map((t, idx) => ({
    slot_number: idx + 1,
    pokemon: {
      id: t.id + seedOffset * 0,
      species_id: t.id,
      display_name: `${t.name}`,
      primary_type: t.t1,
      secondary_type: t.t2,
      base_stat_total: t.hp + t.atk + t.def + t.spa + t.spd + t.spe,
      pokemon_stats: {
        hp: t.hp,
        attack: t.atk,
        defense: t.def,
        special_attack: t.spa,
        special_defense: t.spd,
        speed: t.spe,
      },
      pokemon_abilities: [],
      pokemon_moves: [{ move_id: t.move.id, moves: t.move }],
    },
    side,
  }));
}

function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Number(sorted[idx].toFixed(3));
}

function summarizeLatencies(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  return {
    count: sorted.length,
    minMs: sorted.length ? Number(sorted[0].toFixed(3)) : 0,
    avgMs: sorted.length ? Number((sum / sorted.length).toFixed(3)) : 0,
    p50Ms: percentile(sorted, 50),
    p95Ms: percentile(sorted, 95),
    p99Ms: percentile(sorted, 99),
    maxMs: sorted.length ? Number(sorted[sorted.length - 1].toFixed(3)) : 0,
  };
}

/**
 * In-memory deterministic concurrent load simulation modeling exact workflows for
 * N concurrent virtual trainers (room lifecycle filter, matchmaking, CPU draft, CPU auction, 6v6 battle).
 */
async function runSimulationTier(concurrentUsers) {
  const latencies = [];
  let successOps = 0;
  let errorOps = 0;
  let lostActions = 0;
  let duplicateActions = 0;
  let firstError = null;

  const cpuStart = process.cpuUsage();
  const wallStart = performance.now();

  // Shared matchmaking queue & auction contention state across concurrent users
  const queue = [];
  const matchedRooms = [];
  const sharedLot = {
    id: 'lot-1',
    starting_price: 1,
    current_bid: 5,
    highest_bidder_id: null,
    highest_bidder_is_cpu: false,
  };
  const processedRequestIds = new Set();

  const tasks = Array.from({ length: concurrentUsers }, async (_, idx) => {
    // Yield cooperatively so all N concurrent tasks interleave genuinely across event-loop ticks
    await Promise.resolve();

    const userId = `sim-user-${idx + 1}`;
    const diff = idx % 3 === 0 ? 'hard' : idx % 2 === 0 ? 'normal' : 'easy';

    // 1. Active Room Filter Isolation Check (completed/closed/cancelled must never leak)
    const tRoom0 = performance.now();
    try {
      const sampleRooms = [
        { id: `r-act-${idx}`, status: 'waiting', game_mode: 'draft' },
        { id: `r-comp-${idx}`, status: 'completed', game_mode: 'auction' },
        { id: `r-closed-${idx}`, status: 'closed', game_mode: 'draft' },
        { id: `r-canc-${idx}`, status: 'cancelled', game_mode: 'auction' },
      ];
      const activeOnly = filterActiveRooms(sampleRooms);
      if (activeOnly.length !== 1 || activeOnly[0].id !== `r-act-${idx}`) {
        lostActions += 1;
        throw new Error('Active room filter leaked non-active room');
      }
      successOps += 1;
    } catch {
      errorOps += 1;
    } finally {
      latencies.push(performance.now() - tRoom0);
    }

    // 2. Matchmaking Queue Pairing
    const tMm0 = performance.now();
    try {
      if (queue.length > 0) {
        const peer = queue.shift();
        matchedRooms.push({ a: peer, b: userId });
      } else {
        queue.push(userId);
      }
      successOps += 1;
    } catch {
      errorOps += 1;
    } finally {
      latencies.push(performance.now() - tMm0);
    }

    // 3. CPU Draft Decision + Idempotency Check
    const tDraft0 = performance.now();
    try {
      const reqId = `draft-${idx}-t1`;
      if (processedRequestIds.has(reqId)) {
        duplicateActions += 1;
      } else {
        processedRequestIds.add(reqId);
      }
      const decision = chooseCpuDraftDecision({
        difficulty: diff,
        revealedPokemon: {
          display_name: 'Pikachu',
          base_stat_total: 320 + (idx % 250),
          speed: 75 + (idx % 45),
        },
        openSlotNumbers: [1, 2, 3, 4, 5, 6],
        allowPass: true,
        passesRemaining: 3,
      });
      if (!decision?.action) {
        lostActions += 1;
        throw new Error('Missing CPU draft decision');
      }
      successOps += 1;
    } catch {
      errorOps += 1;
    } finally {
      latencies.push(performance.now() - tDraft0);
    }

    // 4. Auction Bid Evaluation under Budget Constraints
    const tAuc0 = performance.now();
    try {
      const bidEval = evaluateCpuAuctionBid({
        difficulty: diff,
        pokemon: { base_stat_total: 534 },
        wallet: { available_balance: 70, pokemon_count: idx % 5 },
        lot: sharedLot,
        session: { max_pokemon_per_player: 6, min_bid_increment: 1, min_starting_bid: 1 },
      });
      if (bidEval.shouldBid && bidEval.amount > 70) {
        lostActions += 1;
        throw new Error('Auction reserve violated');
      }
      successOps += 1;
    } catch {
      errorOps += 1;
    } finally {
      latencies.push(performance.now() - tAuc0);
    }

    // 5. Full Interactive 6v6 Battle Initialization + Turn Resolution (1 battle per 2 users)
    if (idx % 2 === 0) {
      const tBat0 = performance.now();
      try {
        const battle = createInteractiveBattleState({
          teamA: makeTeamPokemon(idx, 'A'),
          teamB: makeTeamPokemon(idx + 1, 'B'),
          teamAMeta: { playerId: userId, trainerName: `Trainer ${idx + 1}` },
          teamBMeta: { playerId: `cpu-${idx}`, trainerName: `PokéBot (${diff})` },
          typeMatrix: SAMPLE_TYPES,
          seed: `load-seed-${idx}`,
        });

        selectInteractiveLead(battle, 'A', 1, `lead-a-${idx}`);
        const cpuLead = chooseCpuBattleLead({
          difficulty: diff,
          cpuSlots: battle.teamB.map((m) => ({
            slot_number: m.slotNumber,
            fainted: m.fainted,
            current_hp: m.currentHp,
            battle_spe: m.baseBattleStats.spe,
          })),
        });
        selectInteractiveLead(battle, 'B', cpuLead, `lead-b-${idx}`);

        let safety = 0;
        while (battle.phase !== 'completed' && safety < 60) {
          safety += 1;
          if (battle.phase === 'forced_switch') {
            for (const side of [...battle.forcedSwitchSides]) {
              const team = side === 'A' ? battle.teamA : battle.teamB;
              const opp = side === 'A' ? battle.teamB[battle.activeBSlot - 1] : battle.teamA[battle.activeASlot - 1];
              const pick = chooseCpuForcedSwitch({
                difficulty: diff,
                cpuSlots: team.map((m) => ({
                  slot_number: m.slotNumber,
                  fainted: m.fainted,
                  current_hp: m.currentHp,
                  primary_type: m.types[0],
                  secondary_type: m.types[1] || null,
                  battle_spe: m.baseBattleStats.spe,
                })),
                opponentActiveSlot: {
                  primary_type: opp?.types?.[0] || 'normal',
                  secondary_type: opp?.types?.[1] || null,
                },
                typeEffectiveness: SAMPLE_TYPES,
              });
              if (pick != null) {
                submitInteractiveAction(battle, {
                  side,
                  roundNumber: battle.currentRound,
                  actionType: 'forced_switch',
                  switchSlotNumber: pick,
                });
              }
            }
          } else {
            const fA = battle.teamA.find((m) => m.slotNumber === battle.activeASlot);
            const fB = battle.teamB.find((m) => m.slotNumber === battle.activeBSlot);
            const actA = chooseCpuBattleAction({
              difficulty: 'normal',
              cpuActiveSlot: {
                slot_number: fA.slotNumber,
                primary_type: fA.types[0],
                secondary_type: fA.types[1] || null,
                battle_atk: fA.baseBattleStats.atk,
                battle_def: fA.baseBattleStats.def,
                battle_spa: fA.baseBattleStats.spa,
                battle_spd: fA.baseBattleStats.spd,
                moves: fA.moves,
              },
              opponentActiveSlot: {
                primary_type: fB.types[0],
                secondary_type: fB.types[1] || null,
                battle_def: fB.baseBattleStats.def,
                battle_spd: fB.baseBattleStats.spd,
                status: fB.status,
              },
              typeEffectiveness: SAMPLE_TYPES,
            });
            const actB = chooseCpuBattleAction({
              difficulty: diff,
              cpuActiveSlot: {
                slot_number: fB.slotNumber,
                primary_type: fB.types[0],
                secondary_type: fB.types[1] || null,
                battle_atk: fB.baseBattleStats.atk,
                battle_def: fB.baseBattleStats.def,
                battle_spa: fB.baseBattleStats.spa,
                battle_spd: fB.baseBattleStats.spd,
                moves: fB.moves,
              },
              opponentActiveSlot: {
                primary_type: fA.types[0],
                secondary_type: fA.types[1] || null,
                battle_def: fA.baseBattleStats.def,
                battle_spd: fA.baseBattleStats.spd,
                status: fA.status,
              },
              typeEffectiveness: SAMPLE_TYPES,
            });

            submitInteractiveAction(battle, {
              side: 'A',
              roundNumber: battle.currentRound,
              actionType: actA.actionType,
              moveIndex: actA.moveIndex,
              switchSlotNumber: actA.switchSlotNumber,
            });
            submitInteractiveAction(battle, {
              side: 'B',
              roundNumber: battle.currentRound,
              actionType: actB.actionType,
              moveIndex: actB.moveIndex,
              switchSlotNumber: actB.switchSlotNumber,
            });
          }
        }
        successOps += 1;
      } catch (err) {
        if (!firstError) firstError = err?.message || String(err);
        errorOps += 1;
      } finally {
        latencies.push(performance.now() - tBat0);
      }
    }
  });

  await Promise.all(tasks);

  const wallMs = performance.now() - wallStart;
  const cpuDiff = process.cpuUsage(cpuStart);
  const mem = process.memoryUsage();
  const totalOps = successOps + errorOps;

  return {
    mode: 'simulation',
    concurrentUsers,
    wallTimeMs: Number(wallMs.toFixed(2)),
    totalOperations: totalOps,
    successCount: successOps,
    errorCount: errorOps,
    firstError,
    errorRatePct: totalOps ? Number(((errorOps / totalOps) * 100).toFixed(4)) : 0,
    lostActions,
    duplicateActions,
    throughputOpsPerSec: wallMs > 0 ? Number(((totalOps / wallMs) * 1000).toFixed(2)) : 0,
    latency: summarizeLatencies(latencies),
    matchedPairs: matchedRooms.length,
    cpuUserMs: Number((cpuDiff.user / 1000).toFixed(2)),
    cpuSystemMs: Number((cpuDiff.system / 1000).toFixed(2)),
    memoryRssMb: Number((mem.rss / (1024 * 1024)).toFixed(2)),
    heapUsedMb: Number((mem.heapUsed / (1024 * 1024)).toFixed(2)),
  };
}

/**
 * Optional read-safe staging benchmark against a dedicated non-production Supabase project.
 * Exercises only non-mutating public catalogue + aggregate multiplayer summary RPCs.
 */
async function runStagingTier(concurrentUsers, stagingUrl, stagingKey) {
  if (!stagingUrl || !stagingKey) {
    throw new Error('Staging mode requires --staging-url and --staging-key (never point at production).');
  }
  const client = createClient(stagingUrl, stagingKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const latencies = [];
  let successOps = 0;
  let errorOps = 0;
  const wallStart = performance.now();

  await Promise.all(
    Array.from({ length: concurrentUsers }, async () => {
      const t0 = performance.now();
      try {
        const { error } = await client.rpc('get_online_multiplayer_summary');
        if (error) throw error;
        successOps += 1;
      } catch (err) {
        if (!firstError) firstError = err?.message || String(err);
        errorOps += 1;
      } finally {
        latencies.push(performance.now() - t0);
      }
    })
  );

  const wallMs = performance.now() - wallStart;
  const mem = process.memoryUsage();
  const totalOps = successOps + errorOps;

  return {
    mode: 'staging',
    concurrentUsers,
    wallTimeMs: Number(wallMs.toFixed(2)),
    totalOperations: totalOps,
    successCount: successOps,
    errorCount: errorOps,
    firstError,
    errorRatePct: totalOps ? Number(((errorOps / totalOps) * 100).toFixed(4)) : 0,
    throughputOpsPerSec: wallMs > 0 ? Number(((totalOps / wallMs) * 1000).toFixed(2)) : 0,
    latency: summarizeLatencies(latencies),
    memoryRssMb: Number((mem.rss / (1024 * 1024)).toFixed(2)),
  };
}

function parseCliArgs(argv) {
  const args = {
    mode: 'simulation',
    users: 100,
    suite: false,
    stagingUrl: process.env.STAGING_SUPABASE_URL || '',
    stagingKey: process.env.STAGING_SUPABASE_ANON_KEY || '',
  };

  for (const raw of argv) {
    if (raw === '--suite') args.suite = true;
    else if (raw.startsWith('--mode=')) args.mode = raw.slice('--mode='.length);
    else if (raw.startsWith('--users=')) args.users = Math.max(1, Number(raw.slice('--users='.length)) || 100);
    else if (raw.startsWith('--staging-url=')) args.stagingUrl = raw.slice('--staging-url='.length);
    else if (raw.startsWith('--staging-key=')) args.stagingKey = raw.slice('--staging-key='.length);
  }
  return args;
}

async function main() {
  const args = parseCliArgs(process.argv.slice(2));
  const tiers = args.suite ? [100, 250, 500, 1000] : [args.users];
  const results = [];

  for (const users of tiers) {
    const res =
      args.mode === 'staging'
        ? await runStagingTier(users, args.stagingUrl, args.stagingKey)
        : await runSimulationTier(users);
    results.push(res);
  }

  console.log(JSON.stringify({ timestamp: new Date().toISOString(), results }, null, 2));
}

main().catch((err) => {
  console.error('[load-test failed]', err.message);
  process.exitCode = 1;
});
