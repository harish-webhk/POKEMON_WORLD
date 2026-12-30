import { useRef, useState } from 'react';
import { ArrowLeftRight, BookOpen, Compass, Dna, Flame, Gavel, Grid3x3, HelpCircle, PackageOpen, Shield, Swords, Zap } from 'lucide-react';
import PokeFusionCard from './PokeFusionCard.tsx';

export const GAME_GALLERY_ITEMS = [
  {
    id: 'pokedex',
    route: 'pokedex',
    title: 'Pokédex',
    tagline: 'Explore the complete Pokémon world.',
    description: 'Browse, search, filter types and compare every form.',
    badge: 'CATALOGUE',
    image: '/images/card-pokedex-ash.jpg',
    fallbackImage: '/images/card-pokedex-espeon.jpg',
    imagePosition: 'object-[center_18%]',
    badgeClass: 'bg-sky-950/85 text-cyan-200 border-cyan-400/50',
    icon: BookOpen,
  },
  {
    id: 'detail',
    route: 'detail',
    title: 'Pokémon Details',
    tagline: 'Stats, abilities and evolution.',
    description: 'Inspect base stats, movesets, evolution chains & type matchups.',
    badge: 'ANALYSES',
    image: '/images/card-details-anime.jpg',
    fallbackImage: '/images/card-details-lugia.jpg',
    imagePosition: 'object-center',
    badgeClass: 'bg-cyan-950/85 text-cyan-200 border-cyan-400/50',
    icon: Shield,
  },
  {
    id: 'draft-hub',
    route: 'draft-hub',
    title: 'PokéDraft',
    tagline: 'Build your Pokémon team.',
    description: 'Draft squads turn-by-turn, play vs CPU or friends and battle.',
    badge: 'STRATEGY DRAFT',
    image: '/images/card-draft-charizards.jpg',
    fallbackImage: '/images/card-draft-squad.jpg',
    imagePosition: 'object-[center_45%]',
    badgeClass: 'bg-emerald-950/85 text-emerald-200 border-emerald-400/50',
    icon: Swords,
  },
  {
    id: 'auction-hub',
    route: 'auction-hub',
    title: 'PokéAuction',
    tagline: 'Bid, collect and battle.',
    description: 'Host rooms, share invite codes and win random Pokémon auctions.',
    badge: 'LIVE AUCTION',
    image: '/images/card-auction-anime.jpg',
    fallbackImage: '/images/card-auction-legendaries.jpg',
    imagePosition: 'object-center',
    badgeClass: 'bg-rose-950/85 text-rose-200 border-rose-400/50',
    icon: Gavel,
  },
  {
    id: 'arena-3d',
    route: 'arena-3d',
    title: 'Pokémon Arena 3D',
    tagline: 'Command Pokémon in real-time tactical 3D battles.',
    description: 'Enter the battlefield, command your Pokémon and battle opponents in real time.',
    badge: '3D BATTLE ARENA',
    image: '/images/card-arena-3d.jpg',
    fallbackImage: '/images/bg-arena-ensemble.jpg',
    imagePosition: 'object-center',
    badgeClass: 'bg-teal-950/85 text-teal-200 border-teal-400/50',
    icon: Zap,
  },
  {
    id: 'scale',
    route: 'scale',
    title: 'Pokémon Scale',
    tagline: 'Discover the mystery Pokémon.',
    description: 'Can you discover the mystery Pokémon? Compare stats, follow clues and find the hidden Pokémon.',
    badge: 'MYSTERY SCALE',
    image: '/images/card-pokemon-scale.jpg',
    fallbackImage: '/images/bg-pokemon-scale.jpg',
    imagePosition: 'object-center',
    badgeClass: 'bg-amber-950/85 text-amber-200 border-amber-400/50',
    icon: Flame,
  },
  {
    id: 'fusion',
    route: 'fusion',
    title: 'PokéFusion Lab',
    tagline: 'Fuse any two Pokémon.',
    description: 'Combine types, base stats, and abilities to engineer custom hybrid fighters and test their matchups.',
    badge: 'GENE SPLICER',
    image: '/images/card-fusion-lab.jpg',
    fallbackImage: '/images/card-details-mewtwo.jpg',
    imagePosition: 'object-center',
    badgeClass: 'bg-purple-950/90 text-purple-200 border-purple-400/60',
    cardClass: '!border-purple-500/75 shadow-[0_0_28px_rgba(168,85,247,0.28)] hover:!border-purple-400 hover:shadow-[0_0_38px_rgba(168,85,247,0.42)]',
    horizonClass: 'via-purple-400/90',
    icon: Dna,
  },
  {
    id: 'pokepacks',
    route: 'pokepacks',
    title: 'PokéPacks',
    tagline: 'Rip packs, collect rare holographic cards.',
    description: 'Open themed booster packs, hunt for ultra-rare secret shinies, and build your ultimate showcase binder.',
    badge: 'BOOSTER PACKS',
    image: '/images/card-pokepacks-hero.jpg',
    fallbackImage: '/images/card-auction-anime.jpg',
    imagePosition: 'object-center',
    badgeClass: 'bg-orange-950/90 text-orange-300 border-orange-400/65',
    cardClass: '!border-amber-500/65 shadow-[0_0_26px_rgba(245,158,11,0.22)] hover:!border-amber-400 hover:shadow-[0_0_36px_rgba(245,158,11,0.38)]',
    horizonClass: 'via-amber-400/90',
    icon: PackageOpen,
  },
  {
    id: 'pokequiz',
    route: 'pokequiz',
    title: 'PokéQuiz',
    tagline: 'Test your trainer knowledge.',
    description: 'Guess silhouettes, identify cries, and beat the clock in fast-paced Pokémon trivia to earn rewards.',
    badge: 'TRIVIA & QUIZ',
    image: '/images/card-pokequiz.jpg',
    fallbackImage: '/images/card-details-mewtwo.jpg',
    imagePosition: 'object-center',
    badgeClass: 'bg-purple-950/90 text-purple-200 border-purple-400/65',
    cardClass: '!border-purple-500/65 shadow-[0_0_26px_rgba(168,85,247,0.22)] hover:!border-purple-400 hover:shadow-[0_0_36px_rgba(168,85,247,0.38)]',
    horizonClass: 'via-purple-400/90',
    icon: HelpCircle,
  },
  {
    id: 'pokegrid',
    route: 'pokegrid',
    title: 'PokéGrid',
    tagline: 'Solve the daily 3×3 Pokémon matrix.',
    description: 'Test your knowledge by matching types, stats, and generations in 9 exact guesses. Hunt for rare picks, climb daily streaks, and achieve the Immaculate Clear.',
    badge: 'LOGIC MATRIX',
    image: '/images/card-pokegrid.jpg',
    fallbackImage: '/images/card-details-mewtwo.jpg',
    imagePosition: 'object-center',
    badgeClass: 'bg-emerald-950/90 text-emerald-200 border-emerald-400/65',
    cardClass: '!border-emerald-400/65 shadow-[0_0_26px_rgba(16,185,129,0.22)] hover:!border-emerald-300 hover:shadow-[0_0_38px_rgba(16,185,129,0.4)]',
    horizonClass: 'via-emerald-400/90',
    icon: Grid3x3,
  },
  {
    id: 'catch',
    route: 'catch',
    title: 'Pokémon Catch',
    tagline: 'Catch wild Pokémon in 3D.',
    description: 'Explore lush environments, aim and throw Poké Balls, use berries, and test your precision to capture wild Pokémon for your Pokédex.',
    badge: '3D EXPEDITION',
    image: '/images/card-pokemon-catch.jpg',
    fallbackImage: '/images/card-arena-3d.jpg',
    imagePosition: 'object-center',
    badgeClass: 'bg-teal-950/90 text-emerald-200 border-emerald-400/65',
    cardClass: '!border-cyan-400/65 shadow-[0_0_26px_rgba(34,211,238,0.22)] hover:!border-emerald-300 hover:shadow-[0_0_38px_rgba(16,185,129,0.42)]',
    horizonClass: 'via-cyan-400/90',
    icon: Compass,
  },
  {
    id: 'exchange',
    route: 'exchange',
    title: 'PokéExchange',
    tagline: 'Trade Pokémon & trigger evolutions.',
    description: 'Link-trade 1v1 with friends via invite codes, browse the Global Trade Station (GTS), or launch blind Wonder Trades with instant Trade Evolutions.',
    badge: 'TRADING HUB',
    image: '/images/card-pokeexchange.jpg',
    fallbackImage: '/images/card-auction-anime.jpg',
    imagePosition: 'object-center',
    badgeClass: 'bg-violet-950/90 text-violet-200 border-violet-400/65',
    cardClass: '!border-violet-500/70 shadow-[0_0_28px_rgba(139,92,246,0.28)] hover:!border-cyan-300 hover:shadow-[0_0_40px_rgba(139,92,246,0.45)]',
    horizonClass: 'via-violet-400/90',
    icon: ArrowLeftRight,
  },
];

function GameGalleryCard({ item, onSelect }) {
  const [imgSrc, setImgSrc] = useState(item.image);
  const [imgFailed, setImgFailed] = useState(false);
  const cardMediaRef = useRef(null);
  const Icon = item.icon;

  const handleImageError = () => {
    if (imgSrc !== item.fallbackImage && item.fallbackImage) {
      setImgSrc(item.fallbackImage);
    } else {
      setImgFailed(true);
    }
  };

  const handlePointerMove = (e) => {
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
      data-game-card={item.id}
      onClick={() => onSelect(item.route)}
      className={`esports-game-card group text-left flex flex-col focus:outline-none cursor-pointer w-full h-full ${item.cardClass || ''}`}
    >
      <span aria-hidden="true" className="esports-corner-tl" />
      <span aria-hidden="true" className="esports-corner-tr" />

      {/* ~65% Upper Landscape Artwork Region */}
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
            alt={`${item.title} — ${item.tagline}`}
            loading="eager"
            decoding="async"
            onError={handleImageError}
            className={`w-full h-full object-cover ${item.imagePosition} transition-transform duration-500 group-hover:scale-[1.06]`}
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-slate-800 via-slate-900 to-slate-950 text-cyan-300">
            <Icon className="w-12 h-12 opacity-80" />
          </div>
        )}

        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#0C121F] via-transparent to-black/25 pointer-events-none"
        />

        {/* Cursor-tracking holographic & specular shine */}
        <div aria-hidden="true" className="gallery-cursor-shine" />
        <div aria-hidden="true" className="gallery-cursor-glint" />

        <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2 pointer-events-none">
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[10px] font-black uppercase tracking-wider border backdrop-blur-md ${item.badgeClass}`}
          >
            <Icon className="w-3 h-3" />
            {item.badge}
          </span>
        </div>

        {/* Glowing Horizon Edge beneath artwork */}
        <div
          aria-hidden="true"
          className={`absolute inset-x-0 bottom-0 h-[2px] bg-gradient-to-r from-transparent ${item.horizonClass || 'via-[#20E6F0]/80'} to-transparent opacity-70 group-hover:opacity-100 transition-opacity`}
        />
      </div>

      {/* ~35% Lower Information Panel */}
      <div className="flex-1 p-4 flex flex-col justify-between bg-[#0C121F]/95">
        <div>
          <h3 className="font-display text-base sm:text-lg font-extrabold text-white group-hover:text-[#20E6F0] transition-colors leading-tight">
            {item.title}
          </h3>
          <p className="text-xs text-slate-200 font-semibold mt-1 leading-snug">
            {item.tagline}
          </p>
          <p className="text-[11px] text-slate-400 mt-1 leading-relaxed line-clamp-2">
            {item.description}
          </p>
        </div>
      </div>
    </button>
  );
}

export default function GameSelectionGallery({ onNavigate, highlighted = false }) {
  return (
    <section
      id="game-selection-gallery"
      aria-label="Pokémon Game Selection Gallery"
      className={`lobby-gallery-panel transition-all duration-300 ${
        highlighted ? 'is-highlighted' : ''
      }`}
    >
      <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
        <div>
          <p className="text-[10px] sm:text-[11px] font-black uppercase tracking-[0.22em] text-[#20E6F0]">
            GAME MODES &amp; TOOLS
          </p>
          <h2 className="font-display text-xl sm:text-2xl font-black text-white tracking-tight mt-0.5">
            Choose Your Pokémon Experience
          </h2>
        </div>
        <span className="lobby-gallery-count">
          {GAME_GALLERY_ITEMS.length} Modes Ready
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
        {GAME_GALLERY_ITEMS.map((item) =>
          item.id === 'fusion' ? (
            <PokeFusionCard
              key={item.id}
              onSelect={onNavigate}
              image={item.image}
              fallbackImage={item.fallbackImage}
            />
          ) : (
            <GameGalleryCard key={item.id} item={item} onSelect={onNavigate} />
          )
        )}
      </div>
    </section>
  );
}
