import { useEffect, useRef } from 'react';

/**
 * High-contrast jagged fracture cracks radiating from the strike point across
 * the losing Pokémon card (`CardCrackOverlay`), plus GPU/Canvas polygonal shard explosion.
 */
export function CardCrackOverlay({
  intensity = 'medium',
  accentColor = '#F97316',
  strikeOrigin = 'center',
}) {
  const high = intensity === 'heavy';
  const originX = strikeOrigin === 'left' ? 28 : strikeOrigin === 'right' ? 72 : 50;
  const originY = 46;

  return (
    <svg
      viewBox="0 0 100 130"
      preserveAspectRatio="none"
      aria-hidden="true"
      data-testid="card-crack-overlay"
      className="pointer-events-none absolute inset-0 w-full h-full z-20 transition-opacity duration-200"
    >
      <defs>
        <filter id="clash-crack-glow">
          <feGaussianBlur stdDeviation="0.9" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {/* Primary radial cracks */}
      <g
        fill="none"
        stroke={accentColor}
        strokeLinecap="round"
        strokeLinejoin="round"
        filter="url(#clash-crack-glow)"
        opacity={high ? 0.96 : 0.78}
      >
        <path
          d={`M${originX},${originY} L36,28 L24,14 L12,4 M36,28 L42,16`}
          strokeWidth={high ? 1.55 : 1.05}
        />
        <path
          d={`M${originX},${originY} L66,24 L82,11 L94,2 M66,24 L74,34`}
          strokeWidth={high ? 1.55 : 1.05}
        />
        <path
          d={`M${originX},${originY} L28,62 L14,76 L3,92 M28,62 L21,49`}
          strokeWidth={high ? 1.45 : 0.95}
        />
        <path
          d={`M${originX},${originY} L72,66 L87,84 L97,108 M72,66 L86,58`}
          strokeWidth={high ? 1.45 : 0.95}
        />
        <path
          d={`M${originX},${originY} L46,84 L38,108 L30,127 M46,84 L60,104 L68,128`}
          strokeWidth={high ? 1.45 : 0.95}
        />
        {high && (
          <>
            <path d="M18,36 L42,52 L16,58" strokeWidth="0.9" opacity="0.85" />
            <path d="M84,40 L59,54 L88,68" strokeWidth="0.9" opacity="0.85" />
            <path d="M50,2 L48,34 L63,46" strokeWidth="0.9" opacity="0.85" />
          </>
        )}
      </g>

      {/* Crisp dark internal fracture edges */}
      <g
        fill="none"
        stroke="#020617"
        strokeWidth="0.65"
        strokeLinecap="round"
        opacity={high ? 0.92 : 0.65}
      >
        <path d={`M${originX},${originY} L36,28 L24,14 L12,4`} />
        <path d={`M${originX},${originY} L66,24 L82,11 L94,2`} />
        <path d={`M${originX},${originY} L28,62 L14,76 L3,92`} />
        <path d={`M${originX},${originY} L72,66 L87,84 L97,108`} />
        <path d={`M${originX},${originY} L46,84 L38,108 L30,127`} />
      </g>
    </svg>
  );
}

/**
 * Canvas particle & triangular glass/foil shatter engine.
 * Breaks the defeated card surface into rotating radial fragments & glowing embers.
 */
export default function CardShatterEffect({
  active = false,
  accentColor = '#F97316',
  secondaryColor = '#FACC15',
  strikeFrom = 'left',
  lowPower = false,
  reducedMotion = false,
}) {
  const canvasRef = useRef(null);

  useEffect(() => {
    if (!active || reducedMotion || typeof window === 'undefined') return undefined;
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext?.('2d');
    if (!ctx) return undefined;

    const w = canvas.clientWidth || 320;
    const h = canvas.clientHeight || 360;
    const dpr = Math.min(window.devicePixelRatio || 1, lowPower ? 1.25 : 2);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const shardCount = lowPower ? 12 : 22;
    const sparkCount = lowPower ? 14 : 28;
    const pushBiasX = strikeFrom === 'left' ? 145 : strikeFrom === 'right' ? -145 : 0;
    const cx = w * 0.5;
    const cy = h * 0.48;

    const shards = Array.from({ length: shardCount }, (_, idx) => {
      const angle = (idx / shardCount) * Math.PI * 2 + (idx % 3) * 0.19;
      const speed = 135 + (idx % 5) * 42;
      const size = 14 + (idx % 4) * 7;
      return {
        x: cx + Math.cos(angle) * (14 + (idx % 3) * 18),
        y: cy + Math.sin(angle) * (16 + (idx % 3) * 20),
        vx: Math.cos(angle) * speed + pushBiasX * 0.55,
        vy: Math.sin(angle) * speed - 65,
        rot: angle,
        vRot: ((idx % 2 === 0 ? 1 : -1) * (3.2 + (idx % 4) * 1.4)),
        size,
        pts: [
          [-size, -size * 0.45],
          [size * 0.85, -size * 0.72],
          [size * 0.35, size * 0.92],
        ],
        fill: idx % 4 === 0 ? accentColor : idx % 2 === 0 ? '#1E293B' : '#0F172A',
        edge: idx % 3 === 0 ? secondaryColor : '#94A3B8',
      };
    });

    const sparks = Array.from({ length: sparkCount }, (_, idx) => {
      const angle = (idx / sparkCount) * Math.PI * 2 + 0.11;
      const speed = 180 + (idx % 6) * 55;
      return {
        x: cx,
        y: cy,
        vx: Math.cos(angle) * speed + pushBiasX * 0.45,
        vy: Math.sin(angle) * speed - 40,
        r: 1.8 + (idx % 3) * 1.1,
        color: idx % 2 === 0 ? secondaryColor : accentColor,
      };
    });

    let rafId = null;
    let lastTime = performance.now();
    const startTime = lastTime;

    const draw = (now) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      const elapsed = (now - startTime) / 1000;
      lastTime = now;

      ctx.clearRect(0, 0, w, h);
      const life = Math.max(0, 1 - elapsed / 0.88);
      if (life <= 0) return;

      for (const s of shards) {
        s.vy += 420 * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.rot += s.vRot * dt;

        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.rotate(s.rot);
        ctx.globalAlpha = Math.min(1, life * 1.15);
        ctx.beginPath();
        ctx.moveTo(s.pts[0][0], s.pts[0][1]);
        ctx.lineTo(s.pts[1][0], s.pts[1][1]);
        ctx.lineTo(s.pts[2][0], s.pts[2][1]);
        ctx.closePath();
        ctx.fillStyle = s.fill;
        ctx.fill();
        ctx.lineWidth = 1.4;
        ctx.strokeStyle = s.edge;
        ctx.stroke();
        ctx.restore();
      }

      for (const p of sparks) {
        p.vy += 240 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;

        ctx.save();
        ctx.globalAlpha = Math.max(0, life);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      ctx.clearRect(0, 0, w, h);
    };
  }, [active, accentColor, secondaryColor, strikeFrom, lowPower, reducedMotion]);

  if (!active) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-testid="card-shatter-canvas"
      className="pointer-events-none absolute -inset-8 w-[calc(100%+4rem)] h-[calc(100%+4rem)] z-30"
    />
  );
}
