import { useEffect, useState } from 'react';
import { CHARACTER_CANVAS } from '../../character/characterCatalog.js';
import { sanitizeCharacterConfig } from '../../character/characterValidation.js';
import { renderVrmPortraitBustDataUrl } from '../../three/vrmTrainerLoader.js';
import {
  BodyBaseLayer,
  EyesLayer,
  FaceExpressionLayer,
} from '../../character/layers/BodyAndFaceLayers.jsx';
import {
  OuterwearLayer,
  PantsLayer,
  ShirtLayer,
  ShoesLayer,
} from '../../character/layers/ClothingLayers.jsx';
import { HairBackLayer, HairFrontLayer } from '../../character/layers/HairLayers.jsx';
import {
  BackpackBehindLayer,
  BackpackFrontLayer,
  EyewearLayer,
  HeadwearLayer,
  NeckAccessoryLayer,
  WristAccessoryLayer,
} from '../../character/layers/AccessoryLayers.jsx';
import TrainerCharacter3DStage from './TrainerCharacter3DStage.jsx';

/**
 * Modular Anime Trainer Character Renderer.
 * Renders the interactive Three.js 3D Character Stage for `'full'` viewports in WebGL browsers
 * with a canonical SVG fallback for `'portrait'` thumbnails and SSR/non-WebGL environments.
 */
export default function TrainerCharacterPreview({
  config = null,
  view = 'front',
  zoom = 1,
  variant = 'full', // 'full' | 'portrait'
  category = 'hair',
  enable3D = true,
  className = '',
  showPedestal = true,
  ariaLabel = null,
}) {
  const safe = sanitizeCharacterConfig(config || {});
  const resolvedView = view === 'back' ? 'back' : view === 'three_quarter' ? 'three_quarter' : 'front';
  const svgView = resolvedView === 'back' ? 'back' : 'front';
  const clampedZoom = Math.max(0.8, Math.min(2, Number(zoom) || 1));

  const viewBox =
    variant === 'portrait'
      ? '62 28 236 226'
      : `0 0 ${CHARACTER_CANVAS.width} ${CHARACTER_CANVAS.height}`;

  const acc = safe.accessories || {};
  const [portrait3DUrl, setPortrait3DUrl] = useState(null);

  useEffect(() => {
    if (variant !== 'portrait' || !enable3D) return undefined;
    let active = true;
    renderVrmPortraitBustDataUrl(safe, { focus: 'bust' })
      .then((url) => {
        if (active && url) setPortrait3DUrl(url);
      })
      .catch(() => {
        // Silent graceful fallback to SVG portrait if offline or no WebGL
      });
    return () => {
      active = false;
    };
  }, [variant, enable3D, safe]);

  const svgFallback = (
    <div
      data-testid="trainer-character-preview"
      data-gender={safe.gender}
      data-view={svgView}
      className={`relative flex items-center justify-center overflow-hidden select-none ${className}`}
    >
      {showPedestal && variant === 'full' && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2 w-56 h-12 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(32,230,240,0.28),rgba(59,130,246,0.08)_58%,transparent_75%)] border border-[#20E6F0]/35 blur-[1px]"
        />
      )}

      <svg
        viewBox={viewBox}
        role="img"
        aria-label={
          ariaLabel ||
          `${safe.gender === 'female' ? 'Female' : 'Male'} Trainer character preview (${svgView} view)`
        }
        style={{
          transform: variant === 'full' ? `scale(${clampedZoom})` : undefined,
          transformOrigin: '50% 42%',
        }}
        className="w-full h-full max-h-full transition-transform duration-200 ease-out drop-shadow-[0_14px_26px_rgba(0,0,0,0.55)]"
      >
        {svgView === 'front' ? (
          <>
            <BackpackBehindLayer back={acc.back} view="front" />
            <HairBackLayer hairStyle={safe.hairStyle} hairColor={safe.hairColor} view="front" />
            <BodyBaseLayer gender={safe.gender} skinTone={safe.skinTone} view="front" />
            <PantsLayer
              gender={safe.gender}
              pants={safe.pants}
              pantsColor={safe.pantsColor}
              view="front"
            />
            <ShoesLayer shoes={safe.shoes} shoesColor={safe.shoesColor} view="front" />
            <ShirtLayer
              gender={safe.gender}
              shirt={safe.shirt}
              shirtColor={safe.shirtColor}
              view="front"
            />
            <OuterwearLayer
              gender={safe.gender}
              outerwear={safe.outerwear}
              outerwearColor={safe.outerwearColor}
              view="front"
            />
            <FaceExpressionLayer
              gender={safe.gender}
              skinTone={safe.skinTone}
              expression={safe.expression}
              facialDetail={safe.facialDetail}
              view="front"
            />
            <EyesLayer
              gender={safe.gender}
              eyeStyle={safe.eyeStyle}
              eyeColor={safe.eyeColor}
              view="front"
            />
            <NeckAccessoryLayer neck={acc.neck} view="front" />
            <WristAccessoryLayer wrist={acc.wrist} />
            <HairFrontLayer hairStyle={safe.hairStyle} hairColor={safe.hairColor} view="front" />
            <EyewearLayer eyewear={acc.eyewear} view="front" />
            <HeadwearLayer headwear={acc.headwear} view="front" />
            <BackpackFrontLayer back={acc.back} view="front" />
          </>
        ) : (
          <>
            <BodyBaseLayer gender={safe.gender} skinTone={safe.skinTone} view="back" />
            <PantsLayer
              gender={safe.gender}
              pants={safe.pants}
              pantsColor={safe.pantsColor}
              view="back"
            />
            <ShoesLayer shoes={safe.shoes} shoesColor={safe.shoesColor} view="back" />
            <ShirtLayer
              gender={safe.gender}
              shirt={safe.shirt}
              shirtColor={safe.shirtColor}
              view="back"
            />
            <OuterwearLayer
              gender={safe.gender}
              outerwear={safe.outerwear}
              outerwearColor={safe.outerwearColor}
              view="back"
            />
            <WristAccessoryLayer wrist={acc.wrist} />
            <NeckAccessoryLayer neck={acc.neck} view="back" />
            <HairBackLayer hairStyle={safe.hairStyle} hairColor={safe.hairColor} view="back" />
            <HeadwearLayer headwear={acc.headwear} view="back" />
            <BackpackFrontLayer back={acc.back} view="back" />
          </>
        )}
      </svg>
    </div>
  );

  if (variant === 'full' && enable3D) {
    return (
      <TrainerCharacter3DStage
        config={safe}
        category={category}
        view={resolvedView}
        zoom={clampedZoom}
        className={className}
        fallbackElement={svgFallback}
      />
    );
  }

  if (variant === 'portrait' && enable3D && portrait3DUrl) {
    return (
      <div
        data-testid="trainer-character-preview"
        data-renderer="three-vrm-portrait"
        data-gender={safe.gender}
        data-view={svgView}
        className={`relative flex items-center justify-center overflow-hidden select-none ${className}`}
      >
        <img
          src={portrait3DUrl}
          alt={ariaLabel || `${safe.gender === 'female' ? 'Female' : 'Male'} Trainer 3D Portrait`}
          className="w-full h-full object-cover rounded-xl"
          draggable={false}
        />
      </div>
    );
  }

  return svgFallback;
}
