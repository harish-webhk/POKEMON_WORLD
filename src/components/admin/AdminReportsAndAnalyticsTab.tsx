import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  BarChart3,
  Bug,
  CheckCircle2,
  Eye,
  Flag,
  Loader2,
  MessageSquare,
  RefreshCw,
  ShieldAlert,
  VolumeX,
  X,
} from 'lucide-react';
import { isSupabaseConfigured, supabase } from '../../services/supabaseClient.js';
import {
  fetchReportMessageContext,
  takeAdminModerationAction,
  type ModerationActionType,
  type ReportContextMessage,
} from '../../lib/moderationService.ts';

export type AdminReportsSubTab = 'feedback' | 'user_reports' | 'analytics';

interface FeedbackRow {
  id: string;
  user_id: string | null;
  category: string;
  route_path: string;
  description: string;
  created_at: string;
}

interface UserReportRow {
  id: string;
  reporter_id: string;
  reported_user_id: string;
  message_id: string | null;
  reason: string;
  details: string | null;
  status?: 'open' | 'resolved' | 'dismissed' | null;
  action_taken?: string | null;
  admin_notes?: string | null;
  resolved_at?: string | null;
  created_at: string;
}

interface ModeAnalyticsRow {
  event_name: string;
  mode_id: string;
  utc_day: string;
}

interface ProfileMini {
  id: string;
  username: string | null;
  display_name: string | null;
  email: string | null;
}

interface PendingActionModalState {
  report: UserReportRow;
  targetHandle: string;
  action: ModerationActionType;
  durationHours: number;
  title: string;
  defaultReason: string;
}

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return String(iso);
  }
}

function formatProfileLabel(
  userId: string | null,
  profilesById: Record<string, ProfileMini>
): string {
  if (!userId) return 'Guest Trainer';
  const p = profilesById[userId];
  if (p?.username) return `@${p.username}`;
  if (p?.display_name) return p.display_name;
  if (p?.email) return p.email;
  return `${userId.slice(0, 8)}…`;
}

function isMissingTableError(err: any): boolean {
  const code = String(err?.code || '');
  const msg = String(err?.message || err || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('does not exist') ||
    msg.includes('could not find the table') ||
    msg.includes('schema cache')
  );
}

const FEEDBACK_FILTER_CATS = [
  'All',
  'Bug',
  'Balance',
  'Feature Idea',
  'Account/Data Request',
] as const;

export default function AdminReportsAndAnalyticsTab({
  subTab,
  onCountsChange,
  onNotify,
  onModerationApplied,
}: {
  subTab: AdminReportsSubTab;
  onCountsChange?: (counts: {
    feedback: number;
    userReports: number;
    analyticsEvents: number;
  }) => void;
  onNotify?: (type: 'success' | 'error', text: string) => void;
  onModerationApplied?: () => void;
}) {
  const [loading, setLoading] = useState(false);
  const [migrationMissing, setMigrationMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedbackRows, setFeedbackRows] = useState<FeedbackRow[]>([]);
  const [userReportRows, setUserReportRows] = useState<UserReportRow[]>([]);
  const [analyticsRows, setAnalyticsRows] = useState<ModeAnalyticsRow[]>([]);
  const [profilesById, setProfilesById] = useState<Record<string, ProfileMini>>({});
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [reportStatusFilter, setReportStatusFilter] = useState<'open' | 'resolved' | 'all'>('open');

  // Message context viewer modal state
  const [contextModal, setContextModal] = useState<{
    report: UserReportRow;
    loading: boolean;
    error: string | null;
    messages: ReportContextMessage[];
  } | null>(null);

  // Moderation confirmation modal state
  const [actionModal, setActionModal] = useState<PendingActionModalState | null>(null);
  const [actionReasonInput, setActionReasonInput] = useState('');
  const [actionBusy, setActionBusy] = useState(false);

  const loadAll = useCallback(async () => {
    if (!isSupabaseConfigured() || !supabase) {
      setError('Supabase is not configured in this environment.');
      return;
    }

    setLoading(true);
    setError(null);
    setMigrationMissing(false);

    try {
      const [fbRes, repRes, anaRes] = await Promise.all([
        supabase
          .from('feedback_submissions')
          .select('id, user_id, category, route_path, description, created_at')
          .order('created_at', { ascending: false })
          .limit(100),
        supabase
          .from('user_reports')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(100),
        supabase
          .from('mode_analytics')
          .select('event_name, mode_id, utc_day')
          .order('created_at', { ascending: false })
          .limit(1000),
      ]);

      const anyMissing =
        (fbRes.error && isMissingTableError(fbRes.error)) ||
        (repRes.error && isMissingTableError(repRes.error)) ||
        (anaRes.error && isMissingTableError(anaRes.error));

      if (anyMissing) {
        setMigrationMissing(true);
      } else if (fbRes.error || repRes.error || anaRes.error) {
        const firstErr = fbRes.error || repRes.error || anaRes.error;
        setError(firstErr?.message || 'Unable to load admin reports.');
      }

      const nextFb = Array.isArray(fbRes.data) ? (fbRes.data as FeedbackRow[]) : [];
      const nextRep = Array.isArray(repRes.data) ? (repRes.data as UserReportRow[]) : [];
      const nextAna = Array.isArray(anaRes.data) ? (anaRes.data as ModeAnalyticsRow[]) : [];

      setFeedbackRows(nextFb);
      setUserReportRows(nextRep);
      setAnalyticsRows(nextAna);

      const openCount = nextRep.filter((r) => (r.status || 'open') === 'open').length;
      onCountsChange?.({
        feedback: nextFb.length,
        userReports: openCount,
        analyticsEvents: nextAna.length,
      });

      const idSet = new Set<string>();
      nextFb.forEach((r) => r.user_id && idSet.add(r.user_id));
      nextRep.forEach((r) => {
        if (r.reporter_id) idSet.add(r.reporter_id);
        if (r.reported_user_id) idSet.add(r.reported_user_id);
      });

      const userIds = Array.from(idSet);
      if (userIds.length > 0) {
        const { data: profs } = await supabase
          .from('player_profiles')
          .select('id, username, display_name, email')
          .in('id', userIds);
        if (Array.isArray(profs)) {
          const map: Record<string, ProfileMini> = {};
          for (const p of profs as ProfileMini[]) {
            map[p.id] = p;
          }
          setProfilesById(map);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load reports.');
    } finally {
      setLoading(false);
    }
  }, [onCountsChange]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleInspectMessages = async (report: UserReportRow) => {
    setContextModal({ report, loading: true, error: null, messages: [] });
    try {
      const msgs = await fetchReportMessageContext(report.id);
      setContextModal({ report, loading: false, error: null, messages: msgs });
    } catch (err) {
      setContextModal({
        report,
        loading: false,
        error: err instanceof Error ? err.message : 'Unable to inspect chat messages.',
        messages: [],
      });
    }
  };

  const openActionDialog = (
    report: UserReportRow,
    action: ModerationActionType,
    durationHours: number,
    title: string,
    defaultReason: string
  ) => {
    const targetHandle = formatProfileLabel(report.reported_user_id, profilesById);
    setActionReasonInput(defaultReason);
    setActionModal({
      report,
      targetHandle,
      action,
      durationHours,
      title,
      defaultReason,
    });
  };

  const handleConfirmAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actionModal || actionBusy) return;
    setActionBusy(true);
    try {
      const res = await takeAdminModerationAction({
        targetUserId: actionModal.report.reported_user_id,
        action: actionModal.action,
        reason: actionReasonInput,
        durationHours: actionModal.durationHours,
        reportId: actionModal.report.id,
      });
      onNotify?.(
        'success',
        `${actionModal.title} applied (${res.action_taken || actionModal.action}).`
      );
      setActionModal(null);
      await loadAll();
      onModerationApplied?.();
    } catch (err) {
      onNotify?.(
        'error',
        err instanceof Error ? err.message : 'Failed to apply moderation action.'
      );
    } finally {
      setActionBusy(false);
    }
  };

  const filteredFeedback = useMemo(() => {
    if (categoryFilter === 'All') return feedbackRows;
    return feedbackRows.filter((r) => r.category === categoryFilter);
  }, [feedbackRows, categoryFilter]);

  const filteredUserReports = useMemo(() => {
    return userReportRows.filter((r) => {
      const st = r.status || 'open';
      if (reportStatusFilter === 'open') return st === 'open';
      if (reportStatusFilter === 'resolved') return st !== 'open';
      return true;
    });
  }, [userReportRows, reportStatusFilter]);

  const aggregatedModes = useMemo(() => {
    const byMode: Record<
      string,
      {
        modeId: string;
        total: number;
        opened: number;
        packs: number;
        catches: number;
        battles: number;
      }
    > = {};
    for (const row of analyticsRows) {
      const m = row.mode_id || 'unknown';
      if (!byMode[m]) {
        byMode[m] = { modeId: m, total: 0, opened: 0, packs: 0, catches: 0, battles: 0 };
      }
      byMode[m].total += 1;
      if (row.event_name === 'mode_opened') byMode[m].opened += 1;
      else if (row.event_name === 'pack_opened') byMode[m].packs += 1;
      else if (row.event_name === 'catch_completed') byMode[m].catches += 1;
      else if (row.event_name === 'battle_finished') byMode[m].battles += 1;
    }
    return Object.values(byMode).sort((a, b) => b.total - a.total);
  }, [analyticsRows]);

  const maxModeTotal = Math.max(1, aggregatedModes[0]?.total || 1);

  return (
    <section
      data-testid={`admin-panel-${subTab}`}
      className="rounded-2xl bg-[#0d1422]/65 backdrop-blur-xl border border-white/15 shadow-[0_16px_52px_rgba(0,0,0,0.55)] overflow-hidden"
    >
      {/* Header */}
      <div className="px-5 sm:px-6 py-4 border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          {subTab === 'feedback' ? (
            <Bug className="w-5 h-5 text-cyan-300 shrink-0" />
          ) : subTab === 'user_reports' ? (
            <Flag className="w-5 h-5 text-rose-300 shrink-0" />
          ) : (
            <BarChart3 className="w-5 h-5 text-amber-300 shrink-0" />
          )}
          <div>
            <h2 className="font-display text-sm sm:text-base font-black uppercase tracking-wider text-white">
              {subTab === 'feedback'
                ? 'BUG REPORTS & PLAYER FEEDBACK'
                : subTab === 'user_reports'
                  ? 'FRIENDS CHAT & USER MODERATION QUEUE'
                  : 'MODE ANALYTICS (ANONYMOUS)'}
            </h2>
            <p className="text-xs text-slate-300 mt-0.5">
              {subTab === 'feedback'
                ? 'Live submissions from the Report Bug / Feedback modal (public.feedback_submissions).'
                : subTab === 'user_reports'
                  ? 'Inspect chat context, dismiss false reports, warn, mute, or suspend accounts.'
                  : 'Privacy-first aggregated mode activity across Pokémon Legends (zero PII).'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void loadAll()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 px-3.5 py-2 text-xs font-bold text-slate-100 cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-cyan-300 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {migrationMissing && (
        <div className="mx-5 sm:mx-6 mt-4 rounded-xl bg-amber-500/15 border border-amber-400/50 p-4 flex items-start gap-3 text-xs text-amber-100">
          <AlertTriangle className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <div className="font-black uppercase tracking-wider text-amber-200">
              Migrations 071 &amp; 072 Required
            </div>
            <p className="text-amber-100/90 leading-relaxed">
              Run <code className="text-cyan-200">071_launch_security_rls_and_safety.sql</code> and{' '}
              <code className="text-cyan-200">072_admin_moderation_actions.sql</code> in Supabase SQL Editor.
            </p>
          </div>
        </div>
      )}

      {error && (
        <div className="mx-5 sm:mx-6 mt-4 rounded-xl bg-rose-950/60 border border-rose-500/45 px-4 py-2.5 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* SUBTAB 1: FEEDBACK & BUG REPORTS */}
      {subTab === 'feedback' && (
        <div className="p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {FEEDBACK_FILTER_CATS.map((cat) => {
              const active = categoryFilter === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`px-3 py-1.5 rounded-full border text-xs font-bold transition-colors cursor-pointer ${
                    active
                      ? 'bg-cyan-400/20 border-cyan-300 text-cyan-100'
                      : 'bg-slate-950/65 border-white/15 text-slate-300 hover:border-white/30'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>

          {loading && feedbackRows.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-300">
              <Loader2 className="w-5 h-5 animate-spin inline mr-2 text-cyan-300" />
              Loading feedback reports...
            </div>
          ) : filteredFeedback.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-400 rounded-xl bg-slate-950/40 border border-white/10">
              No feedback reports found{categoryFilter !== 'All' ? ` in "${categoryFilter}"` : ''}.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredFeedback.map((item) => (
                <div
                  key={item.id}
                  data-testid={`admin-feedback-row-${item.id}`}
                  className="rounded-xl bg-slate-950/65 border border-white/12 p-4 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2.5 py-0.5 rounded-full bg-cyan-500/20 border border-cyan-400/50 text-[10px] font-black uppercase tracking-wider text-cyan-200">
                        {item.category}
                      </span>
                      <code className="px-2 py-0.5 rounded bg-slate-900 border border-white/10 text-[11px] font-mono text-amber-200">
                        {item.route_path || '/'}
                      </code>
                      <span className="text-xs font-bold text-white">
                        {formatProfileLabel(item.user_id, profilesById)}
                      </span>
                      {item.user_id && (
                        <span className="text-[10px] font-mono text-slate-400">
                          ID: {item.user_id}
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] font-mono text-slate-400">
                      {formatDateTime(item.created_at)}
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-slate-200 whitespace-pre-wrap leading-relaxed">
                    {item.description}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SUBTAB 2: USER / CHAT REPORTS WITH FULL MODERATION ACTIONS */}
      {subTab === 'user_reports' && (
        <div className="p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'open', label: 'Open Queue' },
                { id: 'resolved', label: 'Resolved / Dismissed' },
                { id: 'all', label: 'All Reports' },
              ] as const
            ).map((pill) => {
              const active = reportStatusFilter === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  data-testid={`admin-report-filter-${pill.id}`}
                  onClick={() => setReportStatusFilter(pill.id)}
                  className={`px-3 py-1.5 rounded-full border text-xs font-bold transition-colors cursor-pointer ${
                    active
                      ? 'bg-rose-500/20 border-rose-300 text-rose-100'
                      : 'bg-slate-950/65 border-white/15 text-slate-300 hover:border-white/30'
                  }`}
                >
                  {pill.label}
                </button>
              );
            })}
          </div>

          {loading && userReportRows.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-300">
              <Loader2 className="w-5 h-5 animate-spin inline mr-2 text-rose-300" />
              Loading user reports...
            </div>
          ) : filteredUserReports.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-400 rounded-xl bg-slate-950/40 border border-white/10">
              No {reportStatusFilter === 'all' ? '' : reportStatusFilter} user reports right now.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredUserReports.map((rep) => {
                const status = rep.status || 'open';
                const isOpen = status === 'open';
                const targetHandle = formatProfileLabel(rep.reported_user_id, profilesById);

                return (
                  <div
                    key={rep.id}
                    data-testid={`admin-user-report-row-${rep.id}`}
                    className={`rounded-xl bg-slate-950/70 border p-4 space-y-3 ${
                      isOpen ? 'border-rose-400/35' : 'border-white/10 opacity-85'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="px-2.5 py-0.5 rounded-full bg-rose-500/20 border border-rose-400/55 text-[10px] font-black uppercase tracking-wider text-rose-200">
                          {rep.reason}
                        </span>
                        {!isOpen && (
                          <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/45 text-[10px] font-black uppercase tracking-wider text-emerald-200">
                            {rep.action_taken || status}
                          </span>
                        )}
                        <span className="text-slate-300">
                          Reporter:{' '}
                          <strong className="text-white">
                            {formatProfileLabel(rep.reporter_id, profilesById)}
                          </strong>
                        </span>
                        <span className="text-slate-500">→</span>
                        <span className="text-slate-300">
                          Reported: <strong className="text-amber-200">{targetHandle}</strong>
                        </span>
                      </div>
                      <span className="text-[11px] font-mono text-slate-400">
                        {formatDateTime(rep.created_at)}
                      </span>
                    </div>

                    {rep.details && (
                      <p className="text-xs sm:text-sm text-slate-200 whitespace-pre-wrap leading-relaxed">
                        {rep.details}
                      </p>
                    )}

                    {rep.admin_notes && !isOpen && (
                      <div className="text-[11px] text-emerald-200/90 bg-emerald-950/35 border border-emerald-400/25 rounded-lg px-3 py-1.5">
                        Admin Note: {rep.admin_notes}
                      </div>
                    )}

                    <div className="text-[10px] font-mono text-slate-500">
                      Reporter ID: {rep.reporter_id} • Reported ID: {rep.reported_user_id}
                    </div>

                    {/* Graduated Action Bar */}
                    <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-white/10">
                      <button
                        type="button"
                        data-testid={`report-view-chat-${rep.id}`}
                        onClick={() => void handleInspectMessages(rep)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/45 text-[11px] font-bold text-cyan-200 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>View Chat</span>
                      </button>

                      {isOpen && (
                        <>
                          <button
                            type="button"
                            data-testid={`report-dismiss-${rep.id}`}
                            onClick={() =>
                              openActionDialog(
                                rep,
                                'dismiss',
                                0,
                                `Dismiss Report on ${targetHandle}`,
                                'Reviewed — no violation found.'
                              )
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/12 border border-white/15 text-[11px] font-bold text-slate-200 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5 text-slate-300" />
                            <span>Dismiss</span>
                          </button>

                          <button
                            type="button"
                            data-testid={`report-warn-${rep.id}`}
                            onClick={() =>
                              openActionDialog(
                                rep,
                                'warn',
                                0,
                                `Warn ${targetHandle}`,
                                `Warning regarding ${rep.reason} in Friends Chat. Please follow Community Rules.`
                              )
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/50 text-[11px] font-bold text-amber-200 cursor-pointer"
                          >
                            <ShieldAlert className="w-3.5 h-3.5 text-amber-300" />
                            <span>Warn</span>
                          </button>

                          <button
                            type="button"
                            data-testid={`report-mute-24h-${rep.id}`}
                            onClick={() =>
                              openActionDialog(
                                rep,
                                'mute_chat',
                                24,
                                `Mute ${targetHandle} (24h)`,
                                `Muted from Friends Chat for 24 hours (${rep.reason}).`
                              )
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-orange-500/15 hover:bg-orange-500/25 border border-orange-400/50 text-[11px] font-bold text-orange-200 cursor-pointer"
                          >
                            <VolumeX className="w-3.5 h-3.5 text-orange-300" />
                            <span>Mute 24h</span>
                          </button>

                          <button
                            type="button"
                            data-testid={`report-mute-7d-${rep.id}`}
                            onClick={() =>
                              openActionDialog(
                                rep,
                                'mute_chat',
                                168,
                                `Mute ${targetHandle} (7d)`,
                                `Muted from Friends Chat for 7 days (${rep.reason}).`
                              )
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-orange-600/20 hover:bg-orange-600/30 border border-orange-400/55 text-[11px] font-bold text-orange-100 cursor-pointer"
                          >
                            <VolumeX className="w-3.5 h-3.5 text-orange-300" />
                            <span>Mute 7d</span>
                          </button>

                          <button
                            type="button"
                            data-testid={`report-suspend-3d-${rep.id}`}
                            onClick={() =>
                              openActionDialog(
                                rep,
                                'suspend',
                                72,
                                `Suspend ${targetHandle} (3d)`,
                                `Account suspended for 3 days due to ${rep.reason}.`
                              )
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/55 text-[11px] font-bold text-rose-200 cursor-pointer"
                          >
                            <Ban className="w-3.5 h-3.5 text-rose-300" />
                            <span>Suspend 3d</span>
                          </button>

                          <button
                            type="button"
                            data-testid={`report-ban-${rep.id}`}
                            onClick={() =>
                              openActionDialog(
                                rep,
                                'ban',
                                0,
                                `Ban ${targetHandle} Permanently`,
                                `Account permanently suspended due to severe ${rep.reason}.`
                              )
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600/25 hover:bg-rose-600/40 border border-rose-400/75 text-[11px] font-black text-rose-100 cursor-pointer"
                          >
                            <Ban className="w-3.5 h-3.5 text-rose-300" />
                            <span>Ban</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SUBTAB 3: MODE ANALYTICS */}
      {subTab === 'analytics' && (
        <div className="p-5 sm:p-6">
          {loading && analyticsRows.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-300">
              <Loader2 className="w-5 h-5 animate-spin inline mr-2 text-amber-300" />
              Loading mode analytics...
            </div>
          ) : aggregatedModes.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-400 rounded-xl bg-slate-950/40 border border-white/10">
              No mode analytics recorded yet.
            </div>
          ) : (
            <div className="space-y-2.5">
              {aggregatedModes.map((m) => {
                const pct = Math.max(4, Math.round((m.total / maxModeTotal) * 100));
                return (
                  <div
                    key={m.modeId}
                    className="rounded-xl bg-slate-950/65 border border-white/10 p-3.5 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-display font-black uppercase tracking-wider text-white">
                        {m.modeId}
                      </span>
                      <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] text-slate-300">
                        <span>Opens: <strong className="text-cyan-200">{m.opened}</strong></span>
                        {m.catches > 0 && <span>Catches: <strong className="text-emerald-200">{m.catches}</strong></span>}
                        {m.packs > 0 && <span>Packs: <strong className="text-yellow-200">{m.packs}</strong></span>}
                        {m.battles > 0 && <span>Battles: <strong className="text-rose-200">{m.battles}</strong></span>}
                        <span>Total: <strong className="text-white">{m.total}</strong></span>
                      </div>
                    </div>
                    <div className="h-2 rounded-full bg-slate-900 overflow-hidden border border-white/10">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-sky-400 to-amber-300"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* CHAT EVIDENCE CONTEXT MODAL (z-50) */}
      {contextModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Reported Chat Context"
          data-testid="admin-chat-context-modal"
          onClick={() => setContextModal(null)}
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl rounded-2xl bg-slate-900/95 border border-cyan-400/45 p-5 shadow-2xl space-y-4 max-h-[82vh] flex flex-col"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-cyan-300" />
                <h3 className="font-display text-sm sm:text-base font-black uppercase tracking-wide text-white">
                  Reported Chat Context
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setContextModal(null)}
                className="p-1.5 rounded-lg bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2 pr-1">
              {contextModal.loading ? (
                <div className="py-10 text-center text-xs text-slate-300">
                  <Loader2 className="w-5 h-5 animate-spin inline mr-2 text-cyan-300" />
                  Loading chat thread...
                </div>
              ) : contextModal.error ? (
                <div className="rounded-xl bg-rose-950/60 border border-rose-400/45 p-3 text-xs text-rose-200">
                  {contextModal.error}
                </div>
              ) : contextModal.messages.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400">
                  No direct messages found between these trainers around the report time.
                </div>
              ) : (
                contextModal.messages.map((m) => (
                  <div
                    key={m.id}
                    className={`rounded-xl border p-3 space-y-1 text-xs ${
                      m.is_reported_message
                        ? 'bg-rose-500/15 border-rose-400/65'
                        : 'bg-slate-950/70 border-white/10'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <strong className="text-white">@{m.sender_handle}</strong>
                        {m.is_reported_message && (
                          <span className="px-2 py-0.5 rounded-full bg-rose-500/30 border border-rose-300/60 text-[9px] font-black uppercase text-rose-100">
                            Reported Message
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] font-mono text-slate-400">
                        {formatDateTime(m.created_at)}
                      </span>
                    </div>
                    <p className="text-slate-200 whitespace-pre-wrap break-words">{m.body}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODERATION ACTION CONFIRMATION MODAL (z-50) */}
      {actionModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={actionModal.title}
          data-testid="admin-moderation-confirm-modal"
          onClick={() => !actionBusy && setActionModal(null)}
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleConfirmAction}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-slate-900/95 border border-amber-400/50 p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-base font-black uppercase tracking-wide text-white">
                {actionModal.title}
              </h3>
              <button
                type="button"
                onClick={() => setActionModal(null)}
                className="p-1.5 rounded-lg bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-300 block">
                Reason / Notice Shown to Trainer (Logged in Audit Log)
              </label>
              <textarea
                rows={3}
                maxLength={400}
                value={actionReasonInput}
                onChange={(e) => setActionReasonInput(e.target.value)}
                className="w-full rounded-xl bg-slate-950/85 border border-white/15 focus:border-amber-300/60 p-2.5 text-xs text-white focus:outline-none resize-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setActionModal(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 border border-white/10 text-xs font-bold text-slate-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={actionBusy}
                data-testid="admin-moderation-confirm-btn"
                className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider cursor-pointer disabled:opacity-50 ${
                  actionModal.action === 'ban' || actionModal.action === 'suspend'
                    ? 'bg-rose-500 hover:bg-rose-400 text-white'
                    : actionModal.action === 'dismiss'
                      ? 'bg-slate-200 hover:bg-white text-slate-950'
                      : 'bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950'
                }`}
              >
                {actionBusy ? 'Applying...' : 'Confirm Action'}
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}
