import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Award,
  Check,
  Crown,
  Eye,
  Gamepad2,
  Globe2,
  Loader2,
  Lock,
  Mail,
  Medal,
  MessageSquare,
  Search,
  Send,
  Settings,
  Shield,
  Sparkles,
  Swords,
  Trophy,
  User,
  UserPlus,
  Users,
  X,
  Zap,
} from 'lucide-react';
import AudioControls from '../components/AudioControls.tsx';
import BackButton from '../components/BackButton.jsx';
import DraftHistoryPanel from '../components/draft/DraftHistoryPanel.jsx';
import HubSettingsCompanionModal from '../components/home/HubSettingsCompanionModal.tsx';
import {
  getSavedCompanionSettings,
  saveCompanionSettings,
} from '../components/home/PointerCompanion.tsx';
import SquadVsSquadModal from '../components/squad/SquadVsSquadModal.jsx';
import { useAuth } from '../hooks/useAuth.jsx';
import { usePokemonStorage } from '../hooks/usePokemonStorage.jsx';
import { useProgression } from '../hooks/useProgression.jsx';
import { formatUnreadBadgeLabel, useUnreadChatCount } from '../hooks/useUnreadChatCount.ts';
import { playSfx } from '../lib/audioEngine.ts';
import { playSound } from '../services/soundManager.js';
import { fetchCommunityFeaturedSquads } from '../services/squadChallengeService.js';
import {
  buildSquadChallenge3DPayload,
  preloadSquadChallengeSprites,
  saveSquadChallenge3DPayload,
} from '../squad/squadChallenge3DHandoff.ts';
import {
  COMMUNITY_GAME_MODES,
  createAndSendGameInvitation,
  fetchCommunityLeaderboard,
  fetchCommunitySocialBundle,
  formatGameModeBadge,
  formatGameModeLabel,
  respondFriendRequest,
  respondToGameInvitation,
  searchTrainers,
  sendFriendRequest,
  subscribeCommunityRealtime,
  updateTrainerPresence,
} from '../services/communityService.js';
import { fetchGauntletLeaderboard } from '../services/gauntletService.js';
import { fetchPokequizLeaderboard } from '../services/pokequizService.js';
import { fetchFriendConversationsSummary } from '../lib/friendsChatService.ts';

const FRIEND_TABS = [
  { id: 'all', label: 'All Friends' },
  { id: 'online', label: 'Online' },
  { id: 'in_game', label: 'In Game' },
  { id: 'pending', label: 'Pending' },
];

const LEADERBOARD_TABS = [
  { id: 'top_trainers', label: 'Top' },
  { id: 'highest_levels', label: 'Levels' },
  { id: 'battle_wins', label: 'Wins' },
  { id: 'win_rate', label: 'Rate' },
  { id: 'gauntlet', label: 'Gauntlet' },
  { id: 'pokequiz', label: 'Quiz' },
  { id: 'draft_history', label: 'Draft History' },
];

const COMMUNITY_BADGE_SHOWCASE = [
  {
    id: 'first_victory',
    name: 'First Victory',
    condition: 'Win 1 match in any mode',
    tone: 'amber',
    icon: Trophy,
  },
  {
    id: 'draft_master',
    name: 'Draft Champion',
    condition: 'Complete 10 PokéDraft matches',
    tone: 'cyan',
    icon: Swords,
  },
  {
    id: 'auction_champion',
    name: 'Auction Master',
    condition: 'Win 5 PokéAuction matches',
    tone: 'gold',
    icon: Crown,
  },
  {
    id: 'legendary_collector',
    name: 'Legendary Collector',
    condition: 'Own 3 Legendary or Mythical Pokémon',
    tone: 'purple',
    icon: Sparkles,
  },
  {
    id: 'friendship_builder',
    name: 'Friendship Builder',
    condition: 'Connect with 3 trainers',
    tone: 'emerald',
    icon: Users,
  },
  {
    id: 'pokemon_master',
    name: 'Pokémon Master',
    condition: 'Unlock 25 Pokémon in collection',
    tone: 'indigo',
    icon: Shield,
  },
];

const BADGE_TONE_CLASSES = {
  amber:
    'from-amber-500/30 via-amber-600/15 to-slate-950/90 border-amber-400/60 text-amber-300 shadow-[0_0_18px_rgba(245,158,11,0.28)]',
  cyan:
    'from-cyan-500/30 via-sky-600/15 to-slate-950/90 border-cyan-400/60 text-cyan-300 shadow-[0_0_18px_rgba(32,230,240,0.28)]',
  gold:
    'from-yellow-500/30 via-amber-600/15 to-slate-950/90 border-yellow-400/60 text-yellow-300 shadow-[0_0_18px_rgba(250,204,21,0.28)]',
  purple:
    'from-violet-500/30 via-purple-600/15 to-slate-950/90 border-violet-400/60 text-violet-300 shadow-[0_0_18px_rgba(167,139,250,0.28)]',
  emerald:
    'from-emerald-500/30 via-teal-600/15 to-slate-950/90 border-emerald-400/60 text-emerald-300 shadow-[0_0_18px_rgba(16,185,129,0.28)]',
  indigo:
    'from-indigo-500/30 via-blue-600/15 to-slate-950/90 border-indigo-400/60 text-indigo-300 shadow-[0_0_18px_rgba(99,102,241,0.28)]',
};

function getModePillClass(gameMode) {
  switch (String(gameMode || '').toLowerCase()) {
    case 'pokedraft':
      return 'bg-[#20E6F0]/15 border-[#20E6F0]/45 text-[#20E6F0]';
    case 'arena':
      return 'bg-violet-500/20 border-violet-400/45 text-violet-200';
    case 'pokeauction':
      return 'bg-teal-500/20 border-teal-400/45 text-teal-200';
    case 'scale':
      return 'bg-amber-500/20 border-amber-400/45 text-amber-200';
    default:
      return 'bg-cyan-500/15 border-cyan-400/40 text-cyan-200';
  }
}

export default function CommunityHubPage({ onNavigate }) {
  const { user, isRegistered, profile, activeTrainer } = useAuth();
  const { activeSquad = [], squadPower = 0 } = usePokemonStorage();
  const { bundle } = useProgression();

  const trainerHandle =
    profile?.username ||
    profile?.display_name ||
    user?.email?.split('@')[0] ||
    'Trainer';
  const trainerLevel = Number(profile?.level || bundle?.progression?.level || 1);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searchLoading, setSearchLoading] = useState(false);

  const [socialBundle, setSocialBundle] = useState({
    friends: [],
    incomingRequests: [],
    outgoingRequests: [],
    incomingInvitations: [],
  });
  const [socialLoading, setSocialLoading] = useState(false);
  const [migrationPending, setMigrationPending] = useState(false);

  const [friendTab, setFriendTab] = useState('all');
  const [leaderboardTab, setLeaderboardTab] = useState('top_trainers');
  const [leaderboardEntries, setLeaderboardEntries] = useState([]);
  const [leaderboardLoading, setLeaderboardLoading] = useState(false);

  const [quickInviteMode, setQuickInviteMode] = useState('pokedraft');
  const [quickInviteFriendId, setQuickInviteFriendId] = useState('');
  const [busyActionId, setBusyActionId] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const [featuredSquads, setFeaturedSquads] = useState([]);
  const [featuredSquadsLoading, setFeaturedSquadsLoading] = useState(false);
  const [challengeOpponent, setChallengeOpponent] = useState(null);
  const [squadModalOpen, setSquadModalOpen] = useState(false);

  const launchSquadChallengeIn3D = useCallback(
    (opponent, arenaKey = 'grass') => {
      if (!activeSquad || activeSquad.length === 0) {
        playSfx('sfx-ui-error', { forceGesture: true });
        setFeedback({
          type: 'error',
          message:
            'Your Active Squad is empty! Add at least 1 Pokémon in My Squad before launching a 3D Squad Challenge.',
        });
        return false;
      }
      const oppSquad = Array.isArray(opponent?.squad) ? opponent.squad : [];
      if (oppSquad.length === 0) {
        playSfx('sfx-ui-error', { forceGesture: true });
        setFeedback({
          type: 'error',
          message: 'This trainer does not have any Pokémon in their Active Squad yet.',
        });
        return false;
      }

      try {
        const myDisplayName =
          profile?.display_name || activeTrainer?.displayName || trainerHandle || 'Your Squad';
        const payload = buildSquadChallenge3DPayload({
          playerSquad: activeSquad,
          opponentSquad: oppSquad,
          playerMeta: {
            id: user?.id || 'player-self',
            name: myDisplayName,
            handle: trainerHandle,
            squadName: myDisplayName,
            avatarKey: profile?.avatar_key || activeTrainer?.avatarKey || 'pikachu',
            squadPower,
          },
          opponentMeta: {
            id: opponent.id || opponent.trainerId || 'rival',
            key: opponent.key || `trainer:${opponent.id || opponent.trainerId || 'rival'}`,
            userId: opponent.userId || opponent.trainerId || null,
            type: opponent.type || 'trainer',
            name: opponent.name || opponent.displayName || 'Rival Squad',
            handle: opponent.handle || opponent.username || '',
            squadName: opponent.squadName || opponent.displayName || opponent.name || 'Rival Squad',
            avatarKey: opponent.avatarKey || 'charizard',
            squadPower: Number(opponent.squadPower || 0),
            rewardCoins: opponent.rewardCoins ?? null,
            rewardXp: opponent.rewardXp ?? null,
          },
          arenaKey: arenaKey || 'grass',
          sourceRoute: 'community',
        });

        saveSquadChallenge3DPayload(payload);
        preloadSquadChallengeSprites(payload.teamA, payload.teamB);
        playSfx('sfx-ui-select', { forceGesture: true });
        setSquadModalOpen(false);
        setChallengeOpponent(null);

        onNavigate?.('arena-3d', 'battle');
        if (typeof window !== 'undefined' && window.history?.replaceState) {
          const qs = new URLSearchParams({
            mode: 'squad-challenge',
            opponentId: String(payload.opponentMeta.userId || payload.opponentMeta.id),
            arena: payload.arenaKey,
          });
          window.history.replaceState(
            { appRoute: 'arena-3d', appParam: 'battle' },
            '',
            `/arena-3d/battle?${qs.toString()}`
          );
        }
        return true;
      } catch (err) {
        playSfx('sfx-ui-error', { forceGesture: true });
        setFeedback({
          type: 'error',
          message: err?.message || 'Unable to launch 3D Squad Challenge right now.',
        });
        return false;
      }
    },
    [activeSquad, squadPower, profile, activeTrainer, trainerHandle, user?.id, onNavigate]
  );
  const [unreadByFriend, setUnreadByFriend] = useState({});
  const [settingsOpen, setSettingsOpen] = useState(false);
  const { unreadCount: liveUnreadChatCount, loaded: liveUnreadLoaded } = useUnreadChatCount({
    userId: user?.id || null,
    isRegistered: Boolean(isRegistered && user?.id),
  });
  const unreadMapSum = Object.values(unreadByFriend).reduce((s, n) => s + Number(n || 0), 0);
  const totalUnreadChatCount = liveUnreadLoaded ? liveUnreadChatCount : unreadMapSum;
  const [companionSettings, setCompanionSettings] = useState(() =>
    getSavedCompanionSettings()
  );

  const handleSaveCompanionSettings = (next) => {
    const saved = saveCompanionSettings(next);
    setCompanionSettings(saved);
  };

  const loadSocialBundle = useCallback(async () => {
    if (!isRegistered || !user?.id) {
      setSocialBundle({
        friends: [],
        incomingRequests: [],
        outgoingRequests: [],
        incomingInvitations: [],
      });
      setUnreadByFriend({});
      return;
    }
    setSocialLoading(true);
    try {
      const [res, chatSum] = await Promise.all([
        fetchCommunitySocialBundle(),
        fetchFriendConversationsSummary().catch(() => ({ summaries: [], migrationPending: false })),
      ]);
      const unreadMap = {};
      for (const s of chatSum?.summaries || []) {
        if (s.unread_count > 0) unreadMap[s.friend_id] = s.unread_count;
      }
      setUnreadByFriend(unreadMap);
      setSocialBundle((prev) => {
        if ((res.incomingRequests?.length || 0) > (prev.incomingRequests?.length || 0)) {
          const newest = res.incomingRequests[0];
          playSound('social.friend_request', {
            dedupeKey: `friend-req:${newest?.requestId || res.incomingRequests.length}`,
          });
        }
        if ((res.incomingInvitations?.length || 0) > (prev.incomingInvitations?.length || 0)) {
          const newestInv = res.incomingInvitations[0];
          playSound('social.invite', {
            dedupeKey: `game-inv:${newestInv?.invitationId || res.incomingInvitations.length}`,
          });
        }
        return {
          friends: res.friends,
          incomingRequests: res.incomingRequests,
          outgoingRequests: res.outgoingRequests,
          incomingInvitations: res.incomingInvitations,
        };
      });
      if (res.migrationPending) setMigrationPending(true);
    } catch (err) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setSocialLoading(false);
    }
  }, [isRegistered, user?.id]);

  const loadLeaderboard = useCallback(async (category) => {
    if (category === 'draft_history') {
      setLeaderboardLoading(false);
      return;
    }
    setLeaderboardLoading(true);
    try {
      const res =
        category === 'gauntlet'
          ? await fetchGauntletLeaderboard(8)
          : category === 'pokequiz'
            ? await fetchPokequizLeaderboard(8)
            : await fetchCommunityLeaderboard(category, 8);
      setLeaderboardEntries(res.entries || []);
      if (res.migrationPending && category !== 'gauntlet' && category !== 'pokequiz') {
        setMigrationPending(true);
      }
    } catch {
      setLeaderboardEntries([]);
    } finally {
      setLeaderboardLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSocialBundle();
  }, [loadSocialBundle]);

  useEffect(() => {
    loadLeaderboard(leaderboardTab);
  }, [leaderboardTab, loadLeaderboard]);

  useEffect(() => {
    setFeaturedSquadsLoading(true);
    fetchCommunityFeaturedSquads(6)
      .then((res) => setFeaturedSquads(res?.squads || []))
      .catch(() => setFeaturedSquads([]))
      .finally(() => setFeaturedSquadsLoading(false));
  }, []);

  // Realtime sync for requests, friendships, invitations & presence
  useEffect(() => {
    if (!isRegistered || !user?.id) return undefined;
    updateTrainerPresence('online', null, null);
    const unsubscribe = subscribeCommunityRealtime(user.id, () => {
      loadSocialBundle();
    });
    return () => {
      unsubscribe?.();
    };
  }, [isRegistered, user?.id, loadSocialBundle]);

  // Default quick invite friend selection
  useEffect(() => {
    if (!quickInviteFriendId && socialBundle.friends.length > 0) {
      setQuickInviteFriendId(socialBundle.friends[0].trainerId);
    }
  }, [quickInviteFriendId, socialBundle.friends]);

  // Debounced trainer search
  useEffect(() => {
    const clean = searchQuery.trim();
    if (!clean) {
      setSearchResults([]);
      setSearchLoading(false);
      return undefined;
    }

    let cancelled = false;
    setSearchLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await searchTrainers(clean, 10);
        if (!cancelled) {
          setSearchResults(res.results || []);
          if (res.migrationPending) setMigrationPending(true);
        }
      } catch (err) {
        if (!cancelled) {
          setFeedback({ type: 'error', message: err.message });
          setSearchResults([]);
        }
      } finally {
        if (!cancelled) setSearchLoading(false);
      }
    }, 280);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchQuery]);

  const stats = useMemo(() => {
    const totalFriends = socialBundle.friends.length;
    const onlineFriends = socialBundle.friends.filter(
      (f) => f.presenceStatus === 'online' || f.presenceStatus === 'in_game'
    ).length;
    const inGameFriends = socialBundle.friends.filter(
      (f) => f.presenceStatus === 'in_game'
    ).length;
    const pendingRequests =
      socialBundle.incomingRequests.length + socialBundle.outgoingRequests.length;
    const incomingInvitations = socialBundle.incomingInvitations.length;
    return {
      totalFriends,
      onlineFriends,
      inGameFriends,
      pendingRequests,
      incomingInvitations,
    };
  }, [socialBundle]);

  const filteredFriends = useMemo(() => {
    let base = socialBundle.friends;
    if (friendTab === 'online') {
      base = base.filter(
        (f) => f.presenceStatus === 'online' || f.presenceStatus === 'in_game'
      );
    } else if (friendTab === 'in_game') {
      base = base.filter((f) => f.presenceStatus === 'in_game');
    } else if (friendTab === 'pending') {
      return [];
    }

    const q = searchQuery.trim().toLowerCase();
    if (!q) return base;
    return base.filter((f) => {
      const hay = `${f.username || ''} ${f.displayName || ''} ${f.trainerCode || ''} ${f.partnerName || ''} ${f.presenceStatus || ''} ${formatGameModeBadge(f.currentGameMode)}`.toLowerCase();
      return hay.includes(q);
    });
  }, [friendTab, searchQuery, socialBundle.friends]);

  const unlockedAchievementIds = useMemo(() => {
    const set = new Set();
    for (const ach of bundle?.achievements || []) {
      if (ach?.unlocked || ach?.unlocked_at) {
        set.add(ach.id || ach.achievement_id);
      }
    }
    if (stats.totalFriends >= 3) set.add('friendship_builder');
    if (Number(bundle?.collection?.length || 0) >= 25) set.add('pokemon_master');
    return set;
  }, [bundle?.achievements, bundle?.collection?.length, stats.totalFriends]);

  const openPublicProfile = (trainer) => {
    const identifier = trainer?.trainerCode || trainer?.username || trainer?.trainerId;
    if (identifier) {
      onNavigate?.('public-profile', identifier);
    }
  };

  const handleSendFriendRequest = async (trainerId) => {
    if (!isRegistered) {
      setFeedback({ type: 'error', message: 'Sign in with a registered account to add friends.' });
      return;
    }
    setBusyActionId(`add-${trainerId}`);
    setFeedback(null);
    try {
      await sendFriendRequest(trainerId);
      setFeedback({ type: 'success', message: 'Friend request sent!' });
      await loadSocialBundle();
      if (searchQuery.trim()) {
        const refreshed = await searchTrainers(searchQuery.trim(), 10);
        setSearchResults(refreshed.results || []);
      }
    } catch (err) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setBusyActionId(null);
    }
  };

  const handleRespondFriendRequest = async (requestId, action) => {
    setBusyActionId(`req-${requestId}`);
    setFeedback(null);
    try {
      await respondFriendRequest(requestId, action);
      setFeedback({
        type: 'success',
        message:
          action === 'accept'
            ? 'Friend request accepted!'
            : action === 'decline'
              ? 'Friend request declined.'
              : 'Friend request cancelled.',
      });
      await loadSocialBundle();
      if (searchQuery.trim()) {
        const refreshed = await searchTrainers(searchQuery.trim(), 10);
        setSearchResults(refreshed.results || []);
      }
    } catch (err) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setBusyActionId(null);
    }
  };

  const handleSendGameInvite = async (recipientId, mode = quickInviteMode) => {
    if (!isRegistered) {
      setFeedback({ type: 'error', message: 'Sign in to send multiplayer game invitations.' });
      return;
    }
    if (!recipientId) {
      setFeedback({ type: 'error', message: 'Select a friend to invite first.' });
      return;
    }
    setBusyActionId(`invite-${recipientId}`);
    setFeedback(null);
    try {
      const res = await createAndSendGameInvitation({
        recipientId,
        gameMode: mode,
        displayName: profile?.display_name || profile?.username || 'Trainer',
      });
      setFeedback({
        type: 'success',
        message: `Invited to ${formatGameModeLabel(mode)} (Room #${res.roomCode}). Entering room...`,
      });
      onNavigate?.(res.targetRoute, res.roomId);
    } catch (err) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setBusyActionId(null);
    }
  };

  const handleRespondInvitation = async (invitation, action) => {
    setBusyActionId(`inv-${invitation.invitationId}`);
    setFeedback(null);
    try {
      const res = await respondToGameInvitation(invitation, action);
      if (action === 'accept' && res?.targetRoute) {
        onNavigate?.(res.targetRoute, res.roomId);
        return;
      }
      setFeedback({ type: 'success', message: 'Invitation declined.' });
      await loadSocialBundle();
    } catch (err) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setBusyActionId(null);
    }
  };

  return (
    <main className="min-h-dvh w-full flex-1 min-w-0 bg-transparent text-white relative overflow-x-clip flex flex-col">
      <div
        data-testid="community-scroll-container"
        className="relative z-10 flex-1 w-full max-w-[1920px] mx-auto pl-4 pr-[max(1rem,env(safe-area-inset-right))] lg:px-6 pt-[max(1rem,env(safe-area-inset-top))] pb-[calc(76px+env(safe-area-inset-bottom))] flex flex-col justify-between gap-4"
      >
        <div className="space-y-4">
          {/* Top Navigation & Active Trainer Capsule */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-2 rounded-full bg-[#0d1422]/60 backdrop-blur-md border border-white/15 px-2.5 py-1 shadow-[0_8px_24px_rgba(0,0,0,0.35)]">
                <BackButton
                  onNavigate={onNavigate}
                  className="!rounded-full !bg-transparent !border-transparent hover:!bg-white/10"
                />
                <span className="text-slate-400 text-xs">/</span>
                <span className="text-[11px] font-black uppercase tracking-widest text-cyan-200 pr-2">
                  FRIENDS HUB
                </span>
              </div>

              <button
                type="button"
                data-testid="community-exit-btn"
                onClick={() => {
                  playSound('click', { forceGesture: true });
                  onNavigate?.('home');
                }}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#0d1422]/65 backdrop-blur-md border border-white/15 hover:border-rose-400/55 hover:bg-rose-500/15 hover:text-white px-3.5 min-h-[44px] text-xs font-bold text-slate-200 shadow-[0_8px_24px_rgba(0,0,0,0.35)] transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>Exit</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="hidden md:block">
                <AudioControls variant="header" />
              </div>

              <div className="inline-flex items-center gap-2.5 px-3.5 py-1.5 rounded-xl bg-[#0d1422]/60 backdrop-blur-md border border-white/15 shadow-[0_8px_24px_rgba(0,0,0,0.35)]">
                <span className="w-7 h-7 rounded-full bg-cyan-500/20 border border-cyan-400/50 flex items-center justify-center shrink-0">
                  <User className="w-3.5 h-3.5 text-cyan-200" />
                </span>
                <div className="leading-tight">
                  <div className="text-xs font-extrabold text-white">
                    @{trainerHandle} <span className="text-slate-300 font-semibold">(Lv. {trainerLevel})</span>
                  </div>
                  <div className="text-[10px] text-emerald-300 font-semibold inline-flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                    <span>
                      {stats.onlineFriends > 0
                        ? `Online • ${stats.onlineFriends} Friends Active`
                        : `Live • ${leaderboardEntries.length} Ranked`}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Header Row: Title + 4 Frosted Summary Stat Pills */}
          <header className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl sm:text-3xl lg:text-[32px] font-black uppercase tracking-wide leading-tight">
                <span className="text-white">POKÉDROPIN</span>{' '}
                <span className="pl-title-gradient">— FRIENDS HUB</span>
              </h1>
              <p className="text-xs sm:text-sm text-amber-100/85 mt-0.5 font-medium">
                Find your rivals. Build your team. Play together.
              </p>
            </div>

            {/* Four Frosted-Glass Summary Pills */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 shrink-0">
              <div className="rounded-xl border border-white/15 bg-[#0d1422]/60 backdrop-blur-md px-3.5 py-2 min-w-[140px] flex items-center justify-center gap-2 shadow-[0_8px_32px_rgba(0,0,0,0.45)]">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-300">
                  Total Friends:
                </span>
                <span className="font-mono-num text-lg font-black text-cyan-300">{stats.totalFriends}</span>
              </div>

              <div className="rounded-xl border border-emerald-400/50 bg-[#0d1422]/60 backdrop-blur-md px-3.5 py-2 min-w-[140px] flex items-center justify-center gap-2 shadow-[0_8px_32px_rgba(0,0,0,0.45)]">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-300">
                  Online Friends:
                </span>
                <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]" />
                <span className="font-mono-num text-lg font-black text-emerald-300">
                  {stats.onlineFriends}
                </span>
              </div>

              <div className="rounded-xl border border-amber-400/50 bg-[#0d1422]/60 backdrop-blur-md px-3.5 py-2 min-w-[140px] flex items-center justify-center gap-2 shadow-[0_8px_32px_rgba(0,0,0,0.45)]">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-300">
                  Pending Requests:
                </span>
                <span className="font-mono-num text-lg font-black text-amber-300">
                  {stats.pendingRequests}
                </span>
              </div>

              <div className="rounded-xl border border-violet-400/50 bg-[#0d1422]/60 backdrop-blur-md px-3.5 py-2 min-w-[140px] flex items-center justify-center gap-2 shadow-[0_8px_32px_rgba(0,0,0,0.45)]">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-300">
                  Incoming Invitations:
                </span>
                <span className="font-mono-num text-lg font-black text-violet-300">
                  {stats.incomingInvitations}
                </span>
              </div>
            </div>
          </header>

          {migrationPending && (
            <div className="rounded-xl border border-amber-400/45 bg-[#0d1422]/65 backdrop-blur-md px-4 py-2.5 text-xs text-amber-200 flex items-center justify-between gap-3">
              <span>
                Community Hub SQL Migration Pending: Run{' '}
                <code className="text-amber-300 font-bold">
                  supabase/migrations/032_community_hub_social_system.sql
                </code>{' '}
                in your Supabase SQL Editor to activate live social features.
              </span>
            </div>
          )}

          {!isRegistered && (
            <div className="rounded-xl border border-cyan-400/40 bg-[#0d1422]/60 backdrop-blur-md px-4 py-2.5 text-xs text-cyan-100 flex flex-wrap items-center justify-between gap-2">
              <span>
                Browsing in Guest Mode. Sign in with a registered Trainer account to add friends, track live presence, and send multiplayer game invitations.
              </span>
              <button
                type="button"
                onClick={() => onNavigate?.('login')}
                className="px-3 py-1 rounded-lg bg-[#20E6F0] text-slate-950 font-black uppercase tracking-wider text-[11px] cursor-pointer"
              >
                Sign In
              </button>
            </div>
          )}

          {feedback && (
            <div
              role="status"
              className={`rounded-xl px-4 py-2.5 text-xs font-semibold flex items-center justify-between gap-3 border backdrop-blur-md ${
                feedback.type === 'error'
                  ? 'bg-rose-950/60 border-rose-500/45 text-rose-200'
                  : 'bg-emerald-950/60 border-emerald-500/45 text-emerald-200'
              }`}
            >
              <span>{feedback.message}</span>
              <button
                type="button"
                onClick={() => setFeedback(null)}
                className="text-slate-300 hover:text-white cursor-pointer"
                aria-label="Dismiss notification"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* FULL-WIDTH TRAINER SEARCH BAR */}
          <section aria-label="Trainer Search" className="space-y-3">
            <div className="relative rounded-2xl bg-[#0d1422]/60 backdrop-blur-md border border-white/15 shadow-[0_8px_32px_rgba(0,0,0,0.45)]">
              <Search className="w-4 h-4 text-slate-300 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="community-trainer-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search trainers by username, Trainer ID, or status..."
                aria-label="Search trainers by username, Trainer ID, or status"
                className="w-full rounded-2xl bg-transparent focus:ring-2 focus:ring-cyan-400/35 pl-11 pr-4 py-3 text-sm text-white placeholder-slate-400 outline-none transition-all"
              />
            </div>

            {searchQuery.trim() && (
              <div className="rounded-2xl bg-[#0d1422]/65 backdrop-blur-md border border-white/15 p-3.5 space-y-2.5 shadow-[0_8px_32px_rgba(0,0,0,0.45)]">
                {searchLoading ? (
                  <div className="flex items-center gap-2 text-xs text-cyan-200 py-3 px-2">
                    <Loader2 className="w-4 h-4 animate-spin text-[#20E6F0]" />
                    <span>Searching trainers...</span>
                  </div>
                ) : searchResults.length === 0 ? (
                  <div className="rounded-xl bg-white/[0.04] border border-white/10 px-4 py-4 text-center text-xs text-slate-300">
                    No trainers matched &ldquo;{searchQuery.trim()}&rdquo;. Try a Trainer ID (e.g. TRN-...) or username.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
                    {searchResults.map((trainer) => (
                      <div
                        key={trainer.trainerId}
                        className="rounded-xl bg-white/[0.05] border border-white/15 hover:border-cyan-400/50 p-3 flex items-center justify-between gap-3 transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="relative shrink-0">
                            <img
                              src={trainer.avatarUrl}
                              alt={trainer.displayName}
                              className="w-11 h-11 rounded-full object-cover border-2 border-cyan-400/60 bg-slate-900"
                            />
                            <span
                              className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-[#0d1422] ${
                                trainer.presenceStatus === 'offline' ? 'bg-slate-500' : 'bg-emerald-400'
                              }`}
                            />
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-black text-white truncate">
                              {trainer.displayName}
                            </div>
                            <div className="text-[11px] text-slate-300 truncate">
                              {trainer.username ? `@${trainer.username}` : trainer.trainerCode} • LV. {trainer.level}
                            </div>
                            <div className="text-[10px] text-slate-400 truncate">
                              Partner: <strong className="text-slate-200">{trainer.partnerName}</strong>
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-col items-end gap-1.5 shrink-0">
                          {trainer.isFriend ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/20 border border-emerald-400/45 text-[10px] font-black text-emerald-200">
                              <Check className="w-3 h-3" />
                              Friends
                            </span>
                          ) : trainer.requestDirection === 'outgoing' ? (
                            <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-amber-500/20 border border-amber-400/45 text-[10px] font-bold text-amber-200">
                              Sent
                            </span>
                          ) : trainer.requestDirection === 'incoming' ? (
                            <button
                              type="button"
                              disabled={busyActionId === `req-${trainer.pendingRequestId}`}
                              onClick={() => handleRespondFriendRequest(trainer.pendingRequestId, 'accept')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-[10px] font-black cursor-pointer"
                            >
                              <Check className="w-3 h-3" />
                              Accept
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={busyActionId === `add-${trainer.trainerId}`}
                              onClick={() => handleSendFriendRequest(trainer.trainerId)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-[10px] font-black cursor-pointer"
                            >
                              <UserPlus className="w-3 h-3" />
                              Add Friend
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => openPublicProfile(trainer)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.08] hover:bg-white/15 border border-white/15 text-[10px] font-bold text-slate-100 cursor-pointer"
                          >
                            <Eye className="w-3 h-3 text-cyan-300" />
                            View Profile
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* ASYMMETRIC 2-COLUMN COMMUNITY WORKSPACE (~62% Left / ~38% Right) */}
          <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.62fr)_minmax(360px,1fr)] gap-4 items-start">
            {/* LEFT COLUMN: FRIENDS LIST + PENDING REQUESTS + PUBLIC ACTIVE SQUADS */}
            <div className="space-y-4">
              {/* FRIENDS LIST & PENDING FRIEND REQUESTS */}
              <section
                id="friends-panel"
                aria-label="Friends List"
                className="rounded-2xl bg-[#0d1422]/60 backdrop-blur-md border border-white/15 shadow-[0_8px_32px_rgba(0,0,0,0.45)] overflow-hidden"
              >
                {/* Header & Tabs */}
                <div className="px-4 pt-3.5 pb-2.5 border-b border-white/10 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Users className="w-4 h-4 text-slate-200" />
                      <h2 className="text-xs font-black uppercase tracking-widest text-white">
                        FRIENDS LIST
                      </h2>
                    </div>

                    <button
                      type="button"
                      data-testid="open-friends-chat-btn"
                      onClick={() => {
                        playSound('click', { forceGesture: true });
                        onNavigate?.('friends-chat');
                      }}
                      className="relative inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/45 text-cyan-200 text-[11px] font-extrabold transition-colors cursor-pointer"
                    >
                      <MessageSquare className="w-3.5 h-3.5 text-cyan-300" />
                      <span>Open Friends Chat</span>
                      {totalUnreadChatCount > 0 && (
                        <span
                          data-testid="community-open-chat-unread-badge"
                          className="min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white font-mono-num text-[10px] font-black inline-flex items-center justify-center shadow-[0_0_10px_rgba(244,63,94,0.65)] motion-safe:animate-pulse"
                        >
                          {formatUnreadBadgeLabel(totalUnreadChatCount)}
                        </span>
                      )}
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-4 border-b border-white/10 pb-2">
                    {FRIEND_TABS.map((tab) => {
                      const count =
                        tab.id === 'all'
                          ? stats.totalFriends
                          : tab.id === 'online'
                            ? stats.onlineFriends
                            : tab.id === 'in_game'
                              ? stats.inGameFriends
                              : stats.pendingRequests;
                      const active = friendTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setFriendTab(tab.id)}
                          className={`relative pb-1 text-xs font-bold transition-colors cursor-pointer ${
                            active
                              ? 'text-cyan-200 after:absolute after:left-0 after:right-0 after:-bottom-2 after:h-0.5 after:bg-cyan-300'
                              : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          {tab.label} ({count})
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Responsive Friends Grid (up to 4 across on widescreen) */}
                <div className="p-4">
                  {socialLoading ? (
                    <div className="flex items-center justify-center gap-2 py-8 text-xs text-slate-300">
                      <Loader2 className="w-4 h-4 animate-spin text-[#20E6F0]" />
                      <span>Loading friends...</span>
                    </div>
                  ) : friendTab === 'pending' ? (
                    <div className="text-xs text-slate-300 py-4 text-center">
                      {stats.pendingRequests === 0
                        ? 'No pending friend requests right now.'
                        : 'Manage all incoming and outgoing requests below.'}
                    </div>
                  ) : filteredFriends.length === 0 ? (
                    <div className="rounded-xl bg-white/[0.04] border border-white/10 px-4 py-7 text-center text-xs text-slate-300">
                      {stats.totalFriends === 0
                        ? 'No friends added yet. Use the trainer search bar above to find rivals and send friend requests!'
                        : 'No friends match this filter right now.'}
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 2xl:grid-cols-4 gap-3">
                      {filteredFriends.map((friend) => (
                        <div
                          key={friend.trainerId}
                          className="rounded-xl bg-white/[0.05] border border-white/12 hover:border-cyan-400/50 p-3 flex flex-col justify-between gap-2.5 transition-colors"
                        >
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <img
                                  src={friend.avatarUrl}
                                  alt={friend.displayName}
                                  className="w-8 h-8 rounded-full object-cover border border-cyan-400/45 bg-slate-900 shrink-0"
                                />
                                <span className="text-xs font-black text-white truncate">
                                  @{friend.username || friend.trainerCode}
                                </span>
                              </div>
                              <span className="text-[11px] font-semibold text-slate-300 shrink-0">
                                Lv. {friend.level}
                              </span>
                            </div>

                            {friend.presenceStatus === 'in_game' ? (
                              <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-300">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                                <span>{formatGameModeBadge(friend.currentGameMode)}</span>
                              </div>
                            ) : friend.presenceStatus === 'online' ? (
                              <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-300">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                                <span>Online</span>
                              </div>
                            ) : (
                              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-400">
                                <span className="w-1.5 h-1.5 rounded-full bg-slate-500" />
                                <span>Offline</span>
                              </div>
                            )}

                            <div className="text-[11px] text-slate-300 truncate">
                              Partner: <span className="text-white font-semibold">{friend.partnerName}</span>
                            </div>
                          </div>

                          <div className="grid grid-cols-3 gap-1.5 pt-0.5">
                            <button
                              type="button"
                              onClick={() => openPublicProfile(friend)}
                              className="py-1.5 px-1.5 rounded-lg bg-white/[0.08] hover:bg-white/15 border border-white/15 text-[10px] font-bold text-slate-100 cursor-pointer truncate"
                            >
                              View Profile
                            </button>
                            <button
                              type="button"
                              data-testid={`friend-chat-btn-${friend.trainerId}`}
                              onClick={() => {
                                playSound('click', { forceGesture: true });
                                onNavigate?.('friends-chat', friend.trainerId);
                              }}
                              className="relative py-1.5 px-1.5 rounded-lg bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/50 text-amber-200 text-[10px] font-black cursor-pointer inline-flex items-center justify-center gap-1 truncate"
                            >
                              <MessageSquare className="w-3 h-3 shrink-0" />
                              <span>Chat</span>
                              {unreadByFriend[friend.trainerId] > 0 && (
                                <span className="min-w-[14px] h-[14px] px-0.5 rounded-full bg-cyan-400 text-slate-950 font-mono-num text-[9px] font-black inline-flex items-center justify-center">
                                  {unreadByFriend[friend.trainerId]}
                                </span>
                              )}
                            </button>
                            <button
                              type="button"
                              disabled={busyActionId === `invite-${friend.trainerId}`}
                              onClick={() => handleSendGameInvite(friend.trainerId, quickInviteMode)}
                              className="py-1.5 px-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/35 border border-cyan-400/50 text-cyan-100 text-[10px] font-black cursor-pointer truncate"
                            >
                              Invite To Play
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* PENDING FRIEND REQUESTS FOOTER BAR */}
                <div className="border-t border-white/10 bg-white/[0.03] px-4 py-3 space-y-2.5">
                  <div className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-amber-300">
                    <Users className="w-3.5 h-3.5" />
                    <span>PENDING FRIEND REQUESTS</span>
                  </div>

                  {socialBundle.incomingRequests.length === 0 &&
                  socialBundle.outgoingRequests.length === 0 ? (
                    <div className="text-[11px] text-slate-400">
                      No pending incoming or outgoing friend requests.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {socialBundle.incomingRequests.map((req) => (
                        <div
                          key={req.requestId}
                          className="rounded-xl bg-white/[0.05] border border-white/15 px-3 py-2 flex items-center justify-between gap-2"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <img
                              src={req.avatarUrl}
                              alt={req.displayName}
                              className="w-7 h-7 rounded-full object-cover border border-white/20 shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-white truncate">
                                @{req.username || req.displayName} <span className="text-slate-400 font-normal">(Lv. {req.level})</span>
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              disabled={busyActionId === `req-${req.requestId}`}
                              onClick={() => handleRespondFriendRequest(req.requestId, 'accept')}
                              className="px-2.5 py-1 rounded-md bg-cyan-500/25 hover:bg-cyan-500/40 border border-cyan-400/55 text-cyan-100 text-[10px] font-black cursor-pointer"
                            >
                              Accept
                            </button>
                            <button
                              type="button"
                              disabled={busyActionId === `req-${req.requestId}`}
                              onClick={() => handleRespondFriendRequest(req.requestId, 'decline')}
                              className="px-2.5 py-1 rounded-md bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/45 text-rose-200 text-[10px] font-bold cursor-pointer"
                            >
                              Decline
                            </button>
                          </div>
                        </div>
                      ))}

                      {socialBundle.outgoingRequests.map((req) => (
                        <div
                          key={req.requestId}
                          className="rounded-xl bg-white/[0.05] border border-white/15 px-3 py-2 flex items-center justify-between gap-2"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <img
                              src={req.avatarUrl}
                              alt={req.displayName}
                              className="w-7 h-7 rounded-full object-cover border border-white/20 shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-white truncate">
                                @{req.username || req.displayName}{' '}
                                <span className="text-amber-300 font-normal">(Lv. {req.level} • Pending)</span>
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={busyActionId === `req-${req.requestId}`}
                            onClick={() => handleRespondFriendRequest(req.requestId, 'cancel')}
                            className="px-2.5 py-1 rounded-md bg-white/[0.08] hover:bg-white/15 border border-white/15 text-slate-200 text-[10px] font-bold cursor-pointer shrink-0"
                          >
                            Cancel
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </section>

              {/* SQUAD VS. SQUAD — PUBLIC ACTIVE SQUADS */}
              <section
                aria-label="Featured Active Squads"
                data-testid="community-featured-squads"
                className="rounded-2xl bg-[#0d1422]/60 backdrop-blur-md border border-white/15 p-4 space-y-3.5 shadow-[0_8px_32px_rgba(0,0,0,0.45)]"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="inline-flex items-center gap-2 text-xs font-black uppercase tracking-wider text-white">
                    <Swords className="w-4 h-4 text-cyan-300" />
                    <span>SQUAD VS. SQUAD — PUBLIC ACTIVE SQUADS</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setChallengeOpponent(null);
                      setSquadModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-amber-400 via-amber-500 to-orange-500 hover:brightness-110 text-slate-950 text-[11px] font-black uppercase tracking-wider shadow-[0_0_20px_rgba(245,158,11,0.35)] cursor-pointer"
                  >
                    <Swords className="w-3.5 h-3.5" />
                    OPEN SQUAD CHALLENGE ARENA
                  </button>
                </div>

                {featuredSquadsLoading ? (
                  <div className="py-6 flex items-center justify-center gap-2 text-xs text-cyan-200">
                    <Loader2 className="w-4 h-4 animate-spin text-[#20E6F0]" />
                    <span>Loading trainer Active Squads...</span>
                  </div>
                ) : featuredSquads.length === 0 ? (
                  <div className="rounded-xl bg-white/[0.04] border border-white/12 px-4 py-4 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-300">
                    <span>
                      Assemble your 6-Pokémon Active Squad in My Squad to appear on the public showcase, or test your squad right now against Champion Bosses!
                    </span>
                    <button
                      type="button"
                      onClick={() => onNavigate?.('squad')}
                      className="px-3 py-1.5 rounded-lg bg-cyan-500/20 border border-cyan-400/50 text-cyan-100 font-black uppercase text-[11px] cursor-pointer"
                    >
                      Open My Squad
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                    {featuredSquads.map((entry) => {
                      const isMe = entry.trainerId === user?.id;
                      return (
                        <article
                          key={entry.trainerId}
                          className="rounded-2xl bg-white/[0.05] border border-white/15 hover:border-cyan-400/50 p-3.5 space-y-3 transition-colors"
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-black text-white truncate">
                              {entry.displayName}
                            </div>
                            <div className="text-[11px] text-slate-300 truncate">
                              {entry.username ? `@${entry.username} · ` : ''}Lv. {entry.level} · Active Squad ·{' '}
                              <span className="font-mono-num text-amber-300 font-bold">
                                CP {entry.squadPower.toLocaleString()}
                              </span>
                            </div>
                          </div>

                          <div className="grid grid-cols-6 gap-1.5">
                            {entry.squad.map((m, idx) => (
                              <div
                                key={m.id || idx}
                                title={`${m.nickname || m.display_name} · Lv.${m.level} · CP ${m.cp}`}
                                className={`rounded-lg p-1 border flex flex-col items-center ${
                                  m.is_shiny
                                    ? 'bg-amber-400/15 border-amber-400/55'
                                    : 'bg-[#070d1a]/55 border-white/15'
                                }`}
                              >
                                <img
                                  src={m.artwork_url}
                                  alt={m.nickname || m.display_name}
                                  className="w-8 h-8 object-contain"
                                />
                                <span className="text-[8px] font-mono-num text-slate-300">{m.cp}</span>
                              </div>
                            ))}
                          </div>

                          <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/10">
                            <button
                              type="button"
                              onClick={() => openPublicProfile(entry)}
                              className="px-3 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/15 border border-white/15 text-[10px] font-bold text-slate-100 cursor-pointer"
                            >
                              View Profile
                            </button>
                            {!isMe && (
                              <button
                                type="button"
                                data-testid={`challenge-squad-3d-btn-${entry.trainerId}`}
                                onClick={() => {
                                  launchSquadChallengeIn3D({
                                    id: entry.trainerId,
                                    trainerId: entry.trainerId,
                                    key: `trainer:${entry.trainerId}`,
                                    userId: entry.trainerId,
                                    name: entry.displayName || (entry.username ? `@${entry.username}` : 'Rival'),
                                    handle: entry.username ? `@${entry.username}` : '',
                                    squadName: entry.displayName || 'Active Squad',
                                    avatarKey: entry.avatarKey || 'charizard',
                                    type: 'trainer',
                                    squad: entry.squad,
                                    squadPower: entry.squadPower,
                                  });
                                }}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-gradient-to-r from-amber-400 to-orange-500 hover:brightness-110 text-slate-950 text-[10px] font-black uppercase cursor-pointer"
                              >
                                <Swords className="w-3 h-3" />
                                CHALLENGE SQUAD
                              </button>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>

            {/* RIGHT COLUMN (~38%): GAME INVITATIONS + COMMUNITY LEADERBOARD + COLLECTIBLE BADGES */}
            <div className="space-y-4">
              {/* GAME INVITATIONS & SEND QUICK GAME INVITE */}
              <section
                aria-label="Game Invitations"
                className="rounded-2xl bg-[#0d1422]/60 backdrop-blur-md border border-white/15 p-4 space-y-3.5 shadow-[0_8px_32px_rgba(0,0,0,0.45)]"
              >
                <div className="flex items-center gap-2">
                  <Mail className="w-4 h-4 text-slate-200" />
                  <h2 className="text-xs font-black uppercase tracking-widest text-white">
                    GAME INVITATIONS ({socialBundle.incomingInvitations.length})
                  </h2>
                </div>

                {socialBundle.incomingInvitations.length === 0 ? (
                  <div className="rounded-xl bg-white/[0.04] border border-white/10 px-3.5 py-3 text-xs text-slate-300">
                    No incoming multiplayer invitations. Send a quick invite below!
                  </div>
                ) : (
                  <div className="space-y-2">
                    {socialBundle.incomingInvitations.map((inv) => (
                      <div
                        key={inv.invitationId}
                        className="rounded-xl bg-white/[0.05] border border-violet-400/35 p-3 flex items-center justify-between gap-2.5"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white truncate">
                            <span className="font-black">@{inv.senderUsername || inv.senderDisplayName}</span>{' '}
                            <span className="text-slate-300 font-normal">invited you to</span>{' '}
                            <span className="text-cyan-200 font-extrabold">{formatGameModeLabel(inv.gameMode)}</span>
                          </div>
                          <div className="text-[10px] text-slate-400 mt-0.5">
                            Room #{inv.roomCode}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={busyActionId === `inv-${inv.invitationId}`}
                            onClick={() => handleRespondInvitation(inv, 'accept')}
                            className="px-2.5 py-1 rounded-md bg-cyan-500/25 hover:bg-cyan-500/40 border border-cyan-400/55 text-cyan-100 text-[10px] font-black cursor-pointer"
                          >
                            Accept
                          </button>
                          <button
                            type="button"
                            disabled={busyActionId === `inv-${inv.invitationId}`}
                            onClick={() => handleRespondInvitation(inv, 'decline')}
                            className="px-2.5 py-1 rounded-md bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/45 text-rose-200 text-[10px] font-bold cursor-pointer"
                          >
                            Decline
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* SEND QUICK GAME INVITE */}
                <div className="border-t border-white/10 pt-3 space-y-2.5">
                  <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest text-amber-300">
                    <Zap className="w-3.5 h-3.5" />
                    <span>SEND QUICK GAME INVITE</span>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {COMMUNITY_GAME_MODES.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setQuickInviteMode(m.id)}
                        className={`px-3 py-1.5 rounded-full text-[11px] font-bold border transition-colors cursor-pointer ${
                          quickInviteMode === m.id
                            ? 'bg-cyan-500/20 border-cyan-400/70 text-cyan-200'
                            : 'bg-white/[0.05] border-white/15 text-slate-300 hover:text-white'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-2">
                    <label htmlFor="quick-invite-friend" className="text-[11px] font-bold text-slate-300 shrink-0">
                      Friend:
                    </label>
                    <select
                      id="quick-invite-friend"
                      value={quickInviteFriendId}
                      onChange={(e) => setQuickInviteFriendId(e.target.value)}
                      className="flex-1 min-w-0 rounded-xl bg-[#070d1a]/65 border border-white/15 px-3 py-1.5 text-xs text-white outline-none focus:border-cyan-400"
                    >
                      {socialBundle.friends.length === 0 ? (
                        <option value="">No friends yet</option>
                      ) : (
                        socialBundle.friends.map((f) => (
                          <option key={f.trainerId} value={f.trainerId}>
                            @{f.username || f.displayName}
                          </option>
                        ))
                      )}
                    </select>
                    <button
                      type="button"
                      disabled={!quickInviteFriendId || busyActionId === `invite-${quickInviteFriendId}`}
                      onClick={() => handleSendGameInvite(quickInviteFriendId, quickInviteMode)}
                      title="Send Quick Game Invite"
                      className="px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-slate-950 text-xs font-black inline-flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Send</span>
                    </button>
                  </div>
                </div>
              </section>

              {/* COMMUNITY LEADERBOARD */}
              <section
                aria-label="Community Leaderboard"
                className="rounded-2xl bg-[#0d1422]/60 backdrop-blur-md border border-white/15 p-4 space-y-3 shadow-[0_8px_32px_rgba(0,0,0,0.45)]"
              >
                <div className="flex items-center gap-2">
                  <Trophy className="w-4 h-4 text-amber-300" />
                  <h2 className="text-xs font-black uppercase tracking-widest text-white">
                    COMMUNITY LEADERBOARD
                  </h2>
                </div>

                <div className="flex flex-wrap items-center gap-3 border-b border-white/10 pb-2">
                  {LEADERBOARD_TABS.map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setLeaderboardTab(tab.id)}
                      className={`relative pb-1 text-xs font-bold transition-colors cursor-pointer ${
                        leaderboardTab === tab.id
                          ? 'text-cyan-200 after:absolute after:left-0 after:right-0 after:-bottom-2 after:h-0.5 after:bg-cyan-300'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {leaderboardTab === 'draft_history' ? (
                  <DraftHistoryPanel onNavigate={onNavigate} compact maxItems={12} />
                ) : leaderboardLoading ? (
                  <div className="flex items-center justify-center gap-2 py-6 text-xs text-slate-300">
                    <Loader2 className="w-4 h-4 animate-spin text-amber-300" />
                    <span>Loading rankings...</span>
                  </div>
                ) : leaderboardEntries.length === 0 ? (
                  <div className="py-5 text-center text-xs text-slate-300">
                    No ranked trainers found yet. Complete matches to climb the leaderboard!
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {leaderboardEntries.map((entry) => {
                      const metricLabel =
                        leaderboardTab === 'highest_levels'
                          ? `LV. ${entry.level}`
                          : leaderboardTab === 'battle_wins'
                            ? `${entry.wins} WINS`
                            : leaderboardTab === 'win_rate'
                              ? `${entry.winRate}%`
                              : leaderboardTab === 'gauntlet'
                                ? entry.championClears > 0
                                  ? `${entry.championClears}★ · ${entry.badgesCount}/8`
                                  : `STG ${entry.bestStage} · ${entry.badgesCount}/8`
                                : leaderboardTab === 'pokequiz'
                                  ? `${Number(entry.bestScore || 0).toLocaleString()} PTS`
                                  : `${entry.points.toLocaleString()} PTS`;

                      return (
                        <button
                          key={entry.trainerId}
                          type="button"
                          onClick={() => openPublicProfile(entry)}
                          className="w-full rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/10 hover:border-cyan-400/45 px-3 py-2 flex items-center justify-between gap-2 transition-colors cursor-pointer text-left"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={`w-6 text-center text-xs font-black shrink-0 ${
                                entry.rankPos === 1
                                  ? 'text-amber-300'
                                  : entry.rankPos === 2
                                    ? 'text-slate-200'
                                    : entry.rankPos === 3
                                      ? 'text-amber-500'
                                      : 'text-slate-400'
                              }`}
                            >
                              {entry.rankPos <= 3 ? <Medal className="w-4 h-4 inline" /> : entry.rankPos}
                            </span>
                            <img
                              src={entry.avatarUrl}
                              alt={entry.displayName}
                              className="w-7 h-7 rounded-full object-cover border border-white/20 shrink-0"
                            />
                            <span className="text-xs font-bold text-white truncate">
                              @{entry.username || entry.displayName}
                            </span>
                          </div>

                          <div className="flex items-center gap-2.5 shrink-0 font-mono-num">
                            <span className="text-[11px] text-slate-300 font-semibold">
                              Lv. {entry.level}
                            </span>
                            <span className="text-xs font-black text-amber-300 text-right">
                              • {metricLabel}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* COLLECTIBLE BADGES */}
              <section
                aria-label="Collectible Badges"
                className="rounded-2xl bg-[#0d1422]/60 backdrop-blur-md border border-white/15 p-4 space-y-3 shadow-[0_8px_32px_rgba(0,0,0,0.45)]"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Award className="w-4 h-4 text-amber-300" />
                    <h2 className="text-xs font-black uppercase tracking-widest text-white">
                      COLLECTIBLE BADGES •{' '}
                      <span className="text-slate-300 font-bold">
                        {unlockedAchievementIds.size}/{COMMUNITY_BADGE_SHOWCASE.length} Unlocked
                      </span>
                    </h2>
                  </div>
                </div>

                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
                  {COMMUNITY_BADGE_SHOWCASE.map((badge) => {
                    const unlocked = unlockedAchievementIds.has(badge.id);
                    const Icon = badge.icon;
                    return (
                      <div
                        key={badge.id}
                        title={`${badge.name} — ${badge.condition}`}
                        className="rounded-xl bg-white/[0.04] border border-white/10 p-2 flex flex-col items-center text-center gap-1.5"
                      >
                        <div
                          className={`w-10 h-10 rounded-xl border bg-gradient-to-b flex items-center justify-center transition-all ${
                            unlocked
                              ? BADGE_TONE_CLASSES[badge.tone]
                              : 'from-slate-900/75 to-slate-950/85 border-white/10 text-slate-600 opacity-65'
                          }`}
                        >
                          {unlocked ? (
                            <Icon className="w-4 h-4" />
                          ) : (
                            <Lock className="w-3.5 h-3.5 text-slate-500" />
                          )}
                        </div>
                        <span
                          className={`text-[10px] leading-tight font-bold ${
                            unlocked ? 'text-slate-100' : 'text-slate-400'
                          }`}
                        >
                          {badge.name}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </section>
            </div>
          </div>
        </div>

        {/* Simplified 2-Pill Bottom Hub Dock */}
        <footer className="rounded-2xl bg-[#0d1422]/70 backdrop-blur-md border border-white/15 px-4 py-2.5 flex flex-wrap items-center justify-center gap-2.5 shadow-[0_8px_28px_rgba(0,0,0,0.4)]">
          <button
            type="button"
            onClick={() => document.getElementById('friends-panel')?.scrollIntoView?.({ behavior: 'smooth' })}
            className="px-5 min-h-[44px] rounded-xl bg-cyan-500/15 border border-cyan-400/45 text-cyan-200 hover:bg-cyan-500/25 text-xs font-bold uppercase tracking-wider shadow-[0_0_16px_rgba(34,211,238,0.18)] inline-flex items-center gap-2 cursor-pointer transition-colors"
          >
            <Users className="w-4 h-4 text-cyan-300" />
            FRIENDS HUB
          </button>
          <button
            type="button"
            data-testid="community-settings-btn"
            onClick={() => {
              playSound('ui.modal.open', { forceGesture: true });
              setSettingsOpen(true);
            }}
            className="px-5 min-h-[44px] rounded-xl bg-[#0d1422]/70 backdrop-blur-md border border-amber-400/40 text-amber-300 hover:bg-amber-400/15 text-xs font-bold uppercase tracking-wider inline-flex items-center gap-2 cursor-pointer transition-colors"
          >
            <Settings className="w-4 h-4 text-amber-300" />
            SETTINGS
          </button>
        </footer>
      </div>

      <HubSettingsCompanionModal
        open={settingsOpen}
        settings={companionSettings}
        onSave={handleSaveCompanionSettings}
        onClose={() => setSettingsOpen(false)}
      />

      <SquadVsSquadModal
        open={squadModalOpen}
        launchMode="arena-3d"
        onLaunch3DChallenge={launchSquadChallengeIn3D}
        onClose={() => {
          setSquadModalOpen(false);
          setChallengeOpponent(null);
        }}
        initialOpponent={challengeOpponent}
      />
    </main>
  );
}
