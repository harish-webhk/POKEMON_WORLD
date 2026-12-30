import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Bell,
  Check,
  CheckCheck,
  FileText,
  Sparkles,
} from 'lucide-react';
import { useTradeNotifications } from '../../hooks/useTradeNotifications.jsx';
import { formatTradeModeLabel } from './TradeReceiptView.jsx';

function formatRelative(iso) {
  if (!iso) return 'Just now';
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return 'Just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export default function TradeNotificationBell({
  onOpenReceipt,
  variant = 'header', // 'header' | 'sidebar'
  compact = false,
}) {
  const { notifications, unreadCount, markAsRead, markAllAsRead } = useTradeNotifications();
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const handleEsc = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  const handleOpenItem = (notif) => {
    if (!notif.isRead) {
      markAsRead(notif.id);
    }
    setOpen(false);
    onOpenReceipt?.(notif.receiptId || notif.transactionId || notif.id);
  };

  return (
    <div ref={containerRef} className="relative">
      {variant === 'sidebar' ? (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          data-testid="notification-centre-trigger"
          aria-label={`Trade Notifications (${unreadCount} unread)`}
          aria-expanded={open}
          title={compact ? `Trade Notifications (${unreadCount} unread)` : undefined}
          className={`rounded-xl border transition-all flex items-center cursor-pointer ${
            unreadCount > 0
              ? 'bg-cyan-500/15 border-cyan-400/55 text-cyan-100 shadow-[0_0_16px_rgba(34,211,238,0.2)]'
              : 'bg-slate-900/90 border-slate-800 hover:border-cyan-400/45 text-slate-300 hover:text-white'
          } ${compact ? 'w-10 h-10 justify-center p-0' : 'w-full px-3 py-2 justify-between gap-2'}`}
        >
          <span className="inline-flex items-center gap-2 min-w-0">
            <span className="relative">
              <Bell className="w-4 h-4 text-cyan-300 shrink-0" />
              {unreadCount > 0 && compact && (
                <span className="absolute -top-1.5 -right-1.5 min-w-[15px] h-[15px] px-1 rounded-full bg-amber-400 text-slate-950 font-mono-num text-[9px] font-black flex items-center justify-center">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </span>
            {!compact && (
              <span className="text-[11px] font-black uppercase tracking-wider truncate">
                Trade Alerts
              </span>
            )}
          </span>
          {!compact && (
            <span
              className={`px-1.5 py-0.5 rounded-full font-mono-num text-[10px] font-black ${
                unreadCount > 0
                  ? 'bg-amber-400 text-slate-950'
                  : 'bg-slate-800 text-slate-400'
              }`}
            >
              {unreadCount}
            </span>
          )}
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          data-testid="notification-centre-trigger"
          aria-label={`Trade Notifications (${unreadCount} unread)`}
          aria-expanded={open}
          className={`relative inline-flex items-center justify-center w-9 h-9 rounded-xl border transition-all cursor-pointer ${
            unreadCount > 0
              ? 'bg-cyan-500/18 border-cyan-400/60 text-cyan-200 shadow-[0_0_18px_rgba(34,211,238,0.24)]'
              : 'bg-[#081222]/90 hover:bg-slate-800 border-slate-700/90 text-slate-300 hover:text-white'
          }`}
        >
          <Bell className="w-4 h-4" />
          {unreadCount > 0 && (
            <span
              data-testid="notification-unread-badge"
              className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-amber-400 text-slate-950 font-mono-num text-[10px] font-black flex items-center justify-center shadow-[0_0_10px_rgba(251,191,36,0.7)]"
            >
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          )}
        </button>
      )}

      {/* NOTIFICATION CENTRE POPOVER */}
      {open && (
        <div
          role="dialog"
          aria-label="Trade Notification Centre"
          data-testid="trade-notification-centre"
          className={`fixed sm:absolute z-50 w-[min(390px,calc(100vw-1.5rem))] rounded-2xl border border-cyan-400/45 bg-[#091122]/98 backdrop-blur-xl shadow-[0_24px_60px_rgba(0,0,0,0.75),0_0_28px_rgba(34,211,238,0.16)] overflow-hidden ${
            variant === 'sidebar'
              ? 'bottom-16 left-3 sm:bottom-0 sm:left-full sm:ml-3'
              : 'right-3 sm:right-0 top-14 sm:top-full sm:mt-2'
          }`}
        >
          {/* Popover Header */}
          <div className="px-4 py-3 border-b border-slate-800/90 bg-gradient-to-r from-[#0C1D33]/95 to-[#16112C]/95 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-cyan-300" />
              <span className="font-display text-xs font-black uppercase tracking-[0.14em] text-white">
                Trade Notifications
              </span>
              {unreadCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-amber-400/20 border border-amber-400/60 font-mono-num text-[10px] font-black text-amber-200">
                  {unreadCount} new
                </span>
              )}
            </div>

            {unreadCount > 0 && (
              <button
                type="button"
                onClick={markAllAsRead}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-cyan-300 hover:text-cyan-100 cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                Mark all read
              </button>
            )}
          </div>

          {/* Notification List */}
          <div className="max-h-[380px] overflow-y-auto divide-y divide-slate-800/75">
            {notifications.length === 0 ? (
              <div className="py-10 px-4 text-center space-y-1.5">
                <Bell className="w-7 h-7 text-slate-600 mx-auto" />
                <p className="text-xs font-bold text-slate-300">No trade notifications yet</p>
                <p className="text-[11px] text-slate-500">
                  Completed GTS, Direct 1v1, and Wonder Trades appear here in real time.
                </p>
              </div>
            ) : (
              notifications.map((notif) => {
                const sent = notif.sentPokemon || {};
                const recv = notif.receivedPokemon || {};
                const partner = String(notif.partnerName || 'Trainer').startsWith('@')
                  ? notif.partnerName
                  : `@${notif.partnerName || 'Trainer'}`;

                return (
                  <div
                    key={notif.id}
                    className={`p-3.5 space-y-2 transition-colors ${
                      notif.isRead
                        ? 'bg-transparent hover:bg-slate-900/60'
                        : 'bg-cyan-500/[0.08] hover:bg-cyan-500/[0.13]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        {!notif.isRead && (
                          <span
                            aria-label="Unread"
                            className="w-2 h-2 rounded-full bg-cyan-400 shrink-0 shadow-[0_0_8px_rgba(34,211,238,0.8)]"
                          />
                        )}
                        <span className="text-[10px] font-black uppercase tracking-wider text-emerald-300">
                          Trade Completed
                        </span>
                        <span className="text-[10px] text-slate-500">•</span>
                        <span className="text-[10px] font-bold text-cyan-300 truncate">
                          {formatTradeModeLabel(notif.mode)}
                        </span>
                      </div>
                      <span className="text-[10px] font-mono-num text-slate-500 shrink-0">
                        {formatRelative(notif.created_at)}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <img
                        src={sent.artwork_url}
                        alt={sent.display_name || 'Sent'}
                        className="w-8 h-8 object-contain rounded-lg bg-slate-950 border border-slate-800 p-0.5 shrink-0"
                      />
                      <span className="text-xs font-bold text-slate-300 truncate">
                        {sent.nickname || sent.display_name}
                      </span>
                      <ArrowLeftRight className="w-3 h-3 text-cyan-400 shrink-0" />
                      <img
                        src={recv.artwork_url}
                        alt={recv.display_name || 'Received'}
                        className="w-8 h-8 object-contain rounded-lg bg-slate-950 border border-emerald-400/40 p-0.5 shrink-0"
                      />
                      <span className="text-xs font-black text-white truncate inline-flex items-center gap-1">
                        {recv.is_shiny && <Sparkles className="w-3 h-3 text-amber-300 shrink-0" />}
                        {recv.display_name}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <span className="text-[11px] text-slate-400 truncate">
                        With <strong className="text-violet-200">{partner}</strong>
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {!notif.isRead && (
                          <button
                            type="button"
                            onClick={() => markAsRead(notif.id)}
                            className="px-2 py-1 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10px] font-bold text-slate-300 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Check className="w-3 h-3" /> Read
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleOpenItem(notif)}
                          className="px-2.5 py-1 rounded-md bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/50 text-[10px] font-black text-cyan-100 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <FileText className="w-3 h-3" /> View Receipt
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
