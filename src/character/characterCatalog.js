/**
 * Modular Pokémon Legends 2D Trainer Character Asset Catalog.
 * Defines the canonical artboard, z-index layering stack, compatible items across
 * Male and Female bases, colour palettes, accessories, and outfit presets.
 */

export const CHARACTER_CANVAS = {
  width: 360,
  height: 560,
  centerX: 180,
};

export const CHARACTER_VIEWS = ['front', 'back'];

export const CHARACTER_LAYER_ORDER = [
  'back_accessory_behind',
  'hair_back',
  'body_base',
  'pants',
  'shoes',
  'shirt',
  'outerwear',
  'face',
  'eyes',
  'facial_detail',
  'neck_accessory',
  'wrist_accessory',
  'hair_front',
  'eyewear',
  'headwear',
  'back_accessory_front',
];

export const GENDERS = [
  { id: 'male', label: 'Male Trainer', title: 'Athletic Legends Build' },
  { id: 'female', label: 'Female Trainer', title: 'Agile Legends Build' },
];

export const SKIN_TONES = [
  { id: 'fair', label: 'Fair', hex: '#FCE0D2', shadow: '#DFB09D', line: '#9E6E5D' },
  { id: 'light', label: 'Light Peach', hex: '#F5C9B0', shadow: '#D39C7E', line: '#8F5F48' },
  { id: 'warm_peach', label: 'Warm Natural', hex: '#E8B28E', shadow: '#C38561', line: '#7E4D33' },
  { id: 'olive', label: 'Golden Olive', hex: '#D3976B', shadow: '#AC6F45', line: '#6D4124' },
  { id: 'tan', label: 'Sunlit Tan', hex: '#B4764C', shadow: '#8C522E', line: '#562F16' },
  { id: 'deep', label: 'Rich Umber', hex: '#7C4B32', shadow: '#5B331F', line: '#381C0E' },
];

export const HAIR_STYLES = [
  { id: 'short', label: 'Crisp Layered', tag: 'Short' },
  { id: 'medium', label: 'Windswept Cut', tag: 'Medium' },
  { id: 'long', label: 'Flowing Cascade', tag: 'Long' },
  { id: 'spiky', label: 'Apex Spiky', tag: 'Spiky' },
  { id: 'curly', label: 'Textured Curls', tag: 'Curly' },
  { id: 'layered', label: 'Wolf Layered', tag: 'Layered' },
  { id: 'ponytail', label: 'Ace Ponytail', tag: 'Ponytail' },
  { id: 'side_swept', label: 'Asymmetric Sweep', tag: 'Side-Swept' },
];

export const HAIR_COLORS = [
  { id: 'black', label: 'Black', hex: '#181C28', shadow: '#0C0F17', highlight: '#3A435C' },
  { id: 'dark_brown', label: 'Dark Brown', hex: '#4A2C1D', shadow: '#2E1910', highlight: '#734832' },
  { id: 'light_brown', label: 'Light Brown', hex: '#8E5B3C', shadow: '#653D24', highlight: '#B67D59' },
  { id: 'blonde', label: 'Blonde', hex: '#E8C252', shadow: '#B98D26', highlight: '#F8DF8A' },
  { id: 'white', label: 'White', hex: '#ECEFF6', shadow: '#BEC7D9', highlight: '#FFFFFF' },
  { id: 'silver', label: 'Silver', hex: '#9BA6B8', shadow: '#687387', highlight: '#CED7E5' },
  { id: 'red', label: 'Red', hex: '#C82B36', shadow: '#8A1922', highlight: '#EF5A65' },
  { id: 'blue', label: 'Blue', hex: '#2661D9', shadow: '#163D93', highlight: '#5A92FF' },
  { id: 'green', label: 'Green', hex: '#1B9A59', shadow: '#0E6639', highlight: '#4CC989' },
  { id: 'purple', label: 'Purple', hex: '#7A3CE0', shadow: '#51229E', highlight: '#A874FF' },
  { id: 'pink', label: 'Pink', hex: '#DE4B96', shadow: '#A12767', highlight: '#FF86C3' },
];

export const EYE_STYLES = [
  { id: 'sharp', label: 'Sharp Ace' },
  { id: 'round', label: 'Bright Classic' },
  { id: 'calm', label: 'Calm Tactician' },
  { id: 'intense', label: 'Fierce Rival' },
  { id: 'sparkle', label: 'Starlight Anime' },
];

export const EYE_COLORS = [
  { id: 'black', label: 'Black', hex: '#1B202C', glow: '#475569' },
  { id: 'brown', label: 'Brown', hex: '#7A4322', glow: '#B46939' },
  { id: 'blue', label: 'Blue', hex: '#2576E8', glow: '#60B5FF' },
  { id: 'green', label: 'Green', hex: '#14A45B', glow: '#4ADE80' },
  { id: 'grey', label: 'Grey', hex: '#738299', glow: '#B4C2D6' },
  { id: 'red', label: 'Red', hex: '#D92B3A', glow: '#FB7185' },
  { id: 'violet', label: 'Violet', hex: '#7D3CE8', glow: '#C084FC' },
];

export const FACIAL_EXPRESSIONS = [
  { id: 'confident', label: 'Confident' },
  { id: 'neutral', label: 'Neutral' },
  { id: 'cheerful', label: 'Cheerful' },
  { id: 'determined', label: 'Determined' },
  { id: 'cool', label: 'Cool Focus' },
];

export const FACIAL_DETAILS = [
  { id: 'none', label: 'Clean' },
  { id: 'freckles', label: 'Freckles' },
  { id: 'cheek_bandaid', label: 'Cheek Bandage' },
  { id: 'crimson_mark', label: 'Arena Mark' },
];

export const GARMENT_COLORS = [
  { id: 'crimson', label: 'Crimson Red', hex: '#C82738', shadow: '#891420', accent: '#F87171' },
  { id: 'cyan', label: 'Neon Cyan', hex: '#118EA8', shadow: '#0A5E73', accent: '#20E6F0' },
  { id: 'cobalt', label: 'Cobalt Blue', hex: '#2351C4', shadow: '#153488', accent: '#60A5FA' },
  { id: 'obsidian', label: 'Obsidian Dark', hex: '#232A3B', shadow: '#131824', accent: '#64748B' },
  { id: 'white', label: 'Arctic White', hex: '#E4E9F2', shadow: '#B8C2D4', accent: '#FFFFFF' },
  { id: 'amber', label: 'Solar Gold', hex: '#D48A18', shadow: '#965B08', accent: '#FBBF24' },
  { id: 'emerald', label: 'Emerald', hex: '#158C5A', shadow: '#0C5C3A', accent: '#34D399' },
  { id: 'violet', label: 'Royal Violet', hex: '#6E35C9', shadow: '#481E8F', accent: '#A78BFA' },
  { id: 'magenta', label: 'Hyper Pink', hex: '#C92B7C', shadow: '#8C1753', accent: '#F472B6' },
];

export const SHIRT_STYLES = [
  { id: 'tshirt', label: 'Arena Crew T-Shirt', category: 'T-Shirt' },
  { id: 'hoodie', label: 'Tech Zip Hoodie', category: 'Hoodie' },
  { id: 'sportswear', label: 'League Sportswear', category: 'Sportswear' },
  { id: 'casual_shirt', label: 'Academy Collar Shirt', category: 'Casual' },
  { id: 'sleeveless', label: 'Battle Sleeveless Top', category: 'Sleeveless' },
  { id: 'trainer_tunic', label: 'Legends Battle Tunic', category: 'Special' },
  { id: 'mockneck', label: 'Tactical Mock-Neck', category: 'Tactical' },
];

export const OUTERWEAR_STYLES = [
  { id: 'none', label: 'No Outerwear' },
  { id: 'open_jacket', label: 'Open Arena Jacket' },
  { id: 'bomber_jacket', label: 'Cropped Bomber' },
  { id: 'field_vest', label: 'Utility Trainer Vest' },
  { id: 'long_coat', label: 'Champion Trench Coat' },
  { id: 'windbreaker', label: 'Racing Windbreaker' },
];

export const PANTS_STYLES = [
  { id: 'jeans', label: 'Tapered Jeans' },
  { id: 'shorts', label: 'Field Adventure Shorts' },
  { id: 'sports_trousers', label: 'Pro Track Trousers' },
  { id: 'casual_trousers', label: 'Tailored Chinos' },
  { id: 'cargo_pants', label: 'Tactical Cargo Pants' },
  { id: 'ace_bottoms', label: 'Legends Pleat & Leggings' },
];

export const SHOE_STYLES = [
  { id: 'sneakers', label: 'Street Sneakers' },
  { id: 'sports_shoes', label: 'Aero Sports Shoes' },
  { id: 'boots', label: 'Expedition Boots' },
  { id: 'casual_footwear', label: 'Low Canvas Loafers' },
  { id: 'cyber_hitops', label: 'Legends Hi-Tops' },
];

export const ACCESSORY_SLOTS = {
  headwear: [
    { id: 'none', label: 'No Headwear' },
    { id: 'trainer_cap', label: 'Legends Peak Cap' },
    { id: 'explorer_hat', label: 'Bucket Hat' },
    { id: 'knit_beanie', label: 'Knit Beanie' },
    { id: 'sport_visor', label: 'Cyber Visor Cap' },
  ],
  eyewear: [
    { id: 'none', label: 'No Eyewear' },
    { id: 'round_glasses', label: 'Scholar Glasses' },
    { id: 'tactical_glasses', label: 'Half-Rim Frames' },
    { id: 'sport_sunglasses', label: 'Mirrored Shades' },
    { id: 'arena_goggles', label: 'Headband Goggles' },
  ],
  neck: [
    { id: 'none', label: 'None' },
    { id: 'crimson_scarf', label: 'Trail Scarf' },
    { id: 'neckerchief', label: 'Trainer Tie' },
    { id: 'headphones', label: 'Pro Headphones' },
    { id: 'pendant', label: 'Core Pendant' },
  ],
  back: [
    { id: 'none', label: 'No Pack' },
    { id: 'field_backpack', label: 'Field Backpack' },
    { id: 'compact_sling', label: 'Crossbody Sling' },
    { id: 'champion_pack', label: 'Hex Tech Pack' },
  ],
  wrist: [
    { id: 'none', label: 'No Wristgear' },
    { id: 'power_wristband', label: 'Sweatband' },
    { id: 'mega_bracelet', label: 'Keystone Band' },
    { id: 'dual_gauntlet', label: 'Tactical Bracers' },
  ],
};

export const OUTFIT_PRESETS = [
  {
    id: 'legends_crimson',
    name: 'Legends Crimson',
    tagline: 'Signature Arena Champion Look',
    badgeColor: '#EF4444',
    patch: {
      shirt: 'mockneck',
      shirtColor: 'obsidian',
      outerwear: 'open_jacket',
      outerwearColor: 'crimson',
      pants: 'cargo_pants',
      pantsColor: 'obsidian',
      shoes: 'cyber_hitops',
      shoesColor: 'crimson',
      accessories: {
        headwear: 'trainer_cap',
        eyewear: 'none',
        neck: 'pendant',
        back: 'field_backpack',
        wrist: 'mega_bracelet',
      },
    },
  },
  {
    id: 'azure_ace',
    name: 'Azure Tactician',
    tagline: 'Precision Cyber Trainer',
    badgeColor: '#20E6F0',
    patch: {
      shirt: 'hoodie',
      shirtColor: 'cyan',
      outerwear: 'field_vest',
      outerwearColor: 'obsidian',
      pants: 'sports_trousers',
      pantsColor: 'obsidian',
      shoes: 'sports_shoes',
      shoesColor: 'cyan',
      accessories: {
        headwear: 'sport_visor',
        eyewear: 'tactical_glasses',
        neck: 'headphones',
        back: 'champion_pack',
        wrist: 'dual_gauntlet',
      },
    },
  },
  {
    id: 'emerald_scout',
    name: 'Emerald Explorer',
    tagline: 'Field Research Outfit',
    badgeColor: '#34D399',
    patch: {
      shirt: 'casual_shirt',
      shirtColor: 'white',
      outerwear: 'windbreaker',
      outerwearColor: 'emerald',
      pants: 'shorts',
      pantsColor: 'amber',
      shoes: 'boots',
      shoesColor: 'amber',
      accessories: {
        headwear: 'explorer_hat',
        eyewear: 'none',
        neck: 'neckerchief',
        back: 'compact_sling',
        wrist: 'power_wristband',
      },
    },
  },
  {
    id: 'violet_prodigy',
    name: 'Violet Striker',
    tagline: 'Esports Pro Uniform',
    badgeColor: '#A78BFA',
    patch: {
      shirt: 'trainer_tunic',
      shirtColor: 'obsidian',
      outerwear: 'long_coat',
      outerwearColor: 'violet',
      pants: 'ace_bottoms',
      pantsColor: 'obsidian',
      shoes: 'cyber_hitops',
      shoesColor: 'violet',
      accessories: {
        headwear: 'none',
        eyewear: 'sport_sunglasses',
        neck: 'crimson_scarf',
        back: 'none',
        wrist: 'mega_bracelet',
      },
    },
  },
  {
    id: 'street_casual',
    name: 'Street Challenger',
    tagline: 'Relaxed Everyday Trainer',
    badgeColor: '#FBBF24',
    patch: {
      shirt: 'tshirt',
      shirtColor: 'amber',
      outerwear: 'bomber_jacket',
      outerwearColor: 'cobalt',
      pants: 'jeans',
      pantsColor: 'cobalt',
      shoes: 'sneakers',
      shoesColor: 'white',
      accessories: {
        headwear: 'knit_beanie',
        eyewear: 'round_glasses',
        neck: 'headphones',
        back: 'field_backpack',
        wrist: 'power_wristband',
      },
    },
  },
];

export const CUSTOMIZATION_CATEGORIES = [
  { id: 'hair', label: 'Hair' },
  { id: 'eyes', label: 'Eyes' },
  { id: 'face', label: 'Face' },
  { id: 'shirt', label: 'Shirts' },
  { id: 'outerwear', label: 'Jackets' },
  { id: 'pants', label: 'Pants' },
  { id: 'shoes', label: 'Shoes' },
  { id: 'accessories', label: 'Accessories' },
  { id: 'presets', label: 'Presets' },
];
