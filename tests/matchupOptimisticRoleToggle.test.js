import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import TeamRoleConfigPanel from '../src/components/draft/TeamRoleConfigPanel.jsx';

const readSrc = (rel) => readFileSync(resolve(process.cwd(), rel), 'utf8');

describe('Matchup Setup (/matchup/*) — Instant Optimistic Role & Slot Toggles', () => {
  it('decouples role config sync from blocking actionLoading with sequence guards, echo filtering, and rollback snapshot', () => {
    const hookSrc = readSrc('src/hooks/useMatchSetup.js');
    expect(hookSrc).toContain('const saveRoleConfigOptimistic = useCallback(');
    expect(hookSrc).toContain('saveRoleConfig: saveRoleConfigOptimistic');
    expect(hookSrc).not.toContain('saveRoleConfig: (selectedRoles, teamSize = null) =>\n      runAction(');
    expect(hookSrc).toContain('roleMutationSeqRef');
    expect(hookSrc).toContain('isStaleConfigEcho');
    expect(hookSrc).toContain('lastConfirmedConfigRef');
    expect(hookSrc).toContain('revertedRoles');
  });

  it('uses 200ms debounced sync, never disables role cards or START DRAFT during toggles, and shows non-blocking rollback toast on failure', () => {
    const pageSrc = readSrc('src/pages/TrainerMatchupPage.jsx');
    expect(pageSrc).toContain('const ROLE_SYNC_DEBOUNCE_MS = 200;');
    expect(pageSrc).toContain('disabled={false}');
    expect(pageSrc).toContain('saving={false}');
    expect(pageSrc).not.toContain('SYNCING ROLES...');
    expect(pageSrc).not.toContain('setSavingRoles');
    expect(pageSrc).toContain('Could not sync room rules — reverted');
    expect(pageSrc).toContain('data-testid="matchup-role-sync-toast"');
    expect(pageSrc).toContain('z-[60]');
    expect(pageSrc).toContain('pl-dock-clearance');
  });

  it('renders TeamRoleConfigPanel cards with cursor glow, active:scale-[0.98], SFX click, and all 13 roles including Tank & IQ', () => {
    const html = renderToStaticMarkup(
      createElement(TeamRoleConfigPanel, {
        selectedRoles: ['hp', 'attack', 'defense', 'special_attack', 'speed', 'tank', 'iq'],
        playerCount: 2,
        onChangeRoles: () => {},
        readOnly: false,
        disabled: false,
        saving: false,
      })
    );

    expect(html).toContain('7 / 13 Active Roles');
    expect(html).toContain('Restore Defaults');
    expect(html).toContain('pl-exchange-glow-surface');
    expect(html).toContain('active:scale-[0.98]');
    expect(html).toContain('data-role-toggle="tank"');
    expect(html).toContain('data-role-toggle="iq"');
    expect(html).not.toContain('Syncing...');

    const panelSrc = readSrc('src/components/draft/TeamRoleConfigPanel.jsx');
    expect(panelSrc).toContain("playSfx('sfx-ui-select'");
    expect(panelSrc).toContain('handleGlowPointerMove');
    expect(panelSrc).toContain('handleGlowPointerLeave');
  });
});
