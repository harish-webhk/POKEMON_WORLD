import { useCallback, useEffect, useRef, useState } from 'react';
import { RotateCcw, Sparkles, X, ZoomIn, ZoomOut } from 'lucide-react';
import PokemonImage from './PokemonImage.jsx';

const MIN_ZOOM = 1;
const MAX_ZOOM = 3;
const ZOOM_STEP = 0.25;
const EXIT_ANIMATION_MS = 180;

function prefersReducedMotion() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Reusable fullscreen cinematic lightbox viewer for Pokémon artwork.
 * Supports Escape, backdrop click, close button, wheel/click zoom,
 * drag-to-pan when zoomed, body scroll lock, and reduced motion.
 */
export default function PokemonArtworkViewer({
  open = false,
  onClose,
  name = 'Pokémon',
  dexNumber = null,
  formLabel = null,
  shiny = false,
  officialArtworkUrl = null,
  officialArtworkShinyUrl = null,
  frontSpriteUrl = null,
  frontShinySpriteUrl = null,
  isArtworkFallback = false,
}) {
  const [mounted, setMounted] = useState(Boolean(open));
  const [visible, setVisible] = useState(Boolean(open));
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);

  const closeBtnRef = useRef(null);
  const dragOriginRef = useRef(null);
  const didDragRef = useRef(false);

  // Manage smooth open/close mounting without delaying SSR or reduced-motion closes
  useEffect(() => {
    if (open) {
      setMounted(true);
      setZoom(1);
      setPan({ x: 0, y: 0 });
      setIsDragging(false);
      if (prefersReducedMotion()) {
        setVisible(true);
        return undefined;
      }
      const raf =
        typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function'
          ? window.requestAnimationFrame(() => setVisible(true))
          : setTimeout(() => setVisible(true), 0);
      return () => {
        if (typeof raf === 'number' && typeof window.cancelAnimationFrame === 'function') {
          window.cancelAnimationFrame(raf);
        } else {
          clearTimeout(raf);
        }
      };
    }

    if (!mounted) return undefined;
    setVisible(false);
    if (prefersReducedMotion()) {
      setMounted(false);
      return undefined;
    }
    const timer = setTimeout(() => setMounted(false), EXIT_ANIMATION_MS);
    return () => clearTimeout(timer);
  }, [open, mounted]);

  // Lock background page scroll while viewer is open & restore focus cleanly
  useEffect(() => {
    if (!open || typeof document === 'undefined') return undefined;
    const previousOverflow = document.body.style.overflow;
    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    document.body.style.overflow = 'hidden';
    const focusTimer = setTimeout(() => {
      closeBtnRef.current?.focus();
    }, 0);

    return () => {
      clearTimeout(focusTimer);
      document.body.style.overflow = previousOverflow;
      if (previouslyFocused && typeof previouslyFocused.focus === 'function') {
        previouslyFocused.focus();
      }
    };
  }, [open]);

  // Escape key closes viewer
  useEffect(() => {
    if (!open || typeof window === 'undefined') return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose?.();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const clampZoom = useCallback((nextZoom) => {
    const clamped = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number(nextZoom.toFixed(2))));
    if (clamped <= MIN_ZOOM) {
      setPan({ x: 0, y: 0 });
    }
    return clamped;
  }, []);

  const handleZoomIn = () => setZoom((z) => clampZoom(z + ZOOM_STEP));
  const handleZoomOut = () => setZoom((z) => clampZoom(z - ZOOM_STEP));
  const handleResetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const handleWheel = (event) => {
    const delta = event.deltaY < 0 ? ZOOM_STEP : -ZOOM_STEP;
    setZoom((z) => clampZoom(z + delta));
  };

  const handlePointerDown = (event) => {
    if (zoom <= 1 || event.button !== 0) return;
    event.preventDefault();
    didDragRef.current = false;
    setIsDragging(true);
    dragOriginRef.current = {
      startX: event.clientX - pan.x,
      startY: event.clientY - pan.y,
      rawX: event.clientX,
      rawY: event.clientY,
    };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };

  const handlePointerMove = (event) => {
    if (!isDragging || !dragOriginRef.current) return;
    const moved =
      Math.hypot(
        event.clientX - dragOriginRef.current.rawX,
        event.clientY - dragOriginRef.current.rawY
      );
    if (moved > 4) {
      didDragRef.current = true;
    }
    const maxOffset = Math.max(80, (zoom - 1) * 260);
    const nextX = Math.max(-maxOffset, Math.min(maxOffset, event.clientX - dragOriginRef.current.startX));
    const nextY = Math.max(-maxOffset, Math.min(maxOffset, event.clientY - dragOriginRef.current.startY));
    setPan({ x: nextX, y: nextY });
  };

  const handlePointerUp = () => {
    setIsDragging(false);
    dragOriginRef.current = null;
  };

  const handleArtworkClick = (event) => {
    event.stopPropagation();
    if (didDragRef.current) {
      didDragRef.current = false;
      return;
    }
    setZoom((z) => (z > 1 ? clampZoom(1) : clampZoom(1.75)));
  };

  if (!mounted && !open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="artwork-viewer-title"
      data-testid="pokemon-artwork-viewer"
      onClick={() => onClose?.()}
      className={`artwork-viewer-overlay fixed inset-0 z-50 flex flex-col justify-between bg-[#050811]/90 backdrop-blur-md p-4 sm:p-6 transition-opacity duration-200 ${
        visible ? 'opacity-100' : 'opacity-0'
      }`}
    >
      {/* Top Bar: Identity Caption + Zoom Controls + Accessible Close Button */}
      <div
        className="relative z-30 flex items-start justify-between gap-3 pointer-events-none"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="pointer-events-auto inline-flex flex-wrap items-center gap-2 rounded-2xl bg-[#0B101D]/90 border border-slate-700/80 px-3.5 py-2 shadow-xl backdrop-blur-md">
          {dexNumber && (
            <span className="font-mono-num text-xs sm:text-sm font-black text-amber-300">
              {dexNumber}
            </span>
          )}
          <h2
            id="artwork-viewer-title"
            className="font-display text-sm sm:text-lg font-black tracking-tight text-white"
          >
            {name}
          </h2>
          {formLabel && (
            <span className="px-2 py-0.5 rounded-md bg-cyan-500/15 border border-[#20E6F0]/45 text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wider text-[#20E6F0]">
              {formLabel}
            </span>
          )}
          {shiny && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-400/15 border border-amber-400/45 text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
              <Sparkles className="w-3 h-3" />
              Shiny
            </span>
          )}
        </div>

        <div className="pointer-events-auto flex items-center gap-2 shrink-0">
          <div className="hidden sm:inline-flex items-center gap-1 rounded-xl bg-[#0B101D]/90 border border-slate-700/80 p-1 shadow-xl">
            <button
              type="button"
              onClick={handleZoomOut}
              disabled={zoom <= MIN_ZOOM}
              aria-label="Zoom out artwork"
              className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 disabled:opacity-35 cursor-pointer disabled:cursor-default"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <span className="font-mono-num text-[11px] font-bold text-slate-200 px-1.5 min-w-[44px] text-center">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={handleZoomIn}
              disabled={zoom >= MAX_ZOOM}
              aria-label="Zoom in artwork"
              className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 disabled:opacity-35 cursor-pointer disabled:cursor-default"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            {zoom > 1 && (
              <button
                type="button"
                onClick={handleResetView}
                aria-label="Reset zoom"
                className="p-1.5 rounded-lg text-cyan-300 hover:bg-slate-800 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <button
            ref={closeBtnRef}
            type="button"
            onClick={() => onClose?.()}
            aria-label="Close artwork viewer"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#0C121E]/95 border border-slate-600 hover:border-[#20E6F0]/70 hover:text-[#20E6F0] text-slate-100 text-xs font-bold uppercase tracking-wider shadow-xl transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#20E6F0]"
          >
            <X className="w-4 h-4" />
            <span className="hidden sm:inline">Close</span>
          </button>
        </div>
      </div>

      {/* Centered Cinematic Artwork Stage */}
      <div className="relative z-10 flex-1 flex items-center justify-center overflow-hidden min-h-0">
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute w-[min(78vw,520px)] h-[min(78vw,520px)] rounded-full blur-3xl transition-opacity duration-300 ${
            shiny ? 'bg-amber-400/12' : 'bg-[#20E6F0]/12'
          }`}
        />

        <div
          onClick={handleArtworkClick}
          onWheel={handleWheel}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          title={zoom > 1 ? 'Drag to pan · Click to reset zoom' : 'Click or scroll to zoom'}
          className={`artwork-viewer-stage relative flex items-center justify-center touch-none transition-transform duration-200 ${
            visible ? 'scale-100' : 'scale-95'
          } ${zoom > 1 ? (isDragging ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-zoom-in'}`}
          style={{
            transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
          }}
        >
          <PokemonImage
            officialArtworkUrl={officialArtworkUrl}
            officialArtworkShinyUrl={officialArtworkShinyUrl}
            frontSpriteUrl={frontSpriteUrl}
            frontShinySpriteUrl={frontShinySpriteUrl}
            alt={shiny ? `${name} (Shiny)` : name}
            shiny={shiny}
            isArtworkFallback={isArtworkFallback}
            showFallbackBadge
            eager
            fillContainer
            className="w-[min(84vw,580px)] h-[min(66vh,580px)] sm:w-[min(74vw,620px)] sm:h-[min(70vh,620px)]"
          />
        </div>
      </div>

      {/* Subtle Bottom Interaction Hint */}
      <div
        className="relative z-20 flex justify-center pointer-events-none"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="rounded-full bg-[#0B101D]/80 border border-slate-800/90 px-3.5 py-1 text-[10px] sm:text-[11px] font-semibold tracking-wider text-slate-400">
          {zoom > 1
            ? 'Drag to pan · Scroll or click to reset · ESC or click outside to close'
            : 'Click or scroll to zoom · ESC or click outside to close'}
        </div>
      </div>
    </div>
  );
}
