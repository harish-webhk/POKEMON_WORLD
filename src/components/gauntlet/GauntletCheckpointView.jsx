import { useState } from 'react';
import { Check, Crown, Heart, RefreshCw, Sparkles, Swords, Users, Zap } from 'lucide-react';
import { GAUNTLET_STAGES } from '../../gauntlet/gauntletConfig.js';
import { getStageMeta } from '../../gauntlet/gauntletEngine.js';
import PokemonImage from '../PokemonImage.jsx';
import PokemonTypes from '../PokemonTypes.jsx';

const CHECKPOINT_CONFETTI = Array.from({ length: 22 }, (_, i) => ({
  id: i,
  left: `${3 + ((i * 9) % 94)}%`,
  delay: `${(i % 7) * 0.28}s`,
  color:
    i % 4 === 0
      ? 'bg-amber-300'
      : i % 4 === 1
        ? 'bg-emerald-400'
        : i % 4 === 2
          ? 'bg-cyan-300'
          : 'bg-yellow-200',
}));

function estimateScoutCp(pokemon) {
  if (!pokemon) return 1500;
  if (Number(pokemon.cp) > 0) return Math.round(Number(pokemon.cp));
  const stats = pokemon.pokemon_stats || pokemon.base_stats || {};
  const hp = Number(stats.hp ?? 80);
  const atk = Number(stats.attack ?? 90);
  const def = Number(stats.defense ?? 80);
  const spa = Number(stats.special_attack ?? 90);
  const spd = Number(stats.special_defense ?? 80);
  const spe = Number(stats.speed ?? 85);
  const bst = Number(pokemon.base_stat_total || hp + atk + def + spa + spd + spe);
  const weighted = hp + atk * 1.35 + spa * 1.3 + def * 1.05 + spd * 1.05 + spe * 1.15;
  return Math.max(900, Math.round(Math.max(bst * 3.8, weighted * 3.6)));
}

function HealingStationIllustration() {
  const [imgFailed, setImgFailed] = useState(false);
  if (!imgFailed) {
    return (
      <div className="relative h-44 w-full overflow-hidden rounded-xl border border-emerald-400/35 bg-[#061116]">
        <img
          src="/images/gauntlet-heal-station.jpg"
          alt="Pokémon Center Full Team Restore console"
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover object-center transition-transform duration-500 group-hover:scale-105"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0d1422]/75 via-transparent to-transparent" />
      </div>
    );
  }
  return (
    <div className="relative h-44 w-full overflow-hidden rounded-xl border border-emerald-400/35 bg-gradient-to-b from-[#0b1f22]/90 via-[#08151d]/95 to-[#060e16] flex items-center justify-center">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 45%, rgba(52,211,153,0.34), rgba(16,185,129,0.08) 58%, transparent 78%)',
        }}
      />
      <svg viewBox="0 0 320 176" className="relative w-full h-full" aria-hidden="true">
        <defs>
          <linearGradient id="heal-console" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#ecfdf5" />
            <stop offset="100%" stopColor="#94a3b8" />
          </linearGradient>
          <linearGradient id="heal-glass" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#34d399" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#059669" stopOpacity="0.2" />
          </linearGradient>
        </defs>

        {/* Nurse silhouette & cap behind console */}
        <circle cx="160" cy="44" r="17" fill="#fbcfe8" opacity="0.88" />
        <path d="M138 40 C138 22 182 22 182 40 Z" fill="#f8fafc" stroke="#34d399" strokeWidth="2" />
        <rect x="155" y="29" width="10" height="3.5" rx="1.5" fill="#10b981" />
        <rect x="158.25" y="25.75" width="3.5" height="10" rx="1.5" fill="#10b981" />
        <path d="M132 82 C132 63 188 63 188 82 Z" fill="#f1f5f9" opacity="0.9" />

        {/* Emerald Hologram Heart & Plus */}
        <path
          d="M235 55 C235 45 247 41 253 49 C259 41 271 45 271 55 C271 67 253 79 253 79 C253 79 235 67 235 55 Z"
          fill="#34d399"
          fillOpacity="0.35"
          stroke="#6ee7b7"
          strokeWidth="2"
        />
        <rect x="64" y="42" width="18" height="6" rx="3" fill="#6ee7b7" opacity="0.7" />
        <rect x="70" y="36" width="6" height="18" rx="3" fill="#6ee7b7" opacity="0.7" />

        {/* Console deck */}
        <polygon points="82,78 238,78 258,136 62,136" fill="url(#heal-console)" stroke="#6ee7b7" strokeWidth="2" />
        <rect x="62" y="136" width="196" height="22" rx="6" fill="#0f2933" stroke="#34d399" strokeWidth="1.8" />
        <rect x="94" y="84" width="132" height="44" rx="8" fill="url(#heal-glass)" stroke="#a7f3d0" strokeWidth="1.5" />

        {/* 6 Poké Balls in slots */}
        {[114, 160, 206].map((cx) =>
          [97, 117].map((cy, rowIdx) => (
            <g key={`${cx}-${cy}-${rowIdx}`}>
              <circle cx={cx} cy={cy} r="8" fill="#ef4444" stroke="#f8fafc" strokeWidth="1.4" />
              <path d={`M ${cx - 8} ${cy} A 8 8 0 0 0 ${cx + 8} ${cy} Z`} fill="#f8fafc" />
              <line x1={cx - 8} y1={cy} x2={cx + 8} y2={cy} stroke="#0f172a" strokeWidth="1.8" />
              <circle cx={cx} cy={cy} r="2.5" fill="#6ee7b7" stroke="#0f172a" strokeWidth="1.2" />
            </g>
          ))
        )}

        {/* ECG pulse line on console front */}
        <polyline
          points="90,147 132,147 142,139 152,155 162,137 172,153 182,147 230,147"
          fill="none"
          stroke="#34d399"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}

function ReviveChamberIllustration() {
  const [imgFailed, setImgFailed] = useState(false);
  if (!imgFailed) {
    return (
      <div className="relative h-44 w-full overflow-hidden rounded-xl border border-cyan-400/35 bg-[#060d18]">
        <img
          src="/images/gauntlet-revive-station.jpg"
          alt="Poké Ball Revive Station reanimation chamber"
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover object-center transition-transform duration-500 group-hover:scale-105"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0d1422]/75 via-transparent to-transparent" />
      </div>
    );
  }
  return (
    <div className="relative h-44 w-full overflow-hidden rounded-xl border border-cyan-400/35 bg-gradient-to-b from-[#0a1b30]/90 via-[#081224]/95 to-[#060b16] flex items-center justify-center">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 48%, rgba(34,211,238,0.34), rgba(59,130,246,0.12) 58%, transparent 78%)',
        }}
      />
      <svg viewBox="0 0 320 176" className="relative w-full h-full" aria-hidden="true">
        {/* Orbital rings */}
        <ellipse
          cx="160"
          cy="90"
          rx="84"
          ry="34"
          fill="none"
          stroke="#38bdf8"
          strokeWidth="1.8"
          strokeDasharray="6 4"
          transform="rotate(-16 160 90)"
          opacity="0.7"
        />
        <ellipse
          cx="160"
          cy="90"
          rx="84"
          ry="34"
          fill="none"
          stroke="#67e8f9"
          strokeWidth="1.8"
          strokeDasharray="8 5"
          transform="rotate(16 160 90)"
          opacity="0.7"
        />

        {/* Glass Chamber Cylinder */}
        <rect x="114" y="20" width="92" height="128" rx="14" fill="#0ea5e9" fillOpacity="0.16" stroke="#67e8f9" strokeWidth="2.2" />
        <rect x="106" y="14" width="108" height="14" rx="6" fill="#1e293b" stroke="#38bdf8" strokeWidth="1.8" />
        <rect x="102" y="144" width="116" height="18" rx="6" fill="#1e293b" stroke="#38bdf8" strokeWidth="1.8" />
        <circle cx="160" cy="153" r="4" fill="#22d3ee" />

        {/* Center levitating Poké Ball */}
        <circle cx="160" cy="84" r="22" fill="#ef4444" stroke="#f8fafc" strokeWidth="2" />
        <path d="M138 84 A 22 22 0 0 0 182 84 Z" fill="#f8fafc" />
        <line x1="138" y1="84" x2="182" y2="84" stroke="#0f172a" strokeWidth="3.5" />
        <circle cx="160" cy="84" r="6.5" fill="#67e8f9" stroke="#0f172a" strokeWidth="2.5" />

        {/* Orbital Poké Balls */}
        {[
          { cx: 88, cy: 108 },
          { cx: 234, cy: 66 },
        ].map(({ cx, cy }) => (
          <g key={`${cx}-${cy}`}>
            <circle cx={cx} cy={cy} r="12" fill="#ef4444" stroke="#f8fafc" strokeWidth="1.5" />
            <path d={`M ${cx - 12} ${cy} A 12 12 0 0 0 ${cx + 12} ${cy} Z`} fill="#f8fafc" />
            <line x1={cx - 12} y1={cy} x2={cx + 12} y2={cy} stroke="#0f172a" strokeWidth="2.2" />
            <circle cx={cx} cy={cy} r="3.8" fill="#38bdf8" stroke="#0f172a" strokeWidth="1.5" />
          </g>
        ))}
      </svg>
    </div>
  );
}

/**
 * Stage Cleared Celebration & 3-Choice Pokémon Center Checkpoint
 * Rendered cleanly across all cleared Gauntlet stages (Stages 1–13) with
 * dynamic progress tracker, live squad healing calculations, and Scout & Swap picks.
 */
export default function GauntletCheckpointView({
  run,
  scoutOffers = [],
  selectedScoutId = null,
  onSelectScoutId,
  selectedSwapSlot = 1,
  onChangeSwapSlot,
  onApplyReward,
}) {
  const stagesCleared = Math.max(1, Number(run?.stagesCleared || 1));
  const nextStageIndex = Math.min(13, Number(run?.currentStageIndex || stagesCleared + 1));
  const clearedStageMeta = getStageMeta(stagesCleared);
  const nextStageMeta = getStageMeta(nextStageIndex);
  const team = Array.isArray(run?.team) ? run.team : [];

  // Authentic squad recovery math derived strictly from actual persistent team HP
  const damagedMembers = team.filter((m) => !m.fainted && Number(m.currentHp) < Number(m.maxHp));
  const totalHpToRecover = damagedMembers.reduce(
    (sum, m) => sum + Math.max(0, Number(m.maxHp) - Number(m.currentHp)),
    0
  );
  const faintedMembers = team.filter((m) => m.fainted);
  const faintedNames = faintedMembers
    .slice(0, 2)
    .map((m) => m.pokemon?.display_name || 'Pokémon')
    .join(', ');
  const availableReviveSlots = Math.min(2, faintedMembers.length);

  const milestoneBadgeText =
    stagesCleared >= 13
      ? 'LEAGUE CHAMPION CROWNED!'
      : stagesCleared >= 9
        ? `ELITE FOUR MASTER #${stagesCleared - 8} DEFEATED!`
        : clearedStageMeta?.badgeName
          ? `${clearedStageMeta.badgeName.toUpperCase()} EARNED!`
          : null;

  return (
    <section
      data-testid="gauntlet-checkpoint-panel"
      className="relative overflow-hidden rounded-3xl bg-[#0d1422]/60 backdrop-blur-md border border-white/15 p-5 sm:p-7 space-y-6 shadow-[0_8px_32px_rgba(0,0,0,0.45)]"
    >
      {/* Celebratory Confetti & Sparkle Overlay */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <div
          className="absolute -top-12 left-1/2 -translate-x-1/2 w-[540px] h-44 rounded-full blur-3xl opacity-55"
          style={{
            background:
              'radial-gradient(ellipse at center, rgba(251,191,36,0.35) 0%, rgba(16,185,129,0.22) 55%, transparent 80%)',
          }}
        />
        {CHECKPOINT_CONFETTI.map((pt) => (
          <span
            key={pt.id}
            style={{ left: pt.left, animationDelay: pt.delay }}
            className={`animate-battle-confetti absolute -top-2 w-2 h-2 rounded-sm ${pt.color} opacity-80`}
          />
        ))}
      </div>

      {/* Dynamic Stage Cleared Celebration Header */}
      <div className="relative z-10 text-center space-y-2.5">
        {/* Golden Winged Banner Ribbon */}
        <div className="flex items-center justify-center gap-2 sm:gap-4">
          <span
            aria-hidden="true"
            className="hidden sm:inline-flex items-center text-amber-300/90 drop-shadow-[0_0_12px_rgba(251,191,36,0.6)]"
          >
            <svg viewBox="0 0 64 32" className="w-12 h-6">
              <path d="M62 24 C40 24 22 18 4 6 C14 14 26 17 44 17 C24 14 14 9 6 2 C22 8 40 12 62 12 Z" fill="currentColor" />
            </svg>
          </span>

          <div
            data-testid="stage-cleared-banner"
            className="inline-flex items-center gap-2 px-6 py-2 rounded-full bg-gradient-to-r from-amber-500/30 via-emerald-500/25 to-amber-500/30 border-2 border-amber-300/75 shadow-[0_0_32px_rgba(251,191,36,0.32)]"
          >
            <Sparkles className="w-4 h-4 text-amber-300" />
            <h2 className="font-display text-xl sm:text-3xl font-black uppercase tracking-wider text-white">
              STAGE {stagesCleared} CLEARED!
            </h2>
            <Sparkles className="w-4 h-4 text-emerald-300" />
          </div>

          <span
            aria-hidden="true"
            className="hidden sm:inline-flex items-center text-amber-300/90 drop-shadow-[0_0_12px_rgba(251,191,36,0.6)] scale-x-[-1]"
          >
            <svg viewBox="0 0 64 32" className="w-12 h-6">
              <path d="M62 24 C40 24 22 18 4 6 C14 14 26 17 44 17 C24 14 14 9 6 2 C22 8 40 12 62 12 Z" fill="currentColor" />
            </svg>
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2">
          <span className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-[#0a101d]/70 border border-emerald-400/45 text-[11px] font-black uppercase tracking-widest text-emerald-200">
            🏥 POKÉMON CENTER CHECKPOINT • STAGE {stagesCleared} / 13 COMPLETE
          </span>
          {milestoneBadgeText && (
            <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-amber-400/20 border border-amber-300/55 text-[11px] font-black uppercase tracking-wider text-amber-200">
              <Crown className="w-3.5 h-3.5 text-amber-300" />
              {milestoneBadgeText}
            </span>
          )}
        </div>

        <p className="text-xs sm:text-sm text-slate-200">
          <strong className="text-white uppercase tracking-wider">CHOOSE 1 TACTICAL REWARD</strong>{' '}
          <span className="text-slate-400">•</span> Prepare your squad before facing{' '}
          <strong className="text-amber-300">
            Stage {nextStageIndex}: {nextStageMeta.leaderName}
          </strong>
        </p>

        {/* Interactive 13-Stage Progression Strip */}
        <div
          aria-label="13-Stage League Progress Track"
          className="pt-2 flex flex-wrap items-center justify-center gap-1.5"
        >
          {GAUNTLET_STAGES.map((st) => {
            const isJustCleared = st.stageIndex === stagesCleared;
            const isEarlierCleared = st.stageIndex < stagesCleared;
            const isNextChallenger = st.stageIndex === nextStageIndex && stagesCleared < 13;
            const shortLeader = st.leaderName
              .replace('Gym Leader ', '')
              .replace('Elite Four ', 'E4 ')
              .replace('League Champion ', 'Champion ');

            return (
              <div
                key={st.stageIndex}
                title={`Stage ${st.stageIndex}: ${st.leaderName} (${st.specialtyType.toUpperCase()})`}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[10px] font-bold transition-all ${
                  isJustCleared
                    ? 'bg-emerald-500/25 border-emerald-300 text-emerald-100 shadow-[0_0_16px_rgba(52,211,153,0.45)] ring-1 ring-amber-300/60'
                    : isNextChallenger
                      ? 'bg-amber-400/20 border-amber-300 text-amber-200 animate-pulse shadow-[0_0_16px_rgba(251,191,36,0.35)]'
                      : isEarlierCleared
                        ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
                        : 'bg-[#090f1d]/55 border-white/10 text-slate-400'
                }`}
              >
                {(isJustCleared || isEarlierCleared) && <Check className="w-3 h-3 text-emerald-300" />}
                {isNextChallenger && <Swords className="w-3 h-3 text-amber-300" />}
                <span>{shortLeader}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Three Illustrated Tactical Reward Cards */}
      <div className="relative z-10 grid grid-cols-1 lg:grid-cols-3 gap-5 items-stretch">
        {/* 1. Full Team Restore (Emerald Glass) */}
        <article className="group rounded-2xl bg-[#0d1422]/65 backdrop-blur-md border border-emerald-400/45 hover:border-emerald-300 hover:-translate-y-0.5 transition-all p-5 flex flex-col justify-between gap-4 shadow-[0_10px_32px_rgba(16,185,129,0.14)]">
          <div className="space-y-3.5 text-center">
            <div className="flex justify-center">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/50 text-[10px] font-black uppercase tracking-widest text-emerald-200">
                <Heart className="w-3 h-3 text-emerald-300" /> VITALITY CHECKPOINT
              </span>
            </div>

            <HealingStationIllustration />

            <div className="space-y-1">
              <h3 className="font-display text-xl font-black text-white">Full Team Restore</h3>
              <p className="text-xs text-slate-300 leading-relaxed">
                Restores all surviving squad members to 100% HP and full move PP. Immediate healing surge.
              </p>
            </div>

            <div className="text-[11px] font-mono-num font-bold text-emerald-300 bg-emerald-500/10 border border-emerald-400/25 rounded-lg py-1.5 px-2.5">
              Squad Status: {damagedCountFormat(damagedMembers.length, team.length)} • +{totalHpToRecover.toLocaleString()} Total HP Recovered
            </div>
          </div>

          <button
            type="button"
            data-testid="checkpoint-reward-full-heal"
            onClick={() => onApplyReward('full_heal')}
            className="w-full py-3.5 px-4 rounded-xl bg-gradient-to-r from-emerald-400 via-teal-400 to-emerald-500 hover:brightness-105 text-slate-950 font-black text-xs uppercase tracking-widest inline-flex items-center justify-center gap-2 shadow-[0_8px_24px_rgba(16,185,129,0.3)] cursor-pointer"
          >
            <Heart className="w-4 h-4 fill-current" /> SELECT FULL RESTORE
          </button>
        </article>

        {/* 2. Revive Station (Cyan-Blue Glass) */}
        <article className="group rounded-2xl bg-[#0d1422]/65 backdrop-blur-md border border-cyan-400/45 hover:border-cyan-300 hover:-translate-y-0.5 transition-all p-5 flex flex-col justify-between gap-4 shadow-[0_10px_32px_rgba(34,211,238,0.14)]">
          <div className="space-y-3.5 text-center">
            <div className="flex justify-center">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-cyan-500/20 border border-cyan-400/50 text-[10px] font-black uppercase tracking-widest text-cyan-200">
                <Zap className="w-3 h-3 text-cyan-300" /> REANIMATION UNIT
              </span>
            </div>

            <ReviveChamberIllustration />

            <div className="space-y-1">
              <h3 className="font-display text-xl font-black text-white">Revive Station</h3>
              <p className="text-xs text-slate-300 leading-relaxed">
                Revives up to 2 fainted Pokémon at 75% HP and restores +20% HP to active teammates.
              </p>
            </div>

            <div className="text-[11px] font-mono-num font-bold text-cyan-200 bg-cyan-500/10 border border-cyan-400/25 rounded-lg py-1.5 px-2.5 truncate">
              Fainted: {faintedMembers.length}
              {faintedNames ? ` (${faintedNames})` : ''} •{' '}
              {availableReviveSlots > 0
                ? `${availableReviveSlots} Slot${availableReviveSlots > 1 ? 's' : ''} Available`
                : '+20% Active HP Boost'}
            </div>
          </div>

          <button
            type="button"
            data-testid="checkpoint-reward-revive"
            onClick={() => onApplyReward('revive_station')}
            className="w-full py-3.5 px-4 rounded-xl bg-gradient-to-r from-cyan-400 via-sky-400 to-blue-500 hover:brightness-105 text-slate-950 font-black text-xs uppercase tracking-widest inline-flex items-center justify-center gap-2 shadow-[0_8px_24px_rgba(34,211,238,0.3)] cursor-pointer"
          >
            <Zap className="w-4 h-4 fill-current" /> SELECT REVIVE STATION
          </button>
        </article>

        {/* 3. Scout & Swap (Championship Gold Glass) */}
        <article className="group rounded-2xl bg-[#0d1422]/65 backdrop-blur-md border border-amber-400/50 hover:border-amber-300 hover:-translate-y-0.5 transition-all p-5 flex flex-col justify-between gap-4 shadow-[0_10px_32px_rgba(251,191,36,0.16)]">
          <div className="space-y-3.5 text-center">
            <div className="flex justify-center">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400/20 border border-amber-300/55 text-[10px] font-black uppercase tracking-widest text-amber-200">
                <Sparkles className="w-3 h-3 text-amber-300" /> LEGENDARY &amp; RARE RECRUITS
              </span>
            </div>

            {/* 3-Recruit Spotlight Stage */}
            <div className="h-44 w-full rounded-xl border border-amber-400/30 bg-gradient-to-b from-[#17182e]/85 via-[#0e1424]/90 to-[#080d18] p-2.5 grid grid-cols-3 gap-2 items-stretch">
              {scoutOffers.length === 0 ? (
                <div className="col-span-3 flex items-center justify-center gap-2 text-xs text-amber-200">
                  <RefreshCw className="w-4 h-4 animate-spin" /> Scouting League Recruits...
                </div>
              ) : (
                scoutOffers.slice(0, 3).map((offer) => {
                  const p = offer.pokemon || {};
                  const isPicked = selectedScoutId === offer.pokemon_id;
                  const cp = estimateScoutCp(p);
                  return (
                    <button
                      key={offer.pokemon_id}
                      type="button"
                      onClick={() => onSelectScoutId?.(offer.pokemon_id)}
                      className={`relative rounded-xl border p-1.5 flex flex-col items-center justify-between text-center transition-all cursor-pointer overflow-hidden ${
                        isPicked
                          ? 'bg-amber-400/20 border-amber-300 ring-2 ring-amber-300/50 shadow-[0_0_20px_rgba(251,191,36,0.3)]'
                          : 'bg-[#0a101d]/75 border-white/15 hover:border-amber-300/50'
                      }`}
                    >
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-0 top-0 h-16 opacity-60"
                        style={{
                          background: isPicked
                            ? 'radial-gradient(circle at 50% 25%, rgba(251,191,36,0.45), transparent 75%)'
                            : 'radial-gradient(circle at 50% 25%, rgba(56,189,248,0.25), transparent 75%)',
                        }}
                      />
                      <PokemonImage
                        officialArtworkUrl={p.official_artwork_url}
                        frontSpriteUrl={p.front_default_sprite}
                        alt={p.display_name}
                        className="relative w-16 h-16 object-contain"
                      />
                      <div className="relative w-full space-y-0.5">
                        <div className="text-[10px] font-black text-white truncate">
                          {p.display_name}
                        </div>
                        <div className="font-mono-num text-[9px] font-bold text-amber-300">
                          CP {cp.toLocaleString()}
                        </div>
                        <PokemonTypes
                          primaryType={p.primary_type}
                          secondaryType={p.secondary_type}
                          size="xs"
                          className="justify-center scale-90"
                        />
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            <div className="space-y-1.5">
              <h3 className="font-display text-xl font-black text-white">Scout &amp; Swap</h3>
              <select
                value={selectedSwapSlot}
                onChange={(e) => onChangeSwapSlot?.(Number(e.target.value))}
                aria-label="Choose team slot to replace"
                className="w-full rounded-xl bg-[#070b14]/75 border border-white/20 px-3 py-2 text-xs text-slate-100 outline-none focus:border-amber-300"
              >
                {team.map((m) => (
                  <option key={m.slot_number} value={m.slot_number}>
                    Replace #{m.slot_number}: {m.pokemon?.display_name} ({m.fainted ? 'Fainted' : `${m.currentHp} HP`})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <button
            type="button"
            data-testid="checkpoint-reward-scout"
            disabled={!selectedScoutId}
            onClick={() => onApplyReward('scout_swap')}
            className="w-full py-3.5 px-4 rounded-xl bg-gradient-to-r from-amber-400 via-yellow-400 to-orange-400 hover:brightness-105 disabled:opacity-45 text-slate-950 font-black text-xs uppercase tracking-widest inline-flex items-center justify-center gap-2 shadow-[0_8px_24px_rgba(251,191,36,0.3)] cursor-pointer"
          >
            <Users className="w-4 h-4" /> SWAP WITH SCOUTED RECRUIT
          </button>
        </article>
      </div>
    </section>
  );
}

function damagedCountFormat(damaged, total) {
  return `${damaged} / ${Math.max(1, total)} Damaged`;
}
