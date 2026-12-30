import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  BOSS_SQUAD_PRESETS,
  caughtToArena2DSlot,
  caughtToGauntletEntry,
  deriveBattleStatsFromCaught,
  getTypeEffectivenessMultiplier,
  simulateSquadVsSquadMatch,
} from '../src/squad/squadBattleEngine.js';
import { AuthProvider } from '../src/hooks/useAuth.jsx';
import { ProgressionProvider } from '../src/hooks/useProgression.jsx';
import PublicActiveSquadCard from '../src/components/squad/PublicActiveSquadCard.jsx';
import SquadVsSquadModal from '../src/components/squad/SquadVsSquadModal.jsx';
import SquadStoragePage from '../src/pages/SquadStoragePage.jsx';
import GymGauntletPage from '../src/pages/GymGauntletPage.jsx';
import PokemonArena2DPage from '../src/pages/PokemonArena2DPage.jsx';

const SAMPLE_CAUGHT_SQUAD = [
  {
    id: 'c-1',
    pokemon_id: 150,
    species_id: 150,
    name: 'mewtwo',
    display_name: 'Mewtwo',
    nickname: 'PsyKing',
    primary_type: 'psychic',
    secondary_type: null,
    cp: 3580,
    level: 70,
    is_shiny: false,
    artwork_url: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/150.png',
  },
  {
    id: 'c-2',
    pokemon_id: 384,
    species_id: 384,
    name: 'rayquaza',
    display_name: 'Rayquaza',
    nickname: null,
    primary_type: 'dragon',
    secondary_type: 'flying',
    cp: 3840,
    level: 75,
    is_shiny: true,
    artwork_url: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/shiny/384.png',
  },
  {
    id: 'c-3',
    pokemon_id: 445,
    species_id: 445,
    name: 'garchomp',
    display_name: 'Garchomp',
    nickname: 'Chomp',
    primary_type: 'dragon',
    secondary_type: 'ground',
    cp: 3210,
    level: 68,
    is_shiny: false,
    artwork_url: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/445.png',
  },
];

describe('Active Squad Gameplay — Converters & CP Scaling', () => {
  it('scales combat stats realistically from CP, level, and shiny boost', () => {
    const low = deriveBattleStatsFromCaught({ cp: 400, level: 12, is_shiny: false });
    const high = deriveBattleStatsFromCaught({ cp: 3600, level: 75, is_shiny: true });
    expect(high.base_stat_total).toBeGreaterThan(low.base_stat_total);
    expect(high.hp).toBeGreaterThan(low.hp);
  });

  it('converts caught Pokémon to Arena 2D/3D slot preserving nickname, shiny artwork, and 4 valid moves', () => {
    const slot = caughtToArena2DSlot(SAMPLE_CAUGHT_SQUAD[0]);
    expect(slot.pokemon_id).toBe(150);
    expect(slot.pokemon.display_name).toContain('PsyKing');
    expect(slot.pokemon.caught_meta.cp).toBe(3580);
    expect(slot.customMoves).toHaveLength(4);

    const shinySlot = caughtToArena2DSlot(SAMPLE_CAUGHT_SQUAD[1]);
    expect(shinySlot.pokemon.display_name).toContain('★');
    expect(shinySlot.pokemon.caught_meta.isShiny).toBe(true);
  });

  it('converts caught Pokémon to Gym Gauntlet entry cleanly', () => {
    const entry = caughtToGauntletEntry(SAMPLE_CAUGHT_SQUAD[2]);
    expect(entry.pokemon_id).toBe(445);
    expect(entry.pokemon.primary_type).toBe('dragon');
    expect(entry.pokemon.secondary_type).toBe('ground');
  });
});

describe('Squad vs. Squad Challenge Battle Engine', () => {
  it('computes dual-type effectiveness accurately', () => {
    expect(getTypeEffectivenessMultiplier('ice', 'dragon', 'ground')).toBe(4);
    expect(getTypeEffectivenessMultiplier('electric', 'ground', null)).toBe(0);
    expect(getTypeEffectivenessMultiplier('water', 'fire', 'rock')).toBe(4);
  });

  it('defines 5 ascending Champion Boss 6-Pokémon presets', () => {
    expect(BOSS_SQUAD_PRESETS).toHaveLength(5);
    for (let i = 0; i < BOSS_SQUAD_PRESETS.length; i += 1) {
      expect(BOSS_SQUAD_PRESETS[i].squad).toHaveLength(6);
      if (i > 0) {
        expect(BOSS_SQUAD_PRESETS[i].squadPower).toBeGreaterThan(
          BOSS_SQUAD_PRESETS[i - 1].squadPower
        );
      }
    }
  });

  it('simulates a full deterministic Squad vs. Squad match with turn log and rewards', () => {
    const boss = BOSS_SQUAD_PRESETS[0];
    const sim = simulateSquadVsSquadMatch(SAMPLE_CAUGHT_SQUAD, boss.squad, {
      opponentName: boss.name,
      opponentKey: boss.key,
      opponentType: 'boss',
      rewardCoins: boss.rewardCoins,
      rewardXp: boss.rewardXp,
      seed: 'fixed-test-seed-1',
    });

    expect(sim.turns.length).toBeGreaterThan(0);
    expect(['player', 'opponent']).toContain(sim.winner);
    expect(sim.coinsEarned).toBeGreaterThan(0);
    expect(sim.xpEarned).toBeGreaterThan(0);
    expect(sim.playerSquadPower).toBe(3580 + 3840 + 3210);
    expect(sim.opponentSquadPower).toBe(boss.squadPower);
  });
});

describe('Active Squad Showcase & Integration SSR Rendering', () => {
  it('renders PublicActiveSquadCard with Squad Power and Challenge Squad button for rival profiles', () => {
    const html = renderToStaticMarkup(
      React.createElement(PublicActiveSquadCard, {
        squad: SAMPLE_CAUGHT_SQUAD,
        squadPower: 10630,
        ownerName: 'Cynthia',
        isOwnProfile: false,
        onChallengeSquad: () => {},
      })
    );
    expect(html).toContain('Cynthia’s Active Squad');
    expect(html).toContain('10,630');
    expect(html).toContain('Challenge Squad');
    expect(html).toContain('PsyKing');
  });

  it('renders SquadVsSquadModal open state with Boss Squads cleanly', () => {
    const html = renderToStaticMarkup(
      React.createElement(
        AuthProvider,
        null,
        React.createElement(
          ProgressionProvider,
          null,
          React.createElement(SquadVsSquadModal, {
            open: true,
            onClose: () => {},
          })
        )
      )
    );
    expect(html).toContain('Squad vs. Squad Challenge Arena');
    expect(html).toContain('Champion Cynthia');
    expect(html).toContain('Apex Legend Red');
  });

  it('renders 1-click Active Squad deployment controls on Squad, Arena 2D, and Gym Gauntlet', () => {
    const squadHtml = renderToStaticMarkup(
      React.createElement(
        AuthProvider,
        null,
        React.createElement(
          ProgressionProvider,
          null,
          React.createElement(SquadStoragePage, { onNavigate: () => {} })
        )
      )
    );
    expect(squadHtml).toContain('Squad vs. Squad Battle');
    expect(squadHtml).toContain('Deploy to Arena 3D');

    const arenaHtml = renderToStaticMarkup(
      React.createElement(
        AuthProvider,
        null,
        React.createElement(
          ProgressionProvider,
          null,
          React.createElement(PokemonArena2DPage, { onNavigate: () => {} })
        )
      )
    );
    expect(arenaHtml).toContain('Deploy My Active Squad');

    const gauntletHtml = renderToStaticMarkup(
      React.createElement(
        AuthProvider,
        null,
        React.createElement(
          ProgressionProvider,
          null,
          React.createElement(GymGauntletPage, { onNavigate: () => {} })
        )
      )
    );
    expect(gauntletHtml).toContain('Deploy My Active Squad');
  });
});

describe('Migration 046 SQL integrity', () => {
  it('uses valid PostgreSQL REVOKE ... FROM PUBLIC syntax and defines public Active Squad RPCs', () => {
    const sqlPath = path.resolve(
      process.cwd(),
      'supabase/migrations/046_public_active_squad_and_challenges.sql'
    );
    const sql = fs.readFileSync(sqlPath, 'utf8');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.squad_battle_challenges');
    expect(sql).toContain('public.get_public_trainer_active_squad');
    expect(sql).toContain('public.get_community_featured_squads');
    expect(sql).toContain('public.player_profiles');
    expect(sql).toContain('tp.trainer_id = sa.user_id');
    expect(sql).not.toContain('public.profiles');
    expect(sql).toContain('FROM PUBLIC');
    expect(sql).not.toMatch(/REVOKE\s+ALL\s+ON\s+FUNCTION[^\n;]+TO\s+PUBLIC/i);
  });
});
