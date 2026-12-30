import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import CatchGotchaModal from '../src/components/catch/CatchGotchaModal.jsx';
import { findExistingOwnedMatch } from '../src/utils/pokemonDuplicateGuard.js';

const ROOT = process.cwd();

describe('PokéCatch (/catch) Pokédex-Only Catch + Explicit Move to My Pokémon + Duplicate Guard', () => {
  const sampleCaught = {
    id: null,
    species_id: 248,
    pokemon_id: 248,
    name: 'tyranitar',
    display_name: 'Tyranitar',
    primary_type: 'rock',
    secondary_type: 'dark',
    cp: 2150,
    level: 44,
    gender: 'Male',
    weight_kg: 202.0,
    height_m: 2.0,
    caught_biome: 'Mount Ember',
    origin_key: 'catch:enc-tyranitar-1',
    source: 'caught',
    is_shiny: false,
    inMyPokemon: false,
  };

  it('strictly decouples /catch completion from My Pokémon in useCatchWorld.jsx and Migration 069', () => {
    const hookSrc = fs.readFileSync(path.join(ROOT, 'src/hooks/useCatchWorld.jsx'), 'utf8');
    const sql069 = fs.readFileSync(
      path.join(ROOT, 'supabase/migrations/069_pokecatch_pokedex_only_catch.sql'),
      'utf8'
    );

    expect(hookSrc).toContain('registerPokedexCatchOnly');
    expect(hookSrc).not.toContain('addCaughtPokemon(');
    expect(hookSrc).not.toContain('syncServerCaughtPokemon(');

    expect(sql069).toContain('CREATE OR REPLACE FUNCTION public.catch_attempt');
    expect(sql069).toContain('INSERT INTO public.catch_discoveries');
    expect(sql069).toContain("'pokedex_only', true");
    expect(sql069).not.toContain('INSERT INTO public.caught_pokemon');
  });

  it('renders Move to My Pokémon, transitions to ✓ In My Pokémon (disabled), and displays friendly duplicate notice', () => {
    const initialHtml = renderToStaticMarkup(
      React.createElement(CatchGotchaModal, {
        caughtRecord: sampleCaught,
        rewards: { totalXp: 240, coins: 120, candy: 3, isNewSpecies: true },
        movedToMyPokemon: false,
        squadFull: true,
      })
    );
    expect(initialHtml).toContain('data-testid="catch-move-to-my-pokemon-btn"');
    expect(initialHtml).toContain('Move to My Pokémon');
    expect(initialHtml).toContain('VIEW IN POKÉDEX');
    expect(initialHtml).toContain('CONTINUE EXPEDITION');
    expect(initialHtml).toContain('Squad Full (6/6)');
    expect(initialHtml).toContain('Send to Lab');
    expect(initialHtml).toContain('Pokédex only — click Move below');
    expect(initialHtml).toContain('pl-exchange-glow-surface');

    const movedHtml = renderToStaticMarkup(
      React.createElement(CatchGotchaModal, {
        caughtRecord: { ...sampleCaught, id: 'stored-1', inMyPokemon: true },
        rewards: { totalXp: 240, coins: 120, candy: 3, isNewSpecies: true },
        movedToMyPokemon: true,
        squadFull: true,
      })
    );
    expect(movedHtml).toContain('✓ In My Pokémon');
    expect(movedHtml).toContain('disabled=""');
    expect(movedHtml).toContain('Also saved in My Pokémon');

    const dupHtml = renderToStaticMarkup(
      React.createElement(CatchGotchaModal, {
        caughtRecord: sampleCaught,
        rewards: { totalXp: 240, coins: 120, candy: 3, isNewSpecies: false },
        duplicateNotice: {
          title: 'Not possible — already in My Pokémon',
          message: 'Tyranitar is already in your PokéBox / Active Squad.',
        },
      })
    );
    expect(dupHtml).toContain('data-testid="catch-duplicate-notice"');
    expect(dupHtml).toContain('Not possible — already in My Pokémon');
    expect(dupHtml).not.toContain('uq_caught_pokemon_user_origin_key');
  });

  it('blocks duplicate Move to My Pokémon checks by origin_key or already-owned species while allowing new species', () => {
    const ownedBox = [
      {
        id: 'box-1',
        species_id: 248,
        pokemon_id: 248,
        display_name: 'Tyranitar',
        is_shiny: false,
        in_squad: false,
        origin_key: 'catch:enc-old-1',
      },
    ];

    const dupBySpecies = findExistingOwnedMatch(ownedBox, sampleCaught, [], {
      checkSpeciesOwnership: true,
    });
    expect(dupBySpecies.duplicate).toBe(true);
    expect(dupBySpecies.reason).toBe('owned_species');

    // Shiny variant of an owned non-shiny species is allowed cleanly
    const shinyCatch = { ...sampleCaught, is_shiny: true, origin_key: 'catch:enc-shiny-248' };
    const shinyCheck = findExistingOwnedMatch(ownedBox, shinyCatch, [], {
      checkSpeciesOwnership: true,
    });
    expect(shinyCheck.duplicate).toBe(false);

    // Brand-new species is allowed cleanly (even when Squad is 6/6)
    const newCatch = {
      ...sampleCaught,
      species_id: 448,
      pokemon_id: 448,
      display_name: 'Lucario',
      origin_key: 'catch:enc-lucario-1',
    };
    const newCheck = findExistingOwnedMatch(ownedBox, newCatch, [], {
      checkSpeciesOwnership: true,
    });
    expect(newCheck.duplicate).toBe(false);
  });
});
