import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Backpack,
  Check,
  Cherry,
  PackagePlus,
  Sparkles,
  X,
} from 'lucide-react';
import { CATCH_BALLS, CATCH_BERRIES } from '../../catch/catchEngine.js';
import { playSfx } from '../../lib/audioEngine.ts';

export interface CatchTrainerBagModalProps {
  open: boolean;
  onClose: () => void;
  inventory: Record<string, number>;
  selectedBallId: string;
  activeBerryId?: string | null;
  inActiveEncounter?: boolean;
  onSelectBall: (ballId: string) => void;
  onUseBerry?: (berryId: string) => void;
  onRestockItems?: () => void;
  onVisitMyPokemon?: () => void;
}

export function BagBallSvg({ ballId, className = 'w-10 h-10' }: { ballId: string; className?: string }) {
  const ball = CATCH_BALLS.find((b) => b.id === ballId) || CATCH_BALLS[0];
  const isMaster = ballId === 'master-ball';
  const isQuick = ballId === 'quick-ball';
  const isGreat = ballId === 'great-ball';
  const isUltra = ballId === 'ultra-ball';

  return (
    <svg viewBox="0 0 44 44" className={className} aria-hidden="true">
      <defs>
        <radialGradient id={`bag-gloss-${ballId}`} cx="34%" cy="28%" r="60%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.6" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="22" cy="22" r="19" fill="#0F172A" stroke="#CBD5E1" strokeWidth="1.5" />
      <path d="M3.5 22 A18.5 18.5 0 0 1 40.5 22 Z" fill={ball.topColor} />
      <path d="M3.5 22 A18.5 18.5 0 0 0 40.5 22 Z" fill={ball.bottomColor} />
      {isGreat && (
        <>
          <path d="M9 11 L15 16 L12 19 L7 14 Z" fill="#EF4444" />
          <path d="M35 11 L29 16 L32 19 L37 14 Z" fill="#EF4444" />
        </>
      )}
      {isUltra && (
        <path d="M14 5.5 L14 14 Q22 18 30 14 L30 5.5" fill="none" stroke="#FACC15" strokeWidth="3.2" strokeLinecap="round" />
      )}
      {isQuick && (
        <path d="M12 7 L32 18 M32 7 L12 18" stroke="#FACC15" strokeWidth="3" strokeLinecap="round" />
      )}
      {isMaster && (
        <>
          <circle cx="11.5" cy="13.5" r="3.4" fill="#EC4899" />
          <circle cx="32.5" cy="13.5" r="3.4" fill="#EC4899" />
          <path d="M18 15 L19.5 9.5 L22 13 L24.5 9.5 L26 15" fill="none" stroke="#F8FAFC" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
      <line x1="3" y1="22" x2="41" y2="22" stroke={ball.bandColor} strokeWidth="3.8" />
      <circle cx="22" cy="22" r="6" fill="#F8FAFC" stroke="#0F172A" strokeWidth="2.8" />
      <circle cx="22" cy="22" r="2.2" fill={ball.accentHex} opacity="0.65" />
      <circle cx="18" cy="14" r="9" fill={`url(#bag-gloss-${ballId})`} />
    </svg>
  );
}

export function BagBerrySvg({ berryId, className = 'w-10 h-10' }: { berryId: string; className?: string }) {
  if (berryId === 'golden-razz-berry') {
    return (
      <svg viewBox="0 0 44 44" className={className} aria-hidden="true">
        <path d="M16 11 Q22 4 28 11" fill="none" stroke="#22C55E" strokeWidth="3" strokeLinecap="round" />
        <ellipse cx="22" cy="12" rx="7" ry="3.2" fill="#16A34A" />
        <circle cx="17" cy="21" r="6.5" fill="#FBBF24" />
        <circle cx="27" cy="21" r="6.5" fill="#F59E0B" />
        <circle cx="22" cy="26" r="7.5" fill="#FDE047" />
        <circle cx="22" cy="33" r="5" fill="#D97706" />
        <circle cx="18" cy="20" r="2.2" fill="#FEF9C3" opacity="0.95" />
      </svg>
    );
  }
  if (berryId === 'silver-pinap-berry') {
    return (
      <svg viewBox="0 0 44 44" className={className} aria-hidden="true">
        <path d="M17 13 L22 5 L27 13 M13 15 L22 9 L31 15" fill="none" stroke="#0EA5E9" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
        <ellipse cx="22" cy="26" rx="11" ry="12.5" fill="#E2E8F0" stroke="#38BDF8" strokeWidth="2" />
        <path d="M15 21 L29 31 M29 21 L15 31" stroke="#94A3B8" strokeWidth="1.6" opacity="0.7" />
        <circle cx="18" cy="21" r="2.5" fill="#FFFFFF" opacity="0.9" />
      </svg>
    );
  }
  if (berryId === 'pinap-berry') {
    return (
      <svg viewBox="0 0 44 44" className={className} aria-hidden="true">
        <path d="M16 13 L22 5 L28 13 M13 16 L22 9 L31 16" fill="none" stroke="#16A34A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        <ellipse cx="22" cy="27" rx="11" ry="12" fill="#FACC15" stroke="#D97706" strokeWidth="1.8" />
        <path d="M15 22 L29 32 M29 22 L15 32" stroke="#B45309" strokeWidth="1.6" opacity="0.55" />
        <circle cx="18" cy="21" r="2.5" fill="#FEF9C3" opacity="0.9" />
      </svg>
    );
  }
  if (berryId === 'nanab-berry') {
    return (
      <svg viewBox="0 0 44 44" className={className} aria-hidden="true">
        <path d="M14 31 C11 22 17 11 28 10 C25 18 27 27 33 32 C25 36 18 35 14 31 Z" fill="#F472B6" stroke="#DB2777" strokeWidth="1.6" />
        <path d="M17 28 C16 21 20 15 26 13" fill="none" stroke="#FDF2F8" strokeWidth="2.2" strokeLinecap="round" opacity="0.85" />
        <circle cx="29" cy="10" r="2.6" fill="#22C55E" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 44 44" className={className} aria-hidden="true">
      <path d="M16 11 Q22 4 28 11" fill="none" stroke="#22C55E" strokeWidth="3" strokeLinecap="round" />
      <ellipse cx="22" cy="12" rx="7" ry="3.2" fill="#16A34A" />
      <circle cx="17" cy="21" r="6.5" fill="#EC4899" />
      <circle cx="27" cy="21" r="6.5" fill="#DB2777" />
      <circle cx="22" cy="26" r="7.5" fill="#F472B6" />
      <circle cx="22" cy="33" r="5" fill="#BE185D" />
      <circle cx="18" cy="20" r="2.2" fill="#FCE7F3" opacity="0.95" />
    </svg>
  );
}

/**
 * Adorable Warm-Cream & Pastel Items-Only TRAINER'S BAG Modal (`z-50`).
 * STRICT SEPARATION RULE: Displays ONLY consumable Poké Balls and Berries/Fruits — NEVER Pokémon.
 */
export default function CatchTrainerBagModal({
  open,
  onClose,
  inventory = {},
  selectedBallId,
  activeBerryId = null,
  inActiveEncounter = false,
  onSelectBall,
  onUseBerry,
  onRestockItems,
  onVisitMyPokemon,
}: CatchTrainerBagModalProps) {
  const [tab, setTab] = useState<'balls' | 'berries'>('balls');

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const totalBalls = CATCH_BALLS.reduce((sum, b) => sum + Number(inventory[b.id] || 0), 0);
  const totalBerries = CATCH_BERRIES.reduce((sum, b) => sum + Number(inventory[b.id] || 0), 0);
  const isCurrentTabEmpty = tab === 'balls' ? totalBalls === 0 : totalBerries === 0;

  return (
    <div
      data-testid="catch-trainer-bag-modal"
      role="dialog"
      aria-modal="true"
      aria-label="Trainer's Bag — Poké Balls and Berries"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-[#080c16]/72 backdrop-blur-md"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-xl max-h-[86dvh] flex flex-col overflow-hidden rounded-3xl border-2 border-[#E9C99B] bg-gradient-to-b from-[#FFF9F0] via-[#FFF4E4] to-[#FDEBD6] text-[#2B2030] shadow-[0_26px_70px_rgba(0,0,0,0.65),0_0_40px_rgba(251,191,36,0.22)]"
      >
        {/* Soft Warm Pastel Satchel Header */}
        <div className="relative z-10 px-5 pt-5 pb-3.5 border-b border-[#EED6B5] bg-gradient-to-r from-[#FFEFD5] via-[#FFF5E7] to-[#FCE4EC] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#FDBA74] via-[#FB923C] to-[#F472B6] border-2 border-white flex items-center justify-center shadow-md shrink-0">
              <Backpack className="w-6 h-6 text-white drop-shadow-sm" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="font-display text-lg sm:text-xl font-black uppercase tracking-wide text-[#2B2030] leading-tight">
                  TRAINER&apos;S BAG
                </h2>
                <span className="px-2 py-0.5 rounded-full bg-rose-500/12 border border-rose-400/45 text-[10px] font-black uppercase tracking-wider text-rose-700">
                  Items Only
                </span>
              </div>
              <p className="text-[11px] font-medium text-[#6B576F] mt-0.5 truncate">
                Cozy satchel for Poké Balls &amp; tasty Berries
              </p>
            </div>
          </div>

          <button
            type="button"
            aria-label="Close Trainer's Bag"
            onClick={() => {
              playSfx('sfx-ui-select');
              onClose();
            }}
            className="w-9 h-9 rounded-2xl bg-white/85 hover:bg-white border border-[#E5C9A3] text-[#4C3A51] flex items-center justify-center shadow-sm transition-all active:scale-[0.95] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Soft 2-Tab Pill Switcher */}
        <div className="relative z-10 px-5 pt-3.5 pb-2">
          <div className="relative grid grid-cols-2 p-1 rounded-2xl bg-[#F3E2CA]/90 border border-[#E5C9A3]">
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute top-1 bottom-1 w-[calc(50%-4px)] rounded-xl bg-white shadow-sm border transition-transform duration-200 motion-reduce:transition-none ${
                tab === 'balls'
                  ? 'translate-x-0 border-amber-300'
                  : 'translate-x-[calc(100%+4px)] border-pink-300'
              }`}
            />
            <button
              type="button"
              data-testid="bag-tab-balls"
              onClick={() => {
                playSfx('sfx-ui-select');
                setTab('balls');
              }}
              className={`relative z-10 py-2 px-3 rounded-xl text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                tab === 'balls' ? 'text-[#9A3412]' : 'text-[#6B576F] hover:text-[#2B2030]'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-500" />
              <span>Poké Balls</span>
              <span className="px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-900 font-mono-num text-[10px]">
                ×{totalBalls}
              </span>
            </button>
            <button
              type="button"
              data-testid="bag-tab-berries"
              onClick={() => {
                playSfx('sfx-ui-select');
                setTab('berries');
              }}
              className={`relative z-10 py-2 px-3 rounded-xl text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                tab === 'berries' ? 'text-[#9D174D]' : 'text-[#6B576F] hover:text-[#2B2030]'
              }`}
            >
              <Cherry className="w-3.5 h-3.5 text-pink-500" />
              <span>Berries &amp; Fruits</span>
              <span className="px-1.5 py-0.5 rounded-full bg-pink-100 text-pink-900 font-mono-num text-[10px]">
                ×{totalBerries}
              </span>
            </button>
          </div>
        </div>

        {/* Scrollable Items List (STRICTLY Balls & Berries — NEVER Pokémon) */}
        <div className="relative z-10 flex-1 overflow-y-auto px-5 py-3 space-y-2.5">
          {isCurrentTabEmpty && (
            <div className="rounded-2xl border border-amber-300 bg-amber-50/90 p-4 text-center space-y-2.5">
              <p className="text-xs font-bold text-amber-950">
                Your {tab === 'balls' ? 'Poké Ball pouch' : 'Berry basket'} is running empty!
              </p>
              <p className="text-[11px] text-[#6B576F]">
                Grab a complimentary Trainer Supply refill to keep exploring Generations 1–9.
              </p>
              {onRestockItems && (
                <button
                  type="button"
                  onClick={() => {
                    playSfx('sfx-role-lock');
                    onRestockItems();
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 text-white text-xs font-black uppercase tracking-wider shadow-sm transition-transform active:scale-[0.97] cursor-pointer"
                >
                  <PackagePlus className="w-3.5 h-3.5" />
                  Restock Free Supplies
                </button>
              )}
            </div>
          )}

          {tab === 'balls' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5" data-testid="bag-balls-list">
              {CATCH_BALLS.map((ball) => {
                const qty = Math.max(0, Number(inventory[ball.id] || 0));
                const isActive = selectedBallId === ball.id;
                const isOut = qty <= 0;

                return (
                  <div
                    key={ball.id}
                    data-testid={`bag-item-${ball.id}`}
                    className={`rounded-2xl border p-3 flex items-center gap-3 transition-all duration-200 motion-reduce:transition-none ${
                      isActive
                        ? 'bg-white border-emerald-400 ring-2 ring-emerald-300/45 shadow-md'
                        : isOut
                          ? 'bg-white/50 border-[#EAD8C0] opacity-70'
                          : 'bg-white/88 border-[#EAD6B7] hover:border-amber-400 hover:-translate-y-0.5 shadow-sm'
                    }`}
                  >
                    <div className="w-12 h-12 rounded-2xl bg-[#FFF6E8] border border-[#F0D9B7] flex items-center justify-center shrink-0">
                      <BagBallSvg ballId={ball.id} className="w-9 h-9" />
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="font-display text-xs font-black text-[#2B2030] truncate">
                          {ball.name}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded-full font-mono-num text-[10px] font-black shrink-0 ${
                            isOut
                              ? 'bg-rose-100 text-rose-700 border border-rose-200'
                              : 'bg-amber-100 text-amber-900 border border-amber-200'
                          }`}
                        >
                          ×{qty}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="px-1.5 py-0.5 rounded-md bg-teal-50 border border-teal-200 text-[9px] font-mono-num font-black text-teal-800">
                          {ball.rateLabel || `${ball.multiplier}×`}
                        </span>
                        <span className="text-[10px] text-[#6B576F] truncate">
                          {ball.blurb}
                        </span>
                      </div>

                      <div className="pt-0.5">
                        {isOut ? (
                          <button
                            type="button"
                            onClick={() => {
                              playSfx('sfx-ui-select');
                              onRestockItems?.();
                            }}
                            className="w-full py-1 px-2.5 rounded-xl bg-amber-100 hover:bg-amber-200 text-[10px] font-bold text-amber-900 transition-transform active:scale-[0.97] cursor-pointer"
                          >
                            Out of stock · Restock
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              playSfx('sfx-role-lock');
                              onSelectBall(ball.id);
                            }}
                            className={`w-full py-1 px-2.5 rounded-xl text-[10px] font-black uppercase tracking-wider inline-flex items-center justify-center gap-1 transition-all active:scale-[0.97] cursor-pointer ${
                              isActive
                                ? 'bg-emerald-500 text-white shadow-sm'
                                : 'bg-[#F5E7D3] hover:bg-emerald-500 hover:text-white text-[#4A374F]'
                            }`}
                          >
                            {isActive ? (
                              <>
                                <Check className="w-3 h-3 stroke-[3]" />
                                Active
                              </>
                            ) : (
                              'Equip'
                            )}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'berries' && (
            <div className="space-y-2.5" data-testid="bag-berries-list">
              {CATCH_BERRIES.map((berry) => {
                const qty = Math.max(0, Number(inventory[berry.id] || 0));
                const isActive = activeBerryId === berry.id;
                const isOut = qty <= 0;

                return (
                  <div
                    key={berry.id}
                    data-testid={`bag-item-${berry.id}`}
                    className={`rounded-2xl border p-3 flex items-center justify-between gap-3 transition-all duration-200 motion-reduce:transition-none ${
                      isActive
                        ? 'bg-pink-50 border-pink-400 ring-2 ring-pink-300/45 shadow-md'
                        : isOut
                          ? 'bg-white/50 border-[#EAD8C0] opacity-70'
                          : 'bg-white/90 border-[#F2D1DC] hover:border-pink-400 hover:-translate-y-0.5 shadow-sm'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-12 h-12 rounded-2xl bg-[#FFF0F6] border border-[#F8C8DC] flex items-center justify-center shrink-0">
                        <BagBerrySvg berryId={berry.id} className="w-9 h-9" />
                      </div>
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="font-display text-xs sm:text-sm font-black text-[#2B2030] truncate">
                            {berry.name}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded-full font-mono-num text-[10px] font-black shrink-0 ${
                              isOut
                                ? 'bg-rose-100 text-rose-700 border border-rose-200'
                                : 'bg-pink-100 text-pink-900 border border-pink-200'
                            }`}
                          >
                            ×{qty}
                          </span>
                        </div>
                        <p className="text-[11px] font-medium text-[#7A4E66] leading-snug">
                          {berry.effect}
                        </p>
                      </div>
                    </div>

                    <div className="shrink-0">
                      {isOut ? (
                        <button
                          type="button"
                          onClick={() => {
                            playSfx('sfx-ui-select');
                            onRestockItems?.();
                          }}
                          className="px-3 py-1.5 rounded-xl bg-amber-100 hover:bg-amber-200 text-[10px] font-bold text-amber-900 transition-transform active:scale-[0.97] cursor-pointer"
                        >
                          Restock
                        </button>
                      ) : inActiveEncounter && onUseBerry ? (
                        <button
                          type="button"
                          disabled={isActive}
                          onClick={() => {
                            playSfx('sfx-role-lock');
                            onUseBerry(berry.id);
                            onClose();
                          }}
                          className={`px-3.5 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all active:scale-[0.97] cursor-pointer disabled:cursor-default ${
                            isActive
                              ? 'bg-pink-500 text-white'
                              : 'bg-gradient-to-r from-pink-500 to-rose-400 text-white shadow-sm hover:brightness-105'
                          }`}
                        >
                          {isActive ? 'Active ✦' : 'Use'}
                        </button>
                      ) : (
                        <span className="inline-block px-2.5 py-1 rounded-xl bg-[#F5E7D3] text-[10px] font-bold text-[#6B576F]">
                          Ready in Field
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Cute Footer Note: Exact Separation Reminder */}
        <div className="relative z-10 px-5 py-3.5 border-t border-[#EED6B5] bg-[#FFF2DF] flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-[#5E4B63]">
            Looking for your Pokémon? They live in your
          </span>
          <button
            type="button"
            data-testid="bag-visit-my-pokemon-btn"
            onClick={() => {
              playSfx('sfx-ui-select');
              onClose();
              onVisitMyPokemon?.();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-[11px] font-black shadow-sm transition-all active:scale-[0.97] cursor-pointer"
          >
            <span>My Pokémon Squad</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
