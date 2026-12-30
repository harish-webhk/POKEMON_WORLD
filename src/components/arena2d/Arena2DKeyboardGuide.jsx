import { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Keyboard,
  Pause,
  Play,
  Repeat,
  Shield,
} from 'lucide-react';
import { TypeBadge } from '../PokemonTypes.jsx';

function MoveKeycap({ symbol, label, pressed = false }) {
  return (
    <div
      aria-label={`Movement key ${label}`}
      className={`w-10 h-10 rounded-lg border-b-[3px] border flex flex-col items-center justify-center select-none transition-all ${
        pressed
          ? 'bg-emerald-400 text-slate-950 border-emerald-200 translate-y-[1px] shadow-[0_0_14px_rgba(52,211,153,0.7)]'
          : 'bg-slate-900 text-slate-100 border-slate-600/80 shadow-inner'
      }`}
      title={label}
    >
      <span className="font-mono-num font-black text-sm">{symbol}</span>
    </div>
  );
}

/**
 * Compact, collapsible keycap-style controls guide synced live to the active Pokémon.
 */
export default function Arena2DKeyboardGuide({
  guide,
  pressedMovementKeys = null,
  onTriggerAction = null,
  defaultExpanded = true,
}) {
  const [expanded, setExpanded] = useState(defaultExpanded);

  if (!guide) return null;

  const isPressed = (key) => Boolean(pressedMovementKeys?.has?.(key));

  return (
    <section
      aria-label="Arena 3D Keyboard Controls Guide"
      className="rounded-xl bg-slate-950/90 border border-slate-800/90 px-3 py-2.5 space-y-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[11px] font-black uppercase tracking-wider text-slate-200">
          <Keyboard className="w-3.5 h-3.5 text-amber-300 shrink-0" />
          <span>Keyboard Controls</span>
          <span className="hidden sm:inline text-slate-500">·</span>
          <span className="text-sky-300 font-bold normal-case tracking-normal">
            {guide.activePokemonName}
          </span>
        </div>

        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((prev) => !prev)}
          className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10px] font-bold uppercase tracking-wider text-slate-300 inline-flex items-center gap-1 cursor-pointer"
        >
          {expanded ? (
            <>
              <ChevronUp className="w-3 h-3" />
              Hide Controls
            </>
          ) : (
            <>
              <ChevronDown className="w-3 h-3" />
              Show Controls
            </>
          )}
        </button>
      </div>

      {expanded && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 pt-1.5 border-t border-slate-800/80 items-start">
          {/* MOVEMENT CLUSTER (W A S D) */}
          <div className="lg:col-span-3 flex flex-col items-center sm:items-start gap-1.5">
            <div className="text-[10px] font-black uppercase tracking-widest text-emerald-300">
              MOVEMENT
            </div>
            <div className="flex flex-col items-center gap-1 bg-slate-900/70 border border-slate-800 rounded-xl p-2">
              <MoveKeycap
                symbol="W"
                label="Move Up (W)"
                pressed={isPressed('w')}
              />
              <div className="flex items-center gap-1">
                <MoveKeycap
                  symbol="A"
                  label="Move Left (A)"
                  pressed={isPressed('a')}
                />
                <MoveKeycap
                  symbol="S"
                  label="Move Down (S)"
                  pressed={isPressed('s')}
                />
                <MoveKeycap
                  symbol="D"
                  label="Move Right (D)"
                  pressed={isPressed('d')}
                />
              </div>
              <span className="text-[9px] text-slate-400 font-semibold mt-0.5">
                W A S D Move &amp; Diagonal
              </span>
            </div>
          </div>

          {/* BATTLE ACTION KEYCAPS */}
          <div className="lg:col-span-9 space-y-1.5">
            <div className="text-[10px] font-black uppercase tracking-widest text-amber-300">
              BATTLE
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-1.5">
              {/* I / J / K / L Move Shortcuts */}
              {guide.moves.map((mv) => (
                <button
                  key={mv.keyLabel}
                  type="button"
                  disabled={mv.disabled || !onTriggerAction}
                  onClick={() =>
                    onTriggerAction?.({
                      type: 'attack',
                      moveIndex: mv.moveIndex,
                      keyLabel: mv.keyLabel,
                    })
                  }
                  className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 text-left transition-all ${
                    !mv.hasMove
                      ? 'bg-slate-950/60 border-slate-800/70 opacity-45 cursor-not-allowed'
                      : mv.disabled
                        ? 'bg-slate-900/80 border-slate-800 opacity-65 cursor-not-allowed'
                        : 'bg-slate-900 hover:bg-slate-800 border-slate-700 hover:border-amber-400/70 cursor-pointer'
                  }`}
                >
                  <kbd className="w-7 h-7 rounded-md bg-slate-950 border border-b-2 border-slate-600 text-[11px] font-mono-num font-black text-amber-300 flex items-center justify-center shrink-0">
                    {mv.keyLabel}
                  </kbd>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[11px] font-bold text-white truncate">{mv.name}</span>
                    </div>
                    <div className="flex items-center justify-between gap-1.5 mt-0.5">
                      {mv.type ? (
                        <TypeBadge type={mv.type} size="xs" />
                      ) : (
                        <span className="text-[9px] uppercase text-slate-500 font-bold">
                          Disabled
                        </span>
                      )}
                      {mv.hasMove && (
                        <span className="font-mono-num text-[9px] font-bold text-slate-300 shrink-0">
                          {mv.cooldownRemainingMs > 0
                            ? `${(mv.cooldownRemainingMs / 1000).toFixed(1)}s`
                            : `${mv.pp}/${mv.maxPp} PP`}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              ))}

              {/* H — Protect / Shield */}
              <button
                type="button"
                disabled={guide.protect.disabled || !onTriggerAction}
                onClick={() => onTriggerAction?.({ type: 'protect', keyLabel: 'H' })}
                className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 text-left transition-all ${
                  guide.protect.disabled
                    ? 'bg-slate-900/80 border-slate-800 opacity-60 cursor-not-allowed'
                    : 'bg-slate-900 hover:bg-slate-800 border-cyan-500/45 hover:border-cyan-400 cursor-pointer'
                }`}
              >
                <kbd className="w-7 h-7 rounded-md bg-slate-950 border border-b-2 border-cyan-500/60 text-[11px] font-mono-num font-black text-cyan-300 flex items-center justify-center shrink-0">
                  H
                </kbd>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1 text-[11px] font-bold text-white">
                    <Shield className="w-3 h-3 text-cyan-300 shrink-0" />
                    <span className="truncate">Protect</span>
                  </div>
                  <div className="text-[9px] font-mono-num text-cyan-200/80">
                    {guide.protect.activeMs > 0
                      ? 'ACTIVE SHIELD'
                      : guide.protect.cooldownMs > 0
                        ? `CD ${(guide.protect.cooldownMs / 1000).toFixed(1)}s`
                        : 'Guard Barrier'}
                  </div>
                </div>
              </button>

              {/* Q — Switch Pokémon */}
              <button
                type="button"
                disabled={guide.switchAction.disabled || !onTriggerAction}
                onClick={() => onTriggerAction?.({ type: 'switch', keyLabel: 'Q' })}
                className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 text-left transition-all ${
                  guide.switchAction.disabled
                    ? 'bg-slate-900/80 border-slate-800 opacity-60 cursor-not-allowed'
                    : 'bg-slate-900 hover:bg-slate-800 border-emerald-500/45 hover:border-emerald-400 cursor-pointer'
                }`}
              >
                <kbd className="w-7 h-7 rounded-md bg-slate-950 border border-b-2 border-emerald-500/60 text-[11px] font-mono-num font-black text-emerald-300 flex items-center justify-center shrink-0">
                  Q
                </kbd>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1 text-[11px] font-bold text-white">
                    <Repeat className="w-3 h-3 text-emerald-300 shrink-0" />
                    <span className="truncate">Switch Pokémon</span>
                  </div>
                  <div className="text-[9px] text-slate-300 truncate">
                    {guide.switchAction.cooldownMs > 0
                      ? `CD ${(guide.switchAction.cooldownMs / 1000).toFixed(1)}s`
                      : guide.switchAction.nextPokemonName
                        ? `Next: ${guide.switchAction.nextPokemonName}`
                        : 'No Healthy Bench'}
                  </div>
                </div>
              </button>

              {/* SPACE — Pause / Resume */}
              <button
                type="button"
                disabled={guide.pause.disabled || !onTriggerAction}
                onClick={() => onTriggerAction?.({ type: 'pause', keyLabel: 'SPACE' })}
                className="sm:col-span-2 flex items-center gap-2 rounded-lg border border-slate-700 hover:border-amber-400/70 bg-slate-900 hover:bg-slate-800 px-2.5 py-1.5 text-left transition-all disabled:opacity-55 cursor-pointer"
              >
                <kbd className="px-2.5 h-7 rounded-md bg-slate-950 border border-b-2 border-slate-600 text-[10px] font-mono-num font-black text-slate-100 flex items-center justify-center shrink-0">
                  SPACE
                </kbd>
                <div className="min-w-0 flex-1 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold text-white">
                    {guide.pause.paused ? (
                      <Play className="w-3 h-3 text-emerald-400 shrink-0" />
                    ) : (
                      <Pause className="w-3 h-3 text-amber-300 shrink-0" />
                    )}
                    <span>{guide.pause.paused ? 'Resume Battle' : 'Pause / Resume'}</span>
                  </div>
                  <span className="text-[9px] font-mono-num uppercase font-bold text-slate-400">
                    {guide.pause.paused ? 'PAUSED' : 'RUNNING'}
                  </span>
                </div>
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
