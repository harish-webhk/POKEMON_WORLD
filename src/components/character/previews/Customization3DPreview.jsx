import { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import {
  buildCardPreviewSignature,
  hasWebGLForCatalog,
  requestVrmCardThumbnail,
} from '../../../three/character3d/VrmCatalogRenderer.js';

/**
 * Reusable lazy-loaded 3D VRM Item Preview for all Character Studio option cards.
 * Uses IntersectionObserver to prioritize visible cards and shares a single offscreen
 * WebGLRenderer + cached VRM humanoid rig with the central studio character.
 */
export default function Customization3DPreview({
  slotKind,
  itemId,
  config,
  label = '3D Preview',
  className = '',
}) {
  const hostRef = useRef(null);
  const [webglSupported] = useState(() => hasWebGLForCatalog());
  const [inView, setInView] = useState(
    () => typeof IntersectionObserver === 'undefined'
  );
  const [imageUrl, setImageUrl] = useState(null);
  const [loading, setLoading] = useState(webglSupported);
  const [failed, setFailed] = useState(false);

  const signature = buildCardPreviewSignature(slotKind, itemId, config);

  useEffect(() => {
    if (!webglSupported) return undefined;
    const node = hostRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return undefined;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setInView(true);
          observer.disconnect();
        }
      },
      { rootMargin: '140px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [webglSupported]);

  useEffect(() => {
    if (!webglSupported || !inView) return undefined;
    let active = true;
    setLoading(true);
    setFailed(false);

    requestVrmCardThumbnail({
      slotKind,
      itemId,
      config,
    })
      .then((url) => {
        if (!active) return;
        if (url) {
          setImageUrl(url);
        } else {
          setFailed(true);
        }
      })
      .catch(() => {
        if (active) setFailed(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [webglSupported, inView, signature]);

  if (!webglSupported) {
    return (
      <div
        data-testid="customization-3d-preview-ssr"
        data-slot={slotKind}
        data-item-id={itemId}
        className={`w-full h-full flex items-center justify-center bg-[#050911] text-[10px] font-bold uppercase tracking-wider text-slate-400 ${className}`}
      >
        {label} 3D
      </div>
    );
  }

  return (
    <div
      ref={hostRef}
      data-testid="customization-3d-preview"
      data-preview-renderer={imageUrl ? 'vrm-3d' : failed ? 'vrm-error' : 'vrm-loading'}
      data-slot={slotKind}
      data-item-id={itemId}
      className={`relative w-full h-full flex items-center justify-center bg-[#060B16] overflow-hidden ${className}`}
    >
      {imageUrl ? (
        <img
          src={imageUrl}
          alt={`${label} 3D preview`}
          className="w-full h-full object-cover transition-opacity duration-200"
          draggable={false}
        />
      ) : failed ? (
        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
          3D Offline
        </span>
      ) : (
        <div
          aria-label={`Loading ${label} 3D preview`}
          className="w-full h-full flex items-center justify-center bg-[radial-gradient(circle_at_center,rgba(32,230,240,0.08),transparent_70%)] animate-pulse"
        >
          {loading && <Loader2 className="w-4 h-4 text-[#20E6F0]/70 animate-spin" />}
        </div>
      )}
    </div>
  );
}
