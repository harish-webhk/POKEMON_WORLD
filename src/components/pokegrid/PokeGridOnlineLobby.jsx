import { useState } from 'react';
import {
  Check,
  Copy,
  Globe2,
  Loader2,
  Play,
  ShieldAlert,
  Users,
  X,
} from 'lucide-react';
import { POKEGRID_BATTLE_MODES } from '../../pokegrid/pokegridBattleEngine.js';

export default function PokeGridOnlineLobby({
  isRegistered,
  userId,
  roomSnapshot,
  busy = false,
  error = null,
  onCreateRoom,
  onJoinRoom,
  onStartRoom,
  onCancelMatchmaking,
  onNavigateLogin,
}) {
  const [selectedMode, setSelectedMode] = useState('normal_battle');
  const [joinCode, setJoinCode] = useState('');
  const [copied, setCopied] = useState(false);

  const room = roomSnapshot?.room || null;
  const players = roomSnapshot?.players || [];
  const isHost = Boolean(room && userId && room.host_id === userId);
  const opponentConnected = players.length >= 2;

  const handleCopy = () => {
    if (!room?.invite_code) return;
    navigator.clipboard?.writeText(room.invite_code);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <section
      aria-label="PokéGrid Online Matchmaking Lobby"
      className="rounded-3xl border border-white/15 bg-[#0d1422]/65 backdrop-blur-md p-6 space-y-5 shadow-[0_8px_32px_rgba(0,0,0,0.45)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-sky-500/20 border border-sky-400/50 flex items-center justify-center text-sky-300">
            <Globe2 className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-display text-xl font-black text-white">
              PokéGrid Online 1v1 Lobby
            </h2>
            <p className="text-xs text-slate-400">
              Real-time Supabase room synchronization — live opponent scores &amp; shared puzzle seeds
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onCancelMatchmaking}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-950/60 hover:bg-rose-900/70 border border-rose-500/50 text-xs font-extrabold text-rose-200 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
          Cancel &amp; Return
        </button>
      </div>

      {!isRegistered && (
        <div className="rounded-2xl border border-amber-400/45 bg-amber-950/35 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-amber-200">
            <ShieldAlert className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
            <span>
              <strong>Trainer Sign-In Required:</strong> Online PokéGrid rooms require an authenticated account so scores and matchmaking are verified in real time (we never fake online opponents).
            </span>
          </div>
          {onNavigateLogin && (
            <button
              type="button"
              onClick={onNavigateLogin}
              className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs uppercase cursor-pointer"
            >
              Sign In
            </button>
          )}
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-500/50 bg-rose-950/55 px-4 py-3 text-xs font-bold text-rose-200">
          {error}
        </div>
      )}

      {!room ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Create Room */}
          <div className="rounded-2xl border border-cyan-400/40 bg-[#0D172B] p-5 space-y-4">
            <h3 className="font-display text-base font-black text-white">
              Create Private Room
            </h3>
            <div className="grid grid-cols-2 gap-2">
              {['normal_battle', 'long_battle'].map((mId) => {
                const cfg = POKEGRID_BATTLE_MODES[mId];
                return (
                  <button
                    key={mId}
                    type="button"
                    onClick={() => setSelectedMode(mId)}
                    className={`rounded-xl border p-3 text-left cursor-pointer ${
                      selectedMode === mId
                        ? 'bg-cyan-500/20 border-cyan-400 text-white'
                        : 'bg-slate-950/80 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    <div className="text-xs font-black">{cfg.title}</div>
                    <div className="text-[10px] text-slate-400 mt-0.5">
                      {cfg.roundsCount} {cfg.roundsCount === 1 ? 'Round' : 'Rounds'} • {cfg.totalCells} Cells
                    </div>
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              disabled={!isRegistered || busy}
              onClick={() => onCreateRoom?.(selectedMode)}
              className="w-full py-2.5 rounded-xl bg-gradient-to-r from-cyan-400 to-sky-500 hover:brightness-110 disabled:opacity-45 text-slate-950 font-black text-xs uppercase tracking-wider cursor-pointer"
            >
              {busy ? 'Creating Room...' : `Create ${POKEGRID_BATTLE_MODES[selectedMode].title} Room`}
            </button>
          </div>

          {/* Join Room */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (joinCode.trim()) onJoinRoom?.(joinCode.trim());
            }}
            className="rounded-2xl border border-violet-400/40 bg-[#0D172B] p-5 space-y-4 flex flex-col justify-between"
          >
            <div className="space-y-2">
              <h3 className="font-display text-base font-black text-white">
                Join Existing Room
              </h3>
              <p className="text-xs text-slate-400">
                Enter your friend&apos;s <span className="font-mono-num text-cyan-200">GRID-XXXX</span> invite code to enter the waiting room.
              </p>
              <input
                type="text"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                placeholder="GRID-A1B2"
                maxLength={12}
                className="w-full px-4 py-2.5 rounded-xl bg-slate-950 border border-slate-700 focus:border-violet-400 font-mono-num text-sm font-black tracking-widest text-white uppercase outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={!isRegistered || busy || !joinCode.trim()}
              className="w-full py-2.5 rounded-xl bg-gradient-to-r from-violet-500 to-fuchsia-500 hover:brightness-110 disabled:opacity-45 text-white font-black text-xs uppercase tracking-wider cursor-pointer"
            >
              {busy ? 'Joining...' : 'Join Online Room'}
            </button>
          </form>
        </div>
      ) : (
        /* Waiting Room (online_waiting) */
        <div className="rounded-2xl border border-cyan-400/45 bg-[#0D172B] p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="px-3.5 py-1.5 rounded-xl bg-cyan-500/20 border border-cyan-400/60 font-mono-num text-base font-black tracking-widest text-cyan-100">
                {room.invite_code}
              </span>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-slate-200 cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copied!' : 'Copy Code'}
              </button>
            </div>

            <div className="inline-flex items-center gap-2 text-xs font-bold text-slate-300">
              {!opponentConnected ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-amber-300" />
                  <span className="text-amber-200">Waiting for opponent to join...</span>
                </>
              ) : (
                <span className="text-emerald-300">Opponent Connected • Ready!</span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {[0, 1].map((slot) => {
              const p = players[slot];
              return (
                <div
                  key={slot}
                  className={`rounded-xl border p-3.5 flex items-center gap-3 ${
                    p
                      ? 'bg-slate-950/80 border-cyan-400/40'
                      : 'bg-slate-950/40 border-dashed border-slate-700'
                  }`}
                >
                  <div className="w-10 h-10 rounded-full bg-slate-900 border border-slate-700 flex items-center justify-center text-slate-400 shrink-0 overflow-hidden">
                    {p?.avatarUrl ? (
                      <img src={p.avatarUrl} alt="" className="w-8 h-8 object-contain" />
                    ) : (
                      <Users className="w-4 h-4" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-black text-white truncate">
                      {p ? p.display_name : 'Open Opponent Slot'}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {p ? (p.is_host ? 'Room Host' : 'Challenger Ready') : 'Share invite code above'}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800">
            <span className="text-xs text-slate-400">
              Mode:{' '}
              <strong className="text-white">
                {POKEGRID_BATTLE_MODES[room.mode_id]?.title || 'Normal Battle'}
              </strong>{' '}
              ({room.round_count} {room.round_count === 1 ? 'Round' : 'Rounds'})
            </span>

            {isHost ? (
              <button
                type="button"
                disabled={!opponentConnected || busy}
                onClick={() => onStartRoom?.(room.id)}
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-400 to-cyan-400 disabled:opacity-40 text-slate-950 font-black text-xs uppercase tracking-wider inline-flex items-center gap-2 cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                Start Online Match
              </button>
            ) : (
              <span className="text-xs font-bold text-cyan-200">
                Waiting for host to start the match...
              </span>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
