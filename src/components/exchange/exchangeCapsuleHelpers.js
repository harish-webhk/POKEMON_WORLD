/**
 * Shared PokéExchange Glass-Capsule Theme & Pointer-Tracking Glow Helpers
 * Matches the 12-column glass-capsule terminal video accents.
 */

import { TYPE_STYLES } from '../../data/pokemonMeta.js';

export const CAPSULE_BUBBLES = [
  { left: '16%', size: 5, delay: '0s', dur: '4.2s' },
  { left: '34%', size: 4, delay: '1.1s', dur: '5.0s' },
  { left: '58%', size: 6, delay: '0.6s', dur: '4.6s' },
  { left: '76%', size: 4, delay: '1.9s', dur: '5.3s' },
  { left: '86%', size: 5, delay: '2.7s', dur: '4.4s' },
];

const SPECIES_CAPSULE_ACCENTS = {
  // Video Column 1: GTS Teal
  eevee: { hex: '#14b8a6', rgb: '20, 184, 166', label: 'TEAL GTS' },
  // Video Column 2: Link Trade Violet
  haunter: { hex: '#8b5cf6', rgb: '139, 92, 246', label: 'VIOLET LINK' },
  gengar: { hex: '#8b5cf6', rgb: '139, 92, 246', label: 'VIOLET LINK' },
  // Video Column 3: Wonder Crimson/Amber
  machoke: { hex: '#f97316', rgb: '249, 115, 22', label: 'CRIMSON WONDER' },
  machamp: { hex: '#f97316', rgb: '249, 115, 22', label: 'CRIMSON WONDER' },
  // Video Column 4: Emerald Scyther -> Scizor
  scyther: { hex: '#10b981', rgb: '16, 185, 129', label: 'EMERALD EVO' },
  scizor: { hex: '#10b981', rgb: '16, 185, 129', label: 'EMERALD EVO' },
  // Video Column 5: Amethyst Kadabra -> Alakazam
  kadabra: { hex: '#a855f7', rgb: '168, 85, 247', label: 'AMETHYST EVO' },
  alakazam: { hex: '#a855f7', rgb: '168, 85, 247', label: 'AMETHYST EVO' },
  // Video Column 6: Steel/Slate Onix -> Steelix
  onix: { hex: '#94a3b8', rgb: '148, 163, 184', label: 'STEEL EVO' },
  steelix: { hex: '#94a3b8', rgb: '148, 163, 184', label: 'STEEL EVO' },
  // Video Column 7 & 8: Aqua Feebas -> Milotic & Seadra -> Kingdra
  feebas: { hex: '#06b6d4', rgb: '6, 182, 212', label: 'AQUA EVO' },
  milotic: { hex: '#06b6d4', rgb: '6, 182, 212', label: 'AQUA EVO' },
  seadra: { hex: '#0ea5e9', rgb: '14, 165, 233', label: 'OCEAN EVO' },
  kingdra: { hex: '#0ea5e9', rgb: '14, 165, 233', label: 'OCEAN EVO' },
  // Video Column 9: Volt Electabuzz -> Electivire
  electabuzz: { hex: '#facc15', rgb: '250, 204, 21', label: 'VOLT EVO' },
  electivire: { hex: '#facc15', rgb: '250, 204, 21', label: 'VOLT EVO' },
  // Video Column 10: Magenta Porygon -> Porygon2
  porygon: { hex: '#e879f9', rgb: '232, 121, 249', label: 'MAGENTA EVO' },
  porygon2: { hex: '#e879f9', rgb: '232, 121, 249', label: 'MAGENTA EVO' },
  'porygon-z': { hex: '#e879f9', rgb: '232, 121, 249', label: 'MAGENTA EVO' },
  // Video Column 11: Ocean Gyarados
  gyarados: { hex: '#0284c7', rgb: '2, 132, 199', label: 'OCEAN' },
  // Video Column 12: Flame Charizard
  charizard: { hex: '#ef4444', rgb: '239, 68, 68', label: 'FLAME' },
};

function hexToRgbTriplet(hex, fallback = '20, 184, 166') {
  const clean = String(hex || '').replace('#', '').trim();
  if (clean.length !== 6) return fallback;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if ([r, g, b].some((n) => Number.isNaN(n))) return fallback;
  return `${r}, ${g}, ${b}`;
}

export function getCapsuleAccent(snap, evoPreview = null) {
  if (snap?.is_shiny) {
    return { hex: '#facc15', rgb: '250, 204, 21', label: 'SHINY GOLD' };
  }
  const nameKey = String(snap?.name || snap?.display_name || '')
    .trim()
    .toLowerCase();
  if (SPECIES_CAPSULE_ACCENTS[nameKey]) {
    return SPECIES_CAPSULE_ACCENTS[nameKey];
  }
  if (evoPreview?.toName) {
    const evoKey = String(evoPreview.toName).trim().toLowerCase();
    if (SPECIES_CAPSULE_ACCENTS[evoKey]) {
      return SPECIES_CAPSULE_ACCENTS[evoKey];
    }
  }
  const typeStyle = TYPE_STYLES[snap?.primary_type] || TYPE_STYLES.water;
  const hex = typeStyle?.hex || '#14b8a6';
  return {
    hex,
    rgb: hexToRgbTriplet(hex, '20, 184, 166'),
    label: (typeStyle?.label || 'TEAL').toUpperCase(),
  };
}

export function handleGlowPointerMove(e) {
  const el = e.currentTarget;
  if (!el) return;
  const rect = el.getBoundingClientRect();
  el.style.setProperty('--glow-x', `${Math.round(e.clientX - rect.left)}px`);
  el.style.setProperty('--glow-y', `${Math.round(e.clientY - rect.top)}px`);
  el.style.setProperty('--glow-opacity', '1');
}

export function handleGlowPointerLeave(e) {
  const el = e.currentTarget;
  if (!el) return;
  el.style.setProperty('--glow-opacity', '0');
}
