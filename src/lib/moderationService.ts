/**
 * Admin Moderation Actions & User Enforcement Helpers
 * Backed by migration 072 (`admin_take_moderation_action_rpc`,
 * `admin_get_report_message_context_rpc`, `acknowledge_moderation_notice_rpc`).
 */
import { isSupabaseConfigured, supabase } from '../services/supabaseClient.js';

export type ModerationActionType =
  | 'dismiss'
  | 'warn'
  | 'mute_chat'
  | 'unmute_chat'
  | 'suspend'
  | 'ban'
  | 'unban';

export interface ReportContextMessage {
  id: string;
  sender_id: string;
  receiver_id: string;
  message_type: string;
  body: string;
  created_at: string;
  is_reported_message: boolean;
  sender_handle: string;
}

export interface ModerationProfileLike {
  is_admin?: boolean | null;
  is_banned?: boolean | null;
  banned_until?: string | null;
  ban_reason?: string | null;
  chat_muted_until?: string | null;
  warning_count?: number | null;
  moderation_notice?: string | null;
}

export function isProfileCurrentlyBanned(
  profile: ModerationProfileLike | null | undefined,
  nowMs: number = Date.now()
): boolean {
  if (!profile || profile.is_admin) return false;
  if (profile.is_banned) return true;
  if (profile.banned_until) {
    const t = new Date(profile.banned_until).getTime();
    if (Number.isFinite(t) && t > nowMs) return true;
  }
  return false;
}

export function isProfileChatMuted(
  profile: ModerationProfileLike | null | undefined,
  nowMs: number = Date.now()
): boolean {
  if (!profile || profile.is_admin) return false;
  if (!profile.chat_muted_until) return false;
  const t = new Date(profile.chat_muted_until).getTime();
  return Number.isFinite(t) && t > nowMs;
}

export function formatModerationExpiry(iso: string | null | undefined): string {
  if (!iso) return 'Permanent';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Permanent';
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export async function takeAdminModerationAction({
  targetUserId,
  action,
  reason = '',
  durationHours = 24,
  reportId = null,
}: {
  targetUserId: string;
  action: ModerationActionType;
  reason?: string;
  durationHours?: number;
  reportId?: string | null;
}): Promise<{ ok: boolean; action_taken?: string; until?: string | null }> {
  if (!isSupabaseConfigured() || !supabase) {
    throw new Error('Supabase is not configured.');
  }
  const { data, error } = await supabase.rpc('admin_take_moderation_action_rpc', {
    p_target_user_id: targetUserId,
    p_action: action,
    p_reason: reason.trim(),
    p_duration_hours: durationHours,
    p_report_id: reportId,
  });
  if (error) {
    const msg = String(error.message || '');
    if (
      error.code === 'PGRST202' ||
      error.code === '42883' ||
      msg.toLowerCase().includes('could not find the function')
    ) {
      throw new Error(
        'Run supabase/migrations/072_admin_moderation_actions.sql in Supabase SQL Editor first to enable moderation actions.'
      );
    }
    throw new Error(msg || 'Failed to apply moderation action.');
  }
  return (data as any) || { ok: true };
}

export async function fetchReportMessageContext(
  reportId: string
): Promise<ReportContextMessage[]> {
  if (!isSupabaseConfigured() || !supabase) {
    throw new Error('Supabase is not configured.');
  }
  const { data, error } = await supabase.rpc('admin_get_report_message_context_rpc', {
    p_report_id: reportId,
  });
  if (error) {
    const msg = String(error.message || '');
    if (
      error.code === 'PGRST202' ||
      error.code === '42883' ||
      msg.toLowerCase().includes('could not find the function')
    ) {
      throw new Error(
        'Run supabase/migrations/072_admin_moderation_actions.sql in Supabase SQL Editor to inspect message context.'
      );
    }
    throw new Error(msg || 'Unable to load reported chat context.');
  }
  return Array.isArray((data as any)?.messages) ? (data as any).messages : [];
}

export async function acknowledgeModerationNotice(): Promise<boolean> {
  if (!isSupabaseConfigured() || !supabase) return true;
  const { error } = await supabase.rpc('acknowledge_moderation_notice_rpc');
  if (error) {
    throw new Error(error.message || 'Unable to acknowledge warning notice.');
  }
  return true;
}
