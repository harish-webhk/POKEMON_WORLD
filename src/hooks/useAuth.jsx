import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import {
  dedupeFetch,
  readCachedTrainerProfile,
  writeCachedTrainerProfile,
} from '../lib/fastCache.ts';
import { isSupabaseConfigured, supabase } from '../services/supabaseClient.js';
import {
  completePlayerOnboarding,
  ensureMyTrainerProfile,
  fetchPlayerProfile,
  linkAnonymousGuestToEmail,
  parseAuthCallbackError,
  resendVerificationEmail,
  sendPasswordResetEmail,
  signInWithEmail,
  signOut as authSignOut,
  signUpWithEmail,
  updatePassword as authUpdatePassword,
  updatePlayerProfile,
  updateTrainerUsername,
} from '../services/authService.js';
import {
  clearGuestProgressionStore,
  linkGuestProgressionToServerAccount,
} from '../services/progressionService.js';
import {
  clearGuestSession,
  getOrCreateGuestSession,
  hasEligibleGuestProgress,
  loadGuestSession,
  recordGuestMatchResult,
  updateGuestProfile as updateStoredGuestProfile,
} from '../services/guestSession.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(() => readCachedTrainerProfile());
  const [guestSession, setGuestSession] = useState(() => getOrCreateGuestSession());
  const [pendingGuestMigration, setPendingGuestMigration] = useState(null);
  const [loading, setLoading] = useState(isSupabaseConfigured());
  const [profileLoading, setProfileLoading] = useState(false);
  const [passwordRecoveryMode, setPasswordRecoveryMode] = useState(false);
  const [authError, setAuthError] = useState(null);
  const [authCallbackError, setAuthCallbackError] = useState(() => parseAuthCallbackError());

  const loadProfileForUser = useCallback(async (userId, { background = false } = {}) => {
    if (!userId || !isSupabaseConfigured()) {
      setProfile(null);
      return null;
    }
    const cached = readCachedTrainerProfile(userId);
    if (cached) {
      setProfile((prev) => prev || cached);
    }
    if (!background && !cached) {
      setProfileLoading(true);
    }
    try {
      const data = await dedupeFetch(`auth:profile:${userId}`, async () => {
        let fetched = await fetchPlayerProfile(userId);
        if (!fetched) {
          try {
            fetched = await ensureMyTrainerProfile();
          } catch {
            // Graceful fallback if ensure_my_trainer_profile RPC is pending
          }
        }
        return fetched || null;
      });
      setProfile(data || null);
      if (data) writeCachedTrainerProfile(userId, data);
      return data || null;
    } catch (err) {
      setAuthError(err.message);
      return cached || null;
    } finally {
      if (!background && !cached) {
        setProfileLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured() || !supabase) {
      setLoading(false);
      return;
    }

    let mounted = true;

    supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (!mounted) return;
        if (error) {
          setAuthError(error.message);
        }
        const currentSession = data?.session || null;
        setSession(currentSession);
        // Non-blocking boot: release auth loading as soon as local session is read!
        // Cached profile renders immediately on frame 1 while remote profile refreshes silently.
        if (currentSession?.user?.id) {
          const cached = readCachedTrainerProfile(currentSession.user.id);
          if (cached) {
            setProfile(cached);
            setLoading(false);
            void loadProfileForUser(currentSession.user.id, { background: true });
          } else {
            setLoading(false);
            void loadProfileForUser(currentSession.user.id, { background: false });
          }
        } else {
          writeCachedTrainerProfile(null, null);
          setProfile(null);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (mounted) {
          setAuthError(err.message);
          setLoading(false);
        }
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!mounted) return;
      if (event === 'PASSWORD_RECOVERY') {
        setPasswordRecoveryMode(true);
      }
      setSession(nextSession || null);
      if (nextSession?.user?.id) {
        void loadProfileForUser(nextSession.user.id, { background: true });
      } else {
        writeCachedTrainerProfile(null, null);
        setProfile(null);
      }
    });

    return () => {
      mounted = false;
      subscription?.unsubscribe();
    };
  }, [loadProfileForUser]);

  const signIn = useCallback(async (credentials) => {
    setAuthError(null);
    const snapshotGuest = loadGuestSession();
    const data = await signInWithEmail(credentials);
    if (data?.user?.id) {
      const loadedProfile = await loadProfileForUser(data.user.id);
      if (snapshotGuest && hasEligibleGuestProgress(snapshotGuest)) {
        if (loadedProfile?.onboarding_completed) {
          // Existing registered account: NEVER overwrite profile/history automatically;
          // offer optional review/acknowledgement banner without touching saved DB data.
          setPendingGuestMigration(snapshotGuest);
        } else {
          // Un-onboarded account: keep guest snapshot ready to prefill onboarding
          setPendingGuestMigration(snapshotGuest);
        }
      }
    }
    return data;
  }, [loadProfileForUser]);

  const signUp = useCallback(async (credentials) => {
    setAuthError(null);
    const snapshotGuest = loadGuestSession();
    // If backed by an active Supabase anonymous user, attempt native account linking first
    if (session?.user?.is_anonymous) {
      const linked = await linkAnonymousGuestToEmail(credentials);
      if (snapshotGuest && hasEligibleGuestProgress(snapshotGuest)) {
        setPendingGuestMigration(snapshotGuest);
      }
      return linked;
    }
    const data = await signUpWithEmail(credentials);
    if (snapshotGuest && hasEligibleGuestProgress(snapshotGuest)) {
      setPendingGuestMigration(snapshotGuest);
    }
    if (data?.session?.user?.id) {
      await loadProfileForUser(data.session.user.id);
    }
    return data;
  }, [loadProfileForUser, session?.user?.is_anonymous]);

  const signOut = useCallback(async () => {
    setAuthError(null);
    if (isSupabaseConfigured() && session) {
      await authSignOut();
    }
    setSession(null);
    setProfile(null);
    writeCachedTrainerProfile(null, null);
    setPasswordRecoveryMode(false);
    setPendingGuestMigration(null);
    // Ensure visitor remains safely in a clean guest identity after signing out
    const freshGuest = getOrCreateGuestSession({ entryChosen: true });
    setGuestSession(freshGuest);
  }, [session]);

  const resetPassword = useCallback(async (email) => {
    setAuthError(null);
    await sendPasswordResetEmail(email);
  }, []);

  const resendVerification = useCallback(async (email) => {
    setAuthError(null);
    return resendVerificationEmail(email);
  }, []);

  const updatePassword = useCallback(async (newPassword) => {
    setAuthError(null);
    const res = await authUpdatePassword(newPassword);
    setPasswordRecoveryMode(false);
    return res;
  }, []);

  const completeOnboarding = useCallback(async (payload) => {
    const updated = await completePlayerOnboarding(payload);
    setProfile(updated);
    if (updated?.id) writeCachedTrainerProfile(updated.id, updated);
    // Transfer any guest starter/XP/collection safely & idempotently before clearing local store
    try {
      await linkGuestProgressionToServerAccount();
    } catch {
      // Do not fail account onboarding if guest linking was already claimed or RPC pending
    }
    // Consume eligible guest session cleanly once permanent account onboarding succeeds
    clearGuestSession();
    clearGuestProgressionStore();
    setPendingGuestMigration(null);
    setGuestSession(null);
    return updated;
  }, []);

  const updateProfile = useCallback(async (payload) => {
    const updated = await updatePlayerProfile(payload);
    setProfile(updated);
    if (updated?.id) writeCachedTrainerProfile(updated.id, updated);
    return updated;
  }, []);

  const updateUsername = useCallback(async (newUsername) => {
    const updated = await updateTrainerUsername(newUsername);
    setProfile(updated);
    if (updated?.id) writeCachedTrainerProfile(updated.id, updated);
    return updated;
  }, []);

  const importPendingGuestProgression = useCallback(async () => {
    const linked = await linkGuestProgressionToServerAccount();
    clearGuestSession();
    clearGuestProgressionStore();
    setPendingGuestMigration(null);
    return linked;
  }, []);

  const continueAsGuest = useCallback(() => {
    const ensured = getOrCreateGuestSession({ entryChosen: true });
    setGuestSession(ensured);
    return ensured;
  }, []);

  const updateGuestIdentity = useCallback((payload) => {
    const updated = updateStoredGuestProfile(payload);
    setGuestSession(updated);
    return updated;
  }, []);

  const recordGuestResult = useCallback((result) => {
    const updated = recordGuestMatchResult(result);
    setGuestSession(updated);
    return updated;
  }, []);

  const dismissGuestMigration = useCallback(() => {
    clearGuestSession();
    setPendingGuestMigration(null);
  }, []);

  const resetGuestIdentity = useCallback(() => {
    clearGuestSession();
    const fresh = getOrCreateGuestSession({ entryChosen: true });
    setGuestSession(fresh);
    return fresh;
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!session?.user?.id) return null;
    return loadProfileForUser(session.user.id);
  }, [session?.user?.id, loadProfileForUser]);

  const user = session?.user || null;
  const isAuthenticated = Boolean(user);
  const isAnonymousSupabaseUser = Boolean(user?.is_anonymous);
  const isRegistered = Boolean(user && !user.is_anonymous);
  const isGuest = !isRegistered;
  const needsOnboarding = Boolean(
    isRegistered && !profileLoading && (!profile || !profile.onboarding_completed)
  );

  const activeTrainer = isRegistered
    ? {
        id: user.id,
        displayName: profile?.display_name || 'Trainer',
        username: profile?.username || null,
        avatarKey: profile?.avatar_key || 'pikachu',
        avatarUrl: profile?.avatar_url || null,
        isGuest: false,
      }
    : {
        id: guestSession?.id || 'guest_session',
        displayName: guestSession?.displayName || 'Trainer_4821',
        username: null,
        avatarKey: guestSession?.avatarKey || 'pikachu',
        avatarUrl: guestSession?.avatarUrl || null,
        isGuest: true,
      };

  return (
    <AuthContext.Provider
      value={{
        session,
        user,
        profile,
        guestSession,
        pendingGuestMigration,
        activeTrainer,
        loading,
        profileLoading,
        authError,
        authCallbackError,
        clearAuthCallbackError: () => setAuthCallbackError(null),
        passwordRecoveryMode,
        isAuthenticated,
        isRegistered,
        isGuest,
        isAnonymousSupabaseUser,
        needsOnboarding,
        signIn,
        signUp,
        signOut,
        resetPassword,
        resendVerification,
        updatePassword,
        completeOnboarding,
        updateProfile,
        updateUsername,
        importPendingGuestProgression,
        refreshProfile,
        continueAsGuest,
        updateGuestIdentity,
        recordGuestResult,
        dismissGuestMigration,
        resetGuestIdentity,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
