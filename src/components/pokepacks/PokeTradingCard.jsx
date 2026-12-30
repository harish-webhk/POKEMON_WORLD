import { useEffect, useState } from 'react';
import { Sparkles } from 'lucide-react';
import {
  getCardArtworkUrl,
  getFallbackCardArtworkUrl,
  getRarityMeta,
  getSpriteFallbackCardArtworkUrl,
} from '../../pokepacks/pokepacksCatalog.js';

const CARD_FRAME_THEMES = {
  fire: { bg: 'from-orange-500 via-amber-500 to-red-600', inner: 'from-orange-950/90 via-red-950/75 to-amber-950/90', dot: 'bg-orange-400' },
  water: { bg: 'from-sky-400 via-blue-500 to-cyan-600', inner: 'from-sky-950/90 via-blue-950/75 to-cyan-950/90', dot: 'bg-sky-400' },
  grass: { bg: 'from-emerald-400 via-green-500 to-teal-600', inner: 'from-emerald-950/90 via-green-950/75 to-teal-950/90', dot: 'bg-emerald-400' },
  electric: { bg: 'from-yellow-300 via-amber-400 to-yellow-500', inner: 'from-amber-950/90 via-yellow-950/75 to-slate-900/90', dot: 'bg-yellow-300' },
  psychic: { bg: 'from-fuchsia-400 via-purple-500 to-pink-500', inner: 'from-purple-950/90 via-fuchsia-950/75 to-indigo-950/90', dot: 'bg-fuchsia-400' },
  ghost: { bg: 'from-violet-500 via-purple-700 to-indigo-800', inner: 'from-violet-950/95 via-purple-950/85 to-slate-950/95', dot: 'bg-violet-400' },
  dragon: { bg: 'from-amber-400 via-yellow-500 to-emerald-500', inner: 'from-amber-950/85 via-slate-900/85 to-emerald-950/90', dot: 'bg-amber-300' },
  dark: { bg: 'from-slate-600 via-zinc-700 to-cyan-900', inner: 'from-slate-950/95 via-zinc-900/85 to-cyan-950/90', dot: 'bg-slate-300' },
  fighting: { bg: 'from-amber-500 via-orange-600 to-rose-700', inner: 'from-orange-950/90 via-amber-950/80 to-stone-950/95', dot: 'bg-orange-500' },
  steel: { bg: 'from-slate-300 via-slate-400 to-sky-500', inner: 'from-slate-900/90 via-slate-800/80 to-sky-950/90', dot: 'bg-slate-200' },
  ground: { bg: 'from-yellow-600 via-amber-700 to-stone-700', inner: 'from-amber-950/90 via-stone-900/85 to-slate-950/95', dot: 'bg-amber-500' },
  normal: { bg: 'from-slate-200 via-amber-100 to-slate-400', inner: 'from-slate-900/90 via-slate-800/80 to-slate-950/95', dot: 'bg-slate-200' },
};

export default function PokeTradingCard({
  card,
  size = 'md', // 'sm' | 'md' | 'lg'
  slabbed = false,
  faceDown = false,
  interactive = true,
  onClick,
  className = '',
}) {
  const [imgSrc, setImgSrc] = useState(() => getCardArtworkUrl(card));
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, gx: 50, gy: 50, active: false });

  useEffect(() => {
    setImgSrc(getCardArtworkUrl(card));
  }, [card?.id, card?.pokemon_id, card?.is_shiny]);

  if (!card) return null;

  const rarityMeta = getRarityMeta(card.rarity);
  const frameTheme = CARD_FRAME_THEMES[card.card_type] || CARD_FRAME_THEMES.normal;
  const isSecret = card.rarity === 'secret_rare';
  const isShinyVault = card.rarity === 'shiny_vault' || card.is_shiny;
  const isHolo = Boolean(card.is_holo || rarityMeta.rank >= 4);

  const sizeClass =
    size === 'sm'
      ? 'w-[126px]'
      : size === 'lg'
        ? 'w-[228px] sm:w-[254px]'
        : 'w-full max-w-[205px]';

  const handleMouseMove = (e) => {
    if (!interactive || faceDown) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    setTilt({
      rx: (0.5 - py) * 14,
      ry: (px - 0.5) * 16,
      gx: Math.round(px * 100),
      gy: Math.round(py * 100),
      active: true,
    });
  };

  const handleMouseLeave = () => {
    setTilt({ rx: 0, ry: 0, gx: 50, gy: 50, active: false });
  };

  const borderGradient = isSecret
    ? 'from-amber-200 via-yellow-400 to-amber-600'
    : isShinyVault
      ? 'from-cyan-200 via-purple-300 to-amber-300'
      : card.rarity === 'promo'
        ? 'from-fuchsia-300 via-pink-400 to-amber-300'
        : frameTheme.bg;

  const cardBody = (
    <div
      onClick={onClick}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={
        onClick
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onClick();
              }
            }
          : undefined
      }
      style={{
        transform: tilt.active
          ? `perspective(800px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg) scale(1.03)`
          : 'perspective(800px) rotateX(0deg) rotateY(0deg) scale(1)',
        boxShadow: isSecret
          ? '0 0 24px rgba(251, 191, 36, 0.36), inset 0 1px 1px rgba(255, 255, 255, 0.55), 0 16px 30px rgba(0, 0, 0, 0.58)'
          : isShinyVault
            ? '0 0 22px rgba(192, 132, 252, 0.36), inset 0 1px 1px rgba(255, 255, 255, 0.5), 0 16px 30px rgba(0, 0, 0, 0.56)'
            : isHolo
              ? '0 0 18px rgba(34, 211, 238, 0.28), inset 0 1px 1px rgba(255, 255, 255, 0.42), 0 14px 26px rgba(0, 0, 0, 0.52)'
              : '0 12px 24px rgba(0, 0, 0, 0.48)',
      }}
      className={`relative aspect-[2.5/3.5] ${sizeClass} rounded-xl p-[5px] bg-gradient-to-br ${borderGradient} ring-1 ring-inset ring-white/25 transition-transform duration-200 select-none ${
        onClick ? 'cursor-pointer' : ''
      } ${className}`}
    >
      {faceDown ? (
        <div className="w-full h-full rounded-[9px] bg-gradient-to-br from-[#0F1B3D] via-[#1B2B65] to-[#0B122A] border border-amber-400/50 flex flex-col items-center justify-center p-3 text-center overflow-hidden relative">
          <div
            aria-hidden="true"
            className="absolute inset-0 opacity-25"
            style={{
              backgroundImage:
                'radial-gradient(circle at 50% 50%, #38BDF8 0%, transparent 65%)',
            }}
          />
          <div className="relative z-10 w-14 h-14 rounded-full border-4 border-amber-300/80 bg-gradient-to-b from-rose-500 via-rose-600 to-slate-100 flex items-center justify-center shadow-[0_0_24px_rgba(251,191,36,0.45)]">
            <div className="w-4 h-4 rounded-full bg-white border-2 border-slate-900" />
          </div>
          <span className="relative z-10 mt-3 text-[9px] font-black uppercase tracking-[0.2em] text-amber-200">
            POKÉPACKS
          </span>
          <span className="relative z-10 text-[8px] text-cyan-200/80 uppercase tracking-widest mt-0.5">
            TAP TO REVEAL
          </span>
        </div>
      ) : (
        <div
          className={`relative w-full h-full rounded-[8px] overflow-hidden bg-gradient-to-b ${frameTheme.inner} text-white flex flex-col justify-between p-2 border border-white/25 ${
            isHolo ? 'pl-cinematic-card-foil' : ''
          }`}
        >
          {/* Layered Holographic Specular Sheen + Rim Lighting Overlay (strictly pointer-events-none) */}
          {isHolo && (
            <>
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-20 mix-blend-color-dodge opacity-50 transition-opacity"
                style={{
                  background: `radial-gradient(circle at ${tilt.gx}% ${tilt.gy}%, rgba(255,255,255,0.62) 0%, rgba(192,132,252,0.24) 32%, rgba(34,211,238,0.2) 58%, transparent 80%)`,
                }}
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-20 rounded-[8px] ring-1 ring-inset ring-white/30"
                style={{
                  boxShadow: isSecret
                    ? 'inset 0 0 14px rgba(250,204,21,0.34)'
                    : 'inset 0 0 12px rgba(56,189,248,0.28)',
                }}
              />
            </>
          )}

          {/* Card Header: Name & HP */}
          <div className="relative z-10 flex items-center justify-between gap-1">
            <span
              className={`font-display font-black tracking-tight text-white truncate ${
                size === 'sm' ? 'text-[9px]' : size === 'lg' ? 'text-sm' : 'text-[11px]'
              }`}
            >
              {card.name}
            </span>
            <div className="flex items-center gap-1 shrink-0">
              <span
                className={`font-mono-num font-black text-amber-200 ${
                  size === 'sm' ? 'text-[8px]' : 'text-[10px]'
                }`}
              >
                HP {card.hp}
              </span>
              <span className={`w-2.5 h-2.5 rounded-full border border-white/60 ${frameTheme.dot}`} />
            </div>
          </div>

          {/* Artwork Frame */}
          <div
            className={`relative z-10 my-1 rounded-md border overflow-hidden flex items-center justify-center flex-1 min-h-0 ${
              isSecret
                ? 'border-amber-300/80 bg-gradient-to-br from-amber-500/30 via-fuchsia-500/20 to-cyan-500/30'
                : isShinyVault
                  ? 'border-purple-300/75 bg-gradient-to-br from-cyan-500/25 via-purple-600/25 to-amber-400/25'
                  : 'border-white/25 bg-slate-950/60'
            }`}
          >
            {/* Starburst Backdrop for Holo/Secret/Shiny */}
            {isHolo && (
              <div
                aria-hidden="true"
                className="absolute inset-0 opacity-60 pointer-events-none"
                style={{
                  background:
                    'radial-gradient(circle at 50% 48%, rgba(255,255,255,0.35) 0%, rgba(251,191,36,0.18) 35%, transparent 72%)',
                }}
              />
            )}

            {card.is_shiny && (
              <Sparkles className="absolute top-1 right-1 w-3 h-3 text-amber-200 z-20 animate-pulse" />
            )}

            <img
              src={imgSrc}
              alt={card.name}
              loading="lazy"
              decoding="async"
              onError={() => {
                const fb = getFallbackCardArtworkUrl(card);
                const sp = getSpriteFallbackCardArtworkUrl(card);
                if (imgSrc !== fb) {
                  setImgSrc(fb);
                } else if (imgSrc !== sp) {
                  setImgSrc(sp);
                }
              }}
              className="relative z-10 w-[86%] h-[86%] object-contain drop-shadow-[0_6px_12px_rgba(0,0,0,0.65)]"
            />
          </div>

          {/* Ability & Attacks Box (hidden on ultra-mini thumbnails) */}
          {size !== 'sm' && (
            <div className="relative z-10 space-y-1 bg-slate-950/65 rounded-md p-1.5 border border-white/10">
              {card.ability_json && (
                <div className="leading-tight">
                  <span className="inline-block px-1 py-0.2 rounded bg-rose-500/30 border border-rose-400/50 text-[7px] font-black uppercase text-rose-200 mr-1">
                    Ability
                  </span>
                  <span className="text-[9px] font-extrabold text-amber-200">
                    {card.ability_json.name}
                  </span>
                  {size === 'lg' && (
                    <p className="text-[8px] text-slate-300 mt-0.5 line-clamp-2">
                      {card.ability_json.text}
                    </p>
                  )}
                </div>
              )}

              {(card.attacks_json || []).slice(0, size === 'lg' ? 2 : 1).map((atk, idx) => (
                <div key={idx} className="flex items-center justify-between gap-1 text-[9px]">
                  <div className="flex items-center gap-1 min-w-0">
                    <span className={`w-2 h-2 rounded-full shrink-0 ${frameTheme.dot}`} />
                    <span className="font-bold text-white truncate">{atk.name}</span>
                  </div>
                  <span className="font-mono-num font-black text-amber-300 shrink-0">
                    {atk.damage}
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* Footer: Weakness / Retreat + Custom Legends Attribution */}
          <div className="relative z-10 flex items-center justify-between pt-1 mt-0.5 border-t border-white/15 text-[7px] text-slate-300 font-mono">
            <span>{card.card_number}</span>
            <span className="uppercase tracking-wider truncate px-1 text-amber-200/90">
              {size === 'lg' ? 'Pokémon Legends Custom' : rarityMeta.label}
            </span>
          </div>
        </div>
      )}
    </div>
  );

  if (!slabbed) return cardBody;

  // Acrylic Collector Grading Slab Case with Translucent Rim & Soft Contact AO
  return (
    <div className="relative inline-flex flex-col items-center p-2.5 rounded-2xl bg-gradient-to-b from-slate-200/20 via-white/10 to-slate-300/15 border border-white/30 shadow-[0_14px_38px_rgba(0,0,0,0.52),0_0_32px_rgba(251,191,36,0.26),inset_0_1px_1px_rgba(255,255,255,0.45)] backdrop-blur-md">
      <div className="w-full flex items-center justify-between px-2 pb-1.5 text-[8px] font-mono font-bold uppercase tracking-widest text-amber-200/90">
        <span>LEGENDS VAULT · GEM 10</span>
        <span>{card.card_number}</span>
      </div>
      {cardBody}
      <div aria-hidden="true" className="pl-soft-ao-floor absolute -bottom-3 inset-x-4 h-4 rounded-[50%]" />
    </div>
  );
}
