import React from 'react';
import { RefreshCw, Wifi, WifiOff } from 'lucide-react';
import type { RealtimeConnectionState } from '../lib/realtimeRoom.ts';

interface RealtimeStatusBadgeProps {
  status: RealtimeConnectionState | string;
  onRetry?: (() => void) | null;
  className?: string;
}

function normalizeStatus(status: RealtimeConnectionState | string): RealtimeConnectionState {
  const s = String(status || '').toLowerCase();
  if (s === 'connected' || s === 'subscribed') return 'connected';
  if (s === 'reconnecting') return 'reconnecting';
  if (s === 'offline' || s === 'closed') return 'offline';
  if (s === 'error' || s === 'channel_error' || s === 'timed_out') return 'error';
  return 'connecting';
}

export default function RealtimeStatusBadge({
  status,
  onRetry = null,
  className = '',
}: RealtimeStatusBadgeProps) {
  const normalized = normalizeStatus(status);

  if (normalized === 'connected') {
    return (
      <span
        data-testid="realtime-status-badge"
        data-state="connected"
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/45 text-[10px] font-black uppercase tracking-wider text-emerald-300 backdrop-blur-md shrink-0 ${className}`}
      >
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse shadow-[0_0_8px_rgba(52,211,153,0.9)]" />
        LIVE
      </span>
    );
  }

  if (normalized === 'connecting' || normalized === 'reconnecting') {
    return (
      <span
        data-testid="realtime-status-badge"
        data-state={normalized}
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-400/15 border border-amber-400/45 text-[10px] font-black uppercase tracking-wider text-amber-200 backdrop-blur-md shrink-0 ${className}`}
      >
        <Wifi className="w-3 h-3 animate-pulse text-amber-300" />
        {normalized === 'reconnecting' ? 'RECONNECTING' : 'SYNCING'}
      </span>
    );
  }

  return (
    <button
      type="button"
      data-testid="realtime-status-badge"
      data-state={normalized}
      onClick={() => onRetry?.()}
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/50 text-[10px] font-black uppercase tracking-wider text-rose-200 backdrop-blur-md shrink-0 cursor-pointer transition-colors ${className}`}
      title="Realtime disconnected — click to retry"
    >
      {normalized === 'offline' ? (
        <WifiOff className="w-3 h-3 text-rose-300" />
      ) : (
        <RefreshCw className="w-3 h-3 text-rose-300" />
      )}
      RETRY SYNC
    </button>
  );
}
