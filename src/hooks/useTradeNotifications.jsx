import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  deduplicateNotifications,
  loadTradeNotifications,
  markAllTradeNotificationsRead,
  markTradeNotificationRead,
  normalizeTradeNotification,
  subscribeTradeNotifications,
} from '../services/pokeexchangeService.js';
import { useAuth } from './useAuth.jsx';
import { usePokemonStorage } from './usePokemonStorage.jsx';
import { invalidateOwnedPokemonCache } from '../utils/unifiedCollection.js';
import { playSound } from '../services/soundManager.js';

const TradeNotificationsContext = createContext(null);

export function TradeNotificationsProvider({ children }) {
  const { user, isRegistered } = useAuth();
  const { refreshStorage } = usePokemonStorage();

  const [notifications, setNotifications] = useState([]);
  const [activeToast, setActiveToast] = useState(null);
  const [loading, setLoading] = useState(false);

  const seenToastIdsRef = useRef(new Set());
  const toastTimerRef = useRef(null);

  const showToastForNotification = useCallback((notif) => {
    if (!notif?.id) return;
    const dedupKey = notif.sourceTradeRef || notif.id;
    if (seenToastIdsRef.current.has(dedupKey)) return;
    seenToastIdsRef.current.add(dedupKey);

    setActiveToast(notif);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setActiveToast((cur) => (cur?.id === notif.id ? null : cur));
    }, 9000);
  }, []);

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setActiveToast(null);
  }, []);

  const refreshNotifications = useCallback(
    async ({ announceUnread = false } = {}) => {
      setLoading(true);
      try {
        const list = await loadTradeNotifications({
          userId: user?.id,
          isRegistered,
        });
        setNotifications(list);

        if (announceUnread) {
          const newestUnread = list.find((n) => !n.isRead);
          if (newestUnread) {
            showToastForNotification(newestUnread);
          }
        }
        return list;
      } finally {
        setLoading(false);
      }
    },
    [user?.id, isRegistered, showToastForNotification]
  );

  // Load notifications on login / account switch (delivers offline trade notifications immediately!)
  useEffect(() => {
    seenToastIdsRef.current = new Set();
    setActiveToast(null);
    let mounted = true;

    (async () => {
      const list = await refreshNotifications({ announceUnread: true });
      if (!mounted) return;
      // If the user has unread remote trade completions that happened while offline, sync their PokéBox too
      if (isRegistered && user?.id && list.some((n) => !n.isRead)) {
        refreshStorage?.();
      }
    })();

    return () => {
      mounted = false;
    };
  }, [user?.id, isRegistered, refreshNotifications, refreshStorage]);

  // Realtime subscription + lightweight fallback sync for authenticated users
  useEffect(() => {
    if (!isRegistered || !user?.id) return undefined;

    const handleIncoming = (incoming) => {
      const norm = normalizeTradeNotification(incoming);
      if (!norm) return;
      let wasNew = false;
      setNotifications((prev) => {
        const alreadyHas = prev.some(
          (item) =>
            item.id === norm.id ||
            (norm.sourceTradeRef && item.sourceTradeRef === norm.sourceTradeRef)
        );
        if (alreadyHas) return prev;
        wasNew = true;
        return deduplicateNotifications([norm, ...prev]);
      });

      if (wasNew || !norm.isRead) {
        playSound(norm.evolvedInto ? 'trade.evolution' : 'trade.completed', {
          dedupeKey: `trade-notif:${norm.id || norm.sourceTradeRef}`,
        });
        showToastForNotification(norm);
        // Immediately invalidate owned cache & pull updated caught_pokemon ownership from Supabase
        invalidateOwnedPokemonCache(user.id);
        refreshStorage?.();
      }
    };

    const unsubscribe = subscribeTradeNotifications(user.id, handleIncoming);

    const onFocus = () => {
      refreshNotifications({ announceUnread: true });
    };
    window.addEventListener('focus', onFocus);

    const pollId = window.setInterval(async () => {
      const latest = await loadTradeNotifications({ userId: user.id, isRegistered: true });
      setNotifications((prev) => {
        const prevKeys = new Set(prev.map((n) => n.sourceTradeRef || n.id));
        const brandNew = latest.find((n) => !n.isRead && !prevKeys.has(n.sourceTradeRef || n.id));
        if (brandNew) {
          showToastForNotification(brandNew);
          refreshStorage?.();
        }
        return latest;
      });
    }, 15000);

    return () => {
      unsubscribe?.();
      window.removeEventListener('focus', onFocus);
      window.clearInterval(pollId);
    };
  }, [isRegistered, user?.id, showToastForNotification, refreshNotifications, refreshStorage]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const pushNotification = useCallback(
    (rawNotif) => {
      const norm = normalizeTradeNotification(rawNotif);
      if (!norm) return;
      setNotifications((prev) => deduplicateNotifications([norm, ...prev]));
      showToastForNotification(norm);
    },
    [showToastForNotification]
  );

  const markAsRead = useCallback(
    async (notificationId) => {
      if (!notificationId) return;
      const nowIso = new Date().toISOString();
      setNotifications((prev) =>
        prev.map((n) => (n.id === notificationId ? { ...n, isRead: true, readAt: nowIso } : n))
      );
      setActiveToast((cur) => (cur?.id === notificationId ? null : cur));
      await markTradeNotificationRead({
        notificationId,
        userId: user?.id,
        isRegistered,
      });
    },
    [user?.id, isRegistered]
  );

  const markAllAsRead = useCallback(async () => {
    const nowIso = new Date().toISOString();
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true, readAt: nowIso })));
    dismissToast();
    await markAllTradeNotificationsRead({
      userId: user?.id,
      isRegistered,
    });
  }, [user?.id, isRegistered, dismissToast]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.isRead).length,
    [notifications]
  );

  const value = useMemo(
    () => ({
      notifications,
      unreadCount,
      activeToast,
      loading,
      dismissToast,
      markAsRead,
      markAllAsRead,
      refreshNotifications,
      pushNotification,
    }),
    [
      notifications,
      unreadCount,
      activeToast,
      loading,
      dismissToast,
      markAsRead,
      markAllAsRead,
      refreshNotifications,
      pushNotification,
    ]
  );

  return (
    <TradeNotificationsContext.Provider value={value}>
      {children}
    </TradeNotificationsContext.Provider>
  );
}

export function useTradeNotifications() {
  const ctx = useContext(TradeNotificationsContext);
  if (!ctx) {
    return {
      notifications: [],
      unreadCount: 0,
      activeToast: null,
      loading: false,
      dismissToast: () => {},
      markAsRead: async () => {},
      markAllAsRead: async () => {},
      refreshNotifications: async () => [],
      pushNotification: () => {},
    };
  }
  return ctx;
}
