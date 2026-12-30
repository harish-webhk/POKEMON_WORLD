import { useEffect, useRef } from 'react';
import { TYPE_STYLES } from '../../data/pokemonMeta.js';

interface FusionSpriteCanvasProps {
  alphaArtworkUrl: string;
  betaArtworkUrl: string;
  alphaName: string;
  betaName: string;
  primaryType: string;
  secondaryType?: string | null;
  phase: 'loaded' | 'splicing' | 'completed';
  spliceStyle?: 'composite' | 'dual-core' | 'chromatic-split';
}

function loadCorsImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!url) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => {
      // Retry without crossOrigin if remote server denies CORS headers
      const fallback = new Image();
      fallback.onload = () => resolve(fallback);
      fallback.onerror = () => resolve(null);
      fallback.src = url;
    };
    img.src = url;
  });
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return [168, 85, 247];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

/**
 * Renders the dynamic Canvas palette-blended Hybrid Pokémon composite + live plasma sparks
 * and the 1.5s cinematic splicing vortex explosion.
 */
export default function FusionSpriteCanvas({
  alphaArtworkUrl,
  betaArtworkUrl,
  alphaName,
  betaName,
  primaryType,
  secondaryType,
  phase,
  spliceStyle = 'composite',
}: FusionSpriteCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imagesRef = useRef<{ alpha: HTMLImageElement | null; beta: HTMLImageElement | null }>({
    alpha: null,
    beta: null,
  });

  useEffect(() => {
    let active = true;
    Promise.all([loadCorsImage(alphaArtworkUrl), loadCorsImage(betaArtworkUrl)]).then(
      ([alphaImg, betaImg]) => {
        if (!active) return;
        imagesRef.current = { alpha: alphaImg, beta: betaImg };
      }
    );
    return () => {
      active = false;
    };
  }, [alphaArtworkUrl, betaArtworkUrl]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    const width = 320;
    const height = 320;
    const primaryHex = TYPE_STYLES[primaryType]?.hex || '#A855F7';
    const secondaryHex = TYPE_STYLES[secondaryType || primaryType]?.hex || '#20E6F0';
    const [sr, sg, sb] = hexToRgb(secondaryHex);

    // Offscreen tint canvas for palette-swapped hybrid silhouette
    const tintCanvas = document.createElement('canvas');
    tintCanvas.width = width;
    tintCanvas.height = height;
    const tintCtx = tintCanvas.getContext('2d');

    // Orbiting particles & celebratory confetti
    const particles = Array.from({ length: phase === 'splicing' ? 75 : phase === 'completed' ? 48 : 26 }, (_, i) => ({
      angle: (Math.PI * 2 * i) / (phase === 'splicing' ? 75 : 32),
      radius: 45 + Math.random() * 105,
      speed: (phase === 'splicing' ? 0.08 : 0.015) + Math.random() * 0.025,
      size: 1.5 + Math.random() * 2.8,
      yOffset: (Math.random() - 0.5) * 180,
      vy: -(0.35 + Math.random() * 0.9),
      color:
        i % 3 === 0
          ? '#FACC15'
          : i % 3 === 1
            ? primaryHex
            : '#38BDF8',
    }));

    const startTime = performance.now();
    let rafId = 0;

    const renderFrame = (now: number) => {
      const elapsed = (now - startTime) / 1000;
      ctx.clearRect(0, 0, width, height);

      const cx = width / 2;
      const cy = height / 2;
      const bob = Math.sin(elapsed * 2.4) * 5;

      // 1. Ambient plasma radial energy glow inside capsule
      const coreGlow = ctx.createRadialGradient(cx, cy + 10, 14, cx, cy + 10, 145);
      if (phase === 'completed') {
        coreGlow.addColorStop(0, 'rgba(232, 121, 249, 0.52)');
        coreGlow.addColorStop(0.5, `rgba(${sr}, ${sg}, ${sb}, 0.28)`);
        coreGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      } else if (phase === 'splicing') {
        coreGlow.addColorStop(0, 'rgba(255, 255, 255, 0.85)');
        coreGlow.addColorStop(0.45, 'rgba(192, 132, 252, 0.65)');
        coreGlow.addColorStop(1, 'rgba(32, 230, 240, 0)');
      } else {
        coreGlow.addColorStop(0, 'rgba(168, 85, 247, 0.36)');
        coreGlow.addColorStop(0.6, 'rgba(56, 189, 248, 0.16)');
        coreGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      }
      ctx.fillStyle = coreGlow;
      ctx.fillRect(0, 0, width, height);

      // 2. Splicing 1.5s cinematic vortex & shockwave
      if (phase === 'splicing') {
        const progress = Math.min(1, elapsed / 1.45);
        const pull = 1 - progress;

        // Converging dual beams
        const { alpha, beta } = imagesRef.current;
        if (alpha) {
          ctx.save();
          ctx.globalAlpha = Math.max(0.15, pull);
          const ax = cx - 95 * pull;
          const size = 140 * (0.55 + 0.45 * pull);
          ctx.drawImage(alpha, ax - size / 2, cy - size / 2, size, size);
          ctx.restore();
        }
        if (beta) {
          ctx.save();
          ctx.globalAlpha = Math.max(0.15, pull);
          const bx = cx + 95 * pull;
          const size = 140 * (0.55 + 0.45 * pull);
          ctx.drawImage(beta, bx - size / 2, cy - size / 2, size, size);
          ctx.restore();
        }

        // Swirling plasma particles pulling inward then bursting out
        for (const p of particles) {
          p.angle += p.speed * (1 + progress * 2.4);
          const dynamicRadius =
            progress < 0.72
              ? p.radius * (1 - progress * 1.15)
              : (progress - 0.72) * 460;
          const px = cx + Math.cos(p.angle) * Math.max(4, dynamicRadius);
          const py = cy + Math.sin(p.angle) * Math.max(4, dynamicRadius * 0.72);
          ctx.beginPath();
          ctx.fillStyle = p.color;
          ctx.shadowColor = p.color;
          ctx.shadowBlur = 10;
          ctx.arc(px, py, p.size * (1 + progress), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.shadowBlur = 0;

        // Expanding shockwave ring & flash near completion
        if (progress > 0.65) {
          const flash = (progress - 0.65) / 0.35;
          ctx.beginPath();
          ctx.strokeStyle = `rgba(255, 255, 255, ${1 - flash * 0.6})`;
          ctx.lineWidth = 4 + flash * 8;
          ctx.arc(cx, cy, 18 + flash * 145, 0, Math.PI * 2);
          ctx.stroke();

          const whiteOut = ctx.createRadialGradient(cx, cy, 5, cx, cy, 160);
          whiteOut.addColorStop(0, `rgba(255, 255, 255, ${flash * 0.92})`);
          whiteOut.addColorStop(0.6, `rgba(232, 121, 249, ${flash * 0.55})`);
          whiteOut.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = whiteOut;
          ctx.fillRect(0, 0, width, height);
        }

        rafId = window.requestAnimationFrame(renderFrame);
        return;
      }

      // 3. Draw Hybrid Composite Pokémon inside the stasis pod
      const { alpha, beta } = imagesRef.current;

      if (alpha && beta) {
        if (spliceStyle === 'dual-core') {
          ctx.save();
          ctx.shadowColor = primaryHex;
          ctx.shadowBlur = 18;
          ctx.drawImage(alpha, cx - 124, cy - 92 + bob, 162, 162);
          ctx.shadowColor = secondaryHex;
          ctx.drawImage(beta, cx - 36, cy - 84 - bob * 0.7, 156, 156);
          ctx.restore();
        } else if (spliceStyle === 'chromatic-split') {
          ctx.save();
          ctx.beginPath();
          ctx.rect(0, 0, cx, height);
          ctx.clip();
          ctx.shadowColor = primaryHex;
          ctx.shadowBlur = 18;
          ctx.drawImage(alpha, cx - 108, cy - 106 + bob, 216, 216);
          ctx.restore();

          ctx.save();
          ctx.beginPath();
          ctx.rect(cx, 0, cx, height);
          ctx.clip();
          ctx.shadowColor = secondaryHex;
          ctx.shadowBlur = 18;
          ctx.drawImage(beta, cx - 108, cy - 106 + bob, 216, 216);
          ctx.restore();

          // Glowing central splice beam
          ctx.strokeStyle = 'rgba(240, 171, 252, 0.85)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(cx, 38);
          ctx.lineTo(cx, height - 38);
          ctx.stroke();
        } else {
          // Default 'composite': Palette-swapped Head + Spectral Body Fusion Aura
          // Subtle spectral shadow of Body behind Head
          ctx.save();
          ctx.globalAlpha = phase === 'completed' ? 0.55 : 0.44;
          ctx.filter = `drop-shadow(0 0 20px ${secondaryHex}) saturate(1.45) contrast(1.1)`;
          ctx.drawImage(beta, cx - 86, cy - 96 - bob * 0.5, 198, 198);
          ctx.restore();

          // Palette-tinted Head foreground blended with Body's elemental signature color
          if (tintCtx) {
            tintCtx.clearRect(0, 0, width, height);
            tintCtx.drawImage(alpha, cx - 104, cy - 108 + bob, 208, 208);
            tintCtx.globalCompositeOperation = 'source-atop';
            const paletteGrad = tintCtx.createLinearGradient(cx - 80, cy - 90, cx + 80, cy + 90);
            paletteGrad.addColorStop(0, `rgba(${sr}, ${sg}, ${sb}, 0.24)`);
            paletteGrad.addColorStop(0.55, 'rgba(192, 132, 252, 0.34)');
            paletteGrad.addColorStop(1, `rgba(${sr}, ${sg}, ${sb}, 0.45)`);
            tintCtx.fillStyle = paletteGrad;
            tintCtx.fillRect(0, 0, width, height);
            tintCtx.globalCompositeOperation = 'source-over';

            ctx.save();
            ctx.shadowColor = phase === 'completed' ? '#F0ABFC' : primaryHex;
            ctx.shadowBlur = phase === 'completed' ? 28 : 18;
            ctx.drawImage(tintCanvas, 0, 0);
            ctx.restore();
          } else {
            ctx.drawImage(alpha, cx - 104, cy - 108 + bob, 208, 208);
          }
        }
      } else if (alpha || beta) {
        const single = alpha || beta;
        if (single) {
          ctx.drawImage(single, cx - 100, cy - 100 + bob, 200, 200);
        }
      }

      // 4. Crackling electric arcs around the hybrid
      ctx.save();
      ctx.strokeStyle = phase === 'completed' ? 'rgba(240, 171, 252, 0.75)' : 'rgba(56, 189, 248, 0.55)';
      ctx.lineWidth = 1.5;
      ctx.shadowColor = phase === 'completed' ? '#E879F9' : '#38BDF8';
      ctx.shadowBlur = 10;
      const arcPhase = Math.floor(elapsed * 10);
      for (let a = 0; a < 2; a += 1) {
        ctx.beginPath();
        const side = a === 0 ? -1 : 1;
        let lx = cx + side * 76;
        let ly = cy - 75;
        ctx.moveTo(lx, ly);
        for (let step = 1; step <= 5; step += 1) {
          const jitter = Math.sin(arcPhase * 3.1 + step * 7.7 + a * 5) * 14;
          lx = cx + side * (72 + jitter);
          ly = cy - 75 + step * 30;
          ctx.lineTo(lx, ly);
        }
        ctx.stroke();
      }
      ctx.restore();

      // 5. Rising floating energy particles / golden victory sparks
      for (const p of particles) {
        p.angle += p.speed;
        p.yOffset += p.vy;
        if (p.yOffset < -140) p.yOffset = 140;
        const px = cx + Math.cos(p.angle) * (p.radius * 0.82);
        const py = cy + p.yOffset;
        ctx.beginPath();
        ctx.fillStyle = p.color;
        ctx.globalAlpha = phase === 'completed' ? 0.85 : 0.6;
        ctx.arc(px, py, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      rafId = window.requestAnimationFrame(renderFrame);
    };

    rafId = window.requestAnimationFrame(renderFrame);
    return () => window.cancelAnimationFrame(rafId);
  }, [primaryType, secondaryType, phase, spliceStyle]);

  return (
    <canvas
      ref={canvasRef}
      width={320}
      height={320}
      aria-label={`Hybrid fusion preview of ${alphaName} and ${betaName}`}
      className="w-[220px] h-[220px] sm:w-[255px] sm:h-[255px] object-contain pointer-events-none select-none"
    />
  );
}
