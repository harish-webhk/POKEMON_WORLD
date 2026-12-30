import { useMemo, useState } from 'react';
import { ArrowUpDown, Search } from 'lucide-react';
import { TypeBadge } from './PokemonTypes.jsx';

const DAMAGE_CLASS_STYLES = {
  physical: 'bg-orange-500/15 text-orange-300 border-orange-500/35',
  special: 'bg-sky-500/15 text-sky-300 border-sky-500/35',
  status: 'bg-slate-700/45 text-slate-300 border-slate-600/55',
};

const METHOD_LABELS = {
  'level-up': 'Level Up',
  machine: 'TM / HM',
  tm: 'TM',
  hm: 'HM',
  egg: 'Egg Move',
  tutor: 'Tutor',
};

const PAGE_SIZE = 60;

function getEntryMethod(entry) {
  return entry?.primary_learn_method || entry?.learn_method || 'other';
}

function getEntryMethodsList(entry) {
  if (Array.isArray(entry?.learn_methods) && entry.learn_methods.length > 0) {
    return entry.learn_methods;
  }
  const single = entry?.primary_learn_method || entry?.learn_method;
  return single ? [single] : [];
}

function getEntryLevel(entry) {
  return Number(entry?.level_learned_at ?? entry?.level_learned ?? 0);
}

function formatMethodBadge(entry) {
  const method = getEntryMethod(entry);
  const lvl = getEntryLevel(entry);
  if (method === 'level-up') {
    return lvl > 0 ? `Lv. ${lvl}` : 'Lv. 1';
  }
  return METHOD_LABELS[method] || String(method || '—').replace(/-/g, ' ');
}

export default function PokemonMoves({ moves = [] }) {
  const [search, setSearch] = useState('');
  const [damageClass, setDamageClass] = useState('all');
  const [learnMethod, setLearnMethod] = useState('all');
  const [sortBy, setSortBy] = useState('learn'); // 'learn' | 'name' | 'power' | 'accuracy' | 'pp'
  const [sortDir, setSortDir] = useState('asc');
  const [showAll, setShowAll] = useState(false);

  const availableMethods = useMemo(() => {
    const set = new Set();
    for (const entry of moves) {
      for (const method of getEntryMethodsList(entry)) {
        set.add(method);
      }
    }
    return Array.from(set).sort();
  }, [moves]);

  const toggleSort = (col) => {
    if (sortBy === col) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(col);
      setSortDir(col === 'power' || col === 'accuracy' || col === 'pp' ? 'desc' : 'asc');
    }
  };

  const filteredMoves = useMemo(() => {
    const query = search.trim().toLowerCase();
    const dir = sortDir === 'asc' ? 1 : -1;

    return moves
      .filter((entry) => {
        const move = entry.moves || entry;
        if (!move) return false;
        if (
          query &&
          !(move.display_name || '').toLowerCase().includes(query) &&
          !(move.name || '').toLowerCase().includes(query) &&
          !(move.type_name || '').toLowerCase().includes(query)
        ) {
          return false;
        }
        if (damageClass !== 'all' && move.damage_class !== damageClass) {
          return false;
        }
        if (
          learnMethod !== 'all' &&
          !getEntryMethodsList(entry).includes(learnMethod)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        const ma = a.moves || a;
        const mb = b.moves || b;
        if (sortBy === 'name') {
          return dir * (ma.display_name || ma.name || '').localeCompare(mb.display_name || mb.name || '');
        }
        if (sortBy === 'power') {
          return dir * (Number(ma.power ?? -1) - Number(mb.power ?? -1));
        }
        if (sortBy === 'accuracy') {
          return dir * (Number(ma.accuracy ?? -1) - Number(mb.accuracy ?? -1));
        }
        if (sortBy === 'pp') {
          return dir * (Number(ma.pp ?? -1) - Number(mb.pp ?? -1));
        }
        const mA = getEntryMethod(a);
        const mB = getEntryMethod(b);
        if (mA === 'level-up' && mB !== 'level-up') return -1;
        if (mA !== 'level-up' && mB === 'level-up') return 1;
        const lvlDiff = getEntryLevel(a) - getEntryLevel(b);
        if (lvlDiff !== 0) return dir * lvlDiff;
        return (ma.display_name || '').localeCompare(mb.display_name || '');
      });
  }, [moves, search, damageClass, learnMethod, sortBy, sortDir]);

  const visibleMoves = showAll ? filteredMoves : filteredMoves.slice(0, PAGE_SIZE);
  const hasMore = filteredMoves.length > PAGE_SIZE;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search moves by name or type..."
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#080D18] border border-slate-800 text-xs sm:text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#20E6F0]/60"
          />
        </div>

        <select
          value={damageClass}
          onChange={(e) => setDamageClass(e.target.value)}
          aria-label="Filter moves by category"
          className="px-3 py-2 rounded-xl bg-[#080D18] border border-slate-800 text-xs font-semibold text-slate-200 focus:outline-none focus:border-[#20E6F0]/60"
        >
          <option value="all">All Categories</option>
          <option value="physical">Physical</option>
          <option value="special">Special</option>
          <option value="status">Status</option>
        </select>

        <select
          value={learnMethod}
          onChange={(e) => setLearnMethod(e.target.value)}
          aria-label="Filter moves by learn method"
          className="px-3 py-2 rounded-xl bg-[#080D18] border border-slate-800 text-xs font-semibold text-slate-200 focus:outline-none focus:border-[#20E6F0]/60"
        >
          <option value="all">All Methods ({moves.length})</option>
          {availableMethods.map((method) => (
            <option key={method} value={method}>
              {METHOD_LABELS[method] || method}
            </option>
          ))}
        </select>
      </div>

      <div className="rounded-xl border border-slate-800 bg-[#080D18]/90 overflow-hidden">
        <div className="max-h-[420px] overflow-y-auto overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 z-10 bg-[#0D1422] border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
              <tr>
                <th className="py-2.5 px-3 font-semibold">
                  <button type="button" onClick={() => toggleSort('name')} className="inline-flex items-center gap-1 hover:text-white cursor-pointer">
                    Name <ArrowUpDown className="w-3 h-3 opacity-60" />
                  </button>
                </th>
                <th className="py-2.5 px-2 font-semibold">Type</th>
                <th className="py-2.5 px-2 font-semibold">Cat.</th>
                <th className="py-2.5 px-2 font-semibold text-right">
                  <button type="button" onClick={() => toggleSort('power')} className="inline-flex items-center gap-1 hover:text-white cursor-pointer">
                    Pow <ArrowUpDown className="w-3 h-3 opacity-60" />
                  </button>
                </th>
                <th className="py-2.5 px-2 font-semibold text-right">
                  <button type="button" onClick={() => toggleSort('accuracy')} className="inline-flex items-center gap-1 hover:text-white cursor-pointer">
                    Acc <ArrowUpDown className="w-3 h-3 opacity-60" />
                  </button>
                </th>
                <th className="py-2.5 px-2 font-semibold text-right">
                  <button type="button" onClick={() => toggleSort('pp')} className="inline-flex items-center gap-1 hover:text-white cursor-pointer">
                    PP <ArrowUpDown className="w-3 h-3 opacity-60" />
                  </button>
                </th>
                <th className="py-2.5 px-2 font-semibold text-right">Pri</th>
                <th className="py-2.5 px-3 font-semibold">
                  <button type="button" onClick={() => toggleSort('learn')} className="inline-flex items-center gap-1 hover:text-white cursor-pointer">
                    Method <ArrowUpDown className="w-3 h-3 opacity-60" />
                  </button>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 text-xs">
              {visibleMoves.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-6 text-center text-slate-500">
                    No moves match the current filter.
                  </td>
                </tr>
              ) : (
                visibleMoves.map((entry, idx) => {
                  const move = entry.moves || entry;
                  const classBadge =
                    DAMAGE_CLASS_STYLES[move.damage_class] ||
                    DAMAGE_CLASS_STYLES.status;
                  const description =
                    move.short_effect || move.effect_short || move.flavor_text || move.effect;
                  const powerDisplay =
                    move.power !== null && move.power !== undefined
                      ? move.power
                      : move.damage_class === 'status'
                        ? '—'
                        : 'Var.';

                  return (
                    <tr
                      key={`${move.id || move.name || move.display_name}-${idx}`}
                      className="odd:bg-slate-900/20 hover:bg-cyan-500/[0.06] transition-colors"
                    >
                      <td className="py-2.5 px-3 max-w-[240px]">
                        <div className="font-semibold text-slate-100">
                          {move.display_name || move.name}
                        </div>
                        {description && (
                          <div className="text-[11px] text-slate-400 line-clamp-1 mt-0.5" title={description}>
                            {description}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-2">
                        <TypeBadge type={move.type_name} size="sm" />
                      </td>
                      <td className="py-2.5 px-2">
                        <span
                          className={`inline-block px-2 py-0.5 rounded border text-[11px] font-medium capitalize ${classBadge}`}
                        >
                          {move.damage_class}
                        </span>
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono-num text-slate-200">
                        {powerDisplay}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono-num text-slate-300">
                        {move.accuracy ? `${move.accuracy}%` : '—'}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono-num text-slate-300">
                        {move.pp ?? '—'}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono-num text-slate-300">
                        {move.priority > 0 ? `+${move.priority}` : move.priority ?? 0}
                      </td>
                      <td className="py-2.5 px-3 text-slate-300 font-mono-num whitespace-nowrap">
                        {formatMethodBadge(entry)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {hasMore && (
        <div className="flex items-center justify-between text-[11px] text-slate-400 px-1">
          <span>
            Showing {visibleMoves.length} of {filteredMoves.length} matching moves
          </span>
          <button
            type="button"
            onClick={() => setShowAll((prev) => !prev)}
            className="font-bold text-[#20E6F0] hover:underline cursor-pointer"
          >
            {showAll ? `Collapse to Top ${PAGE_SIZE}` : `Show All ${filteredMoves.length} Moves`}
          </button>
        </div>
      )}
    </div>
  );
}
