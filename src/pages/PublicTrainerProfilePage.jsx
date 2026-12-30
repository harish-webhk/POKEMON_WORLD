import { useCallback, useEffect, useState } from 'react';
import {
  Award,
  Check,
  Flag,
  Gamepad2,
  Loader2,
  Lock,
  ShieldAlert,
  Sparkles,
  Swords,
  Trophy,
  UserMinus,
  UserPlus,
} from 'lucide-react';
import BackButton from '../components/BackButton.jsx';
import GymBadgeCase from '../components/gauntlet/GymBadgeCase.jsx';
import AchievementMedal from '../components/achievements/AchievementMedal.tsx';
import PublicActiveSquadCard from '../components/squad/PublicActiveSquadCard.jsx';
import SquadVsSquadModal from '../components/squad/SquadVsSquadModal.jsx';
import { useAuth } from '../hooks/useAuth.jsx';
import { fetchTrainerGymBadges } from '../services/gauntletService.js';
import { fetchPublicTrainerActiveSquad } from '../services/squadChallengeService.js';
import {
  COMMUNITY_GAME_MODES,
  createAndSendGameInvitation,
  fetchPublicTrainerProfile,
  formatGameModeBadge,
  removeFriendship,
  reportTrainer,
  respondFriendRequest,
  sendFriendRequest,
} from '../services/communityService.js';

export default function PublicTrainerProfilePage({ trainerIdentifier, onNavigate }) {
  const { isRegistered, profile: myProfile } = useAuth();
  const [trainer, setTrainer] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [inviteMode, setInviteMode] = useState('pokedraft');
  const [showReportBox, setShowReportBox] = useState(false);
  const [reportReason, setReportReason] = useState('');
  const [gymBadges, setGymBadges] = useState([]);
  const [publicSquad, setPublicSquad] = useState([]);
  const [publicSquadPower, setPublicSquadPower] = useState(0);
  const [squadLoading, setSquadLoading] = useState(false);
  const [challengeModalOpen, setChallengeModalOpen] = useState(false);

  const loadProfile = useCallback(async () => {
    if (!trainerIdentifier) {
      setTrainer(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await fetchPublicTrainerProfile(trainerIdentifier);
      setTrainer(data);
      if (data?.trainerId) {
        fetchTrainerGymBadges(data.trainerId)
          .then((rows) => setGymBadges(rows || []))
          .catch(() => {});

        setSquadLoading(true);
        fetchPublicTrainerActiveSquad(data.trainerId)
          .then((res) => {
            setPublicSquad(res?.squad || []);
            setPublicSquadPower(res?.squadPower || 0);
          })
          .catch(() => {
            setPublicSquad([]);
            setPublicSquadPower(0);
          })
          .finally(() => setSquadLoading(false));
      }
      if (!data) setError('Trainer profile not found.');
    } catch (err) {
      setError(err.message || 'Unable to load trainer profile.');
    } finally {
      setLoading(false);
    }
  }, [trainerIdentifier]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  const handleAddFriend = async () => {
    if (!isRegistered) {
      setFeedback({ type: 'error', message: 'Sign in to send friend requests.' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      await sendFriendRequest(trainer.trainerId);
      setFeedback({ type: 'success', message: 'Friend request sent!' });
      await loadProfile();
    } catch (err) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setBusy(false);
    }
  };

  const handleAcceptRequest = async () => {
    if (!trainer?.pendingRequestId) return;
    setBusy(true);
    setFeedback(null);
    try {
      await respondFriendRequest(trainer.pendingRequestId, 'accept');
      setFeedback({ type: 'success', message: 'You are now friends!' });
      await loadProfile();
    } catch (err) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveFriend = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      await removeFriendship(trainer.trainerId);
      setFeedback({ type: 'success', message: 'Removed from friends list.' });
      await loadProfile();
    } catch (err) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setBusy(false);
    }
  };

  const handleInviteToPlay = async () => {
    if (!isRegistered) {
      setFeedback({ type: 'error', message: 'Sign in to send multiplayer game invitations.' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const res = await createAndSendGameInvitation({
        recipientId: trainer.trainerId,
        gameMode: inviteMode,
        displayName: myProfile?.display_name || myProfile?.username || 'Trainer',
      });
      onNavigate?.(res.targetRoute, res.roomId);
    } catch (err) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitReport = async (e) => {
    e.preventDefault();
    if (!isRegistered) {
      setFeedback({ type: 'error', message: 'Sign in to submit a report.' });
      return;
    }
    if (reportReason.trim().length < 3) {
      setFeedback({ type: 'error', message: 'Please enter a brief reason (at least 3 characters).' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      await reportTrainer(trainer.trainerId, reportReason.trim());
      setShowReportBox(false);
      setReportReason('');
      setFeedback({ type: 'success', message: 'Report submitted for review.' });
    } catch (err) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="min-h-dvh overflow-x-hidden bg-transparent text-white">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 space-y-5">
        <div className="flex items-center gap-3">
          <BackButton onNavigate={onNavigate} />
          <span className="text-xs font-black uppercase tracking-widest text-slate-300">
            Public Trainer Profile
          </span>
        </div>

        {loading ? (
          <div className="pl-glass-card p-12 flex flex-col items-center justify-center gap-3 text-sm text-cyan-200">
            <Loader2 className="w-6 h-6 animate-spin text-[#20E6F0]" />
            <span>Loading trainer dossier...</span>
          </div>
        ) : error || !trainer ? (
          <div className="pl-glass-card border-rose-500/40 p-8 text-center space-y-3">
            <ShieldAlert className="w-8 h-8 text-rose-400 mx-auto" />
            <div className="text-base font-bold text-white">{error || 'Trainer not found'}</div>
            <button
              type="button"
              onClick={() => onNavigate?.('community')}
              className="px-5 pl-btn-cyan text-xs uppercase tracking-wider cursor-pointer"
            >
              Return to Friends Hub
            </button>
          </div>
        ) : (
          <div className="space-y-5">
            {feedback && (
              <div
                className={`rounded-xl px-4 py-2.5 text-xs font-semibold border ${
                  feedback.type === 'error'
                    ? 'bg-rose-950/40 border-rose-500/45 text-rose-200'
                    : 'bg-emerald-950/40 border-emerald-500/45 text-emerald-200'
                }`}
              >
                {feedback.message}
              </div>
            )}

            {/* Top Identity & Actions Card */}
            <section className="pl-glass-card border-cyan-400/35 p-6 flex flex-col md:flex-row md:items-center justify-between gap-6">
              <div className="flex items-center gap-5">
                <div className="relative shrink-0">
                  <img
                    src={trainer.avatarUrl}
                    alt={trainer.displayName}
                    className="w-20 h-20 sm:w-24 sm:h-24 rounded-full object-cover border-2 border-[#20E6F0] bg-slate-900 shadow-[0_0_25px_rgba(32,230,240,0.3)]"
                  />
                  <span
                    className={`absolute bottom-1 right-1 w-4 h-4 rounded-full border-2 border-[#0B1220] ${
                      trainer.presenceStatus === 'offline' ? 'bg-slate-500' : 'bg-emerald-400'
                    }`}
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-full bg-amber-400/15 border border-amber-400/50 text-[10px] font-black uppercase tracking-wider text-amber-300">
                      LV. {trainer.level} · {trainer.rankTitle}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full border text-[10px] font-bold ${
                        trainer.presenceStatus === 'offline'
                          ? 'bg-slate-800 border-slate-700 text-slate-400'
                          : 'bg-emerald-500/15 border-emerald-400/45 text-emerald-300'
                      }`}
                    >
                      {trainer.presenceStatus === 'in_game'
                        ? formatGameModeBadge(trainer.currentGameMode)
                        : trainer.presenceStatus === 'online'
                          ? 'Online'
                          : 'Offline'}
                    </span>
                  </div>

                  <h1 className="text-2xl sm:text-3xl font-black uppercase tracking-wide pl-title-gradient">
                    {trainer.displayName}
                  </h1>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-300">
                    {trainer.username && (
                      <span className="text-[#20E6F0] font-bold">@{trainer.username}</span>
                    )}
                    <span>Trainer ID: {trainer.trainerCode}</span>
                    <span>Partner: <strong className="text-amber-300">{trainer.partnerName}</strong></span>
                  </div>
                </div>
              </div>

              {!trainer.isSelf && (
                <div className="flex flex-col gap-2.5 shrink-0">
                  <div className="flex flex-wrap items-center gap-2">
                    {trainer.isFriend ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleRemoveFriend}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-rose-950/60 border border-slate-700 hover:border-rose-500/50 text-xs font-bold text-slate-200 cursor-pointer"
                      >
                        <UserMinus className="w-3.5 h-3.5" />
                        Remove Friend
                      </button>
                    ) : trainer.requestDirection === 'incoming' ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleAcceptRequest}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Accept Request
                      </button>
                    ) : trainer.requestDirection === 'outgoing' ? (
                      <span className="px-3.5 py-2 rounded-xl bg-amber-500/15 border border-amber-400/40 text-xs font-bold text-amber-300">
                        Friend Request Pending
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleAddFriend}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black cursor-pointer"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        Add Friend
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setShowReportBox((v) => !v)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-slate-300 cursor-pointer"
                    >
                      <Flag className="w-3.5 h-3.5 text-rose-400" />
                      Report Player
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <select
                      value={inviteMode}
                      onChange={(e) => setInviteMode(e.target.value)}
                      aria-label="Select game mode for invitation"
                      className="pl-input px-3 min-h-[44px] text-xs outline-none"
                    >
                      {COMMUNITY_GAME_MODES.map((m) => (
                        <option key={m.id} value={m.id} className="bg-[#0d1422] text-white">
                          {m.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleInviteToPlay}
                      className="inline-flex items-center gap-1.5 px-4 pl-btn-cyan text-xs uppercase tracking-wider cursor-pointer"
                    >
                      <Gamepad2 className="w-3.5 h-3.5" />
                      Invite to Play
                    </button>
                  </div>
                </div>
              )}
            </section>

            {showReportBox && !trainer.isSelf && (
              <form
                onSubmit={handleSubmitReport}
                className="pl-glass-card border-rose-500/40 p-4 space-y-3"
              >
                <div className="text-xs font-black uppercase tracking-wider text-rose-300">
                  Report Trainer
                </div>
                <textarea
                  rows={2}
                  value={reportReason}
                  onChange={(e) => setReportReason(e.target.value)}
                  placeholder="Describe the issue (e.g., inappropriate username, match griefing)..."
                  className="w-full pl-input p-2.5 text-xs outline-none"
                />
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowReportBox(false)}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 text-xs text-slate-300 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={busy}
                    className="px-3.5 py-1.5 rounded-lg bg-rose-500 hover:bg-rose-400 text-white text-xs font-bold cursor-pointer"
                  >
                    Submit Report
                  </button>
                </div>
              </form>
            )}

            {/* Competitive Statistics Grid */}
            <section className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { label: 'Battle Wins', value: trainer.wins, accent: 'text-emerald-400', icon: Trophy },
                { label: 'Battle Losses', value: trainer.losses, accent: 'text-rose-300', icon: Swords },
                { label: 'PokéDraft Matches', value: trainer.pokedraftMatches, accent: 'text-[#20E6F0]', icon: Sparkles },
                { label: 'Pokémon Collected', value: trainer.collectionCount, accent: 'text-amber-400', icon: Award },
              ].map((stat) => {
                const Icon = stat.icon;
                return (
                  <div
                    key={stat.label}
                    className="pl-glass-card pl-glass-card-hover p-4 space-y-1"
                  >
                    <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-300">
                      <span>{stat.label}</span>
                      <Icon className={`w-4 h-4 ${stat.accent}`} />
                    </div>
                    <div className={`text-2xl font-black ${stat.accent}`}>{stat.value}</div>
                  </div>
                );
              })}
            </section>

            {/* Secondary Mode Breakdown */}
            <section className="pl-glass-card p-4 grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
              <div>
                <div className="text-slate-400 uppercase text-[10px] font-bold">Total XP</div>
                <div className="text-base font-black text-white mt-0.5">
                  {trainer.totalXp.toLocaleString()} XP
                </div>
              </div>
              <div>
                <div className="text-slate-400 uppercase text-[10px] font-bold">Matches Played</div>
                <div className="text-base font-black text-white mt-0.5">{trainer.matchesPlayed}</div>
              </div>
              <div>
                <div className="text-slate-400 uppercase text-[10px] font-bold">PokéAuction Wins</div>
                <div className="text-base font-black text-amber-300 mt-0.5">
                  {trainer.pokeauctionWins}
                </div>
              </div>
              <div>
                <div className="text-slate-400 uppercase text-[10px] font-bold">Arena Matches</div>
                <div className="text-base font-black text-[#20E6F0] mt-0.5">
                  {trainer.arena2dMatches}
                </div>
              </div>
            </section>

            {/* Public Active Squad Showcase */}
            <PublicActiveSquadCard
              squad={publicSquad}
              squadPower={publicSquadPower}
              ownerName={trainer.displayName}
              isOwnProfile={trainer.isSelf}
              loading={squadLoading}
              onManageSquad={() => onNavigate?.('squad')}
              onOpenSquadBattle={() => setChallengeModalOpen(true)}
              onChallengeSquad={() => setChallengeModalOpen(true)}
            />

            {/* League Gym Badge Case */}
            <GymBadgeCase earnedBadges={gymBadges} compact />

            {/* Achievement Badges */}
            <section className="pl-glass-card p-5 space-y-3">
              <div className="flex items-center gap-2">
                <Award className="w-4 h-4 text-amber-400" />
                <h2 className="text-xs font-black uppercase tracking-widest text-white">
                  Achievement Badges
                </h2>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                {(trainer.badges || []).map((badge) => (
                  <div
                    key={badge.id}
                    className={`rounded-xl border p-3 flex items-center gap-3 ${
                      badge.unlocked
                        ? 'pl-glass-inset border-amber-400/45'
                        : 'pl-glass-inset border-white/10 opacity-75'
                    }`}
                  >
                    <AchievementMedal
                      id={badge.id}
                      tier={badge.tier}
                      unlocked={Boolean(badge.unlocked)}
                      size="sm"
                      showGlow={Boolean(badge.unlocked)}
                      title={badge.name}
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-black text-white truncate">{badge.name}</div>
                      <div className="text-[10px] text-slate-400 truncate">
                        {badge.condition_label}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}
      </div>

      <SquadVsSquadModal
        open={challengeModalOpen}
        onClose={() => setChallengeModalOpen(false)}
        initialOpponent={
          !trainer?.isSelf && publicSquad.length > 0
            ? {
                id: trainer.trainerId,
                key: `trainer:${trainer.trainerId}`,
                userId: trainer.trainerId,
                name: trainer.username ? `@${trainer.username}` : trainer.displayName,
                type: 'trainer',
                squad: publicSquad,
                squadPower: publicSquadPower,
              }
            : null
        }
      />
    </main>
  );
}
