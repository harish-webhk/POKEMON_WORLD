import { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  FileText,
  History,
  Orbit,
  Search,
  Sparkles,
  Trophy,
  Zap,
} from 'lucide-react';
import { playCapsuleSelect, playTabSwitch } from '../../audio/exchangeSfx.ts';
import {
  handleGlowPointerLeave,
  handleGlowPointerMove,
} from './exchangeCapsuleHelpers.js';

function normalizeTradeMode(mode) {
  const m = String(mode || '').toLowerCase();
  if (m.includes('wonder')) return 'wonder';
  if (m.includes('gts')) return 'gts';
  if (m.includes('direct') || m.includes('1v1') || m.includes('link')) return 'direct';
  return 'wonder';
}

function getModeBadgeProps(mode) {
  const norm = normalizeTradeMode(mode);
  if (norm === 'gts') {
    return {
      label: 'GTS',
      cls: 'bg-cyan-500/20 border-cyan-400/55 text-cyan-200',
    };
  }
  if (norm === 'direct') {
    return {
      label: '1V1',
      cls: 'bg-indigo-500/20 border-indigo-400/55 text-indigo-200',
    };
  }
  return {
    label: 'WONDER',
    cls: 'bg-violet-500/20 border-violet-400/55 text-violet-200',
  };
}

function getModeDisplayTitle(normMode) {
  if (normMode === 'gts') return 'GTS';
  if (normMode === 'direct') return '1V1 LINK';
  return 'WONDER TRADE';
}

export default function TradeHistoryTab({ historyList, formatShortTime, onViewReceipt }) {
  const [modeFilter, setModeFilter] = useState('all'); // 'all' | 'received' | 'sent' | 'gts' | 'direct' | 'wonder' | 'evolutions'
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState('newest'); // 'newest' | 'oldest' | 'cp_gain'

  const kpis = useMemo(() => {
    const total = historyList.length;
    const evolutions = historyList.filter((h) => Boolean(h.evolvedTo)).length;
    const shinies = historyList.filter((h) => Boolean(h.receivedPokemon?.is_shiny)).length;

    const counts = { wonder: 0, gts: 0, direct: 0 };
    historyList.forEach((h) => {
      const norm = normalizeTradeMode(h.mode);
      counts[norm] = (counts[norm] || 0) + 1;
    });

    let favKey = 'wonder';
    let favCount = 0;
    Object.entries(counts).forEach(([k, v]) => {
      if (v > favCount) {
        favKey = k;
        favCount = v;
      }
    });

    const shinyRate = total > 0 ? Math.round((shinies / total) * 100) : 0;
    return {
      total,
      evolutions,
      shinies,
      shinyRate,
      favLabel: total > 0 ? getModeDisplayTitle(favKey) : 'WONDER TRADE',
      favCount,
    };
  }, [historyList]);

  const filteredHistory = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = historyList.filter((item) => {
      const norm = normalizeTradeMode(item.mode);
      if (modeFilter === 'received' && !item.receivedPokemon) return false;
      if (modeFilter === 'sent' && !item.sentPokemon) return false;
      if (modeFilter === 'wonder' && norm !== 'wonder') return false;
      if (modeFilter === 'gts' && norm !== 'gts') return false;
      if (modeFilter === 'direct' && norm !== 'direct') return false;
      if (modeFilter === 'evolutions' && !item.evolvedTo) return false;
      if (q) {
        if (modeFilter === 'received') {
          const recvHay = `${item.receivedPokemon?.display_name || ''} ${item.receivedPokemon?.primary_type || ''} ${item.evolvedTo || ''} ${item.partnerName || ''}`.toLowerCase();
          if (!recvHay.includes(q)) return false;
        } else if (modeFilter === 'sent') {
          const sentHay = `${item.sentPokemon?.nickname || ''} ${item.sentPokemon?.display_name || ''} ${item.sentPokemon?.primary_type || ''} ${item.partnerName || ''}`.toLowerCase();
          if (!sentHay.includes(q)) return false;
        } else {
          const hay = `${item.sentPokemon?.nickname || ''} ${item.sentPokemon?.display_name || ''} ${item.receivedPokemon?.display_name || ''} ${item.partnerName || ''} ${item.evolvedFrom || ''} ${item.evolvedTo || ''} ${item.created_at || ''} ${item.mode || ''} ${item.transactionId || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
      }
      return true;
    });

    const sorted = [...list];
    if (sortBy === 'newest') {
      sorted.sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime());
    } else if (sortBy === 'oldest') {
      sorted.sort((a, b) => new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime());
    } else if (sortBy === 'cp_gain') {
      sorted.sort((a, b) => {
        const deltaA = Number(a.receivedPokemon?.cp || 0) - Number(a.sentPokemon?.cp || 0);
        const deltaB = Number(b.receivedPokemon?.cp || 0) - Number(b.sentPokemon?.cp || 0);
        return deltaB - deltaA;
      });
    }
    return sorted;
  }, [historyList, modeFilter, search, sortBy]);

  return (
    <section aria-label="Trade History" className="space-y-4">
      {/* TOP 4-CARD KPI SUMMARY STRIP */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        {/* KPI 1: TOTAL TRADES COMPLETED */}
        <div
          onPointerMove={handleGlowPointerMove}
          onPointerLeave={handleGlowPointerLeave}
          className="pl-exchange-glow-surface pl-lane-history relative overflow-hidden rounded-2xl border border-white/15 bg-[#0d1422]/65 backdrop-blur-md p-4 flex items-center gap-3.5 shadow-[0_8px_32px_rgba(0,0,0,0.45)]"
        >
          <div className="w-11 h-11 rounded-xl bg-emerald-500/15 border border-emerald-400/50 flex items-center justify-center shrink-0">
            <Trophy className="w-5 h-5 text-emerald-300" />
          </div>
          <div className="min-w-0 relative z-10">
            <div className="text-[10px] font-black uppercase tracking-[0.14em] text-slate-400">
              TOTAL TRADES COMPLETED
            </div>
            <div className="font-mono-num text-2xl sm:text-3xl font-black text-white leading-tight mt-0.5">
              {kpis.total}
            </div>
          </div>
          {/* Subtle Emerald Sparkline Wave */}
          <svg
            aria-hidden="true"
            viewBox="0 0 140 44"
            className="pointer-events-none absolute right-0 bottom-0 w-36 h-12 opacity-65"
            fill="none"
          >
            <defs>
              <linearGradient id="kpiWaveEmerald" x1="0" y1="0" x2="0" y2="44" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#10B981" stopOpacity="0.35" />
                <stop offset="100%" stopColor="#10B981" stopOpacity="0" />
              </linearGradient>
            </defs>
            <path
              d="M0 38 C28 36, 40 24, 66 26 C92 28, 108 12, 140 6 L140 44 L0 44 Z"
              fill="url(#kpiWaveEmerald)"
            />
            <path
              d="M0 38 C28 36, 40 24, 66 26 C92 28, 108 12, 140 6"
              stroke="#34D399"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
        </div>

        {/* KPI 2: TRADE EVOLUTIONS TRIGGERED */}
        <div
          onPointerMove={handleGlowPointerMove}
          onPointerLeave={handleGlowPointerLeave}
          className="pl-exchange-glow-surface pl-lane-gts rounded-2xl border border-white/15 bg-[#0d1422]/65 backdrop-blur-md p-4 flex items-center gap-3.5 shadow-[0_8px_32px_rgba(0,0,0,0.45)]"
        >
          <div className="w-11 h-11 rounded-xl bg-cyan-500/15 border border-cyan-400/50 flex items-center justify-center shrink-0">
            <Zap className="w-5 h-5 text-cyan-300" />
          </div>
          <div className="min-w-0">
            <div className="text-[10px] font-black uppercase tracking-[0.14em] text-slate-400">
              TRADE EVOLUTIONS TRIGGERED
            </div>
            <div className="font-mono-num text-2xl sm:text-3xl font-black text-white leading-tight mt-0.5">
              {kpis.evolutions}
            </div>
            <div className="text-[11px] font-semibold text-emerald-300/90 mt-0.5">
              Instant Evolved: 100%
            </div>
          </div>
        </div>

        {/* KPI 3: SHINIES RECEIVED */}
        <div
          onPointerMove={handleGlowPointerMove}
          onPointerLeave={handleGlowPointerLeave}
          className="pl-exchange-glow-surface pl-lane-wonder rounded-2xl border border-white/15 bg-[#0d1422]/65 backdrop-blur-md p-4 flex items-center gap-3.5 shadow-[0_8px_32px_rgba(0,0,0,0.45)]"
        >
          <div className="w-11 h-11 rounded-xl bg-amber-500/15 border border-amber-400/50 flex items-center justify-center shrink-0">
            <Sparkles className="w-5 h-5 text-amber-300" />
          </div>
          <div className="min-w-0">
            <div className="text-[10px] font-black uppercase tracking-[0.14em] text-slate-400">
              SHINIES RECEIVED
            </div>
            <div className="font-mono-num text-2xl sm:text-3xl font-black text-white leading-tight mt-0.5">
              {kpis.shinies}
            </div>
            <div className="text-[11px] font-semibold text-slate-400 mt-0.5">
              {kpis.total > 0 ? `Rare Encounter Rate (${kpis.shinyRate}%)` : 'Rare Encounter Rate'}
            </div>
          </div>
        </div>

        {/* KPI 4: FAVOURITE MODE */}
        <div
          onPointerMove={handleGlowPointerMove}
          onPointerLeave={handleGlowPointerLeave}
          className="pl-exchange-glow-surface pl-lane-link rounded-2xl border border-white/15 bg-[#0d1422]/65 backdrop-blur-md p-4 flex items-center gap-3.5 shadow-[0_8px_32px_rgba(0,0,0,0.45)]"
        >
          <div className="w-11 h-11 rounded-xl bg-violet-500/15 border border-violet-400/50 flex items-center justify-center shrink-0">
            <Orbit className="w-5 h-5 text-violet-300" />
          </div>
          <div className="min-w-0">
            <div className="text-[10px] font-black uppercase tracking-[0.14em] text-slate-400">
              FAVOURITE MODE
            </div>
            <div className="font-display text-xl sm:text-2xl font-black text-white truncate leading-tight mt-0.5">
              {kpis.favLabel}
            </div>
            <div className="text-[11px] font-semibold text-slate-400 mt-0.5">
              {kpis.favCount} of {kpis.total} trades
            </div>
          </div>
        </div>
      </div>

      {/* COMPLETED TRADE LEDGER CONTAINER */}
      <div className="rounded-2xl border border-white/15 bg-[#0d1422]/60 backdrop-blur-md p-4 sm:p-5 space-y-4 shadow-[0_8px_32px_rgba(0,0,0,0.45)]">
        <h2 className="font-display text-sm font-black uppercase tracking-[0.14em] text-slate-200">
          COMPLETED TRADE LEDGER ({filteredHistory.length})
        </h2>

        {/* FILTER & SEARCH TOOLBAR */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'all', label: 'All Trades' },
              { id: 'received', label: 'Pokémon Received' },
              { id: 'sent', label: 'Pokémon Sent' },
              { id: 'gts', label: 'Global Trades' },
              { id: 'direct', label: 'Direct Trades' },
              { id: 'wonder', label: 'Wonder Trades' },
              { id: 'evolutions', label: 'Evolutions Only' },
            ].map((pill) => {
              const active = modeFilter === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => {
                    playTabSwitch();
                    setModeFilter(pill.id);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                    active
                      ? 'bg-amber-400/20 border-amber-400/80 text-amber-100 font-black shadow-[0_0_16px_rgba(251,191,36,0.28)]'
                      : 'bg-[#070d1a]/65 border-white/15 text-slate-300 hover:border-white/30 hover:text-white'
                  }`}
                >
                  {pill.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2 flex-1 sm:flex-initial justify-end">
            <div className="relative flex-1 sm:w-72 md:w-80">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search trade ledger by Pokémon, Partner, or Date..."
                className="w-full pl-9 pr-3 py-1.5 rounded-lg bg-[#070D19] border border-slate-700/90 text-xs text-white placeholder-slate-500 outline-none focus:border-emerald-400"
              />
            </div>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              aria-label="Sort trade history"
              className="px-3 py-1.5 rounded-lg bg-[#070D19] border border-slate-700/90 text-xs font-bold text-slate-200 cursor-pointer outline-none focus:border-emerald-400"
            >
              <option value="newest">Date: Most Recent</option>
              <option value="oldest">Date: Oldest First</option>
              <option value="cp_gain">Sort: Highest CP Gain</option>
            </select>
          </div>
        </div>

        {/* COMPLETED TRADE LEDGER ROWS */}
        {filteredHistory.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-800 py-14 text-center space-y-2 text-slate-400 text-xs">
            <History className="w-8 h-8 mx-auto text-slate-600" />
            <p className="font-bold text-slate-300">
              {historyList.length === 0
                ? 'No trades completed yet. Try a GTS swap, 1v1 Link, or Wonder Trade to start your ledger!'
                : 'No completed trades match your current filter or search query.'}
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {filteredHistory.map((item) => {
              const badge = getModeBadgeProps(item.mode);
              const sentCp = Number(item.sentPokemon?.cp || 0);
              const recvCp = Number(item.receivedPokemon?.cp || 0);
              const cpDelta = recvCp - sentCp;
              const isShiny = Boolean(item.receivedPokemon?.is_shiny);
              const partnerDisplay = String(item.partnerName || 'Trainer').startsWith('@')
                ? item.partnerName
                : `@${item.partnerName || 'Trainer'}`;

              return (
                <article
                  key={item.id}
                  onPointerMove={handleGlowPointerMove}
                  onPointerLeave={handleGlowPointerLeave}
                  className="pl-exchange-glow-surface pl-lane-history rounded-xl border border-white/12 hover:border-amber-400/45 bg-[#070d1a]/65 backdrop-blur-sm px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 transition-colors"
                >
                  {/* Left & Center: Mode Badge + Sent ⇄ Received + Evolved + CP Delta + Shiny */}
                  <div className="flex flex-wrap items-center gap-2.5 sm:gap-3.5 min-w-0">
                    <span
                      className={`w-16 text-center px-2 py-0.5 rounded-md border text-[10px] font-black uppercase tracking-wider shrink-0 ${badge.cls}`}
                    >
                      {badge.label}
                    </span>

                    {/* Sent Specimen */}
                    <div
                      className={`flex items-center gap-2 rounded-lg px-1.5 py-0.5 transition-colors ${
                        modeFilter === 'sent' ? 'bg-violet-500/15 ring-1 ring-violet-400/55' : ''
                      }`}
                    >
                      <img
                        src={item.sentPokemon?.artwork_url}
                        alt={item.sentPokemon?.display_name || 'Sent Pokémon'}
                        className="w-8 h-8 object-contain rounded-lg bg-slate-950/90 border border-slate-800 p-0.5 shrink-0"
                      />
                      <span className="text-xs sm:text-sm font-bold text-slate-200">
                        {item.sentPokemon?.nickname || item.sentPokemon?.display_name || 'Pokémon'}
                      </span>
                      <span className="font-mono-num text-xs text-slate-400">
                        CP {sentCp.toLocaleString()}
                      </span>
                    </div>

                    <ArrowLeftRight className="w-3.5 h-3.5 text-cyan-400 shrink-0" />

                    {/* Received Specimen */}
                    <div
                      className={`flex items-center gap-2 rounded-lg px-1.5 py-0.5 transition-colors ${
                        modeFilter === 'received' ? 'bg-emerald-500/15 ring-1 ring-emerald-400/55' : ''
                      }`}
                    >
                      <img
                        src={item.receivedPokemon?.artwork_url}
                        alt={item.receivedPokemon?.display_name || 'Received Pokémon'}
                        className="w-8 h-8 object-contain rounded-lg bg-slate-950/90 border border-slate-800 p-0.5 shrink-0"
                      />
                      <span className="text-xs sm:text-sm font-black text-white inline-flex items-center gap-1">
                        {isShiny && <Sparkles className="w-3.5 h-3.5 text-amber-300" />}
                        {item.receivedPokemon?.display_name || 'Pokémon'}
                      </span>
                      <span className="font-mono-num text-xs text-slate-300">
                        CP {recvCp.toLocaleString()}
                      </span>
                    </div>

                    {/* Evolved Badge */}
                    {item.evolvedTo && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/18 border border-emerald-400/55 text-[11px] font-black text-emerald-200 shadow-[0_0_12px_rgba(16,185,129,0.2)]">
                        <Zap className="w-3 h-3 text-emerald-300 fill-emerald-300" />
                        Evolved: {item.evolvedFrom} → {item.evolvedTo}
                      </span>
                    )}

                    {/* CP Delta Pill */}
                    {cpDelta !== 0 && (
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full font-mono-num text-[11px] font-black border ${
                          cpDelta > 0
                            ? 'bg-teal-500/15 border-teal-400/50 text-teal-200'
                            : 'bg-slate-800/80 border-slate-700 text-slate-400'
                        }`}
                      >
                        {cpDelta > 0 ? `+${cpDelta.toLocaleString()} CP` : `${cpDelta.toLocaleString()} CP`}
                      </span>
                    )}

                    {/* SHINY Badge */}
                    {isShiny && (
                      <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-amber-400/20 border border-amber-400/65 text-[10px] font-black uppercase tracking-wider text-amber-200">
                        SHINY
                      </span>
                    )}
                  </div>

                  {/* Right: Partner Handle + Relative Time + View Receipt Action */}
                  <div className="flex items-center gap-3 shrink-0 ml-auto">
                    <div className="text-xs text-slate-400">
                      Partner:{' '}
                      <span className="text-slate-100 font-bold">{partnerDisplay}</span>
                      <span className="mx-1.5 text-slate-600">•</span>
                      <span className="font-mono-num text-[11px] text-slate-400">
                        {formatShortTime(item.created_at)}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        playCapsuleSelect();
                        onViewReceipt?.(item);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/50 text-[11px] font-black text-cyan-100 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5 text-cyan-300" />
                      View Receipt
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
