import { useEffect, useState } from 'react';
import {
  Dna,
  GitBranch,
  Play,
  RotateCcw,
  Swords,
  Trash2,
  Trophy,
  X,
  Zap,
} from 'lucide-react';
import { TYPE_STYLES } from '../../data/pokemonMeta.js';
import {
  META_CHALLENGERS,
  buildOpponentFighter,
  createFusionDuelState,
  extractPokemonArtwork,
  fetchFusionSpecimen,
  resolveFusionDuelTurn,
  searchFusionSpecimens,
  simulateFusionMatchupBatch,
} from '../../fusion/fusionEngine.js';

interface FusionArenaModalProps {
  open: boolean;
  onClose: () => void;
  fusion: any | null;
  typeMatrix: any;
  vault: any[];
  onVictoryXp?: (fusionName: string, uid: string) => Promise<number>;
}

export function FusionArenaModal({
  open,
  onClose,
  fusion,
  typeMatrix,
  vault,
  onVictoryXp,
}: FusionArenaModalProps) {
  const [opponent, setOpponent] = useState<any | null>(null);
  const [loadingOpp, setLoadingOpp] = useState(false);
  const [oppSearch, setOppSearch] = useState('');
  const [oppResults, setOppResults] = useState<any[]>([]);
  const [duel, setDuel] = useState<any | null>(null);
  const [batch, setBatch] = useState<any | null>(null);
  const [xpBanner, setXpBanner] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (!opponent) {
      setLoadingOpp(true);
      fetchFusionSpecimen(384)
        .then((raw) => setOpponent(buildOpponentFighter(raw)))
        .catch(() => {})
        .finally(() => setLoadingOpp(false));
    }
  }, [open, opponent]);

  useEffect(() => {
    const q = oppSearch.trim();
    if (!q) {
      setOppResults([]);
      return undefined;
    }
    let cancelled = false;
    const t = window.setTimeout(async () => {
      const list = await searchFusionSpecimens(q, 8);
      if (!cancelled) setOppResults(list);
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [oppSearch]);

  if (!open || !fusion) return null;

  const pickBoss = async (id: number) => {
    setLoadingOpp(true);
    setOppSearch('');
    setOppResults([]);
    setDuel(null);
    setBatch(null);
    try {
      const raw = await fetchFusionSpecimen(id);
      setOpponent(buildOpponentFighter(raw));
    } finally {
      setLoadingOpp(false);
    }
  };

  const pickVaultOpponent = (item: any) => {
    setDuel(null);
    setBatch(null);
    setOpponent({
      id: item.id,
      isFusionFighter: true,
      name: `${item.name} (Hybrid)`,
      types: item.types,
      stats: item.stats,
      selectedMoves: item.completedMoves || item.selectedMoves,
      selectedAbility: item.selectedAbility,
      artworkUrl: item.generatedArtworkUrl || item.alpha?.artworkUrl || '',
      secondaryArtworkUrl: item.generatedArtworkUrl ? '' : item.beta?.artworkUrl || '',
    });
  };

  const startDuel = () => {
    if (!opponent) return;
    setXpBanner(null);
    setDuel(createFusionDuelState(fusion, opponent));
  };

  const runBatch = () => {
    if (!opponent) return;
    setBatch(simulateFusionMatchupBatch(fusion, opponent, typeMatrix, 20));
  };

  const handleUseMove = async (move: any) => {
    if (!duel || duel.status !== 'active') return;
    const next = resolveFusionDuelTurn(duel, move, typeMatrix);
    setDuel(next);
    if (next.status === 'victory' && onVictoryXp) {
      const xp = await onVictoryXp(fusion.name, fusion.uid);
      if (xp > 0) setXpBanner(`+${xp} Trainer XP awarded for Hybrid Arena Victory!`);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="PokéFusion Battle Arena"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-md p-4"
    >
      <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl border border-purple-500/50 bg-[#0A0F1F] p-5 shadow-2xl space-y-4">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <Swords className="w-5 h-5 text-cyan-300" />
            <div>
              <h2 className="font-display text-lg font-black text-white">
                Hybrid Combat Arena — {fusion.name}
              </h2>
              <p className="text-[11px] text-slate-400">
                Test your spliced fighter live 1v1 or simulate 20 matchups against Meta Bosses &amp; Saved Hybrids.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close battle arena"
            className="p-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Opponent Selection */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[10px] font-black uppercase tracking-widest text-purple-300">
              Select Challenger
            </span>
            <div className="relative w-56">
              <input
                type="text"
                value={oppSearch}
                onChange={(e) => setOppSearch(e.target.value)}
                placeholder="Search any Pokémon..."
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-cyan-400"
              />
              {oppResults.length > 0 && (
                <div className="absolute left-0 right-0 top-[calc(100%+4px)] z-30 max-h-48 overflow-y-auto rounded-xl border border-cyan-500/40 bg-[#090D1C] shadow-xl divide-y divide-slate-800">
                  {oppResults.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => pickBoss(p.id)}
                      className="w-full px-2.5 py-1.5 flex items-center gap-2 hover:bg-cyan-500/15 text-left cursor-pointer"
                    >
                      <img src={extractPokemonArtwork(p)} alt={p.display_name} className="w-7 h-7 object-contain" />
                      <span className="text-xs font-bold text-white truncate">{p.display_name}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {META_CHALLENGERS.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => pickBoss(b.id)}
                className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer ${
                  !opponent?.isFusionFighter && opponent?.id === b.id
                    ? 'bg-cyan-500/20 border-cyan-400 text-cyan-100'
                    : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-cyan-500/50'
                }`}
              >
                {b.label}
              </button>
            ))}
            {vault.slice(0, 3).map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => pickVaultOpponent(v)}
                className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer ${
                  opponent?.id === v.id
                    ? 'bg-purple-500/25 border-purple-400 text-purple-100'
                    : 'bg-purple-950/35 border-purple-500/30 text-purple-200 hover:border-purple-400'
                }`}
              >
                🧬 {v.name}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              disabled={loadingOpp || !opponent}
              onClick={startDuel}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-sky-500 to-purple-600 hover:from-sky-400 hover:to-fuchsia-500 text-xs font-black text-white cursor-pointer disabled:opacity-50"
            >
              <Play className="w-3.5 h-3.5" />
              <span>{duel ? 'Restart 1v1 Duel' : 'Start Live 1v1 Duel'}</span>
            </button>
            <button
              type="button"
              disabled={loadingOpp || !opponent}
              onClick={runBatch}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 border border-purple-500/50 hover:border-purple-400 text-xs font-bold text-purple-200 cursor-pointer disabled:opacity-50"
            >
              <Zap className="w-3.5 h-3.5" />
              <span>Simulate 20 Battles</span>
            </button>
          </div>
        </div>

        {/* Batch Win-Rate Summary */}
        {batch && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-xl border border-purple-500/40 bg-purple-950/20 p-3 text-center">
            <div>
              <div className="text-[10px] uppercase text-slate-400 font-bold">Win Rate</div>
              <div className="font-mono-num text-xl font-black text-emerald-300">{batch.winRate}%</div>
            </div>
            <div>
              <div className="text-[10px] uppercase text-slate-400 font-bold">Record</div>
              <div className="font-mono-num text-base font-black text-white">{batch.wins}W – {batch.losses}L</div>
            </div>
            <div>
              <div className="text-[10px] uppercase text-slate-400 font-bold">Avg Turns</div>
              <div className="font-mono-num text-base font-black text-cyan-300">{batch.avgTurns}</div>
            </div>
            <div>
              <div className="text-[10px] uppercase text-slate-400 font-bold">Verdict</div>
              <div className="text-xs font-black text-purple-200 mt-1">{batch.verdict}</div>
            </div>
          </div>
        )}

        {/* Active Live Duel */}
        {duel && opponent && (
          <div className="rounded-xl border border-cyan-500/35 bg-[#070B18] p-4 space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Player Side */}
              <div className="rounded-xl border border-purple-500/40 bg-slate-950/80 p-3 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-black text-purple-200">{duel.player.name}</span>
                  <span className="font-mono-num font-bold text-white">
                    {duel.player.hp} / {duel.player.maxHp} HP
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-purple-500 to-cyan-400 transition-all duration-300"
                    style={{ width: `${Math.round((duel.player.hp / Math.max(1, duel.player.maxHp)) * 100)}%` }}
                  />
                </div>
                <div className="flex items-center justify-center py-1">
                  {fusion.generatedArtworkUrl ? (
                    <img
                      src={fusion.generatedArtworkUrl}
                      alt={fusion.name}
                      className="w-20 h-20 object-contain drop-shadow-[0_0_14px_rgba(192,132,252,0.75)]"
                    />
                  ) : (
                    <img
                      src={fusion.alpha.artworkUrl}
                      alt={fusion.name}
                      className="w-20 h-20 object-contain drop-shadow-[0_0_14px_rgba(192,132,252,0.65)]"
                    />
                  )}
                </div>
              </div>

              {/* Opponent Side */}
              <div className="rounded-xl border border-rose-500/40 bg-slate-950/80 p-3 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-black text-rose-200">{duel.opponent.name}</span>
                  <span className="font-mono-num font-bold text-white">
                    {duel.opponent.hp} / {duel.opponent.maxHp} HP
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-rose-500 to-amber-400 transition-all duration-300"
                    style={{ width: `${Math.round((duel.opponent.hp / Math.max(1, duel.opponent.maxHp)) * 100)}%` }}
                  />
                </div>
                <div className="flex items-center justify-center py-1">
                  <img src={opponent.artworkUrl} alt={opponent.name} className="w-16 h-16 object-contain" />
                  {opponent.secondaryArtworkUrl && (
                    <img src={opponent.secondaryArtworkUrl} alt={opponent.name} className="w-16 h-16 object-contain -ml-4" />
                  )}
                </div>
              </div>
            </div>

            {duel.status === 'active' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {duel.player.moves.map((m: any) => {
                  const st = TYPE_STYLES[m.type_name] || TYPE_STYLES.normal;
                  return (
                    <button
                      key={m.name}
                      type="button"
                      onClick={() => handleUseMove(m)}
                      className="rounded-xl border border-slate-700 bg-slate-900/90 hover:border-cyan-400 px-3 py-2 text-left cursor-pointer transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-black text-white">{m.display_name}</span>
                        <span className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase border ${st.bg} ${st.text} ${st.border}`}>
                          {st.label}
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-400 mt-0.5 font-mono-num">
                        {String(m.damage_class).toUpperCase()} · PWR {m.power || 'Status'} · ACC {m.accuracy ?? 100}%
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div
                className={`rounded-xl border p-3 text-center space-y-1.5 ${
                  duel.status === 'victory'
                    ? 'bg-emerald-950/50 border-emerald-400/50 text-emerald-200'
                    : 'bg-rose-950/50 border-rose-400/50 text-rose-200'
                }`}
              >
                <div className="font-display text-base font-black uppercase">
                  {duel.status === 'victory' ? 'Hybrid Victory!' : 'Hybrid Defeated'}
                </div>
                {xpBanner && <div className="text-xs font-bold text-amber-300">{xpBanner}</div>}
                <button
                  type="button"
                  onClick={startDuel}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-slate-900 border border-slate-700 text-xs font-bold text-white cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Rematch
                </button>
              </div>
            )}

            <div className="rounded-lg bg-slate-950 border border-slate-800 p-2.5 max-h-32 overflow-y-auto space-y-1 text-[11px] font-mono text-slate-300">
              {duel.log.map((line: string, idx: number) => (
                <div key={idx}>▸ {line}</div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

interface GeneticTreeModalProps {
  open: boolean;
  onClose: () => void;
  fusion: any | null;
}

export function GeneticTreeModal({ open, onClose, fusion }: GeneticTreeModalProps) {
  if (!open || !fusion) return null;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Genetic Tree Breakdown"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-md p-4"
    >
      <div className="w-full max-w-xl rounded-2xl border border-purple-500/50 bg-[#0B1020] p-5 shadow-2xl space-y-4">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <GitBranch className="w-5 h-5 text-fuchsia-300" />
            <h2 className="font-display text-lg font-black text-white">
              Genetic Lineage — {fusion.name}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close genetic tree"
            className="p-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3 text-center">
          <div className="rounded-xl border border-purple-500/40 bg-purple-950/20 p-3 space-y-1.5">
            <span className="text-[10px] font-black uppercase text-purple-300">HEAD GENOME (60%)</span>
            <img src={fusion.alpha.artworkUrl} alt={fusion.alpha.display_name} className="w-20 h-20 mx-auto object-contain" />
            <div className="text-sm font-black text-white">{fusion.alpha.display_name}</div>
            <div className="text-[10px] text-slate-400">Drives Primary Type, ATK &amp; SP. ATK</div>
          </div>
          <div className="rounded-xl border border-cyan-500/40 bg-cyan-950/20 p-3 space-y-1.5">
            <span className="text-[10px] font-black uppercase text-cyan-300">BODY GENOME (40%)</span>
            <img src={fusion.beta.artworkUrl} alt={fusion.beta.display_name} className="w-20 h-20 mx-auto object-contain" />
            <div className="text-sm font-black text-white">{fusion.beta.display_name}</div>
            <div className="text-[10px] text-slate-400">Drives Secondary Type, DEF &amp; SP. DEF</div>
          </div>
        </div>

        <div className="rounded-xl border border-fuchsia-400/45 bg-slate-950/80 p-3.5 text-center space-y-1.5">
          <div className="text-[10px] font-black uppercase tracking-widest text-fuchsia-300">
            SYNTHESIZED HYBRID OUTPUT
          </div>
          <div className="font-display text-lg font-black text-white">
            {fusion.name} ({fusion.dexPair})
          </div>
          <div className="text-xs text-slate-300">
            Ability Synthesis: <span className="text-purple-200 font-bold">{fusion.splicedAbility.display_name}</span>{' '}
            ({fusion.splicedAbility.formula})
          </div>
          <div className="text-xs text-cyan-300 font-bold">
            Signature Move: {fusion.signatureMove.display_name} (PWR {fusion.signatureMove.power})
          </div>
        </div>
      </div>
    </div>
  );
}

interface FusionSquadVaultModalProps {
  open: boolean;
  onClose: () => void;
  vault: any[];
  onLoadVaultItem: (item: any) => void;
  onDeleteVaultItem: (id: string) => void;
}

export function FusionSquadVaultModal({
  open,
  onClose,
  vault,
  onLoadVaultItem,
  onDeleteVaultItem,
}: FusionSquadVaultModalProps) {
  if (!open) return null;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Saved Hybrid Squad Vault"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-md p-4"
    >
      <div className="w-full max-w-2xl max-h-[85vh] overflow-y-auto rounded-2xl border border-purple-500/50 bg-[#0B1020] p-5 shadow-2xl space-y-4">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <Trophy className="w-5 h-5 text-amber-300" />
            <div>
              <h2 className="font-display text-lg font-black text-white">
                Saved Hybrid Squad ({vault.length})
              </h2>
              <p className="text-[11px] text-slate-400">
                Reload any fused Pokémon back into the Gene Splicer chamber.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close hybrid vault"
            className="p-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {vault.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-700 p-8 text-center space-y-2">
            <Dna className="w-8 h-8 text-purple-400/70 mx-auto" />
            <div className="text-sm font-bold text-slate-200">No Hybrids Saved Yet</div>
            <div className="text-xs text-slate-400">
              Select two Pokémon and click Save to Squad to build your custom fusion roster.
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {vault.map((item) => (
              <div
                key={item.id}
                className="rounded-xl border border-purple-500/35 bg-slate-950/85 p-3 space-y-2.5"
              >
                <div className="flex items-center gap-2.5">
                  <div className="flex items-center justify-center w-14 h-14 rounded-xl bg-slate-900 border border-purple-500/35 shrink-0 overflow-hidden">
                    <img
                      src={item.generatedArtworkUrl || item.alpha?.artworkUrl}
                      alt={item.name}
                      className="w-12 h-12 object-contain"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-black text-white truncate">{item.name}</div>
                    <div className="text-[10px] text-slate-400 truncate">
                      {item.alpha?.display_name} × {item.beta?.display_name} · BST {item.stats?.base_stat_total}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onLoadVaultItem(item);
                      onClose();
                    }}
                    className="flex-1 py-1.5 rounded-lg bg-purple-500/20 border border-purple-400/45 hover:border-purple-400 text-xs font-bold text-purple-100 cursor-pointer"
                  >
                    Load Into Chamber
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${item.name}`}
                    onClick={() => onDeleteVaultItem(item.id)}
                    className="p-1.5 rounded-lg bg-slate-900 border border-slate-700 hover:border-rose-500 text-slate-400 hover:text-rose-300 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
