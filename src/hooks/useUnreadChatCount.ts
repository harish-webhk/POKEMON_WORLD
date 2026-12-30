import { useCallback, useEffect, useRef, useState } from 'react';
import { CHAT_READ_UPDATED_EVENT } from '../lib/friendsChatService.ts';
import { playSfx } from '../lib/audioEngine.ts';
import { isSupabaseConfigured, supabase } from '../services/supabaseClient.js';

export function isViewingSenderThread(
  senderId: string | null | undefined,
  activeChatFriendId?: string | null
): boolean {
  if (!senderId) return false;
  if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
    return false;
  }
  if (activeChatFriendId && String(activeChatFriendId) === String(senderId)) {
    return true;
  }
  if (typeof window !== 'undefined' && window.location?.pathname) {
    const cleanPath = String(window.location.pathname).replace(/\/+$/, '');
    if (cleanPath === `/friends/chat/${senderId}`) {
      return true;
    }
  }
  return false;
}

export function formatUnreadBadgeLabel(count: number): string {
  const n = Math.max(0, Math.floor(Number(count || 0)));
  if (n <= 0) return '';
  return n > 9 ? '9+' : String(n);
}

/**
 * Lightweight, free-tier-friendly global unread Friends Chat count hook.
 *  - Initial head-only count query on public.friend_messages (zero row payload).
 *  - Supabase Realtime Postgres Changes subscription for live INSERT + UPDATE sync.
 *  - Plays soft sfx-chat-ping only on genuinely new incoming messages outside the active open thread.
 *  - Cleans up channel and listeners cleanly on unmount / sign-out; defaults to 0 on errors or guest mode.
 */
export function useUnreadChatCount({
  userId,
  isRegistered,
  activeChatFriendId = null,
}: {
  userId?: string | null;
  isRegistered?: boolean;
  activeChatFriendId?: string | null;
}) {
  const [unreadCount, setUnreadCount] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const lastPingMsRef = useRef(0);
  const activeFriendRef = useRef<string | null>(activeChatFriendId || null);
  activeFriendRef.current = activeChatFriendId || null;

  const refreshUnreadCount = useCallback(async () => {
    if (!isRegistered || !userId || !isSupabaseConfigured() || !supabase) {
      setUnreadCount(0);
      setLoaded(true);
      return 0;
    }
    try {
      const { count, error } = await supabase
        .from('friend_messages')
        .select('id', { count: 'exact', head: true })
        .eq('receiver_id', userId)
        .is('read_at', null);

      if (error) {
        setUnreadCount(0);
        setLoaded(true);
        return 0;
      }
      const next = Math.max(0, Number(count || 0));
      setUnreadCount(next);
      setLoaded(true);
      return next;
    } catch {
      setUnreadCount(0);
      setLoaded(true);
      return 0;
    }
  }, [isRegistered, userId]);

  useEffect(() => {
    if (!isRegistered || !userId || !isSupabaseConfigured() || !supabase) {
      setUnreadCount(0);
      return undefined;
    }

    let disposed = false;
    void refreshUnreadCount();

    const channel = supabase
      .channel(`unread-chat-count:${userId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'friend_messages',
          filter: `receiver_id=eq.${userId}`,
        },
        (payload: any) => {
          if (disposed) return;
          const row = payload?.new;
          const senderId = row?.sender_id ? String(row.sender_id) : null;
          if (!senderId || senderId === userId) return;

          if (isViewingSenderThread(senderId, activeFriendRef.current)) {
            return;
          }

          setUnreadCount((prev) => prev + 1);
          const now = Date.now();
          if (now - lastPingMsRef.current > 1200) {
            lastPingMsRef.current = now;
            playSfx('sfx-chat-ping', { volumeScale: 0.65 });
          }
          void refreshUnreadCount();
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'friend_messages',
          filter: `receiver_id=eq.${userId}`,
        },
        () => {
          if (!disposed) {
            void refreshUnreadCount();
          }
        }
      )
      .subscribe();

    const handleLocalReadEvent = () => {
      if (!disposed) {
        void refreshUnreadCount();
      }
    };

    const handleVisibilityRefresh = () => {
      if (!disposed && typeof document !== 'undefined' && document.visibilityState === 'visible') {
        void refreshUnreadCount();
      }
    };

    if (typeof window !== 'undefined') {
      window.addEventListener(CHAT_READ_UPDATED_EVENT, handleLocalReadEvent);
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityRefresh);
    }

    return () => {
      disposed = true;
      if (typeof window !== 'undefined') {
        window.removeEventListener(CHAT_READ_UPDATED_EVENT, handleLocalReadEvent);
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityRefresh);
      }
      try {
        supabase.removeChannel(channel);
      } catch {
        // Ignore cleanup errors
      }
    };
  }, [isRegistered, userId, refreshUnreadCount]);

  return { unreadCount, loaded, refreshUnreadCount };
}
