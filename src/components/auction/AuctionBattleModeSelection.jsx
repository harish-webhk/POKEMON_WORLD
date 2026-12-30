import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Crown,
  Flame,
  Loader2,
  Lock,
  Radio,
  ShieldAlert,
  Sparkles,
  Swords,
  Trophy,
  Zap,
} from 'lucide-react';
import { AUCTION_BATTLE_MODES, formatCoins } from '../../utils/auctionConfig.js';
import { playSound } from '../../services/soundManager.js';
import PlayerTeamAuctionPanel from './PlayerTeamAuctionPanel.jsx';

const MODE_VISUALS = {
  arena: {
    icon: Swords,
    cardBorder: 'border-amber-400/45 hover:border-amber-300',
    glow: 'hover:shadow-[0_18px_42px_rgba(251,191,36,0.22)]',
    badgeClass: 'bg-amber-400/20 border-amber-400/50 text-amber-200',
    buttonClass: 'bg-gradient-to-r from-amber-300 via-amber-400 to-yellow-400 hover:brightness-110 text-slate-950',
    chips: ['Official Artwork', 'HP Bars & Moves', 'Abilities & Weather'],
  },
  classic: {
    icon: Zap,
    cardBorder: 'border-cyan-400/45 hover:border-cyan-300',
    glow: 'hover:shadow-[0_18px_42px_rgba(34,211,238,0.22)]',
    badgeClass: 'bg-cyan-400/20 border-cyan-400/50 text-cyan-200',
    buttonClass: 'bg-gradient-to-r from-cyan-400 via-sky-400 to-cyan-300 hover:brightness-110 text-slate-950',
    chips: ['Role-by-Role Clashes', 'Card Clash Arena', 'Type & Stat Duels'],
  },
  autobattle: {
    icon: Flame,
    cardBorder: 'border-amber-300/50 hover:border-cyan-300',
    glow: 'hover:shadow-[0_18px_44px_rgba(34,211,238,0.24)]',
    badgeClass: 'bg-gradient-to-r from-cyan-500/25 to-amber-500/25 border-amber-300/55 text-amber-200',
    buttonClass: 'bg-gradient-to-r from-amber-300 via-yellow-300 to-cyan-400 hover:brightness-110 text-slate-950',
    chips: ['2.5D Auto Combat', '10–15s Rounds', 'Live Moves & K.O.'],
  },
};

const SUPPORTED_ACTIVE_MODES = new Set(['arena', 'classic', 'autobattle']);

export default function AuctionBattleModeSelection({
  auction,
  currentUserId,
  oppDisplayName,
  activeBattleMode = null,
  activeBattlePhase = null,
  onResumeActiveBattle = null,
  onLaunchAutoBattle = null,
}) {
  const {
    room,
    myTeam,
    opponentTeam,
    myWallet,
    opponentWallet,
    requiredTeamSize,
    bothTeamsFull,
    modeSessions = { arena: null, classic: null, autobattle: null },
    actionLoading,
    realtimeStatus,
    error,
    selectBattleMode,
  } = auction;

  const [selectedKey, setSelectedKey] = useState(null);
  const [imgFallbacks, setImgFallbacks] = useState({});

  const isHost = Boolean(room && currentUserId && room.host_id === currentUserId);
  const normalizedActiveMode = SUPPORTED_ACTIVE_MODES.has(activeBattleMode)
    ? activeBattleMode
    : null;
  const activeModeState = normalizedActiveMode ? modeSessions?.[normalizedActiveMode] : null;
  const hasResumableActiveBattle =
    Boolean(normalizedActiveMode) &&
    (activeModeState ? activeModeState.status === 'active' : activeBattlePhase === 'battle');
  const canLaunch = isHost && bothTeamsFull && !actionLoading;

  const handleSelectMode = async (modeKey) => {
    const modeState = modeSessions?.[modeKey] || null;
    const isCompletedOrActive =
      modeState?.status === 'completed' || modeState?.status === 'active';

    if (modeKey === 'autobattle' && onLaunchAutoBattle) {
      if (!canLaunch && !isCompletedOrActive) return;
      setSelectedKey('autobattle');
      playSound('confirm', { forceGesture: true });
      try {
        await onLaunchAutoBattle(modeState);
      } finally {
        setSelectedKey(null);
      }
      return;
    }

    if (modeState && modeKey === normalizedActiveMode && onResumeActiveBattle) {
      playSound('confirm', { forceGesture: true });
      onResumeActiveBattle(modeKey);
      return;
    }
    if (!canLaunch) return;
    setSelectedKey(modeKey);
    playSound('confirm', { forceGesture: true });
    try {
      await selectBattleMode(modeKey);
      onResumeActiveBattle?.(modeKey);
    } catch {
      setSelectedKey(null);
    }
  };

  return (
    <div className="w-full max-w-6xl mx-auto space-y-6 pt-2 pb-8 overflow-x-hidden">
      {/* Finalized Header Banner */}
      <section className="rounded-2xl bg-[#0d1422]/70 backdrop-blur-md border border-white/15 p-5 sm:p-6 text-center space-y-3 shadow-[0_12px_40px_rgba(0,0,0,0.45)] ring-1 ring-inset ring-white/10">
        <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/45 text-[11px] font-black uppercase tracking-[0.2em] text-emerald-300">
          <CheckCircle2 className="w-3.5 h-3.5" />
          Auction Complete · Both Teams Finalized
        </div>

        <h1 className="font-display text-2xl sm:text-4xl font-black uppercase tracking-tight bg-gradient-to-r from-cyan-200 via-white to-amber-300 bg-clip-text text-transparent">
          Choose Your Battle Mode
        </h1>

        <p className="text-xs sm:text-sm text-slate-200/90 max-w-2xl mx-auto">
          Your teams of{' '}
          <strong className="text-amber-300">{requiredTeamSize} Pokémon</strong> each are locked in.
          {isHost
            ? ' Choose Arena Battle, Classic Battle, or Auto Battle below to launch the showdown for both trainers.'
            : ' Waiting for the room host to choose Arena Battle, Classic Battle, or Auto Battle.'}
        </p>

        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1 text-xs">
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#070b14]/75 border border-white/12 text-slate-200 font-semibold">
            <Crown className="w-3.5 h-3.5 text-amber-300" />
            {isHost ? 'You are Host · Choose Battle Mode' : 'Host Selects Battle Mode'}
          </span>
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#070b14]/75 border border-white/12 text-emerald-300 font-semibold">
            <Radio className="w-3.5 h-3.5" />
            {realtimeStatus === 'SUBSCRIBED' ? 'Realtime Synced' : 'Live Syncing'}
          </span>
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#070b14]/75 border border-white/12 font-mono-num text-slate-300">
            Spent: <strong className="text-amber-300">{formatCoins(myWallet?.spent_balance ?? 0)}</strong> vs{' '}
            <strong className="text-rose-300">{formatCoins(opponentWallet?.spent_balance ?? 0)}</strong>
          </span>
        </div>

        {hasResumableActiveBattle && onResumeActiveBattle && (
          <div className="pt-2">
            <button
              type="button"
              onClick={() => onResumeActiveBattle(normalizedActiveMode)}
              className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-300 via-amber-400 to-cyan-400 hover:brightness-110 text-slate-950 font-black text-xs uppercase tracking-wider shadow-[0_0_24px_rgba(251,191,36,0.3)] cursor-pointer"
            >
              <Swords className="w-4 h-4" />
              Resume Active{' '}
              {normalizedActiveMode === 'arena'
                ? 'Arena Battle'
                : normalizedActiveMode === 'classic'
                  ? 'Classic Simulation'
                  : 'Auto Battle'}{' '}
              ▶
            </button>
          </div>
        )}
      </section>

      {error && (
        <div
          role="alert"
          className="rounded-xl bg-rose-500/15 backdrop-blur-md border border-rose-500/45 px-4 py-3 text-xs text-rose-200 flex items-center gap-2"
        >
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {!bothTeamsFull && (
        <div className="rounded-xl bg-amber-500/15 backdrop-blur-md border border-amber-400/45 px-4 py-3 text-xs text-amber-200 text-center font-semibold">
          Both players must complete all {requiredTeamSize} Pokémon selections before battle mode selection unlocks.
        </div>
      )}

      {/* Three Distinct Clickable Battle Mode Cards (Arena, Classic, Auto Battle) */}
      <section
        aria-label="PokéAuction Battle Mode Options"
        className="grid grid-cols-1 md:grid-cols-3 gap-5 items-stretch"
      >
        {AUCTION_BATTLE_MODES.map((mode) => {
          const vis = MODE_VISUALS[mode.key] || MODE_VISUALS.arena;
          const Icon = vis.icon;
          const modeState = modeSessions?.[mode.key] || null;
          const isModeCompleted = modeState?.status === 'completed';
          const isModeActive = modeState?.status === 'active';
          const isLaunchingThis = (actionLoading || selectedKey === mode.key) && selectedKey === mode.key;
          const isSelectedCard = selectedKey === mode.key;
          const src = imgFallbacks[mode.key] ? mode.fallbackImageUrl : mode.imageUrl;
          const myScoreVal = isHost ? (modeState?.teamAScore ?? 0) : (modeState?.teamBScore ?? 0);
          const oppScoreVal = isHost ? (modeState?.teamBScore ?? 0) : (modeState?.teamAScore ?? 0);
          const modeButtonAllowed = Boolean(
            canLaunch ||
              (mode.key === 'autobattle' && (isModeCompleted || isModeActive) && onLaunchAutoBattle) ||
              (modeState && mode.key === normalizedActiveMode && onResumeActiveBattle)
          );

          return (
            <article
              key={mode.key}
              data-testid={`battle-mode-card-${mode.key}`}
              data-mode-status={modeState?.status || 'unstarted'}
              className={`group relative rounded-2xl bg-[#0d1422]/70 backdrop-blur-md border-2 overflow-hidden flex flex-col justify-between transition-all duration-300 shadow-[0_12px_36px_rgba(0,0,0,0.45)] ring-1 ring-inset ring-white/10 ${
                vis.cardBorder
              } ${vis.glow} ${
                isSelectedCard ? 'ring-2 ring-amber-300/70 -translate-y-1' : 'hover:-translate-y-1'
              }`}
            >
              {/* Artwork Illustration Header */}
              <div className="relative h-44 sm:h-48 overflow-hidden bg-[#070B13]">
                <img
                  src={src}
                  alt={mode.title}
                  onError={() =>
                    setImgFallbacks((prev) => (prev[mode.key] ? prev : { ...prev, [mode.key]: true }))
                  }
                  className="w-full h-full object-cover object-center transition-transform duration-500 group-hover:scale-105"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0d1422] via-[#0d1422]/45 to-transparent" />

                <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border text-[10px] font-black uppercase tracking-wider backdrop-blur-md ${vis.badgeClass}`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {mode.key === 'arena'
                      ? 'Option 1'
                      : mode.key === 'classic'
                        ? 'Option 2'
                        : 'Option 3'}
                  </span>

                  {isModeCompleted && (
                    <span
                      data-testid={`mode-status-badge-${mode.key}`}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border text-[10px] font-black uppercase tracking-wider backdrop-blur-md ${
                        modeState.didWin
                          ? 'bg-emerald-500/20 border-emerald-400/55 text-emerald-200'
                          : modeState.isDraw
                            ? 'bg-slate-700/75 border-slate-400/50 text-slate-100'
                            : 'bg-rose-500/20 border-rose-400/55 text-rose-200'
                      }`}
                    >
                      {modeState.didWin ? (
                        <Trophy className="w-3 h-3" />
                      ) : (
                        <ShieldAlert className="w-3 h-3" />
                      )}
                      {modeState.didWin ? 'Victory' : modeState.isDraw ? 'Draw' : 'Defeat'} ·{' '}
                      {myScoreVal}–{oppScoreVal}
                    </span>
                  )}

                  {isModeActive && (
                    <span
                      data-testid={`mode-status-badge-${mode.key}`}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border bg-amber-500/20 border-amber-400/55 text-amber-200 text-[10px] font-black uppercase tracking-wider backdrop-blur-md"
                    >
                      <Swords className="w-3 h-3" />
                      In Progress
                    </span>
                  )}
                </div>

                <div className="absolute bottom-3 left-4 right-4">
                  <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-cyan-200/90">
                    {mode.subtitle}
                  </div>
                  <h2 className="font-display text-xl sm:text-2xl font-black uppercase tracking-tight text-white">
                    {mode.title}
                  </h2>
                </div>
              </div>

              {/* Description + Feature Chips + Action Button */}
              <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                <div className="space-y-3">
                  <p className="text-xs sm:text-[13px] text-slate-200/90 leading-relaxed">
                    {mode.description}
                  </p>

                  <div className="flex flex-wrap gap-1.5">
                    {vis.chips.map((chip) => (
                      <span
                        key={chip}
                        className="px-2.5 py-0.5 rounded-md bg-[#070b14]/80 border border-white/10 text-[10px] font-semibold text-slate-200"
                      >
                        {chip}
                      </span>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  data-testid={`select-battle-mode-${mode.key}`}
                  disabled={!modeButtonAllowed}
                  onClick={() => handleSelectMode(mode.key)}
                  className={`w-full min-h-[46px] py-3 px-4 rounded-xl font-black text-xs sm:text-sm uppercase tracking-wider inline-flex items-center justify-center gap-2 transition-all shadow-lg cursor-pointer disabled:cursor-not-allowed disabled:opacity-55 ${vis.buttonClass}`}
                >
                  {isLaunchingThis ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Launching {mode.title}...
                    </>
                  ) : isModeCompleted ? (
                    <>
                      <Trophy className="w-4 h-4" />
                      View {mode.title} Results ▶
                    </>
                  ) : isModeActive ? (
                    <>
                      <Swords className="w-4 h-4" />
                      Resume {mode.title} ▶
                    </>
                  ) : !isHost ? (
                    <>
                      <Lock className="w-3.5 h-3.5" />
                      Host Selects Mode
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      {mode.ctaLabel}
                    </>
                  )}
                </button>
              </div>
            </article>
          );
        })}
      </section>

      {/* Finalized Teams Recap */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <PlayerTeamAuctionPanel
          title="MY FINAL TEAM"
          trainerName="You"
          owned={myTeam}
          requiredCount={requiredTeamSize}
          isMine
        />
        <PlayerTeamAuctionPanel
          title="OPPONENT FINAL TEAM"
          trainerName={oppDisplayName}
          owned={opponentTeam}
          requiredCount={requiredTeamSize}
        />
      </section>
    </div>
  );
}
