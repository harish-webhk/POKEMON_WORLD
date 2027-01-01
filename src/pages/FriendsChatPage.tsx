import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  Ban,
  Bell,
  Check,
  CheckCheck,
  Flag,
  Gamepad2,
  Loader2,
  Lock,
  MessageSquare,
  MoreHorizontal,
  Play,
  Plus,
  Search,
  Send,
  ShieldCheck,
  Smile,
  Swords,
  User,
  UserPlus,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { getAvatarUrl } from '../data/avatars.js';
import { formatGameModeBadge } from '../services/communityService.js';
import AudioControls from '../components/AudioControls.tsx';
import { useAuth } from '../hooks/useAuth.jsx';
import { useProgression } from '../hooks/useProgression.jsx';
import { useAudio } from '../context/AudioContext.tsx';
import { useFriendsChat, type ChatFriendItem } from '../hooks/useFriendsChat.ts';
import {
  CHALLENGE_MODES,
  MAX_MESSAGE_LENGTH,
  isInviteHost,
  type ChatInviteMode,
  type FriendMessage,
} from '../lib/friendsChatService.ts';
import {
  COMMUNITY_RULES,
  REPORT_REASONS,
  sanitizeChatMessage,
  type ReportReason,
} from '../lib/chatSafety.ts';
import {
  formatModerationExpiry,
  isProfileChatMuted,
} from '../lib/moderationService.ts';
import { playSfx } from '../lib/audioEngine.ts';

const QUICK_EMOJIS = [
  '⚡',
  '🔥',
  '🏆',
  '🎮',
  '⚔️',
  '💎',
  '✨',
  '😂',
  '😎',
  '🤝',
  '👏',
  '💪',
  '❤️',
  '👀',
  '🙌',
  '🎯',
];

function formatShortTime(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
}

function formatSidebarTimestamp(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const isToday =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (isToday) return formatShortTime(iso);

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday =
    d.getFullYear() === yesterday.getFullYear() &&
    d.getMonth() === yesterday.getMonth() &&
    d.getDate() === yesterday.getDate();
  if (isYesterday) return 'Yesterday';

  return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function formatDateDivider(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'TODAY';
  const now = new Date();
  if (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  ) {
    return 'TODAY';
  }
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (
    d.getFullYear() === yesterday.getFullYear() &&
    d.getMonth() === yesterday.getMonth() &&
    d.getDate() === yesterday.getDate()
  ) {
    return 'YESTERDAY';
  }
  return d.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }).toUpperCase();
}

function getDateKey(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'unknown';
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function statusDotClass(status: 'online' | 'in_game' | 'offline'): string {
  if (status === 'online') return 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.75)]';
  if (status === 'in_game') return 'bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.75)]';
  return 'bg-slate-500';
}

export default function FriendsChatPage({
  initialFriendId = null,
  onNavigate,
}: {
  initialFriendId?: string | null;
  onNavigate: (route: string, param?: any, opts?: any) => void;
}) {
  const { user, isRegistered, profile } = useAuth();
  const { bundle, pushToast } = useProgression();
  const { isMuted, toggleMute } = useAudio();

  const myHandle = String(
    profile?.username ||
      profile?.display_name ||
      user?.email?.split('@')[0] ||
      'Trainer'
  ).replace(/^@+/, '');
  const myLevel = Number(profile?.level || bundle?.progression?.level || 1);
  const myAvatarUrl = getAvatarUrl(profile?.avatar_key, profile?.avatar_url);
  const isMutedByModeration = isProfileChatMuted(profile);

  const [selectedFriendId, setSelectedFriendId] = useState<string | null>(
    initialFriendId ? String(initialFriendId) : null
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [draftText, setDraftText] = useState('');
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [inviteMenuOpen, setInviteMenuOpen] = useState(false);
  const [headerChallengeOpen, setHeaderChallengeOpen] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [headerMoreOpen, setHeaderMoreOpen] = useState(false);
  const [openMessageMenuId, setOpenMessageMenuId] = useState<string | null>(null);
  const [reportTarget, setReportTarget] = useState<{
    userId: string;
    handle: string;
    messageId?: string | null;
  } | null>(null);
  const [reportReason, setReportReason] = useState<ReportReason>('Spam');
  const [reportDetails, setReportDetails] = useState('');
  const [reportSubmitting, setReportSubmitting] = useState(false);
  const [showNewMsgPill, setShowNewMsgPill] = useState(false);
  const [inviteToast, setInviteToast] = useState<string | null>(null);

  const listScrollRef = useRef<HTMLDivElement | null>(null);
  const isNearBottomRef = useRef(true);
  const prevMsgCountRef = useRef(0);
  const navTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (navTimerRef.current) {
      clearTimeout(navTimerRef.current);
      navTimerRef.current = null;
    }
  }, []);

  // Sync deep-link param changes (`/friends/chat/:friendId`)
  useEffect(() => {
    setSelectedFriendId(initialFriendId ? String(initialFriendId) : null);
  }, [initialFriendId]);

  const chat = useFriendsChat({
    userId: user?.id || null,
    isRegistered: Boolean(isRegistered && user?.id),
    activeFriendId: selectedFriendId,
    trainerHandle: myHandle,
    trainerDisplayName: profile?.display_name || myHandle,
  });

  // On desktop (>= 768px), auto-select the first conversation if none selected yet
  useEffect(() => {
    if (
      !selectedFriendId &&
      chat.conversations.length > 0 &&
      typeof window !== 'undefined' &&
      window.innerWidth >= 768
    ) {
      setSelectedFriendId(chat.conversations[0].trainerId);
    }
  }, [selectedFriendId, chat.conversations]);

  const filteredConversations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return chat.conversations;
    return chat.conversations.filter((c) => {
      const handle = String(c.username || '').toLowerCase();
      const name = String(c.displayName || '').toLowerCase();
      const preview = String(c.lastMessagePreview || '').toLowerCase();
      return handle.includes(q) || name.includes(q) || preview.includes(q);
    });
  }, [chat.conversations, searchQuery]);

  const scrollToBottom = (smooth = true) => {
    const el = listScrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
    setShowNewMsgPill(false);
    isNearBottomRef.current = true;
  };

  // Auto-scroll when messages arrive and user is near bottom (or sent a message)
  useEffect(() => {
    const count = chat.messages.length;
    const prev = prevMsgCountRef.current;
    prevMsgCountRef.current = count;
    if (count === 0) return;

    const latest = chat.messages[count - 1];
    const sentByMe = latest?.sender_id === user?.id;

    if (prev === 0 || sentByMe || isNearBottomRef.current) {
      window.requestAnimationFrame(() => scrollToBottom(prev > 0));
    } else if (count > prev) {
      setShowNewMsgPill(true);
    }
  }, [chat.messages, user?.id]);

  // Reset scroll tracking on friend switch
  useEffect(() => {
    prevMsgCountRef.current = 0;
    isNearBottomRef.current = true;
    setShowNewMsgPill(false);
    setEmojiOpen(false);
    setInviteMenuOpen(false);
    setHeaderChallengeOpen(false);
    setHeaderMoreOpen(false);
    setOpenMessageMenuId(null);
  }, [selectedFriendId]);

  const handleConfirmBlock = async (targetUserId: string, handle: string) => {
    setHeaderMoreOpen(false);
    setOpenMessageMenuId(null);
    const ok = await chat.handleBlockUser(targetUserId);
    if (ok) {
      if (selectedFriendId === targetUserId) {
        setSelectedFriendId(null);
      }
      pushToast?.({
        kind: 'info',
        title: `Blocked @${handle}`,
        subtitle: 'Messages and trade requests from this trainer are now hidden.',
      });
    }
  };

  const handleOpenReportModal = (targetUserId: string, handle: string, messageId: string | null = null) => {
    setHeaderMoreOpen(false);
    setOpenMessageMenuId(null);
    setReportReason('Spam');
    setReportDetails('');
    setReportTarget({ userId: targetUserId, handle, messageId });
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportTarget || reportSubmitting) return;
    setReportSubmitting(true);
    try {
      await chat.handleReportUser({
        targetUserId: reportTarget.userId,
        messageId: reportTarget.messageId || null,
        reason: reportReason,
        details: reportDetails,
      });
      pushToast?.({
        kind: 'reward',
        title: 'Report Submitted',
        subtitle: `Thanks for keeping PokéDropIn safe. Our team will review @${reportTarget.handle}.`,
      });
      setReportTarget(null);
      setReportDetails('');
    } catch (err: any) {
      pushToast?.({
        kind: 'error',
        title: 'Could Not Submit Report',
        subtitle: err?.message || 'Please try again shortly.',
      });
    } finally {
      setReportSubmitting(false);
    }
  };

  const handleListScroll = () => {
    const el = listScrollRef.current;
    if (!el) return;
    const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const near = distFromBottom < 90;
    isNearBottomRef.current = near;
    if (near && showNewMsgPill) {
      setShowNewMsgPill(false);
    }
  };

  const handleSelectFriend = (friend: ChatFriendItem) => {
    playSfx('uiClick', { forceGesture: true });
    setSelectedFriendId(friend.trainerId);
    onNavigate('friends-chat', friend.trainerId, { replace: true });
  };

  const handleBackToListMobile = () => {
    playSfx('uiBack', { forceGesture: true });
    setSelectedFriendId(null);
    onNavigate('friends-chat', null, { replace: true });
  };

  const handleSubmitMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const toSend = draftText;
    if (!toSend.trim()) return;
    setDraftText('');
    setEmojiOpen(false);
    const ok = await chat.handleSendText(toSend);
    if (!ok) {
      setDraftText(toSend);
    }
  };

  const handleTriggerChallenge = async (mode: ChatInviteMode) => {
    setHeaderChallengeOpen(false);
    setInviteMenuOpen(false);
    const res = await chat.handleSendRoomInvite(mode);
    if (res?.targetRoute && res?.roomId) {
      playSfx('sfx-role-lock', { forceGesture: true });
      setInviteToast('Invite sent! Entering room...');
      if (navTimerRef.current) clearTimeout(navTimerRef.current);
      navTimerRef.current = setTimeout(() => {
        navTimerRef.current = null;
        onNavigate(res.targetRoute, res.roomId);
      }, 320);
    }
  };

  const handleRoomInviteCardAction = async (msg: FriendMessage) => {
    if (!msg.invite_payload) return;
    const isHostCard = isInviteHost(msg, user?.id);
    const dest = isHostCard
      ? await chat.handleEnterHostInvite(msg.id, msg.invite_payload)
      : await chat.handleJoinInvite(msg.id, msg.invite_payload);
    if (dest?.targetRoute) {
      onNavigate(dest.targetRoute, dest.roomId);
    }
  };

  const openFriendProfile = (friend: ChatFriendItem | null) => {
    if (!friend) return;
    playSfx('uiClick', { forceGesture: true });
    const identifier = friend.username || friend.trainerCode || friend.trainerId;
    onNavigate('public-profile', identifier);
  };

  const activeFriend = chat.activeFriend;
  const activeFriendHandle = activeFriend
    ? activeFriend.username || activeFriend.displayName
    : '';

  return (
    <main
      data-testid="friends-chat-page"
      className="relative h-dvh w-full flex flex-col overflow-hidden bg-transparent text-slate-100"
    >
      {/* Subtle Readability Scrim over Full-Bleed Legendary Twilight Wallpaper */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-[#070b14]/40 -z-10"
      />

      {/* TOP MINIMAL FROSTED-GLASS HEADER BAR */}
      <header className="relative z-20 w-full max-w-7xl mx-auto px-3 sm:px-6 pt-3 sm:pt-4 pb-2.5 flex items-center justify-between gap-3 shrink-0">
        {/* Left: Back Pill + Brand Title */}
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            data-testid="friends-chat-back-btn"
            onClick={() => {
              playSfx('uiBack', { forceGesture: true });
              onNavigate('community');
            }}
            className="inline-flex items-center gap-1.5 bg-[#0d1422]/65 backdrop-blur-md border border-white/15 hover:border-cyan-400/50 hover:bg-[#131d33]/75 rounded-full px-3.5 sm:px-4 min-h-[44px] text-xs sm:text-sm font-bold text-white shadow-[0_8px_24px_rgba(0,0,0,0.35)] transition-colors cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-4 h-4 text-cyan-300" />
            <span>Back</span>
          </button>

          <div className="min-w-0">
            <h1 className="font-display text-sm sm:text-xl lg:text-2xl font-black uppercase tracking-tight leading-none truncate">
              <span className="text-white">POKÉDROPIN — </span>
              <span className="bg-gradient-to-r from-cyan-300 via-sky-200 to-amber-300 bg-clip-text text-transparent">
                FRIENDS CHAT
              </span>
            </h1>
            <p className="text-[11px] sm:text-xs text-slate-300 mt-0.5 truncate">
              Connect. Chat. Challenge.
            </p>
          </div>
        </div>

        {/* Right: Independent Audio Controls (desktop) + Trainer Status Pill + Unread Bell */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="hidden md:block">
            <AudioControls variant="compact" iconsOnly />
          </div>

          <div className="inline-flex items-center gap-2 bg-[#0d1422]/65 backdrop-blur-md border border-white/15 rounded-full px-2.5 sm:px-3.5 py-1 min-h-[44px] shadow-[0_8px_24px_rgba(0,0,0,0.35)]">
            <img
              src={myAvatarUrl}
              alt={myHandle}
              className="w-7 h-7 rounded-full object-cover border border-cyan-400/45 bg-slate-900 shrink-0"
            />
            <div className="hidden sm:block text-left leading-tight pr-1">
              <div className="text-xs font-extrabold text-white">
                @{myHandle}{' '}
                <span className="text-slate-300 font-semibold">(Lv. {myLevel})</span>
              </div>
              <div className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-300">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                <span>Online</span>
              </div>
            </div>

            <div
              className="relative w-8 h-8 rounded-full flex items-center justify-center text-slate-200"
              aria-label={`${chat.totalUnreadCount} unread messages`}
            >
              <Bell className="w-4 h-4 text-amber-300" />
              {chat.totalUnreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-cyan-400 text-slate-950 font-mono-num text-[9px] font-black flex items-center justify-center">
                  {chat.totalUnreadCount > 99 ? '99+' : chat.totalUnreadCount}
                </span>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* MIGRATION / AUTH NOTICES */}
      {chat.migrationPending && (
        <div className="relative z-20 max-w-7xl w-full mx-auto px-3 sm:px-6 pb-2 shrink-0">
          <div className="rounded-xl bg-amber-500/15 backdrop-blur-md border border-amber-400/45 px-4 py-2.5 flex items-center gap-2.5 text-xs text-amber-100">
            <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0" />
            <span>
              Friends Chat database migration pending. Run{' '}
              <code className="px-1.5 py-0.5 rounded bg-black/40 font-mono-num text-amber-200">
                supabase/migrations/056_friends_chat.sql
              </code>{' '}
              in your Supabase SQL Editor to activate live 1-on-1 DMs.
            </span>
          </div>
        </div>
      )}

      {/* MAIN TWO-PANE FROSTED-GLASS CHAT CARD */}
      <div className="relative z-10 max-w-7xl w-full mx-auto px-3 sm:px-6 pb-3 sm:pb-5 flex-1 min-h-0 flex flex-col">
        {!isRegistered || !user?.id ? (
          <section className="flex-1 bg-[#0d1422]/65 backdrop-blur-md border border-white/15 rounded-2xl shadow-[0_12px_40px_rgba(0,0,0,0.45)] ring-1 ring-inset ring-white/10 p-8 flex flex-col items-center justify-center text-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-cyan-500/15 border border-cyan-400/40 flex items-center justify-center">
              <MessageSquare className="w-7 h-7 text-cyan-300" />
            </div>
            <div className="space-y-1 max-w-md">
              <h2 className="font-display text-xl font-black text-white">
                Sign In to Chat with Friends
              </h2>
              <p className="text-xs sm:text-sm text-slate-300">
                Friends Chat is private 1-on-1 messaging exclusively between mutually accepted Trainers.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => onNavigate('login')}
                className="px-5 min-h-[44px] rounded-xl bg-gradient-to-r from-cyan-400 via-sky-300 to-amber-300 text-slate-950 font-black text-xs uppercase tracking-wider cursor-pointer"
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => onNavigate('community')}
                className="px-4 min-h-[44px] rounded-xl bg-white/10 border border-white/15 text-slate-200 font-bold text-xs cursor-pointer"
              >
                Open Friends Hub
              </button>
            </div>
          </section>
        ) : (
          <section
            aria-label="Friends 1-on-1 Direct Messages"
            className="flex-1 min-h-0 bg-[#0d1422]/60 backdrop-blur-md border border-white/15 rounded-2xl shadow-[0_12px_40px_rgba(0,0,0,0.45)] ring-1 ring-inset ring-white/10 overflow-hidden grid grid-cols-1 md:grid-cols-12"
          >
            {/* LEFT PANE — FRIENDS SIDEBAR */}
            <aside
              aria-label="Friends conversations list"
              className={`md:col-span-4 lg:col-span-3 border-r border-white/10 flex-col min-h-0 ${
                selectedFriendId ? 'hidden md:flex' : 'flex'
              }`}
            >
              {/* Search Bar */}
              <div className="p-3 border-b border-white/10 shrink-0">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search friends..."
                    aria-label="Search friends"
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[#070b14]/60 border border-white/12 text-xs sm:text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-cyan-400/60"
                  />
                </div>
              </div>

              {/* Conversations Scroll Area */}
              <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
                {chat.loadingFriends ? (
                  <div className="flex items-center justify-center gap-2 py-10 text-xs text-slate-300">
                    <Loader2 className="w-4 h-4 animate-spin text-cyan-300" />
                    <span>Loading friends...</span>
                  </div>
                ) : chat.conversations.length === 0 ? (
                  <div className="rounded-xl bg-[#070b14]/50 border border-white/10 p-5 text-center space-y-3 mt-2">
                    <UserPlus className="w-7 h-7 text-cyan-300 mx-auto" />
                    <div className="space-y-1">
                      <div className="text-xs font-extrabold text-white">No Friends Yet</div>
                      <p className="text-[11px] text-slate-400 leading-relaxed">
                        Add Trainers in Friends Hub to start 1-on-1 chats and live match invites.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigate('community')}
                      className="w-full min-h-[42px] rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/50 text-cyan-100 text-xs font-black uppercase tracking-wider cursor-pointer"
                    >
                      Find Friends
                    </button>
                  </div>
                ) : filteredConversations.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-400">
                    No friends matching &ldquo;{searchQuery}&rdquo;
                  </div>
                ) : (
                  filteredConversations.map((friend) => {
                    const isActive = friend.trainerId === selectedFriendId;
                    const handleLabel = `@${friend.username || friend.displayName}`;
                    const statusSub =
                      friend.lastMessagePreview ||
                      (friend.presenceStatus === 'in_game'
                        ? formatGameModeBadge(friend.currentGameMode)
                        : friend.presenceStatus === 'online'
                          ? 'Online • Ready to chat'
                          : 'Offline');

                    return (
                      <button
                        key={friend.trainerId}
                        type="button"
                        data-testid={`chat-friend-row-${friend.trainerId}`}
                        onClick={() => handleSelectFriend(friend)}
                        className={`w-full text-left rounded-xl p-2.5 flex items-center gap-2.5 border transition-all cursor-pointer ${
                          isActive
                            ? 'border-cyan-400/70 bg-cyan-500/15 shadow-[0_0_16px_rgba(34,211,238,0.2)]'
                            : 'border-transparent hover:border-white/12 hover:bg-white/[0.05]'
                        }`}
                      >
                        <div className="relative shrink-0">
                          <img
                            src={friend.avatarUrl}
                            alt={friend.displayName}
                            className="w-11 h-11 rounded-full object-cover border border-white/20 bg-slate-900"
                          />
                          <span
                            className={`absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 border-[#0d1422] ${statusDotClass(
                              friend.presenceStatus
                            )}`}
                          />
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1.5">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="text-xs sm:text-[13px] font-extrabold text-white truncate">
                                {handleLabel}
                              </span>
                              <span className="text-[10px] font-black text-amber-300 shrink-0">
                                Lv. {friend.level}
                              </span>
                            </div>
                            {friend.lastMessageAt && (
                              <span className="text-[10px] font-mono-num text-slate-400 shrink-0">
                                {formatSidebarTimestamp(friend.lastMessageAt)}
                              </span>
                            )}
                          </div>

                          <div className="flex items-center justify-between gap-2 mt-0.5">
                            <p className="text-[11px] text-slate-300 truncate">{statusSub}</p>
                            {friend.unreadCount > 0 && (
                              <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-cyan-400 text-slate-950 font-mono-num text-[10px] font-black flex items-center justify-center shadow-[0_0_10px_rgba(34,211,238,0.5)] shrink-0">
                                {friend.unreadCount}
                              </span>
                            )}
                          </div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </aside>

            {/* RIGHT PANE — ACTIVE CHAT THREAD */}
            <div
              className={`md:col-span-8 lg:col-span-9 flex-col min-h-0 relative ${
                selectedFriendId ? 'flex' : 'hidden md:flex'
              }`}
            >
              {!activeFriend ? (
                <div className="flex-1 flex flex-col items-center justify-center text-center p-8 gap-3">
                  <div className="w-14 h-14 rounded-2xl bg-cyan-500/12 border border-cyan-400/35 flex items-center justify-center">
                    <MessageSquare className="w-7 h-7 text-cyan-300" />
                  </div>
                  <div className="space-y-1 max-w-sm">
                    <h2 className="font-display text-lg font-black text-white">
                      Select a Friend to Start Chatting
                    </h2>
                    <p className="text-xs text-slate-400">
                      Send real-time messages, check live read receipts, or drop a PokéDraft, PokéAuction, or Arena 3D room invite right in the thread.
                    </p>
                  </div>
                </div>
              ) : (
                <>
                  {/* CHAT THREAD HEADER */}
                  <div className="px-3.5 sm:px-5 py-3 border-b border-white/10 bg-[#070b14]/30 flex items-center justify-between gap-2 shrink-0 relative z-20">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {/* Mobile Back to Friends List */}
                      <button
                        type="button"
                        onClick={handleBackToListMobile}
                        aria-label="Back to friends list"
                        className="md:hidden inline-flex items-center justify-center w-10 h-10 rounded-xl bg-white/[0.06] border border-white/15 text-cyan-200 cursor-pointer shrink-0"
                      >
                        <ArrowLeft className="w-4 h-4" />
                      </button>

                      <div className="relative shrink-0">
                        <img
                          src={activeFriend.avatarUrl}
                          alt={activeFriend.displayName}
                          className="w-10 h-10 rounded-full object-cover border border-cyan-400/45 bg-slate-900"
                        />
                        <span
                          className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full border-2 border-[#0d1422] ${statusDotClass(
                            activeFriend.presenceStatus
                          )}`}
                        />
                      </div>

                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <h2 className="font-display text-sm sm:text-base font-black text-white truncate">
                            @{activeFriendHandle}
                          </h2>
                          <span className="text-xs font-extrabold text-amber-300 shrink-0">
                            Lv. {activeFriend.level}
                          </span>
                        </div>

                        <div className="text-[11px] font-semibold flex items-center gap-1.5 truncate">
                          <span
                            className={`w-1.5 h-1.5 rounded-full shrink-0 ${statusDotClass(
                              activeFriend.presenceStatus
                            )}`}
                          />
                          {chat.friendIsTyping ? (
                            <span className="text-emerald-300 font-bold animate-pulse">
                              Online • Typing...
                            </span>
                          ) : activeFriend.presenceStatus === 'in_game' ? (
                            <span className="text-amber-200">
                              {formatGameModeBadge(activeFriend.currentGameMode)}
                            </span>
                          ) : activeFriend.presenceStatus === 'online' ? (
                            <span className="text-emerald-300">Online</span>
                          ) : (
                            <span className="text-slate-400">Offline</span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Right Header Actions: Rules + Challenge + View Profile + More (Block/Report) */}
                    <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 relative">
                      <div className="relative">
                        <button
                          type="button"
                          data-testid="chat-rules-btn"
                          onClick={() => {
                            setHeaderChallengeOpen(false);
                            setHeaderMoreOpen(false);
                            setRulesOpen((v) => !v);
                          }}
                          title="Community Rules"
                          aria-label="Community Rules"
                          className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-emerald-300 transition-colors cursor-pointer"
                        >
                          <ShieldCheck className="w-4 h-4" />
                        </button>
                        {rulesOpen && (
                          <div
                            data-testid="chat-community-rules-popover"
                            className="absolute right-0 mt-2 w-72 rounded-2xl bg-[#0d1422]/95 backdrop-blur-xl border border-emerald-400/45 p-3.5 shadow-[0_16px_45px_rgba(0,0,0,0.78)] z-40 space-y-2"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-black uppercase tracking-wider text-emerald-300">
                                Community Rules
                              </span>
                              <button
                                type="button"
                                onClick={() => setRulesOpen(false)}
                                className="text-slate-400 hover:text-white cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                            <ul className="list-disc pl-4 space-y-1.5 text-[11px] text-slate-200 leading-relaxed">
                              {COMMUNITY_RULES.map((rule) => (
                                <li key={rule}>{rule}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>

                      <div className="relative">
                        <button
                          type="button"
                          data-testid="chat-challenge-btn"
                          disabled={chat.sendingInvite}
                          onClick={() => {
                            setInviteMenuOpen(false);
                            setRulesOpen(false);
                            setHeaderMoreOpen(false);
                            setHeaderChallengeOpen((v) => !v);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 min-h-[40px] rounded-xl bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/60 text-amber-200 text-xs font-extrabold transition-colors cursor-pointer"
                        >
                          {chat.sendingInvite ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Swords className="w-3.5 h-3.5 text-amber-300" />
                          )}
                          <span className="hidden sm:inline">Challenge</span>
                        </button>

                        {headerChallengeOpen && (
                          <div className="absolute right-0 mt-2 w-56 rounded-2xl bg-[#0d1422]/95 backdrop-blur-xl border border-amber-400/45 p-2 shadow-[0_16px_45px_rgba(0,0,0,0.75)] z-40 space-y-1">
                            <div className="px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-amber-300">
                              Send Live Room Invite
                            </div>
                            {CHALLENGE_MODES.map((m) => (
                              <button
                                key={m.id}
                                type="button"
                                onClick={() => handleTriggerChallenge(m.id)}
                                className="w-full text-left px-3 py-2 rounded-xl hover:bg-white/10 flex items-center justify-between gap-2 text-xs font-bold text-slate-100 cursor-pointer"
                              >
                                <span>{m.title.replace(' INVITE', '')}</span>
                                <Zap className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        data-testid="chat-view-profile-btn"
                        onClick={() => openFriendProfile(activeFriend)}
                        className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 min-h-[40px] rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/50 text-cyan-100 text-xs font-bold transition-colors cursor-pointer"
                      >
                        <User className="w-3.5 h-3.5 text-cyan-300" />
                        <span className="hidden sm:inline">View Profile</span>
                      </button>

                      {/* Moderation Overflow Menu (Block / Report) */}
                      <div className="relative">
                        <button
                          type="button"
                          data-testid="chat-friend-more-btn"
                          aria-label="More safety actions"
                          onClick={() => {
                            setHeaderChallengeOpen(false);
                            setRulesOpen(false);
                            setHeaderMoreOpen((v) => !v);
                          }}
                          className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-slate-200 transition-colors cursor-pointer"
                        >
                          <MoreHorizontal className="w-4 h-4" />
                        </button>
                        {headerMoreOpen && (
                          <div className="absolute right-0 mt-2 w-48 rounded-2xl bg-[#0d1422]/95 backdrop-blur-xl border border-white/20 p-1.5 shadow-[0_16px_45px_rgba(0,0,0,0.78)] z-40 space-y-1">
                            <button
                              type="button"
                              data-testid="chat-report-user-btn"
                              onClick={() =>
                                handleOpenReportModal(activeFriend.trainerId, activeFriendHandle)
                              }
                              className="w-full text-left px-3 py-2 rounded-xl hover:bg-amber-500/15 flex items-center gap-2 text-xs font-bold text-amber-200 cursor-pointer"
                            >
                              <Flag className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                              <span>Report User</span>
                            </button>
                            <button
                              type="button"
                              data-testid="chat-block-user-btn"
                              onClick={() =>
                                handleConfirmBlock(activeFriend.trainerId, activeFriendHandle)
                              }
                              className="w-full text-left px-3 py-2 rounded-xl hover:bg-rose-500/15 flex items-center gap-2 text-xs font-bold text-rose-200 cursor-pointer"
                            >
                              <Ban className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                              <span>Block User</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Invite Sent Toast */}
                  {inviteToast && (
                    <div
                      role="status"
                      data-testid="chat-invite-toast"
                      className="mx-4 mt-2.5 rounded-xl bg-cyan-500/20 backdrop-blur-md border border-cyan-400/55 px-3.5 py-2 flex items-center gap-2 text-xs font-bold text-cyan-100 shadow-[0_0_20px_rgba(34,211,238,0.28)] shrink-0"
                    >
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-300 shrink-0" />
                      <span>{inviteToast}</span>
                    </div>
                  )}

                  {/* Error Banner */}
                  {chat.chatError && (
                    <div
                      role="alert"
                      className="mx-4 mt-2.5 rounded-xl bg-rose-500/15 border border-rose-400/45 px-3 py-2 flex items-center justify-between gap-2 text-xs text-rose-200 shrink-0"
                    >
                      <span>{chat.chatError}</span>
                      <button
                        type="button"
                        onClick={chat.clearError}
                        className="text-rose-200 underline font-bold cursor-pointer"
                      >
                        Dismiss
                      </button>
                    </div>
                  )}

                  {/* MESSAGE STREAM */}
                  <div
                    ref={listScrollRef}
                    onScroll={handleListScroll}
                    className="flex-1 overflow-y-auto px-3.5 sm:px-5 py-3.5 space-y-3 min-h-0"
                  >
                    {chat.hasMoreMessages && (
                      <div className="flex justify-center pb-1">
                        <button
                          type="button"
                          disabled={chat.loadingEarlier}
                          onClick={chat.loadEarlierMessages}
                          className="px-3.5 py-1.5 rounded-full bg-[#070b14]/65 border border-white/15 hover:border-cyan-400/45 text-[11px] font-bold text-slate-200 cursor-pointer disabled:opacity-50"
                        >
                          {chat.loadingEarlier ? 'Loading...' : 'Load earlier messages'}
                        </button>
                      </div>
                    )}

                    {chat.loadingMessages ? (
                      <div className="flex items-center justify-center gap-2 py-12 text-xs text-slate-300">
                        <Loader2 className="w-4 h-4 animate-spin text-cyan-300" />
                        <span>Loading conversation...</span>
                      </div>
                    ) : chat.messages.length === 0 ? (
                      <div className="py-12 text-center space-y-2">
                        <div className="inline-flex px-3.5 py-1 rounded-full bg-white/[0.06] border border-white/10 text-[11px] font-bold text-slate-300">
                          Start of your private chat with @{activeFriendHandle}
                        </div>
                        <p className="text-xs text-slate-400">
                          Say hello or click <strong className="text-amber-300">Challenge</strong> to launch a match together!
                        </p>
                      </div>
                    ) : (
                      chat.messages.map((msg, idx) => {
                        const prevMsg = idx > 0 ? chat.messages[idx - 1] : null;
                        const showDate =
                          !prevMsg || getDateKey(prevMsg.created_at) !== getDateKey(msg.created_at);
                        const isMine = msg.sender_id === user.id;
                        const senderHandle = isMine ? myHandle : activeFriendHandle;

                        return (
                          <React.Fragment key={msg.id}>
                            {showDate && (
                              <div className="flex justify-center py-1">
                                <span className="px-3.5 py-0.5 rounded-full bg-[#070b14]/60 backdrop-blur-sm border border-white/12 text-[10px] font-extrabold uppercase tracking-widest text-slate-300">
                                  {formatDateDivider(msg.created_at)}
                                </span>
                              </div>
                            )}

                            {msg.message_type === 'room_invite' && msg.invite_payload ? (
                              <div
                                className={`flex items-end gap-2 ${
                                  isMine ? 'justify-end' : 'justify-start'
                                }`}
                              >
                                {!isMine && (
                                  <img
                                    src={activeFriend.avatarUrl}
                                    alt={activeFriend.displayName}
                                    className="w-7 h-7 rounded-full object-cover border border-white/20 shrink-0 mb-1"
                                  />
                                )}
                                {(() => {
                                  const isHostCard = isInviteHost(msg, user.id);
                                  const roomStatus = chat.inviteStatuses?.[msg.id];
                                  const isRoomClosed = roomStatus?.state === 'closed';
                                  const isInProgress = roomStatus?.state === 'in_progress';
                                  return (
                                    <div
                                      data-testid={`chat-invite-card-${msg.id}`}
                                      className={`w-full max-w-[320px] sm:max-w-[360px] rounded-2xl backdrop-blur-md border p-3.5 space-y-2.5 transition-all ${
                                        isRoomClosed
                                          ? 'bg-[#0d1422]/65 border-white/15 opacity-80 shadow-[0_8px_24px_rgba(0,0,0,0.35)]'
                                          : 'bg-[#0d1422]/85 border-amber-400/55 shadow-[0_0_24px_rgba(251,191,36,0.18)]'
                                      }`}
                                    >
                                      <div className="flex items-start justify-between gap-2">
                                        <div className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-white">
                                          <Gamepad2
                                            className={`w-4 h-4 shrink-0 ${
                                              isRoomClosed ? 'text-slate-400' : 'text-cyan-300'
                                            }`}
                                          />
                                          <span>
                                            {CHALLENGE_MODES.find(
                                              (m) => m.id === msg.invite_payload?.mode
                                            )?.title || 'MATCH INVITE'}{' '}
                                            • {msg.invite_payload.label}
                                          </span>
                                        </div>
                                        {isRoomClosed && (
                                          <span className="shrink-0 px-2 py-0.5 rounded-full bg-rose-500/20 border border-rose-400/50 text-[9px] font-black uppercase tracking-wider text-rose-200">
                                            CLOSED
                                          </span>
                                        )}
                                        {!isRoomClosed && isInProgress && (
                                          <span className="shrink-0 px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/50 text-[9px] font-black uppercase tracking-wider text-emerald-200">
                                            LIVE
                                          </span>
                                        )}
                                      </div>
                                      <div className="text-[11px] font-mono-num text-slate-300">
                                        Room Code:{' '}
                                        <strong
                                          className={
                                            isRoomClosed
                                              ? 'text-slate-400 line-through'
                                              : 'text-amber-300'
                                          }
                                        >
                                          #{msg.invite_payload.room_code}
                                        </strong>{' '}
                                        • Host: @{msg.invite_payload.host_handle}
                                      </div>
                                      {isRoomClosed ? (
                                        <div
                                          role="status"
                                          data-testid="chat-room-closed-badge"
                                          className="w-full min-h-[42px] rounded-xl bg-slate-900/85 border border-white/15 text-slate-300 font-display font-black text-xs uppercase tracking-wider inline-flex items-center justify-center gap-1.5 select-none"
                                        >
                                          <Lock className="w-3.5 h-3.5 text-rose-300 shrink-0" />
                                          <span>ROOM CLOSED</span>
                                        </div>
                                      ) : (
                                        <button
                                          type="button"
                                          data-testid={
                                            isHostCard ? 'chat-enter-room-btn' : 'chat-join-room-btn'
                                          }
                                          disabled={chat.joiningInviteId === msg.id}
                                          onClick={() => handleRoomInviteCardAction(msg)}
                                          className="w-full min-h-[42px] rounded-xl bg-gradient-to-r from-cyan-400 via-sky-300 to-amber-300 hover:brightness-110 disabled:opacity-50 text-slate-950 font-display font-black text-xs uppercase tracking-wider shadow-[0_0_18px_rgba(34,211,238,0.3)] inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                                        >
                                          {chat.joiningInviteId === msg.id ? (
                                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                          ) : (
                                            <Play className="w-3.5 h-3.5 fill-slate-950" />
                                          )}
                                          <span>
                                            {isHostCard ? 'ENTER ROOM ▶' : 'JOIN ROOM ▶'}
                                          </span>
                                        </button>
                                      )}
                                      <div className="flex items-center justify-end gap-1 text-[10px] font-mono-num text-slate-400">
                                        <span>{formatShortTime(msg.created_at)}</span>
                                        {isMine &&
                                          (msg.read_at ? (
                                            <CheckCheck className="w-3.5 h-3.5 text-cyan-300" />
                                          ) : (
                                            <Check className="w-3.5 h-3.5 text-slate-400" />
                                          ))}
                                      </div>
                                    </div>
                                  );
                                })()}
                              </div>
                            ) : (
                              <div
                                className={`flex items-end gap-2 ${
                                  isMine ? 'justify-end' : 'justify-start'
                                }`}
                              >
                                {!isMine && (
                                  <img
                                    src={activeFriend.avatarUrl}
                                    alt={activeFriend.displayName}
                                    className="w-7 h-7 rounded-full object-cover border border-white/20 shrink-0 mb-1"
                                  />
                                )}
                                <div
                                  className={`max-w-[82%] sm:max-w-[70%] px-3.5 py-2.5 backdrop-blur-md border ${
                                    isMine
                                      ? 'bg-gradient-to-br from-cyan-500/35 to-sky-600/35 border-cyan-300/35 rounded-2xl rounded-tr-sm'
                                      : 'bg-[#10192b]/75 border-white/12 rounded-2xl rounded-tl-sm'
                                  } ${msg.optimistic ? 'opacity-80' : ''}`}
                                >
                                  <div className="flex items-center justify-between gap-2 mb-0.5">
                                    <div
                                      className={`text-[10px] font-bold ${
                                        isMine ? 'text-cyan-200' : 'text-slate-400'
                                      }`}
                                    >
                                      @{senderHandle}
                                    </div>
                                    {!isMine && (
                                      <div className="relative">
                                        <button
                                          type="button"
                                          aria-label="Message safety actions"
                                          onClick={() =>
                                            setOpenMessageMenuId((cur) =>
                                              cur === msg.id ? null : msg.id
                                            )
                                          }
                                          className="p-0.5 rounded hover:bg-white/10 text-slate-400 hover:text-white cursor-pointer"
                                        >
                                          <MoreHorizontal className="w-3.5 h-3.5" />
                                        </button>
                                        {openMessageMenuId === msg.id && (
                                          <div className="absolute right-0 mt-1 w-40 rounded-xl bg-[#0d1422]/95 border border-white/20 p-1 shadow-xl z-40 space-y-0.5">
                                            <button
                                              type="button"
                                              onClick={() =>
                                                handleOpenReportModal(
                                                  activeFriend.trainerId,
                                                  activeFriendHandle,
                                                  msg.id
                                                )
                                              }
                                              className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-amber-500/15 flex items-center gap-1.5 text-[11px] font-bold text-amber-200 cursor-pointer"
                                            >
                                              <Flag className="w-3 h-3" />
                                              Report Message
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                handleConfirmBlock(
                                                  activeFriend.trainerId,
                                                  activeFriendHandle
                                                )
                                              }
                                              className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-rose-500/15 flex items-center gap-1.5 text-[11px] font-bold text-rose-200 cursor-pointer"
                                            >
                                              <Ban className="w-3 h-3" />
                                              Block User
                                            </button>
                                          </div>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                  <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-1">
                                    <p className="text-xs sm:text-[13px] text-white whitespace-pre-wrap break-words leading-relaxed">
                                      {sanitizeChatMessage(msg.body)}
                                    </p>
                                    <span className="inline-flex items-center gap-1 text-[10px] font-mono-num text-slate-300/85 ml-auto shrink-0">
                                      <span>{formatShortTime(msg.created_at)}</span>
                                      {isMine &&
                                        (msg.read_at ? (
                                          <CheckCheck
                                            aria-label="Read"
                                            className="w-3.5 h-3.5 text-cyan-300"
                                          />
                                        ) : (
                                          <Check
                                            aria-label="Sent"
                                            className="w-3.5 h-3.5 text-slate-200/80"
                                          />
                                        ))}
                                    </span>
                                  </div>
                                </div>
                              </div>
                            )}
                          </React.Fragment>
                        );
                      })
                    )}
                  </div>

                  {/* Floating "↓ New messages" Pill when Scrolled Up */}
                  {showNewMsgPill && (
                    <div className="absolute bottom-20 left-1/2 -translate-x-1/2 z-30">
                      <button
                        type="button"
                        onClick={() => scrollToBottom(true)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-cyan-400 text-slate-950 font-black text-xs shadow-[0_0_20px_rgba(34,211,238,0.45)] cursor-pointer"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                        <span>New messages</span>
                      </button>
                    </div>
                  )}

                  {/* MESSAGE COMPOSER BAR */}
                  <form
                    onSubmit={handleSubmitMessage}
                    className="border-t border-white/10 p-2.5 sm:p-3 bg-[#070b14]/35 shrink-0 relative z-20"
                  >
                    {isMutedByModeration && (
                      <div
                        role="alert"
                        data-testid="chat-muted-banner"
                        className="mb-2 rounded-xl bg-rose-500/15 border border-rose-400/50 px-3 py-2 text-xs text-rose-200 flex items-center gap-2"
                      >
                        <VolumeX className="w-4 h-4 text-rose-300 shrink-0" />
                        <span>
                          Your Friends Chat access is muted until{' '}
                          <strong className="text-white">
                            {formatModerationExpiry(profile?.chat_muted_until)}
                          </strong>
                          .
                        </span>
                      </div>
                    )}
                    {/* Emoji Picker Popover */}
                    {emojiOpen && (
                      <div className="absolute bottom-full left-3 mb-2 p-2.5 rounded-2xl bg-[#0d1422]/95 backdrop-blur-xl border border-white/15 shadow-2xl grid grid-cols-8 gap-1.5 z-40">
                        {QUICK_EMOJIS.map((em) => (
                          <button
                            key={em}
                            type="button"
                            onClick={() => {
                              setDraftText((prev) => `${prev}${em}`.slice(0, MAX_MESSAGE_LENGTH));
                              setEmojiOpen(false);
                            }}
                            className="w-8 h-8 rounded-lg hover:bg-white/15 flex items-center justify-center text-base cursor-pointer"
                          >
                            {em}
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Quick Room Invite Popover */}
                    {inviteMenuOpen && (
                      <div className="absolute bottom-full left-12 mb-2 w-56 rounded-2xl bg-[#0d1422]/95 backdrop-blur-xl border border-amber-400/45 p-2 shadow-2xl z-40 space-y-1">
                        <div className="px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-amber-300">
                          Quick Match Invite
                        </div>
                        {CHALLENGE_MODES.map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => handleTriggerChallenge(m.id)}
                            className="w-full text-left px-3 py-2 rounded-xl hover:bg-white/10 flex items-center justify-between gap-2 text-xs font-bold text-slate-100 cursor-pointer"
                          >
                            <span>{m.title.replace(' INVITE', '')}</span>
                            <Zap className="w-3.5 h-3.5 text-amber-300" />
                          </button>
                        ))}
                      </div>
                    )}

                    <div className="flex items-center gap-2 rounded-full bg-[#0d1422]/75 border border-white/15 focus-within:border-cyan-400/60 px-2 py-1.5">
                      <button
                        type="button"
                        aria-label="Emoji picker"
                        onClick={() => {
                          setInviteMenuOpen(false);
                          setEmojiOpen((v) => !v);
                        }}
                        className="w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center text-slate-300 hover:text-amber-300 transition-colors cursor-pointer shrink-0"
                      >
                        <Smile className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        aria-label="Send quick room invite"
                        onClick={() => {
                          setEmojiOpen(false);
                          setInviteMenuOpen((v) => !v);
                        }}
                        className="w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center text-slate-300 hover:text-cyan-300 transition-colors cursor-pointer shrink-0"
                      >
                        <Plus className="w-4 h-4" />
                      </button>

                      <textarea
                        rows={1}
                        maxLength={MAX_MESSAGE_LENGTH}
                        disabled={isMutedByModeration}
                        value={draftText}
                        onChange={(e) => {
                          setDraftText(e.target.value);
                          chat.notifyTyping(e.target.value.trim().length > 0);
                        }}
                        onBlur={() => chat.notifyTyping(false)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault();
                            handleSubmitMessage();
                          }
                        }}
                        placeholder={
                          isMutedByModeration
                            ? 'Friends Chat is currently muted...'
                            : 'Type a message...'
                        }
                        aria-label="Type a message"
                        className="flex-1 min-w-0 bg-transparent text-xs sm:text-sm text-white placeholder:text-slate-400 resize-none py-2 px-1 max-h-24 focus:outline-none leading-snug disabled:opacity-50"
                      />

                      {draftText.length >= 220 && (
                        <span
                          className={`font-mono-num text-[10px] font-bold shrink-0 ${
                            draftText.length >= MAX_MESSAGE_LENGTH
                              ? 'text-rose-300'
                              : 'text-slate-400'
                          }`}
                        >
                          {draftText.length}/{MAX_MESSAGE_LENGTH}
                        </span>
                      )}

                      <button
                        type="submit"
                        data-testid="chat-send-btn"
                        disabled={
                          isMutedByModeration ||
                          chat.sending ||
                          chat.cooldownRemainingMs > 0 ||
                          !draftText.trim()
                        }
                        aria-label="Send message"
                        className="min-h-[44px] min-w-[44px] px-2 rounded-full bg-gradient-to-r from-cyan-400 via-sky-300 to-amber-300 hover:brightness-110 disabled:opacity-45 text-slate-950 flex items-center justify-center shadow-[0_0_18px_rgba(34,211,238,0.35)] transition-all cursor-pointer shrink-0 font-mono-num text-xs font-black"
                      >
                        {chat.sending ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : chat.cooldownRemainingMs > 0 ? (
                          <span>{Math.ceil(chat.cooldownRemainingMs / 1000)}s</span>
                        ) : (
                          <Send className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </form>
                </>
              )}
            </div>
          </section>
        )}
      </div>

      {/* REPORT USER MODAL (z-50) */}
      {reportTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Report User"
          data-testid="chat-report-modal"
          onClick={() => !reportSubmitting && setReportTarget(null)}
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleSubmitReport}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-slate-900/95 border border-amber-400/45 p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Flag className="w-4 h-4 text-amber-300" />
                <h3 className="font-display text-base font-black uppercase tracking-wide text-white">
                  Report @{reportTarget.handle}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setReportTarget(null)}
                className="p-1.5 rounded-lg bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                Select Reason
              </div>
              <div className="flex flex-wrap gap-2">
                {REPORT_REASONS.map((reason) => {
                  const active = reportReason === reason;
                  return (
                    <button
                      key={reason}
                      type="button"
                      onClick={() => setReportReason(reason)}
                      className={`px-3 py-1.5 rounded-full border text-xs font-bold transition-colors cursor-pointer ${
                        active
                          ? 'bg-amber-400/25 border-amber-300 text-amber-100'
                          : 'bg-slate-950/70 border-white/15 text-slate-300 hover:border-white/35'
                      }`}
                    >
                      {reason}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-300 block">
                Optional Details
              </label>
              <textarea
                rows={3}
                maxLength={500}
                value={reportDetails}
                onChange={(e) => setReportDetails(e.target.value)}
                placeholder="Describe what happened (optional)..."
                className="w-full rounded-xl bg-slate-950/80 border border-white/15 focus:border-amber-300/60 p-2.5 text-xs text-white placeholder:text-slate-500 focus:outline-none resize-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setReportTarget(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 border border-white/10 text-xs font-bold text-slate-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={reportSubmitting}
                data-testid="chat-report-submit-btn"
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 text-xs font-black uppercase tracking-wider cursor-pointer disabled:opacity-50"
              >
                {reportSubmitting ? 'Submitting...' : 'Submit Report'}
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}
