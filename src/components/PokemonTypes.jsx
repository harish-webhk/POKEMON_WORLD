import { TYPE_STYLES } from '../data/pokemonMeta.js';

export function TypeBadge({ type, multiplier = null, size = 'md' }) {
  const normalized = String(type || 'normal').toLowerCase();
  const style = TYPE_STYLES[normalized] || TYPE_STYLES.normal;
  const sizeClass =
    size === 'sm'
      ? 'px-2 py-0.5 text-[11px]'
      : 'px-2.5 py-1 text-xs';

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border font-semibold tracking-wide uppercase ${style.bg} ${style.text} ${style.border} ${sizeClass}`}
    >
      <span
        className="w-1.5 h-1.5 rounded-full shrink-0"
        style={{ backgroundColor: style.hex }}
      />
      <span>{style.label}</span>
      {multiplier !== null && (
        <span className="font-mono-num text-[10px] opacity-90 bg-black/30 px-1 rounded">
          {multiplier}×
        </span>
      )}
    </span>
  );
}

export default function PokemonTypes({
  primaryType,
  secondaryType,
  types,
  size = 'md',
  className = '',
}) {
  const list = Array.isArray(types) && types.length > 0
    ? types
    : [primaryType, secondaryType].filter(Boolean);

  return (
    <div className={`flex flex-wrap items-center gap-1.5 ${className}`}>
      {list.map((type) => (
        <TypeBadge key={type} type={type} size={size} />
      ))}
    </div>
  );
}
