import { useEffect, useMemo } from 'react';
import { Sparkles } from 'lucide-react';
import {
  DESTINATION_MAP,
  RARITY_META,
  SEASON_META,
  TIME_META,
  WEATHER_META,
} from '../../catch/world/worldConfig.js';
import { audioManager } from '../../audio/AudioManager.js';

const TIME_TINTS = {
  morning: 'from-amber-400/18 via-sky-300/8 to-slate-950/55',
  afternoon: 'from-sky-400/10 via-transparent to-slate-950/45',
  evening: 'from-orange-500/24 via-fuchsia-900/18 to-slate-950/65',
  night: 'from-indigo-950/60 via-slate-950/50 to-slate-950/80',
};

const SEASON_TINTS = {
  spring: 'rgba(249, 168, 212, 0.08)',
  summer: 'rgba(251, 191, 36, 0.08)',
  autumn: 'rgba(251, 146, 60, 0.10)',
  winter: 'rgba(125, 211, 252, 0.11)',
};

/**
 * Lightweight, GPU-friendly ambient weather/season/time atmosphere + Rare Encounter spotlight.
 * Also plays gentle, mute-aware WebAudio weather ambience (rain/wind/storm) cleaned up on unmount.
 */
export default function WorldAtmosphereOverlay({
  destinationId,
  world,
  cameraLive = false,
  rareBanner = null,
}) {
  const dest = DESTINATION_MAP.get(destinationId);
  const season = world?.season || 'spring';
  const weather = world?.weather || 'sunny';
  const timeSlot = world?.timeSlot || 'afternoon';

  // Deterministic lightweight particle descriptors (CSS-only transforms, no heavy loops)
  const particles = useMemo(() => {
    const count =
      weather === 'rain' || weather === 'thunderstorm'
        ? 26
        : weather === 'snow' || weather === 'ashfall' || weather === 'sandstorm'
          ? 20
          : weather === 'windy'
            ? 12
            : 0;
    return Array.from({ length: count }, (_, i) => ({
      id: i,
      left: `${((i * 37) % 98) + 1}%`,
      delay: `${((i * 0.23) % 2.4).toFixed(2)}s`,
      dur:
        weather === 'rain' || weather === 'thunderstorm'
          ? `${(0.75 + (i % 5) * 0.12).toFixed(2)}s`
          : weather === 'windy' || weather === 'sandstorm'
            ? `${(1.3 + (i % 4) * 0.35).toFixed(2)}s`
            : `${(3.6 + (i % 5) * 0.7).toFixed(2)}s`,
      size: 3 + (i % 4),
    }));
  }, [weather]);

  // Subtle ambient weather audio (WebAudio pink/filtered noise) — respects global mute/volume
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const isAudibleWeather =
      weather === 'rain' || weather === 'thunderstorm' || weather === 'windy' || weather === 'sandstorm';
    if (!isAudibleWeather) return undefined;

    let stopped = false;
    let ctx = null;
    let source = null;
    let gain = null;

    const startAmbience = () => {
      try {
        const settings = audioManager?.getSettings?.();
        if (settings?.muted || Number(settings?.masterVolume ?? 1) <= 0.01) return;
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        ctx = new AudioCtx();
        if (ctx.state === 'suspended') {
          ctx.close().catch(() => {});
          ctx = null;
          return;
        }
        const bufferSize = ctx.sampleRate * 2;
        const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
        const data = buffer.getChannelData(0);
        let last = 0;
        for (let i = 0; i < bufferSize; i += 1) {
          const white = Math.random() * 2 - 1;
          data[i] = (last + 0.02 * white) / 1.02;
          last = data[i];
          data[i] *= 1.8;
        }
        source = ctx.createBufferSource();
        source.buffer = buffer;
        source.loop = true;

        const filter = ctx.createBiquadFilter();
        filter.type = weather === 'rain' || weather === 'thunderstorm' ? 'bandpass' : 'lowpass';
        filter.frequency.value = weather === 'rain' || weather === 'thunderstorm' ? 1100 : 420;

        gain = ctx.createGain();
        const vol =
          0.025 *
          Number(settings?.masterVolume ?? 0.7) *
          Number(settings?.sfxVolume ?? 0.8);
        gain.gain.value = stopped ? 0 : Math.min(0.035, Math.max(0.004, vol));

        source.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);
        source.start();
      } catch {
        // Silently skip if browser blocks autoplay
      }
    };

    startAmbience();

    return () => {
      stopped = true;
      try {
        source?.stop();
      } catch {
        /* ignore */
      }
      ctx?.close?.().catch(() => {});
    };
  }, [weather]);

  const timeGrad = TIME_TINTS[timeSlot] || TIME_TINTS.afternoon;
  const seasonGlow = SEASON_TINTS[season] || SEASON_TINTS.spring;

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden z-[5]">
      <style>{`
        @keyframes pcRainFall {
          0% { transform: translate3d(0, -10vh, 0) skewX(-12deg); opacity: 0; }
          15% { opacity: 0.55; }
          100% { transform: translate3d(-18px, 108vh, 0) skewX(-12deg); opacity: 0.1; }
        }
        @keyframes pcSnowDrift {
          0% { transform: translate3d(0, -8vh, 0); opacity: 0; }
          20% { opacity: 0.75; }
          100% { transform: translate3d(28px, 106vh, 0); opacity: 0.15; }
        }
        @keyframes pcWindStreak {
          0% { transform: translate3d(-20vw, 0, 0); opacity: 0; }
          30% { opacity: 0.45; }
          100% { transform: translate3d(115vw, 14px, 0); opacity: 0; }
        }
        @keyframes pcLightningFlash {
          0%, 88%, 92%, 100% { opacity: 0; }
          89% { opacity: 0.28; }
          90.5% { opacity: 0.08; }
          91.2% { opacity: 0.2; }
        }
        @keyframes pcAuroraPulse {
          0%, 100% { opacity: 0.35; transform: translateX(-3%) scaleY(1); }
          50% { opacity: 0.62; transform: translateX(3%) scaleY(1.06); }
        }
      `}</style>

      {/* Pure Scenic Regional Environment Backdrop when camera is not live (ZERO baked-in Pokémon!) */}
      {!cameraLive && dest && (
        <div
          data-testid="catch-scenic-environment"
          className="absolute inset-0 transition-all duration-700"
          style={{
            background: `radial-gradient(ellipse 90% 55% at 50% 18%, ${dest.accent}33 0%, transparent 65%), linear-gradient(180deg, ${dest.gradient[0]} 0%, ${dest.gradient[1]} 48%, ${dest.gradient[2]} 100%)`,
          }}
        >
          {/* Soft Distant Horizon Ridge Silhouette (pure vector scenery, zero Pokémon) */}
          <svg
            viewBox="0 0 1440 360"
            preserveAspectRatio="none"
            className="absolute bottom-0 inset-x-0 w-full h-[46%] opacity-55"
          >
            <path
              d="M0,210 Q180,120 360,185 T760,165 T1160,190 T1440,145 L1440,360 L0,360 Z"
              fill={dest.gradient[2]}
              opacity="0.72"
            />
            <path
              d="M0,255 Q240,195 520,245 T1040,225 T1440,240 L1440,360 L0,360 Z"
              fill="#060b16"
              opacity="0.88"
            />
          </svg>
          {/* Subtle Atmospheric Field Floor Glow */}
          <div
            className="absolute inset-x-0 bottom-0 h-[36%]"
            style={{
              background: `radial-gradient(ellipse 75% 85% at 50% 100%, ${dest.accent}24 0%, rgba(6, 11, 22, 0.85) 75%)`,
            }}
          />
        </div>
      )}

      {/* Time-of-day atmospheric lighting & seasonal tint */}
      <div
        className={`absolute inset-0 bg-gradient-to-b ${timeGrad} transition-colors duration-700`}
        style={{ boxShadow: `inset 0 0 120px ${seasonGlow}` }}
      />

      {/* Aurora veil */}
      {weather === 'aurora' && (
        <div
          className="absolute inset-x-0 top-0 h-1/2"
          style={{
            background:
              'radial-gradient(ellipse at 30% 20%, rgba(56,189,248,0.34), transparent 60%), radial-gradient(ellipse at 72% 28%, rgba(192,132,252,0.30), transparent 62%)',
            animation: 'pcAuroraPulse 6.5s ease-in-out infinite',
          }}
        />
      )}

      {/* Fog mist */}
      {weather === 'fog' && (
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 50% 62%, rgba(203,213,225,0.22) 0%, rgba(148,163,184,0.12) 48%, transparent 78%)',
          }}
        />
      )}

      {/* Thunderstorm lightning flash */}
      {weather === 'thunderstorm' && (
        <div
          className="absolute inset-0 bg-cyan-100"
          style={{ animation: 'pcLightningFlash 5.8s linear infinite' }}
        />
      )}

      {/* Weather particles */}
      {(weather === 'rain' || weather === 'thunderstorm') &&
        particles.map((pt) => (
          <span
            key={pt.id}
            className="absolute top-0 w-[1.5px] h-7 rounded-full bg-sky-200/70"
            style={{
              left: pt.left,
              animation: `pcRainFall ${pt.dur} linear ${pt.delay} infinite`,
            }}
          />
        ))}

      {(weather === 'snow' || weather === 'ashfall') &&
        particles.map((pt) => (
          <span
            key={pt.id}
            className={`absolute top-0 rounded-full ${
              weather === 'ashfall' ? 'bg-orange-300/75 shadow-[0_0_6px_#fb923c]' : 'bg-white/80'
            }`}
            style={{
              left: pt.left,
              width: `${pt.size}px`,
              height: `${pt.size}px`,
              animation: `pcSnowDrift ${pt.dur} linear ${pt.delay} infinite`,
            }}
          />
        ))}

      {(weather === 'windy' || weather === 'sandstorm') &&
        particles.map((pt) => (
          <span
            key={pt.id}
            className={`absolute h-[2px] rounded-full ${
              weather === 'sandstorm' ? 'bg-amber-300/55 w-20' : 'bg-cyan-100/45 w-24'
            }`}
            style={{
              top: `${((pt.id * 19) % 85) + 5}%`,
              left: '-15%',
              animation: `pcWindStreak ${pt.dur} linear ${pt.delay} infinite`,
            }}
          />
        ))}

      {/* Rare / Legendary / Mythical Encounter Cinematic Intro Banner */}
      {rareBanner && (
        <div className="absolute inset-x-0 top-24 sm:top-28 z-30 flex justify-center px-4">
          <div
            className="flex items-center gap-3 px-5 py-2.5 rounded-2xl border-2 backdrop-blur-xl shadow-2xl animate-pulse"
            style={{
              borderColor: RARITY_META[rareBanner.rarity]?.color || '#FACC15',
              background:
                'linear-gradient(135deg, rgba(15,23,42,0.92) 0%, rgba(30,27,75,0.90) 100%)',
              boxShadow: `0 0 36px ${RARITY_META[rareBanner.rarity]?.color || '#FACC15'}55`,
            }}
          >
            <Sparkles
              className="w-5 h-5 shrink-0"
              style={{ color: RARITY_META[rareBanner.rarity]?.color || '#FACC15' }}
            />
            <div className="text-left">
              <div
                className="text-[10px] font-black uppercase tracking-[0.2em]"
                style={{ color: RARITY_META[rareBanner.rarity]?.color || '#FACC15' }}
              >
                {RARITY_META[rareBanner.rarity]?.short || 'RARE'} ENCOUNTER!
              </div>
              <div className="font-display text-sm sm:text-base font-black text-white leading-tight">
                {rareBanner.display_name} appeared in {dest?.name || 'the wild'}
              </div>
              {rareBanner.specialLabel && (
                <div className="text-[11px] text-amber-200/90">{rareBanner.specialLabel}</div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Compact accessible world metadata for screen readers */}
      <span className="sr-only">
        {dest?.name} — {SEASON_META[season]?.label}, {WEATHER_META[weather]?.label}, {TIME_META[timeSlot]?.label}
      </span>
    </div>
  );
}
