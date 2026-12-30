import React, { useEffect, useRef, useState } from 'react';
import { Sparkles, Wand2 } from 'lucide-react';
import { TYPE_STYLES } from '../../data/pokemonMeta.js';
import {
  FusionArtworkResult,
  FusionPokemonRef,
  buildCanvasHybridComposite,
  generateFusionArtwork,
  getCachedFusionArtwork,
} from '../../services/fusionArtworkService';

export interface FusionChamberRendererProps {
  head: FusionPokemonRef;
  body: FusionPokemonRef;
  fusion?: any;
  fusedName: string;
  types: string[];
  ability: string;
  isFusing: boolean;
  isCompleted?: boolean;
  regenerateNonce?: number;
  onProgressChange?: (pct: number) => void;
  onFusionComplete: (artworkUrl: string | null, meta?: FusionArtworkResult) => void;
  onSnapshotCaptured?: (dataUrl: string) => void;
  onRequestAiEnhance?: () => void;
}

const SOURCE_LABELS: Record<string, string> = {
  'master-blueprint': 'Master Blueprint',
  'infinite-fusion-custom': 'Infinite Fusion Hybrid',
  'infinite-fusion-autogen': 'Hybrid Sprite Fusion',
  'gemini': 'Gemini AI Hybrid',
  'gemini-imagen3': 'Gemini AI Hybrid',
  'vercel-gateway': 'AI Hybrid Art',
  'openai': 'AI Hybrid Art',
  'huggingface': 'FLUX AI Hybrid',
  'together': 'FLUX AI Hybrid',
  'canvas-composite': 'Canvas Hybrid Composite',
  'cache': 'Cached Hybrid Art',
};

export const FusionChamberRenderer: React.FC<FusionChamberRendererProps> = ({
  head,
  body,
  fusedName,
  types,
  ability,
  isFusing,
  isCompleted = false,
  regenerateNonce = 0,
  onProgressChange,
  onFusionComplete,
  onSnapshotCaptured,
  onRequestAiEnhance,
}) => {
  const headId = Number(head?.species_id || head?.id || 0);
  const bodyId = Number(body?.species_id || body?.id || 0);
  const headName = head?.display_name || head?.name || 'Primary';
  const bodyName = body?.display_name || body?.name || 'Secondary';

  const [hybridArtUrl, setHybridArtUrl] = useState<string | null>(null);
  const [artSource, setArtSource] = useState<string>('cache');
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [revealFlash, setRevealFlash] = useState(false);
  const lastCompletedRunRef = useRef<string>('');

  const primaryType = String(types?.[0] || 'psychic').toLowerCase();
  const secondaryType = String(types?.[1] || primaryType).toLowerCase();
  const primaryHex = TYPE_STYLES[primaryType]?.hex || '#A855F7';
  const secondaryHex = TYPE_STYLES[secondaryType]?.hex || '#22D3EE';

  // Immediately load cached hybrid or build an instant <canvas> hybrid preview when parents change
  // (NEVER display an unedited single stock sprite like plain Bibarel)
  useEffect(() => {
    let cancelled = false;
    setRevealFlash(false);
    const cached = getCachedFusionArtwork(head, body);
    if (cached?.imageUrl) {
      setHybridArtUrl(cached.imageUrl);
      setArtSource(cached.source || 'cache');
      return () => {
        cancelled = true;
      };
    }

    setHybridArtUrl(null);
    setArtSource('canvas-composite');

    if (headId > 0 && bodyId > 0) {
      buildCanvasHybridComposite(head, body, types).then((compositeUrl) => {
        if (!cancelled && compositeUrl) {
          setHybridArtUrl((prev) => prev || compositeUrl);
          setArtSource((prev) => (prev === 'cache' ? 'canvas-composite' : prev));
        }
      });
    }

    return () => {
      cancelled = true;
    };
  }, [headId, bodyId, head, body]);

  // Execute 3-tier Hybrid Artwork Pipeline whenever Fuse or Enhance with Gemini AI is triggered
  useEffect(() => {
    if (!isFusing || !headId || !bodyId) return undefined;

    const runSignature = `${headId}-${bodyId}-${regenerateNonce}`;
    if (lastCompletedRunRef.current === runSignature && !loading) {
      return undefined;
    }

    let cancelled = false;
    const preferAi = regenerateNonce > 0;
    const minAnimStart = Date.now();

    setLoading(true);
    setProgress(15);
    onProgressChange?.(15);

    const interval = window.setInterval(() => {
      setProgress((prev) => {
        const next = prev < 92 ? Math.min(92, prev + Math.floor(Math.random() * 14) + 6) : prev;
        onProgressChange?.(next);
        return next;
      });
    }, 180);

    (async () => {
      try {
        const result = await generateFusionArtwork(head, body, fusedName, types, ability, {
          forceRegenerate: preferAi,
          preferAi,
        });

        const elapsed = Date.now() - minAnimStart;
        const waitMs = Math.max(0, 950 - elapsed);
        if (waitMs > 0) {
          await new Promise((r) => window.setTimeout(r, waitMs));
        }

        if (cancelled) return;
        window.clearInterval(interval);
        setProgress(100);
        onProgressChange?.(100);

        const resolvedUrl =
          result?.imageUrl || (await buildCanvasHybridComposite(head, body, types));
        setHybridArtUrl(resolvedUrl);
        setArtSource(result?.source || 'canvas-composite');
        lastCompletedRunRef.current = runSignature;
        setLoading(false);

        setRevealFlash(true);
        window.setTimeout(() => {
          if (!cancelled) setRevealFlash(false);
        }, 650);

        if (resolvedUrl) onSnapshotCaptured?.(resolvedUrl);
        onFusionComplete(resolvedUrl, result);
      } catch {
        if (cancelled) return;
        window.clearInterval(interval);
        const fallbackUrl = await buildCanvasHybridComposite(head, body, types);
        if (cancelled) return;
        setHybridArtUrl(fallbackUrl);
        setArtSource('canvas-composite');
        setProgress(100);
        onProgressChange?.(100);
        setLoading(false);
        onSnapshotCaptured?.(fallbackUrl);
        onFusionComplete(fallbackUrl, { imageUrl: fallbackUrl, source: 'canvas-composite' });
      }
    })();

    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [isFusing, headId, bodyId, regenerateNonce]);

  // ACTIVE SYNTHESIS ANIMATION INSIDE REACTOR
  if (loading || isFusing) {
    return (
      <div className="relative flex flex-col items-center justify-center w-full h-full px-3 space-y-3 select-none">
        <div className="relative w-36 h-36 flex items-center justify-center">
          <div
            aria-hidden="true"
            className="absolute inset-0 rounded-full blur-2xl opacity-55 animate-pulse"
            style={{
              background: `radial-gradient(circle, ${primaryHex}aa 0%, ${secondaryHex}66 55%, transparent 75%)`,
            }}
          />
          <div className="absolute inset-0 rounded-full border-4 border-dashed border-purple-400/65 animate-spin" />
          <div
            className="absolute w-28 h-28 rounded-full border-2 border-cyan-400/60 animate-spin"
            style={{ animationDirection: 'reverse', animationDuration: '2.4s' }}
          />
          <div className="absolute w-20 h-20 rounded-full border border-fuchsia-300/70 bg-purple-950/60 animate-pulse" />
          <span className="relative z-10 text-3xl animate-bounce" aria-hidden="true">
            🧬
          </span>
        </div>

        <div className="text-center space-y-1 w-full max-w-[245px]">
          <p className="text-[11px] font-black tracking-wider text-purple-200 animate-pulse uppercase">
            Splicing DNA &amp; Generating Hybrid Art... ({progress}%)
          </p>
          <div className="h-1.5 w-full rounded-full bg-slate-800/90 overflow-hidden border border-purple-500/35">
            <div
              className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-purple-400 to-amber-300 transition-all duration-200"
              style={{ width: `${progress}%` }}
            />
          </div>
          <p className="text-[10px] text-slate-300 leading-snug">
            {regenerateNonce > 0
              ? `Enhancing ${fusedName} with Gemini AI Art...`
              : `Fusing ${headName} + ${bodyName} into ${fusedName}...`}
          </p>
        </div>
      </div>
    );
  }

  const displayUrl = hybridArtUrl;
  const isPixelFusion =
    artSource === 'infinite-fusion-custom' || artSource === 'infinite-fusion-autogen';
  const canEnhanceWithAi =
    isCompleted &&
    Boolean(onRequestAiEnhance) &&
    !['gemini', 'gemini-imagen3', 'openai', 'huggingface', 'together', 'master-blueprint'].includes(
      artSource
    );

  return (
    <div
      data-testid="fusion-2d-hybrid-showcase"
      className="relative flex flex-col items-center justify-center w-full h-full px-3 select-none"
    >
      {/* Dramatic Radial Light Flash on Reveal */}
      {revealFlash && (
        <div
          aria-hidden="true"
          className="absolute inset-0 z-30 pointer-events-none fusion-reveal-flash"
          style={{
            background: `radial-gradient(circle, rgba(255,255,255,0.92) 0%, ${primaryHex}cc 45%, transparent 78%)`,
          }}
        />
      )}

      {/* Elemental Aura Behind Hybrid */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute w-56 h-56 rounded-full blur-3xl opacity-45"
        style={{
          background: `radial-gradient(circle, ${primaryHex}bb 0%, ${secondaryHex}66 55%, transparent 78%)`,
        }}
      />

      {/* Crisp 2D / AI Hybrid Artwork (never plain stock single parent) */}
      {displayUrl ? (
        <img
          src={displayUrl}
          alt={`${fusedName} Hybrid Pokémon`}
          onError={() => {
            buildCanvasHybridComposite(head, body, types).then((compositeUrl) => {
              if (compositeUrl) {
                setHybridArtUrl(compositeUrl);
                setArtSource('canvas-composite');
              }
            });
          }}
          style={isPixelFusion ? { imageRendering: 'pixelated' } : undefined}
          className="relative z-10 w-52 h-52 sm:w-60 sm:h-60 object-contain drop-shadow-[0_14px_28px_rgba(0,0,0,0.8)] transition-transform duration-500 hover:scale-105"
        />
      ) : (
        <div className="relative z-10 w-52 h-52 sm:w-60 sm:h-60 flex flex-col items-center justify-center gap-2 text-center">
          <div className="w-20 h-20 rounded-full border-2 border-dashed border-cyan-400/70 flex items-center justify-center animate-spin">
            <span className="text-2xl">🧬</span>
          </div>
          <span className="text-[10px] font-mono font-bold uppercase tracking-widest text-cyan-200/90">
            Splicing Hybrid Preview...
          </span>
        </div>
      )}

      {/* Holographic Chamber Pedestal Ring */}
      <div
        aria-hidden="true"
        className="relative -mt-3 w-44 h-5 rounded-[50%] border opacity-80 pointer-events-none"
        style={{
          borderColor: primaryHex,
          background: `radial-gradient(ellipse at center, ${primaryHex}55 0%, transparent 75%)`,
          boxShadow: `0 0 20px ${primaryHex}66`,
        }}
      />

      {/* Source Badge + Optional On-Demand Gemini AI Enhance Button */}
      <div className="relative z-20 mt-2.5 flex flex-wrap items-center justify-center gap-1.5">
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-950/80 border border-white/15 text-[10px] font-black uppercase tracking-wider text-amber-200">
          <Sparkles className="w-2.5 h-2.5 text-amber-300" />
          {SOURCE_LABELS[artSource] || 'Hybrid Artwork'}
        </span>

        {canEnhanceWithAi && (
          <button
            type="button"
            data-testid="enhance-gemini-ai-btn"
            onClick={onRequestAiEnhance}
            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-gradient-to-r from-fuchsia-500/25 to-amber-500/25 hover:from-fuchsia-500/40 hover:to-amber-500/40 border border-amber-300/60 text-[10px] font-black uppercase tracking-wider text-amber-100 cursor-pointer transition-all"
          >
            <Wand2 className="w-2.5 h-2.5 text-amber-300" />
            Enhance with Gemini AI Art
          </button>
        )}
      </div>
    </div>
  );
};

export default FusionChamberRenderer;
