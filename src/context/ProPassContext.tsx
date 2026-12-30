import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { useAuth } from '../hooks/useAuth.jsx';
import { isSupabaseConfigured, supabase } from '../services/supabaseClient.js';
import { playSound } from '../services/soundManager.js';
import {
  PAYEE_NAME,
  PRO_PASS_PRICE_INR,
  QR_IMAGE_PATH,
  UPI_DEEP_LINK,
  UPI_ID,
  isDevProBypassEnabled,
  isValidUtrNumber,
  normalizeUtrNumber,
} from '../config/proPass.ts';

export {
  PAYEE_NAME,
  PRO_PASS_PRICE_INR,
  QR_IMAGE_PATH,
  UPI_DEEP_LINK,
  UPI_ID,
  isDevProBypassEnabled,
  isValidUtrNumber,
  normalizeUtrNumber,
};

export const PRO_PASS_STORAGE_KEY = 'poke_legends_pro_pass';
export const PRO_PASS_PENDING_STORAGE_KEY = 'poke_legends_pro_pass_pending';

export const PRO_FEATURE_LABELS: Record<string, string> = {
  pokedraft: 'PokéDraft Competitive Mode',
  pokeauction: 'PokéAuction Live Bidding',
  trainer_profile: 'Trainer Profile, Levels & Badges',
  community_hub: 'Community Hub & Rivals',
  global_chat: 'Global Trainer Chat',
  friends: 'Friends List & Invites',
  online_matches: 'Online Matches with Friends',
  gauntlet_race: 'Online 1v1 Gauntlet Seed Race',
};

export type ProSource = 'paid' | 'gifted' | 'owner' | null;
export type SupporterTier = 'supporter' | 'patron' | 'founder' | null;

export interface ProPassPendingRequest {
  id?: string | null;
  utrNumber: string;
  trainerHandle?: string | null;
  amountInr: number;
  upiId: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
  syncedToServer?: boolean;
}

export interface UpgradeModalState {
  open: boolean;
  featureName: string | null;
  mode: 'gate' | 'checkout';
}

export interface ProPassContextValue {
  isProUser: boolean;
  isAdmin: boolean;
  proSource: ProSource;
  supporterTier: SupporterTier;
  totalDonatedInr: number;
  proUnlockedAt: string | null;
  paymentRef: string | null;
  razorpayPaymentId: string | null;
  loadingStatus: boolean;
  pendingRequest: ProPassPendingRequest | null;
  unlocking: boolean;
  submittingUtr: boolean;
  devBypassEnabled: boolean;
  lastRequestedFeature: string | null;
  upgradeModalState: UpgradeModalState;
  refreshProStatus: () => Promise<{
    isPro: boolean;
    isAdmin: boolean;
    proSource: ProSource;
  }>;
  submitUpiVerification: (payload: {
    utrNumber: string;
    trainerHandle?: string;
  }) => Promise<{
    ok: boolean;
    error?: string;
    request?: ProPassPendingRequest;
    syncedToServer?: boolean;
  }>;
  unlockProPass: (paymentMeta?: {
    paymentRef?: string;
    method?: string;
    upiId?: string;
  }) => Promise<{
    ok: boolean;
    isPro: boolean;
    proUnlockedAt: string;
    paymentRef: string;
    syncedToServer: boolean;
  }>;
  openUpgradeModal: (featureName?: string | null, mode?: 'gate' | 'checkout') => void;
  closeUpgradeModal: () => void;
  checkProAccess: (
    featureKey: string,
    options?: {
      featureLabel?: string;
      onNavigate?: (route: string, param?: any) => void;
      preferPage?: boolean;
    }
  ) => boolean;
}

function readStoredPendingRequest(): ProPassPendingRequest | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(PRO_PASS_PENDING_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.utrNumber) return null;
    return {
      id: parsed.id || null,
      utrNumber: String(parsed.utrNumber),
      trainerHandle: parsed.trainerHandle || null,
      amountInr: Number(parsed.amountInr || PRO_PASS_PRICE_INR),
      upiId: String(parsed.upiId || UPI_ID),
      status:
        parsed.status === 'approved' || parsed.status === 'rejected'
          ? parsed.status
          : 'pending',
      createdAt: String(parsed.createdAt || new Date().toISOString()),
      syncedToServer: Boolean(parsed.syncedToServer),
    };
  } catch {
    return null;
  }
}

function writeStoredPendingRequest(req: ProPassPendingRequest | null): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    if (!req) {
      window.localStorage.removeItem(PRO_PASS_PENDING_STORAGE_KEY);
    } else {
      window.localStorage.setItem(PRO_PASS_PENDING_STORAGE_KEY, JSON.stringify(req));
    }
  } catch {
    // Ignore storage quota errors
  }
}

const DEFAULT_PRO_PASS_CONTEXT: ProPassContextValue = {
  isProUser: true,
  isAdmin: false,
  proSource: null,
  supporterTier: null,
  totalDonatedInr: 0,
  proUnlockedAt: null,
  paymentRef: null,
  razorpayPaymentId: null,
  loadingStatus: false,
  pendingRequest: null,
  unlocking: false,
  submittingUtr: false,
  devBypassEnabled: false,
  lastRequestedFeature: null,
  upgradeModalState: { open: false, featureName: null, mode: 'gate' },
  refreshProStatus: async () => ({ isPro: true, isAdmin: false, proSource: null }),
  submitUpiVerification: async () => ({
    ok: false,
    error: 'ProPassProvider is not mounted.',
  }),
  unlockProPass: async () => ({
    ok: true,
    isPro: true,
    proUnlockedAt: new Date().toISOString(),
    paymentRef: 'FREE_EDITION',
    syncedToServer: false,
  }),
  openUpgradeModal: () => {},
  closeUpgradeModal: () => {},
  checkProAccess: () => true,
};

const ProPassContext = createContext<ProPassContextValue | null>(null);

export function ProPassProvider({
  children,
  initialPro,
  initialAdmin,
  initialPendingRequest,
  initialModalState,
}: {
  children: React.ReactNode;
  initialPro?: boolean;
  initialAdmin?: boolean;
  initialPendingRequest?: ProPassPendingRequest | null;
  initialModalState?: UpgradeModalState;
}) {
  const auth = useAuth();
  const userId = auth?.user?.id || null;
  const profile = auth?.profile || null;

  const devBypassEnabled = useMemo(() => isDevProBypassEnabled(), []);

  // 100% Free Edition: every game mode is unlocked for all trainers.
  // Server entitlement still syncs `is_admin` (for /admin) and purely cosmetic supporter flair.
  const [serverEntitlement, setServerEntitlement] = useState<{
    isPro: boolean;
    isAdmin: boolean;
    proSource: ProSource;
    supporterTier: SupporterTier;
    totalDonatedInr: number;
    proUnlockedAt: string | null;
    paymentRef: string | null;
    razorpayPaymentId: string | null;
  }>(() => ({
    isPro: true,
    isAdmin: Boolean(initialAdmin),
    proSource: initialAdmin ? 'owner' : initialPro ? 'paid' : null,
    supporterTier: null,
    totalDonatedInr: 0,
    proUnlockedAt: initialPro || initialAdmin ? new Date().toISOString() : null,
    paymentRef: initialPro || initialAdmin ? 'FREE_EDITION' : null,
    razorpayPaymentId: null,
  }));

  const [devSessionUnlocked, setDevSessionUnlocked] = useState(false);
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [pendingRequest, setPendingRequest] = useState<ProPassPendingRequest | null>(() => {
    if (initialPendingRequest !== undefined) return initialPendingRequest;
    return readStoredPendingRequest();
  });

  const [unlocking, setUnlocking] = useState(false);
  const [submittingUtr, setSubmittingUtr] = useState(false);
  const [lastRequestedFeature, setLastRequestedFeature] = useState<string | null>(null);
  const [upgradeModalState, setUpgradeModalState] = useState<UpgradeModalState>(
    initialModalState || {
      open: false,
      featureName: null,
      mode: 'gate',
    }
  );

  const refreshProStatus = useCallback(async () => {
    if (typeof initialPro === 'boolean' || typeof initialAdmin === 'boolean') {
      const adminFlag = Boolean(initialAdmin);
      const proFlag = Boolean(initialPro || adminFlag);
      return {
        isPro: proFlag,
        isAdmin: adminFlag,
        proSource: (adminFlag ? 'owner' : proFlag ? 'paid' : null) as ProSource,
      };
    }

    if (!isSupabaseConfigured() || !supabase || !userId) {
      setServerEntitlement({
        isPro: true,
        isAdmin: false,
        proSource: null,
        supporterTier: null,
        totalDonatedInr: 0,
        proUnlockedAt: null,
        paymentRef: null,
        razorpayPaymentId: null,
      });
      return { isPro: true, isAdmin: false, proSource: null as ProSource };
    }

    setLoadingStatus(true);
    try {
      const { data, error } = await supabase
        .from('player_profiles')
        .select(
          'is_pro, is_admin, pro_source, pro_unlocked_at, pro_payment_ref, razorpay_payment_id, supporter_tier, total_donated_inr'
        )
        .eq('id', userId)
        .maybeSingle();

      if (!error && data) {
        const nextAdmin = Boolean(data.is_admin);
        const nextSource: ProSource =
          data.pro_source === 'paid' ||
          data.pro_source === 'gifted' ||
          data.pro_source === 'owner'
            ? data.pro_source
            : nextAdmin
              ? 'owner'
              : null;
        const nextTier: SupporterTier =
          data.supporter_tier === 'founder' ||
          data.supporter_tier === 'patron' ||
          data.supporter_tier === 'supporter'
            ? data.supporter_tier
            : null;

        setServerEntitlement({
          isPro: true,
          isAdmin: nextAdmin,
          proSource: nextSource,
          supporterTier: nextTier,
          totalDonatedInr: Number(data.total_donated_inr || 0),
          proUnlockedAt: data.pro_unlocked_at || null,
          paymentRef: data.razorpay_payment_id || data.pro_payment_ref || null,
          razorpayPaymentId: data.razorpay_payment_id || null,
        });

        if (typeof auth?.refreshProfile === 'function') {
          auth.refreshProfile().catch(() => {});
        }

        return { isPro: true, isAdmin: nextAdmin, proSource: nextSource };
      }
    } catch {
      // Fallback to profile snapshot already loaded by useAuth
    } finally {
      setLoadingStatus(false);
    }

    const fallbackAdmin = Boolean(profile?.is_admin);
    return {
      isPro: true,
      isAdmin: fallbackAdmin,
      proSource: (profile?.pro_source || (fallbackAdmin ? 'owner' : null)) as ProSource,
    };
  }, [initialPro, initialAdmin, userId, profile, auth]);

  // Re-sync authoritative entitlement whenever auth user/profile changes
  useEffect(() => {
    if (typeof initialPro === 'boolean' || typeof initialAdmin === 'boolean') return;

    if (!userId) {
      setServerEntitlement({
        isPro: false,
        isAdmin: false,
        proSource: null,
        proUnlockedAt: null,
        paymentRef: null,
        razorpayPaymentId: null,
      });
      return;
    }

    // Hydrate immediately from auth.profile while fetching fresh server columns
    if (profile) {
      const pAdmin = Boolean(profile.is_admin);
      const pPro = Boolean(profile.is_pro || pAdmin);
      setServerEntitlement((prev) => ({
        isPro: pPro || prev.isPro,
        isAdmin: pAdmin || prev.isAdmin,
        proSource: (profile.pro_source || prev.proSource || (pAdmin ? 'owner' : null)) as ProSource,
        proUnlockedAt: profile.pro_unlocked_at || prev.proUnlockedAt,
        paymentRef: profile.razorpay_payment_id || profile.pro_payment_ref || prev.paymentRef,
        razorpayPaymentId: profile.razorpay_payment_id || prev.razorpayPaymentId,
      }));
    }

    refreshProStatus();
  }, [initialPro, initialAdmin, userId, profile?.is_pro, profile?.is_admin]);

  // Fetch latest pending UPI request from Supabase for signed-in user
  useEffect(() => {
    if (typeof initialPro === 'boolean' || typeof initialAdmin === 'boolean') return;
    if (!isSupabaseConfigured() || !supabase || !userId) return;
    let cancelled = false;

    supabase
      .from('pro_pass_requests')
      .select('id, utr_number, trainer_handle, amount_inr, upi_id, status, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()
      .then(({ data, error }) => {
        if (cancelled || error || !data) return;
        if (data.status === 'approved') {
          refreshProStatus();
        } else if (data.status === 'pending') {
          const nextPending: ProPassPendingRequest = {
            id: data.id,
            utrNumber: data.utr_number,
            trainerHandle: data.trainer_handle,
            amountInr: Number(data.amount_inr || PRO_PASS_PRICE_INR),
            upiId: data.upi_id || UPI_ID,
            status: 'pending',
            createdAt: data.created_at || new Date().toISOString(),
            syncedToServer: true,
          };
          setPendingRequest(nextPending);
          writeStoredPendingRequest(nextPending);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [initialPro, initialAdmin, userId, refreshProStatus]);

  const isAdmin = Boolean(serverEntitlement.isAdmin || profile?.is_admin);
  // 100% Free Edition: every feature & mode is permanently unlocked for all trainers
  const isProUser = true;
  const supporterTier: SupporterTier =
    serverEntitlement.supporterTier || (profile?.supporter_tier as SupporterTier) || null;
  const totalDonatedInr = Number(
    serverEntitlement.totalDonatedInr || profile?.total_donated_inr || 0
  );

  const openUpgradeModal = useCallback(
    (featureName: string | null = null, mode: 'gate' | 'checkout' = 'gate') => {
      if (featureName) {
        setLastRequestedFeature(featureName);
      }
      setUpgradeModalState({
        open: true,
        featureName: featureName || null,
        mode,
      });
    },
    []
  );

  const closeUpgradeModal = useCallback(() => {
    setUpgradeModalState((prev) => ({ ...prev, open: false }));
  }, []);

  const submitUpiVerification = useCallback(
    async ({
      utrNumber,
      trainerHandle,
    }: {
      utrNumber: string;
      trainerHandle?: string;
    }) => {
      const cleaned = normalizeUtrNumber(utrNumber);
      if (!isValidUtrNumber(cleaned)) {
        return {
          ok: false,
          error: 'Enter a valid 12-digit UPI UTR / Reference number from your payment receipt.',
        };
      }

      setSubmittingUtr(true);
      const cleanHandle = (trainerHandle || '').trim() || null;
      const nowIso = new Date().toISOString();
      let syncedToServer = false;
      let requestId: string | null = null;
      let serverError: string | null = null;

      if (isSupabaseConfigured() && supabase && userId) {
        try {
          const { data: rpcData, error: rpcErr } = await supabase.rpc(
            'submit_pro_pass_upi_request',
            {
              p_utr_number: cleaned,
              p_trainer_handle: cleanHandle,
              p_amount_inr: PRO_PASS_PRICE_INR,
            }
          );

          if (!rpcErr && rpcData) {
            syncedToServer = true;
            requestId = rpcData.id || null;
          } else {
            const { data: insertData, error: insertErr } = await supabase
              .from('pro_pass_requests')
              .insert({
                user_id: userId,
                trainer_handle: cleanHandle,
                utr_number: cleaned,
                amount_inr: PRO_PASS_PRICE_INR,
                upi_id: UPI_ID,
                status: 'pending',
              })
              .select('id')
              .maybeSingle();

            if (!insertErr) {
              syncedToServer = true;
              requestId = insertData?.id || null;
            } else if (
              insertErr.code === '23505' ||
              String(insertErr.message || '').toLowerCase().includes('already been submitted')
            ) {
              serverError = 'This 12-digit UTR number has already been submitted.';
            }
          }
        } catch {
          // Graceful local pending fallback
        }
      }

      if (serverError) {
        setSubmittingUtr(false);
        return { ok: false, error: serverError };
      }

      const nextPending: ProPassPendingRequest = {
        id: requestId,
        utrNumber: cleaned,
        trainerHandle: cleanHandle,
        amountInr: PRO_PASS_PRICE_INR,
        upiId: UPI_ID,
        status: 'pending',
        createdAt: nowIso,
        syncedToServer,
      };

      setPendingRequest(nextPending);
      writeStoredPendingRequest(nextPending);

      try {
        playSound('reward', { forceGesture: true });
      } catch {
        // Ignore audio errors
      }

      setSubmittingUtr(false);
      return {
        ok: true,
        request: nextPending,
        syncedToServer,
      };
    },
    [userId]
  );

  const unlockProPass = useCallback(
    async (paymentMeta?: { paymentRef?: string; method?: string; upiId?: string }) => {
      setUnlocking(true);
      const nowIso = new Date().toISOString();
      const paymentRef =
        paymentMeta?.paymentRef?.trim() ||
        `RZP_${Date.now().toString(36).toUpperCase()}`;

      if (devBypassEnabled && paymentMeta?.paymentRef === 'DEV_QA_LOCALHOST') {
        setDevSessionUnlocked(true);
      }

      setServerEntitlement((prev) => ({
        ...prev,
        isPro: true,
        proSource: prev.isAdmin ? 'owner' : 'paid',
        proUnlockedAt: nowIso,
        paymentRef,
        razorpayPaymentId: paymentRef.startsWith('pay_') ? paymentRef : prev.razorpayPaymentId,
      }));
      setPendingRequest(null);
      writeStoredPendingRequest(null);

      let syncedToServer = false;
      if (isSupabaseConfigured() && supabase && userId) {
        try {
          const res = await refreshProStatus();
          syncedToServer = res.isPro;
        } catch {
          // Keep optimistic state for verified callback
        }
      }

      try {
        playSound('reward', { forceGesture: true });
      } catch {
        // Ignore audio errors
      }

      setUpgradeModalState({ open: false, featureName: null, mode: 'gate' });
      setUnlocking(false);

      return {
        ok: true,
        isPro: true,
        proUnlockedAt: nowIso,
        paymentRef,
        syncedToServer,
      };
    },
    [devBypassEnabled, userId, refreshProStatus]
  );

  const checkProAccess = useCallback((): boolean => {
    // 100% Free Edition: never block or paywall any feature
    return true;
  }, []);

  const value = useMemo<ProPassContextValue>(
    () => ({
      isProUser,
      isAdmin,
      proSource: serverEntitlement.proSource || (isAdmin ? 'owner' : null),
      supporterTier,
      totalDonatedInr,
      proUnlockedAt: serverEntitlement.proUnlockedAt || profile?.pro_unlocked_at || null,
      paymentRef: serverEntitlement.paymentRef,
      razorpayPaymentId: serverEntitlement.razorpayPaymentId,
      loadingStatus,
      pendingRequest,
      unlocking,
      submittingUtr,
      devBypassEnabled,
      lastRequestedFeature,
      upgradeModalState,
      refreshProStatus,
      submitUpiVerification,
      unlockProPass,
      openUpgradeModal,
      closeUpgradeModal,
      checkProAccess,
    }),
    [
      isProUser,
      isAdmin,
      serverEntitlement,
      profile?.pro_unlocked_at,
      loadingStatus,
      pendingRequest,
      unlocking,
      submittingUtr,
      devBypassEnabled,
      lastRequestedFeature,
      upgradeModalState,
      refreshProStatus,
      submitUpiVerification,
      unlockProPass,
      openUpgradeModal,
      closeUpgradeModal,
      checkProAccess,
    ]
  );

  return <ProPassContext.Provider value={value}>{children}</ProPassContext.Provider>;
}

export function useProPass(): ProPassContextValue {
  const ctx = useContext(ProPassContext);
  return ctx || DEFAULT_PRO_PASS_CONTEXT;
}

export default ProPassContext;
