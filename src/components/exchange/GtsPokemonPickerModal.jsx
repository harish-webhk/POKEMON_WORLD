import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Lock, Search, Sparkles, X } from 'lucide-react';
import { TYPE_STYLES } from '../../data/pokemonMeta.js';
import { getTradeEligibility } from '../../exchange/pokeexchangeEngine.js';
import { playSfx } from '../../lib/audioEngine.ts';
import { handleGlowPointerLeave, handleGlowPointerMove } from './exchangeCapsuleHelpers.js';

const FALLBACK_ARTWORK = (id) =>
  `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${id}.png`;
const FALLBACK_SPRITE = (id) =>
  `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${id}.png`;

export function resolveSpecimenSprite(pokemon) {
  const sid = Number(pokemon?.species_id || pokemon?.pokemon_id || 25);
  return (
    pokemon?.artwork_url ||
    pokemon?.official_artwork_url ||
    pokemon?.sprite_url ||
    pokemon?.front_default_sprite ||
    FALLBACK_ARTWORK(sid)
  );
}

export function getSpecimenLockInfo(pokemon, activeListedKeys) {
  if (!pokemon) return { locked: true, reason: 'UNAVAILABLE', badge: 'LOCKED' };
  const idKey = String(pokemon.id || '').trim();
  const originKey = String(pokemon.origin_key || '').trim();
  if (
    activeListedKeys &&
    ((idKey && activeListedKeys.has(idKey)) || (originKey && activeListedKeys.has(originKey)))
  ) {
    return { locked: true, reason: 'Already listed in an active GTS trade', badge: 'ALREADY LISTED' };
  }
  const elig = getTradeEligibility(pokemon);
  if (!elig.eligible) {
    if (pokemon.in_squad) {
      return { locked: true, reason: elig.reason || 'Remove from Active Squad to trade', badge: 'IN SQUAD' };
    }
    if (pokemon.is_favorite) {
      return { locked: true, reason: elig.reason || 'Unfavorite to trade', badge: 'FAVORITE' };
    }
    return { locked: true, reason: elig.reason || 'Locked from trading', badge: 'LOCKED' };
  }
  return { locked: false, reason: null, badge: null };
}

export default function GtsPokemonPickerModal({
  open,
  roster = [],
  selectedPokemonId = '',
  activeListedKeys = null,
  onSelect,
  onClose,
}) {
  const [query, setQuery] = useState('');
  const [filterTab, setFilterTab] = useState('all'); // 'all' | 'shiny' | 'squad' | 'box'
  const searchRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const focusTimer = setTimeout(() => {
      searchRef.current?.focus?.();
    }, 30);
    return () => clearTimeout(focusTimer);
  }, [open]);

  const counts = useMemo(() => {
    let shiny = 0;
    let squad = 0;
    let box = 0;
    for (const p of roster) {
      if (p?.is_shiny) shiny += 1;
      if (p?.in_squad) squad += 1;
      else box += 1;
    }
    return { all: roster.length, shiny, squad, box };
  }, [roster]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/^#/, '');
    return roster.filter((p) => {
      if (!p) return false;
      if (filterTab === 'shiny' && !p.is_shiny) return false;
      if (filterTab === 'squad' && !p.in_squad) return false;
      if (filterTab === 'box' && p.in_squad) return false;
      if (!q) return true;
      const dexStr = String(p.species_id || p.pokemon_id || '');
      const paddedDex = dexStr.padStart(3, '0');
      const hay = `${p.display_name || ''} ${p.nickname || ''} ${p.primary_type || ''} ${p.secondary_type || ''} ${dexStr} ${paddedDex}`.toLowerCase();
      return hay.includes(q);
    });
  }, [roster, query, filterTab]);

  // Sort eligible first, then highest CP
  const ordered = useMemo(() => {
    return [...filtered].sort((a, b) => {
      const aLock = getSpecimenLockInfo(a, activeListedKeys).locked ? 1 : 0;
      const bLock = getSpecimenLockInfo(b, activeListedKeys).locked ? 1 : 0;
      if (aLock !== bLock) return aLock - bLock;
      return Number(b.cp || 0) - Number(a.cp || 0);
    });
  }, [filtered, activeListedKeys]);

  const firstSelectable = useMemo(
    () => ordered.find((p) => !getSpecimenLockInfo(p, activeListedKeys).locked) || null,
    [ordered, activeListedKeys]
  );

  useEffect(() => {
    if (!open || typeof window === 'undefined') return undefined;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        playSfx('sfx-ui-select', { forceGesture: true });
        onClose?.();
      } else if (e.key === 'Enter' && document.activeElement === searchRef.current) {
        if (firstSelectable) {
          e.preventDefault();
          playSfx('sfx-char-pick', { forceGesture: true });
          onSelect?.(firstSelectable);
          onClose?.();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, firstSelectable, onSelect, onClose]);

  if (!open) return null;

  const modalNode = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Select Offered Pokémon"
      data-testid="gts-pokemon-picker-modal"
      onClick={() => {
        playSfx('sfx-ui-select', { forceGesture: true });
        onClose?.();
      }}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/80 backdrop-blur-md p-2 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-2xl max-h-[86dvh] flex flex-col overflow-hidden rounded-2xl border border-cyan-400/55 bg-gradient-to-b from-[#0B172C]/98 via-[#0A1324]/98 to-[#070E1C]/98 shadow-[0_24px_70px_rgba(0,0,0,0.75),0_0_40px_rgba(34,211,238,0.18)]"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 border-b border-white/12 bg-[#091224]/85">
          <div>
            <h3 className="font-display text-base sm:text-lg font-black text-white leading-tight">
              Choose Offered Pokémon
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Search by name, #dex, or type • Press Enter to select or Esc to close
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              playSfx('sfx-ui-select', { forceGesture: true });
              onClose?.();
            }}
            aria-label="Close Pokémon picker"
            className="p-2 rounded-xl bg-white/5 hover:bg-white/12 border border-white/15 text-slate-300 hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search & Quick Filter Bar */}
        <div className="px-4 sm:px-5 py-3 border-b border-white/10 space-y-2.5 bg-[#081020]/70">
          <div className="relative">
            <Search className="w-4 h-4 text-cyan-300/80 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              ref={searchRef}
              type="text"
              data-testid="gts-picker-search-input"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by Pokémon name, #025, or type (Fire, Dragon, Psychic)..."
              className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-[#060C18] border border-cyan-400/35 focus:border-cyan-300 text-xs sm:text-sm text-white placeholder-slate-400 outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Filter roster">
            {[
              { key: 'all', label: `All (${counts.all})` },
              { key: 'shiny', label: `✦ Shiny (${counts.shiny})` },
              { key: 'squad', label: `In Squad (${counts.squad})` },
              { key: 'box', label: `In Box (${counts.box})` },
            ].map((tab) => {
              const active = filterTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-testid={`gts-picker-filter-${tab.key}`}
                  onClick={() => {
                    playSfx('sfx-ui-select', { forceGesture: true });
                    setFilterTab(tab.key);
                  }}
                  className={`px-3 py-1.5 rounded-lg border text-[11px] font-black uppercase tracking-wider transition-all cursor-pointer ${
                    active
                      ? tab.key === 'shiny'
                        ? 'bg-amber-400/25 border-amber-300/80 text-amber-100 shadow-[0_0_14px_rgba(251,191,36,0.25)]'
                        : 'bg-cyan-400/20 border-cyan-300/80 text-cyan-100 shadow-[0_0_14px_rgba(34,211,238,0.25)]'
                      : 'bg-white/5 border-white/12 text-slate-300 hover:border-white/30 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Visual Specimen Grid (2-col desktop / 1-col mobile) */}
        <div className="flex-1 overflow-y-auto p-3.5 sm:p-4">
          {ordered.length === 0 ? (
            <div className="py-12 text-center space-y-2 text-slate-400">
              <Sparkles className="w-7 h-7 mx-auto text-cyan-400/60" />
              <p className="text-xs sm:text-sm font-bold text-slate-300">
                No Pokémon match this filter.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {ordered.map((p) => {
                const sid = Number(p.species_id || p.pokemon_id || 25);
                const t1 = TYPE_STYLES[p.primary_type] || TYPE_STYLES.normal;
                const t2 = p.secondary_type
                  ? TYPE_STYLES[p.secondary_type] || TYPE_STYLES.normal
                  : null;
                const lock = getSpecimenLockInfo(p, activeListedKeys);
                const isSelected = p.id === selectedPokemonId;
                const spriteUrl = resolveSpecimenSprite(p);

                return (
                  <button
                    key={p.id}
                    type="button"
                    disabled={lock.locked}
                    data-testid={`gts-picker-tile-${p.id}`}
                    data-locked={lock.locked ? 'true' : 'false'}
                    title={lock.locked ? lock.reason : `Select ${p.nickname || p.display_name}`}
                    onPointerMove={lock.locked ? undefined : handleGlowPointerMove}
                    onPointerLeave={lock.locked ? undefined : handleGlowPointerLeave}
                    onClick={() => {
                      if (lock.locked) return;
                      playSfx('sfx-char-pick', { forceGesture: true });
                      onSelect?.(p);
                      onClose?.();
                    }}
                    style={{ '--glow-rgb': p.is_shiny ? '250, 204, 21' : '34, 211, 238' }}
                    className={`pl-exchange-glow-surface relative rounded-xl border p-2.5 text-left flex items-center gap-3 transition-all ${
                      lock.locked
                        ? 'opacity-55 bg-slate-950/70 border-slate-800 cursor-not-allowed'
                        : isSelected
                          ? 'bg-cyan-500/18 border-cyan-300 ring-2 ring-cyan-400/35 shadow-[0_0_20px_rgba(34,211,238,0.25)] cursor-pointer'
                          : 'bg-[#0D182C]/80 hover:bg-[#10213A]/90 border-white/12 hover:border-cyan-300/65 cursor-pointer'
                    }`}
                  >
                    {/* Sprite Thumbnail */}
                    <div className="relative w-14 h-14 rounded-xl bg-[#070E1C] border border-white/10 flex items-center justify-center shrink-0 overflow-hidden">
                      <img
                        src={spriteUrl}
                        alt={p.display_name || 'Pokémon'}
                        onError={(e) => {
                          const el = e.currentTarget;
                          if (!el.dataset.fb) {
                            el.dataset.fb = '1';
                            el.src = FALLBACK_SPRITE(sid);
                          }
                        }}
                        className="w-12 h-12 object-contain drop-shadow-[0_4px_8px_rgba(0,0,0,0.65)]"
                      />
                      {isSelected && !lock.locked && (
                        <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-cyan-400 text-slate-950 flex items-center justify-center">
                          <Check className="w-2.5 h-2.5 stroke-[3]" />
                        </span>
                      )}
                    </div>

                    {/* Metadata */}
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-display text-sm font-black text-white truncate">
                            {p.nickname || p.display_name}
                          </span>
                          <span className="font-mono-num text-[10px] font-bold text-slate-400 shrink-0">
                            #{String(sid).padStart(3, '0')}
                          </span>
                        </div>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase tracking-wider shrink-0 border ${
                            p.in_squad
                              ? 'bg-blue-500/20 border-blue-400/50 text-blue-200'
                              : 'bg-emerald-500/15 border-emerald-400/45 text-emerald-200'
                          }`}
                        >
                          {p.in_squad ? 'SQUAD' : 'BOX'}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap">
                        {p.is_shiny && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-400/25 border border-amber-300/75 text-[9px] font-black uppercase tracking-wider text-amber-200">
                            ✦ SHINY
                          </span>
                        )}
                        <span
                          className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase border ${t1.bg} ${t1.text} ${t1.border}`}
                        >
                          {t1.label}
                        </span>
                        {t2 && (
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase border ${t2.bg} ${t2.text} ${t2.border}`}
                          >
                            {t2.label}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2 text-[11px] font-mono-num">
                        <span className="font-black text-amber-200">
                          CP {Number(p.cp || 0).toLocaleString()} • Lv.{p.level || 20}
                        </span>
                        {lock.locked && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-400/45 text-[9px] font-black uppercase tracking-wider text-rose-200 shrink-0">
                            <Lock className="w-2.5 h-2.5" />
                            {lock.badge}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );

  if (typeof document !== 'undefined' && document.body) {
    return createPortal(modalNode, document.body);
  }
  return modalNode;
}
