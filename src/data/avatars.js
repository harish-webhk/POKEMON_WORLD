const OFFICIAL_ART_BASE =
  'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork';

export const AVATAR_PRESETS = [
  { key: 'pikachu', label: 'Pikachu', url: `${OFFICIAL_ART_BASE}/25.png` },
  { key: 'charizard', label: 'Charizard', url: `${OFFICIAL_ART_BASE}/6.png` },
  { key: 'blastoise', label: 'Blastoise', url: `${OFFICIAL_ART_BASE}/9.png` },
  { key: 'venusaur', label: 'Venusaur', url: `${OFFICIAL_ART_BASE}/3.png` },
  { key: 'gengar', label: 'Gengar', url: `${OFFICIAL_ART_BASE}/94.png` },
  { key: 'eevee', label: 'Eevee', url: `${OFFICIAL_ART_BASE}/133.png` },
  { key: 'mewtwo', label: 'Mewtwo', url: `${OFFICIAL_ART_BASE}/150.png` },
  { key: 'umbreon', label: 'Umbreon', url: `${OFFICIAL_ART_BASE}/197.png` },
  { key: 'gardevoir', label: 'Gardevoir', url: `${OFFICIAL_ART_BASE}/282.png` },
  { key: 'rayquaza', label: 'Rayquaza', url: `${OFFICIAL_ART_BASE}/384.png` },
  { key: 'lucario', label: 'Lucario', url: `${OFFICIAL_ART_BASE}/448.png` },
  { key: 'greninja', label: 'Greninja', url: `${OFFICIAL_ART_BASE}/658.png` },
];

export function getAvatarUrl(avatarKey, customUrl = null) {
  if (customUrl && /^https?:\/\//i.test(customUrl)) {
    return customUrl;
  }
  const preset = AVATAR_PRESETS.find((p) => p.key === avatarKey);
  return preset ? preset.url : AVATAR_PRESETS[0].url;
}
