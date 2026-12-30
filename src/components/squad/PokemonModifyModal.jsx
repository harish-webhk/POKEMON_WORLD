import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  Coins,
  Lock,
  Plus,
  RotateCcw,
  Sparkles,
  Star,
  Tag,
  Trash2,
  Unlock,
  X,
  Zap,
} from 'lucide-react';
import { TYPE_STYLES } from '../../data/pokemonMeta.js';
import {
  PRESET_BOX_TAGS,
  calculatePowerUpPreview,
  calculateReleaseReward,
  getTradeEligibility,
  getTradeEvolutionPreview,
} from '../../exchange/pokeexchangeEngine.js';
import { playPowerUpErrorSfx, playPowerUpSfx } from '../../lib/audioEngine.ts';

const POWER_UP_SPARK_ANGLES = [0, 45, 90, 135, 180, 225, 270, 315];

export default function PokemonModifyModal({
  pokemon,
  pokecoins = 0,
  onClose,
  onSaveDetails,
  onPowerUp,
  onRelease,
  onSendToExchange,
}) {
  const [nickname, setNickname] = useState(pokemon?.nickname || '');
  const [tags, setTags] = useState(Array.isArray(pokemon?.tags) ? pokemon.tags : []);
  const [customTag, setCustomTag] = useState('');
  const [notes, setNotes] = useState(pokemon?.notes || '');
  const [tradeLocked, setTradeLocked] = useState(Boolean(pokemon?.trade_locked));
  const [isFavorite, setIsFavorite] = useState(Boolean(pokemon?.is_favorite));
  const [confirmRelease, setConfirmRelease] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [powerUpFlash, setPowerUpFlash] = useState(false);
  const [powerUpPulseSeq, setPowerUpPulseSeq] = useState(0);
  const [powerUpErrorShake, setPowerUpErrorShake] = useState(false);
  const powerUpFlashTimerRef = useRef(null);
  const powerUpErrorTimerRef = useRef(null);
  const feedbackTimerRef = useRef(null);

  useEffect(() => {
    if (!pokemon) return;
    setNickname(pokemon.nickname || '');
    setTags(Array.isArray(pokemon.tags) ? pokemon.tags : []);
    setNotes(pokemon.notes || '');
    setTradeLocked(Boolean(pokemon.trade_locked));
    setIsFavorite(Boolean(pokemon.is_favorite));
    setConfirmRelease(false);
    setPowerUpFlash(false);
    setPowerUpPulseSeq(0);
    setPowerUpErrorShake(false);
  }, [pokemon?.id]);

  useEffect(() => {
    return () => {
      if (powerUpFlashTimerRef.current) window.clearTimeout(powerUpFlashTimerRef.current);
      if (powerUpErrorTimerRef.current) window.clearTimeout(powerUpErrorTimerRef.current);
      if (feedbackTimerRef.current) window.clearTimeout(feedbackTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const powerUp = useMemo(() => calculatePowerUpPreview(pokemon), [pokemon]);
  const releaseReward = useMemo(() => calculateReleaseReward(pokemon), [pokemon]);
  const tradeEvo = useMemo(() => getTradeEvolutionPreview(pokemon), [pokemon]);

  const liveCandidate = useMemo(
    () => ({
      ...pokemon,
      trade_locked: tradeLocked,
      is_favorite: isFavorite,
    }),
    [pokemon, tradeLocked, isFavorite]
  );
  const tradeElig = useMemo(() => getTradeEligibility(liveCandidate), [liveCandidate]);

  if (!pokemon) return null;

  const t1 = TYPE_STYLES[pokemon.primary_type] || TYPE_STYLES.normal;
  const t2 = pokemon.secondary_type ? TYPE_STYLES[pokemon.secondary_type] || TYPE_STYLES.normal : null;

  const toggleTag = (label) => {
    setTags((prev) =>
      prev.includes(label) ? prev.filter((item) => item !== label) : [...prev, label].slice(0, 8)
    );
  };

  const handleAddCustomTag = () => {
    const clean = customTag.trim().slice(0, 20);
    if (!clean) return;
    if (!tags.includes(clean)) {
      setTags((prev) => [...prev, clean].slice(0, 8));
    }
    setCustomTag('');
  };

  const handleSave = async () => {
    await onSaveDetails?.(pokemon.id, {
      nickname,
      tags,
      notes,
      trade_locked: tradeLocked,
      is_favorite: isFavorite,
    });
    setFeedback({ type: 'success', text: 'Changes saved to PokéBox!' });
    window.setTimeout(() => setFeedback(null), 2200);
  };

  const triggerErrorShake = () => {
    setPowerUpErrorShake(false);
    if (powerUpErrorTimerRef.current) window.clearTimeout(powerUpErrorTimerRef.current);
    window.requestAnimationFrame(() => {
      setPowerUpErrorShake(true);
      powerUpErrorTimerRef.current = window.setTimeout(() => {
        setPowerUpErrorShake(false);
        powerUpErrorTimerRef.current = null;
      }, 280);
    });
  };

  const handlePowerUpClick = async () => {
    if (!powerUp.canPowerUp) return;

    if (pokecoins < powerUp.costCoins) {
      playPowerUpErrorSfx();
      triggerErrorShake();
      setFeedback({
        type: 'error',
        text: `Not enough PokéCoins — need ${powerUp.costCoins.toLocaleString()} Coins (you have ${Number(pokecoins).toLocaleString()}).`,
      });
      if (feedbackTimerRef.current) window.clearTimeout(feedbackTimerRef.current);
      feedbackTimerRef.current = window.setTimeout(() => setFeedback(null), 2400);
      return;
    }

    // Immediate audio + visual juice on click so rapid clicks feel responsive and never block
    playPowerUpSfx();
    setPowerUpFlash(true);
    setPowerUpPulseSeq((seq) => seq + 1);
    if (powerUpFlashTimerRef.current) window.clearTimeout(powerUpFlashTimerRef.current);
    powerUpFlashTimerRef.current = window.setTimeout(() => {
      setPowerUpFlash(false);
      powerUpFlashTimerRef.current = null;
    }, 460);

    const res = await onPowerUp?.(pokemon.id);
    if (res?.ok) {
      setFeedback({
        type: 'success',
        text: `Powered up to Level ${res.nextLevel} (+${res.cpGain} CP)!`,
      });
      if (feedbackTimerRef.current) window.clearTimeout(feedbackTimerRef.current);
      feedbackTimerRef.current = window.setTimeout(() => setFeedback(null), 2200);
    } else {
      playPowerUpErrorSfx();
      triggerErrorShake();
      setFeedback({ type: 'error', text: res?.error || 'Could not power up.' });
    }
  };

  const handleConfirmRelease = async () => {
    const res = await onRelease?.(pokemon.id);
    if (res?.ok) {
      onClose?.(`Released ${pokemon.nickname || pokemon.display_name} (+${res.coinsEarned} PokéCoins)!`);
    } else {
      setFeedback({ type: 'error', text: res?.error || 'Cannot release this Pokémon.' });
      setConfirmRelease(false);
    }
  };

  const handleTradeShortcut = async () => {
    await onSaveDetails?.(pokemon.id, {
      nickname,
      tags,
      notes,
      trade_locked: tradeLocked,
      is_favorite: isFavorite,
    });
    onSendToExchange?.(pokemon);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label={`Modify ${pokemon.display_name}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div className="relative w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-cyan-400/45 bg-[#0A1120] shadow-[0_0_50px_rgba(34,211,238,0.2)]">
        {/* Top Banner */}
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 px-5 py-3.5 bg-[#0B1325]/95 backdrop-blur border-b border-slate-800">
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 rounded bg-cyan-500/20 border border-cyan-400/50 text-[10px] font-black uppercase tracking-wider text-cyan-200">
              Pokémon Inspector
            </span>
            <span className="font-mono-num text-xs text-slate-400">
              #{String(pokemon.species_id || pokemon.pokemon_id).padStart(3, '0')}
            </span>
            {pokemon.is_shiny && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/20 border border-amber-400/50 text-[10px] font-black text-amber-200">
                <Sparkles className="w-3 h-3" /> SHINY
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-950/50 border border-amber-400/40 text-xs font-mono-num font-bold text-amber-200">
              <Coins className="w-3.5 h-3.5 text-amber-300" />
              {Number(pokecoins).toLocaleString()}
            </span>
            <button
              type="button"
              onClick={() => onClose?.()}
              aria-label="Close inspector"
              className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-5 space-y-5">
          {/* Hero Summary Row */}
          <div className="grid grid-cols-1 sm:grid-cols-[150px_1fr] gap-4 items-center rounded-2xl border border-slate-800 bg-[#0D1629] p-4">
            <div
              className={`relative mx-auto w-32 h-32 rounded-2xl border flex items-center justify-center p-2 transition-all duration-200 overflow-visible ${
                powerUpFlash
                  ? 'border-amber-300 bg-gradient-to-br from-amber-500/25 via-cyan-500/15 to-amber-500/20 scale-105 shadow-[0_0_32px_rgba(251,191,36,0.55),0_0_18px_rgba(34,211,238,0.35)]'
                  : 'border-cyan-500/35 bg-slate-950/90'
              }`}
            >
              {powerUpPulseSeq > 0 && (
                <div
                  key={`spark-burst-${powerUpPulseSeq}`}
                  aria-hidden="true"
                  data-testid="powerup-sparkle-burst"
                  className="pointer-events-none absolute inset-0 flex items-center justify-center z-0 overflow-visible"
                >
                  <span
                    className="pl-powerup-ring absolute w-24 h-24 rounded-full border-2 border-amber-300/80 shadow-[0_0_24px_rgba(34,211,238,0.75)]"
                    style={{
                      background:
                        'radial-gradient(circle, rgba(251,191,36,0.34) 0%, rgba(34,211,238,0.18) 52%, transparent 74%)',
                    }}
                  />
                  {POWER_UP_SPARK_ANGLES.map((angle, idx) => (
                    <span
                      key={angle}
                      style={{ '--spark-angle': `${angle}deg` }}
                      className={`pl-powerup-spark absolute w-2 h-2 rotate-45 rounded-[2px] ${
                        idx % 2 === 0
                          ? 'bg-amber-300 shadow-[0_0_10px_rgba(251,191,36,0.95)]'
                          : 'bg-cyan-300 shadow-[0_0_10px_rgba(34,211,238,0.95)]'
                      }`}
                    />
                  ))}
                </div>
              )}
              <img
                src={pokemon.artwork_url}
                alt={pokemon.display_name}
                className="relative z-10 w-full h-full object-contain drop-shadow-[0_0_16px_rgba(34,211,238,0.3)]"
              />
              {tradeLocked && (
                <span className="absolute top-1.5 right-1.5 z-20 p-1 rounded-md bg-rose-950/90 border border-rose-400/50 text-rose-300">
                  <Lock className="w-3 h-3" />
                </span>
              )}
            </div>

            <div className="space-y-2.5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <h2 className="font-display text-2xl font-black text-white">
                    {nickname.trim() || pokemon.display_name}
                  </h2>
                  {nickname.trim() && (
                    <p className="text-xs text-slate-400">Species: {pokemon.display_name}</p>
                  )}
                </div>
                <div className="text-right">
                  <div className="font-mono-num text-xl font-black text-amber-300">
                    <span
                      key={`cp-pop-${powerUpPulseSeq}`}
                      data-testid="inspector-cp-readout"
                      className={powerUpPulseSeq > 0 ? 'pl-powerup-cp-pop' : ''}
                    >
                      CP {Number(pokemon.cp).toLocaleString()}
                    </span>
                  </div>
                  <div className="font-mono-num text-xs font-bold text-cyan-300">
                    <span
                      key={`lv-pop-${powerUpPulseSeq}`}
                      data-testid="inspector-level-readout"
                      className={powerUpPulseSeq > 0 ? 'pl-powerup-lv-pop' : ''}
                    >
                      Level {pokemon.level}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className={`px-2 py-0.5 rounded text-[10px] font-black uppercase border ${t1.bg} ${t1.text} ${t1.border}`}>
                  {t1.label}
                </span>
                {t2 && (
                  <span className={`px-2 py-0.5 rounded text-[10px] font-black uppercase border ${t2.bg} ${t2.text} ${t2.border}`}>
                    {t2.label}
                  </span>
                )}
                <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-[10px] font-semibold text-slate-300">
                  Biome: {pokemon.caught_biome || 'Wild'}
                </span>
                <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-[10px] font-semibold text-slate-300">
                  Ball: {pokemon.ball_used || 'Poké Ball'}
                </span>
                {pokemon.original_trainer && (
                  <span className="px-2 py-0.5 rounded bg-violet-950/70 border border-violet-400/50 text-[10px] font-bold text-violet-200">
                    OT: {pokemon.original_trainer}
                  </span>
                )}
              </div>

              {tradeEvo && (
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-violet-500/15 border border-violet-400/50 text-[11px] font-bold text-violet-200">
                  <Sparkles className="w-3.5 h-3.5 text-violet-300" />
                  Trade Evolution Ready: Evolves into {tradeEvo.toDisplayName} when traded!
                </div>
              )}
            </div>
          </div>

          {feedback && (
            <div
              className={`rounded-xl px-4 py-2 text-xs font-bold border ${
                feedback.type === 'error'
                  ? 'bg-rose-950/60 border-rose-400/50 text-rose-200'
                  : 'bg-emerald-950/60 border-emerald-400/50 text-emerald-200'
              }`}
            >
              {feedback.text}
            </div>
          )}

          {/* Power-Up Section */}
          <div
            className={`rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-all duration-200 ${
              powerUpFlash
                ? 'border-amber-300/80 bg-gradient-to-r from-amber-500/25 via-[#0D1629] to-cyan-500/20 shadow-[0_0_24px_rgba(251,191,36,0.28)]'
                : 'border-amber-400/35 bg-gradient-to-r from-amber-950/30 via-[#0D1629] to-cyan-950/25'
            }`}
          >
            <div className="space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-amber-200">
                <Zap className="w-4 h-4 text-amber-300" />
                Trainer Power-Up
              </div>
              {powerUp.canPowerUp ? (
                <p className="text-xs text-slate-300">
                  <span
                    key={`preview-lv-${powerUpPulseSeq}`}
                    className={powerUpPulseSeq > 0 ? 'pl-powerup-lv-pop text-cyan-200 font-bold' : ''}
                  >
                    Lv.{pokemon.level} → <span className="text-cyan-300 font-bold">Lv.{powerUp.nextLevel}</span>
                  </span>{' '}
                  •{' '}
                  <span
                    key={`preview-cp-${powerUpPulseSeq}`}
                    className={powerUpPulseSeq > 0 ? 'pl-powerup-cp-pop text-amber-200 font-bold' : ''}
                  >
                    CP {Number(pokemon.cp).toLocaleString()} →{' '}
                    <span className="text-amber-300 font-bold">
                      {powerUp.nextCp.toLocaleString()} (+{powerUp.cpGain})
                    </span>
                  </span>
                </p>
              ) : (
                <p className="text-xs text-emerald-300 font-bold">Maximum Level 100 reached!</p>
              )}
            </div>
            <button
              type="button"
              data-testid="inspector-power-up-btn"
              disabled={!powerUp.canPowerUp}
              aria-disabled={!powerUp.canPowerUp || pokecoins < powerUp.costCoins}
              title={
                powerUp.canPowerUp && pokecoins < powerUp.costCoins
                  ? `Need ${powerUp.costCoins.toLocaleString()} PokéCoins`
                  : undefined
              }
              onClick={handlePowerUpClick}
              className={`px-4 py-2 rounded-xl font-black text-xs inline-flex items-center justify-center gap-1.5 transition-all shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                powerUpErrorShake ? 'pl-powerup-error-shake' : ''
              } ${
                powerUp.canPowerUp && pokecoins < powerUp.costCoins
                  ? 'bg-gradient-to-r from-amber-500/45 to-orange-500/45 border border-amber-400/40 text-amber-100/80 hover:brightness-105'
                  : 'bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 active:scale-95 text-slate-950 shadow-[0_0_20px_rgba(245,158,11,0.3)]'
              }`}
            >
              <Zap className="w-3.5 h-3.5" />
              {powerUp.canPowerUp ? `Power Up (${powerUp.costCoins} Coins)` : 'MAX LEVEL'}
            </button>
          </div>

          {/* Nickname & Protection Controls */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label
                htmlFor="pokemon-nickname-input"
                className="text-[11px] font-black uppercase tracking-wider text-slate-300"
              >
                Custom Nickname
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  id="pokemon-nickname-input"
                  type="text"
                  maxLength={24}
                  value={nickname}
                  onChange={(e) => setNickname(e.target.value)}
                  placeholder={pokemon.display_name}
                  className="flex-1 px-3 py-2 rounded-xl bg-[#0D1629] border border-slate-700 focus:border-cyan-400 text-sm text-white outline-none"
                />
                <button
                  type="button"
                  onClick={() => setNickname('')}
                  title="Reset to species name"
                  className="p-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="text-[11px] font-black uppercase tracking-wider text-slate-300 block">
                Protection &amp; Status
              </span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setIsFavorite((v) => !v)}
                  className={`px-3 py-2 rounded-xl border text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                    isFavorite
                      ? 'bg-amber-500/20 border-amber-400/70 text-amber-200'
                      : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-white'
                  }`}
                >
                  <Star className={`w-3.5 h-3.5 ${isFavorite ? 'fill-amber-300' : ''}`} />
                  {isFavorite ? 'Favorited' : 'Favorite'}
                </button>
                <button
                  type="button"
                  onClick={() => setTradeLocked((v) => !v)}
                  className={`px-3 py-2 rounded-xl border text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                    tradeLocked
                      ? 'bg-rose-500/20 border-rose-400/70 text-rose-200'
                      : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-white'
                  }`}
                >
                  {tradeLocked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                  {tradeLocked ? 'Trade-Locked' : 'Unlocked'}
                </button>
              </div>
            </div>
          </div>

          {/* Box Tags */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-black uppercase tracking-wider text-slate-300 inline-flex items-center gap-1.5">
                <Tag className="w-3.5 h-3.5 text-cyan-300" />
                Custom Box Tags ({tags.length}/8)
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {PRESET_BOX_TAGS.map((preset) => {
                const active = tags.includes(preset);
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => toggleTag(preset)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition-colors cursor-pointer ${
                      active
                        ? 'bg-cyan-500/25 border-cyan-400 text-cyan-100'
                        : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-white'
                    }`}
                  >
                    {active ? '✓ ' : '+ '}
                    {preset}
                  </button>
                );
              })}
              {tags
                .filter((t) => !PRESET_BOX_TAGS.includes(t))
                .map((custom) => (
                  <button
                    key={custom}
                    type="button"
                    onClick={() => toggleTag(custom)}
                    className="px-2.5 py-1 rounded-full text-[11px] font-bold border bg-violet-500/25 border-violet-400 text-violet-100 cursor-pointer"
                  >
                    ✓ {custom} ×
                  </button>
                ))}
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                maxLength={20}
                value={customTag}
                onChange={(e) => setCustomTag(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddCustomTag();
                  }
                }}
                placeholder="Add custom tag (e.g., Gym Leader, Kanto Cup)..."
                className="flex-1 px-3 py-1.5 rounded-lg bg-[#0D1629] border border-slate-700 text-xs text-white outline-none focus:border-cyan-400"
              />
              <button
                type="button"
                onClick={handleAddCustomTag}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-bold text-slate-200 inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add
              </button>
            </div>
          </div>

          {/* Trainer Notes */}
          <div className="space-y-1.5">
            <label
              htmlFor="pokemon-notes-textarea"
              className="text-[11px] font-black uppercase tracking-wider text-slate-300"
            >
              Trainer Notes
            </label>
            <textarea
              id="pokemon-notes-textarea"
              rows={2}
              maxLength={180}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Add move reminders, trade notes, or battle role..."
              className="w-full px-3 py-2 rounded-xl bg-[#0D1629] border border-slate-700 focus:border-cyan-400 text-xs text-white outline-none resize-none"
            />
          </div>

          {/* Footer Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-800 pt-4">
            {/* Release Control */}
            <div>
              {!confirmRelease ? (
                <button
                  type="button"
                  disabled={pokemon.in_squad || tradeLocked || isFavorite}
                  onClick={() => setConfirmRelease(true)}
                  title={
                    pokemon.in_squad || tradeLocked || isFavorite
                      ? 'Remove from Squad, unlock, and unfavorite to release'
                      : `Release for +${releaseReward} PokéCoins`
                  }
                  className="px-3 py-2 rounded-xl bg-rose-950/50 hover:bg-rose-900/60 disabled:opacity-40 disabled:cursor-not-allowed border border-rose-500/45 text-xs font-bold text-rose-200 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Release (+{releaseReward} 🪙)
                </button>
              ) : (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleConfirmRelease}
                    className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black cursor-pointer"
                  >
                    Confirm Release (+{releaseReward} 🪙)
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmRelease(false)}
                    className="px-2.5 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={!tradeElig.eligible}
                title={tradeElig.reason}
                onClick={handleTradeShortcut}
                className="px-3.5 py-2 rounded-xl bg-violet-600/25 hover:bg-violet-600/40 disabled:opacity-45 disabled:cursor-not-allowed border border-violet-400/60 text-xs font-extrabold text-violet-100 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
                Trade on PokéExchange
              </button>
              <button
                type="button"
                onClick={handleSave}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-400 to-emerald-400 hover:from-cyan-300 hover:to-emerald-300 text-slate-950 text-xs font-black inline-flex items-center gap-1.5 shadow-[0_0_20px_rgba(34,211,238,0.28)] cursor-pointer"
              >
                <Check className="w-4 h-4" />
                Save Changes
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
