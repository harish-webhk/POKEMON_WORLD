import React, { useEffect, useRef } from 'react';
import { CLASH_PHASES } from './CardClashAnimationController.js';

interface ShardParticle {
  active: boolean;
  kind: 'spark' | 'shard' | 'ember' | 'ring';
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  rot: number;
  vrot: number;
  alpha: number;
  life: number;
  maxLife: number;
  color: string;
}

const POOL_SIZE = 72;

/**
 * Hardware-accelerated 60fps HTML5 Canvas VFX overlay for PokéDraft Classic Battle.
 * Renders:
 *  - Phase 1 (Charge): swirling elemental aura sparks around the attacking card.
 *  - Phase 2 (Beam Launch): volumetric multi-layer elemental beam (outer bloom, plasma stream,
 *    white-hot core, concentric shockwave rings, trailing embers).
 *  - Phase 3 (Impact & Shatter): 60ms hit-stop lens-flare flash + 24–32 physics-driven
 *    glass shards + elemental impact sparks + persistent floor scorch decal.
 */
export default function ProMaxClashCanvas({
  phase,
  winnerSide = 'tie',
  attackColor = '#f97316',
  coreColor = '#fef08a',
  reducedMotion = false,
  intensity = 1,
}: {
  phase: string;
  winnerSide?: 'left' | 'right' | 'tie';
  attackColor?: string;
  coreColor?: string;
  reducedMotion?: boolean;
  intensity?: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const phaseRef = useRef(phase);
  const prevPhaseRef = useRef(phase);
  phaseRef.current = phase;

  const poolRef = useRef<ShardParticle[]>(
    Array.from({ length: POOL_SIZE }, () => ({
      active: false,
      kind: 'spark',
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      size: 4,
      rot: 0,
      vrot: 0,
      alpha: 0,
      life: 0,
      maxLife: 1,
      color: '#ffffff',
    }))
  );

  const stateRef = useRef({
    beamProgress: 0,
    flashAlpha: 0,
    hitStopMs: 0,
    scorchAlpha: 0,
    scorchX: 0.72,
    timeMs: 0,
  });

  useEffect(() => {
    const prev = prevPhaseRef.current;
    prevPhaseRef.current = phase;
    const st = stateRef.current;

    if (phase === CLASH_PHASES.IDLE || phase === CLASH_PHASES.REVEAL) {
      st.beamProgress = 0;
      st.flashAlpha = 0;
      st.scorchAlpha = 0;
      st.hitStopMs = 0;
      for (const p of poolRef.current) p.active = false;
      return;
    }

    if (reducedMotion) return;

    const canvas = canvasRef.current;
    const w = canvas ? canvas.clientWidth || 800 : 800;
    const h = canvas ? canvas.clientHeight || 340 : 340;
    const isLeftWin = winnerSide === 'left';
    const isTie = winnerSide === 'tie';
    const impactX = isTie ? w * 0.5 : isLeftWin ? w * 0.73 : w * 0.27;
    const impactY = h * 0.48;
    const dir = isLeftWin ? 1 : -1;

    const spawn = (init: Partial<ShardParticle>) => {
      const slot = poolRef.current.find((p) => !p.active);
      if (!slot) return;
      slot.active = true;
      slot.kind = init.kind || 'spark';
      slot.x = init.x ?? impactX;
      slot.y = init.y ?? impactY;
      slot.vx = init.vx ?? 0;
      slot.vy = init.vy ?? 0;
      slot.size = init.size ?? 5;
      slot.rot = init.rot ?? 0;
      slot.vrot = init.vrot ?? 0;
      slot.alpha = init.alpha ?? 1;
      slot.life = 0;
      slot.maxLife = init.maxLife ?? 650;
      slot.color = init.color || attackColor;
    };

    if (
      (phase === CLASH_PHASES.IMPACT || phase === CLASH_PHASES.DRAW_COLLISION) &&
      prev !== phase
    ) {
      st.flashAlpha = 0.95;
      st.hitStopMs = 60; // Crisp 60ms impact freeze-frame
      st.scorchAlpha = 0.85;
      st.scorchX = isTie ? 0.5 : isLeftWin ? 0.73 : 0.27;

      // Concentric shockwave rings
      for (let r = 0; r < 2; r += 1) {
        spawn({
          kind: 'ring',
          x: impactX,
          y: impactY,
          size: 18 + r * 14,
          maxLife: 460 + r * 130,
          color: r === 0 ? coreColor : attackColor,
        });
      }

      // Impact sparks burst
      const sparkCount = Math.round(18 * Math.max(0.75, Math.min(1.4, intensity)));
      for (let i = 0; i < sparkCount; i += 1) {
        const angle = isTie
          ? (Math.PI * 2 * i) / sparkCount
          : (Math.random() - 0.5) * Math.PI * 1.15 + (dir > 0 ? 0 : Math.PI);
        const speed = 160 + Math.random() * 340 * intensity;
        spawn({
          kind: 'spark',
          x: impactX + (Math.random() - 0.5) * 24,
          y: impactY + (Math.random() - 0.5) * 32,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 40,
          size: 2.5 + Math.random() * 4,
          maxLife: 420 + Math.random() * 360,
          color: i % 3 === 0 ? coreColor : attackColor,
        });
      }
    }

    if (phase === CLASH_PHASES.LOSER_SHATTER && prev !== phase) {
      // 24 physics-driven flying glass shards + hot sparks
      for (let i = 0; i < 24; i += 1) {
        const spread = (Math.random() - 0.5) * Math.PI * 0.95;
        const baseAngle = dir > 0 ? 0 : Math.PI;
        const speed = 130 + Math.random() * 320 * intensity;
        spawn({
          kind: 'shard',
          x: impactX + (Math.random() - 0.5) * 75,
          y: impactY + (Math.random() - 0.5) * 115,
          vx: Math.cos(baseAngle + spread) * speed,
          vy: Math.sin(baseAngle + spread) * speed - 95,
          size: 7 + Math.random() * 11,
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 14,
          maxLife: 720 + Math.random() * 440,
          color: i % 4 === 0 ? coreColor : i % 3 === 0 ? '#e2e8f0' : '#94a3b8',
        });
      }
    }
  }, [phase, winnerSide, attackColor, coreColor, reducedMotion, intensity]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || reducedMotion) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    let rafId = 0;
    let lastTs = performance.now();

    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = canvas.clientWidth || 800;
      const h = canvas.clientHeight || 340;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(resize);
      ro.observe(canvas);
    }

    const tick = (now: number) => {
      const rawDt = Math.min(48, Math.max(0, now - lastTs));
      lastTs = now;

      const w = canvas.clientWidth || 800;
      const h = canvas.clientHeight || 340;
      const st = stateRef.current;
      const curPhase = phaseRef.current;

      // 60ms hit-stop freeze on heavy impact
      if (st.hitStopMs > 0) {
        st.hitStopMs = Math.max(0, st.hitStopMs - rawDt);
      }
      const dt = st.hitStopMs > 0 ? rawDt * 0.08 : rawDt;
      st.timeMs += dt;

      ctx.clearRect(0, 0, w, h);

      const isTie = winnerSide === 'tie';
      const isLeftWin = winnerSide === 'left';
      const srcX = isLeftWin ? w * 0.27 : w * 0.73;
      const dstX = isTie ? w * 0.5 : isLeftWin ? w * 0.73 : w * 0.27;
      const beamY = h * 0.48;

      // Persistent floor scorch / impact reflection decal
      if (st.scorchAlpha > 0.01) {
        ctx.save();
        const sx = w * st.scorchX;
        const sy = h * 0.89;
        ctx.translate(sx, sy);
        ctx.scale(1, 0.26);
        const grad = ctx.createRadialGradient(0, 0, 8, 0, 0, 120);
        grad.addColorStop(0, attackColor);
        grad.addColorStop(0.45, 'rgba(15, 23, 42, 0.65)');
        grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.globalAlpha = st.scorchAlpha * 0.55;
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(0, 0, 120, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        if (curPhase === CLASH_PHASES.ROUND_RESULT) {
          st.scorchAlpha = Math.max(0.28, st.scorchAlpha - dt * 0.00025);
        }
      }

      // Phase 1: Charge swirling embers around attacker
      if (
        curPhase === CLASH_PHASES.WINNER_CHARGE ||
        curPhase === CLASH_PHASES.DRAW_CHARGE
      ) {
        const origins = isTie ? [w * 0.27, w * 0.73] : [srcX];
        for (const ox of origins) {
          if (Math.random() < 0.45) {
            const slot = poolRef.current.find((p) => !p.active);
            if (slot) {
              const a = Math.random() * Math.PI * 2;
              const rad = 60 + Math.random() * 55;
              slot.active = true;
              slot.kind = 'ember';
              slot.x = ox + Math.cos(a) * rad;
              slot.y = beamY + Math.sin(a) * rad * 1.15;
              slot.vx = -Math.cos(a) * 65;
              slot.vy = -50 - Math.random() * 60;
              slot.size = 2 + Math.random() * 3.5;
              slot.rot = 0;
              slot.vrot = 0;
              slot.alpha = 0.95;
              slot.life = 0;
              slot.maxLife = 420;
              slot.color = Math.random() > 0.4 ? attackColor : coreColor;
            }
          }
        }
      }

      // Phase 2 & 3: Volumetric Multi-Layer Elemental Beam
      const beamActive =
        curPhase === CLASH_PHASES.WINNER_ATTACK ||
        curPhase === CLASH_PHASES.IMPACT ||
        curPhase === CLASH_PHASES.DRAW_ATTACK ||
        curPhase === CLASH_PHASES.DRAW_COLLISION ||
        curPhase === CLASH_PHASES.DRAW_ENERGY_CLASH;

      if (beamActive) {
        st.beamProgress = Math.min(1, st.beamProgress + dt * 0.0055);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';

        const drawBeamSegment = (x0: number, x1: number, col: string, core: string) => {
          const curX1 = x0 + (x1 - x0) * st.beamProgress;
          const pulse = 1 + Math.sin(st.timeMs * 0.035) * 0.14;

          // Outer additive bloom glow
          ctx.strokeStyle = col;
          ctx.globalAlpha = 0.32;
          ctx.lineWidth = 42 * pulse;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(x0, beamY);
          ctx.lineTo(curX1, beamY);
          ctx.stroke();

          // Mid elemental plasma stream
          ctx.strokeStyle = col;
          ctx.globalAlpha = 0.78;
          ctx.lineWidth = 18 * pulse;
          ctx.beginPath();
          ctx.moveTo(x0, beamY);
          const midX = (x0 + curX1) * 0.5;
          const waveY = beamY + Math.sin(st.timeMs * 0.04) * 7;
          ctx.quadraticCurveTo(midX, waveY, curX1, beamY);
          ctx.stroke();

          // White-hot inner core
          ctx.strokeStyle = core;
          ctx.globalAlpha = 0.96;
          ctx.lineWidth = 7 * pulse;
          ctx.beginPath();
          ctx.moveTo(x0, beamY);
          ctx.lineTo(curX1, beamY);
          ctx.stroke();

          // Concentric plasma rings traveling along the beam
          for (let i = 0; i < 3; i += 1) {
            const frac = ((st.timeMs * 0.0022 + i * 0.33) % 1) * st.beamProgress;
            const rx = x0 + (x1 - x0) * frac;
            ctx.save();
            ctx.translate(rx, beamY);
            ctx.scale(0.35, 1);
            ctx.strokeStyle = i === 0 ? core : col;
            ctx.globalAlpha = 0.75 * (1 - frac * 0.35);
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.arc(0, 0, 26 + i * 8, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
          }

          // Trailing embers along beam
          if (Math.random() < 0.55) {
            const slot = poolRef.current.find((p) => !p.active);
            if (slot) {
              const frac = Math.random() * st.beamProgress;
              slot.active = true;
              slot.kind = 'ember';
              slot.x = x0 + (x1 - x0) * frac;
              slot.y = beamY + (Math.random() - 0.5) * 28;
              slot.vx = (x1 > x0 ? 1 : -1) * (40 + Math.random() * 90);
              slot.vy = (Math.random() - 0.5) * 110;
              slot.size = 2 + Math.random() * 3;
              slot.rot = 0;
              slot.vrot = 0;
              slot.alpha = 0.9;
              slot.life = 0;
              slot.maxLife = 360;
              slot.color = Math.random() > 0.45 ? core : col;
            }
          }
        };

        if (isTie) {
          drawBeamSegment(w * 0.25, w * 0.5, '#22d3ee', '#e0f2fe');
          drawBeamSegment(w * 0.75, w * 0.5, '#a855f7', '#f3e8ff');
        } else {
          drawBeamSegment(srcX, dstX, attackColor, coreColor);
        }

        ctx.restore();
      } else {
        st.beamProgress = 0;
      }

      // Impact radial lens-flare flash
      if (st.flashAlpha > 0.01) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const rad = 190 * (1.2 - st.flashAlpha * 0.4);
        const grad = ctx.createRadialGradient(dstX, beamY, 4, dstX, beamY, rad);
        grad.addColorStop(0, `rgba(255, 255, 255, ${st.flashAlpha})`);
        grad.addColorStop(0.32, coreColor);
        grad.addColorStop(0.62, attackColor);
        grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.globalAlpha = st.flashAlpha;
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(dstX, beamY, rad, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        st.flashAlpha = Math.max(0, st.flashAlpha - dt * 0.0036);
      }

      // Update & draw pooled particles (sparks, embers, glass shards, shockwave rings)
      const dtSec = dt / 1000;
      for (const p of poolRef.current) {
        if (!p.active) continue;
        p.life += dt;
        if (p.life >= p.maxLife) {
          p.active = false;
          continue;
        }
        const t = p.life / p.maxLife;
        const fade = Math.max(0, 1 - t);

        if (p.kind === 'ring') {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.strokeStyle = p.color;
          ctx.globalAlpha = fade * 0.85;
          ctx.lineWidth = Math.max(1.5, 5 * fade);
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size + t * 145, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
          continue;
        }

        p.x += p.vx * dtSec;
        p.y += p.vy * dtSec;
        if (p.kind === 'shard') {
          p.vy += 520 * dtSec; // gravity on flying glass shards
          p.rot += p.vrot * dtSec;
        } else {
          p.vx *= 0.96;
          p.vy *= 0.96;
        }

        ctx.save();
        ctx.globalAlpha = fade * p.alpha;
        if (p.kind === 'shard') {
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillStyle = p.color;
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(-p.size * 0.6, -p.size * 0.35);
          ctx.lineTo(p.size * 0.7, -p.size * 0.15);
          ctx.lineTo(p.size * 0.1, p.size * 0.65);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        } else {
          ctx.globalCompositeOperation = 'lighter';
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * (0.4 + fade * 0.7), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      ro?.disconnect();
    };
  }, [winnerSide, attackColor, coreColor, reducedMotion]);

  if (reducedMotion) return null;

  return (
    <canvas
      ref={canvasRef}
      data-testid="promax-clash-canvas"
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-35 w-full h-full"
    />
  );
}
