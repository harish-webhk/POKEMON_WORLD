import React, { useEffect, useState } from 'react';
import { playChargeWhoosh, playRoundGong } from '../../lib/battleAudio.ts';
import { playPokemonCry } from '../../lib/audioEngine.ts';

export interface RoundIntroFighter {
  pokemonId: number;
  baseSpeciesId?: number;
  name: string;
  artworkUrl: string;
}

/**
 * High-energy Red & Yellow Round Intro Battle Card triggered before EVERY Auto Battle round
 * (ROUND 1 through ROUND N).
 * - Duration: 1.8s at 1x speed (1.0s at 2x speed), instant skip on click/tap.
 * - Left angled crimson card (Player 1) slams in from left.
 * - Right angled electric-yellow card (Opponent/CPU) slams in from right.
 * - Center diagonal crimson & yellow energy slash X, blazing metallic VS, role pill,
 *   metallic ROUND {n} headline, and final 450ms FIGHT! slam with gong SFX.
 */
export default function RoundIntroOverlay({
  roundNumber,
  roleLabel = 'ACE',
  player1Label = 'PLAYER 1',
  player2Label = 'CPU',
  fighter1,
  fighter2,
  speed = 1,
  muted = false,
  onComplete,
}: {
  roundNumber: number;
  roleLabel?: string;
  player1Label?: string;
  player2Label?: string;
  fighter1: RoundIntroFighter;
  fighter2: RoundIntroFighter;
  speed?: 1 | 2;
  muted?: boolean;
  onComplete: () => void;
}) {
  const [fightPhase, setFightPhase] = useState(false);
  const [imgErr1, setImgErr1] = useState(false);
  const [imgErr2, setImgErr2] = useState(false);

  const totalMs = speed === 2 ? 1000 : 1800;
  const fightAtMs = Math.max(450, totalMs - 450);

  useEffect(() => {
    setFightPhase(false);
    setImgErr1(false);
    setImgErr2(false);

    if (!muted) {
      playChargeWhoosh(speed === 2 ? 1.4 : 1);
      playPokemonCry(fighter1.pokemonId, 0.85, fighter1.baseSpeciesId);
    }

    const cry2Timer = window.setTimeout(() => {
      if (!muted) {
        playPokemonCry(fighter2.pokemonId, 0.85, fighter2.baseSpeciesId);
      }
    }, speed === 2 ? 240 : 420);

    const fightTimer = window.setTimeout(() => {
      setFightPhase(true);
      if (!muted) {
        playRoundGong();
      }
    }, fightAtMs);

    const endTimer = window.setTimeout(() => {
      onComplete();
    }, totalMs);

    return () => {
      window.clearTimeout(cry2Timer);
      window.clearTimeout(fightTimer);
      window.clearTimeout(endTimer);
    };
  }, [roundNumber, fighter1?.pokemonId, fighter2?.pokemonId, speed, muted, fightAtMs, totalMs, onComplete]);

  const cleanRole = String(roleLabel || '').trim().toUpperCase();
  const matchupBadge =
    cleanRole && !cleanRole.includes('MATCHUP') && !cleanRole.includes('CLASH')
      ? `${cleanRole} MATCHUP`
      : cleanRole || `ROUND ${roundNumber} CLASH`;

  const fallbackArt = (id: number) =>
    `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${Math.max(1, id || 25)}.png`;

  const art1 = imgErr1
    ? fallbackArt(fighter1.baseSpeciesId || fighter1.pokemonId)
    : fighter1.artworkUrl || fallbackArt(fighter1.pokemonId);

  const art2 = imgErr2
    ? fallbackArt(fighter2.baseSpeciesId || fighter2.pokemonId)
    : fighter2.artworkUrl || fallbackArt(fighter2.pokemonId);

  return (
    <div
      data-testid="round-intro-overlay"
      role="button"
      tabIndex={0}
      aria-label={`Round ${roundNumber}: ${fighter1.name} vs ${fighter2.name}. Click to skip intro.`}
      onClick={onComplete}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onComplete();
        }
      }}
      className={`absolute inset-0 z-40 flex items-center justify-center overflow-hidden bg-[#050814]/65 backdrop-blur-[2px] cursor-pointer select-none ${
        fightPhase ? 'animate-promax-shake-normal' : ''
      }`}
    >
      {/* Dramatic Diagonal Crimson-Red (Left) & Electric-Yellow (Right) Energy Slash X */}
      <svg
        aria-hidden="true"
        viewBox="0 0 960 540"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-0 w-full h-full"
      >
        <defs>
          <linearGradient id="intro-red-slash" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#ef4444" stopOpacity="0.95" />
            <stop offset="50%" stopColor="#f97316" stopOpacity="0.95" />
            <stop offset="100%" stopColor="#ef4444" stopOpacity="0.15" />
          </linearGradient>
          <linearGradient id="intro-yellow-slash" x1="100%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#fde047" stopOpacity="0.98" />
            <stop offset="50%" stopColor="#f59e0b" stopOpacity="0.95" />
            <stop offset="100%" stopColor="#fde047" stopOpacity="0.15" />
          </linearGradient>
        </defs>
        {/* Crimson slash outer bloom + hot core */}
        <line
          x1="210"
          y1="-20"
          x2="750"
          y2="560"
          stroke="#ef4444"
          strokeWidth="36"
          opacity="0.32"
        />
        <line
          x1="210"
          y1="-20"
          x2="750"
          y2="560"
          stroke="url(#intro-red-slash)"
          strokeWidth="12"
        />
        <path
          d="M 210 -20 L 350 132 L 420 198 L 495 274 L 590 385 L 750 560"
          stroke="#fecaca"
          strokeWidth="3"
          fill="none"
        />

        {/* Electric yellow slash outer bloom + hot core */}
        <line
          x1="750"
          y1="-20"
          x2="210"
          y2="560"
          stroke="#facc15"
          strokeWidth="36"
          opacity="0.32"
        />
        <line
          x1="750"
          y1="-20"
          x2="210"
          y2="560"
          stroke="url(#intro-yellow-slash)"
          strokeWidth="12"
        />
        <path
          d="M 750 -20 L 615 128 L 542 204 L 468 278 L 362 390 L 210 560"
          stroke="#fef9c3"
          strokeWidth="3"
          fill="none"
        />
      </svg>

      {/* Center Collision Radial Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 48%, rgba(254, 240, 138, 0.36) 0%, rgba(239, 68, 68, 0.2) 28%, transparent 62%)',
        }}
      />

      {/* Left & Right Angled Fighter Cards */}
      <div className="relative z-10 w-full max-w-[900px] px-2 sm:px-6 flex items-center justify-between gap-2 sm:gap-4">
        {/* LEFT CARD — PLAYER 1 (CRIMSON RED) */}
        <div
          data-testid="round-intro-left-card"
          className="animate-round-intro-left w-[42%] sm:w-[34%] max-w-[270px] rounded-xl border-2 border-red-400/90 bg-gradient-to-br from-red-950/90 via-[#2a0a10]/90 to-[#11070c]/95 p-2 sm:p-3.5 shadow-[0_0_38px_rgba(239,68,68,0.55)] overflow-hidden"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-30"
            style={{
              background:
                'radial-gradient(circle at 50% 42%, rgba(248,113,113,0.75), transparent 68%)',
            }}
          />
          <div className="relative z-10 flex flex-col items-center">
            <img
              src={art1}
              alt={fighter1.name}
              onError={() => setImgErr1(true)}
              className="w-20 h-20 sm:w-32 md:w-36 sm:h-32 md:h-36 object-contain drop-shadow-[0_12px_20px_rgba(0,0,0,0.85)]"
            />
            <div className="w-full mt-1.5 sm:mt-2 pt-1.5 border-t border-red-400/40 text-left">
              <div className="text-[8px] sm:text-[10px] font-black uppercase tracking-[0.2em] text-red-200/90 truncate">
                {player1Label}
              </div>
              <div className="font-display text-xs sm:text-xl font-black italic uppercase tracking-tight text-white truncate drop-shadow">
                {fighter1.name}
              </div>
            </div>
          </div>
        </div>

        {/* RIGHT CARD — OPPONENT / CPU (ELECTRIC YELLOW / GOLD) */}
        <div
          data-testid="round-intro-right-card"
          className="animate-round-intro-right w-[42%] sm:w-[34%] max-w-[270px] rounded-xl border-2 border-yellow-300/95 bg-gradient-to-bl from-amber-950/90 via-[#2b1f07]/90 to-[#120e05]/95 p-2 sm:p-3.5 shadow-[0_0_38px_rgba(250,204,21,0.55)] overflow-hidden"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-30"
            style={{
              background:
                'radial-gradient(circle at 50% 42%, rgba(253,224,71,0.75), transparent 68%)',
            }}
          />
          <div className="relative z-10 flex flex-col items-center">
            <img
              src={art2}
              alt={fighter2.name}
              onError={() => setImgErr2(true)}
              className="w-20 h-20 sm:w-32 md:w-36 sm:h-32 md:h-36 object-contain drop-shadow-[0_12px_20px_rgba(0,0,0,0.85)]"
            />
            <div className="w-full mt-1.5 sm:mt-2 pt-1.5 border-t border-yellow-300/40 text-right">
              <div className="text-[8px] sm:text-[10px] font-black uppercase tracking-[0.2em] text-yellow-200/90 truncate">
                {player2Label}
              </div>
              <div className="font-display text-xs sm:text-xl font-black italic uppercase tracking-tight text-white truncate drop-shadow">
                {fighter2.name}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* CENTER CLASH STACK: VS + ROLE PILL + ROUND {n} + FIGHT! */}
      <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center px-3 text-center">
        <div
          style={{
            textShadow:
              '0 0 28px rgba(251,191,36,0.9), 0 0 12px rgba(239,68,68,0.8), 0 4px 10px rgba(0,0,0,0.9)',
          }}
          className="font-display text-4xl sm:text-6xl md:text-7xl font-black italic tracking-tighter bg-gradient-to-b from-white via-yellow-300 to-red-500 bg-clip-text text-transparent leading-none"
        >
          VS
        </div>

        <div className="mt-1 sm:mt-2 px-3 sm:px-4 py-0.5 sm:py-1 rounded-full bg-[#1a0a0d]/90 border border-amber-300/75 text-[9px] sm:text-xs font-black uppercase tracking-[0.22em] text-amber-200 shadow-[0_4px_18px_rgba(0,0,0,0.75)]">
          {matchupBadge}
        </div>

        <div
          data-testid="round-intro-number"
          style={{
            textShadow: '0 4px 18px rgba(239,68,68,0.65), 0 2px 6px rgba(0,0,0,0.95)',
          }}
          className="mt-1 sm:mt-1.5 font-display text-2xl sm:text-5xl font-black uppercase tracking-tight bg-gradient-to-b from-amber-100 via-yellow-300 to-orange-500 bg-clip-text text-transparent leading-none"
        >
          ROUND {roundNumber}
        </div>

        <div className="h-9 sm:h-12 mt-1 flex items-center justify-center">
          {fightPhase && (
            <div
              data-testid="round-intro-fight-banner"
              style={{
                textShadow:
                  '0 0 28px rgba(250,204,21,0.95), 0 0 14px rgba(239,68,68,0.9), 0 4px 12px rgba(0,0,0,0.95)',
              }}
              className="animate-round-fight-slam font-display text-2xl sm:text-4xl md:text-5xl font-black italic uppercase tracking-wider bg-gradient-to-b from-white via-yellow-200 to-red-500 bg-clip-text text-transparent"
            >
              FIGHT!
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
