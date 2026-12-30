import { Sparkles } from 'lucide-react';
import { MAX_POKEDRAFT_TEAM_SIZE } from '../../utils/matchConfig.js';

/**
 * Read-only Team Size summary card whose slot count is automatically derived 1:1
 * from the active Battle-Mechanic Roles clicked in TeamRoleConfigPanel (0–13).
 */
export default function DynamicTeamSizeSelector({
  teamSize = null,
  activeRolesCount = 6,
  totalAvailableRoles = MAX_POKEDRAFT_TEAM_SIZE,
  playerCount = 2,
  compact = false,
}) {
  const safeRoleCount = Math.max(
    0,
    Math.min(
      Number(totalAvailableRoles) || MAX_POKEDRAFT_TEAM_SIZE,
      Number.isFinite(Number(activeRolesCount))
        ? Number(activeRolesCount)
        : Number(teamSize ?? 0)
    )
  );
  const effectivePlayers = Math.max(2, Number(playerCount) || 2);
  const totalPicks = safeRoleCount * effectivePlayers;
  const hasRoles = safeRoleCount >= 1;

  return (
    <div
      data-testid="dynamic-team-size-selector"
      className={`rounded-xl bg-[#070b14]/55 backdrop-blur-sm border border-white/10 ${
        compact ? 'p-3.5 space-y-2' : 'p-4 space-y-2.5'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-extrabold uppercase tracking-[0.18em]">
        <span className="text-slate-300 flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
          TEAM SIZE (AUTO-SET BY ROLES)
        </span>
        <span
          className={`font-mono-num px-2 py-0.5 rounded-full border text-[10px] font-bold ${
            hasRoles
              ? 'bg-cyan-500/15 border-cyan-400/35 text-cyan-200'
              : 'bg-rose-500/15 border-rose-400/40 text-rose-200'
          }`}
        >
          1:1 Synced
        </span>
      </div>

      <div
        data-testid="auto-team-size-count"
        className={`font-display text-2xl sm:text-[26px] font-black tracking-tight leading-tight ${
          hasRoles
            ? 'bg-gradient-to-r from-amber-200 via-yellow-100 to-cyan-300 bg-clip-text text-transparent drop-shadow-[0_0_16px_rgba(56,189,248,0.28)]'
            : 'text-rose-300'
        }`}
      >
        {safeRoleCount} Pokémon / Player
      </div>

      <div
        data-testid="auto-team-size-subtext"
        className="text-xs font-mono-num text-slate-300 leading-relaxed"
      >
        {hasRoles ? (
          <>
            <strong className="text-amber-200">
              {safeRoleCount} Active {safeRoleCount === 1 ? 'Role' : 'Roles'}
            </strong>
            {' • '}
            <strong className="text-cyan-200">{totalPicks} Total Picks</strong>
            {' • '}
            <strong className="text-slate-100">
              {safeRoleCount} {safeRoleCount === 1 ? 'Round' : 'Rounds'}
            </strong>
          </>
        ) : (
          <span className="text-rose-200 font-sans font-semibold">
            Select at least 1 role above to start the draft.
          </span>
        )}
      </div>
    </div>
  );
}
