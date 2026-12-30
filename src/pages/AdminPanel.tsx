import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Ban,
  BarChart3,
  Bug,
  CheckCircle2,
  Crown,
  Flag,
  Gift,
  Loader2,
  Lock,
  MessageSquare,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Star,
  Users,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import BackButton from '../components/BackButton.jsx';
import AdminReportsAndAnalyticsTab from '../components/admin/AdminReportsAndAnalyticsTab.tsx';
import {
  isProfileChatMuted,
  isProfileCurrentlyBanned,
  takeAdminModerationAction,
  type ModerationActionType,
} from '../lib/moderationService.ts';
import { getAvatarUrl } from '../data/avatars.js';
import { useAuth } from '../hooks/useAuth.jsx';
import { useProgression } from '../hooks/useProgression.jsx';
import { useProPass } from '../context/ProPassContext.tsx';
import { isSupabaseConfigured, supabase } from '../services/supabaseClient.js';
import { playSound } from '../services/soundManager.js';

export interface AdminTrainerRow {
  id: string;
  username: string | null;
  display_name: string | null;
  email: string;
  avatar_key?: string | null;
  avatar_url?: string | null;
  is_admin: boolean;
  is_pro: boolean;
  pro_source: 'paid' | 'gifted' | 'owner' | null;
  pro_unlocked_at: string | null;
  razorpay_payment_id?: string | null;
  warning_count?: number | null;
  chat_muted_until?: string | null;
  is_banned?: boolean | null;
  banned_until?: string | null;
  ban_reason?: string | null;
  created_at: string | null;
}

const PAGE_SIZE = 10;

function formatJoinedDate(iso: string | null): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return '—';
  }
}

export default function AdminPanel({
  onNavigate,
  initialTrainers,
}: {
  onNavigate?: (route: string, param?: any) => void;
  initialTrainers?: AdminTrainerRow[];
}) {
  const { user, profile, loading: authLoading } = useAuth();
  const { progression } = useProgression();
  const { isAdmin, loadingStatus } = useProPass();

  const [activeTab, setActiveTab] = useState<'trainers' | 'feedback' | 'user_reports' | 'analytics'>('trainers');
  const [reportCounts, setReportCounts] = useState({
    feedback: 0,
    userReports: 0,
    analyticsEvents: 0,
  });
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [trainers, setTrainers] = useState<AdminTrainerRow[]>(() => initialTrainers || []);
  const [stats, setStats] = useState<{
    totalUsers: number;
    proUsers: number;
    giftedUsers: number;
    totalFiltered: number;
  }>(() => {
    const seed = initialTrainers || [];
    return {
      totalUsers: seed.length,
      proUsers: seed.filter((t) => t.is_pro || t.is_admin).length,
      giftedUsers: seed.filter((t) => t.pro_source === 'gifted' && t.is_pro).length,
      totalFiltered: seed.length,
    };
  });
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const showToast = useCallback((type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 3200);
  }, []);

  // Strict route guard: redirect non-admins immediately to `/`
  useEffect(() => {
    if (!authLoading && !loadingStatus && !isAdmin) {
      onNavigate?.('home');
    }
  }, [authLoading, loadingStatus, isAdmin, onNavigate]);

  const loadTrainers = useCallback(
    async (query = search, pageNum = page) => {
      if (!isAdmin) return;
      if (initialTrainers) return;
      if (!isSupabaseConfigured() || !supabase) {
        setError('Supabase is not configured. Connect Supabase to load live trainer accounts.');
        return;
      }

      setLoading(true);
      setError(null);
      const offset = Math.max(0, (pageNum - 1) * PAGE_SIZE);

      try {
        const { data, error: rpcErr } = await supabase.rpc('admin_list_trainers', {
          p_search: query.trim(),
          p_limit: PAGE_SIZE,
          p_offset: offset,
        });

        if (!rpcErr && data) {
          setTrainers(Array.isArray(data.trainers) ? data.trainers : []);
          setStats({
            totalUsers: Number(data.total_users || 0),
            proUsers: Number(data.pro_users || 0),
            giftedUsers: Number(data.gifted_users || 0),
            totalFiltered: Number(data.total_filtered || 0),
          });
          setLoading(false);
          return;
        }

        // Fallback direct query on player_profiles if RPC isn't applied yet
        let q = supabase
          .from('player_profiles')
          .select(
            'id, username, display_name, email, avatar_key, avatar_url, is_admin, is_pro, pro_source, pro_unlocked_at, razorpay_payment_id, warning_count, chat_muted_until, is_banned, banned_until, ban_reason, created_at',
            { count: 'exact' }
          )
          .order('created_at', { ascending: false })
          .range(offset, offset + PAGE_SIZE - 1);

        if (query.trim()) {
          const term = query.trim();
          q = q.or(
            `username.ilike.%${term}%,display_name.ilike.%${term}%,email.ilike.%${term}%`
          );
        }

        const { data: rows, count, error: selectErr } = await q;
        if (selectErr) throw selectErr;

        const list = (rows || []).map((r: any) => ({
          ...r,
          email: r.email || '',
          is_admin: Boolean(r.is_admin),
          is_pro: Boolean(r.is_pro || r.is_admin),
          pro_source: r.pro_source || (r.is_admin ? 'owner' : null),
        }));

        setTrainers(list);
        setStats({
          totalUsers: Number(count ?? list.length),
          proUsers: list.filter((r) => r.is_pro || r.is_admin).length,
          giftedUsers: list.filter((r) => r.pro_source === 'gifted' && r.is_pro).length,
          totalFiltered: Number(count ?? list.length),
        });
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to load trainer directory. Ensure migration 053 is applied.'
        );
      } finally {
        setLoading(false);
      }
    },
    [isAdmin, initialTrainers, search, page]
  );

  useEffect(() => {
    if (!isAdmin || initialTrainers) return;
    const timer = setTimeout(() => {
      loadTrainers(search, page);
    }, 180);
    return () => clearTimeout(timer);
  }, [isAdmin, initialTrainers, search, page, loadTrainers]);

  const handleToggleProAccess = async (trainer: AdminTrainerRow, nextPro: boolean) => {
    if (trainer.is_admin && !nextPro) {
      showToast('error', 'Owner/Admin Pro access cannot be revoked.');
      return;
    }

    playSound('click', { forceGesture: true });
    setUpdatingId(trainer.id);
    const nextSource: 'gifted' | null = nextPro ? 'gifted' : null;
    const nowIso = nextPro ? new Date().toISOString() : null;

    // Optimistic UI update
    const previousTrainers = trainers;
    const previousStats = stats;

    setTrainers((prev) =>
      prev.map((row) =>
        row.id === trainer.id
          ? {
              ...row,
              is_pro: nextPro,
              pro_source: nextSource,
              pro_unlocked_at: nowIso,
            }
          : row
      )
    );
    setStats((prev) => ({
      ...prev,
      proUsers: Math.max(0, prev.proUsers + (nextPro ? 1 : -1)),
      giftedUsers: Math.max(
        0,
        prev.giftedUsers + (nextPro ? 1 : trainer.pro_source === 'gifted' ? -1 : 0)
      ),
    }));

    try {
      if (isSupabaseConfigured() && supabase) {
        const { error: rpcErr } = await supabase.rpc('admin_set_trainer_pro_access', {
          p_target_user_id: trainer.id,
          p_is_pro: nextPro,
          p_pro_source: nextSource || 'gifted',
        });

        if (rpcErr) {
          const { error: updateErr } = await supabase
            .from('player_profiles')
            .update({
              is_pro: nextPro,
              pro_source: nextSource,
              pro_unlocked_at: nowIso,
            })
            .eq('id', trainer.id);
          if (updateErr) throw updateErr;
        }
      }

      const handleLabel = trainer.username
        ? `@${trainer.username}`
        : trainer.display_name || trainer.email || 'Trainer';
      showToast(
        'success',
        nextPro
          ? `Pro Pass gifted to ${handleLabel}!`
          : `Pro Pass revoked for ${handleLabel}.`
      );
    } catch (err) {
      // Roll back optimistic state on error
      setTrainers(previousTrainers);
      setStats(previousStats);
      showToast(
        'error',
        err instanceof Error ? err.message : 'Failed to update trainer Pro Pass.'
      );
    } finally {
      setUpdatingId(null);
    }
  };

  const handleQuickModeration = async (
    trainer: AdminTrainerRow,
    action: ModerationActionType,
    label: string,
    durationHours = 24
  ) => {
    if (trainer.is_admin) {
      showToast('error', 'Owner/Admin accounts cannot be moderated.');
      return;
    }
    setUpdatingId(trainer.id);
    try {
      await takeAdminModerationAction({
        targetUserId: trainer.id,
        action,
        reason: label,
        durationHours,
      });
      const handleLabel = trainer.username
        ? `@${trainer.username}`
        : trainer.display_name || 'Trainer';
      showToast('success', `${label} applied for ${handleLabel}.`);
      await loadTrainers(search, page);
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Unable to update moderation status.'
      );
    } finally {
      setUpdatingId(null);
    }
  };

  if (!isAdmin) {
    return (
      <main
        data-testid="admin-access-denied"
        className="min-h-dvh w-full flex items-center justify-center p-6 bg-transparent text-white"
      >
        <div className="rounded-2xl bg-[#0d1422]/75 backdrop-blur-md border border-white/15 p-6 text-center space-y-3 max-w-md">
          <Lock className="w-8 h-8 text-amber-300 mx-auto" />
          <h1 className="font-display text-lg font-black uppercase">Creator Access Required</h1>
          <p className="text-xs text-slate-300">
            Redirecting to the Pokémon Legends Command Hub...
          </p>
        </div>
      </main>
    );
  }

  const ownerHandle = String(
    profile?.username || profile?.display_name || user?.email?.split('@')[0] || 'creator'
  ).replace(/^@+/, '');
  const ownerLevel = Number(progression?.level || 1);

  const visibleTrainers = useMemo(() => {
    if (!initialTrainers) return trainers;
    const term = search.trim().toLowerCase();
    if (!term) return trainers;
    return trainers.filter(
      (t) =>
        String(t.username || '').toLowerCase().includes(term) ||
        String(t.display_name || '').toLowerCase().includes(term) ||
        String(t.email || '').toLowerCase().includes(term)
    );
  }, [initialTrainers, trainers, search]);

  const totalPages = Math.max(1, Math.ceil((stats.totalFiltered || visibleTrainers.length) / PAGE_SIZE));
  const proPct =
    stats.totalUsers > 0 ? Math.round((stats.proUsers / stats.totalUsers) * 100) : 0;

  return (
    <main
      data-testid="creator-admin-panel"
      className="relative min-h-dvh w-full flex-1 min-w-0 bg-transparent text-white overflow-x-hidden flex flex-col justify-between"
    >
      {/* Optimistic Action Toast */}
      {toast && (
        <div
          role="status"
          data-testid="admin-toast"
          className={`fixed top-5 right-5 z-[110] inline-flex items-center gap-2 rounded-xl backdrop-blur-md border px-4 py-2.5 text-xs font-bold shadow-[0_12px_32px_rgba(0,0,0,0.55)] ${
            toast.type === 'success'
              ? 'bg-emerald-950/90 border-emerald-400/60 text-emerald-100'
              : 'bg-rose-950/90 border-rose-400/60 text-rose-100'
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{toast.text}</span>
        </div>
      )}

      <div className="relative z-10 w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 pt-4 pb-6 flex-1 flex flex-col justify-between gap-6">
        {/* TOP COMMAND BAR */}
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <BackButton
              fallbackRoute="home"
              label="Back"
              onNavigate={onNavigate}
              className="!rounded-xl !bg-[#0d1422]/65 !backdrop-blur-md !border-white/15 hover:!border-amber-400/50 !px-3.5 !py-2 !text-xs !font-bold !text-slate-100 !shadow-[0_8px_24px_rgba(0,0,0,0.35)]"
            />
            <button
              type="button"
              data-testid="admin-exit-btn"
              onClick={() => {
                playSound('click', { forceGesture: true });
                onNavigate?.('home');
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0d1422]/65 backdrop-blur-md border border-white/15 hover:border-rose-400/55 hover:text-white px-3.5 py-2 text-xs font-bold text-slate-200 shadow-[0_8px_24px_rgba(0,0,0,0.35)] transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Exit</span>
            </button>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#0d1422]/70 backdrop-blur-md border border-amber-400/50 px-3.5 py-1.5 text-[11px] font-bold text-amber-200 shadow-[0_8px_24px_rgba(0,0,0,0.35)]">
              <span className="w-2 h-2 rounded-full bg-rose-400 animate-pulse" />
              <span>Creator Access Verified</span>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex items-center gap-2 rounded-xl bg-[#0d1422]/65 backdrop-blur-md border border-white/15 px-3.5 py-2 text-xs shadow-[0_8px_24px_rgba(0,0,0,0.35)]">
              <Crown className="w-4 h-4 text-amber-300" />
              <span className="font-bold text-white">
                @{ownerHandle} (Owner) • Lv. {ownerLevel}
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] text-emerald-300 pl-1.5 border-l border-white/10">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                Online: 2,415
              </span>
            </div>

            <button
              type="button"
              onClick={() => loadTrainers(search, page)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0d1422]/65 backdrop-blur-md border border-white/15 hover:border-amber-400/50 px-3 py-2 text-xs font-bold text-slate-200 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-amber-300 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </header>

        {/* CENTER TITLE BLOCK */}
        <section className="text-center space-y-2 max-w-2xl mx-auto">
          <div className="flex flex-wrap items-center justify-center gap-3">
            <h1 className="font-display text-3xl sm:text-4xl font-black uppercase tracking-wide bg-gradient-to-r from-amber-200 via-yellow-300 to-amber-400 bg-clip-text text-transparent drop-shadow-[0_4px_20px_rgba(0,0,0,0.65)]">
              CREATOR ADMIN PANEL
            </h1>
            <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-amber-400/15 backdrop-blur-md border border-amber-400/60 text-[11px] font-black uppercase tracking-widest text-amber-300 shadow-[0_0_18px_rgba(251,191,36,0.25)]">
              <Star className="w-3 h-3 fill-amber-300" />
              <span>OWNER ACCESS</span>
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-200/90">
            Manage trainer entitlements, gift free Pro passes, and audit game activity.
          </p>
        </section>

        {/* ADMIN SECTION TAB SWITCHER */}
        <nav
          aria-label="Admin panel sections"
          className="flex flex-wrap items-center justify-center gap-2"
        >
          {[
            { id: 'trainers', label: 'Trainers', icon: Users, count: stats.totalUsers },
            { id: 'feedback', label: 'Bug & Feedback', icon: Bug, count: reportCounts.feedback },
            { id: 'user_reports', label: 'User Reports', icon: Flag, count: reportCounts.userReports },
            { id: 'analytics', label: 'Mode Analytics', icon: BarChart3, count: reportCounts.analyticsEvents },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                data-testid={`admin-tab-${tab.id}`}
                onClick={() => {
                  playSound('click', { forceGesture: true });
                  setActiveTab(tab.id as any);
                }}
                className={`inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] rounded-xl border text-xs font-black uppercase tracking-wider transition-all cursor-pointer ${
                  active
                    ? 'bg-gradient-to-r from-amber-400/25 via-yellow-400/20 to-cyan-400/20 border-amber-300/75 text-white shadow-[0_0_20px_rgba(251,191,36,0.25)]'
                    : 'bg-[#0d1422]/65 border-white/15 text-slate-300 hover:border-white/35 hover:text-white'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-amber-300' : 'text-slate-400'}`} />
                <span>{tab.label}</span>
                {tab.count > 0 && (
                  <span className="px-1.5 py-0.5 rounded-md bg-slate-950/80 border border-white/10 font-mono text-[10px] text-amber-200">
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* REPORTS / FEEDBACK / ANALYTICS TABS */}
        {activeTab !== 'trainers' && (
          <AdminReportsAndAnalyticsTab
            subTab={activeTab}
            onCountsChange={setReportCounts}
            onNotify={showToast}
            onModerationApplied={() => void loadTrainers(search, page)}
          />
        )}

        {/* FROSTED GLASS TRAINER USER MANAGEMENT TABLE */}
        {activeTab === 'trainers' && (
        <section
          aria-label="Trainer User Management"
          className="rounded-2xl bg-[#0d1422]/65 backdrop-blur-xl border border-white/15 shadow-[0_16px_52px_rgba(0,0,0,0.55)] overflow-hidden"
        >
          {/* Card Header & Summary Stats */}
          <div className="px-5 sm:px-6 py-4 border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-sm sm:text-base font-black uppercase tracking-wider text-white">
                TRAINER USER MANAGEMENT
              </h2>
              <p className="text-xs text-slate-300 mt-0.5">
                Grant, revoke, or gift Pro Trainer passes instantly.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-200">
              <span>
                Total Users:{' '}
                <strong className="font-mono-num text-white font-black">
                  {stats.totalUsers.toLocaleString()}
                </strong>
              </span>
              <span className="text-slate-500">•</span>
              <span>
                Pro Pass Users:{' '}
                <strong className="font-mono-num text-amber-300 font-black">
                  {stats.proUsers.toLocaleString()} ({proPct}%)
                </strong>
              </span>
              <span className="text-slate-500">•</span>
              <span>
                Gifted by Creator:{' '}
                <strong className="font-mono-num text-emerald-300 font-black">
                  {stats.giftedUsers.toLocaleString()}
                </strong>
              </span>
            </div>
          </div>

          {/* Search Bar & Quick Gift CTA */}
          <div className="px-5 sm:px-6 py-3.5 border-b border-white/10 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                data-testid="admin-search-input"
                placeholder="Search trainer email or handle to gift free Pro access..."
                className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#070b14]/75 border border-white/15 focus:border-amber-400/65 text-xs sm:text-sm text-white placeholder:text-slate-400 focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={() => {
                const input = document.querySelector<HTMLInputElement>(
                  '[data-testid="admin-search-input"]'
                );
                input?.focus();
              }}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-amber-400/20 hover:bg-amber-400/30 border border-amber-400/65 text-xs font-black uppercase tracking-wider text-amber-200 transition-colors cursor-pointer shrink-0"
            >
              <Gift className="w-4 h-4 text-amber-300" />
              <span>+ GIFT PRO ACCESS</span>
            </button>
          </div>

          {error && (
            <div className="mx-6 mt-4 rounded-xl bg-rose-950/60 border border-rose-500/45 px-4 py-2.5 text-xs text-rose-200">
              {error}
            </div>
          )}

          {/* Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/10 text-[10px] font-black uppercase tracking-[0.14em] text-slate-400">
                  <th className="py-3 px-5 sm:px-6">TRAINER</th>
                  <th className="py-3 px-4">EMAIL</th>
                  <th className="py-3 px-4">STATUS</th>
                  <th className="py-3 px-4">PRO ACCESS</th>
                  <th className="py-3 px-4">DATE JOINED</th>
                  <th className="py-3 px-5 sm:px-6 text-right">ACTIONS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10 text-xs">
                {loading && visibleTrainers.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-slate-300">
                      <Loader2 className="w-5 h-5 animate-spin inline mr-2 text-amber-300" />
                      Loading trainers from Supabase...
                    </td>
                  </tr>
                ) : visibleTrainers.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-slate-400">
                      No matching trainers found.
                    </td>
                  </tr>
                ) : (
                  visibleTrainers.map((t) => {
                    const isSelf = Boolean(user?.id && t.id === user.id);
                    const handle = t.username
                      ? `@${t.username}`
                      : t.display_name || 'Trainer';
                    const isBusy = updatingId === t.id;

                    const statusBadge = t.is_admin ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-400/20 border border-amber-400/65 text-[10px] font-black uppercase tracking-wider text-amber-200">
                        <Star className="w-3 h-3 fill-amber-300 text-amber-300" />
                        <span>ADMIN • PRO</span>
                      </span>
                    ) : t.is_pro && t.pro_source === 'paid' ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/60 text-[10px] font-black text-emerald-200">
                        PRO (Paid)
                      </span>
                    ) : t.is_pro ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/60 text-[10px] font-black text-emerald-200">
                        PRO (Gifted)
                      </span>
                    ) : (
                      <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-white/10 border border-white/15 text-[10px] font-black uppercase text-slate-300">
                        FREE
                      </span>
                    );

                    return (
                      <tr
                        key={t.id}
                        data-testid={`admin-trainer-row-${t.id}`}
                        className="hover:bg-white/[0.03] transition-colors"
                      >
                        <td className="py-3.5 px-5 sm:px-6">
                          <div className="flex items-center gap-2.5">
                            <img
                              src={t.avatar_url || getAvatarUrl(t.avatar_key || 'pikachu')}
                              alt={handle}
                              className="w-8 h-8 rounded-full object-cover border border-white/20 bg-slate-900 shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="font-bold text-white truncate">
                                {handle} {isSelf && <span className="text-amber-300">(You)</span>}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="py-3.5 px-4 text-slate-300 font-mono text-[11px]">
                          {t.email || '—'}
                        </td>

                        <td className="py-3.5 px-4">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {statusBadge}
                            {isProfileCurrentlyBanned(t) && (
                              <span className="px-2 py-0.5 rounded-full bg-rose-500/25 border border-rose-400/70 text-[9px] font-black uppercase text-rose-200">
                                {t.is_banned ? 'BANNED' : 'SUSPENDED'}
                              </span>
                            )}
                            {isProfileChatMuted(t) && (
                              <span className="px-2 py-0.5 rounded-full bg-orange-500/25 border border-orange-400/65 text-[9px] font-black uppercase text-orange-200">
                                MUTED
                              </span>
                            )}
                            {Number(t.warning_count || 0) > 0 && (
                              <span className="px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/55 text-[9px] font-black text-amber-200">
                                ⚠ {t.warning_count}
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="py-3.5 px-4">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              role="switch"
                              aria-checked={Boolean(t.is_pro || t.is_admin)}
                              aria-label={`Toggle Pro Access for ${handle}`}
                              disabled={isBusy || t.is_admin}
                              onClick={() => handleToggleProAccess(t, !t.is_pro)}
                              className={`relative inline-flex h-6 w-11 items-center rounded-full border transition-colors ${
                                t.is_pro || t.is_admin
                                  ? 'bg-amber-400/85 border-amber-300 shadow-[0_0_12px_rgba(251,191,36,0.45)]'
                                  : 'bg-slate-700/80 border-white/15'
                              } ${t.is_admin ? 'opacity-80 cursor-not-allowed' : 'cursor-pointer'}`}
                            >
                              <span
                                className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                                  t.is_pro || t.is_admin ? 'translate-x-5' : 'translate-x-1'
                                }`}
                              />
                            </button>
                            <span
                              className={`text-[10px] font-black uppercase ${
                                t.is_pro || t.is_admin ? 'text-amber-200' : 'text-slate-400'
                              }`}
                            >
                              {t.is_pro || t.is_admin ? 'ON' : 'OFF'}
                            </span>
                            {t.pro_source === 'paid' && (
                              <span className="px-1.5 py-0.5 rounded bg-sky-500/20 border border-sky-400/40 text-[9px] font-black text-sky-200">
                                Razorpay
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="py-3.5 px-4 text-slate-300 whitespace-nowrap">
                          {formatJoinedDate(t.created_at)}
                        </td>

                        <td className="py-3.5 px-5 sm:px-6 text-right">
                          <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                            {!t.is_admin && isProfileChatMuted(t) && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  handleQuickModeration(t, 'unmute_chat', 'Chat Unmuted')
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/45 text-[11px] font-bold text-cyan-200 cursor-pointer disabled:opacity-50"
                              >
                                <VolumeX className="w-3 h-3" />
                                <span>Unmute</span>
                              </button>
                            )}
                            {!t.is_admin && isProfileCurrentlyBanned(t) && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleQuickModeration(t, 'unban', 'Account Unbanned')}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/50 text-[11px] font-bold text-emerald-200 cursor-pointer disabled:opacity-50"
                              >
                                <Ban className="w-3 h-3" />
                                <span>Unban</span>
                              </button>
                            )}
                            {t.is_admin ? (
                              <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white/5 border border-white/10 text-[11px] font-bold text-slate-400">
                                <ShieldCheck className="w-3.5 h-3.5 text-amber-300" />
                                Owner Protected
                              </span>
                            ) : t.is_pro ? (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleToggleProAccess(t, false)}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/45 text-[11px] font-bold text-rose-200 transition-colors cursor-pointer disabled:opacity-50"
                              >
                                <X className="w-3.5 h-3.5" />
                                <span>Revoke Pass</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleToggleProAccess(t, true)}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-400/20 hover:bg-amber-400/30 border border-amber-400/60 text-[11px] font-black text-amber-200 transition-colors cursor-pointer disabled:opacity-50"
                              >
                                <Zap className="w-3.5 h-3.5 text-amber-300" />
                                <span>Gift Pro Pass</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination & Audit Footer */}
          <div className="px-5 sm:px-6 py-3.5 border-t border-white/10 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-300">
            <div>
              Showing{' '}
              <strong className="text-white font-mono-num">{visibleTrainers.length}</strong> of{' '}
              <strong className="text-white font-mono-num">
                {(stats.totalFiltered || visibleTrainers.length).toLocaleString()}
              </strong>{' '}
              trainers • Page {page} of {totalPages}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/15 disabled:opacity-40 cursor-pointer"
              >
                Previous
              </button>
              <span className="px-3 py-1 rounded-lg bg-amber-400/20 border border-amber-400/60 font-mono-num font-black text-amber-200">
                {page}
              </span>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="px-3 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/15 disabled:opacity-40 cursor-pointer"
              >
                Next
              </button>
            </div>
          </div>

          <div className="px-5 py-2 bg-[#070b14]/55 border-t border-white/10 text-center text-[11px] text-slate-400 flex items-center justify-center gap-1.5">
            <Lock className="w-3 h-3 text-amber-300" />
            <span>
              Admin actions are recorded to audit log • Changes sync instantly to Supabase player_profiles
            </span>
          </div>
        </section>
        )}

        {/* SIMPLIFIED 2-PILL FROSTED BOTTOM DOCK */}
        <footer className="w-full max-w-2xl mx-auto pt-1 pb-[env(safe-area-inset-bottom)]">
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap sm:items-center sm:justify-center gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate?.('community')}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-cyan-500/15 border border-cyan-400/45 text-cyan-200 hover:bg-cyan-500/25 px-5 min-h-[44px] text-xs font-bold uppercase tracking-wider shadow-[0_0_16px_rgba(34,211,238,0.18)] transition-colors cursor-pointer"
            >
              <Users className="w-4 h-4 text-cyan-300 shrink-0" />
              <span className="truncate">FRIENDS HUB</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate?.('home')}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#0d1422]/70 backdrop-blur-md border border-amber-400/40 text-amber-300 hover:bg-amber-400/15 px-5 min-h-[44px] text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer"
            >
              <Settings className="w-4 h-4 text-amber-300 shrink-0" />
              <span className="truncate">SETTINGS</span>
            </button>
          </div>
        </footer>
      </div>
    </main>
  );
}
