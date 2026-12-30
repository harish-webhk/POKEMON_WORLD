import { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { calculateTypeEffectiveness } from '../utils/typeEffectiveness.js';
import { TypeBadge } from './PokemonTypes.jsx';

export default function PokemonWeaknesses({
  primaryType,
  secondaryType,
  typeMatrix,
  compact = false,
}) {
  const [showNormal, setShowNormal] = useState(false);

  const effectiveness = useMemo(() => {
    const types = [primaryType, secondaryType].filter(Boolean);
    if (types.length === 0 || !typeMatrix || typeMatrix.matrix.size === 0) {
      return null;
    }
    return calculateTypeEffectiveness(types, typeMatrix);
  }, [primaryType, secondaryType, typeMatrix]);

  if (!effectiveness) {
    return (
      <p className="text-xs text-slate-500">
        Type effectiveness data unavailable.
      </p>
    );
  }

  if (compact) {
    return (
      <div className="flex flex-wrap gap-1">
        {effectiveness.allWeaknesses.slice(0, 4).map(({ type, multiplier }) => (
          <TypeBadge key={type} type={type} multiplier={multiplier} size="sm" />
        ))}
      </div>
    );
  }

  const sections = [
    {
      title: 'Weaknesses · Super Effective (2× / 4×)',
      items: effectiveness.allWeaknesses.map((w) => ({
        type: w.type,
        multiplier: w.multiplier,
      })),
      emptyText: 'No type weaknesses',
      boxClass: 'bg-rose-950/20 border-rose-500/35',
      titleClass: 'text-rose-300',
    },
    {
      title: 'Resistances · Not Very Effective (0.5× / 0.25×)',
      items: effectiveness.allResistances.map((r) => ({
        type: r.type,
        multiplier: r.multiplier,
      })),
      emptyText: 'No type resistances',
      boxClass: 'bg-emerald-950/20 border-emerald-500/35',
      titleClass: 'text-emerald-300',
    },
    {
      title: 'Immunities · No Effect (0×)',
      items: effectiveness.immunities.map((type) => ({ type, multiplier: 0 })),
      emptyText: 'None',
      boxClass: 'bg-[#080D18]/90 border-slate-800',
      titleClass: 'text-slate-300',
    },
  ];

  const neutralTypes = effectiveness.neutral || [];

  return (
    <div className="space-y-3">
      {sections.map((section) => (
        <div
          key={section.title}
          className={`rounded-xl border p-3.5 ${section.boxClass}`}
        >
          <div className={`text-[11px] font-bold uppercase tracking-wider mb-2 ${section.titleClass}`}>
            {section.title}
          </div>
          {section.items.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {section.items.map((item) => (
                <TypeBadge
                  key={item.type}
                  type={item.type}
                  multiplier={item.multiplier}
                  size="sm"
                />
              ))}
            </div>
          ) : (
            <span className="text-xs text-slate-500">{section.emptyText}</span>
          )}
        </div>
      ))}

      {neutralTypes.length > 0 && (
        <div className="rounded-xl bg-[#080D18]/80 border border-slate-800/80 px-3.5 py-2.5">
          <button
            type="button"
            onClick={() => setShowNormal((v) => !v)}
            className="w-full flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-400 hover:text-slate-200 cursor-pointer"
          >
            <span>Normal Effectiveness (1×) · {neutralTypes.length} Types</span>
            {showNormal ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
          {showNormal && (
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {neutralTypes.map((type) => (
                <TypeBadge key={type} type={type} multiplier={1} size="sm" />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
