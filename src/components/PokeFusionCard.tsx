import { useRef, useState } from 'react';
import { Dna } from 'lucide-react';

interface PokeFusionCardProps {
  onSelect: (route: string) => void;
  image?: string;
  fallbackImage?: string;
}

export default function PokeFusionCard({
  onSelect,
  image = '/images/card-fusion-lab.jpg',
  fallbackImage = '/images/card-details-mewtwo.jpg',
}: PokeFusionCardProps) {
  const [imgSrc, setImgSrc] = useState(image);
  const [imgFailed, setImgFailed] = useState(false);
  const cardMediaRef = useRef<HTMLDivElement | null>(null);

  const handleImageError = () => {
    if (imgSrc !== fallbackImage && fallbackImage) {
      setImgSrc(fallbackImage);
    } else {
      setImgFailed(true);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement> | React.MouseEvent<HTMLDivElement>) => {
    const el = cardMediaRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const xPct = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
    const yPct = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
    el.style.setProperty('--cursor-x', `${xPct.toFixed(2)}%`);
    el.style.setProperty('--cursor-y', `${yPct.toFixed(2)}%`);
    el.style.setProperty('--shine-opacity', '1');
  };

  const handlePointerLeave = () => {
    const el = cardMediaRef.current;
    if (!el) return;
    el.style.setProperty('--shine-opacity', '0');
  };

  return (
    <button
      type="button"
      data-game-card="fusion"
      onClick={() => onSelect('fusion')}
      className="esports-game-card group text-left flex flex-col focus:outline-none cursor-pointer w-full h-full !border-purple-500/75 shadow-[0_0_28px_rgba(168,85,247,0.28)] hover:!border-purple-400 hover:shadow-[0_0_38px_rgba(168,85,247,0.45)]"
    >
      <span aria-hidden="true" className="esports-corner-tl" />
      <span aria-hidden="true" className="esports-corner-tr" />

      <div
        ref={cardMediaRef}
        onMouseMove={handlePointerMove}
        onPointerMove={handlePointerMove}
        onMouseLeave={handlePointerLeave}
        onPointerLeave={handlePointerLeave}
        data-cursor-shine="true"
        className="gallery-shine-card relative w-full aspect-[16/9] overflow-hidden bg-slate-950"
      >
        {!imgFailed ? (
          <img
            src={imgSrc}
            alt="PokéFusion Lab — Fuse any two Pokémon."
            loading="eager"
            decoding="async"
            onError={handleImageError}
            className="w-full h-full object-cover object-center transition-transform duration-500 group-hover:scale-[1.06]"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-purple-950 via-slate-900 to-slate-950 text-purple-300">
            <Dna className="w-12 h-12 opacity-80" />
          </div>
        )}

        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#0C121F] via-transparent to-black/25 pointer-events-none"
        />

        <div aria-hidden="true" className="gallery-cursor-shine" />
        <div aria-hidden="true" className="gallery-cursor-glint" />

        <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2 pointer-events-none">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[10px] font-black uppercase tracking-wider border backdrop-blur-md bg-purple-950/90 text-purple-200 border-purple-400/60">
            <Dna className="w-3 h-3" />
            GENE SPLICER
            <span className="w-1.5 h-1.5 rounded-full bg-fuchsia-400 shadow-[0_0_8px_#e879f9]" />
          </span>
        </div>

        <div
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 h-[2px] bg-gradient-to-r from-transparent via-purple-400/90 to-transparent opacity-75 group-hover:opacity-100 transition-opacity"
        />
      </div>

      <div className="flex-1 p-4 flex flex-col justify-between bg-[#0C121F]/95">
        <div>
          <h3 className="font-display text-base sm:text-lg font-extrabold text-white group-hover:text-purple-300 transition-colors leading-tight">
            PokéFusion Lab
          </h3>
          <p className="text-xs text-slate-200 font-semibold mt-1 leading-snug">
            Fuse any two Pokémon.
          </p>
          <p className="text-[11px] text-slate-400 mt-1 leading-relaxed line-clamp-2">
            Combine types, base stats, and abilities to engineer custom hybrid fighters and test their matchups.
          </p>
        </div>
      </div>
    </button>
  );
}
