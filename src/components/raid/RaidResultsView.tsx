import React, { useEffect, useMemo, useRef } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Coins,
  Copy,
  Crown,
  Flame,
  HeartPulse,
  Lock,
  RotateCcw,
  Shield,
  ShieldOff,
  Sparkles,
  Swords,
  Trophy,
  Wind,
} from 'lucide-react';
import AudioControls from '../AudioControls.tsx';
import RaidBackdrop from './RaidBackdrop.tsx';
import { playSfx } from '../../lib/audioEngine.ts';
import { getRaidBoss, getRaidScalingForMode } from '../../data/raidBosses.ts';
import type {
  RaidParticipantRecord,
  RaidRoomRecord,
} from '../../services/raidService.ts';

interface RaidResultsViewProps {
  room: RaidRoomRecord;
  participants: RaidParticipantRecord[];
  currentUserId: string;
  outcome: 'victory' | 'defeat';
  bossRemainingHp?: number;
  bossMaxHp?: number;
  defeatReason?: string;
  onViewSquad: () => void;
  onViewProfile?: () => void;
  onRematch: () => void;
  onChangeBoss?: () => void;
  onCopyCode: () => void;
  onHome: () => void;
}

export default function RaidResultsView({
  room,
  participants,
  currentUserId,
  outcome,
  bossRemainingHp,
  bossMaxHp,
  defeatReason,
  onViewSquad,
  onViewProfile,
  onRematch,
  onChangeBoss,
  onCopyCode,
  onHome,
}: RaidResultsViewProps) {
  const boss = useMemo(() => getRaidBoss(room.boss_id), [room.boss_id]);
  const scaling = useMemo(
    () =>
      getRaidScalingForMode(
        room.party_size || participants.length || 2,
        boss.baseTier,
        room.scale_mode || 'auto'
      ),
    [room.party_size, participants.length, boss.baseTier, room.scale_mode]
  );

  const myRow = useMemo(
    () => participants.find((p) => String(p.user_id) === String(currentUserId)) || null,
    [participants, currentUserId]
  );

  const rewardPlayedRef = useRef(false);
  useEffect(() => {
    if (outcome === 'victory' && !rewardPlayedRef.current) {
      rewardPlayedRef.current = true;
      playSfx('sfx-reward-coins');
    }
  }, [outcome]);

  const sortedBoard = useMemo(
    () => [...participants].sort((a, b) => Number(b.damage_dealt || 0) - Number(a.damage_dealt || 0)),
    [participants]
  );

  const topStrikerId = sortedBoard[0]?.user_id || null;
  const shieldBreakerId = useMemo(() => {
    const best = [...participants].sort(
      (a, b) => Number(b.shield_damage || 0) - Number(a.shield_damage || 0)
    )[0];
    return best && Number(best.shield_damage || 0) > 0 ? best.user_id : null;
  }, [participants]);
  const teamMedicId = useMemo(() => {
    const best = [...participants].sort(
      (a, b) => Number(b.team_revives || 0) - Number(a.team_revives || 0)
    )[0];
    return best && Number(best.team_revives || 0) > 0 ? best.user_id : null;
  }, [participants]);
  const aceDodgerId = useMemo(() => {
    const best = [...participants].sort((a, b) => Number(b.perfect_dodges || 0) - Number(a.perfect_dodges || 0))[0];
    return best && Number(best.perfect_dodges || 0) > 0 ? best.user_id : null;
  }, [participants]);
  const guardianId = useMemo(() => {
    const zeroFaints = participants.find((p) => Number(p.fainted_count || 0) === 0);
    return zeroFaints?.user_id || null;
  }, [participants]);
  const syncLeadId = useMemo(() => {
    const best = [...participants].sort(
      (a, b) => Number(b.sync_bursts_triggered || 0) - Number(a.sync_bursts_triggered || 0)
    )[0];
    return best && Number(best.sync_bursts_triggered || 0) > 0 ? best.user_id : null;
  }, [participants]);

  const isVictory = outcome === 'victory';
  const isShinyCatch = Boolean(myRow?.reward_is_shiny);
  const rewardCp = Number(room.reward_cp || scaling.rewardCp);
  const rewardLevel = Number(room.reward_level || scaling.rewardLevel);
  const allHumanBonus =
    !room.ai_fill_enabled || !Array.isArray(room.ai_slots_json) || room.ai_slots_json.length === 0;
  const clearTimeLabel = useMemo(() => {
    if (!room.clear_duration_ms) return null;
    const totalSec = Math.max(1, Math.round(room.clear_duration_ms / 1000));
    return `${Math.floor(totalSec / 60)}:${String(totalSec % 60).padStart(2, '0')}`;
  }, [room.clear_duration_ms]);

  const safeBossMax = Math.max(1, Number(bossMaxHp || room.boss_max_hp || scaling.bossMaxHp));
  const safeBossRem = Math.max(
    0,
    Math.min(safeBossMax, Number(bossRemainingHp ?? room.boss_current_hp ?? Math.round(safeBossMax * 0.28)))
  );
  const bossRemPct = Math.round((safeBossRem / safeBossMax) * 100);

  return (
    <main className="relative isolate min-h-dvh w-full overflow-x-clip bg-[#070b14] px-3 sm:px-6 pt-3 pb-[calc(5.5rem+env(safe-area-inset-bottom))] sm:py-8">
      <RaidBackdrop />
      <div className="relative z-20 max-w-5xl mx-auto space-y-5">
        {/* Top Bar with inline AudioControls */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onHome}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#0d1422]/75 backdrop-blur-md border border-white/15 hover:border-cyan-400/50 text-xs font-bold text-slate-100 inline-flex items-center gap-2 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 text-cyan-300" />
            Exit to Hub
          </button>

          <div className="hidden md:block">
            <AudioControls variant="compact" />
          </div>
        </div>

        {/* Hero Victory (Auto-Grant + Shrink) OR Defeat (No Boss Reward + Consolation) Card */}
        <section
          className={`rounded-3xl p-[1px] shadow-[0_20px_60px_rgba(0,0,0,0.6)] ${
            isVictory
              ? 'bg-gradient-to-br from-cyan-400/65 via-emerald-300/35 to-amber-400/65'
              : 'bg-gradient-to-br from-rose-500/65 via-amber-500/35 to-rose-900/60'
          }`}
        >
          <div className="rounded-[calc(1.5rem-1px)] bg-[#0b1326]/88 backdrop-blur-xl p-3.5 sm:p-8 space-y-4 sm:space-y-6">
            {isVictory ? (
              <div className="flex flex-col items-center text-center space-y-5">
                <div className="space-y-1">
                  <div className="font-display text-2xl sm:text-5xl font-black tracking-wide text-amber-300 drop-shadow-[0_0_24px_rgba(250,204,21,0.45)]">
                    VICTORY!
                  </div>
                  <div className="text-xs sm:text-sm font-black uppercase tracking-[0.28em] text-cyan-200">
                    RAID BOSS DEFEATED
                  </div>
                </div>

                {/* Shrunk Boss on Glowing Pedestal */}
                <div className="relative flex flex-col items-center justify-center py-2">
                  <div
                    aria-hidden="true"
                    className={`pointer-events-none absolute -inset-4 rounded-full blur-2xl opacity-60 ${
                      isShinyCatch
                        ? 'bg-gradient-to-r from-amber-400/45 via-yellow-300/35 to-fuchsia-400/40'
                        : 'bg-gradient-to-r from-cyan-400/35 via-amber-300/35 to-emerald-400/30'
                    }`}
                  />
                  {isShinyCatch && (
                    <span className="relative z-20 mb-1 px-2.5 py-0.5 rounded-full bg-amber-300 text-slate-950 font-black text-[10px] uppercase tracking-wider inline-flex items-center gap-1 shadow-lg">
                      <Sparkles className="w-3 h-3" /> SHINY!
                    </span>
                  )}
                  <img
                    src={isShinyCatch ? boss.shinyArtworkUrl : boss.artworkUrl}
                    alt={boss.displayName}
                    className="relative z-10 w-24 h-24 sm:w-44 sm:h-44 object-contain drop-shadow-[0_14px_26px_rgba(0,0,0,0.75)]"
                  />
                  <div className="relative z-0 -mt-3 w-44 h-6 rounded-[100%] bg-gradient-to-r from-cyan-400/30 via-amber-300/60 to-cyan-400/30 border border-amber-300/70 shadow-[0_0_28px_rgba(250,204,21,0.45)]" />
                </div>

                {/* Normalized CP + Species / Types */}
                <div className="flex flex-wrap items-center justify-center gap-4">
                  <span className="font-mono-num text-3xl sm:text-4xl font-black text-amber-300 drop-shadow-[0_0_14px_rgba(250,204,21,0.35)]">
                    {rewardCp.toLocaleString()} CP
                  </span>
                  <div className="text-left border-l border-white/15 pl-4">
                    <div className="font-display text-lg sm:text-xl font-black text-white">
                      {boss.displayName}
                    </div>
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-300">
                      {boss.types.join(' / ')} • Lv. {rewardLevel}
                    </div>
                  </div>
                </div>

                {/* Auto-Grant Confirmation Pill (No Catch Mini-Game) */}
                <div className="space-y-1.5">
                  <span className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-emerald-500/20 border border-emerald-400/70 text-emerald-200 font-black text-xs uppercase tracking-wider shadow-[0_0_20px_rgba(16,185,129,0.28)]">
                    <CheckCircle2 className="w-4 h-4 text-emerald-300" />
                    {room.isPractice
                      ? 'PRACTICE CLEAR • ADDED TO MY POKÉMON (PRACTICE)'
                      : 'AUTOMATICALLY ADDED TO MY POKÉMON'}
                  </span>
                  <p className="text-xs text-slate-300">
                    Raid rewards processed. Shrunk to standard scale and added directly to storage.
                  </p>
                </div>

                {/* Reward Strip */}
                <div className="w-full max-w-2xl rounded-2xl bg-[#070b14]/75 border border-white/12 p-3.5 grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
                  <div className="rounded-xl bg-white/5 p-2">
                    <div className="font-mono-num text-sm font-black text-amber-300">
                      +{scaling.coinsReward.toLocaleString()}
                    </div>
                    <div className="text-[10px] font-bold text-slate-300">PokéCoins</div>
                  </div>
                  <div className="rounded-xl bg-white/5 p-2">
                    <div className="font-mono-num text-sm font-black text-cyan-300">
                      +{scaling.xpReward} XP
                    </div>
                    <div className="text-[10px] font-bold text-slate-300">Trainer XP</div>
                  </div>
                  <div className="rounded-xl bg-white/5 p-2">
                    <div className="font-mono-num text-sm font-black text-fuchsia-300">3×</div>
                    <div className="text-[10px] font-bold text-slate-300">Rare Candy</div>
                  </div>
                  <div className="rounded-xl bg-white/5 p-2">
                    <div className="font-mono-num text-sm font-black text-amber-200">1×</div>
                    <div className="text-[10px] font-bold text-slate-300">Golden Razz</div>
                  </div>
                </div>

                {/* Bonus Pills */}
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <span className="px-2.5 py-1 rounded-xl bg-amber-400/15 border border-amber-300/45 text-[10px] font-mono-num font-black text-amber-200">
                    {scaling.tierLabel}
                  </span>
                  {room.is_daily_featured && !room.isPractice && (
                    <span className="px-2.5 py-1 rounded-xl bg-amber-400/20 border border-amber-300/60 text-[10px] font-black uppercase text-amber-200">
                      Daily Featured +25%
                    </span>
                  )}
                  {allHumanBonus && !room.isPractice && (
                    <span className="px-2.5 py-1 rounded-xl bg-cyan-500/20 border border-cyan-300/60 text-[10px] font-black uppercase text-cyan-200">
                      All-Human Co-op +25%
                    </span>
                  )}
                  {clearTimeLabel && (
                    <span className="px-2.5 py-1 rounded-xl bg-slate-900/80 border border-white/15 font-mono-num text-[10px] font-bold text-slate-200">
                      Time: {clearTimeLabel}
                    </span>
                  )}
                </div>

                {/* 3 Primary CTAs */}
                <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={onViewSquad}
                    className="min-h-[44px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-400 via-teal-300 to-cyan-300 hover:brightness-110 text-slate-950 font-black text-xs uppercase tracking-wider shadow-[0_0_22px_rgba(45,212,191,0.35)] cursor-pointer"
                  >
                    Send to Squad
                  </button>
                  <button
                    type="button"
                    onClick={onRematch}
                    className="min-h-[44px] px-5 py-2.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-cyan-400/55 text-cyan-100 font-black text-xs uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" /> Replay Raid
                  </button>
                  <button
                    type="button"
                    onClick={onHome}
                    className="min-h-[44px] px-5 py-2.5 rounded-xl bg-slate-900/85 hover:bg-slate-800 border border-amber-300/45 text-amber-100 font-black text-xs uppercase tracking-wider cursor-pointer"
                  >
                    Exit to Hub
                  </button>
                  {onChangeBoss && (
                    <button
                      type="button"
                      onClick={onChangeBoss}
                      className="min-h-[44px] px-4 py-2.5 rounded-xl bg-amber-400/15 hover:bg-amber-400/25 border border-amber-300/50 text-amber-200 font-black text-xs uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Flame className="w-3.5 h-3.5" /> Change Boss
                    </button>
                  )}
                  {!room.isPractice && onViewProfile && (
                    <button
                      type="button"
                      onClick={onViewProfile}
                      className="min-h-[44px] px-4 py-2.5 rounded-xl bg-fuchsia-500/18 hover:bg-fuchsia-500/28 border border-fuchsia-400/50 text-fuchsia-100 font-black text-xs uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Trophy className="w-3.5 h-3.5 text-amber-300" /> Trophy Case
                    </button>
                  )}
                </div>
              </div>
            ) : (
              /* STATE 3 — DEFEAT PANEL (No Boss Grant + Consolation Rewards) */
              <div className="flex flex-col items-center text-center space-y-5">
                <div className="space-y-1">
                  <div className="font-display text-2xl sm:text-5xl font-black tracking-wide text-rose-400 inline-flex items-center gap-2 sm:gap-3 drop-shadow-[0_0_24px_rgba(244,63,94,0.45)]">
                    <ShieldOff className="w-8 h-8 sm:w-10 sm:h-10 text-rose-400" />
                    DEFEAT
                  </div>
                  <div className="text-xs sm:text-sm font-black uppercase tracking-[0.22em] text-amber-300">
                    {defeatReason || 'RAID TIME EXPIRED / SQUAD FAINTED'}
                  </div>
                </div>

                {/* Boss Remaining HP Card */}
                <div className="w-full max-w-md rounded-2xl bg-rose-950/35 border border-rose-400/40 p-4 space-y-2">
                  <div className="flex items-center justify-between text-xs sm:text-sm font-black">
                    <span className="font-mono-num text-white">
                      {safeBossRem.toLocaleString()} / {safeBossMax.toLocaleString()}
                    </span>
                    <span className="text-[11px] uppercase tracking-wider text-rose-200">
                      HP REMAINING ({bossRemPct}%)
                    </span>
                  </div>
                  <div className="h-2.5 rounded-full bg-[#070b14] border border-white/10 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-rose-500 to-amber-400"
                      style={{ width: `${bossRemPct}%` }}
                    />
                  </div>
                </div>

                {/* Muted Lock Pill: NO BOSS REWARD GRANTED */}
                <div className="space-y-1.5">
                  <span className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-rose-500/15 border border-rose-400/45 text-rose-200 font-black text-xs uppercase tracking-wider">
                    <Lock className="w-3.5 h-3.5" />
                    NO BOSS REWARD GRANTED
                  </span>
                  <p className="text-xs text-slate-300 max-w-md">
                    The raid boss was not defeated. Practice and upgrade your squad before attempting again.
                  </p>
                </div>

                {/* Consolation Rewards Card */}
                <div className="w-full max-w-md rounded-2xl bg-[#070b14]/75 border border-white/12 p-3.5 space-y-2">
                  <div className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                    CONSOLATION REWARDS
                  </div>
                  <div className="flex items-center justify-center gap-6 font-mono-num text-sm font-black">
                    <span className="text-amber-300 inline-flex items-center gap-1.5">
                      <Coins className="w-4 h-4" /> +150 PokéCoins
                    </span>
                    <span className="text-cyan-300">+75 Trainer XP</span>
                  </div>
                </div>

                {/* 3 Defeat CTAs */}
                <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={onRematch}
                    className="min-h-[44px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-rose-600 to-rose-500 hover:brightness-110 text-white font-black text-xs uppercase tracking-wider inline-flex items-center gap-1.5 shadow-[0_0_20px_rgba(244,63,94,0.35)] cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" /> Retry Raid
                  </button>
                  <button
                    type="button"
                    onClick={onViewSquad}
                    className="min-h-[44px] px-5 py-2.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-amber-300/60 text-amber-100 font-black text-xs uppercase tracking-wider cursor-pointer"
                  >
                    Edit Squad
                  </button>
                  <button
                    type="button"
                    onClick={onHome}
                    className="min-h-[44px] px-5 py-2.5 rounded-xl bg-slate-900/85 hover:bg-slate-800 border border-white/20 text-slate-200 font-black text-xs uppercase tracking-wider cursor-pointer"
                  >
                    Exit to Hub
                  </button>
                </div>
              </div>
            )}

            {/* Co-op Contribution Scoreboard */}
            <div className="border-t border-white/12 pt-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-base font-black text-white uppercase tracking-wider flex items-center gap-2">
                  <Trophy className="w-4 h-4 text-amber-300" />
                  Co-op Contribution Scoreboard ({sortedBoard.length} Trainers)
                </h2>
                {!room.isPractice && (
                  <button
                    type="button"
                    onClick={onCopyCode}
                    className="min-h-[36px] px-3 py-1 rounded-xl bg-slate-900/85 border border-white/15 text-slate-200 font-bold text-[11px] uppercase inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" /> Code: {room.room_code}
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {sortedBoard.map((p) => {
                  const medals: string[] = [];
                  if (p.user_id === topStrikerId && Number(p.damage_dealt || 0) > 0) medals.push('TOP STRIKER');
                  if (p.user_id === shieldBreakerId) medals.push('SHIELD BREAKER');
                  if (p.user_id === teamMedicId) medals.push('TEAM MEDIC');
                  if (p.user_id === syncLeadId) medals.push('SYNC LEAD');
                  if (p.user_id === aceDodgerId) medals.push('ACE DODGER');
                  if (isVictory && room.winner_user_id && p.user_id === room.winner_user_id) medals.push('FINAL BLOW');
                  if (p.user_id === guardianId) medals.push('GUARDIAN');

                  const lead = p.squad_json?.[0];
                  return (
                    <div
                      key={p.user_id}
                      className={`rounded-2xl border p-3.5 flex items-center justify-between gap-3 ${
                        String(p.user_id) === String(currentUserId)
                          ? 'bg-cyan-500/12 border-cyan-400/50'
                          : 'bg-[#070b14]/70 border-white/12'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {lead?.artworkUrl && (
                          <img src={lead.artworkUrl} alt={p.display_name} className="w-10 h-10 object-contain shrink-0" />
                        )}
                        <div className="min-w-0">
                          <div className="font-bold text-sm text-white truncate flex items-center gap-1.5">
                            {p.user_id === room.host_id && <Crown className="w-3.5 h-3.5 text-amber-300 shrink-0" />}
                            <span>{p.display_name}</span>
                            {p.is_cpu && (
                              <span className="px-1.5 py-0.5 rounded bg-cyan-500/20 text-[9px] font-black text-cyan-200">
                                [CPU]
                              </span>
                            )}
                            {p.reward_is_shiny && (
                              <Sparkles className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                            )}
                          </div>
                          <div className="flex flex-wrap gap-1 mt-1">
                            {medals.map((m) => (
                              <span
                                key={m}
                                className="px-1.5 py-0.5 rounded bg-amber-400/20 border border-amber-300/45 text-[9px] font-black text-amber-200"
                              >
                                {m}
                              </span>
                            ))}
                          </div>
                        </div>
                      </div>

                      <div className="text-right font-mono-num text-[11px] shrink-0 space-y-0.5">
                        <div className="font-black text-amber-300">
                          {Number(p.damage_dealt || 0).toLocaleString()} DMG
                        </div>
                        <div className="text-cyan-300 flex items-center justify-end gap-2">
                          <span className="inline-flex items-center gap-0.5" title="Shield Damage">
                            <Shield className="w-3 h-3 text-amber-300" /> {Number(p.shield_damage || 0).toLocaleString()}
                          </span>
                          <span className="inline-flex items-center gap-0.5" title="Teammate Revives">
                            <HeartPulse className="w-3 h-3 text-emerald-300" /> {Number(p.team_revives || 0)}
                          </span>
                          <span className="inline-flex items-center gap-0.5" title="Perfect Dodges">
                            <Wind className="w-3 h-3" /> {Number(p.perfect_dodges || 0)}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
