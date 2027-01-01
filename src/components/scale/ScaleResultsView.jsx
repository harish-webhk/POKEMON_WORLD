import { useState } from 'react';
import {
  Check,
  Home,
  RotateCcw,
  Share2,
  Sparkles,
  Trophy,
} from 'lucide-react';
import BackButton from '../BackButton.jsx';
import PokemonImage from '../PokemonImage.jsx';
import VictoryCelebration from '../VictoryCelebration.jsx';

export default function ScaleResultsView({
  results,
  onPlayAgain,
  onRematch,
  onReturnHome,
}) {
  const [copied, setCopied] = useState(false);

  if (!results) return null;
  const rankings = results.rankings || [];
  const winner = results.winner || rankings[0];
  const roundSummaries = results.roundSummaries || [];

  const handleShareResults = async () => {
    const lines = [
      `Pokémon Scale — Final Match Results (${results.totalRounds} Rounds)`,
      results.isTie
        ? 'Result: Draw!'
        : `Winner: ${winner?.name || 'Trainer'} (${winner?.score || 0} pts)`,
      ...rankings.map(
        (r, i) =>
          `#${i + 1} ${r.name}: ${r.score} pts · ${r.correctCount}/${results.totalRounds} solved · Best Heat ${r.bestHeatOverall}`
      ),
    ];
    try {
      await navigator.clipboard?.writeText(lines.join('\n'));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-3 sm:px-4 pt-3 sm:py-6 pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:pb-8 space-y-4 sm:space-y-6 overflow-x-clip">
      <div className="hidden md:flex items-center justify-between gap-3">
        <BackButton label="Back to Scale" onClick={onPlayAgain} />
      </div>
      <VictoryCelebration
        celebrationKey={`scale-res-${results.totalRounds}-${winner?.id || 'tie'}-${winner?.score || 0}`}
        winnerName={results.isTie ? 'TIE GAME' : winner?.name || 'Trainer'}
        loserName={rankings[1]?.name || 'Mystery Pokédex'}
        winnerIsCpu={false}
        isDefeat={false}
        earnedStars={Math.min(3, Math.max(1, winner?.correctCount || 1))}
        difficultyLabel="POKÉMON SCALE"
        finalScoreLabel={`${winner?.correctCount || 0} / ${results.totalRounds} Found · Best Heat ${winner?.bestHeatOverall || 0}`}
        headlineText={
          results.isTie
            ? 'MATCH TIED!'
            : `${(winner?.name || 'TRAINER').toUpperCase()} WINS POKÉMON SCALE!`
        }
      />

      {/* Player Rankings Table */}
      <section className="rounded-2xl bg-[#0d1422]/60 backdrop-blur-md border border-white/15 p-5 space-y-3 shadow-[0_8px_32px_rgba(0,0,0,0.45)]">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-black text-white inline-flex items-center gap-2">
            <Trophy className="w-4 h-4 text-amber-300" />
            Final Standings &amp; Efficiency Breakdown
          </h2>
          <button
            type="button"
            onClick={handleShareResults}
            className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 hover:border-cyan-400 text-xs font-bold text-cyan-300 inline-flex items-center gap-1.5 cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Share2 className="w-3.5 h-3.5" />}
            {copied ? 'Copied Results!' : 'Share Results'}
          </button>
        </div>

        <div className="space-y-2">
          {rankings.map((r, idx) => (
            <div
              key={r.id || idx}
              className={`rounded-xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs ${
                idx === 0
                  ? 'bg-amber-400/10 border-amber-400/50'
                  : 'bg-slate-950 border-slate-800'
              }`}
            >
              <div className="flex items-center gap-3">
                <span className="font-mono-num text-base font-black text-amber-300 w-6">
                  #{idx + 1}
                </span>
                <div>
                  <div className="font-display text-sm font-black text-white">{r.name}</div>
                  <div className="text-[11px] text-slate-400">
                    {r.correctCount} Found · {r.totalAttempts} Total Attempts
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-4 font-mono-num">
                <div className="text-center">
                  <div className="text-[9px] uppercase text-slate-400">Avg Heat</div>
                  <div className="font-bold text-cyan-300">{r.avgHeat}</div>
                </div>
                <div className="text-center">
                  <div className="text-[9px] uppercase text-slate-400">Best Heat</div>
                  <div className="font-bold text-rose-300">{r.bestHeatOverall}</div>
                </div>
                <div className="text-center">
                  <div className="text-[9px] uppercase text-slate-400">Points</div>
                  <div className="text-base font-black text-emerald-300">{r.score}</div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Round-by-Round Mystery Pokémon Discovered */}
      <section className="rounded-2xl bg-[#0d1422]/60 backdrop-blur-md border border-white/15 p-5 space-y-3 shadow-[0_8px_32px_rgba(0,0,0,0.45)]">
        <div className="flex items-center gap-2 font-display text-base font-black text-white">
          <Sparkles className="w-4 h-4 text-emerald-300" />
          Round-by-Round Mystery Pokémon
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {roundSummaries.map((rs) => {
            const secret = rs.secret;
            const anyFound = (rs.playerResults || []).some((pr) => pr.found);
            return (
              <div
                key={rs.roundNumber}
                className="rounded-xl bg-slate-950 border border-slate-800 p-3 flex items-center gap-3"
              >
                {secret && (
                  <PokemonImage
                    officialArtworkUrl={secret.artworkUrl}
                    frontSpriteUrl={secret.spriteUrl}
                    alt={secret.displayName}
                    className="w-14 h-14 rounded-lg bg-slate-900 border border-slate-800 p-1 shrink-0"
                  />
                )}
                <div className="min-w-0 flex-1 text-xs">
                  <div className="text-[10px] font-black uppercase text-amber-300">
                    Round {rs.roundNumber}
                  </div>
                  <div className="font-extrabold text-white truncate">
                    {secret?.displayName || 'Mystery Pokémon'}
                  </div>
                  <div className={`text-[10px] font-bold ${anyFound ? 'text-emerald-300' : 'text-rose-300'}`}>
                    {anyFound ? 'Solved' : 'Missed'}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Footer Actions */}
      <div className="flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={onRematch || onPlayAgain}
          className="px-6 py-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs uppercase inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RotateCcw className="w-4 h-4" />
          Rematch
        </button>
        <button
          type="button"
          onClick={onPlayAgain}
          className="px-5 py-3 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-black text-xs uppercase cursor-pointer"
        >
          Configure New Match
        </button>
        <button
          type="button"
          onClick={onReturnHome}
          className="px-5 py-3 rounded-xl bg-slate-900 border border-slate-700 hover:border-slate-500 text-xs font-bold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Home className="w-4 h-4" />
          Main Menu
        </button>
      </div>
    </div>
  );
}
