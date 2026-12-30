import React, { useEffect, useState } from 'react';
import { AlertTriangle, Check } from 'lucide-react';
import { playRoundResultChime } from '../../lib/battleAudio.ts';

export interface RoundResultCardProps {
  roundNumber: number;
  totalRounds: number;
  didWin: boolean;
  player1Name?: string;
  player2Name?: string;
  p1PokemonName: string;
  p1PokemonId: number;
  p1ArtworkUrl: string;
  p1HpPct: number;
  p2PokemonName: string;
  p1Score: number;
  p2Score: number;
  speed?: 1 | 2;
  muted?: boolean;
  onContinue: () => void;
}

/**
 * Clean, fast-reading "ROUND WON!" (Gold/Emerald Hex Frame + Green WIN ✓) and
 * "ROUND LOST" (Crimson Steel Frame + Cracked Glass + Angled Red K.O. Stamp)
 * overlay cards displayed for 1.8s between Auto Battle rounds (tap/click to advance immediately).
 */
export default function RoundResultCard({
  roundNumber,
  totalRounds,
  didWin,
  player1Name = 'PLAYER 1',
  player2Name = 'CPU',
  p1PokemonName,
  p1PokemonId,
  p1ArtworkUrl,
  p1HpPct,
  p2PokemonName,
  p1Score,
  p2Score,
  speed = 1,
  muted = false,
  onContinue,
}: RoundResultCardProps) {
  const [imgErr, setImgErr] = useState(false);
  const durationMs = speed === 2 ? 1000 : 1800;
  const isLastRound = roundNumber >= totalRounds;

  useEffect(() => {
    setImgErr(false);
    if (!muted) {
      playRoundResultChime(didWin);
    }
    const timer = window.setTimeout(() => {
      onContinue();
    }, durationMs);
    return () => window.clearTimeout(timer);
  }, [roundNumber, didWin, durationMs, muted, onContinue]);

  const portraitSrc = imgErr
    ? `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${Math.max(1, p1PokemonId || 25)}.png`
    : p1ArtworkUrl ||
      `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${Math.max(1, p1PokemonId || 25)}.png`;

  return (
    <div
      data-testid="round-result-card"
      data-round-outcome={didWin ? 'won' : 'lost'}
      role="button"
      tabIndex={0}
      aria-label={`Round ${roundNumber} ${didWin ? 'Won' : 'Lost'}. Click to continue.`}
      onClick={onContinue}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onContinue();
        }
      }}
      className="absolute inset-0 z-40 flex items-center justify-center bg-[#050914]/60 backdrop-blur-[3px] p-3 sm:p-4 cursor-pointer select-none"
    >
      {didWin ? (
        /* ROUND WON! — Gold & Emerald Frosted Glass Card with Hexagonal Portrait */
        <div className="relative w-[92%] max-w-md rounded-2xl bg-[#0d1422]/85 backdrop-blur-xl border-2 border-amber-300/80 p-4 sm:p-6 text-center space-y-3.5 shadow-[0_0_55px_rgba(251,191,36,0.3),0_0_24px_rgba(16,185,129,0.28)] overflow-hidden">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'radial-gradient(circle at 50% 42%, rgba(251,191,36,0.22) 0%, rgba(16,185,129,0.12) 45%, transparent 72%)',
            }}
          />

          {/* Top Pill */}
          <div className="relative z-10 inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-gradient-to-r from-amber-500/20 via-emerald-500/20 to-amber-500/20 border border-amber-300/65 text-[10px] sm:text-[11px] font-black uppercase tracking-[0.2em] text-amber-200">
            ★ ROUND {roundNumber} COMPLETE ★
          </div>

          {/* Bold Metallic Gold Headline */}
          <h3 className="relative z-10 font-display text-3xl sm:text-4xl font-black uppercase tracking-tight bg-gradient-to-b from-amber-100 via-yellow-300 to-amber-500 bg-clip-text text-transparent drop-shadow-[0_4px_16px_rgba(251,191,36,0.45)]">
            ROUND WON!
          </h3>

          {/* Center Hexagonal Gold-Framed Portrait + Green WIN ✓ Badge */}
          <div className="relative z-10 flex items-center justify-center py-1">
            <div className="relative w-28 h-28 sm:w-32 sm:h-32 flex items-center justify-center">
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-br from-amber-300 via-emerald-400 to-amber-400 p-[3px] shadow-[0_0_30px_rgba(251,191,36,0.5)]"
                style={{
                  clipPath: 'polygon(50% 0%, 93% 25%, 93% 75%, 50% 100%, 7% 75%, 7% 25%)',
                }}
              >
                <div
                  className="w-full h-full bg-[#091222]"
                  style={{
                    clipPath: 'polygon(50% 0%, 93% 25%, 93% 75%, 50% 100%, 7% 75%, 7% 25%)',
                  }}
                />
              </div>
              <img
                src={portraitSrc}
                alt={p1PokemonName}
                onError={() => setImgErr(true)}
                className="relative z-10 w-24 h-24 sm:w-28 sm:h-28 object-contain drop-shadow-[0_10px_18px_rgba(0,0,0,0.8)]"
              />
              <span className="absolute -bottom-1 right-0 z-20 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-emerald-500 border border-emerald-200 text-[11px] font-black uppercase tracking-wider text-slate-950 shadow-[0_0_18px_rgba(16,185,129,0.75)]">
                WIN <Check className="w-3 h-3 stroke-[3]" />
              </span>
            </div>
          </div>

          {/* Quick Stat Line */}
          <div className="relative z-10 text-xs sm:text-sm font-black uppercase tracking-wider text-amber-100">
            {p1PokemonName.toUpperCase()} WINS BY K.O. •{' '}
            <span className="text-emerald-300">{Math.max(1, p1HpPct)}% HP LEFT</span>
          </div>

          {/* Compact Bottom Score Pill */}
          <div className="relative z-10 inline-flex items-center gap-3 px-4 py-1.5 rounded-full bg-[#070b14]/90 border border-white/15 font-mono-num text-xs sm:text-sm font-black">
            <span className="text-cyan-300 uppercase truncate max-w-[90px]">{player1Name}</span>
            <span className="text-amber-300 text-base">
              {p1Score} — {p2Score}
            </span>
            <span className="text-rose-300 uppercase truncate max-w-[90px]">{player2Name}</span>
          </div>
        </div>
      ) : (
        /* ROUND LOST — Crimson Steel Frame + Cracked Glass + Angled Red K.O. Stamp */
        <div className="relative w-[92%] max-w-md rounded-2xl bg-[#0d1422]/88 backdrop-blur-xl border-2 border-red-500/80 p-4 sm:p-6 text-center space-y-3.5 shadow-[0_0_55px_rgba(239,68,68,0.32)] overflow-hidden">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'radial-gradient(circle at 50% 42%, rgba(239,68,68,0.22) 0%, rgba(127,29,29,0.12) 48%, transparent 72%)',
            }}
          />
          {/* Subtle Cracked-Glass Corner Accents */}
          <svg
            aria-hidden="true"
            viewBox="0 0 400 320"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 w-full h-full opacity-40"
          >
            <path
              d="M 400 22 L 352 64 L 325 48 M 352 64 L 368 106 M 0 296 L 48 258 L 82 276 M 48 258 L 28 214"
              stroke="#fca5a5"
              strokeWidth="1.5"
              fill="none"
            />
          </svg>

          {/* Top Pill */}
          <div className="relative z-10 inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-red-950/80 border border-red-400/60 text-[10px] sm:text-[11px] font-black uppercase tracking-[0.2em] text-rose-200">
            ✦ ROUND {roundNumber} COMPLETE ✦
          </div>

          {/* Bold Metallic Crimson-Silver Headline */}
          <h3 className="relative z-10 font-display text-3xl sm:text-4xl font-black uppercase tracking-tight bg-gradient-to-b from-white via-rose-200 to-red-500 bg-clip-text text-transparent drop-shadow-[0_4px_16px_rgba(239,68,68,0.45)]">
            ROUND LOST
          </h3>

          {/* Center Dimmed Framed Portrait + Angled Glowing Red K.O. Stamp */}
          <div className="relative z-10 mx-auto w-full max-w-[260px] h-28 sm:h-32 rounded-xl bg-[#070b14]/90 border border-red-500/45 flex items-center justify-center overflow-hidden">
            <img
              src={portraitSrc}
              alt={p1PokemonName}
              onError={() => setImgErr(true)}
              className="w-24 h-24 sm:w-28 sm:h-28 object-contain opacity-50 grayscale-[0.4] brightness-75"
            />
            <div
              data-testid="round-lost-ko-stamp"
              className="animate-round-ko-stamp absolute px-5 py-1.5 rounded-lg border-4 border-red-400 bg-red-950/75 text-red-200 font-display text-2xl sm:text-3xl font-black tracking-[0.18em] shadow-[0_0_26px_rgba(239,68,68,0.85)]"
            >
              K.O.
            </div>
          </div>

          {/* Quick Stat Line */}
          <div className="relative z-10 inline-flex flex-wrap items-center justify-center gap-1.5 text-[11px] sm:text-xs font-black uppercase tracking-wider text-rose-100">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <span>
              DEFEATED BY {p2PokemonName.toUpperCase()} •{' '}
              {isLastRound ? 'FINAL ROUND COMPLETE' : 'NEXT FIGHTER READY'}
            </span>
          </div>

          {/* Compact Bottom Score Pill */}
          <div className="relative z-10 inline-flex items-center gap-3 px-4 py-1.5 rounded-full bg-[#070b14]/90 border border-white/15 font-mono-num text-xs sm:text-sm font-black">
            <span className="text-cyan-300 uppercase truncate max-w-[90px]">{player1Name}</span>
            <span className="text-amber-300 text-base">
              {p1Score} — {p2Score}
            </span>
            <span className="text-rose-300 uppercase truncate max-w-[90px]">{player2Name}</span>
          </div>
        </div>
      )}
    </div>
  );
}
