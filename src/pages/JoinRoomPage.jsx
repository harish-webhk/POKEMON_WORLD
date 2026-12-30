import { useState } from 'react';
import { KeyRound, LogOut } from 'lucide-react';
import BackButton from '../components/BackButton.jsx';
import {
  joinRoomByCode,
  normalizeInviteCode,
  validateInviteCode,
} from '../services/roomService.js';

export default function JoinRoomPage({ roomMode = 'draft', onNavigate }) {
  const [inviteCode, setInviteCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);

    const codeErr = validateInviteCode(inviteCode);
    if (codeErr) return setError(codeErr);

    setSubmitting(true);
    try {
      const room = await joinRoomByCode(inviteCode);
      onNavigate(room.game_mode === 'auction' ? 'lobby' : 'matchup', room.id);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-dvh overflow-x-hidden max-w-md mx-auto px-4 sm:px-6 py-10 flex items-center">
      <div className="w-full pl-glass-card p-6 sm:p-8 space-y-6">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <BackButton
                fallbackRoute={roomMode === 'auction' ? 'auction-hub' : 'draft-hub'}
                onNavigate={onNavigate}
              />
              <div className="inline-flex items-center gap-2 text-amber-300 text-xs font-bold uppercase tracking-wider">
                <KeyRound className="w-4 h-4" />
                Join Private Room
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('home')}
              className="inline-flex items-center gap-1.5 pl-glass-pill text-xs font-bold text-rose-200 hover:border-rose-400/50 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Exit
            </button>
          </div>
          <h1 className="font-display text-2xl font-extrabold pl-title-gradient">
            Enter Invitation Code
          </h1>
          <p className="text-xs text-slate-300">
            Invitation codes are case-insensitive. Full, closed, or already-started rooms cannot be joined.
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-xl bg-rose-500/10 border border-rose-500/35 p-3.5 text-xs text-rose-300"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-300" htmlFor="join-code">
              Room Invitation Code
            </label>
            <input
              id="join-code"
              type="text"
              value={inviteCode}
              onChange={(e) => setInviteCode(normalizeInviteCode(e.target.value))}
              placeholder="e.g. PK7M9X2A"
              className="w-full px-3.5 py-2.5 min-h-[48px] pl-input font-mono-num text-base tracking-widest uppercase text-amber-200 text-center"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full pl-btn-gold text-sm disabled:opacity-50 cursor-pointer"
          >
            {submitting ? 'Joining Room...' : 'Join Room'}
          </button>
        </form>

        <div className="pt-4 border-t border-white/10 text-center text-xs text-slate-300">
          Want to host instead?{' '}
          <button
            type="button"
            onClick={() => onNavigate('create-room')}
            className="text-amber-300 font-semibold hover:underline cursor-pointer"
          >
            Create a private room
          </button>
        </div>
      </div>
    </div>
  );
}
