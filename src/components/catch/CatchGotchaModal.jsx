import { useEffect } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Box,
  Check,
  Coins,
  Compass,
  Dna,
  Loader2,
  Plus,
  Sparkles,
  X,
} from 'lucide-react';
import { TYPE_STYLES } from '../../data/pokemonMeta.js';
import { playSfx } from '../../lib/audioEngine.ts';
import {
  handleGlowPointerLeave,
  handleGlowPointerMove,
} from '../exchange/exchangeCapsuleHelpers.js';

const safeUpper = (val, fallback = 'POKÉMON') =>
  typeof val === 'string' && val.trim().length > 0 ? val.trim().toUpperCase() : fallback;

export default function CatchGotchaModal({
  caughtRecord,
  throwResult,
  rewards,
  trainerLevel = 1,
  ballName = 'Poké Ball',
  movedToMyPokemon = false,
  movingToMyPokemon = false,
  duplicateNotice = null,
  onDismissDuplicateNotice,
  addedToSquad = false,
  squadFull = false,
  onMoveToMyPokemon,
  onViewInPokedex,
  onContinueExpedition,
  onAddToSquad,
  onSendToLab,
}) {
  useEffect(() => {
    if (!caughtRecord) return undefined;
    const onKeyDown = (e) => {
      if (['INPUT', 'TEXTAREA'].includes(e.target?.tagName)) return;
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        playSfx('sfx-ui-select');
        onContinueExpedition?.();
      } else if (e.key.toLowerCase() === 'm') {
        e.preventDefault();
        if (!movedToMyPokemon && !movingToMyPokemon) {
          onMoveToMyPokemon?.();
        }
      } else if (e.key.toLowerCase() === 'x') {
        e.preventDefault();
        onAddToSquad?.();
      } else if (e.key.toLowerCase() === 'r') {
        e.preventDefault();
        playSfx('sfx-ui-select');
        onSendToLab?.();
      } else if (e.key === 'Escape' && duplicateNotice) {
        e.preventDefault();
        onDismissDuplicateNotice?.();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    caughtRecord,
    movedToMyPokemon,
    movingToMyPokemon,
    duplicateNotice,
    onContinueExpedition,
    onMoveToMyPokemon,
    onAddToSquad,
    onSendToLab,
    onDismissDuplicateNotice,
  ]);

  if (!caughtRecord) return null;

  const displayName =
    (typeof caughtRecord.display_name === 'string' && caughtRecord.display_name.trim()) ||
    (typeof caughtRecord.name === 'string' && caughtRecord.name.trim()) ||
    'Pokémon';
  const safeArtwork =
    caughtRecord.artwork_url ||
    `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${caughtRecord.species_id || caughtRecord.pokemon_id || 25}.png`;
  const t1 = TYPE_STYLES[String(caughtRecord.primary_type || 'normal').toLowerCase()] || TYPE_STYLES.normal;
  const t2 = caughtRecord.secondary_type
    ? TYPE_STYLES[String(caughtRecord.secondary_type).toLowerCase()] || TYPE_STYLES.normal
    : null;

  return (
    <div
      className="absolute inset-0 z-30 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Pokémon Caught Celebration"
    >
      <div className="w-full max-w-[500px] flex flex-col items-center gap-3 my-auto">
        {/* Friendly Duplicate Guard Notice (never raw DB error) */}
        {duplicateNotice && (
          <div
            role="alert"
            aria-live="assertive"
            data-testid="catch-duplicate-notice"
            onPointerMove={handleGlowPointerMove}
            onPointerLeave={handleGlowPointerLeave}
            style={{ '--glow-rgb': '245, 158, 11' }}
            className="pl-exchange-glow-surface w-full rounded-2xl border border-amber-400/70 bg-[#0d1422]/94 backdrop-blur-xl px-4 py-3 shadow-[0_14px_38px_rgba(0,0,0,0.6),0_0_24px_rgba(245,158,11,0.22)]"
          >
            <div className="relative z-10 flex items-start gap-3 text-left">
              <div className="w-8 h-8 rounded-xl bg-amber-400/18 border border-amber-300/60 flex items-center justify-center shrink-0 mt-0.5">
                <AlertTriangle className="w-4 h-4 text-amber-300" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="font-display text-xs sm:text-sm font-black text-amber-200 tracking-wide">
                  {duplicateNotice.title || 'Not possible — already in My Pokémon'}
                </div>
                <p className="text-[11px] font-semibold text-slate-200 mt-0.5 leading-snug">
                  {duplicateNotice.message || `${displayName} is already in your PokéBox / Active Squad.`}
                </p>
              </div>
              <button
                type="button"
                aria-label="Dismiss duplicate notice"
                onClick={() => onDismissDuplicateNotice?.()}
                className="p-1 rounded-lg bg-white/5 hover:bg-white/15 border border-white/15 text-slate-300 hover:text-white cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Main Translucent Blue-Glass GOTCHA Card */}
        <div className="w-full rounded-2xl border-2 border-cyan-300/75 bg-[#0A192D]/90 backdrop-blur-xl shadow-[0_0_55px_rgba(34,211,238,0.28),inset_0_1px_0_rgba(255,255,255,0.16)] overflow-hidden p-5 text-center space-y-4">
          {/* Gold Laurel Header */}
          <div className="space-y-1">
            <div className="flex items-center justify-center gap-2">
              <Sparkles className="w-5 h-5 text-amber-300 animate-pulse" />
              <h2 className="font-display text-2xl sm:text-3xl font-black tracking-wide bg-gradient-to-b from-amber-100 via-amber-300 to-yellow-500 bg-clip-text text-transparent drop-shadow-[0_2px_12px_rgba(251,191,36,0.45)]">
                GOTCHA!
              </h2>
              <Sparkles className="w-5 h-5 text-amber-300 animate-pulse" />
            </div>
            <p className="font-display text-sm sm:text-base font-black uppercase tracking-[0.14em] text-white">
              {safeUpper(displayName)} WAS CAUGHT!
            </p>
            <div className="pt-0.5">
              <span className="inline-block px-3 py-0.5 rounded-full bg-amber-400/20 border border-amber-300/65 text-[10px] font-black uppercase tracking-widest text-amber-200">
                {rewards?.isNewSpecies ? 'NEW POKÉDEX ENTRY!' : 'POKÉDEX UPDATED!'}
              </span>
            </div>
          </div>

          {/* Glowing Pedestal + Official Artwork */}
          <div className="relative flex flex-col items-center">
            <div
              aria-hidden="true"
              className="absolute top-4 w-40 h-40 rounded-full blur-2xl opacity-50"
              style={{
                background:
                  'radial-gradient(circle, rgba(250,204,21,0.55) 0%, rgba(34,211,238,0.25) 60%, transparent 80%)',
              }}
            />
            <img
              src={safeArtwork}
              alt={displayName}
              className="relative z-10 w-36 h-36 sm:w-40 sm:h-40 object-contain drop-shadow-[0_12px_24px_rgba(0,0,0,0.75)]"
            />
            <div
              aria-hidden="true"
              className="w-40 h-4 -mt-3 rounded-full bg-gradient-to-r from-transparent via-amber-300/65 to-transparent blur-[2px]"
            />

            <div className="mt-2 space-y-1">
              <div className="font-display text-lg font-black text-white uppercase tracking-wide">
                {displayName}{' '}
                <span className="font-mono-num text-cyan-300 text-sm">
                  #{String(caughtRecord.species_id || caughtRecord.pokemon_id || 0).padStart(3, '0')}
                </span>
              </div>
              <div className="flex items-center justify-center gap-2 flex-wrap">
                <span className="font-mono-num text-xs font-black text-amber-300">
                  CP {Number(caughtRecord.cp || 0).toLocaleString()}
                </span>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-black uppercase border ${t1.bg} ${t1.text} ${t1.border}`}
                >
                  {t1.label}
                </span>
                {t2 && (
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-black uppercase border ${t2.bg} ${t2.text} ${t2.border}`}
                  >
                    {t2.label}
                  </span>
                )}
              </div>
              <div className="text-[11px] text-slate-300">
                Level {caughtRecord.level || 1} • {caughtRecord.gender || 'Male'} | Weight:{' '}
                {caughtRecord.weight_kg ?? '—'} kg • Height: {caughtRecord.height_m ?? '—'} m
              </div>
              <div className="text-[11px] text-slate-400">
                Caught with: <span className="text-white font-bold">{ballName}</span>
                {caughtRecord.caught_biome && (
                  <>
                    {' '}• Habitat:{' '}
                    <span className="text-cyan-300 font-bold">{caughtRecord.caught_biome}</span>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* 4 Capture Telemetry Tiles */}
          <div className="grid grid-cols-2 gap-2.5 text-left">
            <div className="rounded-xl bg-slate-950/65 border border-cyan-400/25 p-2.5">
              <div className="text-[9px] font-black uppercase tracking-wider text-slate-400">
                THROW BONUS:
              </div>
              <div className="text-xs font-black text-amber-300 mt-0.5">
                {throwResult?.label || 'GREAT THROW!'} (+{throwResult?.bonusXp || 50} XP)
              </div>
            </div>

            <div className="rounded-xl bg-slate-950/65 border border-cyan-400/25 p-2.5">
              <div className="flex items-center justify-between text-[9px] font-black uppercase tracking-wider text-slate-400">
                <span>XP EARNED:</span>
                <span className="text-cyan-300">Level {trainerLevel}</span>
              </div>
              <div className="text-xs font-black text-cyan-200 mt-0.5">
                +{rewards?.totalXp || 150} XP
              </div>
              <div className="h-1.5 rounded-full bg-slate-800 mt-1 overflow-hidden">
                <div className="h-full w-3/4 rounded-full bg-gradient-to-r from-cyan-400 to-emerald-400" />
              </div>
            </div>

            <div className="rounded-xl bg-slate-950/65 border border-cyan-400/25 p-2.5">
              <div className="text-[9px] font-black uppercase tracking-wider text-slate-400">
                REWARDS:
              </div>
              <div className="text-[11px] font-bold text-slate-200 mt-0.5">
                ✦ {rewards?.candy || 3} {displayName} Candy
              </div>
              <div className="text-[11px] font-bold text-amber-300 inline-flex items-center gap-1">
                <Coins className="w-3 h-3" />+{rewards?.coins || 100} PokéCoins
              </div>
            </div>

            <div className="rounded-xl bg-slate-950/65 border border-cyan-400/25 p-2.5">
              <div className="text-[9px] font-black uppercase tracking-wider text-slate-400">
                POKÉDEX STATUS:
              </div>
              <div className="text-[11px] font-black text-emerald-300 mt-0.5">
                {rewards?.isNewSpecies ? 'NEW DATA REGISTERED!' : 'POKÉDEX UPDATED!'}
              </div>
              <div className="text-[10px] text-slate-400">
                {movedToMyPokemon
                  ? 'Also saved in My Pokémon'
                  : 'Pokédex only — click Move below'}
              </div>
            </div>
          </div>
        </div>

        {/* Explicit Move to My Pokémon CTA (with Cursor Glow + SFX + Duplicate Guard) */}
        <button
          type="button"
          data-testid="catch-move-to-my-pokemon-btn"
          disabled={movedToMyPokemon || movingToMyPokemon}
          onPointerMove={handleGlowPointerMove}
          onPointerLeave={handleGlowPointerLeave}
          onClick={() => onMoveToMyPokemon?.()}
          style={{ '--glow-rgb': movedToMyPokemon ? '16, 185, 129' : '251, 191, 36' }}
          className={`pl-exchange-glow-surface w-full min-h-[48px] py-3 px-4 rounded-xl border text-xs sm:text-sm font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 transition-all ${
            movedToMyPokemon
              ? 'bg-emerald-500/20 border-emerald-400/70 text-emerald-200 cursor-default shadow-[0_0_20px_rgba(16,185,129,0.22)]'
              : 'bg-gradient-to-r from-amber-400 via-amber-300 to-cyan-300 hover:brightness-110 border-amber-200/80 text-slate-950 shadow-[0_0_28px_rgba(251,191,36,0.38)] cursor-pointer disabled:opacity-60'
          }`}
        >
          <span className="relative z-10 inline-flex items-center gap-2">
            {movingToMyPokemon ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Moving to My Pokémon...</span>
              </>
            ) : movedToMyPokemon ? (
              <>
                <Check className="w-4 h-4 stroke-[3]" />
                <span>✓ In My Pokémon</span>
              </>
            ) : (
              <>
                <Box className="w-4 h-4" />
                <span>Move to My Pokémon</span>
              </>
            )}
          </span>
        </button>

        {/* Bottom Primary CTA Row */}
        <div className="w-full grid grid-cols-2 gap-3">
          <button
            type="button"
            onPointerMove={handleGlowPointerMove}
            onPointerLeave={handleGlowPointerLeave}
            onClick={() => {
              playSfx('sfx-ui-select');
              onViewInPokedex?.();
            }}
            style={{ '--glow-rgb': '34, 211, 238' }}
            className="pl-exchange-glow-surface min-h-[44px] py-3 px-4 rounded-xl bg-[#0D1A2D]/95 hover:bg-[#132540] border border-cyan-400/50 text-xs font-black uppercase tracking-wider text-slate-100 inline-flex items-center justify-center gap-2 transition-all cursor-pointer"
          >
            <BookOpen className="relative z-10 w-4 h-4 text-cyan-300" />
            <span className="relative z-10">VIEW IN POKÉDEX</span>
          </button>

          <button
            type="button"
            onPointerMove={handleGlowPointerMove}
            onPointerLeave={handleGlowPointerLeave}
            onClick={() => {
              playSfx('sfx-ui-select');
              onContinueExpedition?.();
            }}
            style={{ '--glow-rgb': '139, 92, 246' }}
            className="pl-exchange-glow-surface min-h-[44px] py-3 px-4 rounded-xl bg-gradient-to-r from-indigo-500 via-purple-500 to-cyan-400 hover:brightness-110 border border-cyan-300/70 text-xs font-black uppercase tracking-wider text-white inline-flex items-center justify-center gap-2 shadow-[0_0_24px_rgba(34,211,238,0.4)] transition-all cursor-pointer"
          >
            <Compass className="relative z-10 w-4 h-4" />
            <span className="relative z-10">CONTINUE EXPEDITION</span>
          </button>
        </div>

        {/* Shortcut Bar: [X] Add to Active Squad | [R] Send to Lab */}
        <div className="inline-flex flex-wrap items-center justify-center gap-3 px-4 py-1.5 rounded-full bg-slate-950/85 border border-slate-700/80 text-[11px] font-bold text-slate-300">
          <button
            type="button"
            disabled={addedToSquad || squadFull || movingToMyPokemon}
            onPointerMove={handleGlowPointerMove}
            onPointerLeave={handleGlowPointerLeave}
            onClick={() => onAddToSquad?.()}
            className="pl-exchange-glow-surface rounded-full px-2 py-0.5 inline-flex items-center gap-1.5 hover:text-emerald-300 disabled:opacity-65 cursor-pointer"
          >
            <kbd className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-600 text-[10px] font-mono-num text-white">
              X
            </kbd>
            {addedToSquad ? (
              <span className="text-emerald-300 inline-flex items-center gap-1">
                <Check className="w-3 h-3" /> Added to Squad
              </span>
            ) : squadFull ? (
              <span className="text-amber-300">Squad Full (6/6)</span>
            ) : (
              <span className="inline-flex items-center gap-1">
                <Plus className="w-3 h-3" /> Add to Active Squad
              </span>
            )}
          </button>
          <span className="text-slate-600">or</span>
          <button
            type="button"
            onPointerMove={handleGlowPointerMove}
            onPointerLeave={handleGlowPointerLeave}
            onClick={() => {
              playSfx('sfx-ui-select');
              onSendToLab?.();
            }}
            className="pl-exchange-glow-surface rounded-full px-2 py-0.5 inline-flex items-center gap-1.5 hover:text-purple-300 cursor-pointer"
          >
            <kbd className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-600 text-[10px] font-mono-num text-white">
              R
            </kbd>
            <Dna className="w-3 h-3 text-purple-300" />
            <span>Send to Lab</span>
          </button>
        </div>
      </div>
    </div>
  );
}
