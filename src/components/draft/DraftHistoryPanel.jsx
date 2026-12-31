import { useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  History,
  Loader2,
  Play,
  Swords,
  Trophy,
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth.jsx';
import { fetchCombinedDraftHistory } from '../../services/roomService.js';

const art = (id) =>
  `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${id}.png`;

function formatShortDate(raw) {
  if (!raw) return 'Recent';
  try {
    return new Date(raw).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return 'Recent';
  }
}

function extractSprites(entry) {
  const candidates = [
    ...(Array.isArray(entry?.player_team) ? entry.player_team : []),
    ...(Array.isArray(entry?.team) ? entry.team : []),
    ...(Array.isArray(entry?.roster) ? entry.roster : []),
    ...(Array.isArray(entry?.picks) ? entry.picks : []),
  ];
  return candidates
    .slice(0, 6)
    .map((p, i) => ({
      key: `${p?.id || p?.pokemon_id || p?.species_id || i}-${i}`,
      name: p?.display_name || p?.name || 'Pokémon',
      src:
        p?.artwork_url ||
        p?.official_artwork_url ||
        p?.sprite ||
        (p?.species_id || p?.pokemon_id || p?.id
          ? art(p.species_id || p.pokemon_id || p.id)
          : null),
    }))
    .filter((p) => Boolean(p.src));
}

export default function DraftHistoryPanel({
  onNavigate,
  limit = 15,
  compact = false,
  className = '',
}) {
  const { user, isRegistered, guestSession, activeTrainer } = useAuth();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [expandedId, setExpandedId] = useState(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    fetchCombinedDraftHistory({
      userId: user?.id || null,
      isRegistered: Boolean(isRegistered && user?.id),
      guestSession,
      limit,
    })
      .then(({ items: rows, remoteError }) => {
        if (cancelled) return;
        setItems(Array.isArray(rows) ? rows : []);
        if (remoteError && (!rows || rows.length === 0)) {
          setError(remoteError);
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err?.message || 'Unable to load draft history.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [user?.id, isRegistered, guestSession, limit]);

  const myNameLower = String(
    activeTrainer?.displayName || activeTrainer?.username || ''
  )
    .trim()
    .toLowerCase();

  return (
    <div data-testid="draft-history-panel" className={`space-y-2.5 ${className}`}>
      {loading ? (
        <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-400">
          <Loader2 className="w-4 h-4 animate-spin text-amber-300" />
          <span>Loading draft history...</span>
        </div>
      ) : error && items.length === 0 ? (
        <div className="p-3.5 rounded-xl bg-rose-950/40 border border-rose-500/40 text-xs text-rose-200">
          {error}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl bg-[#0d1422]/70 border border-white/10 p-5 text-center space-y-3">
          <History className="w-6 h-6 text-amber-300 mx-auto" />
          <div className="space-y-1">
            <p className="text-xs sm:text-sm font-bold text-white">
              No drafts played yet — start a PokéDraft vs CPU!
            </p>
            <p className="text-[11px] text-slate-400">
              Every completed CPU, local, and online PokéDraft match appears here automatically.
            </p>
          </div>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('draft-local', 'cpu:normal')}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[40px] rounded-xl bg-gradient-to-r from-emerald-400 to-cyan-400 hover:brightness-110 text-slate-950 font-display text-xs font-black uppercase tracking-wider cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-slate-950" />
              <span>Start PokéDraft vs CPU</span>
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          {items.slice(0, compact ? 5 : limit).map((entry) => {
            const isExpanded = expandedId === entry.id;
            const sprites = extractSprites(entry);
            const winnerLower = String(entry.winner_name || '').trim().toLowerCase();
            const isWin =
              entry.did_win === true ||
              (winnerLower &&
                (winnerLower === 'you' ||
                  (myNameLower && winnerLower === myNameLower)));
            const hasOutcome = Boolean(entry.winner_name || entry.score_text);

            return (
              <article
                key={entry.id}
                className="rounded-xl bg-[#0d1422]/80 border border-white/12 hover:border-cyan-400/40 transition-colors overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => setExpandedId(isExpanded ? null : entry.id)}
                  className="w-full p-3 text-left flex items-center justify-between gap-2.5 cursor-pointer"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {hasOutcome ? (
                        <span
                          className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase tracking-wider border ${
                            isWin
                              ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/45'
                              : 'bg-rose-500/20 text-rose-200 border-rose-400/45'
                          }`}
                        >
                          {isWin ? 'WIN' : 'LOSS'}
                        </span>
                      ) : (
                        <span className="px-1.5 py-0.5 rounded text-[9px] font-black uppercase tracking-wider bg-cyan-500/15 text-cyan-200 border border-cyan-400/35">
                          {(entry.game_mode || 'draft').toUpperCase()}
                        </span>
                      )}

                      {entry.score_text && (
                        <span className="font-mono-num text-[11px] font-black text-amber-300">
                          {entry.score_text}
                        </span>
                      )}

                      <span className="text-[10px] text-slate-400 font-mono-num">
                        {formatShortDate(
                          entry.completed_at || entry.closed_at || entry.created_at
                        )}
                      </span>
                    </div>

                    <div className="text-xs sm:text-sm font-bold text-white truncate">
                      {entry.room_name || entry.name || 'PokéDraft Match'}
                    </div>

                    {sprites.length > 0 && (
                      <div className="flex items-center gap-1 pt-0.5">
                        {sprites.map((sp) => (
                          <img
                            key={sp.key}
                            src={sp.src}
                            alt={sp.name}
                            loading="lazy"
                            className="w-6 h-6 rounded-full bg-slate-900/90 border border-white/15 object-contain"
                          />
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0 text-slate-400">
                    {isExpanded ? (
                      <ChevronUp className="w-4 h-4 text-cyan-300" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </div>
                </button>

                {isExpanded && (
                  <div className="px-3 pb-3 pt-2 border-t border-white/10 bg-slate-950/50 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300">
                    <div className="space-y-0.5">
                      <div>
                        Mode:{' '}
                        <strong className="text-white uppercase">
                          {entry.game_mode || 'draft'}
                        </strong>
                        {entry.team_size ? ` • ${entry.team_size}v${entry.team_size}` : ''}
                        {entry.is_cpu_match ? ' • vs CPU' : ''}
                      </div>
                      {entry.winner_name && (
                        <div className="inline-flex items-center gap-1 text-amber-200">
                          <Trophy className="w-3 h-3 text-amber-300" />
                          <span>Winner: {entry.winner_name}</span>
                        </div>
                      )}
                    </div>

                    {onNavigate && (
                      <button
                        type="button"
                        onClick={() => onNavigate('draft-hub')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-400/20 hover:bg-amber-400/30 border border-amber-400/50 text-[11px] font-bold text-amber-200 cursor-pointer"
                      >
                        <Swords className="w-3 h-3" />
                        <span>Play Again</span>
                      </button>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
