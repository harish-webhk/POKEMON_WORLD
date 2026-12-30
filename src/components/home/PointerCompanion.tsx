import { useEffect, useMemo, useRef, useState } from 'react';

export type CompanionMember = {
  id: number;
  name: string;
  isShiny?: boolean;
};

export type CompanionSettings = {
  preset: 'pikachu_jirachi' | 'pikachu' | 'jirachi' | 'custom' | 'off';
  customMode: 'single' | 'duo';
  primary: CompanionMember;
  secondary: CompanionMember;
  behavior: 'hang' | 'trail';
  reducedMotion?: boolean;
};

export type CompanionMode = 'both' | 'pikachu' | 'jirachi' | 'off';

export const COMPANION_STORAGE_KEY_V2 = 'poke_legends_companion_v2';
export const COMPANION_STORAGE_KEY = COMPANION_STORAGE_KEY_V2;
const LEGACY_STORAGE_KEY = 'pda_pointer_companion_mode_v1';

export const PIKACHU_MEMBER: CompanionMember = { id: 25, name: 'Pikachu', isShiny: false };
export const JIRACHI_MEMBER: CompanionMember = { id: 385, name: 'Jirachi', isShiny: false };

export const DEFAULT_COMPANION_SETTINGS: CompanionSettings = {
  preset: 'pikachu_jirachi',
  customMode: 'duo',
  primary: { id: 448, name: 'Lucario', isShiny: false },
  secondary: { id: 384, name: 'Rayquaza', isShiny: false },
  behavior: 'hang',
  reducedMotion: false,
};

export const COMPANION_PRESET_OPTIONS: { id: CompanionSettings['preset']; label: string; icon: string }[] = [
  { id: 'pikachu_jirachi', label: 'Pikachu + Jirachi', icon: '✨' },
  { id: 'pikachu', label: 'Pikachu Only', icon: '⚡' },
  { id: 'jirachi', label: 'Jirachi Only', icon: '🌠' },
  { id: 'custom', label: 'Custom Pokémon', icon: '🎨' },
  { id: 'off', label: 'Off', icon: '🚫' },
];

export const COMPANION_OPTIONS: { id: CompanionMode; label: string }[] = [
  { id: 'both', label: 'Pikachu + Jirachi' },
  { id: 'pikachu', label: 'Pikachu Only' },
  { id: 'jirachi', label: 'Jirachi Only' },
  { id: 'off', label: 'Off' },
];

export function getCompanionArtwork(member?: CompanionMember | null): string {
  const id = Math.max(1, Number(member?.id || 25));
  if (member?.isShiny) {
    return `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/shiny/${id}.png`;
  }
  return `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${id}.png`;
}

export function getCompanionSpriteFallback(member?: CompanionMember | null): string {
  const id = Math.max(1, Number(member?.id || 25));
  return `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${id}.png`;
}

export function normalizeCompanionSettings(raw: any): CompanionSettings {
  const validPresets = new Set(['pikachu_jirachi', 'pikachu', 'jirachi', 'custom', 'off']);
  const preset = validPresets.has(raw?.preset)
    ? raw.preset
    : DEFAULT_COMPANION_SETTINGS.preset;
  const customMode = raw?.customMode === 'single' ? 'single' : 'duo';
  const behavior = raw?.behavior === 'trail' ? 'trail' : 'hang';
  const primary: CompanionMember = {
    id: Math.max(1, Number(raw?.primary?.id || DEFAULT_COMPANION_SETTINGS.primary.id)),
    name:
      typeof raw?.primary?.name === 'string' && raw.primary.name.trim()
        ? raw.primary.name.trim()
        : DEFAULT_COMPANION_SETTINGS.primary.name,
    isShiny: Boolean(raw?.primary?.isShiny),
  };
  const secondary: CompanionMember = {
    id: Math.max(1, Number(raw?.secondary?.id || DEFAULT_COMPANION_SETTINGS.secondary.id)),
    name:
      typeof raw?.secondary?.name === 'string' && raw.secondary.name.trim()
        ? raw.secondary.name.trim()
        : DEFAULT_COMPANION_SETTINGS.secondary.name,
    isShiny: Boolean(raw?.secondary?.isShiny),
  };
  return {
    preset,
    customMode,
    primary,
    secondary,
    behavior,
    reducedMotion: Boolean(raw?.reducedMotion),
  };
}

export function getSavedCompanionSettings(): CompanionSettings {
  if (typeof window === 'undefined') return { ...DEFAULT_COMPANION_SETTINGS };
  try {
    const rawV2 = window.localStorage.getItem(COMPANION_STORAGE_KEY_V2);
    if (rawV2) {
      return normalizeCompanionSettings(JSON.parse(rawV2));
    }
    const legacy = window.localStorage.getItem(LEGACY_STORAGE_KEY);
    if (legacy === 'pikachu') return { ...DEFAULT_COMPANION_SETTINGS, preset: 'pikachu' };
    if (legacy === 'jirachi') return { ...DEFAULT_COMPANION_SETTINGS, preset: 'jirachi' };
    if (legacy === 'off') return { ...DEFAULT_COMPANION_SETTINGS, preset: 'off' };
  } catch {
    // Ignore storage access errors
  }
  return { ...DEFAULT_COMPANION_SETTINGS };
}

export function saveCompanionSettings(settings: CompanionSettings): CompanionSettings {
  const safe = normalizeCompanionSettings(settings);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(COMPANION_STORAGE_KEY_V2, JSON.stringify(safe));
    } catch {
      // Ignore storage quota errors
    }
  }
  return safe;
}

export function resolveActiveCompanions(settings: CompanionSettings): {
  primary: CompanionMember | null;
  secondary: CompanionMember | null;
} {
  if (!settings || settings.preset === 'off') {
    return { primary: null, secondary: null };
  }
  if (settings.preset === 'pikachu_jirachi') {
    return { primary: PIKACHU_MEMBER, secondary: JIRACHI_MEMBER };
  }
  if (settings.preset === 'pikachu') {
    return { primary: PIKACHU_MEMBER, secondary: null };
  }
  if (settings.preset === 'jirachi') {
    return { primary: null, secondary: JIRACHI_MEMBER };
  }
  // Custom Pokémon
  return {
    primary: settings.primary,
    secondary: settings.customMode === 'duo' ? settings.secondary : null,
  };
}

// Legacy helpers kept for backward compatibility
export function getSavedCompanionMode(): CompanionMode {
  const s = getSavedCompanionSettings();
  if (s.preset === 'off') return 'off';
  if (s.preset === 'pikachu') return 'pikachu';
  if (s.preset === 'jirachi') return 'jirachi';
  return 'both';
}

export function saveCompanionMode(mode: CompanionMode): CompanionMode {
  const cur = getSavedCompanionSettings();
  const preset =
    mode === 'off' ? 'off' : mode === 'pikachu' ? 'pikachu' : mode === 'jirachi' ? 'jirachi' : 'pikachu_jirachi';
  saveCompanionSettings({ ...cur, preset });
  return mode;
}

interface PointerCompanionProps {
  settings?: CompanionSettings;
  /** Legacy prop fallback for existing callers/tests */
  mode?: CompanionMode;
}

/**
 * Interactive Any-Pokémon Cursor-Tracking & Hanging Companion.
 * Strictly `pointer-events-none` so it never intercepts clicks or hover events.
 * Automatically disabled on touch-only devices (`hover: none`).
 */
export default function PointerCompanion({ settings, mode }: PointerCompanionProps) {
  const resolvedSettings = useMemo<CompanionSettings>(() => {
    if (settings) return normalizeCompanionSettings(settings);
    if (mode === 'off') return { ...DEFAULT_COMPANION_SETTINGS, preset: 'off' };
    if (mode === 'pikachu') return { ...DEFAULT_COMPANION_SETTINGS, preset: 'pikachu' };
    if (mode === 'jirachi') return { ...DEFAULT_COMPANION_SETTINGS, preset: 'jirachi' };
    return { ...DEFAULT_COMPANION_SETTINGS, preset: 'pikachu_jirachi' };
  }, [settings, mode]);

  const { primary, secondary } = useMemo(
    () => resolveActiveCompanions(resolvedSettings),
    [resolvedSettings]
  );

  const [isTouchOnly, setIsTouchOnly] = useState(false);
  const [visible, setVisible] = useState(false);

  const primaryRef = useRef<HTMLDivElement | null>(null);
  const secondaryRef = useRef<HTMLDivElement | null>(null);
  const ribbonPathRef = useRef<SVGPathElement | null>(null);
  const sparkRefs = useRef<(HTMLSpanElement | null)[]>([]);

  const stateRef = useRef({
    mouseX: 360,
    mouseY: 260,
    lastMouseX: 360,
    vx: 0,
    p1X: 320,
    p1Y: 260,
    p1TargetX: 320,
    p1TargetY: 260,
    p1Perched: false,
    p1Sway: 0,
    p2X: 400,
    p2Y: 235,
    trail: Array.from({ length: 6 }, () => ({ x: 360, y: 260 })),
    active: false,
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (typeof window.matchMedia === 'function') {
      setIsTouchOnly(window.matchMedia('(hover: none)').matches);
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || (!primary && !secondary) || isTouchOnly) return undefined;

    let rafId: number | null = null;
    let lastTime = performance.now();
    const allowHang = resolvedSettings.behavior !== 'trail';
    const reduced = Boolean(resolvedSettings.reducedMotion);

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const st = stateRef.current;
      st.vx = Math.max(-45, Math.min(45, e.clientX - st.lastMouseX));
      st.lastMouseX = e.clientX;
      st.mouseX = e.clientX;
      st.mouseY = e.clientY;

      if (!st.active) {
        st.active = true;
        st.p1X = e.clientX - 42;
        st.p1Y = e.clientY - 24;
        st.p2X = e.clientX + 34;
        st.p2Y = e.clientY - 28;
        st.trail.forEach((pt) => {
          pt.x = e.clientX;
          pt.y = e.clientY;
        });
        setVisible(true);
      }

      const targetEl = e.target as HTMLElement | null;
      const card = allowHang ? (targetEl?.closest?.('[data-game-card]') as HTMLElement | null) : null;
      if (card) {
        const rect = card.getBoundingClientRect();
        const clampedX = Math.max(rect.left + 44, Math.min(rect.right - 44, e.clientX));
        st.p1TargetX = clampedX;
        st.p1TargetY = rect.top + 4;
        st.p1Perched = true;
      } else {
        st.p1TargetX = e.clientX - 38;
        st.p1TargetY = e.clientY - 18;
        st.p1Perched = false;
      }
    };

    const onPointerLeave = () => {
      stateRef.current.p1Perched = false;
    };

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.008, (now - lastTime) / 1000));
      lastTime = now;
      const st = stateRef.current;

      if (st.active) {
        const p1Ease = reduced ? 0.35 : 1 - Math.exp(-(st.p1Perched ? 14 : 9.5) * dt);
        st.p1X += (st.p1TargetX - st.p1X) * p1Ease;
        st.p1Y += (st.p1TargetY - st.p1Y) * p1Ease;

        const targetSway = reduced
          ? 0
          : st.p1Perched
            ? Math.max(-16, Math.min(16, -st.vx * 0.65))
            : Math.max(-12, Math.min(12, st.vx * 0.45));
        st.p1Sway += (targetSway - st.p1Sway) * (1 - Math.exp(-10 * dt));
        st.vx *= Math.exp(-12 * dt);

        const p2TargetX = st.mouseX + 34;
        const p2TargetY = st.mouseY - 26 + (reduced ? 0 : Math.sin(now * 0.0042) * 7);
        const p2Ease = reduced ? 0.3 : 1 - Math.exp(-7.5 * dt);
        st.p2X += (p2TargetX - st.p2X) * p2Ease;
        st.p2Y += (p2TargetY - st.p2Y) * p2Ease;

        const anchorX = secondary ? st.p2X : st.p1X;
        const anchorY = secondary ? st.p2Y : st.p1Y;
        st.trail[0].x += (anchorX - st.trail[0].x) * 0.35;
        st.trail[0].y += (anchorY - st.trail[0].y) * 0.35;
        for (let i = 1; i < st.trail.length; i += 1) {
          st.trail[i].x += (st.trail[i - 1].x - st.trail[i].x) * 0.32;
          st.trail[i].y += (st.trail[i - 1].y - st.trail[i].y) * 0.32;
        }

        if (primaryRef.current && primary) {
          const bounce = reduced
            ? 0
            : st.p1Perched
              ? Math.sin(now * 0.007) * 2.2
              : Math.sin(now * 0.005) * 4;
          const scaleX = !reduced && st.vx < -1.5 ? -1 : 1;
          primaryRef.current.style.transform = `translate3d(${st.p1X - 31}px, ${st.p1Y - 46 + bounce}px, 0) rotate(${st.p1Sway.toFixed(1)}deg) scaleX(${scaleX})`;
          primaryRef.current.dataset.perched = st.p1Perched ? 'true' : 'false';
        }

        if (secondaryRef.current && secondary) {
          const tilt = reduced ? 0 : Math.sin(now * 0.0035) * 6;
          secondaryRef.current.style.transform = `translate3d(${st.p2X - 28}px, ${st.p2Y - 28}px, 0) rotate(${tilt.toFixed(1)}deg)`;
        }

        if (ribbonPathRef.current) {
          if (reduced) {
            ribbonPathRef.current.setAttribute('d', '');
          } else {
            const pts = st.trail;
            const sx = primary ? st.p1X : st.mouseX;
            const sy = primary ? st.p1Y - 12 : st.mouseY;
            const d = `M ${sx.toFixed(1)} ${sy.toFixed(1)} Q ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)} ${pts[2].x.toFixed(1)} ${pts[2].y.toFixed(1)} T ${pts[5].x.toFixed(1)} ${pts[5].y.toFixed(1)}`;
            ribbonPathRef.current.setAttribute('d', d);
          }
        }

        sparkRefs.current.forEach((el, idx) => {
          if (!el) return;
          if (reduced) {
            el.style.opacity = '0';
            return;
          }
          const pt = st.trail[idx] || st.trail[0];
          const jitterY = Math.sin(now * 0.006 + idx * 1.4) * 5;
          el.style.transform = `translate3d(${pt.x - 3}px, ${pt.y + jitterY - 3}px, 0) scale(${(1 - idx * 0.13).toFixed(2)})`;
        });
      }

      rafId = window.requestAnimationFrame(tick);
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerleave', onPointerLeave, { passive: true });
    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerleave', onPointerLeave);
      if (rafId != null) window.cancelAnimationFrame(rafId);
    };
  }, [primary, secondary, resolvedSettings.behavior, resolvedSettings.reducedMotion, isTouchOnly]);

  if ((!primary && !secondary) || isTouchOnly) return null;

  return (
    <div
      aria-hidden="true"
      data-testid="pointer-companion-layer"
      data-companion-preset={resolvedSettings.preset}
      data-companion-behavior={resolvedSettings.behavior}
      className={`pointer-events-none fixed inset-0 z-40 overflow-hidden transition-opacity duration-300 ${
        visible ? 'opacity-100' : 'opacity-0'
      }`}
    >
      {/* Golden Starlight Ribbon Trail */}
      <svg className="absolute inset-0 w-full h-full">
        <defs>
          <linearGradient id="pokeCompanionRibbon" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#FDE047" stopOpacity="0.65" />
            <stop offset="55%" stopColor="#F59E0B" stopOpacity="0.4" />
            <stop offset="100%" stopColor="#38BDF8" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path
          ref={ribbonPathRef}
          d=""
          fill="none"
          stroke="url(#pokeCompanionRibbon)"
          strokeWidth="3"
          strokeLinecap="round"
        />
      </svg>

      {/* Trailing Golden Star Sparks */}
      {[0, 1, 2, 3, 4].map((idx) => (
        <span
          key={idx}
          ref={(el) => {
            sparkRefs.current[idx] = el;
          }}
          className="absolute top-0 left-0 w-2 h-2 rounded-full bg-amber-300 shadow-[0_0_10px_#FACC15]"
          style={{ opacity: resolvedSettings.reducedMotion ? 0 : Math.max(0.18, 0.85 - idx * 0.14) }}
        />
      ))}

      {/* Primary Companion (Hangs on Card Top Border or Follows Trail) */}
      {primary && (
        <div
          ref={primaryRef}
          data-testid={primary.id === 25 ? 'companion-pikachu' : 'companion-primary'}
          data-companion-id={primary.id}
          className="absolute top-0 left-0 w-[64px] h-[64px] will-change-transform origin-bottom"
        >
          <div
            className={`absolute inset-1 rounded-full blur-md ${
              primary.isShiny ? 'bg-yellow-300/45' : 'bg-amber-400/25'
            }`}
          />
          <img
            src={getCompanionArtwork(primary)}
            onError={(e) => {
              const img = e.currentTarget;
              if (!img.dataset.fallbackUsed) {
                img.dataset.fallbackUsed = '1';
                img.src = getCompanionSpriteFallback(primary);
              }
            }}
            alt=""
            className="relative w-full h-full object-contain drop-shadow-[0_6px_12px_rgba(250,204,21,0.5)]"
          />
          <span className="absolute bottom-0.5 left-1/2 -translate-x-1/2 w-8 h-1.5 rounded-full bg-amber-300/60 blur-[2px]" />
        </div>
      )}

      {/* Secondary Companion (Floats Alongside Cursor) */}
      {secondary && (
        <div
          ref={secondaryRef}
          data-testid={secondary.id === 385 ? 'companion-jirachi' : 'companion-secondary'}
          data-companion-id={secondary.id}
          className="absolute top-0 left-0 w-[58px] h-[58px] will-change-transform"
        >
          <div
            className={`absolute inset-1 rounded-full blur-md ${
              secondary.isShiny ? 'bg-yellow-200/45' : 'bg-amber-300/28'
            }`}
          />
          <img
            src={getCompanionArtwork(secondary)}
            onError={(e) => {
              const img = e.currentTarget;
              if (!img.dataset.fallbackUsed) {
                img.dataset.fallbackUsed = '1';
                img.src = getCompanionSpriteFallback(secondary);
              }
            }}
            alt=""
            className="relative w-full h-full object-contain drop-shadow-[0_6px_14px_rgba(253,224,71,0.55)]"
          />
        </div>
      )}
    </div>
  );
}
