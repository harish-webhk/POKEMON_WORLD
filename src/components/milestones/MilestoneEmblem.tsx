import { useId, useState } from 'react';

export type MilestoneEmblemKind =
  | 'starter_pokeball'
  | 'companion_ribbon'
  | 'water_tide'
  | 'electric_surge'
  | 'ember_flame'
  | 'partner_draft'
  | 'aura_wave'
  | 'encounter_orb'
  | 'mystery_bronze'
  | 'dragon_wing'
  | 'mythic_orb'
  | 'solar_wing'
  | 'apex_prism'
  | 'sea_guardian'
  | 'mystery_sapphire'
  | 'ozone_serpent'
  | 'ultimate_chest';

export interface MilestoneMetaLike {
  level: number;
  kind?: string;
  tier?: string;
  title?: string;
  isMystery?: boolean;
  isUltimateMystery?: boolean;
  fallbackIds?: number[];
}

export function resolveMilestoneEmblemKind(sched: MilestoneMetaLike): MilestoneEmblemKind {
  const lvl = Number(sched?.level || 1);
  const title = String(sched?.title || '').toLowerCase();
  const kind = String(sched?.kind || '').toLowerCase();

  if (sched?.isUltimateMystery || lvl === 100) return 'ultimate_chest';
  if (sched?.isMystery || kind === 'mystery') {
    return lvl >= 75 ? 'mystery_sapphire' : 'mystery_bronze';
  }
  if (lvl === 1 || kind === 'starter') return 'starter_pokeball';
  if (title.includes('companion') || title.includes('eevee')) return 'companion_ribbon';
  if (title.includes('tide') || title.includes('vaporeon')) return 'water_tide';
  if (title.includes('surge') || title.includes('jolteon')) return 'electric_surge';
  if (title.includes('ember') || title.includes('flareon')) return 'ember_flame';
  if (title.includes('partner draft')) return 'partner_draft';
  if (title.includes('aura') || title.includes('lucario')) return 'aura_wave';
  if (title.includes('dragon') || title.includes('kommo')) return 'dragon_wing';
  if (title.includes('solar wing') || title.includes('charizard')) return 'solar_wing';
  if (title.includes('sea guardian') || title.includes('lugia')) return 'sea_guardian';
  if (title.includes('ozone') || title.includes('rayquaza')) return 'ozone_serpent';
  if (title.includes('apex') || title.includes('necrozma') || sched?.tier === 'rare') return 'apex_prism';
  if (title.includes('mythical') || sched?.tier === 'major_legendary_mythical') return 'mythic_orb';
  return 'encounter_orb';
}

export function getOfficialArtworkUrl(pokemonId: number): string {
  return `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${pokemonId}.png`;
}

export function getFallbackSpriteUrl(pokemonId: number): string {
  return `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${pokemonId}.png`;
}

interface MilestoneEmblemProps {
  emblemKind: MilestoneEmblemKind;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  locked?: boolean;
  artworkPokemonId?: number | null;
  artworkAlt?: string;
  silhouette?: boolean;
  className?: string;
}

const SIZE_MAP = {
  sm: 'w-12 h-12',
  md: 'w-14 h-14',
  lg: 'w-20 h-20',
  xl: 'w-24 h-24 sm:w-28 sm:h-28',
};

export default function MilestoneEmblem({
  emblemKind,
  size = 'md',
  locked = false,
  artworkPokemonId = null,
  artworkAlt = 'Milestone Reward',
  silhouette = false,
  className = '',
}: MilestoneEmblemProps) {
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const [imgStage, setImgStage] = useState<'official' | 'sprite' | 'svg'>('official');

  const boxClass = SIZE_MAP[size] || SIZE_MAP.md;
  const shouldShowArtwork =
    Boolean(artworkPokemonId && artworkPokemonId > 0) &&
    emblemKind !== 'mystery_bronze' &&
    emblemKind !== 'mystery_sapphire' &&
    emblemKind !== 'ultimate_chest' &&
    imgStage !== 'svg';

  if (shouldShowArtwork && artworkPokemonId) {
    const src =
      imgStage === 'official'
        ? getOfficialArtworkUrl(artworkPokemonId)
        : getFallbackSpriteUrl(artworkPokemonId);

    return (
      <div className={`relative inline-flex items-center justify-center shrink-0 ${boxClass} ${className}`}>
        <img
          src={src}
          alt={artworkAlt}
          loading="lazy"
          decoding="async"
          onError={() => {
            setImgStage((prev) => (prev === 'official' ? 'sprite' : 'svg'));
          }}
          className={`w-full h-full object-contain transition-transform duration-300 ${
            silhouette
              ? 'brightness-0 invert opacity-90 drop-shadow-[0_0_14px_rgba(34,211,238,0.85)]'
              : locked
                ? 'opacity-70 saturate-75 drop-shadow-[0_6px_12px_rgba(0,0,0,0.65)]'
                : 'drop-shadow-[0_8px_16px_rgba(0,0,0,0.72)]'
          }`}
        />
      </div>
    );
  }

  return (
    <div
      className={`relative inline-flex items-center justify-center shrink-0 ${boxClass} ${
        locked ? 'opacity-80 saturate-75' : ''
      } ${className}`}
    >
      <svg
        viewBox="0 0 96 96"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="w-full h-full drop-shadow-[0_6px_14px_rgba(0,0,0,0.55)]"
        aria-hidden="true"
      >
        {emblemKind === 'starter_pokeball' && (
          <>
            <defs>
              <linearGradient id={`${uid}-pb-top`} x1="16" y1="14" x2="80" y2="54" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#FF6B6B" />
                <stop offset="55%" stopColor="#EF4444" />
                <stop offset="100%" stopColor="#B91C1C" />
              </linearGradient>
              <linearGradient id={`${uid}-pb-bot`} x1="18" y1="48" x2="80" y2="84" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#FFFFFF" />
                <stop offset="100%" stopColor="#CBD5E1" />
              </linearGradient>
              <linearGradient id={`${uid}-pb-rim`} x1="12" y1="12" x2="84" y2="84" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#FDE68A" />
                <stop offset="100%" stopColor="#F59E0B" />
              </linearGradient>
            </defs>
            <circle cx="48" cy="48" r="39" fill="#0B1324" stroke={`url(#${uid}-pb-rim)`} strokeWidth="3.5" />
            <path d="M13 48 A35 35 0 0 1 83 48 Z" fill={`url(#${uid}-pb-top)`} />
            <path d="M13 48 A35 35 0 0 0 83 48 Z" fill={`url(#${uid}-pb-bot)`} />
            <rect x="12" y="44" width="72" height="8" fill="#0F172A" />
            <circle cx="48" cy="48" r="13" fill="#0F172A" />
            <circle cx="48" cy="48" r="8.5" fill="#F8FAFC" stroke="#22D3EE" strokeWidth="2" />
            <ellipse cx="35" cy="27" rx="10" ry="4.5" fill="#FFFFFF" opacity="0.35" transform="rotate(-24 35 27)" />
          </>
        )}

        {emblemKind === 'companion_ribbon' && (
          <>
            <defs>
              <linearGradient id={`${uid}-cr-gold`} x1="16" y1="12" x2="80" y2="76" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#FEF08A" />
                <stop offset="50%" stopColor="#F59E0B" />
                <stop offset="100%" stopColor="#B45309" />
              </linearGradient>
              <linearGradient id={`${uid}-cr-tail`} x1="30" y1="54" x2="66" y2="90" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#F59E0B" />
                <stop offset="100%" stopColor="#92400E" />
              </linearGradient>
            </defs>
            <path d="M35 58 L24 86 L39 78 L46 88 L50 62 Z" fill={`url(#${uid}-cr-tail)`} />
            <path d="M61 58 L72 86 L57 78 L50 88 L46 62 Z" fill={`url(#${uid}-cr-tail)`} />
            <circle cx="48" cy="40" r="27" fill={`url(#${uid}-cr-gold)`} stroke="#FEF9C3" strokeWidth="2.5" />
            <circle cx="48" cy="40" r="20" fill="#78350F" opacity="0.32" />
            <path d="M37 41 L45 49 L61 31" stroke="#FEF9C3" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
          </>
        )}

        {emblemKind === 'water_tide' && (
          <>
            <defs>
              <linearGradient id={`${uid}-wt-bg`} x1="16" y1="12" x2="80" y2="86" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#38BDF8" />
                <stop offset="55%" stopColor="#0284C7" />
                <stop offset="100%" stopColor="#1E3A8A" />
              </linearGradient>
              <linearGradient id={`${uid}-wt-drop`} x1="34" y1="22" x2="62" y2="70" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#E0F2FE" />
                <stop offset="55%" stopColor="#38BDF8" />
                <stop offset="100%" stopColor="#0369A1" />
              </linearGradient>
            </defs>
            <path d="M48 10 L78 24 V50 C78 68 65 80 48 87 C31 80 18 68 18 50 V24 Z" fill={`url(#${uid}-wt-bg)`} stroke="#7DD3FC" strokeWidth="3" />
            <path d="M48 23 C48 23 65 44 65 56 C65 65.5 57.4 73 48 73 C38.6 73 31 65.5 31 56 C31 44 48 23 48 23 Z" fill={`url(#${uid}-wt-drop)`} stroke="#E0F2FE" strokeWidth="2" />
            <path d="M41 55 C41 61 45 65 49 66" stroke="#FFFFFF" strokeWidth="2.8" strokeLinecap="round" opacity="0.7" />
          </>
        )}

        {emblemKind === 'electric_surge' && (
          <>
            <defs>
              <linearGradient id={`${uid}-es-bolt`} x1="30" y1="14" x2="66" y2="84" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#FEF9C3" />
                <stop offset="45%" stopColor="#FACC15" />
                <stop offset="100%" stopColor="#EA580C" />
              </linearGradient>
              <radialGradient id={`${uid}-es-ring`} cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#22D3EE" stopOpacity="0.45" />
                <stop offset="100%" stopColor="#0EA5E9" stopOpacity="0.05" />
              </radialGradient>
            </defs>
            <circle cx="48" cy="48" r="38" fill={`url(#${uid}-es-ring)`} stroke="#38BDF8" strokeWidth="2.5" strokeDasharray="8 5" />
            <path d="M54 14 L26 52 H46 L40 82 L70 43 H50 Z" fill={`url(#${uid}-es-bolt)`} stroke="#FEF08A" strokeWidth="2.5" strokeLinejoin="round" />
          </>
        )}

        {emblemKind === 'ember_flame' && (
          <>
            <defs>
              <linearGradient id={`${uid}-ef-out`} x1="24" y1="14" x2="74" y2="84" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#FDE047" />
                <stop offset="45%" stopColor="#F97316" />
                <stop offset="100%" stopColor="#B91C1C" />
              </linearGradient>
              <linearGradient id={`${uid}-ef-in`} x1="40" y1="42" x2="58" y2="76" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#FEF9C3" />
                <stop offset="100%" stopColor="#FB923C" />
              </linearGradient>
            </defs>
            <circle cx="48" cy="50" r="36" fill="#431407" stroke="#FB923C" strokeWidth="2.8" />
            <path d="M49 16 C59 30 71 42 71 57 C71 71 60.5 81 48 81 C35.5 81 25 71 25 57 C25 46 32 37 37 31 C37 38 41 41 44 41 C43 32 45 23 49 16 Z" fill={`url(#${uid}-ef-out)`} stroke="#FDE68A" strokeWidth="2" />
            <path d="M48 44 C54 51 58 56 58 63 C58 69.5 53.5 74 48 74 C42.5 74 38 69.5 38 63 C38 56 43 50 48 44 Z" fill={`url(#${uid}-ef-in)`} />
          </>
        )}

        {emblemKind === 'partner_draft' && (
          <>
            <defs>
              <linearGradient id={`${uid}-pd-sh`} x1="18" y1="12" x2="78" y2="86" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#34D399" />
                <stop offset="55%" stopColor="#059669" />
                <stop offset="100%" stopColor="#064E3B" />
              </linearGradient>
            </defs>
            <path d="M48 10 L78 22 V50 C78 68 65 80 48 87 C31 80 18 68 18 50 V22 Z" fill={`url(#${uid}-pd-sh)`} stroke="#A7F3D0" strokeWidth="3" />
            <rect x="28" y="30" width="22" height="32" rx="4" fill="#ECFDF5" stroke="#047857" strokeWidth="2" transform="rotate(-12 39 46)" />
            <rect x="46" y="30" width="22" height="32" rx="4" fill="#FEF3C7" stroke="#D97706" strokeWidth="2" transform="rotate(12 57 46)" />
            <path d="M48 39 L51 45 L58 46 L53 50 L54 57 L48 54 L42 57 L43 50 L38 46 L45 45 Z" fill="#F59E0B" />
          </>
        )}

        {emblemKind === 'aura_wave' && (
          <>
            <defs>
              <radialGradient id={`${uid}-aw-glow`} cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#67E8F9" />
                <stop offset="60%" stopColor="#2563EB" />
                <stop offset="100%" stopColor="#1E1B4B" />
              </radialGradient>
            </defs>
            <circle cx="48" cy="48" r="37" fill={`url(#${uid}-aw-glow)`} stroke="#67E8F9" strokeWidth="3" />
            <circle cx="48" cy="48" r="24" stroke="#E0F2FE" strokeWidth="2.5" strokeDasharray="6 4" opacity="0.85" />
            <path d="M48 24 C60 35 64 46 60 61 C56 69 40 69 36 61 C32 46 36 35 48 24 Z" fill="#E0F2FE" opacity="0.92" />
            <circle cx="48" cy="50" r="8" fill="#22D3EE" />
          </>
        )}

        {(emblemKind === 'encounter_orb' || emblemKind === 'mythic_orb') && (
          <>
            <defs>
              <radialGradient id={`${uid}-eo-core`} cx="40%" cy="35%" r="60%">
                <stop offset="0%" stopColor="#FFFFFF" />
                <stop offset="40%" stopColor={emblemKind === 'mythic_orb' ? '#F472B6' : '#38BDF8'} />
                <stop offset="85%" stopColor={emblemKind === 'mythic_orb' ? '#7C3AED' : '#1D4ED8'} />
                <stop offset="100%" stopColor="#0F172A" />
              </radialGradient>
              <linearGradient id={`${uid}-eo-orbit`} x1="10" y1="20" x2="86" y2="76" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#67E8F9" />
                <stop offset="50%" stopColor="#FDE047" />
                <stop offset="100%" stopColor="#F472B6" />
              </linearGradient>
            </defs>
            <ellipse cx="48" cy="48" rx="41" ry="18" stroke={`url(#${uid}-eo-orbit)`} strokeWidth="3" transform="rotate(-25 48 48)" />
            <circle cx="48" cy="48" r="25" fill={`url(#${uid}-eo-core)`} stroke="#E0F2FE" strokeWidth="2.2" />
            <ellipse cx="48" cy="48" rx="41" ry="18" stroke={`url(#${uid}-eo-orbit)`} strokeWidth="2.2" transform="rotate(28 48 48)" opacity="0.75" />
            <path d="M48 35 L51.5 44.5 L61 48 L51.5 51.5 L48 61 L44.5 51.5 L35 48 L44.5 44.5 Z" fill="#FFFFFF" />
          </>
        )}

        {emblemKind === 'dragon_wing' && (
          <>
            <defs>
              <linearGradient id={`${uid}-dw-crest`} x1="16" y1="14" x2="82" y2="84" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#FDE047" />
                <stop offset="50%" stopColor="#D97706" />
                <stop offset="100%" stopColor="#7C2D12" />
              </linearGradient>
            </defs>
            <path d="M48 10 L78 24 V52 C78 70 64 81 48 87 C32 81 18 70 18 52 V24 Z" fill="#1E1B4B" stroke={`url(#${uid}-dw-crest)`} strokeWidth="3.5" />
            <path d="M26 58 C27 39 38 28 48 23 C58 28 69 39 70 58 L58 50 L48 68 L38 50 Z" fill={`url(#${uid}-dw-crest)`} stroke="#FEF08A" strokeWidth="1.8" />
          </>
        )}

        {emblemKind === 'solar_wing' && (
          <>
            <defs>
              <linearGradient id={`${uid}-sw-fire`} x1="16" y1="16" x2="80" y2="82" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#FEF08A" />
                <stop offset="50%" stopColor="#F97316" />
                <stop offset="100%" stopColor="#DC2626" />
              </linearGradient>
            </defs>
            <path d="M48 12 L79 25 V52 C79 70 65 81 48 87 C31 81 17 70 17 52 V25 Z" fill="#2A0E08" stroke={`url(#${uid}-sw-fire)`} strokeWidth="3.5" />
            <path d="M21 43 L44 54 L48 24 L52 54 L75 43 L62 66 L48 74 L34 66 Z" fill={`url(#${uid}-sw-fire)`} stroke="#FEF9C3" strokeWidth="1.6" />
          </>
        )}

        {emblemKind === 'sea_guardian' && (
          <>
            <defs>
              <linearGradient id={`${uid}-sg-wing`} x1="16" y1="16" x2="80" y2="84" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#F8FAFC" />
                <stop offset="55%" stopColor="#93C5FD" />
                <stop offset="100%" stopColor="#1D4ED8" />
              </linearGradient>
            </defs>
            <path d="M48 11 L78 24 V52 C78 69 64 81 48 87 C32 81 18 69 18 52 V24 Z" fill="#0F1F3D" stroke="#93C5FD" strokeWidth="3.2" />
            <path d="M22 39 C32 33 41 38 48 49 C55 38 64 33 74 39 C68 55 59 64 48 72 C37 64 28 55 22 39 Z" fill={`url(#${uid}-sg-wing)`} stroke="#E0F2FE" strokeWidth="1.8" />
            <circle cx="48" cy="40" r="6" fill="#38BDF8" />
          </>
        )}

        {emblemKind === 'ozone_serpent' && (
          <>
            <defs>
              <linearGradient id={`${uid}-oz-em`} x1="16" y1="14" x2="80" y2="84" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#6EE7B7" />
                <stop offset="50%" stopColor="#10B981" />
                <stop offset="100%" stopColor="#065F46" />
              </linearGradient>
            </defs>
            <circle cx="48" cy="48" r="37" fill="#052E16" stroke="#34D399" strokeWidth="3.2" />
            <path d="M26 60 C28 36 44 24 64 26 C55 36 56 46 68 56 C55 68 38 71 26 60 Z" fill={`url(#${uid}-oz-em)`} stroke="#FEF08A" strokeWidth="2.2" />
            <circle cx="52" cy="42" r="5" fill="#FDE047" />
          </>
        )}

        {emblemKind === 'apex_prism' && (
          <>
            <defs>
              <linearGradient id={`${uid}-ap-left`} x1="20" y1="16" x2="52" y2="82" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#67E8F9" />
                <stop offset="50%" stopColor="#A855F7" />
                <stop offset="100%" stopColor="#3B82F6" />
              </linearGradient>
              <linearGradient id={`${uid}-ap-right`} x1="48" y1="16" x2="78" y2="82" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#FEF08A" />
                <stop offset="55%" stopColor="#F472B6" />
                <stop offset="100%" stopColor="#7C3AED" />
              </linearGradient>
            </defs>
            <polygon points="48,10 18,74 48,84" fill={`url(#${uid}-ap-left)`} stroke="#E0F2FE" strokeWidth="2" />
            <polygon points="48,10 78,74 48,84" fill={`url(#${uid}-ap-right)`} stroke="#FEF9C3" strokeWidth="2" />
            <polygon points="48,26 34,64 48,70 62,64" fill="#FFFFFF" opacity="0.32" />
          </>
        )}

        {emblemKind === 'mystery_bronze' && (
          <>
            <defs>
              <linearGradient id={`${uid}-mb-body`} x1="18" y1="28" x2="78" y2="82" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#F59E0B" />
                <stop offset="55%" stopColor="#B45309" />
                <stop offset="100%" stopColor="#78350F" />
              </linearGradient>
              <linearGradient id={`${uid}-mb-trim`} x1="18" y1="22" x2="78" y2="76" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#FEF08A" />
                <stop offset="100%" stopColor="#D97706" />
              </linearGradient>
            </defs>
            <rect x="18" y="34" width="60" height="44" rx="8" fill={`url(#${uid}-mb-body)`} stroke={`url(#${uid}-mb-trim)`} strokeWidth="3.5" />
            <path d="M18 46 H78" stroke="#FEF08A" strokeWidth="4" />
            <path d="M22 34 C22 23 34 19 48 19 C62 19 74 23 74 34 Z" fill="#D97706" stroke="#FEF08A" strokeWidth="3" />
            <rect x="41" y="40" width="14" height="16" rx="3.5" fill="#FEF08A" stroke="#78350F" strokeWidth="2" />
            <circle cx="48" cy="48" r="2.6" fill="#78350F" />
            <path d="M77 20 L79 25 L84 27 L79 29 L77 34 L75 29 L70 27 L75 25 Z" fill="#FEF08A" />
          </>
        )}

        {emblemKind === 'mystery_sapphire' && (
          <>
            <defs>
              <linearGradient id={`${uid}-ms-body`} x1="18" y1="26" x2="78" y2="82" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#60A5FA" />
                <stop offset="50%" stopColor="#4F46E5" />
                <stop offset="100%" stopColor="#312E81" />
              </linearGradient>
              <linearGradient id={`${uid}-ms-trim`} x1="18" y1="20" x2="78" y2="78" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#A5F3FC" />
                <stop offset="50%" stopColor="#FDE68A" />
                <stop offset="100%" stopColor="#C084FC" />
              </linearGradient>
            </defs>
            <rect x="18" y="34" width="60" height="44" rx="8" fill={`url(#${uid}-ms-body)`} stroke={`url(#${uid}-ms-trim)`} strokeWidth="3.5" />
            <path d="M18 46 H78" stroke="#A5F3FC" strokeWidth="4" />
            <path d="M22 34 C22 23 34 19 48 19 C62 19 74 23 74 34 Z" fill="#6366F1" stroke="#A5F3FC" strokeWidth="3" />
            <polygon points="48,39 55,48 48,57 41,48" fill="#67E8F9" stroke="#FFFFFF" strokeWidth="2" />
            <path d="M19 19 L21 24 L26 26 L21 28 L19 33 L17 28 L12 26 L17 24 Z" fill="#A5F3FC" />
            <path d="M79 18 L81 23 L86 25 L81 27 L79 32 L77 27 L72 25 L77 23 Z" fill="#FDE68A" />
          </>
        )}

        {emblemKind === 'ultimate_chest' && (
          <>
            <defs>
              <linearGradient id={`${uid}-uc-prism`} x1="14" y1="22" x2="82" y2="84" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#67E8F9" />
                <stop offset="32%" stopColor="#A855F7" />
                <stop offset="68%" stopColor="#F472B6" />
                <stop offset="100%" stopColor="#FACC15" />
              </linearGradient>
              <linearGradient id={`${uid}-uc-gold`} x1="16" y1="8" x2="80" y2="78" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#FEF9C3" />
                <stop offset="50%" stopColor="#FACC15" />
                <stop offset="100%" stopColor="#EA580C" />
              </linearGradient>
            </defs>
            {/* Crown atop Ultimate Chest */}
            <path d="M31 28 L27 14 L40 21 L48 10 L56 21 L69 14 L65 28 Z" fill={`url(#${uid}-uc-gold)`} stroke="#FEF9C3" strokeWidth="2" strokeLinejoin="round" />
            <circle cx="48" cy="19" r="3" fill="#22D3EE" />
            {/* Prismatic Chest */}
            <rect x="16" y="34" width="64" height="46" rx="9" fill={`url(#${uid}-uc-prism)`} stroke={`url(#${uid}-uc-gold)`} strokeWidth="4" />
            <path d="M16 48 H80" stroke={`url(#${uid}-uc-gold)`} strokeWidth="5" />
            <path d="M31 34 V80 M65 34 V80" stroke="#FEF08A" strokeWidth="3.5" opacity="0.85" />
            <polygon points="48,40 56,50 48,60 40,50" fill="#FEF9C3" stroke="#EA580C" strokeWidth="2" />
            <path d="M12 24 L14.5 29.5 L20 32 L14.5 34.5 L12 40 L9.5 34.5 L4 32 L9.5 29.5 Z" fill="#FEF08A" />
            <path d="M84 22 L86.5 27.5 L92 30 L86.5 32.5 L84 38 L81.5 32.5 L76 30 L81.5 27.5 Z" fill="#67E8F9" />
          </>
        )}
      </svg>
    </div>
  );
}
