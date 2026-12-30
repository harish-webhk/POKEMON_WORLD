import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import DynamicTeamSizeSelector from '../src/components/draft/DynamicTeamSizeSelector.jsx';
import TeamRoleConfigPanel from '../src/components/draft/TeamRoleConfigPanel.jsx';
import { BATTLE_MECHANIC_ROLES } from '../src/utils/pokemonRoleRecommendations.js';

const ROOT = process.cwd();
const readSource = (relPath) => fs.readFileSync(path.join(ROOT, relPath), 'utf8');

describe('PokéDraft Auto-Synced Team Size (1:1 with Selected Roles)', () => {
  it('renders DynamicTeamSizeSelector as a read-only auto-set summary card with zero manual stepper or mismatch UI', () => {
    const html6 = renderToStaticMarkup(
      React.createElement(DynamicTeamSizeSelector, {
        activeRolesCount: 6,
        playerCount: 2,
      })
    );

    expect(html6).toContain('TEAM SIZE (AUTO-SET BY ROLES)');
    expect(html6).toContain('6 Pokémon / Player');
    expect(html6).toContain('6 Active Roles');
    expect(html6).toContain('12 Total Picks');
    expect(html6).toContain('6 Rounds');
    expect(html6).not.toContain('Decrease team size');
    expect(html6).not.toContain('Increase team size');
    expect(html6).not.toContain('type="number"');
    expect(html6).not.toContain('exceeds');
    expect(html6).not.toContain('Set to ');

    const html13 = renderToStaticMarkup(
      React.createElement(DynamicTeamSizeSelector, {
        activeRolesCount: 13,
        playerCount: 2,
      })
    );
    expect(html13).toContain('13 Pokémon / Player');
    expect(html13).toContain('13 Active Roles');
    expect(html13).toContain('26 Total Picks');
    expect(html13).toContain('13 Rounds');

    const html0 = renderToStaticMarkup(
      React.createElement(DynamicTeamSizeSelector, {
        activeRolesCount: 0,
        playerCount: 2,
      })
    );
    expect(html0).toContain('0 Pokémon / Player');
    expect(html0).toContain('Select at least 1 role above to start the draft.');
  });

  it('renders TeamRoleConfigPanel without mismatch banners or standby slots, and enforces the 1-role guardrail hint', () => {
    const sixRoles = BATTLE_MECHANIC_ROLES.slice(0, 6).map((r) => r.id);
    const htmlActive = renderToStaticMarkup(
      React.createElement(TeamRoleConfigPanel, {
        selectedRoles: sixRoles,
        playerCount: 2,
        onChangeRoles: () => {},
      })
    );

    expect(htmlActive).toContain('6 / 13 Active Roles');
    expect(htmlActive).toContain('MATCH ROLE SLOTS PREVIEW');
    expect(htmlActive).toContain('6 slots/player');
    expect(htmlActive).toContain('12 total picks');
    expect(htmlActive).toContain('6 rounds');
    expect(htmlActive).not.toContain('Reduce Team Size to');
    expect(htmlActive).not.toContain('standby');
    expect(htmlActive).not.toContain('Select at least 1 role above to start the draft.');

    const htmlEmpty = renderToStaticMarkup(
      React.createElement(TeamRoleConfigPanel, {
        selectedRoles: [],
        playerCount: 2,
        onChangeRoles: () => {},
      })
    );
    expect(htmlEmpty).toContain('0 / 13 Active Roles');
    expect(htmlEmpty).toContain('Select at least 1 role above to start the draft.');
  });

  it('derives teamSize directly from enabled roles in TrainerMatchupPage, LocalDraftSetupPanel, and CreateRoomPage', () => {
    const matchupSrc = readSource('src/pages/TrainerMatchupPage.jsx');
    expect(matchupSrc).toContain('const teamSize = enabledRoles.length;');
    expect(matchupSrc).not.toContain('teamSizeDraft');
    expect(matchupSrc).not.toContain('handleSelectTeamSize');
    expect(matchupSrc).toContain('min-h-dvh overflow-x-hidden');
    expect(matchupSrc).toContain('bg-[#0d1422]/70');
    expect(matchupSrc).toContain('Exit');
    expect(matchupSrc).toContain('PASSES · 1 TO 10');
    expect(matchupSrc).toContain('Filter Pool');
    expect(matchupSrc).toContain('START DRAFT');

    const localSrc = readSource('src/components/draft/LocalDraftSetupPanel.jsx');
    expect(localSrc).toContain('const teamSize = selectedRoles.length;');
    expect(localSrc).not.toContain('setTeamSize');

    const createRoomSrc = readSource('src/pages/CreateRoomPage.jsx');
    expect(createRoomSrc).toContain("const effectiveTeamSize = form.gameMode === 'draft' ? form.selectedRoles.length : form.teamSize;");
  });
});
