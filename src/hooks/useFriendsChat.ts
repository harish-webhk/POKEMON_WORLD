import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fetchCommunitySocialBundle } from '../services/communityService.js';
import {
  type ChatInviteMode,
  type FriendConversationSummary,
  type FriendMessage,
  type InviteRoomStatusInfo,
  type PresenceRecord,
  type RoomInvitePayload,
  CHAT_PAGE_SIZE,
  SEND_COOLDOWN_MS,
  blockTrainer,
  buildConversationKey,
  enterHostChatRoomInvite,
  fetchBlockedUserIds,
  fetchChatInviteRoomStatuses,
  fetchFriendConversationsSummary,
  fetchThreadMessages,
  isRoomClosedErrorMessage,
  joinChatRoomInvite,
  markConversationRead,
  sanitizeMessageBody,
  sendRoomInviteMessage,
  sendTextMessage,
  submitUserReport,
  subscribeConversationTyping,
  subscribeFriendsPresence,
  subscribeUserFriendMessages,
} from '../lib/friendsChatService.ts';
import { validateChatMessage, type ReportReason } from '../lib/chatSafety.ts';
import { playSfx } from '../lib/audioEngine.ts';

export interface ChatFriendItem {
  trainerId: string;
  trainerCode: string;
  username: string | null;
  displayName: string;
  avatarUrl: string;
  partnerName: string;
  level: number;
  presenceStatus: 'online' | 'in_game' | 'offline';
  currentGameMode: string | null;
  activity: string | null;
  lastMessagePreview: string | null;
  lastMessageType: 'text' | 'room_invite' | null;
  lastMessageAt: string | null;
  unreadCount: number;
}

export function useFriendsChat({
  userId,
  isRegistered,
  activeFriendId,
  trainerHandle,
  trainerDisplayName,
}: {
  userId: string | null;
  isRegistered: boolean;
  activeFriendId: string | null;
  trainerHandle: string;
  trainerDisplayName: string;
}) {
  const [friendsRaw, setFriendsRaw] = useState<any[]>([]);
  const [summariesByFriend, setSummariesByFriend] = useState<
    Record<string, FriendConversationSummary>
  >({});
  const [presenceMap, setPresenceMap] = useState<Record<string, PresenceRecord>>({});
  const [loadingFriends, setLoadingFriends] = useState(true);
  const [migrationPending, setMigrationPending] = useState(false);

  const [messages, setMessages] = useState<FriendMessage[]>([]);
  const [inviteStatuses, setInviteStatuses] = useState<Record<string, InviteRoomStatusInfo>>({});
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [loadingEarlier, setLoadingEarlier] = useState(false);
  const [hasMoreMessages, setHasMoreMessages] = useState(false);

  const [sending, setSending] = useState(false);
  const [cooldownRemainingMs, setCooldownRemainingMs] = useState(0);
  const [blockedUserIds, setBlockedUserIds] = useState<string[]>([]);
  const [sendingInvite, setSendingInvite] = useState(false);
  const [joiningInviteId, setJoiningInviteId] = useState<string | null>(null);
  const [chatError, setChatError] = useState<string | null>(null);

  const [friendIsTyping, setFriendIsTyping] = useState(false);

  const activeFriendIdRef = useRef<string | null>(activeFriendId);
  activeFriendIdRef.current = activeFriendId;

  const lastSendTsRef = useRef(0);
  const lastTypingEmitRef = useRef(0);
  const typingClearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const typingSenderRef = useRef<(isTyping: boolean) => void>(() => {});
  const lastChimeTsRef = useRef(0);

  // 1. Load mutually accepted friends + conversation summaries
  const refreshConversations = useCallback(async () => {
    if (!isRegistered || !userId) {
      setFriendsRaw([]);
      setSummariesByFriend({});
      setLoadingFriends(false);
      return;
    }
    setLoadingFriends(true);
    try {
      const [bundle, summaryRes, blockedIds] = await Promise.all([
        fetchCommunitySocialBundle(),
        fetchFriendConversationsSummary(),
        fetchBlockedUserIds(userId),
      ]);
      setFriendsRaw(bundle.friends || []);
      setBlockedUserIds(blockedIds || []);
      setMigrationPending(Boolean(bundle.migrationPending || summaryRes.migrationPending));
      const map: Record<string, FriendConversationSummary> = {};
      for (const s of summaryRes.summaries || []) {
        map[s.friend_id] = s;
      }
      setSummariesByFriend(map);
    } catch (err: any) {
      setChatError(err?.message || 'Unable to load friends chat.');
    } finally {
      setLoadingFriends(false);
    }
  }, [isRegistered, userId]);

  useEffect(() => {
    refreshConversations();
  }, [refreshConversations]);

  // 2. Presence subscription (Online / In-Game status)
  useEffect(() => {
    if (!isRegistered || !userId) return undefined;
    return subscribeFriendsPresence(
      userId,
      { status: 'online', activity: null },
      (nextMap) => setPresenceMap(nextMap)
    );
  }, [isRegistered, userId]);

  // 3. Load active thread messages (latest 50) & mark read when visible
  useEffect(() => {
    if (!isRegistered || !userId || !activeFriendId) {
      setMessages([]);
      setHasMoreMessages(false);
      setFriendIsTyping(false);
      return undefined;
    }

    let cancelled = false;
    setLoadingMessages(true);
    setChatError(null);
    setFriendIsTyping(false);

    fetchThreadMessages({ userId, friendId: activeFriendId, limit: CHAT_PAGE_SIZE })
      .then((res) => {
        if (cancelled) return;
        setMessages(res.messages);
        setHasMoreMessages(res.hasMore);
        if (res.migrationPending) setMigrationPending(true);

        // Mark unread messages read if tab is visible
        if (typeof document === 'undefined' || document.visibilityState === 'visible') {
          markConversationRead(activeFriendId).then((count) => {
            if (!cancelled && count > 0) {
              setSummariesByFriend((prev) => {
                const cur = prev[activeFriendId];
                if (!cur) return prev;
                return { ...prev, [activeFriendId]: { ...cur, unread_count: 0 } };
              });
            }
          });
        }
      })
      .catch((err: any) => {
        if (!cancelled) setChatError(err?.message || 'Unable to load messages.');
      })
      .finally(() => {
        if (!cancelled) setLoadingMessages(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isRegistered, userId, activeFriendId]);

  // Mark read when returning to tab while viewing an active thread
  useEffect(() => {
    if (!isRegistered || !userId || !activeFriendId || typeof document === 'undefined') {
      return undefined;
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible' && activeFriendIdRef.current) {
        const fid = activeFriendIdRef.current;
        markConversationRead(fid).then((count) => {
          if (count > 0) {
            setSummariesByFriend((prev) => {
              const cur = prev[fid];
              if (!cur) return prev;
              return { ...prev, [fid]: { ...cur, unread_count: 0 } };
            });
          }
        });
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [isRegistered, userId, activeFriendId]);

  // 4. Postgres Changes subscription (Incoming DMs + Live ✓✓ Read Receipts)
  useEffect(() => {
    if (!isRegistered || !userId) return undefined;

    return subscribeUserFriendMessages(userId, {
      onIncomingInsert: (incoming) => {
        const senderId = incoming.sender_id;
        const isCurrentThread = activeFriendIdRef.current === senderId;
        const isTabVisible =
          typeof document === 'undefined' || document.visibilityState === 'visible';

        // Play gentle chat ping on incoming DM/invite from another trainer (rate-limited)
        const now = Date.now();
        if (senderId && senderId !== userId && now - lastChimeTsRef.current > 1200) {
          lastChimeTsRef.current = now;
          playSfx('sfx-chat-ping', { volumeScale: 0.72 });
        }

        if (isCurrentThread) {
          setFriendIsTyping(false);
          setMessages((prev) => {
            if (prev.some((m) => m.id === incoming.id)) return prev;
            return [...prev, incoming];
          });
          if (isTabVisible) {
            markConversationRead(senderId).catch(() => {});
          }
        }

        // Update conversation summary snippet & unread badge
        setSummariesByFriend((prev) => {
          const existing = prev[senderId];
          const nextUnread =
            isCurrentThread && isTabVisible ? 0 : Number(existing?.unread_count || 0) + 1;
          return {
            ...prev,
            [senderId]: {
              friend_id: senderId,
              conversation_key: incoming.conversation_key,
              last_message_id: incoming.id,
              last_message_type: incoming.message_type,
              last_message_body: incoming.body,
              last_invite_payload: incoming.invite_payload,
              last_sender_id: incoming.sender_id,
              last_created_at: incoming.created_at,
              unread_count: nextUnread,
            },
          };
        });
      },
      onOutgoingReadUpdate: (updated) => {
        // Reflect live cyan ✓✓ read receipt on sender's screen
        if (!updated.read_at) return;
        setMessages((prev) =>
          prev.map((m) => (m.id === updated.id ? { ...m, read_at: updated.read_at } : m))
        );
      },
    });
  }, [isRegistered, userId]);

  // 5. Ephemeral Broadcast Typing Indicator (scoped per conversation_key, zero DB writes)
  useEffect(() => {
    if (!isRegistered || !userId || !activeFriendId) {
      typingSenderRef.current = () => {};
      return undefined;
    }

    const convKey = buildConversationKey(userId, activeFriendId);
    const sub = subscribeConversationTyping(convKey, userId, ({ userId: fromId, isTyping }) => {
      if (fromId !== activeFriendId) return;
      setFriendIsTyping(isTyping);
      if (typingClearTimerRef.current) {
        clearTimeout(typingClearTimerRef.current);
        typingClearTimerRef.current = null;
      }
      if (isTyping) {
        typingClearTimerRef.current = setTimeout(() => {
          setFriendIsTyping(false);
          typingClearTimerRef.current = null;
        }, 2500);
      }
    });

    typingSenderRef.current = sub.sendTyping;

    return () => {
      sub.sendTyping(false);
      sub.unsubscribe();
      typingSenderRef.current = () => {};
      if (typingClearTimerRef.current) {
        clearTimeout(typingClearTimerRef.current);
        typingClearTimerRef.current = null;
      }
    };
  }, [isRegistered, userId, activeFriendId]);

  const notifyTyping = useCallback((isTyping: boolean) => {
    if (!isTyping) {
      lastTypingEmitRef.current = 0;
      typingSenderRef.current(false);
      return;
    }
    const now = Date.now();
    if (now - lastTypingEmitRef.current < 1500) return;
    lastTypingEmitRef.current = now;
    typingSenderRef.current(true);
  }, []);

  // Load earlier cursor page
  const loadEarlierMessages = useCallback(async () => {
    if (!userId || !activeFriendId || loadingEarlier || !hasMoreMessages || messages.length === 0) {
      return;
    }
    const oldest = messages[0];
    setLoadingEarlier(true);
    try {
      const res = await fetchThreadMessages({
        userId,
        friendId: activeFriendId,
        limit: CHAT_PAGE_SIZE,
        beforeCreatedAt: oldest.created_at,
      });
      setHasMoreMessages(res.hasMore);
      setMessages((prev) => {
        const existingIds = new Set(prev.map((m) => m.id));
        const fresh = res.messages.filter((m) => !existingIds.has(m.id));
        return [...fresh, ...prev];
      });
    } catch (err: any) {
      setChatError(err?.message || 'Unable to load earlier messages.');
    } finally {
      setLoadingEarlier(false);
    }
  }, [userId, activeFriendId, loadingEarlier, hasMoreMessages, messages]);

  // Live 2,000ms rate-limit countdown ticker
  useEffect(() => {
    if (cooldownRemainingMs <= 0) return undefined;
    const id = window.setInterval(() => {
      const rem = Math.max(0, SEND_COOLDOWN_MS - (Date.now() - lastSendTsRef.current));
      setCooldownRemainingMs(rem);
    }, 150);
    return () => window.clearInterval(id);
  }, [cooldownRemainingMs]);

  const handleBlockUser = useCallback(
    async (targetUserId: string) => {
      if (!userId || !targetUserId || targetUserId === userId) return false;
      await blockTrainer(userId, targetUserId);
      setBlockedUserIds((prev) => Array.from(new Set([...prev, targetUserId])));
      setMessages((prev) =>
        prev.filter((m) => m.sender_id !== targetUserId && m.receiver_id !== targetUserId)
      );
      return true;
    },
    [userId]
  );

  const handleReportUser = useCallback(
    async ({
      targetUserId,
      messageId = null,
      reason,
      details = '',
    }: {
      targetUserId: string;
      messageId?: string | null;
      reason: ReportReason;
      details?: string;
    }) => {
      if (!userId || !targetUserId) throw new Error('Sign in required to report a user.');
      return submitUserReport({
        reporterId: userId,
        reportedUserId: targetUserId,
        messageId,
        reason,
        details,
      });
    },
    [userId]
  );

  // Send text message with optimistic UI + 2,000ms cooldown + 1..300 validation + XSS/profanity sanitization
  const handleSendText = useCallback(
    async (rawText: string) => {
      if (!userId || !activeFriendId || sending) return false;
      if (blockedUserIds.includes(activeFriendId)) {
        setChatError('You have blocked this trainer.');
        return false;
      }
      const checked = validateChatMessage(rawText);
      if (!checked.ok) {
        if (checked.error) setChatError(checked.error);
        return false;
      }
      const clean = checked.sanitized;

      const now = Date.now();
      const elapsed = now - lastSendTsRef.current;
      if (elapsed < SEND_COOLDOWN_MS) {
        const rem = SEND_COOLDOWN_MS - elapsed;
        setCooldownRemainingMs(rem);
        setChatError(`Slow down — wait ${Math.ceil(rem / 1000)}s before sending another message.`);
        return false;
      }
      lastSendTsRef.current = now;
      setCooldownRemainingMs(SEND_COOLDOWN_MS);

      notifyTyping(false);
      setChatError(null);
      setSending(true);
      playSfx('uiClick', { forceGesture: true });

      const tempId = `temp-${now}-${Math.random().toString(36).slice(2, 7)}`;
      const convKey = buildConversationKey(userId, activeFriendId);
      const optimisticMsg: FriendMessage = {
        id: tempId,
        conversation_key: convKey,
        sender_id: userId,
        receiver_id: activeFriendId,
        message_type: 'text',
        body: clean,
        invite_payload: null,
        created_at: new Date(now).toISOString(),
        read_at: null,
        optimistic: true,
      };

      setMessages((prev) => [...prev, optimisticMsg]);

      try {
        const saved = await sendTextMessage({
          senderId: userId,
          receiverId: activeFriendId,
          body: clean,
        });
        setMessages((prev) => {
          const withoutDup = prev.filter((m) => m.id !== saved.id);
          return withoutDup.map((m) => (m.id === tempId ? saved : m));
        });
        setSummariesByFriend((prev) => ({
          ...prev,
          [activeFriendId]: {
            friend_id: activeFriendId,
            conversation_key: saved.conversation_key,
            last_message_id: saved.id,
            last_message_type: 'text',
            last_message_body: saved.body,
            last_invite_payload: null,
            last_sender_id: saved.sender_id,
            last_created_at: saved.created_at,
            unread_count: prev[activeFriendId]?.unread_count || 0,
          },
        }));
        return true;
      } catch (err: any) {
        setMessages((prev) => prev.filter((m) => m.id !== tempId));
        setChatError(err?.message || 'Failed to send message.');
        return false;
      } finally {
        setSending(false);
      }
    },
    [userId, activeFriendId, sending, notifyTyping, blockedUserIds]
  );

  // Send live PokéDraft / PokéAuction / Arena 3D room invite card directly into chat
  const handleSendRoomInvite = useCallback(
    async (mode: ChatInviteMode) => {
      if (!userId || !activeFriendId || sendingInvite) return null;
      setSendingInvite(true);
      setChatError(null);
      try {
        const res = await sendRoomInviteMessage({
          senderId: userId,
          receiverId: activeFriendId,
          mode,
          hostHandle: trainerHandle,
          displayName: trainerDisplayName,
        });
        playSfx('roomCreated', { forceGesture: true });
        setMessages((prev) => {
          if (prev.some((m) => m.id === res.message.id)) return prev;
          return [...prev, res.message];
        });
        setSummariesByFriend((prev) => ({
          ...prev,
          [activeFriendId]: {
            friend_id: activeFriendId,
            conversation_key: res.message.conversation_key,
            last_message_id: res.message.id,
            last_message_type: 'room_invite',
            last_message_body: res.message.body,
            last_invite_payload: res.message.invite_payload,
            last_sender_id: res.message.sender_id,
            last_created_at: res.message.created_at,
            unread_count: prev[activeFriendId]?.unread_count || 0,
          },
        }));
        return res;
      } catch (err: any) {
        setChatError(err?.message || 'Could not create room invite.');
        return null;
      } finally {
        setSendingInvite(false);
      }
    },
    [userId, activeFriendId, sendingInvite, trainerHandle, trainerDisplayName]
  );

  // Live room-status synchronization for invite cards in the active thread
  const inviteIdsSignature = useMemo(
    () =>
      messages
        .filter((m) => m.message_type === 'room_invite' && m.invite_payload)
        .map((m) => m.id)
        .join(','),
    [messages]
  );

  const refreshInviteStatuses = useCallback(async () => {
    if (!inviteIdsSignature) return;
    const statuses = await fetchChatInviteRoomStatuses(messages);
    setInviteStatuses((prev) => ({ ...prev, ...statuses }));
  }, [inviteIdsSignature, messages]);

  useEffect(() => {
    if (!inviteIdsSignature) return undefined;
    void refreshInviteStatuses();

    const onFocus = () => void refreshInviteStatuses();
    const onVis = () => {
      if (document.visibilityState === 'visible') void refreshInviteStatuses();
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVis);

    const pollId = window.setInterval(() => {
      void refreshInviteStatuses();
    }, 20000);

    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVis);
      window.clearInterval(pollId);
    };
  }, [inviteIdsSignature, refreshInviteStatuses]);

  const handleEnterHostInvite = useCallback(
    async (messageId: string, payload: RoomInvitePayload) => {
      setJoiningInviteId(messageId);
      setChatError(null);
      try {
        const entered = await enterHostChatRoomInvite(payload);
        playSfx('sfx-ui-select', { forceGesture: true });
        return entered;
      } catch (err: any) {
        const msg = err?.message || 'This match room has already ended or expired.';
        if (isRoomClosedErrorMessage(msg)) {
          setInviteStatuses((prev) => ({
            ...prev,
            [messageId]: { state: 'closed', rawStatus: 'closed' },
          }));
        }
        setChatError(msg);
        return null;
      } finally {
        setJoiningInviteId(null);
      }
    },
    []
  );

  const handleJoinInvite = useCallback(
    async (messageId: string, payload: RoomInvitePayload) => {
      setJoiningInviteId(messageId);
      setChatError(null);
      try {
        const joined = await joinChatRoomInvite(payload, userId);
        playSfx('matchFound', { forceGesture: true });
        return joined;
      } catch (err: any) {
        const msg = err?.message || 'This room may have expired or is already full.';
        if (isRoomClosedErrorMessage(msg)) {
          setInviteStatuses((prev) => ({
            ...prev,
            [messageId]: { state: 'closed', rawStatus: 'closed' },
          }));
        }
        setChatError(msg);
        return null;
      } finally {
        setJoiningInviteId(null);
      }
    },
    [userId]
  );

  // Merged, sorted friends conversation list (excluding blocked users)
  const conversations = useMemo<ChatFriendItem[]>(() => {
    const blockedSet = new Set(blockedUserIds);
    return (friendsRaw || [])
      .filter((f) => !blockedSet.has(String(f.trainerId)))
      .map((f) => {
        const summary = summariesByFriend[f.trainerId];
        const livePresence = presenceMap[f.trainerId];
        const presenceStatus: 'online' | 'in_game' | 'offline' =
          livePresence?.status ||
          (f.presenceStatus === 'in_game'
            ? 'in_game'
            : f.presenceStatus === 'online'
              ? 'online'
              : 'offline');
        const preview =
          summary?.last_message_type === 'room_invite'
            ? `Room Invite • ${summary.last_invite_payload?.label || 'Match'}`
            : summary?.last_message_body || null;
        return {
          trainerId: f.trainerId,
          trainerCode: f.trainerCode || 'TRN-000000',
          username: f.username || null,
          displayName: f.displayName || f.username || 'Trainer',
          avatarUrl: f.avatarUrl,
          partnerName: f.partnerName || 'Pikachu',
          level: Number(f.level || 1),
          presenceStatus,
          currentGameMode: f.currentGameMode || null,
          activity: livePresence?.activity || null,
          lastMessagePreview: preview,
          lastMessageType: summary?.last_message_type || null,
          lastMessageAt: summary?.last_created_at || null,
          unreadCount: Number(summary?.unread_count || 0),
        };
      })
      .sort((a, b) => {
        const ta = a.lastMessageAt ? new Date(a.lastMessageAt).getTime() : 0;
        const tb = b.lastMessageAt ? new Date(b.lastMessageAt).getTime() : 0;
        if (tb !== ta) return tb - ta;
        const rank = (s: string) => (s === 'in_game' ? 2 : s === 'online' ? 1 : 0);
        if (rank(b.presenceStatus) !== rank(a.presenceStatus)) {
          return rank(b.presenceStatus) - rank(a.presenceStatus);
        }
        return a.displayName.localeCompare(b.displayName);
      });
  }, [friendsRaw, summariesByFriend, presenceMap, blockedUserIds]);

  const totalUnreadCount = useMemo(
    () => conversations.reduce((sum, c) => sum + c.unreadCount, 0),
    [conversations]
  );

  const activeFriend = useMemo(
    () => conversations.find((c) => c.trainerId === activeFriendId) || null,
    [conversations, activeFriendId]
  );

  return {
    conversations,
    activeFriend,
    totalUnreadCount,
    messages,
    inviteStatuses,
    loadingFriends,
    loadingMessages,
    loadingEarlier,
    hasMoreMessages,
    migrationPending,
    sending,
    cooldownRemainingMs,
    blockedUserIds,
    sendingInvite,
    joiningInviteId,
    friendIsTyping,
    chatError,
    clearError: () => setChatError(null),
    refreshConversations,
    loadEarlierMessages,
    handleSendText,
    handleSendRoomInvite,
    handleEnterHostInvite,
    handleJoinInvite,
    handleBlockUser,
    handleReportUser,
    notifyTyping,
  };
}
