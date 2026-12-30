import { Crown, Shield, Skull } from 'lucide-react';
import { getAvatarUrl } from '../data/avatars.js';
import PokemonImage from './PokemonImage.jsx';
import PokemonTypes from './PokemonTypes.jsx';

export const STATUS_BADGE_MAP = {
  burn: { label: 'BRN', className: 'bg-orange-500/20 text-orange-300 border-orange-400/40' },
  poison: { label: 'PSN', className: 'bg-purple-500/20 text-purple-300 border-purple-400/40' },
  toxic: { label: 'TOX', className: 'bg-fuchsia-500/20 text-fuchsia-300 border-fuchsia-400/40' },
  paralysis: { label: 'PAR', className: 'bg-amber-500/20 text-amber-300 border-amber-400/40' },
  sleep: { label: 'SLP', className: 'bg-sky-500/20 text-sky-300 border-sky-400/40' },
  freeze: { label: 'FRZ', className: 'bg-cyan-500/20 text-cyan-300 border-cyan-400/40' },
  confusion: { label: 'CNF', className: 'bg-rose-500/20 text-rose-300 border-rose-400/40' },
};

export function hpBarColorClass(currentHp, maxHp) {
  const ratio = maxHp > 0 ? currentHp / maxHp : 0;
  if (ratio > 0.5) return 'bg-emerald-400';
  if (ratio > 0.22) return 'bg-amber-400';
  return 'bg-rose-500';
}

export default function BattleTeamStatus({
  side = 'A',
  trainerName = 'Trainer',
  avatarKey = 'pikachu',
  avatarUrl = null,
  isHost = false,
  isSelf = false,
  roster = [],
  activeIndex = 0,
  hpArray = [],
  statusArray = [],
}) {
  const isLeft = side === 'A';
  const remainingCount = roster.filter((_, idx) => (hpArray[idx] ?? 0) > 0).length;
  const activeMon = roster[activeIndex] || roster[0] || null;
  const activeHp = hpArray[activeIndex] ?? activeMon?.maxHp ?? 0;
  const activeMaxHp = activeMon?.maxHp || 1;
  const activeHpPct = Math.max(0, Math.min(100, Math.round((activeHp / activeMaxHp) * 100)));
  const activeStatus = statusArray[activeIndex] || null;
  const statusInfo = activeStatus ? STATUS_BADGE_MAP[activeStatus] : null;

  return (
    <section
      className={`rounded-2xl bg-[#111827]/95 border p-4 space-y-4 ${
        isLeft ? 'border-sky-500/35' : 'border-rose-500/35'
      }`}
    >
      {/* Trainer Identity + Alive Counter */}
      <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-800">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src={getAvatarUrl(avatarKey, avatarUrl)}
            alt={trainerName}
            className="w-10 h-10 rounded-xl bg-[#0B0F17] border border-slate-800 p-1 object-contain shrink-0"
          />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span
                className={`text-[10px] font-black uppercase tracking-widest ${
                  isLeft ? 'text-sky-300' : 'text-rose-300'
                }`}
              >
                Team {side}
              </span>
              {isHost && <Crown className="w-3 h-3 text-amber-300" />}
              {isSelf && (
                <span className="px-1.5 py-0.5 rounded bg-slate-800 text-[9px] font-bold text-slate-200">
                  YOU
                </span>
              )}
            </div>
            <div className="font-display text-sm font-bold text-slate-100 truncate">
              {trainerName}
            </div>
          </div>
        </div>

        <div className="text-right shrink-0">
          <div className="font-mono-num text-sm font-extrabold text-amber-300">
            {remainingCount}/{roster.length}
          </div>
          <div className="text-[10px] text-slate-400">Remaining</div>
        </div>
      </div>

      {/* Active Pokémon Summary */}
      {activeMon && (
        <div className="rounded-xl bg-[#0B0F17] border border-slate-800 p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                Active Fighter · Slot {activeMon.slotNumber}
              </div>
              <div className="font-display text-sm font-bold text-slate-50 truncate">
                {activeMon.displayName}
              </div>
            </div>
            {statusInfo && (
              <span
                className={`px-2 py-0.5 rounded border font-mono-num text-[10px] font-bold shrink-0 ${statusInfo.className}`}
              >
                {statusInfo.label}
              </span>
            )}
          </div>

          <PokemonTypes
            primaryType={activeMon.types?.[0]}
            secondaryType={activeMon.types?.[1]}
            size="sm"
          />

          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px] font-mono-num">
              <span className="text-slate-400">HP</span>
              <span className="text-slate-100 font-bold">
                {activeHp} / {activeMaxHp} ({activeHpPct}%)
              </span>
            </div>
            <div className="h-2 rounded-full bg-slate-900 border border-slate-800 overflow-hidden">
              <div
                className={`h-full transition-all duration-300 ${hpBarColorClass(activeHp, activeMaxHp)}`}
                style={{ width: `${activeHpPct}%` }}
              />
            </div>
          </div>

          {activeMon.ability?.displayName && (
            <div className="text-[11px] text-slate-400 flex items-center justify-between gap-2 pt-1 border-t border-slate-800/80">
              <span className="truncate">
                Ability: <strong className="text-slate-200">{activeMon.ability.displayName}</strong>
              </span>
              <span
                className={`px-1.5 py-0.5 rounded text-[9px] font-semibold shrink-0 ${
                  activeMon.ability.supported
                    ? 'bg-emerald-500/15 text-emerald-300'
                    : 'bg-slate-800 text-slate-400'
                }`}
              >
                {activeMon.ability.supported ? 'Active' : 'Display'}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Compact Remaining-Team Bench Strip */}
      <div className="space-y-1.5">
        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
          <Shield className="w-3 h-3" />
          Squad Status
        </div>
        <div className="grid grid-cols-3 sm:grid-cols-6 lg:grid-cols-3 gap-1.5">
          {roster.map((mon, idx) => {
            const hp = hpArray[idx] ?? mon.maxHp;
            const fainted = hp <= 0;
            const isActive = idx === activeIndex && !fainted;
            const pct = Math.max(0, Math.min(100, Math.round((hp / Math.max(1, mon.maxHp)) * 100)));
            return (
              <div
                key={`${mon.slotNumber}-${mon.pokemonId}`}
                title={`${mon.displayName} (${hp}/${mon.maxHp} HP)`}
                className={`rounded-lg border p-1.5 text-center transition-colors ${
                  isActive
                    ? 'bg-amber-400/15 border-amber-400/60'
                    : fainted
                      ? 'bg-slate-950/70 border-slate-800/60 opacity-50'
                      : 'bg-[#0B0F17] border-slate-800'
                }`}
              >
                <div className="relative flex items-center justify-center">
                  <PokemonImage
                    officialArtworkUrl={mon.artworkUrl}
                    frontSpriteUrl={mon.spriteUrl}
                    alt={mon.displayName}
                    className={`w-8 h-8 ${fainted ? 'grayscale' : ''}`}
                  />
                  {fainted && (
                    <Skull className="w-3.5 h-3.5 text-rose-400 absolute bottom-0 right-0" />
                  )}
                </div>
                <div className="text-[10px] text-slate-200 truncate font-medium mt-0.5">
                  {mon.displayName}
                </div>
                <div className="h-1 rounded-full bg-slate-900 overflow-hidden mt-1">
                  <div
                    className={`h-full ${hpBarColorClass(hp, mon.maxHp)}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
