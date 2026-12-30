import { ArrowLeftRight, CheckCircle2, FileText, Sparkles, X } from 'lucide-react';
import { useTradeNotifications } from '../../hooks/useTradeNotifications.jsx';
import { formatTradeModeLabel } from './TradeReceiptView.jsx';

function formatToastTime(iso) {
  if (!iso) return 'Just now';
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return 'Just now';
  }
}

export default function TradeNotificationToastHost({ onOpenReceipt }) {
  const { activeToast, dismissToast, markAsRead } = useTradeNotifications();

  if (!activeToast) return null;

  const sent = activeToast.sentPokemon || {};
  const received = activeToast.receivedPokemon || {};
  const modeLabel = formatTradeModeLabel(activeToast.mode);
  const partnerHandle = String(activeToast.partnerName || 'Global Trainer').startsWith('@')
    ? activeToast.partnerName
    : `@${activeToast.partnerName || 'GlobalTrainer'}`;

  const handleOpenReceipt = () => {
    markAsRead(activeToast.id);
    dismissToast();
    onOpenReceipt?.(activeToast.receiptId || activeToast.transactionId || activeToast.id);
  };

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="trade-completion-toast"
      className="fixed bottom-[calc(88px+env(safe-area-inset-bottom,0px))] md:bottom-24 right-4 sm:right-6 z-[60] w-[min(420px,calc(100vw-2rem))] animate-[pokegridSheetUp_280ms_cubic-bezier(0.22,1,0.36,1)_both]"
    >
      <div className="relative overflow-hidden rounded-2xl border border-emerald-400/65 bg-gradient-to-br from-[#081F26]/96 via-[#0A1326]/98 to-[#17112E]/96 p-4 shadow-[0_22px_54px_rgba(0,0,0,0.68),0_0_32px_rgba(16,185,129,0.22)] backdrop-blur-xl space-y-3">
        {/* Top Green Success Header */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-7 h-7 rounded-lg bg-emerald-500/20 border border-emerald-400/60 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-4 h-4 text-emerald-300" />
            </span>
            <div className="min-w-0">
              <div className="text-[10px] font-black uppercase tracking-[0.18em] text-emerald-300 flex items-center gap-1.5">
                <span>TRADE COMPLETED</span>
                <span className="text-slate-500">•</span>
                <span className="text-cyan-300 truncate">{modeLabel}</span>
              </div>
              <div className="text-[11px] text-slate-300 truncate">
                Exchanged with <strong className="text-white">{partnerHandle}</strong> •{' '}
                <span className="text-slate-400">{formatToastTime(activeToast.created_at)}</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={dismissToast}
            aria-label="Dismiss trade notification"
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/80 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Artwork Exchange Preview Row */}
        <div className="rounded-xl border border-slate-800/90 bg-[#070D1B]/90 px-3 py-2.5 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <img
              src={sent.artwork_url}
              alt={sent.display_name || 'Traded away'}
              className="w-11 h-11 object-contain rounded-lg bg-slate-950 border border-violet-400/35 p-1 shrink-0"
            />
            <div className="min-w-0">
              <div className="text-[9px] font-black uppercase tracking-wider text-violet-300">
                Traded Away
              </div>
              <div className="text-xs font-bold text-slate-200 truncate">
                {sent.nickname || sent.display_name || 'Pokémon'}
              </div>
            </div>
          </div>

          <div className="w-7 h-7 rounded-full bg-cyan-500/15 border border-cyan-400/50 flex items-center justify-center shrink-0">
            <ArrowLeftRight className="w-3.5 h-3.5 text-cyan-300" />
          </div>

          <div className="flex items-center gap-2 min-w-0 justify-end text-right">
            <div className="min-w-0">
              <div className="text-[9px] font-black uppercase tracking-wider text-emerald-300">
                Received
              </div>
              <div className="text-xs font-black text-white truncate inline-flex items-center gap-1 justify-end">
                {received.is_shiny && <Sparkles className="w-3 h-3 text-amber-300 shrink-0" />}
                <span>{received.display_name || 'Pokémon'}</span>
              </div>
            </div>
            <img
              src={received.artwork_url}
              alt={received.display_name || 'Received'}
              className="w-11 h-11 object-contain rounded-lg bg-slate-950 border border-emerald-400/45 p-1 shrink-0"
            />
          </div>
        </div>

        {/* Action Button */}
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => markAsRead(activeToast.id)}
            className="px-3 py-1.5 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-700 text-[11px] font-bold text-slate-300 cursor-pointer"
          >
            Mark Read
          </button>
          <button
            type="button"
            onClick={handleOpenReceipt}
            className="px-4 py-1.5 rounded-lg bg-gradient-to-r from-cyan-400 via-sky-400 to-emerald-400 hover:brightness-110 text-slate-950 text-[11px] font-black uppercase tracking-wider inline-flex items-center gap-1.5 shadow-[0_0_20px_rgba(34,211,238,0.3)] cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            View Trade Receipt
          </button>
        </div>
      </div>
    </div>
  );
}
