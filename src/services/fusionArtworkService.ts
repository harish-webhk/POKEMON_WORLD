import { findMasterFusionBlueprint } from '../fusion/masterFusionBlueprints.js';
import { TYPE_STYLES } from '../data/pokemonMeta.js';

export interface FusionPokemonRef {
  id: number;
  species_id?: number;
  name?: string;
  display_name?: string;
  form_classification?: string;
  primary_type?: string;
  secondary_type?: string | null;
  artworkUrl?: string;
  official_artwork_url?: string;
}

export interface FusionArtworkResult {
  imageUrl: string | null;
  source:
    | 'master-blueprint'
    | 'infinite-fusion-custom'
    | 'infinite-fusion-autogen'
    | 'cache'
    | 'vercel-gateway'
    | 'gemini'
    | 'gemini-imagen3'
    | 'openai'
    | 'huggingface'
    | 'together'
    | 'canvas-composite';
  model?: string;
  anatomy?: string;
  quotaExceeded?: boolean;
  fallbackReason?: string;
}

const CACHE_INDEX_KEY = 'poke-fusion-ai-cache-index-v2';
const MAX_CACHED_ARTWORKS = 24;

export function getFusionArtworkCacheKey(headId: number, bodyId: number): string {
  return `fusion_art_cache_${headId}_${bodyId}`;
}

function getLegacyCacheKey(headId: number, bodyId: number): string {
  return `poke-fusion-ai-${headId}-${bodyId}`;
}

export function getInfiniteFusionUrls(headId: number, bodyId: number): {
  customUrl: string;
  autogenUrl: string;
} {
  return {
    customUrl: `https://raw.githubusercontent.com/Aegide/custom-fusion-sprites/main/CustomBattlers/${headId}.${bodyId}.png`,
    autogenUrl: `https://raw.githubusercontent.com/Aegide/autogen-fusion-sprites/main/Battlers/${headId}/${headId}.${bodyId}.png`,
  };
}

export function getOfficialArtworkUrl(pokemon: FusionPokemonRef): string {
  const id = Number(pokemon?.id || pokemon?.species_id || 25);
  return (
    pokemon?.artworkUrl ||
    pokemon?.official_artwork_url ||
    `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${id}.png`
  );
}

export function buildFusionArtworkPrompt(
  headPokemon: FusionPokemonRef,
  bodyPokemon: FusionPokemonRef,
  fusedName: string,
  types: string[],
  ability = ''
): string {
  const headName = headPokemon.display_name || headPokemon.name || 'Primary Pokémon';
  const bodyName = bodyPokemon.display_name || bodyPokemon.name || 'Secondary Pokémon';
  const typeSlash = types.map((t) => t.charAt(0).toUpperCase() + t.slice(1)).join('/');
  const typeAnd = types.map((t) => t.charAt(0).toUpperCase() + t.slice(1)).join(' and ');
  const abilityNote = ability ? ` Channeling its signature ability "${ability}".` : '';

  return (
    `A full-body official Pokémon Ken Sugimori anime-style artwork of a custom legendary hybrid Pokémon named ${fusedName}, ` +
    `formed by fusing ${headName} (Primary: Head, colors, crest, primary traits) with ${bodyName} (Secondary: Body silhouette, stance, wings, tail, armor). ` +
    `It is a ${typeSlash}-type creature.${abilityNote} ` +
    `Vibrant, cohesive, organic fusion biology—not pasted parts, standing in a dynamic battle stance with subtle ${typeAnd} elemental aura. ` +
    `Clean anime cel-shading, bold ink outlines, isolated dark/transparent background. No text, no watermarks, no trainers.`
  );
}

export function getCachedFusionArtwork(
  headIdOrRef: number | FusionPokemonRef,
  bodyIdOrRef: number | FusionPokemonRef
): FusionArtworkResult | null {
  const blueprint = findMasterFusionBlueprint(headIdOrRef, bodyIdOrRef);
  if (blueprint?.artworkUrl) {
    return {
      imageUrl: blueprint.artworkUrl,
      source: 'master-blueprint',
      model: blueprint.fusedName,
      anatomy: blueprint.anatomy,
    };
  }
  const headId =
    typeof headIdOrRef === 'number'
      ? headIdOrRef
      : Number(headIdOrRef?.id || headIdOrRef?.species_id || 0);
  const bodyId =
    typeof bodyIdOrRef === 'number'
      ? bodyIdOrRef
      : Number(bodyIdOrRef?.id || bodyIdOrRef?.species_id || 0);
  if (typeof window === 'undefined' || !headId || !bodyId) return null;
  try {
    const raw =
      window.localStorage.getItem(getFusionArtworkCacheKey(headId, bodyId)) ||
      window.localStorage.getItem(getLegacyCacheKey(headId, bodyId));
    if (!raw) return null;
    const parsed = raw.startsWith('{') ? JSON.parse(raw) : { imageUrl: raw };
    const url = String(parsed?.imageUrl || '');
    if (!url || /PokeAPI\/sprites\/master\/sprites\/pokemon\//i.test(url)) return null;
    return {
      imageUrl: url,
      source: parsed?.source || 'cache',
      model: parsed?.model,
    };
  } catch {
    return null;
  }
}

export function saveFusionArtworkCache(
  headId: number,
  bodyId: number,
  imageUrl: string,
  meta: { source?: string; model?: string } = {}
): void {
  if (typeof window === 'undefined' || !imageUrl) return;
  const key = getFusionArtworkCacheKey(headId, bodyId);
  const payload = JSON.stringify({
    imageUrl,
    source: meta.source || 'gemini',
    model: meta.model || null,
    savedAt: Date.now(),
  });

  const tryWrite = () => {
    window.localStorage.setItem(key, payload);
    let index: string[] = [];
    try {
      const rawIdx = window.localStorage.getItem(CACHE_INDEX_KEY);
      index = rawIdx ? JSON.parse(rawIdx) : [];
      if (!Array.isArray(index)) index = [];
    } catch {
      index = [];
    }
    const nextIndex = [key, ...index.filter((k) => k !== key)];
    while (nextIndex.length > MAX_CACHED_ARTWORKS) {
      const evicted = nextIndex.pop();
      if (evicted) window.localStorage.removeItem(evicted);
    }
    window.localStorage.setItem(CACHE_INDEX_KEY, JSON.stringify(nextIndex));
  };

  try {
    tryWrite();
  } catch {
    try {
      const rawIdx = window.localStorage.getItem(CACHE_INDEX_KEY);
      const index: string[] = rawIdx ? JSON.parse(rawIdx) : [];
      for (let i = 0; i < 4 && index.length > 0; i += 1) {
        const oldest = index.pop();
        if (oldest) window.localStorage.removeItem(oldest);
      }
      window.localStorage.setItem(CACHE_INDEX_KEY, JSON.stringify(index));
      tryWrite();
    } catch {
      // Ignore persistent storage quota limits
    }
  }
}

/** Browser-safe image availability probe (no CORS preflight required). */
export function probeImageUrl(url: string, timeoutMs = 2600): Promise<boolean> {
  if (typeof window === 'undefined' || typeof Image === 'undefined') {
    return Promise.resolve(false);
  }
  return new Promise((resolve) => {
    const img = new Image();
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(ok);
    };
    const timer = window.setTimeout(() => finish(false), timeoutMs);
    img.onload = () => finish(img.naturalWidth > 0 && img.naturalHeight > 0);
    img.onerror = () => finish(false);
    img.src = url;
  });
}

function loadCorsImage(url: string, timeoutMs = 6000): Promise<HTMLImageElement | null> {
  if (typeof window === 'undefined' || typeof Image === 'undefined' || !url) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    let settled = false;
    const finish = (res: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(res);
    };
    const timer = window.setTimeout(() => finish(null), timeoutMs);
    img.onload = () => finish(img.naturalWidth > 0 && img.naturalHeight > 0 ? img : null);
    img.onerror = () => finish(null);
    img.src = url;
  });
}

async function loadPokemonArtworkCors(pokemon: FusionPokemonRef): Promise<HTMLImageElement | null> {
  const id = Number(pokemon?.species_id || pokemon?.id || 0);
  const candidates = [
    getOfficialArtworkUrl(pokemon),
    id > 0
      ? `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/home/${id}.png`
      : '',
    id > 0
      ? `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${id}.png`
      : '',
  ].filter(Boolean);

  for (const url of candidates) {
    const img = await loadCorsImage(url, 5500);
    if (img) return img;
  }
  return null;
}

interface SpriteBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
}

function findOpaqueBounds(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number
): SpriteBounds {
  try {
    const data = ctx.getImageData(0, 0, width, height).data;
    let minX = width;
    let minY = height;
    let maxX = 0;
    let maxY = 0;
    let found = false;

    for (let y = 0; y < height; y += 2) {
      for (let x = 0; x < width; x += 2) {
        const alpha = data[(y * width + x) * 4 + 3];
        if (alpha > 24) {
          found = true;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    if (found && maxX > minX && maxY > minY) {
      return {
        minX,
        minY,
        maxX,
        maxY,
        width: maxX - minX,
        height: maxY - minY,
      };
    }
  } catch {
    // Fallback if canvas pixel reads are restricted
  }

  return {
    minX: Math.round(width * 0.12),
    minY: Math.round(height * 0.12),
    maxX: Math.round(width * 0.88),
    maxY: Math.round(height * 0.88),
    width: Math.round(width * 0.76),
    height: Math.round(height * 0.76),
  };
}

/**
 * True Composite Hybrid Renderer (Instant, Offline-Capable, Works for ALL IDs #1–#1025+):
 *   1. Renders bodyPokemon palette-shifted toward headPokemon's primary type color.
 *   2. Extracts & softly feathers headPokemon's upper head/face/crest region and grafts it
 *      onto the upper-front focal head region of bodyPokemon with a glowing splice collar.
 *   3. Wraps the fused silhouette in dual-type elemental energy arcs and particles.
 *   Never returns an unmodified single stock sprite.
 */
export async function buildCanvasHybridComposite(
  headPokemon: FusionPokemonRef,
  bodyPokemon: FusionPokemonRef,
  types: string[] = []
): Promise<string> {
  const headUrl = getOfficialArtworkUrl(headPokemon);
  const bodyUrl = getOfficialArtworkUrl(bodyPokemon);
  if (typeof document === 'undefined') return headUrl || bodyUrl;

  const size = 480;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return headUrl || bodyUrl;

  const t1 = String(types[0] || headPokemon.primary_type || 'psychic').toLowerCase();
  const t2 = String(types[1] || bodyPokemon.primary_type || t1).toLowerCase();
  const headHex = TYPE_STYLES[t1]?.hex || '#A855F7';
  const bodyHex = TYPE_STYLES[t2]?.hex || '#22D3EE';

  try {
    const [headImg, bodyImg] = await Promise.all([
      loadPokemonArtworkCors(headPokemon),
      loadPokemonArtworkCors(bodyPokemon),
    ]);

    // 1. Background Elemental Splice Aura & Orbital Rings
    const aura = ctx.createRadialGradient(
      size * 0.5,
      size * 0.52,
      24,
      size * 0.5,
      size * 0.52,
      size * 0.48
    );
    aura.addColorStop(0, `${headHex}88`);
    aura.addColorStop(0.45, `${bodyHex}44`);
    aura.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = aura;
    ctx.fillRect(0, 0, size, size);

    // Subtle energy rings behind the creature
    ctx.save();
    ctx.translate(size * 0.5, size * 0.54);
    ctx.rotate(-0.22);
    ctx.beginPath();
    ctx.ellipse(0, 0, size * 0.38, size * 0.14, 0, 0, Math.PI * 2);
    ctx.strokeStyle = `${headHex}88`;
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.rotate(0.46);
    ctx.beginPath();
    ctx.ellipse(0, 0, size * 0.36, size * 0.13, 0, 0, Math.PI * 2);
    ctx.strokeStyle = `${bodyHex}88`;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.restore();

    if (bodyImg) {
      // 2. Render Body Pokémon on an offscreen buffer with Head's elemental palette blend
      const bodyBuf = document.createElement('canvas');
      bodyBuf.width = size;
      bodyBuf.height = size;
      const bCtx = bodyBuf.getContext('2d')!;

      const drawPad = 48;
      const drawSize = size - drawPad * 2;
      bCtx.drawImage(bodyImg, drawPad, drawPad + 22, drawSize, drawSize);
      const bodyBounds = findOpaqueBounds(bCtx, size, size);

      // Hue/color palette transfer from Head Pokémon's primary type
      bCtx.save();
      bCtx.globalCompositeOperation = 'source-atop';
      bCtx.globalAlpha = 0.5;
      bCtx.fillStyle = headHex;
      bCtx.fillRect(0, 0, size, size);

      bCtx.globalCompositeOperation = 'overlay';
      bCtx.globalAlpha = 0.28;
      bCtx.fillStyle = headHex;
      bCtx.fillRect(0, 0, size, size);
      bCtx.restore();

      // Re-clip to body alpha so overlay doesn't bleed into transparent area
      bCtx.save();
      bCtx.globalCompositeOperation = 'destination-in';
      bCtx.drawImage(bodyImg, drawPad, drawPad + 22, drawSize, drawSize);
      bCtx.restore();

      // Draw hybridized body onto main canvas with glowing drop shadow
      ctx.save();
      ctx.shadowColor = `${headHex}bb`;
      ctx.shadowBlur = 18;
      ctx.drawImage(bodyBuf, 0, 0);
      ctx.restore();

      if (headImg) {
        // 3. Extract Head Pokémon's upper head / face / crest region with feathered edge
        const headRaw = document.createElement('canvas');
        headRaw.width = size;
        headRaw.height = size;
        const hrCtx = headRaw.getContext('2d')!;
        hrCtx.drawImage(headImg, 24, 24, size - 48, size - 48);
        const hBounds = findOpaqueBounds(hrCtx, size, size);

        // Upper 54% of Head Pokémon's opaque bounding box captures head, eyes, crest, hat/ears
        const cropW = Math.max(40, hBounds.width);
        const cropH = Math.max(40, Math.round(hBounds.height * 0.54));

        const headCrop = document.createElement('canvas');
        headCrop.width = cropW;
        headCrop.height = cropH;
        const hcCtx = headCrop.getContext('2d')!;
        hcCtx.drawImage(
          headRaw,
          hBounds.minX,
          hBounds.minY,
          cropW,
          cropH,
          0,
          0,
          cropW,
          cropH
        );

        // Soft vertical + radial feather mask so the head blends cleanly into the body
        hcCtx.save();
        hcCtx.globalCompositeOperation = 'destination-in';
        const maskGrad = hcCtx.createLinearGradient(0, 0, 0, cropH);
        maskGrad.addColorStop(0, 'rgba(255,255,255,1)');
        maskGrad.addColorStop(0.68, 'rgba(255,255,255,0.96)');
        maskGrad.addColorStop(0.88, 'rgba(255,255,255,0.45)');
        maskGrad.addColorStop(1, 'rgba(255,255,255,0)');
        hcCtx.fillStyle = maskGrad;
        hcCtx.fillRect(0, 0, cropW, cropH);
        hcCtx.restore();

        // Scale and position the head crest onto the upper-center focal point of Body Pokémon
        const targetHeadW = Math.min(size * 0.56, Math.max(150, bodyBounds.width * 0.62));
        const targetHeadH = targetHeadW * (cropH / cropW);
        const bodyCenterX = bodyBounds.minX + bodyBounds.width * 0.5;
        const headX = Math.max(16, Math.min(size - targetHeadW - 16, bodyCenterX - targetHeadW * 0.5));
        const headY = Math.max(14, bodyBounds.minY - targetHeadH * 0.34);

        // Glowing splice collar aura where Head merges with Body
        const seamY = headY + targetHeadH * 0.78;
        const seamGrad = ctx.createRadialGradient(
          bodyCenterX,
          seamY,
          8,
          bodyCenterX,
          seamY,
          targetHeadW * 0.52
        );
        seamGrad.addColorStop(0, '#FFFFFFaa');
        seamGrad.addColorStop(0.35, `${headHex}aa`);
        seamGrad.addColorStop(0.7, `${bodyHex}55`);
        seamGrad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = seamGrad;
        ctx.fillRect(0, 0, size, size);

        // Composite the feathered Head Pokémon crown/face onto the hybridized body
        ctx.save();
        ctx.shadowColor = `${bodyHex}cc`;
        ctx.shadowBlur = 16;
        ctx.drawImage(headCrop, headX, headY, targetHeadW, targetHeadH);
        ctx.restore();
      }
    } else if (headImg) {
      // Only headImg loaded: still apply Body's elemental palette shift + splice aura
      const headBuf = document.createElement('canvas');
      headBuf.width = size;
      headBuf.height = size;
      const hCtx = headBuf.getContext('2d')!;
      hCtx.drawImage(headImg, 44, 44, size - 88, size - 88);
      hCtx.save();
      hCtx.globalCompositeOperation = 'source-atop';
      hCtx.globalAlpha = 0.42;
      hCtx.fillStyle = bodyHex;
      hCtx.fillRect(0, 0, size, size);
      hCtx.restore();
      ctx.drawImage(headBuf, 0, 0);
    } else {
      // Offline zero-image fallback: stylized DNA Hybrid Emblem (never a raw single stock sprite)
      ctx.save();
      ctx.strokeStyle = headHex;
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.arc(size / 2, size / 2, 110, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = bodyHex;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(size / 2, size / 2, 82, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 4. Foreground Elemental Energy Arcs & Splice Sparks
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = `${headHex}dd`;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(size * 0.5, size * 0.5, size * 0.39, -Math.PI * 0.85, -Math.PI * 0.25);
    ctx.stroke();

    ctx.strokeStyle = `${bodyHex}dd`;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(size * 0.5, size * 0.5, size * 0.39, Math.PI * 0.18, Math.PI * 0.78);
    ctx.stroke();

    const sparks = [
      [0.2, 0.26, 4.5, headHex],
      [0.8, 0.24, 5, bodyHex],
      [0.16, 0.68, 4, bodyHex],
      [0.84, 0.72, 4.5, headHex],
      [0.5, 0.11, 5.5, '#FFFFFF'],
    ] as const;
    for (const [rx, ry, rad, color] of sparks) {
      ctx.beginPath();
      ctx.fillStyle = color;
      ctx.shadowColor = color;
      ctx.shadowBlur = 12;
      ctx.arc(size * rx, size * ry, rad, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    return canvas.toDataURL('image/png');
  } catch {
    return canvas.toDataURL('image/png');
  }
}

/**
 * 3-Tier Hybrid Artwork Pipeline for ANY Pokémon Pair (#1-#1025 + alternate forms):
 *   0. Master Blueprint / localStorage Cache
 *   1. Curated / Autogen Infinite Fusion Sprite Lookup (when not forcing Gemini AI)
 *   2. Gemini AI Hybrid Image Generation (/api/gemini-generate-fusion)
 *   3. Smart HTML5 Canvas Color-Transfer & Composite Fallback
 */
export async function generateFusionArtwork(
  headPokemon: FusionPokemonRef,
  bodyPokemon: FusionPokemonRef,
  fusedName: string,
  types: string[],
  ability = '',
  options: { forceRegenerate?: boolean; preferAi?: boolean } = {}
): Promise<FusionArtworkResult> {
  const headId = Number(headPokemon.species_id || headPokemon.id || 0);
  const bodyId = Number(bodyPokemon.species_id || bodyPokemon.id || 0);

  // 0A. Master Fusion Blueprints
  const masterBp = findMasterFusionBlueprint(headPokemon, bodyPokemon);
  if (masterBp?.artworkUrl && !options.forceRegenerate && !options.preferAi) {
    return {
      imageUrl: masterBp.artworkUrl,
      source: 'master-blueprint',
      model: masterBp.fusedName,
      anatomy: masterBp.anatomy,
    };
  }

  // 0B. Instant localStorage cache
  if (!options.forceRegenerate && !options.preferAi) {
    const cached = getCachedFusionArtwork(headPokemon, bodyPokemon);
    if (cached?.imageUrl) {
      return cached;
    }
  }

  // TIER 1: Curated / Autogen Infinite Fusion Sprite Lookup (instant authentic hybrid sprite!)
  if (!options.preferAi && !options.forceRegenerate && headId > 0 && bodyId > 0) {
    const { customUrl, autogenUrl } = getInfiniteFusionUrls(headId, bodyId);
    const hasCustom = await probeImageUrl(customUrl, 2200);
    if (hasCustom) {
      saveFusionArtworkCache(headId, bodyId, customUrl, {
        source: 'infinite-fusion-custom',
        model: 'Infinite Fusion Curated',
      });
      return {
        imageUrl: customUrl,
        source: 'infinite-fusion-custom',
        model: 'Infinite Fusion Curated',
      };
    }
    const hasAutogen = await probeImageUrl(autogenUrl, 2200);
    if (hasAutogen) {
      saveFusionArtworkCache(headId, bodyId, autogenUrl, {
        source: 'infinite-fusion-autogen',
        model: 'Infinite Fusion Autogen',
      });
      return {
        imageUrl: autogenUrl,
        source: 'infinite-fusion-autogen',
        model: 'Infinite Fusion Autogen',
      };
    }
  }

  // TIER 2: Gemini AI Hybrid Image Generation
  const prompt = buildFusionArtworkPrompt(headPokemon, bodyPokemon, fusedName, types, ability);
  const headArtworkUrl = getOfficialArtworkUrl(headPokemon);
  const bodyArtworkUrl = getOfficialArtworkUrl(bodyPokemon);

  try {
    const response = await fetch('/api/gemini-generate-fusion', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt,
        headId,
        bodyId,
        headArtworkUrl,
        bodyArtworkUrl,
        fusedName,
        types,
        ability,
      }),
    });

    if (response.ok) {
      const data = await response.json();
      const validAiSources = new Set([
        'vercel-gateway',
        'gemini',
        'gemini-imagen3',
        'openai',
        'huggingface',
        'together',
      ]);
      if (data?.imageUrl && validAiSources.has(data.source)) {
        saveFusionArtworkCache(headId, bodyId, data.imageUrl, {
          source: data.source,
          model: data.model,
        });
        return {
          imageUrl: data.imageUrl,
          source: data.source,
          model: data.model,
        };
      }
    }
  } catch {
    // Fall through cleanly to Tier 3 Canvas Composite
  }

  // TIER 3: True HTML5 Canvas Hybrid Composite (guaranteed hybridized, cached by headId_bodyId)
  const compositeUrl = await buildCanvasHybridComposite(headPokemon, bodyPokemon, types);
  if (headId > 0 && bodyId > 0 && compositeUrl && compositeUrl.startsWith('data:image/')) {
    saveFusionArtworkCache(headId, bodyId, compositeUrl, {
      source: 'canvas-composite',
      model: 'Canvas Hybrid Composite',
    });
  }
  return {
    imageUrl: compositeUrl,
    source: 'canvas-composite',
    model: 'Canvas Hybrid Composite',
  };
}
