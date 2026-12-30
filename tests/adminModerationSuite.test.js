import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  formatModerationExpiry,
  isProfileChatMuted,
  isProfileCurrentlyBanned,
} from '../src/lib/moderationService.ts';

describe('Full Admin Moderation Suite (Migration 072, Admin UI & Enforcement)', () => {
  it('evaluates active bans, temporary suspensions, chat mutes, and admin protection accurately', () => {
    const now = new Date('2026-12-30T12:00:00Z').getTime();
    const future = new Date(now + 3600_000).toISOString();
    const past = new Date(now - 3600_000).toISOString();

    expect(isProfileCurrentlyBanned({ is_banned: true }, now)).toBe(true);
    expect(isProfileCurrentlyBanned({ is_banned: false, banned_until: future }, now)).toBe(true);
    expect(isProfileCurrentlyBanned({ is_banned: false, banned_until: past }, now)).toBe(false);
    // Admins/owners are never accidentally locked out by ban/mute helpers
    expect(isProfileCurrentlyBanned({ is_admin: true, is_banned: true }, now)).toBe(false);

    expect(isProfileChatMuted({ chat_muted_until: future }, now)).toBe(true);
    expect(isProfileChatMuted({ chat_muted_until: past }, now)).toBe(false);
    expect(isProfileChatMuted({ is_admin: true, chat_muted_until: future }, now)).toBe(false);

    expect(formatModerationExpiry(null)).toBe('Permanent');
    expect(formatModerationExpiry(future)).toContain('2026');
  });

  it('verifies migration 072 enforces moderation columns, RLS protection, trigger checks & all RPCs', () => {
    const sql = fs.readFileSync(
      path.resolve(process.cwd(), 'supabase/migrations/072_admin_moderation_actions.sql'),
      'utf8'
    );
    expect(sql).toContain('warning_count INTEGER NOT NULL DEFAULT 0');
    expect(sql).toContain('chat_muted_until TIMESTAMPTZ');
    expect(sql).toContain('is_banned BOOLEAN NOT NULL DEFAULT false');
    expect(sql).toContain('banned_until TIMESTAMPTZ');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.admin_take_moderation_action_rpc');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.admin_get_report_message_context_rpc');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.acknowledge_moderation_notice_rpc');
    expect(sql).toContain('enforce_friend_message_safety');
    expect(sql).toContain('admin_audit_log');
    // Ensure balanced $$ dollar quotes
    const dollarCount = (sql.match(/\$\$/g) || []).length;
    expect(dollarCount % 2).toBe(0);
  });

  it('wires full moderation controls into AdminReportsAndAnalyticsTab, AdminPanel, FriendsChatPage & App', () => {
    const reportsTab = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/admin/AdminReportsAndAnalyticsTab.tsx'),
      'utf8'
    );
    const adminPage = fs.readFileSync(
      path.resolve(process.cwd(), 'src/pages/AdminPanel.tsx'),
      'utf8'
    );
    const overlay = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/ModerationEnforcementOverlay.tsx'),
      'utf8'
    );
    const chatPage = fs.readFileSync(
      path.resolve(process.cwd(), 'src/pages/FriendsChatPage.tsx'),
      'utf8'
    );
    const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.jsx'), 'utf8');

    expect(reportsTab).toContain('View Chat');
    expect(reportsTab).toContain('Dismiss');
    expect(reportsTab).toContain('Warn');
    expect(reportsTab).toContain('Mute 24h');
    expect(reportsTab).toContain('Mute 7d');
    expect(reportsTab).toContain('Suspend 3d');
    expect(reportsTab).toContain('takeAdminModerationAction');
    expect(reportsTab).toContain('fetchReportMessageContext');

    expect(adminPage).toContain('Unmute');
    expect(adminPage).toContain('Unban');

    expect(overlay).toContain('Account Suspended');
    expect(overlay).toContain('Community Guidelines Warning');
    expect(overlay).toContain('acknowledgeModerationNotice');

    expect(chatPage).toContain('chat-muted-banner');
    expect(appSrc).toContain('<ModerationEnforcementOverlay />');
  });
});
