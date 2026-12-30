import React from 'react';
import { ArrowLeft, Compass, Sparkles } from 'lucide-react';
import { playSfx } from '../lib/audioEngine.ts';

export default function NotFoundPage({
  onNavigate,
}: {
  onNavigate?: (route: string) => void;
}) {
  const attemptedPath =
    typeof window !== 'undefined' ? window.location.pathname : '/unknown';

  const handleBackToHub = () => {
    playSfx('sfx-ui-select', { forceGesture: true });
    onNavigate?.('home');
  };

  return (
    <main
      data-testid="not-found-404-page"
      className="relative z-10 w-full min-h-[calc(100dvh-160px)] flex items-center justify-center px-4 sm:px-6 pt-8 pb-24 text-slate-100"
    >
      <div className="w-full max-w-xl rounded-2xl bg-slate-900/85 backdrop-blur-xl border border-cyan-300/25 ring-1 ring-inset ring-white/10 p-7 sm:p-9 text-center shadow-[0_24px_64px_rgba(0,0,0,0.6)] space-y-6">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/15 border border-amber-400/45 text-[11px] font-black uppercase tracking-[0.2em] text-amber-200">
          <Sparkles className="w-3.5 h-3.5 text-amber-300" />
          Error 404
        </div>

        <div className="relative w-28 h-28 mx-auto flex items-center justify-center">
          <div
            aria-hidden="true"
            className="absolute inset-0 rounded-full bg-cyan-400/15 blur-xl"
          />
          <img
            src="https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/63.png"
            alt="Abra teleporting away"
            className="relative w-24 h-24 object-contain drop-shadow-[0_10px_22px_rgba(34,211,238,0.4)]"
          />
        </div>

        <div className="space-y-2">
          <h1 className="font-display text-2xl sm:text-3xl font-black uppercase tracking-wide text-white">
            404 — Wild Page Fled!
          </h1>
          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed max-w-md mx-auto">
            Looks like Abra used Teleport! The route{' '}
            <code className="px-1.5 py-0.5 rounded bg-slate-950/90 border border-white/10 text-cyan-200 text-[11px]">
              {attemptedPath}
            </code>{' '}
            doesn&apos;t exist in Pokémon Legends.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
          <button
            type="button"
            data-testid="not-found-back-to-hub-btn"
            onClick={handleBackToHub}
            className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] rounded-xl bg-gradient-to-r from-cyan-400 via-sky-300 to-amber-300 hover:brightness-110 text-slate-950 font-display text-xs sm:text-sm font-black uppercase tracking-wider shadow-[0_0_24px_rgba(34,211,238,0.35)] transition-all cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span>Back to Hub</span>
          </button>

          <button
            type="button"
            onClick={() => {
              playSfx('sfx-ui-select', { forceGesture: true });
              onNavigate?.('pokedex');
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl bg-slate-800/85 hover:bg-slate-700/85 border border-white/15 text-xs sm:text-sm font-bold text-slate-100 transition-colors cursor-pointer"
          >
            <Compass className="w-4 h-4 text-cyan-300 shrink-0" />
            <span>Open Pokédex</span>
          </button>
        </div>
      </div>
    </main>
  );
}
