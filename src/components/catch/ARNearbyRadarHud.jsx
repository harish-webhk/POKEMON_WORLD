import { Compass, Footprints, Radar, RefreshCw, Sparkles } from 'lucide-react';
import {
  AR_SPAWN_MAX_RADIUS_M,
  formatCompassCardinal,
  normalizeAngleDelta,
} from '../../catch/arRadarSpawner.js';

export default function ARNearbyRadarHud({
  spawns = [],
  activeSpawnUid = null,
  headingDeg = 0,
  gpsStatus = 'simulated',
  coords = null,
  onSelectSpawn,
  onSimulateWalk,
  onRefreshSpawns,
}) {
  const radarSize = 138;
  const center = radarSize / 2;
  const maxBlipRadius = center - 14;

  return (
    <aside
      aria-label="Nearby AR Pokémon Radar"
      className="w-[238px] sm:w-[258px] rounded-2xl bg-[#081222]/85 backdrop-blur-md border border-cyan-400/50 p-3 shadow-[0_0_32px_rgba(0,0,0,0.55)] space-y-2.5"
    >
      {/* Radar Title + GPS Badge */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest text-cyan-200">
          <Radar className="w-3.5 h-3.5 text-cyan-300 animate-pulse" />
          <span>NEARBY AR RADAR</span>
        </div>
        <span
          className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase border ${
            gpsStatus === 'live'
              ? 'bg-emerald-500/20 border-emerald-400/55 text-emerald-200'
              : 'bg-amber-500/20 border-amber-400/55 text-amber-200'
          }`}
        >
          {gpsStatus === 'live' ? 'GPS LIVE' : 'GPS SIM'}
        </span>
      </div>

      {/* Circular Glowing Radar Display */}
      <div className="flex items-center justify-center">
        <div
          className="relative rounded-full bg-[#06101E]/95 border-2 border-cyan-400/55 shadow-[inset_0_0_26px_rgba(34,211,238,0.25),0_0_20px_rgba(34,211,238,0.18)] overflow-hidden"
          style={{ width: radarSize, height: radarSize }}
        >
          {/* Range Rings & Crosshairs */}
          <svg
            viewBox={`0 0 ${radarSize} ${radarSize}`}
            className="absolute inset-0 w-full h-full pointer-events-none"
            aria-hidden="true"
          >
            <circle cx={center} cy={center} r={maxBlipRadius * 0.35} fill="none" stroke="rgba(34,211,238,0.22)" strokeWidth="1" />
            <circle cx={center} cy={center} r={maxBlipRadius * 0.68} fill="none" stroke="rgba(34,211,238,0.22)" strokeWidth="1" />
            <circle cx={center} cy={center} r={maxBlipRadius} fill="none" stroke="rgba(34,211,238,0.28)" strokeWidth="1" />
            <line x1={center} y1="6" x2={center} y2={radarSize - 6} stroke="rgba(34,211,238,0.16)" strokeWidth="1" />
            <line x1="6" y1={center} x2={radarSize - 6} y2={center} stroke="rgba(34,211,238,0.16)" strokeWidth="1" />

            {/* Player Facing Direction Cone (always pointing UP on radar, spawns rotate relative to heading) */}
            <path
              d={`M ${center} ${center} L ${center - 30} 10 A ${center - 10} ${center - 10} 0 0 1 ${center + 30} 10 Z`}
              fill="rgba(34, 211, 238, 0.22)"
              stroke="rgba(103, 232, 249, 0.55)"
              strokeWidth="1"
            />
            <circle cx={center} cy={center} r="4" fill="#22D3EE" />
          </svg>

          {/* Compass Facing Indicator */}
          <span className="pointer-events-none absolute top-1 left-1/2 -translate-x-1/2 text-[9px] font-mono-num font-black text-cyan-200 bg-slate-950/75 px-1 rounded">
            {formatCompassCardinal(headingDeg)} {Math.round(headingDeg)}°
          </span>

          {/* Spawned Pokémon Blips */}
          {spawns.map((sp) => {
            const relDeg = normalizeAngleDelta(sp.bearingDeg, headingDeg);
            const relRad = ((relDeg - 90) * Math.PI) / 180;
            const normDist = Math.min(1, Math.max(0.18, sp.distanceMeters / AR_SPAWN_MAX_RADIUS_M));
            const r = normDist * maxBlipRadius;
            const x = center + Math.cos(relRad) * r;
            const y = center + Math.sin(relRad) * r;
            const isSelected = sp.encounterUid === activeSpawnUid;
            const dotColor = sp.isShiny ? '#FDE047' : sp.rarityMeta?.color || '#4ADE80';

            return (
              <button
                key={sp.encounterUid}
                type="button"
                onClick={() => onSelectSpawn?.(sp)}
                title={`${sp.display_name} • ${sp.distanceMeters}m ${sp.cardinal}`}
                style={{ left: x - 6, top: y - 6 }}
                className={`absolute w-3 h-3 rounded-full transition-transform cursor-pointer ${
                  isSelected ? 'scale-150 ring-2 ring-white z-10' : 'hover:scale-125'
                }`}
              >
                <span
                  className="block w-full h-full rounded-full animate-pulse"
                  style={{
                    backgroundColor: dotColor,
                    boxShadow: `0 0 10px ${dotColor}`,
                  }}
                />
              </button>
            );
          })}
        </div>
      </div>

      {/* Clickable Nearby Spawn List */}
      <div className="space-y-1 max-h-[126px] overflow-y-auto pr-0.5">
        {spawns.map((sp) => {
          const isSelected = sp.encounterUid === activeSpawnUid;
          return (
            <button
              key={sp.encounterUid}
              type="button"
              onClick={() => onSelectSpawn?.(sp)}
              className={`w-full flex items-center justify-between gap-2 px-2 py-1 rounded-lg border text-left text-[11px] transition-all cursor-pointer ${
                isSelected
                  ? 'bg-cyan-500/20 border-cyan-300/75 text-white'
                  : 'bg-slate-950/65 border-slate-800 hover:border-cyan-400/50 text-slate-300'
              }`}
            >
              <span className="flex items-center gap-1.5 min-w-0 font-bold truncate">
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: sp.isShiny ? '#FDE047' : sp.rarityMeta?.color || '#4ADE80' }}
                />
                <span className="truncate">{sp.display_name}</span>
                {sp.isShiny && <Sparkles className="w-3 h-3 text-amber-300 shrink-0" />}
              </span>
              <span className="font-mono-num text-[10px] font-bold text-cyan-300 shrink-0">
                {sp.distanceMeters}m {sp.cardinal}
              </span>
            </button>
          );
        })}
      </div>

      {/* GPS Coords + Desktop Walk & Refresh Actions */}
      <div className="pt-1.5 border-t border-slate-800/80 space-y-1.5">
        {coords && (
          <div className="flex items-center justify-between text-[9px] font-mono-num text-slate-400">
            <span className="inline-flex items-center gap-1">
              <Compass className="w-3 h-3 text-cyan-400" />
              {coords.lat.toFixed(4)}, {coords.lng.toFixed(4)}
            </span>
            <span>{spawns.length} nearby</span>
          </div>
        )}
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={onSimulateWalk}
            className="py-1 px-2 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-700 hover:border-emerald-400/60 text-[10px] font-bold text-emerald-200 inline-flex items-center justify-center gap-1 cursor-pointer"
            title="Move 35m forward to trigger real GPS respawn"
          >
            <Footprints className="w-3 h-3" />
            <span>Walk +35m</span>
          </button>
          <button
            type="button"
            onClick={onRefreshSpawns}
            className="py-1 px-2 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-700 hover:border-cyan-400/60 text-[10px] font-bold text-cyan-200 inline-flex items-center justify-center gap-1 cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" />
            <span>Rescan</span>
          </button>
        </div>
      </div>
    </aside>
  );
}
