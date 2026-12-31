import { lazy, Suspense, useEffect, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  DoorOpen,
  Hash,
  History,
  KeyRound,
  Loader2,
  LogIn,
  LogOut,
  Mail,
  Play,
  PlusSquare,
  RotateCcw,
  Sparkles,
  Swords,
  Trophy,
  UserPlus,
  Users,
} from 'lucide-react';
import { getRoomResumeRoute } from '../battle/cpuDecisionEngine.js';
import { getAvatarUrl } from '../data/avatars.js';
import { getTrainerRankMeta } from '../progression/xpEngine.js';
import { useAuth } from '../hooks/useAuth.jsx';
import { usePokemonStorage } from '../hooks/usePokemonStorage.jsx';
import { useProgression } from '../hooks/useProgression.jsx';
import { useTrainerCharacter } from '../hooks/useTrainerCharacter.js';
import { summarizeTrainerOutfit } from '../character/characterValidation.js';
import BackButton from '../components/BackButton.jsx';
import TrainerCharacterPreview from '../components/character/TrainerCharacterPreview.jsx';
import TrainerProgressionHub from '../components/progression/TrainerProgressionHub.jsx';
import GymBadgeCase from '../components/gauntlet/GymBadgeCase.jsx';
import AchievementMedal, {
  TIER_ORDER,
  normalizeMedalTier,
} from '../components/achievements/AchievementMedal.tsx';
import PublicActiveSquadCard from '../components/squad/PublicActiveSquadCard.jsx';
import SquadVsSquadModal from '../components/squad/SquadVsSquadModal.jsx';
import DraftHistoryPanel from '../components/draft/DraftHistoryPanel.jsx';
import PokeTradingCard from '../components/pokepacks/PokeTradingCard.jsx';
import { fetchTrainerGymBadges } from '../services/gauntletService.js';
import { fetchProfileFeaturedCard } from '../services/pokepacksService.js';
import { getRarityMeta } from '../pokepacks/pokepacksCatalog.js';
import { fetchPlayerProfileStats } from '../services/authService.js';

const TrainerPartner3DShowcase = lazy(
  () => import('../components/showcase/TrainerPartner3DShowcase.jsx')
);

function formatAvatarLabel(avatarKey, collection = []) {
  const cleanKey = String(avatarKey || '').trim().toLowerCase();
  if (cleanKey) {
    const ownedMatch = (collection || []).find(
      (c) => String(c.name || '').toLowerCase() === cleanKey && c.display_name
    );
    if (ownedMatch?.display_name) return ownedMatch.display_name;
  }
  const source = cleanKey || 'pikachu';
  return source
    .split('-')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export default function ProfilePage({ onNavigate }) {
  const {
    user,
    profile,
    isGuest,
    guestSession,
    pendingGuestMigration,
    dismissGuestMigration,
    importPendingGuestProgression,
    resetGuestIdentity,
    signOut,
  } = useAuth();
  const { bundle, refreshProgression } = useProgression();
  const { activeSquad, squadPower } = usePokemonStorage();
  const trainerCharacter = useTrainerCharacter();
  const outfitSummary = summarizeTrainerOutfit(trainerCharacter.config);
  const [squadBattleOpen, setSquadBattleOpen] = useState(false);
  const [showDraftHistory, setShowDraftHistory] = useState(false);
  const [stats, setStats] = useState(null);
  const [statsLoading, setStatsLoading] = useState(true);
  const [importingGuest, setImportingGuest] = useState(false);
  const [error, setError] = useState(null);
  const [savedMessage, setSavedMessage] = useState(null);
  const [gymBadges, setGymBadges] = useState([]);
  const [featuredPackCard, setFeaturedPackCard] = useState(null);

  useEffect(() => {
    fetchTrainerGymBadges(!isGuest && user?.id ? user.id : null, {
      includeLocalFallback: true,
    })
      .then((rows) => setGymBadges(rows || []))
      .catch(() => {});

    fetchProfileFeaturedCard({
      userId: !isGuest && user?.id ? user.id : null,
      isRegistered: !isGuest && Boolean(user?.id),
    })
      .then((res) => setFeaturedPackCard(res?.entry || null))
      .catch(() => {});
  }, [isGuest, user?.id]);

  useEffect(() => {
    if (isGuest || !user?.id) {
      setStats(null);
      setStatsLoading(false);
      return undefined;
    }
    let cancelled = false;
    setStatsLoading(true);
    fetchPlayerProfileStats(user.id)
      .then((data) => {
        if (!cancelled) setStats(data);
      })
      .catch(() => {
        if (!cancelled) setStats(null);
      })
      .finally(() => {
        if (!cancelled) setStatsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isGuest, user?.id]);

  const handleImportGuestProgress = async () => {
    setImportingGuest(true);
    setError(null);
    try {
      await importPendingGuestProgression();
      await refreshProgression();
      setSavedMessage('Guest starter, XP, and collection safely linked to your account.');
    } catch (err) {
      setError(err.message || 'Unable to link guest progression.');
    } finally {
      setImportingGuest(false);
    }
  };

  const handleSignOut = async () => {
    await signOut();
    onNavigate('login');
  };

  const activeAvatarKey = isGuest
    ? guestSession?.avatarKey || 'pikachu'
    : profile?.avatar_key || 'pikachu';
  const avatarSrc = isGuest
    ? getAvatarUrl(activeAvatarKey, guestSession?.avatarUrl)
    : getAvatarUrl(activeAvatarKey, profile?.avatar_url);
  const equippedAvatarLabel = formatAvatarLabel(activeAvatarKey, bundle?.collection);
  const trainerLevel = Number(bundle?.progression?.level || 1);
  const trainerRankMeta = getTrainerRankMeta(trainerLevel);
  const trainerIdDisplay =
    bundle?.progression?.trainer_code ||
    (isGuest ? guestSession?.id?.slice(0, 16) || 'guest_session' : user?.id ? user.id.slice(0, 12) : null);
  const createdDate = !isGuest && profile?.created_at
    ? new Date(profile.created_at).toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      })
    : null;

  const renderShowcaseSection = (embedded = false) => (
    <Suspense
      fallback={
        <div className="rounded-3xl bg-[#070C17]/80 border border-[#20E6F0]/30 h-full min-h-[460px] lg:min-h-[540px] flex flex-col items-center justify-center gap-2 text-xs text-cyan-200">
          <Loader2 className="w-6 h-6 animate-spin text-[#20E6F0]" />
          <span>Loading 3D Trainer &amp; Partner Showcase...</span>
        </div>
      }
    >
      <TrainerPartner3DShowcase
        characterConfig={trainerCharacter.config}
        avatarKey={activeAvatarKey}
        avatarUrl={avatarSrc}
        collection={bundle?.collection || []}
        trainerDisplayName={
          isGuest ? guestSession?.displayName || 'Trainer_4821' : profile?.display_name || 'Trainer'
        }
        trainerUsername={isGuest ? guestSession?.username || null : profile?.username || null}
        trainerCode={trainerIdDisplay}
        trainerLevel={trainerLevel}
        rankTitle={trainerRankMeta.title}
        onOpenCharacterCreator={() => onNavigate('character-creator')}
        embedded={embedded}
      />
    </Suspense>
  );

  if (isGuest) {
    const guestStats = guestSession?.stats || {
      matchesPlayed: 0,
      wins: 0,
      draftsCompleted: 0,
      recentResults: [],
    };

    return (
      <main
        className="profile-page"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(32,230,240,0.045) 1px, transparent 1px), linear-gradient(to bottom, rgba(32,230,240,0.045) 1px, transparent 1px)',
          backgroundSize: '42px 42px',
        }}
      >
        <div className="profile-backdrop" aria-hidden="true" />
        <div className="profile-vignette" aria-hidden="true" />

        <div className="profile-content max-w-7xl mx-auto px-3 sm:px-6 py-3 sm:py-8 space-y-4 sm:space-y-6">
          <div className="hidden md:flex items-center justify-between gap-3">
            <BackButton fallbackRoute="home" onNavigate={onNavigate} />
          </div>

          {/* 12-Column Responsive Split Hero: Glassmorphic Trainer Card (Left) + R3F Dual Pedestal 3D Stage (Right) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-6 items-stretch">
            <section className="lg:col-span-5 profile-hero profile-hq-card rounded-2xl sm:rounded-3xl border border-amber-400/50 bg-[#0A111F]/90 backdrop-blur-md overflow-hidden shadow-[0_24px_60px_rgba(0,0,0,0.72)] flex flex-col justify-between">
              <div className="profile-hq-art" aria-hidden="true" />
              <div className="profile-hq-scrim" aria-hidden="true" />

              <div className="relative z-10 p-3.5 sm:p-6 lg:p-7 flex flex-col justify-between gap-4 sm:gap-5 h-full">
                <div className="space-y-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="profile-eyebrow">
                        <Sparkles className="w-3.5 h-3.5" /> GUEST TRAINER SESSION
                      </span>
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-cyan-500/15 border border-cyan-400/40 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-cyan-200">
                        Guest · Not Saved Permanently
                      </span>
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/15 border border-amber-400/50 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-amber-300 font-mono-num">
                        LV {trainerLevel} · {trainerRankMeta.title}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center gap-4 min-w-0">
                    {/* Portrait + Gender pill */}
                    <div
                      data-testid="profile-character-portrait"
                      className="relative w-24 h-24 sm:w-28 sm:h-28 rounded-2xl bg-[#070B14]/95 border-2 border-amber-400/70 p-1 flex items-center justify-center shrink-0 shadow-[0_0_28px_rgba(245,158,11,0.22)] overflow-hidden"
                    >
                      <TrainerCharacterPreview
                        config={trainerCharacter.config}
                        variant="portrait"
                        showPedestal={false}
                        className="w-full h-full"
                      />
                      <span className="absolute bottom-1 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-full bg-[#090E19]/95 border border-amber-400/50 text-[8px] font-extrabold uppercase tracking-wider text-amber-300 whitespace-nowrap">
                        {outfitSummary.genderLabel}
                      </span>
                    </div>

                    <div className="space-y-1.5 min-w-0 flex-1">
                      <h1 className="font-display text-2xl sm:text-3xl font-black tracking-tight text-white truncate">
                        {guestSession?.displayName || 'Trainer_4821'}
                      </h1>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2 py-0.5 rounded-lg text-[11px] font-mono-num font-bold bg-slate-900/90 text-slate-300 border border-slate-700">
                          {guestSession?.id?.slice(0, 16) || 'guest_session'}
                        </span>
                        {trainerIdDisplay && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-mono-num text-cyan-200/95">
                            <Hash className="w-3 h-3 text-[#20E6F0]" />
                            Trainer ID: {trainerIdDisplay}
                          </span>
                        )}
                      </div>

                      {equippedAvatarLabel && (
                        <div className="inline-flex items-center gap-1.5 rounded-full bg-violet-500/15 border border-violet-400/45 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-violet-200">
                          <img src={avatarSrc} alt={equippedAvatarLabel} className="w-4 h-4 object-contain" />
                          Partner: {equippedAvatarLabel}
                        </div>
                      )}

                      <div className="text-[11px] text-cyan-200/90 font-semibold leading-snug">
                        Outfit: <span className="text-white">{outfitSummary.summaryLine}</span>{' '}
                        <span className="text-amber-300">({outfitSummary.presetName})</span>
                      </div>
                    </div>
                  </div>

                  <p className="text-xs text-slate-300/90">
                    Playing in Guest Mode. Unlock starters, milestone Pokémon, and partner avatars through Trainer Level progression, or customize your Trainer character appearance anytime.
                  </p>

                  <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onNavigate('character-creator')}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[40px] rounded-xl bg-[#20E6F0]/15 border border-[#20E6F0]/55 hover:bg-[#20E6F0]/25 text-[11px] sm:text-xs font-black uppercase tracking-wider text-[#20E6F0] cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{trainerCharacter.exists ? 'Character Studio' : 'Create Character'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        resetGuestIdentity();
                        setSavedMessage('Generated a fresh temporary guest session.');
                      }}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[40px] rounded-xl bg-slate-900/80 border border-slate-700 text-[11px] sm:text-xs font-bold uppercase tracking-wider text-slate-300 hover:text-white cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                      <span>Reset Guest</span>
                    </button>
                  </div>
                </div>

                <div className="pt-3.5 border-t border-slate-700/50 space-y-2">
                  <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onNavigate('draft-local', 'cpu:normal')}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[42px] rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-black text-xs uppercase tracking-wider shadow-[0_10px_26px_rgba(52,211,153,0.22)] transition-all cursor-pointer"
                    >
                      <Play className="w-4 h-4" fill="currentColor" />
                      Play PokéDraft vs CPU
                    </button>

                    <button
                      type="button"
                      data-testid="profile-draft-history-toggle"
                      onClick={() => setShowDraftHistory((prev) => !prev)}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-xl bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/50 text-amber-200 font-black text-xs uppercase tracking-wider transition-colors cursor-pointer"
                    >
                      <History className="w-3.5 h-3.5 shrink-0" />
                      <span>Draft History</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onNavigate('register')}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[40px] rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-[11px] sm:text-xs uppercase tracking-wider transition-colors cursor-pointer"
                    >
                      <UserPlus className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">Create Account</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onNavigate('login')}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[40px] rounded-xl bg-[#0B111E]/90 border border-slate-700 hover:border-amber-400/55 text-slate-100 font-bold text-[11px] sm:text-xs transition-colors cursor-pointer"
                    >
                      <LogIn className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                      <span>Sign In</span>
                    </button>
                  </div>
                </div>
              </div>
            </section>

            {/* Right Column (7 cols): Real-Time R3F Dual Pedestal 3D Stage */}
            <div className="lg:col-span-7 flex flex-col">
              {renderShowcaseSection(true)}
            </div>
          </div>

          {showDraftHistory && (
            <section className="rounded-2xl bg-[#0C121E]/92 border border-amber-400/35 p-3.5 sm:p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-sm sm:text-base font-black uppercase tracking-wider text-white inline-flex items-center gap-2">
                  <History className="w-4 h-4 text-amber-300" />
                  Draft History
                </h2>
                <button
                  type="button"
                  onClick={() => setShowDraftHistory(false)}
                  className="text-xs font-bold text-slate-400 hover:text-white cursor-pointer"
                >
                  Hide
                </button>
              </div>
              <DraftHistoryPanel onNavigate={onNavigate} />
            </section>
          )}

          {savedMessage && (
            <div className="rounded-xl bg-emerald-500/12 border border-emerald-500/35 px-4 py-3 text-xs font-semibold text-emerald-200 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{savedMessage}</span>
            </div>
          )}

          {error && (
            <div role="alert" className="rounded-xl bg-rose-500/12 border border-rose-500/35 px-4 py-3 text-xs font-semibold text-rose-200">
              {error}
            </div>
          )}

          {/* Public Active Squad Showcase */}
          <PublicActiveSquadCard
            squad={activeSquad}
            squadPower={squadPower}
            ownerName={guestSession?.displayName || 'Guest Trainer'}
            isOwnProfile
            onManageSquad={() => onNavigate('squad')}
            onOpenSquadBattle={() => setSquadBattleOpen(true)}
          />

          {/* Temporary Session Statistics + Guest Trainer Progression */}
          <GymBadgeCase
            earnedBadges={gymBadges}
            compact
            onOpenGauntlet={() => onNavigate('gauntlet')}
          />

          <TrainerProgressionHub
            onNavigate={onNavigate}
            activeAvatarKey={activeAvatarKey}
          />

          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold uppercase tracking-wider text-slate-300">
                Temporary Session Progress (Not Saved Across Devices)
              </span>
              <span className="text-[11px] text-cyan-300">
                Local Browser Session Only
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              {[
                { label: 'Session Drafts Completed', value: guestStats.draftsCompleted, accent: 'text-cyan-300', icon: Swords },
                { label: 'Session Matches Played', value: guestStats.matchesPlayed, accent: 'text-amber-300', icon: Sparkles },
                { label: 'Session Wins', value: guestStats.wins, accent: 'text-emerald-300', icon: Trophy },
              ].map(({ label, value, accent, icon: StatIcon }) => (
                <div
                  key={label}
                  className="rounded-2xl bg-[#0C121E]/92 border border-slate-800/90 p-4 sm:p-5 flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="text-[10px] sm:text-[11px] font-bold uppercase tracking-widest text-slate-400">
                      {label}
                    </div>
                    <div className={`mt-1.5 font-mono-num text-2xl sm:text-3xl font-black ${accent}`}>
                      {value}
                    </div>
                  </div>
                  <div className="w-10 h-10 rounded-xl bg-slate-900/90 border border-slate-800 flex items-center justify-center text-slate-400 shrink-0">
                    <StatIcon className="w-4 h-4" />
                  </div>
                </div>
              ))}
            </div>

            {guestStats.recentResults?.length > 0 && (
              <div className="rounded-2xl bg-[#0C121E]/92 border border-slate-800/90 p-4 space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Recent Temporary Session Matches
                </div>
                <div className="divide-y divide-slate-800/70">
                  {guestStats.recentResults.slice(0, 6).map((m) => (
                    <div key={m.id} className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded font-black text-[10px] uppercase ${
                            m.didWin
                              ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-400/35'
                              : 'bg-rose-500/15 text-rose-300 border border-rose-400/35'
                          }`}
                        >
                          {m.didWin ? 'WIN' : 'LOSS'}
                        </span>
                        <span className="font-bold text-slate-100">
                          vs {m.opponentName}
                        </span>
                        <span className="text-slate-400 font-mono-num">
                          ({m.teamSize}v{m.teamSize})
                        </span>
                      </div>
                      <span className="font-mono-num font-bold text-amber-300">
                        {m.playerScore} – {m.oppScore}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

        </div>

        <SquadVsSquadModal
          open={squadBattleOpen}
          onClose={() => setSquadBattleOpen(false)}
        />
      </main>
    );
  }

  // Build verified statistics list strictly from genuine database records (never fake placeholders)
  const statItems = [
    {
      key: 'rooms_created',
      label: 'Rooms Created',
      value: stats?.rooms_created ?? 0,
      accent: 'text-amber-300',
      icon: PlusSquare,
    },
    {
      key: 'rooms_joined',
      label: 'Rooms Joined',
      value: stats?.rooms_joined ?? 0,
      accent: 'text-sky-300',
      icon: Users,
    },
  ];
  if (typeof stats?.drafts_completed === 'number') {
    statItems.push({
      key: 'drafts_completed',
      label: 'Drafts Completed',
      value: stats.drafts_completed,
      accent: 'text-emerald-300',
      icon: Swords,
    });
  }
  if (typeof stats?.pokemon_drafted === 'number') {
    statItems.push({
      key: 'pokemon_drafted',
      label: 'Pokémon Drafted',
      value: stats.pokemon_drafted,
      accent: 'text-cyan-300',
      icon: Sparkles,
    });
  }
  if (typeof stats?.battles_won === 'number' && stats.battles_won > 0) {
    statItems.push({
      key: 'battles_won',
      label: 'Battle Wins',
      value: stats.battles_won,
      accent: 'text-amber-200',
      icon: Trophy,
    });
  }

  const activeRoomRoute = stats?.active_room
    ? getRoomResumeRoute(stats.active_room, stats.active_room.game_mode || 'draft')
    : 'lobby';

  return (
    <main
      className="profile-page"
      style={{
        backgroundImage:
          'linear-gradient(to right, rgba(32,230,240,0.045) 1px, transparent 1px), linear-gradient(to bottom, rgba(32,230,240,0.045) 1px, transparent 1px)',
        backgroundSize: '42px 42px',
      }}
    >
      <div className="profile-backdrop" aria-hidden="true" />
      <div className="profile-vignette" aria-hidden="true" />

      <div className="profile-content max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        <div className="flex items-center justify-between gap-3">
          <BackButton fallbackRoute="home" onNavigate={onNavigate} />
        </div>

        {/* 12-Column Responsive Split Hero: Glassmorphic Trainer Card (Left) + R3F Dual Pedestal 3D Stage (Right) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-stretch">
          <section className="lg:col-span-5 profile-hero profile-hq-card rounded-3xl border border-amber-400/50 bg-[#0A111F]/90 backdrop-blur-md overflow-hidden shadow-[0_24px_60px_rgba(0,0,0,0.72)] flex flex-col justify-between">
            <div className="profile-hq-art" aria-hidden="true" />
            <div className="profile-hq-scrim" aria-hidden="true" />

            <div className="relative z-10 p-5 sm:p-6 lg:p-7 flex flex-col justify-between gap-5 h-full">
              <div className="space-y-4">
                {/* Status Badges */}
                <div className="flex flex-wrap items-center gap-2">
                  <span className="profile-eyebrow">
                    <Sparkles className="w-3.5 h-3.5" /> TRAINER HEADQUARTERS
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/12 border border-emerald-400/35 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-emerald-300">
                    <span className="online-dot" /> Active Trainer
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/15 border border-amber-400/50 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-amber-300 font-mono-num">
                    LV {trainerLevel} · {trainerRankMeta.title}
                  </span>
                  {(() => {
                    const topHeroMedals = (bundle?.achievements || [])
                      .filter((a) => a.is_unlocked)
                      .slice()
                      .sort((a, b) => {
                        const ra = TIER_ORDER.indexOf(normalizeMedalTier(a.tier));
                        const rb = TIER_ORDER.indexOf(normalizeMedalTier(b.tier));
                        return (ra === -1 ? 99 : ra) - (rb === -1 ? 99 : rb);
                      })
                      .slice(0, 5);
                    if (topHeroMedals.length === 0) return null;
                    return (
                      <div
                        data-testid="profile-hero-mini-badges"
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#070d1c]/80 border border-cyan-300/35"
                        title="Unlocked Trainer Medals"
                      >
                        {topHeroMedals.map((ach) => (
                          <AchievementMedal
                            key={ach.id}
                            id={ach.id}
                            tier={ach.tier}
                            unlocked
                            size="xs"
                            showGlow={false}
                            title={ach.name}
                          />
                        ))}
                      </div>
                    );
                  })()}
                </div>

                {/* Trainer Avatar Portrait + Identity Details */}
                <div className="flex flex-col sm:flex-row sm:items-start gap-4 min-w-0">
                  <div className="flex flex-col items-center gap-2 shrink-0">
                    <div
                      data-testid="profile-character-portrait"
                      className="relative w-24 h-24 sm:w-28 sm:h-28 rounded-2xl bg-[#070B14]/95 border-2 border-amber-400/75 p-1 flex items-center justify-center shrink-0 shadow-[0_0_28px_rgba(245,158,11,0.22)] overflow-hidden"
                    >
                      <TrainerCharacterPreview
                        config={trainerCharacter.config}
                        variant="portrait"
                        showPedestal={false}
                        className="w-full h-full"
                      />
                      <span className="absolute bottom-1 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-full bg-[#090E19]/95 border border-amber-400/50 text-[8px] font-extrabold uppercase tracking-wider text-amber-300 whitespace-nowrap">
                        {outfitSummary.genderLabel}
                      </span>
                    </div>

                    <div className="profile-avatar-pedestal relative w-14 h-14 rounded-xl bg-[#070B14]/90 border border-amber-400/45 p-1.5 flex items-center justify-center">
                      <img
                        src={avatarSrc}
                        alt={profile?.display_name || 'Partner Pokémon avatar'}
                        className="w-full h-full object-contain drop-shadow-[0_6px_12px_rgba(0,0,0,0.65)]"
                      />
                    </div>
                  </div>

                  <div className="space-y-2 min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-2">
                      <h1 className="font-display text-2xl sm:text-3xl font-black tracking-tight text-white truncate">
                        {profile?.display_name || 'Trainer'}
                      </h1>
                      {profile?.username && (
                        <span className="px-2.5 py-0.5 rounded-lg text-xs font-mono-num font-bold bg-amber-400/15 text-amber-300 border border-amber-400/35">
                          @{profile.username}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-col gap-1 text-xs text-slate-300/90">
                      {trainerIdDisplay && (
                        <span className="inline-flex items-center gap-1.5 font-mono-num text-cyan-200/95">
                          <Hash className="w-3.5 h-3.5 text-[#20E6F0]" />
                          Trainer ID: {trainerIdDisplay}
                        </span>
                      )}
                      {user?.email && (
                        <span className="inline-flex items-center gap-1.5">
                          <Mail className="w-3.5 h-3.5 text-amber-300/80" />
                          <span className="truncate max-w-[260px]">{user.email}</span>
                        </span>
                      )}
                      {createdDate && (
                        <span className="inline-flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-sky-300/80" />
                          Joined {createdDate}
                        </span>
                      )}
                    </div>

                    {equippedAvatarLabel && (
                      <div className="inline-flex items-center gap-1.5 rounded-full bg-violet-500/15 border border-violet-400/45 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-violet-200">
                        Partner: {equippedAvatarLabel}
                      </div>
                    )}

                    <div className="text-[11px] text-cyan-200/90 font-semibold leading-snug">
                      Outfit: <span className="text-white">{outfitSummary.summaryLine}</span>{' '}
                      <span className="text-amber-300">({outfitSummary.presetName})</span>
                    </div>
                  </div>
                </div>

                {/* Account & Character Studio Controls */}
                <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => onNavigate('character-creator')}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[40px] rounded-xl bg-[#20E6F0]/15 border border-[#20E6F0]/55 hover:bg-[#20E6F0]/25 text-[11px] sm:text-xs font-black uppercase tracking-wider text-[#20E6F0] cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{trainerCharacter.exists ? 'Customize' : 'Create Character'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[40px] rounded-xl bg-rose-500/12 border border-rose-500/35 text-[11px] sm:text-xs font-extrabold uppercase tracking-wider text-rose-200 hover:bg-rose-500/22 transition-colors cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5 shrink-0" />
                    <span>Sign Out</span>
                  </button>
                </div>
              </div>

              {/* Integrated Lobby Action Bar */}
              <div className="pt-3.5 border-t border-slate-700/50 space-y-2">
                <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onNavigate('create-room')}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[40px] rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-[11px] sm:text-xs uppercase tracking-wider shadow-[0_10px_26px_rgba(245,158,11,0.22)] transition-all cursor-pointer"
                  >
                    <PlusSquare className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">Private Room</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onNavigate('join-room')}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[40px] rounded-xl bg-[#0B111E]/90 border border-slate-700 hover:border-amber-400/55 text-slate-100 font-bold text-[11px] sm:text-xs transition-colors cursor-pointer"
                  >
                    <KeyRound className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                    <span className="truncate">Join Code</span>
                  </button>

                  <button
                    type="button"
                    data-testid="profile-draft-history-toggle"
                    onClick={() => setShowDraftHistory((prev) => !prev)}
                    className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-xl bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/50 text-amber-200 font-black text-[11px] sm:text-xs uppercase tracking-wider transition-colors cursor-pointer"
                  >
                    <History className="w-3.5 h-3.5 shrink-0" />
                    <span>Draft History</span>
                  </button>
                </div>

                {stats?.active_room_id && (
                  <button
                    type="button"
                    onClick={() => onNavigate(activeRoomRoute, stats.active_room_id)}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[40px] rounded-xl bg-emerald-500/15 border border-emerald-400/45 text-emerald-200 font-bold text-xs hover:bg-emerald-500/25 transition-colors cursor-pointer"
                  >
                    <DoorOpen className="w-4 h-4" />
                    <span>
                      Rejoin Active Lobby
                      {stats?.active_room?.invite_code ? ` · ${stats.active_room.invite_code}` : ''}
                    </span>
                  </button>
                )}
              </div>
            </div>
          </section>

          {/* Right Column (7 cols): Real-Time R3F Dual Pedestal 3D Stage */}
          <div className="lg:col-span-7 flex flex-col">
            {renderShowcaseSection(true)}
          </div>
        </div>

        {showDraftHistory && (
          <section className="rounded-2xl bg-[#0C121E]/92 border border-amber-400/35 p-3.5 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-sm sm:text-base font-black uppercase tracking-wider text-white inline-flex items-center gap-2">
                <History className="w-4 h-4 text-amber-300" />
                Draft History
              </h2>
              <button
                type="button"
                onClick={() => setShowDraftHistory(false)}
                className="text-xs font-bold text-slate-400 hover:text-white cursor-pointer"
              >
                Hide
              </button>
            </div>
            <DraftHistoryPanel onNavigate={onNavigate} />
          </section>
        )}

        {pendingGuestMigration && (
          <div className="rounded-xl bg-cyan-500/12 border border-cyan-400/35 px-4 py-3 text-xs text-cyan-100 flex flex-wrap items-center justify-between gap-2">
            <span>
              Signed into your permanent account (<strong className="text-amber-300">@{profile?.username || profile?.display_name}</strong>). Your saved account data remains intact and was not overwritten. You can safely link prior Guest progress ({pendingGuestMigration.stats?.matchesPlayed || 0} matches) without duplicating XP:
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={importingGuest}
                onClick={handleImportGuestProgress}
                className="px-3 py-1 rounded-lg bg-amber-400 text-slate-950 text-[11px] font-black cursor-pointer disabled:opacity-50"
              >
                {importingGuest ? 'Linking...' : 'Link Guest Progress'}
              </button>
              <button
                type="button"
                onClick={dismissGuestMigration}
                className="px-3 py-1 rounded-lg bg-slate-900 border border-slate-700 text-[11px] font-bold text-slate-200 hover:text-white cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {savedMessage && (
          <div className="rounded-xl bg-emerald-500/12 border border-emerald-500/35 px-4 py-3 text-xs font-semibold text-emerald-200 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{savedMessage}</span>
          </div>
        )}

        {error && (
          <div role="alert" className="rounded-xl bg-rose-500/12 border border-rose-500/35 px-4 py-3 text-xs font-semibold text-rose-200">
            {error}
          </div>
        )}

        {/* Public Active Squad Showcase */}
        <PublicActiveSquadCard
          squad={activeSquad}
          squadPower={squadPower}
          ownerName={profile?.display_name || 'Trainer'}
          isOwnProfile
          onManageSquad={() => onNavigate('squad')}
          onOpenSquadBattle={() => setSquadBattleOpen(true)}
        />

        {/* League Gym Badge Case */}
        <GymBadgeCase
          earnedBadges={gymBadges}
          compact
          onOpenGauntlet={() => onNavigate('gauntlet')}
        />

        {/* PokéPacks Featured Trading Card Showcase */}
        {featuredPackCard?.card && (
          <section
            aria-label="PokéPacks Featured Card Showcase"
            className="rounded-2xl border border-amber-400/45 bg-gradient-to-r from-[#111526]/95 via-[#0E1324]/95 to-[#0B1020]/95 p-4 sm:p-5 flex flex-col sm:flex-row items-center justify-between gap-4 shadow-[0_0_28px_rgba(245,158,11,0.14)]"
          >
            <div className="flex items-center gap-4">
              <PokeTradingCard
                card={featuredPackCard.card}
                size="sm"
                onClick={() => onNavigate('pokepacks', 'binder')}
              />
              <div className="space-y-1">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-400/20 border border-amber-400/50 text-[9px] font-black uppercase tracking-widest text-amber-300">
                  <Sparkles className="w-3 h-3" />
                  POKÉPACKS PROFILE SHOWCASE
                </span>
                <h3 className="font-display text-lg font-black text-white">
                  {featuredPackCard.card.name}
                </h3>
                <div className="text-xs text-slate-300">
                  {featuredPackCard.card.card_number} · {getRarityMeta(featuredPackCard.card.rarity).label} ·{' '}
                  <span className="text-amber-300 font-mono-num font-bold">
                    {Number(featuredPackCard.card.market_value || 0).toLocaleString()} PokéCoins
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onNavigate('pokepacks', 'binder')}
                className="px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs uppercase cursor-pointer"
              >
                Open Showcase Binder
              </button>
              <button
                type="button"
                onClick={() => onNavigate('pokepacks', 'open')}
                className="px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-700 hover:border-cyan-400 text-xs font-bold text-slate-200 cursor-pointer"
              >
                Open More Packs
              </button>
            </div>
          </section>
        )}

        {/* Trainer Progression System (Levels 1-100, Collection, Missions, Milestones, Achievements) */}
        <TrainerProgressionHub
          onNavigate={onNavigate}
          activeAvatarKey={activeAvatarKey}
        />

        {/* Verified Compact Trainer Statistics — Balanced 5-Column Frosted Glass Row */}
        <section
          aria-label="Trainer statistics"
          className={`profile-stats-grid grid grid-cols-2 sm:grid-cols-3 ${
            statItems.length >= 5
              ? 'lg:grid-cols-5'
              : statItems.length >= 4
                ? 'lg:grid-cols-4'
                : 'lg:grid-cols-3'
          } gap-3.5`}
        >
          {statItems.map(({ key, label, value, accent, icon: StatIcon }) => (
            <div
              key={key}
              className="profile-stat-card rounded-2xl bg-[#0b1326]/72 backdrop-blur-xl border border-white/15 hover:border-cyan-400/45 shadow-[0_10px_28px_rgba(0,0,0,0.38)] ring-1 ring-inset ring-white/10 p-4 flex items-center justify-between gap-3 transition-colors"
            >
              <div className="min-w-0">
                <div className="text-[10px] sm:text-[11px] font-bold uppercase tracking-widest text-slate-300 truncate">
                  {label}
                </div>
                <div className={`mt-1.5 font-mono-num text-2xl sm:text-3xl font-black ${accent}`}>
                  {statsLoading ? '—' : value}
                </div>
              </div>
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-cyan-500/15 to-amber-400/15 border border-white/15 flex items-center justify-center text-cyan-200 shrink-0">
                <StatIcon className="w-4 h-4" />
              </div>
            </div>
          ))}
        </section>

      </div>

      <SquadVsSquadModal
        open={squadBattleOpen}
        onClose={() => setSquadBattleOpen(false)}
      />
    </main>
  );
}
