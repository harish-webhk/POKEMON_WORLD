import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowRight,
  Box,
  Check,
  CheckCircle2,
  Gem,
  Radio,
  RefreshCw,
  ShieldPlus,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import { TYPE_STYLES } from '../../data/pokemonMeta.js';
import { playEvolutionChime, playSwapConfirm } from '../../audio/exchangeSfx.ts';
import { CAPSULE_BUBBLES, getCapsuleAccent } from './exchangeCapsuleHelpers.js';

function safeUpper(val, fallback = 'NORMAL') {
  return typeof val === 'string' && val.trim().length > 0 ? val.trim().toUpperCase() : fallback;
}

export function normalizeTradePokemon(raw) {
  if (!raw || typeof raw !== 'object') {
    return {
      id: 'unknown',
      species_id: 25,
      name: 'pikachu',
      display_name: 'Mystery Pokémon',
      primary_type: 'normal',
      secondary_type: null,
      cp: 1000,
      level: 25,
      is_shiny: false,
      artwork_url:
        'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/25.png',
      held_item: null,
    };
  }
  const speciesId = Number(raw.species_id || raw.pokemon_id || 25) || 25;
  const displayName = String(raw.display_name || raw.nickname || raw.name || 'Mystery Pokémon').trim();
  const primaryType = String(raw.primary_type || 'normal').trim().toLowerCase() || 'normal';
  const secondaryType =
    typeof raw.secondary_type === 'string' && raw.secondary_type.trim().length > 0
      ? raw.secondary_type.trim().toLowerCase()
      : null;

  return {
    ...raw,
    id: raw.id || `trade_${speciesId}`,
    species_id: speciesId,
    name: String(raw.name || displayName).toLowerCase(),
    display_name: displayName,
    primary_type: primaryType,
    secondary_type: secondaryType,
    cp: Number.isFinite(Number(raw.cp)) ? Number(raw.cp) : 1000,
    level: Number.isFinite(Number(raw.level)) ? Number(raw.level) : 25,
    is_shiny: Boolean(raw.is_shiny),
    artwork_url:
      raw.artwork_url ||
      raw.sprite ||
      `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${speciesId}.png`,
    held_item: raw.held_item || null,
  };
}

function getRarityProfile(pokemon, evolved) {
  if (pokemon.is_shiny) {
    return {
      label: 'SHINY MYTHIC',
      ring: '#FACC15',
      glow: 'rgba(250,204,21,0.45)',
      badgeCls: 'bg-amber-400/20 border-amber-300/75 text-amber-200',
    };
  }
  if (evolved) {
    return {
      label: 'TRADE EVOLUTION',
      ring: '#C084FC',
      glow: 'rgba(192,132,252,0.48)',
      badgeCls: 'bg-violet-500/25 border-violet-300/75 text-violet-100',
    };
  }
  if (pokemon.cp >= 2200) {
    return {
      label: 'LEGENDARY TIER',
      ring: '#F59E0B',
      glow: 'rgba(245,158,11,0.42)',
      badgeCls: 'bg-amber-500/20 border-amber-400/70 text-amber-200',
    };
  }
  return {
    label: 'LINK VERIFIED',
    ring: '#38BDF8',
    glow: 'rgba(56,189,248,0.4)',
    badgeCls: 'bg-sky-500/20 border-sky-300/65 text-sky-100',
  };
}

function WarpPokeball({ accent = 'amber', size = 'md', className = '' }) {
  const isAmber = accent === 'amber';
  const dim = size === 'lg' ? 'w-20 h-20' : 'w-14 h-14';
  return (
    <div
      className={`${dim} rounded-full relative overflow-hidden border-2 flex items-center justify-center ${className}`}
      style={{
        borderColor: isAmber ? '#FDE047' : '#A855F7',
        boxShadow: isAmber
          ? '0 0 32px rgba(250,204,21,0.75), 0 0 60px rgba(245,158,11,0.35)'
          : '0 0 32px rgba(168,85,247,0.8), 0 0 60px rgba(56,189,248,0.4)',
        background: isAmber
          ? 'linear-gradient(180deg, #F59E0B 0%, #EF4444 48%, #0F172A 48%, #0F172A 54%, #F8FAFC 54%, #CBD5E1 100%)'
          : 'linear-gradient(180deg, #7C3AED 0%, #3B82F6 48%, #0F172A 48%, #0F172A 54%, #F8FAFC 54%, #CBD5E1 100%)',
      }}
    >
      <div className="w-5 h-5 rounded-full bg-white border-[3px] border-slate-900 shadow-[0_0_12px_#fff]" />
    </div>
  );
}

export default function TradeEvolutionModal({
  result,
  onClose,
  onGoToSquad,
  onAddToSquad,
  onTradeAgain,
  isNewDexEntry = false,
}) {
  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const initialStage =
    !result || prefersReducedMotion || result.skipWarp ? 'revealed' : 'lock';

  const [stage, setStage] = useState(initialStage); // 'lock' | 'digitize' | 'cross' | 'decrypt' | 'revealed'
  const [addedToSquad, setAddedToSquad] = useState(false);

  const received = useMemo(
    () => normalizeTradePokemon(result?.receivedPokemon),
    [result?.receivedPokemon]
  );
  const sent = useMemo(
    () => (result?.sentPokemon ? normalizeTradePokemon(result.sentPokemon) : null),
    [result?.sentPokemon]
  );

  useEffect(() => {
    if (!result) return undefined;
    setAddedToSquad(false);
    if (prefersReducedMotion || result.skipWarp) {
      setStage('revealed');
      return undefined;
    }

    // 3.2s Multi-Stage Trade Warp Sequence
    setStage('lock');
    playSwapConfirm();
    const t1 = window.setTimeout(() => setStage('digitize'), 750);
    const t2 = window.setTimeout(() => setStage('cross'), 1550);
    const t3 = window.setTimeout(() => {
      setStage('decrypt');
      if (result.evolved) {
        playEvolutionChime();
      }
    }, 2350);
    const t4 = window.setTimeout(() => {
      setStage('revealed');
      if (result.evolved) {
        playEvolutionChime();
      } else {
        playSwapConfirm();
      }
    }, 3200);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      window.clearTimeout(t4);
    };
  }, [result, prefersReducedMotion]);

  useEffect(() => {
    if (!result || !(prefersReducedMotion || result.skipWarp)) return;
    if (result.evolved) {
      playEvolutionChime();
    } else {
      playSwapConfirm();
    }
  }, [result, prefersReducedMotion]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && stage === 'revealed') onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, stage]);

  if (!result?.receivedPokemon) return null;

  const t1 = TYPE_STYLES[received.primary_type] || TYPE_STYLES.normal;
  const t2 = received.secondary_type
    ? TYPE_STYLES[received.secondary_type] || TYPE_STYLES.normal
    : null;
  const rarity = getRarityProfile(received, Boolean(result.evolved));
  const partnerHandle = String(result.partnerName || 'GlobalTrainer').startsWith('@')
    ? result.partnerName
    : `@${result.partnerName || 'GlobalTrainer'}`;
  const isNewEntry = Boolean(isNewDexEntry || result.isNewDexEntry);

  const handleAddSquad = async () => {
    if (addedToSquad || !onAddToSquad) return;
    const ok = await onAddToSquad(received);
    if (ok !== false) setAddedToSquad(true);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#040711]/80 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label="PokéExchange Trade Result"
      onClick={(e) => {
        if (e.target === e.currentTarget && stage === 'revealed') onClose?.();
      }}
    >
      <div
        className="relative w-full max-w-xl rounded-3xl border border-amber-400/50 bg-[#0d1422]/85 backdrop-blur-xl p-6 text-center shadow-[0_18px_70px_rgba(0,0,0,0.65),0_0_55px_rgba(251,191,36,0.18)] overflow-hidden"
      >
        {/* Top Ambient Rarity Aura */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-28 left-1/2 -translate-x-1/2 w-96 h-96 rounded-full blur-3xl opacity-55"
          style={{
            background: `radial-gradient(circle, ${rarity.glow} 0%, rgba(124,58,237,0.22) 48%, transparent 74%)`,
          }}
        />

        {stage === 'revealed' && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close trade modal"
            className="absolute top-4 right-4 z-20 p-1.5 rounded-lg bg-white/5 hover:bg-white/15 border border-white/15 text-slate-300 hover:text-white cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        )}

        {/* ============================================================ */}
        {/* MULTI-STAGE WARP ANIMATION (~3.2s)                           */}
        {/* ============================================================ */}
        {stage !== 'revealed' ? (
          <div data-testid="trade-warp-stage" className="relative z-10 py-8 space-y-6">
            {/* Stage Progress Pills */}
            <div className="flex items-center justify-center gap-2 text-[10px] font-black uppercase tracking-widest">
              {[
                { id: 'lock', label: '1. Lock-On' },
                { id: 'digitize', label: '2. Digitize' },
                { id: 'cross', label: '3. Warp' },
                { id: 'decrypt', label: '4. Decrypt' },
              ].map((s, idx) => {
                const order = ['lock', 'digitize', 'cross', 'decrypt'];
                const activeIdx = order.indexOf(stage);
                const done = idx < activeIdx;
                const current = idx === activeIdx;
                return (
                  <span
                    key={s.id}
                    className={`px-2.5 py-0.5 rounded-full border transition-all ${
                      current
                        ? 'bg-amber-400/20 border-amber-300/80 text-amber-200 shadow-[0_0_14px_rgba(251,191,36,0.35)]'
                        : done
                          ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-300'
                          : 'bg-white/5 border-white/10 text-slate-500'
                    }`}
                  >
                    {s.label}
                  </span>
                );
              })}
            </div>

            {/* Central Animated Warp Arena */}
            <div className="relative mx-auto h-52 w-full max-w-sm rounded-2xl border border-white/15 bg-[#070d1a]/75 flex items-center justify-center overflow-hidden">
              {/* Stage 1: Link Lock-On */}
              {stage === 'lock' && (
                <div className="flex flex-col items-center gap-3 animate-pulse">
                  <div className="relative w-28 h-28 flex items-center justify-center">
                    <div className="absolute inset-0 rounded-full border-2 border-dashed border-amber-400/75 animate-spin" />
                    <div className="absolute inset-3 rounded-full border border-sky-400/70 animate-ping" />
                    <Radio className="w-10 h-10 text-amber-300" />
                  </div>
                  <div className="text-xs font-black uppercase tracking-[0.18em] text-amber-200">
                    Scanning Global Link...
                  </div>
                  <div className="text-[11px] font-bold text-sky-300">
                    Partner Found: {partnerHandle}
                  </div>
                </div>
              )}

              {/* Stage 2: Capsule Digitization */}
              {stage === 'digitize' && (
                <div className="flex items-center justify-around w-full px-6">
                  <div className="flex flex-col items-center gap-2">
                    <div className="relative w-24 h-24 flex items-center justify-center">
                      {sent && (
                        <img
                          src={sent.artwork_url}
                          alt={sent.display_name}
                          className="w-20 h-20 object-contain opacity-45 scale-75 -translate-y-2 transition-all duration-700"
                        />
                      )}
                      <WarpPokeball accent="amber" className="absolute animate-bounce" />
                    </div>
                    <span className="text-[10px] font-black uppercase tracking-wider text-amber-300">
                      Sending Capsule ↑
                    </span>
                  </div>
                  <ArrowLeftRight className="w-6 h-6 text-violet-300 animate-pulse" />
                  <div className="flex flex-col items-center gap-2">
                    <div className="relative w-24 h-24 flex items-center justify-center">
                      <WarpPokeball accent="violet" className="animate-pulse" />
                    </div>
                    <span className="text-[10px] font-black uppercase tracking-wider text-violet-300">
                      Mystery Capsule ↓
                    </span>
                  </div>
                </div>
              )}

              {/* Stage 3: Cross-Dimension Crossing */}
              {stage === 'cross' && (
                <div className="relative w-full h-full flex items-center justify-center">
                  <div
                    aria-hidden="true"
                    className="absolute inset-x-4 h-2 rounded-full bg-gradient-to-r from-amber-400 via-white to-violet-500 blur-[2px] animate-pulse"
                  />
                  <div className="relative z-10 flex items-center gap-10">
                    <WarpPokeball accent="violet" className="translate-x-4 transition-transform duration-500" />
                    <Sparkles className="w-10 h-10 text-amber-200 animate-spin" />
                    <WarpPokeball accent="amber" className="-translate-x-4 transition-transform duration-500" />
                  </div>
                </div>
              )}

              {/* Stage 4: Capsule Decryption (+ Evolution Surge if applicable) */}
              {stage === 'decrypt' && (
                <div className="flex flex-col items-center gap-3">
                  <div
                    className="relative w-32 h-32 rounded-full flex items-center justify-center animate-bounce"
                    style={{
                      boxShadow: `0 0 55px ${rarity.glow}`,
                      border: `2px solid ${rarity.ring}`,
                    }}
                  >
                    {result.evolved ? (
                      <img
                        src={received.artwork_url}
                        alt="Evolving Pokémon"
                        className="w-24 h-24 object-contain brightness-0 invert opacity-90 animate-pulse"
                      />
                    ) : (
                      <WarpPokeball accent={received.is_shiny ? 'amber' : 'violet'} size="lg" />
                    )}
                  </div>
                  <div className="text-xs font-black uppercase tracking-[0.18em] text-amber-200">
                    {result.evolved
                      ? `What?! ${result.fromName} is evolving!`
                      : 'Decrypting Incoming Capsule...'}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setStage('revealed')}
              className="text-[11px] font-bold text-slate-400 hover:text-amber-200 underline cursor-pointer"
            >
              Skip Animation
            </button>
          </div>
        ) : (
          /* ============================================================ */
          /* UNIQUE HOLO TRADE COMPLETE SHOWCASE CARD                     */
          /* ============================================================ */
          <div data-testid="holo-trade-complete-card" className="space-y-4 relative z-10">
            {/* Top Status & Rarity Badges */}
            <div className="flex flex-wrap items-center justify-center gap-1.5">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/60 text-[10px] font-black uppercase tracking-[0.18em] text-emerald-200">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {result.evolved ? 'TRADE EVOLUTION COMPLETE!' : 'TRADE COMPLETE!'}
              </span>
              <span className={`px-2.5 py-1 rounded-full border text-[10px] font-black uppercase tracking-wider ${rarity.badgeCls}`}>
                {rarity.label}
              </span>
              {isNewEntry && (
                <span className="px-2.5 py-1 rounded-full bg-amber-400/20 border border-amber-300/70 text-[10px] font-black uppercase tracking-wider text-amber-200">
                  ★ NEW POKÉDEX ENTRY
                </span>
              )}
              {received.is_shiny && (
                <span className="px-2.5 py-1 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black uppercase tracking-wider shadow-[0_0_14px_rgba(250,204,21,0.65)]">
                  ✦ SHINY
                </span>
              )}
              {result.evolved && (
                <span className="px-2.5 py-1 rounded-full bg-violet-500/25 border border-violet-300/75 text-[10px] font-black uppercase tracking-wider text-violet-100">
                  ⚡ EVOLVED
                </span>
              )}
              {received.held_item && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-sky-500/20 border border-sky-300/65 text-[10px] font-black uppercase tracking-wider text-sky-100">
                  <Gem className="w-3 h-3" /> {received.held_item}
                </span>
              )}
            </div>

            {/* Glass-Capsule Rarity Aura Showcase Pedestal */}
            <div
              className="pl-glass-capsule relative mx-auto w-48 h-52 flex items-center justify-center p-4"
              style={{
                '--capsule-rgb': getCapsuleAccent(received, result.evolved ? { toName: result.toName } : null).rgb,
              }}
            >
              <div className="pl-glass-capsule-cap-top" aria-hidden="true" />
              <div className="pl-glass-capsule-cap-bottom" aria-hidden="true" />
              <div className="pl-glass-capsule-specular" aria-hidden="true" />
              <div className="pl-glass-capsule-caustic" aria-hidden="true" />
              {result.evolved && <div className="pl-capsule-evo-sparks" aria-hidden="true" />}
              {CAPSULE_BUBBLES.map((b, idx) => (
                <span
                  key={idx}
                  aria-hidden="true"
                  className="pl-capsule-bubble"
                  style={{
                    left: b.left,
                    width: `${b.size}px`,
                    height: `${b.size}px`,
                    animationDelay: b.delay,
                    animationDuration: b.dur,
                  }}
                />
              ))}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-2 rounded-full blur-2xl opacity-55"
                style={{
                  background: `radial-gradient(circle, ${rarity.glow} 0%, transparent 72%)`,
                }}
              />
              <img
                src={received.artwork_url}
                alt={received.display_name}
                className="relative z-10 w-36 h-36 object-contain drop-shadow-[0_12px_24px_rgba(0,0,0,0.85)] pokeexchange-float"
              />
            </div>

            {/* Name, Evolution Arrow & Partner Metadata */}
            <div className="space-y-1">
              {result.evolved && (
                <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-amber-300">
                  <span>{result.fromName}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                  <span className="text-violet-200">{result.toName}</span>
                </div>
              )}
              <h2 className="font-display text-2xl sm:text-3xl font-black text-white tracking-tight">
                {received.display_name}
              </h2>
              <p className="text-xs text-slate-300">
                Received from <span className="text-amber-300 font-bold">{partnerHandle}</span> • Saved to PokéBox
              </p>
            </div>

            {/* Type, CP & Level Pills */}
            <div className="flex flex-wrap items-center justify-center gap-2">
              <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase border ${t1.bg} ${t1.text} ${t1.border}`}>
                {safeUpper(t1.label, safeUpper(received.primary_type))}
              </span>
              {t2 && (
                <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase border ${t2.bg} ${t2.text} ${t2.border}`}>
                  {safeUpper(t2.label, safeUpper(received.secondary_type))}
                </span>
              )}
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/55 text-xs font-mono-num font-black text-amber-200">
                <Zap className="w-3 h-3 text-amber-300" />
                CP {received.cp.toLocaleString()}
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-sky-500/15 border border-sky-400/50 text-xs font-mono-num font-black text-sky-200">
                Lv.{received.level}
              </span>
            </div>

            {/* SENT ⇄ RECEIVED Swap Summary Strip */}
            {sent && (
              <div className="rounded-2xl bg-[#070d1a]/75 border border-white/12 px-4 py-2.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0 text-left">
                  <img
                    src={sent.artwork_url}
                    alt={sent.display_name}
                    className="w-9 h-9 object-contain shrink-0 opacity-85"
                  />
                  <div className="min-w-0">
                    <div className="text-[9px] font-black uppercase tracking-wider text-slate-400">
                      SENT
                    </div>
                    <div className="text-xs font-bold text-slate-200 truncate">
                      {sent.display_name}
                    </div>
                  </div>
                </div>

                <span className="w-8 h-8 rounded-full bg-amber-400/15 border border-amber-400/45 flex items-center justify-center shrink-0">
                  <ArrowLeftRight className="w-4 h-4 text-amber-300" />
                </span>

                <div className="flex items-center gap-2 min-w-0 text-right">
                  <div className="min-w-0">
                    <div className="text-[9px] font-black uppercase tracking-wider text-amber-300">
                      RECEIVED
                    </div>
                    <div className="text-xs font-black text-white truncate">
                      {received.display_name}
                    </div>
                  </div>
                  <img
                    src={received.artwork_url}
                    alt={received.display_name}
                    className="w-9 h-9 object-contain shrink-0"
                  />
                </div>
              </div>
            )}

            {/* 4 Action Buttons: ADD TO ACTIVE SQUAD | VIEW IN POKÉBOX | TRADE AGAIN | DONE */}
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                disabled={addedToSquad || !onAddToSquad}
                onClick={handleAddSquad}
                className={`py-2.5 px-3 rounded-xl text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                  addedToSquad
                    ? 'bg-emerald-500/20 border border-emerald-400/60 text-emerald-200'
                    : 'bg-gradient-to-r from-amber-400 to-amber-500 hover:brightness-110 text-slate-950 shadow-[0_0_20px_rgba(251,191,36,0.3)] disabled:opacity-50'
                }`}
              >
                {addedToSquad ? <Check className="w-3.5 h-3.5" /> : <ShieldPlus className="w-3.5 h-3.5" />}
                {addedToSquad ? 'Added to Squad' : 'Add to Active Squad'}
              </button>

              <button
                type="button"
                onClick={() => onGoToSquad?.()}
                className="py-2.5 px-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-extrabold uppercase tracking-wider text-white inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Box className="w-3.5 h-3.5 text-sky-300" />
                View in PokéBox
              </button>

              <button
                type="button"
                onClick={() => (onTradeAgain ? onTradeAgain() : onClose?.())}
                className="py-2.5 px-3 rounded-xl bg-gradient-to-r from-blue-600/80 to-violet-600/80 hover:brightness-110 border border-violet-400/45 text-xs font-extrabold uppercase tracking-wider text-white inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Trade Again
              </button>

              <button
                type="button"
                onClick={onClose}
                className="py-2.5 px-3 rounded-xl bg-white/5 hover:bg-white/12 border border-white/15 text-xs font-extrabold uppercase tracking-wider text-slate-200 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
