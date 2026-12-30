import {
  Activity,
  Brain,
  Check,
  Crosshair,
  Flame,
  Heart,
  HeartHandshake,
  Lock,
  RotateCcw,
  Shield,
  ShieldPlus,
  Sparkles,
  Swords,
  Target,
  Zap,
} from 'lucide-react';
import {
  BATTLE_MECHANIC_ROLES,
  getDefaultRolesForTeamSize,
  resolveRoleDefinition,
} from '../../utils/pokemonRoleRecommendations.js';
import { playSfx } from '../../lib/audioEngine.ts';
import {
  handleGlowPointerLeave,
  handleGlowPointerMove,
} from '../exchange/exchangeCapsuleHelpers.js';

const ROLE_ICON_MAP = {
  hp: Heart,
  attack: Swords,
  defense: Shield,
  special_attack: Flame,
  special_defense: ShieldPlus,
  speed: Zap,
  accuracy: Crosshair,
  critical_hit: Target,
  type_advantage: Sparkles,
  ability: Activity,
  support: HeartHandshake,
  tank: Shield,
  iq: Brain,
};

const CATEGORY_BADGE_MAP = {
  stat: { label: 'Stat', cls: 'bg-sky-500/15 text-sky-300 border-sky-400/30' },
  rule: { label: 'Move Rule', cls: 'bg-violet-500/15 text-violet-300 border-violet-400/30' },
  attribute: { label: 'Dex Trait', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30' },
  calculated: { label: 'Calculated', cls: 'bg-amber-500/15 text-amber-300 border-amber-400/30' },
};

export default function TeamRoleConfigPanel({
  selectedRoles = [],
  playerCount = 2,
  defaultRoleCount = 6,
  onChangeRoles,
  maxSelectableRoles = BATTLE_MECHANIC_ROLES.length,
  readOnly = false,
  disabled = false,
  saving = false,
}) {
  const cleanSelectedRoles = [];
  const seen = new Set();
  for (const rawRole of Array.isArray(selectedRoles) ? selectedRoles : []) {
    const def = resolveRoleDefinition(rawRole);
    if (def && !seen.has(def.id)) {
      seen.add(def.id);
      cleanSelectedRoles.push(def.id);
    }
  }

  const selectedSet = new Set(cleanSelectedRoles);
  const roleCount = cleanSelectedRoles.length;
  const hasActiveRoles = roleCount >= 1;
  const effectivePlayers = Math.max(2, Number(playerCount) || 2);
  const totalPicks = effectivePlayers * roleCount;

  const toggleRole = (roleId) => {
    if (readOnly || disabled) return;
    try {
      playSfx('sfx-ui-select', { forceGesture: true });
    } catch {
      // ignore SSR audio errors
    }
    if (selectedSet.has(roleId)) {
      const nextRoles = cleanSelectedRoles.filter((id) => id !== roleId);
      onChangeRoles?.(nextRoles, nextRoles.length);
    } else if (cleanSelectedRoles.length < maxSelectableRoles) {
      const nextRoles = [...cleanSelectedRoles, roleId];
      onChangeRoles?.(nextRoles, nextRoles.length);
    }
  };

  const handleRestoreDefaults = () => {
    if (readOnly || disabled) return;
    try {
      playSfx('sfx-ui-select', { forceGesture: true });
    } catch {
      // ignore SSR audio errors
    }
    const safeDefaultCount = Math.max(
      1,
      Math.min(BATTLE_MECHANIC_ROLES.length, Number(defaultRoleCount) || 6)
    );
    const nextRoles = getDefaultRolesForTeamSize(safeDefaultCount);
    onChangeRoles?.(nextRoles, nextRoles.length);
  };

  return (
    <section
      aria-label="Team Role Configuration"
      data-testid="team-role-configuration"
      className="rounded-2xl bg-[#0d1422]/70 backdrop-blur-md border border-white/15 ring-1 ring-inset ring-white/10 p-4 sm:p-5 space-y-4 shadow-[0_12px_40px_rgba(0,0,0,0.45)]"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/10">
        <div>
          <div className="text-[10px] font-black uppercase tracking-[0.22em] text-amber-300">
            PokéDraft Rules · Battle Mechanics
          </div>
          <h2 className="font-display text-base sm:text-lg font-black uppercase tracking-tight text-white">
            TEAM ROLE CONFIGURATION
          </h2>
          <p className="text-[11px] text-slate-300/85 mt-0.5">
            Click any role or ability card below to automatically set your Pokémon slot count 1:1.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            data-testid="active-roles-counter"
            className={`px-3 py-1.5 rounded-full border text-xs font-mono-num font-bold ${
              hasActiveRoles
                ? 'bg-emerald-500/15 border-emerald-400/45 text-emerald-200'
                : 'bg-rose-500/15 border-rose-400/45 text-rose-200'
            }`}
          >
            {roleCount} / {BATTLE_MECHANIC_ROLES.length} Active Roles
          </span>

          {saving && (
            <span className="text-[11px] font-semibold text-amber-300 animate-pulse">
              Syncing...
            </span>
          )}

          {!readOnly ? (
            <button
              type="button"
              disabled={disabled}
              onPointerMove={handleGlowPointerMove}
              onPointerLeave={handleGlowPointerLeave}
              onClick={handleRestoreDefaults}
              style={{ '--glow-rgb': '251, 191, 36' }}
              className="pl-exchange-glow-surface inline-flex items-center gap-1.5 px-3.5 min-h-[44px] rounded-full bg-[#070b14]/65 border border-white/15 hover:border-amber-400/60 hover:bg-white/10 text-xs font-bold text-slate-100 hover:text-amber-200 cursor-pointer disabled:opacity-45 active:scale-[0.98] transition-all"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Restore Defaults
            </button>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-3 min-h-[44px] rounded-full bg-[#070b14]/60 border border-white/10 text-[11px] font-semibold text-slate-300">
              <Lock className="w-3.5 h-3.5" />
              Host Configured
            </span>
          )}
        </div>
      </div>

      {/* All 13 Battle-Mechanic Roles Selection Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
        {BATTLE_MECHANIC_ROLES.map((role) => {
          const isSelected = selectedSet.has(role.id);
          const slotIndex = cleanSelectedRoles.indexOf(role.id);
          const Icon = ROLE_ICON_MAP[role.id] || Sparkles;
          const catBadge = CATEGORY_BADGE_MAP[role.category] || CATEGORY_BADGE_MAP.stat;

          return (
            <button
              key={role.id}
              type="button"
              data-role-toggle={role.id}
              aria-pressed={isSelected}
              disabled={readOnly || disabled}
              onPointerMove={readOnly || disabled ? undefined : handleGlowPointerMove}
              onPointerLeave={readOnly || disabled ? undefined : handleGlowPointerLeave}
              onClick={() => toggleRole(role.id)}
              style={{ '--glow-rgb': isSelected ? '251, 191, 36' : '34, 211, 238' }}
              className={`pl-exchange-glow-surface group min-h-[44px] rounded-xl border p-3 text-left flex items-start gap-2.5 transition-all active:scale-[0.98] ${
                isSelected
                  ? 'bg-amber-400/15 border-amber-400/80 shadow-[0_0_18px_rgba(251,191,36,0.16)]'
                  : 'bg-[#070b14]/55 border-white/10 hover:border-cyan-300/45 hover:bg-[#131d33]/65 opacity-85'
              } ${readOnly ? 'cursor-default' : 'cursor-pointer disabled:opacity-50'}`}
            >
              <div
                className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 transition-colors ${
                  isSelected
                    ? 'bg-amber-400 text-slate-950 border-amber-300'
                    : 'bg-slate-900/90 text-slate-400 border-white/15'
                }`}
              >
                {isSelected ? <Check className="w-3.5 h-3.5 stroke-[3]" /> : <Icon className="w-3.5 h-3.5" />}
              </div>

              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center justify-between gap-1.5">
                  <span
                    className={`text-xs font-extrabold truncate ${
                      isSelected ? 'text-amber-200' : 'text-slate-100'
                    }`}
                  >
                    {role.label}
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
                    {isSelected && slotIndex >= 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-400/20 border border-amber-400/40 text-[9px] font-mono-num font-black text-amber-300">
                        #{slotIndex + 1}
                      </span>
                    )}
                    <span
                      className={`px-1.5 py-0.5 rounded border text-[9px] font-bold ${catBadge.cls}`}
                    >
                      {catBadge.label}
                    </span>
                  </div>
                </div>
                <p className="text-[11px] text-slate-300/80 leading-snug line-clamp-2">
                  {role.description}
                </p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Single Compact Inline Guardrail Hint Only When 0 Roles Are Selected */}
      {!hasActiveRoles && (
        <div
          role="alert"
          data-testid="min-role-hint"
          className="rounded-xl bg-rose-500/15 border border-rose-400/45 px-3.5 py-2.5 text-xs font-semibold text-rose-200"
        >
          Select at least 1 role above to start the draft.
        </div>
      )}

      {/* Live Preview of Selected Match Slots */}
      <div className="rounded-xl bg-[#070b14]/55 backdrop-blur-sm border border-white/10 p-3.5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-extrabold uppercase tracking-wider text-slate-300">
          <span>MATCH ROLE SLOTS PREVIEW</span>
          <span className="font-mono-num text-amber-300">
            {roleCount} {roleCount === 1 ? 'slot' : 'slots'}/player · {totalPicks} total picks · {roleCount} {roleCount === 1 ? 'round' : 'rounds'}
          </span>
        </div>

        {cleanSelectedRoles.length === 0 ? (
          <div className="text-xs text-slate-400">
            No active roles selected yet. Click any role card above or press Restore Defaults.
          </div>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {cleanSelectedRoles.map((roleId, idx) => {
              const role = BATTLE_MECHANIC_ROLES.find((r) => r.id === roleId);
              return (
                <span
                  key={roleId}
                  title={`Match Slot #${idx + 1}: ${role?.label || roleId}`}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border bg-amber-400/15 border-amber-400/45 text-amber-200 text-[11px] font-bold"
                >
                  <span className="font-mono-num text-[9px] text-amber-300">
                    #{idx + 1}
                  </span>
                  <span>{role?.label || roleId}</span>
                </span>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
