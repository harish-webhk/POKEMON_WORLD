import { CheckCircle2, Crown, Shield, Sparkles } from 'lucide-react';
import { getAvatarUrl } from '../data/avatars.js';
import { resolveMemberDisplayName } from '../utils/matchConfig.js';
import PokemonImage from './PokemonImage.jsx';
import PokemonTypes from './PokemonTypes.jsx';
import {
  assessPokemonForRole,
  getDefaultRolesForTeamSize,
  getRoleLabel,
  normalizeSelectedRoles,
} from '../utils/pokemonRoleRecommendations.js';

const ACCENT_THEME_MAP = {
  blue: {
    activeFrame: 'border-sky-400 shadow-[0_0_28px_rgba(56,189,248,0.22)]',
    idleFrame: 'border-sky-500/45',
    avatarBorder: 'border-sky-400/60',
    drawingBadge: 'bg-sky-400 text-slate-950',
  },
  red: {
    activeFrame: 'border-rose-400 shadow-[0_0_28px_rgba(251,113,133,0.22)]',
    idleFrame: 'border-rose-500/45',
    avatarBorder: 'border-rose-400/60',
    drawingBadge: 'bg-rose-400 text-slate-950',
  },
  emerald: {
    activeFrame: 'border-emerald-400 shadow-[0_0_28px_rgba(52,211,153,0.22)]',
    idleFrame: 'border-emerald-500/45',
    avatarBorder: 'border-emerald-400/60',
    drawingBadge: 'bg-emerald-400 text-slate-950',
  },
  amber: {
    activeFrame: 'border-amber-400 shadow-[0_0_28px_rgba(251,191,36,0.22)]',
    idleFrame: 'border-amber-500/45',
    avatarBorder: 'border-amber-400/60',
    drawingBadge: 'bg-amber-400 text-slate-950',
  },
};

export default function DraftTeamBoard({
  member = null,
  roleLabel = 'Player',
  accent = 'blue',
  teamSize = 6,
  slotsMap = new Map(),
  isActiveTurn = false,
  isSelf = false,
  canSelectEmptySlot = false,
  selectedSlotNumber = null,
  onSelectEmptySlot,
  onInspectPokemon,
  passesUsed = 0,
  maxPasses = 5,
  allowPass = true,
  showBstBadge = false,
  selectedRoles = [],
  typeMatrix = null,
  variant = 'grid', // 'grid' (2P online side-by-side) | 'row' (vertical stacked section for One-Device)
  sectionTitle = null,
}) {
  const profile = member?.player_profiles || {};
  const filledCount = slotsMap.size;
  const remainingCount = Math.max(0, teamSize - filledCount);
  const displayName = resolveMemberDisplayName(member, roleLabel);
  const headingTitle = sectionTitle || displayName;

  const theme = ACCENT_THEME_MAP[accent] || ACCENT_THEME_MAP.blue;
  const frameBorder = isActiveTurn ? theme.activeFrame : theme.idleFrame;

  const activeRoles =
    Array.isArray(selectedRoles) && selectedRoles.length > 0
      ? normalizeSelectedRoles(selectedRoles, teamSize)
      : getDefaultRolesForTeamSize(teamSize);
  const slotNumbers = Array.from({ length: teamSize }, (_, idx) => idx + 1);
  const totalTeamBst = slotNumbers.reduce((sum, num) => {
    const entry = slotsMap.get(num);
    return sum + (Number(entry?.pokemon?.base_stat_total) || 0);
  }, 0);
  const gridColsClass =
    variant === 'row'
      ? teamSize <= 3
        ? 'grid-cols-1 sm:grid-cols-3'
        : teamSize === 4
          ? 'grid-cols-2 sm:grid-cols-4'
          : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-6'
      : teamSize <= 4
        ? 'grid-cols-2'
        : teamSize <= 6
          ? 'grid-cols-2 sm:grid-cols-3'
          : 'grid-cols-2 sm:grid-cols-4';

  return (
    <section
      aria-label={sectionTitle || `Draft board ${displayName}`}
      className={`rounded-2xl bg-[#0D1422]/90 backdrop-blur-md border-2 p-3.5 sm:p-4 space-y-3 transition-all ${frameBorder}`}
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-700/60">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={`w-9 h-9 rounded-lg bg-[#090E18] border p-0.5 flex items-center justify-center shrink-0 ${theme.avatarBorder}`}
          >
            <img
              src={getAvatarUrl(profile.avatar_key, profile.avatar_url)}
              alt={displayName}
              className="w-full h-full object-contain"
            />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h2 className="font-display text-sm sm:text-base font-extrabold text-slate-50 truncate">
                {headingTitle}
              </h2>
              {roleLabel === 'Host' && <Crown className="w-3.5 h-3.5 text-amber-300 shrink-0" />}
              {isSelf && variant !== 'row' && (
                <span className="px-1.5 py-0.5 rounded bg-slate-800 text-[9px] font-bold text-slate-200">
                  YOU
                </span>
              )}
            </div>
            <div className="text-[10px] font-mono-num text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="inline-flex items-center gap-1">
                <Shield className="w-3 h-3 text-slate-500" />
                {variant === 'row'
                  ? `${filledCount}/${teamSize}`
                  : `${filledCount}/${teamSize} Filled`}
              </span>
              {remainingCount > 0 ? (
                <span>· {remainingCount} left</span>
              ) : (
                <span className="text-emerald-300 font-bold">· Team Full</span>
              )}
              {allowPass && (
                <span>· Skips {Math.max(0, maxPasses - passesUsed)}/{maxPasses}</span>
              )}
            </div>
          </div>
        </div>

        <div className="shrink-0">
          {isActiveTurn ? (
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider ${theme.drawingBadge}`}
            >
              <Sparkles className="w-3 h-3" />
              Drawing
            </span>
          ) : filledCount >= teamSize ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-[10px] font-bold text-emerald-200">
              <CheckCircle2 className="w-3 h-3" />
              Ready
            </span>
          ) : (
            <span className="inline-block px-2 py-0.5 rounded-full bg-slate-900/80 border border-slate-700/70 text-[10px] font-semibold text-slate-400">
              Standby
            </span>
          )}
        </div>
      </div>

      {/* Role Slot Tiles (Empty pill -> Live filled Pokémon card on realtime pick) */}
      <div className={`grid ${gridColsClass} gap-2`}>
        {slotNumbers.map((slotNum) => {
          const entry = slotsMap.get(slotNum) || null;
          const poke = entry?.pokemon || null;
          const roleId = activeRoles[slotNum - 1] || null;
          const roleName = getRoleLabel(roleId, slotNum);
          const assessment =
            poke && roleId ? assessPokemonForRole(poke, roleId, { typeMatrix }) : null;
          const isSelectedTarget =
            !entry && canSelectEmptySlot && selectedSlotNumber === slotNum;

          if (entry && poke) {
            return (
              <button
                key={`${slotNum}-${poke.id}`}
                type="button"
                onClick={() => onInspectPokemon?.(poke.id)}
                title={
                  assessment
                    ? `${roleName}: ${assessment.displayMetric} (${assessment.basisLabel})`
                    : roleName
                }
                className="animate-battle-enter-left rounded-xl bg-[#0B121F]/95 border border-amber-400/55 hover:border-amber-300 p-2 text-left flex flex-col gap-1.5 shadow-[0_6px_18px_rgba(0,0,0,0.28)] transition-all cursor-pointer group"
              >
                <div className="flex items-center justify-between gap-1 text-[9px] font-mono-num">
                  <span className="px-1.5 py-0.5 rounded bg-amber-400/15 text-amber-200 border border-amber-400/35 font-bold uppercase tracking-wider truncate">
                    {roleName}
                  </span>
                  {assessment?.displayMetric ? (
                    <span className="text-cyan-300 font-bold shrink-0">
                      {assessment.displayMetric}
                    </span>
                  ) : showBstBadge && poke.base_stat_total != null ? (
                    <span className="text-slate-400 font-bold shrink-0">
                      BST {poke.base_stat_total}
                    </span>
                  ) : null}
                  {entry.placed_via === 'auto_timeout' && (
                    <span className="text-amber-300 font-semibold shrink-0">Auto</span>
                  )}
                </div>

                <div className="flex items-center gap-2 min-w-0">
                  <PokemonImage
                    officialArtworkUrl={poke.official_artwork_url}
                    frontSpriteUrl={poke.front_default_sprite}
                    alt={poke.display_name}
                    className="w-10 h-10 shrink-0 group-hover:scale-105 transition-transform"
                  />
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="text-[11px] font-extrabold text-slate-50 truncate">
                      {poke.display_name}
                    </div>
                    <PokemonTypes
                      primaryType={poke.primary_type}
                      secondaryType={poke.secondary_type}
                      size="sm"
                    />
                    <div className="text-[9px] font-mono-num text-slate-400 truncate">
                      {showBstBadge && poke.base_stat_total != null
                        ? `BST ${poke.base_stat_total} · SPE ${poke.speed ?? '?'}`
                        : `HP ${poke.hp ?? '?'} · ATK ${poke.attack ?? '?'} · SPE ${poke.speed ?? '?'}`}
                    </div>
                  </div>
                </div>
              </button>
            );
          }

          return (
            <button
              key={slotNum}
              type="button"
              disabled={!canSelectEmptySlot}
              onClick={() => canSelectEmptySlot && onSelectEmptySlot?.(slotNum)}
              className={`rounded-xl border px-2.5 py-2.5 text-center flex flex-col items-center justify-center min-h-[60px] transition-all ${
                isSelectedTarget
                  ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200 shadow-sm cursor-pointer'
                  : canSelectEmptySlot
                    ? 'bg-slate-900/85 border-amber-400/60 text-amber-200 hover:bg-amber-400/15 cursor-pointer'
                    : 'bg-[#090F1A]/80 border-slate-700/55 text-slate-300 cursor-default'
              }`}
            >
              <span className="text-xs font-bold tracking-wide">{roleName}</span>
              <span className="text-[9px] text-slate-500 mt-0.5 font-mono-num">
                Slot {slotNum}
              </span>
            </button>
          );
        })}
      </div>

      {filledCount >= teamSize && (
        <div className="pt-2 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono-num text-slate-300">
          <span className="text-emerald-300 font-bold uppercase tracking-wider">
            Roles Complete ({filledCount}/{teamSize})
          </span>
          {totalTeamBst > 0 && (
            <span className="text-slate-400">
              Combined BST: <strong className="text-amber-300">{totalTeamBst}</strong>
            </span>
          )}
        </div>
      )}
    </section>
  );
}
