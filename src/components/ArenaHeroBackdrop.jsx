export default function ArenaHeroBackdrop({
  imageUrl = '/images/bg-arena-ensemble.jpg',
  opacityClass = 'opacity-[0.22]',
}) {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden select-none"
    >
      {/* Full-bleed atmospheric Pokémon arena background */}
      {imageUrl && (
        <img
          src={imageUrl}
          alt=""
          loading="lazy"
          decoding="async"
          className={`w-full h-full object-cover object-center ${opacityClass}`}
        />
      )}

      {/* Subtle stadium radial spotlights */}
      <div className="absolute -top-32 -left-24 w-[34rem] h-[34rem] rounded-full bg-amber-500/12 blur-3xl" />
      <div className="absolute -top-20 right-0 w-[36rem] h-[36rem] rounded-full bg-sky-500/12 blur-3xl" />
      <div className="absolute bottom-0 left-1/3 w-[32rem] h-[24rem] rounded-full bg-rose-500/10 blur-3xl" />

      {/* Geometric Pokéball Arena Ring SVG */}
      <svg
        viewBox="0 0 800 800"
        className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[56rem] h-[56rem] opacity-[0.05] text-amber-300"
        fill="none"
      >
        <circle cx="400" cy="400" r="340" stroke="currentColor" strokeWidth="6" />
        <circle cx="400" cy="400" r="240" stroke="currentColor" strokeWidth="2" strokeDasharray="12 12" />
        <line x1="60" y1="400" x2="310" y2="400" stroke="currentColor" strokeWidth="8" />
        <line x1="490" y1="400" x2="740" y2="400" stroke="currentColor" strokeWidth="8" />
        <circle cx="400" cy="400" r="90" stroke="currentColor" strokeWidth="8" />
        <circle cx="400" cy="400" r="42" stroke="currentColor" strokeWidth="4" />
      </svg>

      {/* Contrast readability vignette (translucent so global Pokémon artwork shines through) */}
      <div className="absolute inset-0 bg-gradient-to-b from-[#070b14]/25 via-[#070b14]/25 to-[#070b14]/45" />
    </div>
  );
}
