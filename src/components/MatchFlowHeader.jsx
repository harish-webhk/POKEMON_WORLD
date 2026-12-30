import { useState } from 'react';
import {
  Check,
  Copy,
  Crown,
  DoorOpen,
  Lock,
  LogOut,
  Radio,
  Sliders,
  Sparkles,
  Swords,
  Users,
} from 'lucide-react';
import BackButton from './BackButton.jsx';

export default function MatchFlowHeader({
  room,
  activeMembers = [],
  hostProfile = null,
  currentStep = 'setup',
  realtimeStatus = 'CONNECTING',
  onNavigate,
}) {
  const [copied, setCopied] = useState(false);

  if (!room) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(room.invite_code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failure in non-HTTPS environments
    }
  };

  const steps = [
    { id: 'lobby', label: 'Room Lobby', icon: DoorOpen },
    { id: 'setup', label: 'Match Setup', icon: Sliders },
    { id: 'matchup', label: 'Trainer Matchup', icon: Swords },
    { id: 'draft', label: 'Draft Arena', icon: Sparkles },
  ];

  const stepFallbackRoute =
    currentStep === 'draft'
      ? 'matchup'
      : currentStep === 'matchup'
        ? 'setup'
        : currentStep === 'setup'
          ? 'lobby'
          : room.game_mode === 'auction'
            ? 'auction-hub'
            : 'draft-hub';
  const stepFallbackParam =
    stepFallbackRoute === 'matchup' || stepFallbackRoute === 'setup' || stepFallbackRoute === 'lobby'
      ? room.id
      : null;

  return (
    <section className="rounded-2xl bg-[#111827]/95 backdrop-blur border border-slate-800 p-4 sm:p-5 space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <BackButton
              fallbackRoute={stepFallbackRoute}
              fallbackParam={stepFallbackParam}
              onNavigate={onNavigate}
            />
            <button
              type="button"
              onClick={() => onNavigate('home')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-500/15 border border-rose-500/40 text-xs font-bold text-rose-200 hover:bg-rose-500/25 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Exit
            </button>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-50">
              {room.room_name}
            </h1>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-900 border border-slate-700 text-[11px] font-semibold text-amber-300">
              <Lock className="w-3 h-3" />
              Private Invite-Only
            </span>
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-medium border ${
                realtimeStatus === 'SUBSCRIBED'
                  ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                  : 'bg-amber-500/10 text-amber-300 border-amber-500/30'
              }`}
            >
              <Radio className="w-3 h-3" />
              {realtimeStatus === 'SUBSCRIBED' ? 'Online · Realtime' : 'Online · Sync Polling'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400">
            <span className="inline-flex items-center gap-1.5 text-slate-200 font-semibold">
              <Users className="w-3.5 h-3.5 text-amber-300" />
              <span className="font-mono-num">
                {activeMembers.length} / {room.max_players}
              </span>{' '}
              Trainers
            </span>
            {hostProfile && (
              <>
                <span>·</span>
                <span className="inline-flex items-center gap-1 text-slate-300">
                  <Crown className="w-3.5 h-3.5 text-amber-300" />
                  Host: <strong className="text-slate-100">{hostProfile.display_name}</strong>
                  {hostProfile.username && (
                    <span className="font-mono-num text-slate-400">@{hostProfile.username}</span>
                  )}
                </span>
              </>
            )}
          </div>
        </div>

        {/* Invitation Code & Step Switcher */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="rounded-xl bg-[#0B0F17] border border-slate-800 px-3 py-1.5 flex items-center gap-2.5">
            <div>
              <div className="text-[10px] uppercase tracking-wider text-slate-500">
                Invite Code
              </div>
              <div className="font-mono-num text-sm font-bold tracking-widest text-amber-300">
                {room.invite_code}
              </div>
            </div>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 text-[11px] font-semibold text-slate-200 hover:border-amber-400/50 cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-3 h-3 text-emerald-300" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3" />
                  Copy
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Phase 1 Step Flow Pills */}
      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800/80">
        {steps.map((step, index) => {
          const Icon = step.icon;
          const active = currentStep === step.id;
          return (
            <button
              key={step.id}
              type="button"
              onClick={() => onNavigate(step.id, room.id)}
              className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                active
                  ? 'bg-amber-400 text-slate-950 border-amber-300'
                  : 'bg-[#0B0F17] text-slate-300 border-slate-800 hover:border-slate-600'
              }`}
            >
              <span className="font-mono-num text-[10px] opacity-75">0{index + 1}</span>
              <Icon className="w-3.5 h-3.5" />
              <span>{step.label}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
