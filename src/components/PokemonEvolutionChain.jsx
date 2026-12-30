import { ArrowRight, GitBranch } from 'lucide-react';
import { formatDexNumber } from '../data/pokemonMeta.js';
import PokemonImage from './PokemonImage.jsx';

function formatSlugLabel(raw) {
  if (!raw) return '';
  return String(raw)
    .replace(/-/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export function formatEvolutionCondition(detailsList = []) {
  if (!Array.isArray(detailsList) || detailsList.length === 0) return null;
  const d = detailsList[0] || {};
  const parts = [];

  if (d.min_level) {
    parts.push(`Level ${d.min_level}`);
  } else if (d.item) {
    parts.push(`Use ${formatSlugLabel(d.item)}`);
  } else if (d.trigger === 'trade') {
    parts.push(d.held_item ? `Trade (${formatSlugLabel(d.held_item)})` : 'Trade');
  } else if (d.min_happiness) {
    parts.push('Friendship');
  } else if (d.known_move) {
    parts.push(`Knows ${formatSlugLabel(d.known_move)}`);
  } else if (d.location) {
    parts.push(`At ${formatSlugLabel(d.location)}`);
  } else if (d.held_item) {
    parts.push(`Hold ${formatSlugLabel(d.held_item)}`);
  } else if (d.trigger && d.trigger !== 'level-up') {
    parts.push(formatSlugLabel(d.trigger));
  } else {
    parts.push('Level Up');
  }

  if (d.time_of_day) {
    parts.push(formatSlugLabel(d.time_of_day));
  }
  return parts.join(' · ');
}

function getSpeciesArtworkUrl(speciesId) {
  const num = Number(speciesId);
  if (!Number.isInteger(num) || num <= 0) return null;
  return `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${num}.png`;
}

function getSpeciesSpriteUrl(speciesId) {
  const num = Number(speciesId);
  if (!Number.isInteger(num) || num <= 0) return null;
  return `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${num}.png`;
}

/**
 * Extracts linear or branching stages from `pokemon_species.evolution_chain` JSONB
 * while seamlessly falling back to `previous_evolution` / `next_evolutions` if needed.
 */
function buildEvolutionTree(species = {}, currentDisplayName = '') {
  const chain = species?.evolution_chain;
  if (chain && chain.species_id) {
    return chain;
  }

  const currentId = Number(species?.id);
  const currentName = species?.display_name || currentDisplayName || 'Pokémon';
  const nextList = Array.isArray(species?.next_evolutions) ? species.next_evolutions : [];
  const nextNodes = nextList.map((n) => ({
    species_id: n.id,
    display_name: n.display_name || n.name,
    evolution_details: n.details || [],
    evolves_to: [],
  }));

  if (species?.previous_evolution?.id) {
    return {
      species_id: species.previous_evolution.id,
      display_name: species.previous_evolution.display_name || species.previous_evolution.name,
      evolution_details: [],
      evolves_to: [
        {
          species_id: currentId,
          display_name: currentName,
          evolution_details: [],
          evolves_to: nextNodes,
        },
      ],
    };
  }

  if (currentId > 0) {
    return {
      species_id: currentId,
      display_name: currentName,
      evolution_details: [],
      evolves_to: nextNodes,
    };
  }

  return null;
}

function EvolutionStageCard({ node, currentSpeciesId, onSelect }) {
  const speciesId = Number(node.species_id);
  const isCurrent = speciesId === Number(currentSpeciesId);
  const label = node.display_name || formatSlugLabel(node.species_name) || `#${speciesId}`;

  return (
    <button
      type="button"
      onClick={() => !isCurrent && onSelect?.(speciesId)}
      disabled={isCurrent}
      className={`group flex flex-col items-center justify-center rounded-xl border p-2.5 min-w-[96px] sm:min-w-[106px] transition-all text-center ${
        isCurrent
          ? 'bg-emerald-500/15 border-emerald-400/70 ring-1 ring-emerald-400/40 shadow-[0_0_20px_rgba(16,185,129,0.2)] cursor-default'
          : 'bg-[#080D18]/90 border-slate-700/75 hover:border-[#20E6F0]/70 hover:bg-slate-900/90 hover:-translate-y-0.5 cursor-pointer'
      }`}
    >
      <div className="w-14 h-14 flex items-center justify-center">
        <PokemonImage
          officialArtworkUrl={getSpeciesArtworkUrl(speciesId)}
          frontSpriteUrl={getSpeciesSpriteUrl(speciesId)}
          alt={label}
          className="w-14 h-14 object-contain transition-transform duration-200 group-hover:scale-105"
        />
      </div>
      <div className="mt-1 font-mono-num text-[10px] font-bold text-slate-400">
        {formatDexNumber(speciesId)}
      </div>
      <div
        className={`text-xs font-extrabold leading-tight truncate max-w-[104px] ${
          isCurrent ? 'text-emerald-200' : 'text-slate-100 group-hover:text-cyan-200'
        }`}
      >
        {label}
      </div>
    </button>
  );
}

function renderChainBranch(node, currentSpeciesId, onSelect) {
  const children = Array.isArray(node?.evolves_to) ? node.evolves_to : [];

  if (children.length === 0) {
    return (
      <EvolutionStageCard
        key={node.species_id}
        node={node}
        currentSpeciesId={currentSpeciesId}
        onSelect={onSelect}
      />
    );
  }

  return (
    <div key={node.species_id} className="flex flex-wrap sm:flex-nowrap items-center justify-center gap-2.5">
      <EvolutionStageCard
        node={node}
        currentSpeciesId={currentSpeciesId}
        onSelect={onSelect}
      />
      <div
        className={
          children.length > 1
            ? 'flex flex-col gap-2.5 border-l border-slate-700/70 pl-2.5'
            : 'flex items-center'
        }
      >
        {children.map((child) => {
          const cond = formatEvolutionCondition(child.evolution_details);
          return (
            <div key={child.species_id} className="flex items-center gap-2">
              <div className="flex flex-col items-center text-center min-w-[54px] max-w-[92px]">
                <ArrowRight className="w-3.5 h-3.5 text-[#20E6F0]" />
                {cond && (
                  <span className="mt-0.5 text-[10px] font-semibold text-slate-300 leading-tight">
                    {cond}
                  </span>
                )}
              </div>
              {renderChainBranch(child, currentSpeciesId, onSelect)}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function PokemonEvolutionChain({
  species = {},
  currentDisplayName = '',
  onSelectPokemon,
}) {
  const root = buildEvolutionTree(species, currentDisplayName);
  const hasEvolutions = Boolean(root && Array.isArray(root.evolves_to) && root.evolves_to.length > 0);
  const currentSpeciesId = species?.id;

  if (!root || !hasEvolutions) {
    return (
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row items-center gap-3 rounded-xl bg-[#080D18]/90 border border-slate-800 p-4">
          {root && (
            <EvolutionStageCard
              node={root}
              currentSpeciesId={currentSpeciesId}
              onSelect={onSelectPokemon}
            />
          )}
          <div className="text-xs text-slate-400 text-center sm:text-left space-y-1">
            <div className="font-bold text-slate-200">No Evolution Chain</div>
            <p className="leading-relaxed">
              This Pokémon does not evolve from or into any other species.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {root.evolves_to.length > 2 && (
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-cyan-500/10 border border-cyan-400/30 text-[10px] font-bold text-cyan-200">
          <GitBranch className="w-3 h-3" />
          Branching Evolution Family ({root.evolves_to.length} paths)
        </div>
      )}
      <div className="overflow-x-auto pb-1">
        <div className="inline-flex min-w-full items-center justify-center py-1">
          {renderChainBranch(root, currentSpeciesId, onSelectPokemon)}
        </div>
      </div>
    </div>
  );
}
