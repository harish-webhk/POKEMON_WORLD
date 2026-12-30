import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Bot,
  Check,
  ClipboardPaste,
  Copy,
  KeyRound,
  Link2,
  RefreshCw,
  Search,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import { TYPE_STYLES } from '../../data/pokemonMeta.js';
import { getTradeEvolutionPreview } from '../../exchange/pokeexchangeEngine.js';
import { normalizeTradeRoomCode } from '../../services/pokeexchangeService.js';
import PrimaryActionDock from '../ui/PrimaryActionDock.tsx';
import {
  playCapsuleSelect,
  playCodeCopy,
  playEvolutionChime,
  playSwapConfirm,
} from '../../audio/exchangeSfx.ts';
import {
  CAPSULE_BUBBLES,
  getCapsuleAccent,
  handleGlowPointerLeave,
  handleGlowPointerMove,
} from './exchangeCapsuleHelpers.js';

function extractSuffix(raw) {
  let clean = String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  if (clean.startsWith('TRADE')) clean = clean.slice(5);
  else if (clean.startsWith('LINK')) clean = clean.slice(4);
  return clean.slice(0, 4);
}

function EnergyPokeballOrb({ color = 'cyan', className = '' }) {
  const isCyan = color === 'cyan';
  const ringColor = isCyan ? '#22D3EE' : '#C084FC';
  const glow = isCyan
    ? '0 0 28px rgba(34,211,238,0.95), 0 0 54px rgba(56,189,248,0.65)'
    : '0 0 28px rgba(192,132,252,0.95), 0 0 54px rgba(217,70,239,0.65)';

  return (
    <div
      className={`w-16 h-16 rounded-full flex items-center justify-center ${className}`}
      style={{
        boxShadow: glow,
        background: isCyan
          ? 'radial-gradient(circle at 35% 30%, #ECFEFF 0%, #38BDF8 45%, #0284C7 100%)'
          : 'radial-gradient(circle at 35% 30%, #FAF5FF 0%, #C084FC 45%, #7E22CE 100%)',
        border: `2px solid ${ringColor}`,
      }}
    >
      {/* Classic Poké Ball Horizon Seam + Glowing Core Button */}
      <div className="relative w-full h-full rounded-full overflow-hidden flex items-center justify-center">
        <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-1.5 bg-slate-950/70" />
        <div className="relative z-10 w-5 h-5 rounded-full bg-white border-2 border-slate-900 shadow-[0_0_12px_#fff]" />
      </div>
    </div>
  );
}

const CONFETTI_PIECES = [
  { left: '8%', delay: '0s', dur: '2.5s', color: '#FACC15', tx: '18px' },
  { left: '16%', delay: '0.4s', dur: '2.9s', color: '#22D3EE', tx: '-20px' },
  { left: '24%', delay: '0.2s', dur: '2.4s', color: '#E879F9', tx: '24px' },
  { left: '33%', delay: '0.7s', dur: '3.1s', color: '#34D399', tx: '-14px' },
  { left: '42%', delay: '0.1s', dur: '2.6s', color: '#FDE047', tx: '12px' },
  { left: '51%', delay: '0.5s', dur: '2.8s', color: '#38BDF8', tx: '-24px' },
  { left: '60%', delay: '0.3s', dur: '2.5s', color: '#F472B6', tx: '20px' },
  { left: '69%', delay: '0.8s', dur: '3.0s', color: '#FACC15', tx: '-18px' },
  { left: '78%', delay: '0.15s', dur: '2.4s', color: '#A855F7', tx: '16px' },
  { left: '86%', delay: '0.6s', dur: '2.7s', color: '#22D3EE', tx: '-16px' },
  { left: '93%', delay: '0.25s', dur: '2.9s', color: '#FDE047', tx: '14px' },
];

function HolographicPod({ pokemon, accent = 'cyan', isReady, emptyLabel, animPhase = null }) {
  const isCyan = accent === 'cyan';
  const evoPreview = pokemon ? getTradeEvolutionPreview(pokemon) : null;
  const capsuleAccent = pokemon
    ? getCapsuleAccent(pokemon, evoPreview)
    : isCyan
      ? { hex: '#14b8a6', rgb: '20, 184, 166' }
      : { hex: '#8b5cf6', rgb: '139, 92, 246' };
  const primaryHex = capsuleAccent.hex || (isCyan ? '#22D3EE' : '#A855F7');
  const secondaryHex = isCyan ? '#38BDF8' : '#D946EF';

  const isDematerializing = animPhase === 'dematerialize';
  const isBeaming = animPhase === 'beam';
  const isMaterializing = animPhase === 'materialize';
  const isCelebrating = animPhase === 'celebrate';

  return (
    <div className="relative flex flex-col items-center justify-center min-w-[175px] sm:min-w-[205px] py-2">
      {/* Ambient Radial Aura */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute top-2 w-40 h-40 rounded-full blur-2xl transition-opacity duration-300 ${
          isDematerializing || isMaterializing ? 'opacity-80 scale-125' : 'opacity-35'
        }`}
        style={{
          background: `radial-gradient(circle, ${primaryHex} 0%, ${secondaryHex}55 45%, transparent 72%)`,
        }}
      />

      {/* Swirling Energy Vortex Pillar during Dematerialize / Materialize */}
      {(isDematerializing || isMaterializing) && (
        <div
          aria-hidden="true"
          className="trade-anim-vortex pointer-events-none absolute inset-x-4 top-0 bottom-8 rounded-full border-2 border-dashed z-20"
          style={{
            borderColor: primaryHex,
            background: `linear-gradient(180deg, transparent 0%, ${primaryHex}55 45%, ${secondaryHex}99 100%)`,
            boxShadow: `0 0 38px ${primaryHex}88`,
          }}
        />
      )}

      {/* Layered Translucent Glass-Capsule Cylinder with Metallic Caps, Specular Streak & Micro-Bubbles */}
      <div
        className="pl-glass-capsule relative z-10 w-36 h-40 flex items-center justify-center"
        style={{ '--capsule-rgb': capsuleAccent.rgb }}
      >
        <div className="pl-glass-capsule-cap-top" aria-hidden="true" />
        <div className="pl-glass-capsule-cap-bottom" aria-hidden="true" />
        <div className="pl-glass-capsule-specular" aria-hidden="true" />
        <div className="pl-glass-capsule-caustic" aria-hidden="true" />
        {evoPreview && !isCelebrating && <div className="pl-capsule-evo-sparks" aria-hidden="true" />}
        {CAPSULE_BUBBLES.map((b, idx) => (
          <span
            key={idx}
            aria-hidden="true"
            className="pl-capsule-bubble"
            style={{
              left: b.left,
              width: `${b.size}px`,
              height: `${b.size}px`,
              animationDelay: b.delay,
              animationDuration: b.dur,
            }}
          />
        ))}

        {/* Pokémon Sprite / Energy Orb / Empty Hologram */}
        <div className="relative z-10 h-32 w-32 flex items-center justify-center">
          {isBeaming ? (
            <div className="w-10 h-10 rounded-full blur-md opacity-70 animate-pulse" style={{ backgroundColor: primaryHex }} />
          ) : pokemon ? (
            <img
              src={pokemon.artwork_url}
              alt={pokemon.display_name}
              className={`w-28 h-28 sm:w-32 sm:h-32 object-contain drop-shadow-[0_12px_20px_rgba(0,0,0,0.75)] ${
                isDematerializing
                  ? 'trade-anim-dematerialize'
                  : isMaterializing
                    ? 'trade-anim-rematerialize'
                    : 'pokeexchange-float'
              }`}
            />
          ) : (
            <div className="flex flex-col items-center justify-center gap-1.5 text-center px-3">
              <Sparkles
                className="w-9 h-9 opacity-60 animate-pulse"
                style={{ color: primaryHex }}
              />
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                {emptyLabel}
              </span>
            </div>
          )}

          {/* Glowing Energy Poké Ball forming at peak of Dematerialize */}
          {isDematerializing && (
            <div className="absolute inset-0 flex items-center justify-center">
              <EnergyPokeballOrb
                color={isCyan ? 'cyan' : 'purple'}
                className="scale-90 animate-pulse"
              />
            </div>
          )}
        </div>
      </div>

      {/* Concentric 3D Holographic Pedestal Rings */}
      <div
        aria-hidden="true"
        className="relative -mt-3 w-44 h-12 flex items-center justify-center pointer-events-none"
      >
        <div
          className="absolute inset-0 rounded-[50%] border-2 opacity-85"
          style={{
            borderColor: primaryHex,
            background: `radial-gradient(ellipse at center, ${primaryHex}55 0%, ${secondaryHex}22 55%, transparent 78%)`,
            boxShadow: `0 0 28px ${primaryHex}66, inset 0 0 14px ${primaryHex}55`,
          }}
        />
        <div
          className="absolute inset-x-4 inset-y-2 rounded-[50%] border opacity-80"
          style={{
            borderColor: '#FFFFFF88',
            background: `radial-gradient(ellipse at center, ${primaryHex}88 0%, transparent 72%)`,
          }}
        />
        <div
          className="absolute inset-x-10 inset-y-3.5 rounded-[50%] opacity-90"
          style={{ backgroundColor: `${primaryHex}AA` }}
        />
      </div>

      {/* Pedestal READY / TRADED Pill */}
      <div className="relative z-10 -mt-2">
        {isCelebrating ? (
          <span className="inline-flex items-center gap-1 px-3 py-0.5 rounded-full bg-amber-400/20 border border-amber-300/75 text-[10px] font-black uppercase tracking-wider text-amber-200 shadow-[0_0_16px_rgba(251,191,36,0.4)]">
            <Sparkles className="w-3 h-3" /> RECEIVED
          </span>
        ) : isReady ? (
          <span className="inline-flex items-center gap-1 px-3 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/70 text-[10px] font-black uppercase tracking-wider text-emerald-200 shadow-[0_0_16px_rgba(16,185,129,0.35)]">
            READY <Check className="w-3 h-3" />
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 px-3 py-0.5 rounded-full bg-slate-900/90 border border-slate-700 text-[10px] font-bold uppercase tracking-wider text-slate-400">
            {pokemon ? 'STANDBY' : 'AWAITING'}
          </span>
        )}
      </div>
    </div>
  );
}

export default function DirectLinkTradeTab({
  room,
  myRoomRole,
  trainerName,
  tradeablePokemon,
  myDirectOffer,
  partnerDirectOffer,
  joinCodeInput,
  setJoinCodeInput,
  joinError = null,
  copiedCode,
  setCopiedCode,
  busyAction,
  linkTradeAnim = null,
  onDismissTradeAnim,
  onHostRoom,
  onJoinRoom,
  onInvitePracticePartner,
  onSelectOffer,
  onToggleReady,
  onConfirmTrade,
  onCancelRoom,
  showToast,
}) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerSearch, setPickerSearch] = useState('');
  const [timeoutSec, setTimeoutSec] = useState(120);
  const suffixInputRef = useRef(null);

  // Trigger synchronized Web Audio cues (respecting global SFX toggle) on phase transitions
  useEffect(() => {
    if (!linkTradeAnim?.phase) return;
    if (linkTradeAnim.phase === 'beam') {
      playSwapConfirm();
    } else if (linkTradeAnim.phase === 'celebrate') {
      if (linkTradeAnim.evolved) {
        playEvolutionChime();
      } else {
        playSwapConfirm();
      }
    }
  }, [linkTradeAnim?.phase, linkTradeAnim?.evolved]);

  // Live 120s countdown badge when hosting a room awaiting partner
  useEffect(() => {
    if (!room) {
      setTimeoutSec(120);
      return undefined;
    }
    setTimeoutSec(120);
    const id = window.setInterval(() => {
      setTimeoutSec((prev) => (prev > 1 ? prev - 1 : 120));
    }, 1000);
    return () => window.clearInterval(id);
  }, [room?.id, room?.invite_code]);

  const displayedHostCode = room?.invite_code || 'TRADE-8842';
  const codeSuffix = extractSuffix(joinCodeInput);
  const suffixChars = [0, 1, 2, 3].map((i) => codeSuffix[i] || '');
  const canonicalJoinCode = normalizeTradeRoomCode(joinCodeInput);
  const isJoinCodeValid = Boolean(canonicalJoinCode);

  const myConfirmed = room
    ? myRoomRole === 'host'
      ? Boolean(room.host_confirmed)
      : Boolean(room.guest_confirmed)
    : false;
  const partnerConfirmed = room
    ? myRoomRole === 'host'
      ? Boolean(room.guest_confirmed)
      : Boolean(room.host_confirmed)
    : false;

  // During Phase 2 (materialize) & Phase 3 (celebrate), show the swapped Pokémon on the opposite pedestals!
  const isSwappedVisual =
    linkTradeAnim &&
    (linkTradeAnim.phase === 'materialize' || linkTradeAnim.phase === 'celebrate');

  const displayLeftPokemon = linkTradeAnim
    ? isSwappedVisual
      ? linkTradeAnim.myReceived
      : linkTradeAnim.mySent
    : myDirectOffer;

  const displayRightPokemon = linkTradeAnim
    ? isSwappedVisual
      ? linkTradeAnim.mySent
      : linkTradeAnim.myReceived
    : partnerDirectOffer;

  const myEvoPreview = displayLeftPokemon ? getTradeEvolutionPreview(displayLeftPokemon) : null;
  const partnerEvoPreview = displayRightPokemon
    ? getTradeEvolutionPreview(displayRightPokemon)
    : null;
  const activeEvoAlert = !isSwappedVisual ? partnerEvoPreview || myEvoPreview : null;

  const filteredPickerPokemon = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    if (!q) return tradeablePokemon;
    return tradeablePokemon.filter((p) => {
      const hay = `${p.nickname || ''} ${p.display_name || ''} ${p.primary_type || ''} ${p.secondary_type || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [tradeablePokemon, pickerSearch]);

  const handleCopyHostCode = () => {
    if (!room?.invite_code) {
      showToast?.('Click "Generate New Trade Room Code" first to open a live room.', 'info');
      return;
    }
    playCodeCopy();
    navigator.clipboard?.writeText(room.invite_code);
    setCopiedCode(true);
    showToast?.(`Copied invite code ${room.invite_code}!`, 'success');
    window.setTimeout(() => setCopiedCode(false), 1800);
  };

  const handlePasteCode = async () => {
    try {
      const text = await navigator.clipboard?.readText();
      if (text) {
        playCodeCopy();
        const normalized = normalizeTradeRoomCode(text) || extractSuffix(text);
        setJoinCodeInput(normalized);
        showToast?.(`Pasted code ${normalized}`, 'info');
      }
    } catch {
      showToast?.('Clipboard unavailable — type the 4-character room code directly.', 'info');
      suffixInputRef.current?.focus();
    }
  };

  const handlePickPokemon = async (pokemon) => {
    playCapsuleSelect();
    if (!room) {
      await onHostRoom(pokemon);
    } else {
      await onSelectOffer(pokemon);
    }
    setPickerOpen(false);
  };

  const myT1 = displayLeftPokemon
    ? TYPE_STYLES[displayLeftPokemon.primary_type] || TYPE_STYLES.normal
    : null;
  const myT2 = displayLeftPokemon?.secondary_type
    ? TYPE_STYLES[displayLeftPokemon.secondary_type] || TYPE_STYLES.normal
    : null;
  const partnerT1 = displayRightPokemon
    ? TYPE_STYLES[displayRightPokemon.primary_type] || TYPE_STYLES.normal
    : null;
  const partnerT2 = displayRightPokemon?.secondary_type
    ? TYPE_STYLES[displayRightPokemon.secondary_type] || TYPE_STYLES.normal
    : null;

  const roomLinkTag = room?.invite_code
    ? `#LINK-${extractSuffix(room.invite_code) || room.invite_code}`
    : linkTradeAnim
      ? '#LINK-COMPLETE'
      : '#LINK-STANDBY';

  const partnerConnected = Boolean(
    room?.guest_user_id || room?.guest_id || partnerDirectOffer || linkTradeAnim
  );

  return (
    <section aria-label="Direct 1v1 Trade Room" className="space-y-4">
      {/* TOP 2-COLUMN ROOM CONTROLS */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* LEFT CARD: HOST LINK ROOM */}
        <div
          onPointerMove={handleGlowPointerMove}
          onPointerLeave={handleGlowPointerLeave}
          className="pl-exchange-glow-surface pl-lane-link relative overflow-hidden rounded-2xl border border-violet-400/30 bg-[#0d1422]/65 backdrop-blur-md p-5 sm:p-6 shadow-[0_8px_32px_rgba(0,0,0,0.45)] flex flex-col justify-between gap-4"
        >
          <svg
            aria-hidden="true"
            className="pointer-events-none absolute right-0 top-0 w-48 h-48 opacity-15 text-cyan-400"
            viewBox="0 0 200 200"
            fill="none"
          >
            <path d="M20 40H110L135 65H190" stroke="currentColor" strokeWidth="1.5" />
            <path d="M50 95H125L148 118H195" stroke="currentColor" strokeWidth="1.5" />
            <path d="M90 150H145L165 130H195" stroke="currentColor" strokeWidth="1.5" />
            <circle cx="110" cy="40" r="3" fill="currentColor" />
            <circle cx="148" cy="118" r="3" fill="currentColor" />
            <circle cx="165" cy="130" r="3" fill="currentColor" />
          </svg>

          <div className="relative z-10 flex items-start justify-between gap-2">
            <div>
              <h2 className="font-display text-sm sm:text-base font-black uppercase tracking-wider text-white">
                HOST LINK ROOM <span className="text-cyan-400">//</span> CREATE PRIVATE TRADE ROOM
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                Generate a secure 1v1 trading room code to share with a partner
              </p>
            </div>
            {room && (
              <span
                className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider border shrink-0 ${
                  room.is_local
                    ? 'bg-amber-500/15 border-amber-400/50 text-amber-200'
                    : 'bg-emerald-500/15 border-emerald-400/55 text-emerald-200'
                }`}
              >
                {room.is_local ? 'LOCAL SOLO' : 'CLOUD LIVE'}
              </span>
            )}
          </div>

          {/* Segmented Glowing Room Code Display */}
          <div className="relative z-10 flex flex-col items-center gap-2.5">
            <div className="w-full max-w-md rounded-2xl border-2 border-cyan-400/75 bg-[#081022]/95 px-5 py-3.5 shadow-[0_0_28px_rgba(34,211,238,0.18),inset_0_0_20px_rgba(168,85,247,0.12)] flex flex-col items-center gap-1.5">
              <div className="flex items-center justify-center gap-4 w-full">
                <span
                  data-testid="host-room-code"
                  className={`font-mono-num text-2xl sm:text-3xl font-black tracking-[0.14em] ${
                    room ? 'text-cyan-200 drop-shadow-[0_0_12px_rgba(34,211,238,0.55)]' : 'text-slate-400'
                  }`}
                >
                  {displayedHostCode}
                </span>
                <button
                  type="button"
                  onClick={handleCopyHostCode}
                  className="inline-flex flex-col items-center justify-center px-2.5 py-1 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-cyan-400/40 text-[9px] font-black uppercase tracking-wider text-cyan-200 transition-colors cursor-pointer"
                >
                  {copiedCode ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-cyan-300" />
                  )}
                  <span>{copiedCode ? 'COPIED' : 'COPY'}</span>
                </button>
              </div>
              <div
                className={`text-[10px] font-black uppercase tracking-[0.18em] ${
                  room
                    ? partnerConnected
                      ? 'text-cyan-300'
                      : 'text-emerald-400'
                    : 'text-slate-500'
                }`}
              >
                {room
                  ? partnerConnected
                    ? 'ROOM LIVE • PARTNER CONNECTED'
                    : 'ROOM LIVE • WAITING FOR PARTNER'
                  : 'READY TO HOST • CLICK GENERATE BELOW'}
              </div>
            </div>

            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#091224] border border-slate-700/80 text-[10px] font-mono-num font-bold uppercase tracking-wider text-slate-300">
              <Link2 className="w-3 h-3 text-cyan-400" />
              INVITE LINK STABLE • {timeoutSec}s TIMEOUT
            </span>
          </div>

          <button
            type="button"
            disabled={busyAction || Boolean(linkTradeAnim)}
            onPointerMove={handleGlowPointerMove}
            onPointerLeave={handleGlowPointerLeave}
            onClick={() => {
              playCapsuleSelect();
              onHostRoom();
            }}
            className="pl-exchange-glow-surface pl-lane-link relative z-10 w-full py-3 rounded-xl bg-gradient-to-r from-violet-500 via-indigo-500 to-purple-600 hover:brightness-110 disabled:opacity-50 text-white font-black text-xs uppercase tracking-[0.12em] inline-flex items-center justify-center gap-2 shadow-[0_0_26px_rgba(139,92,246,0.38)] transition-all cursor-pointer"
          >
            <Zap className="w-4 h-4 fill-white" />
            GENERATE NEW TRADE ROOM CODE
          </button>
        </div>

        {/* RIGHT CARD: JOIN FRIEND ROOM */}
        <form
          onPointerMove={handleGlowPointerMove}
          onPointerLeave={handleGlowPointerLeave}
          onSubmit={(e) => {
            e.preventDefault();
            playCapsuleSelect();
            onJoinRoom(canonicalJoinCode || joinCodeInput);
          }}
          className="pl-exchange-glow-surface pl-lane-link relative overflow-hidden rounded-2xl border border-violet-400/30 bg-[#0d1422]/65 backdrop-blur-md p-5 sm:p-6 shadow-[0_8px_32px_rgba(0,0,0,0.45)] flex flex-col justify-between gap-4"
        >
          <svg
            aria-hidden="true"
            className="pointer-events-none absolute left-0 bottom-0 w-48 h-48 opacity-15 text-violet-400"
            viewBox="0 0 200 200"
            fill="none"
          >
            <path d="M10 155H80L105 130H170" stroke="currentColor" strokeWidth="1.5" />
            <path d="M25 115H95L120 90H185" stroke="currentColor" strokeWidth="1.5" />
            <circle cx="105" cy="130" r="3" fill="currentColor" />
            <circle cx="120" cy="90" r="3" fill="currentColor" />
          </svg>

          <div className="relative z-10">
            <h2 className="font-display text-sm sm:text-base font-black uppercase tracking-wider text-white">
              JOIN FRIEND ROOM <span className="text-violet-400">//</span> ENTER INVITATION CODE
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Enter a friend&apos;s <span className="font-mono-num text-slate-200 font-bold">TRADE-XXXX</span> room code (or just the 4 characters) to connect directly
            </p>
          </div>

          {/* Segmented Character Code Input with Reliable Direct Overlay Input */}
          <div className="relative z-10 flex flex-col items-center gap-2.5">
            <div className="relative w-full max-w-md rounded-2xl border-2 border-violet-400/65 focus-within:border-cyan-400 bg-[#091124]/95 px-3 py-3 shadow-[0_0_26px_rgba(168,85,247,0.16)] flex items-center justify-between gap-1.5">
              <div className="relative flex items-center gap-1 sm:gap-1.5 flex-1 justify-center">
                {/* Full-coverage transparent input so clicking, typing, or pasting ALWAYS works */}
                <input
                  ref={suffixInputRef}
                  type="text"
                  autoComplete="off"
                  spellCheck={false}
                  aria-label="Enter friend invitation code"
                  value={joinCodeInput}
                  onChange={(e) => {
                    playCapsuleSelect();
                    setJoinCodeInput(e.target.value.toUpperCase());
                  }}
                  placeholder="TRADE-9KVY"
                  maxLength={14}
                  className="absolute inset-0 z-10 w-full h-full opacity-0 cursor-text"
                />

                {['T', 'R', 'A', 'D', 'E'].map((ch, idx) => (
                  <span
                    key={idx}
                    className="w-7 h-9 sm:w-8 sm:h-10 rounded-lg bg-slate-900/95 border border-slate-700/90 flex items-center justify-center font-mono-num text-sm sm:text-base font-black text-slate-300"
                  >
                    {ch}
                  </span>
                ))}
                <span className="font-mono-num text-base font-black text-violet-400 px-0.5">-</span>
                {suffixChars.map((ch, idx) => (
                  <span
                    key={idx}
                    className={`w-7 h-9 sm:w-8 sm:h-10 rounded-lg border flex items-center justify-center font-mono-num text-sm sm:text-base font-black transition-all ${
                      ch
                        ? 'bg-violet-500/20 border-cyan-400 text-white shadow-[0_0_12px_rgba(34,211,238,0.28)]'
                        : 'bg-slate-950/95 border-slate-700/90 text-slate-600'
                    }`}
                  >
                    {ch || '•'}
                  </span>
                ))}
              </div>

              <button
                type="button"
                onClick={handlePasteCode}
                className="relative z-20 inline-flex flex-col items-center justify-center px-2 py-1 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-violet-400/45 text-[9px] font-black uppercase tracking-wider text-violet-200 transition-colors shrink-0 cursor-pointer"
              >
                <ClipboardPaste className="w-3.5 h-3.5 text-violet-300" />
                <span>PASTE</span>
              </button>
            </div>

            <div className="flex items-center justify-center gap-2 text-[11px] text-center">
              {joinError ? (
                <span className="font-bold text-rose-300">{joinError}</span>
              ) : (
                <span
                  className={`font-semibold ${
                    isJoinCodeValid ? 'text-emerald-300' : 'text-slate-400'
                  }`}
                >
                  {isJoinCodeValid
                    ? `Validating ${canonicalJoinCode}... Signal Strong`
                    : 'Click the boxes above and type or paste TRADE-XXXX'}
                </span>
              )}
            </div>
          </div>

          <button
            type="submit"
            disabled={busyAction || !isJoinCodeValid || Boolean(linkTradeAnim)}
            className="relative z-10 w-full py-3 rounded-xl bg-gradient-to-r from-sky-500 via-cyan-500 to-blue-600 hover:brightness-110 disabled:opacity-45 text-white font-black text-xs uppercase tracking-[0.12em] inline-flex items-center justify-center gap-2 shadow-[0_0_24px_rgba(56,189,248,0.28)] transition-all cursor-pointer"
          >
            <KeyRound className="w-4 h-4" />
            JOIN TRADE ROOM
          </button>
        </form>
      </div>

      {/* BOTTOM FULL-WIDTH: LINK ROOM LOBBY // ACTIVE 1v1 TRADE CONSOLE */}
      <div
        data-testid="direct-link-trade-console"
        onPointerMove={handleGlowPointerMove}
        onPointerLeave={handleGlowPointerLeave}
        className="pl-exchange-glow-surface pl-lane-link relative overflow-hidden rounded-2xl border border-violet-400/30 bg-[#0d1422]/65 backdrop-blur-md p-5 sm:p-6 shadow-[0_8px_32px_rgba(0,0,0,0.45)] space-y-5"
      >
        {/* PHASE 3 CONFETTI & FIREWORKS LAYER */}
        {linkTradeAnim?.phase === 'celebrate' && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-20 overflow-hidden"
          >
            {/* Golden Corner Firework Bursts */}
            <div
              className="trade-anim-firework absolute left-[12%] top-[14%] w-36 h-36 rounded-full"
              style={{
                background:
                  'radial-gradient(circle, rgba(253,224,71,0.55) 0%, rgba(251,191,36,0.18) 45%, transparent 72%)',
              }}
            />
            <div
              className="trade-anim-firework absolute right-[12%] top-[14%] w-36 h-36 rounded-full"
              style={{
                animationDelay: '0.45s',
                background:
                  'radial-gradient(circle, rgba(56,189,248,0.5) 0%, rgba(168,85,247,0.22) 45%, transparent 72%)',
              }}
            />
            {CONFETTI_PIECES.map((c, idx) => (
              <span
                key={idx}
                className="trade-anim-confetti absolute top-0 w-2 h-3.5 rounded-sm"
                style={{
                  left: c.left,
                  backgroundColor: c.color,
                  animationDelay: c.delay,
                  '--dur': c.dur,
                  '--tx': c.tx,
                  boxShadow: `0 0 8px ${c.color}`,
                }}
              />
            ))}
          </div>
        )}

        {/* Console Header */}
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-3.5">
          <div>
            <h3 className="font-display text-sm sm:text-base font-black uppercase tracking-wider text-white">
              LINK ROOM LOBBY <span className="text-cyan-400">//</span> ACTIVE 1v1 TRADE CONSOLE
            </h3>
            <div className="text-[11px] font-mono-num text-slate-400 mt-0.5 flex flex-wrap items-center gap-2">
              <span>
                ROOM ID: <strong className="text-cyan-300">{roomLinkTag}</strong>
              </span>
              <span>•</span>
              <span>
                SYNC STATUS:{' '}
                <strong
                  className={
                    partnerConnected ? 'text-emerald-300' : room ? 'text-cyan-300' : 'text-amber-300'
                  }
                >
                  {partnerConnected ? 'CONNECTED' : room ? 'WAITING FOR PARTNER' : 'STANDBY'}
                </strong>
              </span>
              <span>•</span>
              <span>
                LATENCY: <strong className="text-slate-200">12ms</strong>
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(!room || !partnerConnected) && !linkTradeAnim && (
              <button
                type="button"
                disabled={busyAction}
                onClick={onInvitePracticePartner}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-violet-500/20 hover:bg-violet-500/30 border border-violet-400/55 text-xs font-extrabold text-violet-100 transition-colors cursor-pointer"
              >
                <Bot className="w-3.5 h-3.5 text-cyan-300" />
                Invite Practice Partner
              </button>
            )}
            {!linkTradeAnim && (
              <button
                type="button"
                onClick={() => setPickerOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/45 text-xs font-extrabold text-cyan-100 transition-colors cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                {pickerOpen ? 'Hide Box Picker' : 'Change Pokémon'}
              </button>
            )}
          </div>
        </div>

        {/* 3-ZONE DUAL HOLOGRAPHIC CONSOLE STAGE */}
        <div className="relative z-10 grid grid-cols-1 xl:grid-cols-[260px_1fr_260px] gap-4 items-center">
          {/* LEFT INFO CARD: YOUR OFFER SLOT */}
          <div className="rounded-2xl border border-cyan-400/40 bg-[#081022]/90 p-4 space-y-2.5 shadow-[inset_0_0_24px_rgba(34,211,238,0.06)]">
            <div className="text-[10px] font-black uppercase tracking-[0.16em] text-cyan-300">
              {isSwappedVisual ? 'NEWLY RECEIVED POKÉMON' : 'YOUR OFFER SLOT'}
            </div>

            {displayLeftPokemon ? (
              <>
                <div className="flex items-baseline justify-between gap-2">
                  <div className="font-display text-lg font-black text-white truncate">
                    {displayLeftPokemon.nickname || displayLeftPokemon.display_name}
                  </div>
                  <div className="font-mono-num text-sm font-black text-amber-300 shrink-0">
                    CP {Number(displayLeftPokemon.cp || 0).toLocaleString()}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[11px] font-mono-num text-slate-400">
                    Level {displayLeftPokemon.level || 20}
                  </span>
                  {myT1 && (
                    <span
                      className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase border ${myT1.bg} ${myT1.text} ${myT1.border}`}
                    >
                      {myT1.label}
                    </span>
                  )}
                  {myT2 && (
                    <span
                      className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase border ${myT2.bg} ${myT2.text} ${myT2.border}`}
                    >
                      {myT2.label}
                    </span>
                  )}
                </div>
              </>
            ) : (
              <div className="py-2 text-xs text-slate-400">
                No Pokémon placed yet. Click <strong className="text-cyan-300">Change Pokémon</strong> below.
              </div>
            )}

            <div className="text-[11px] text-slate-400 truncate">
              TRAINER: <strong className="text-white">@{trainerName}</strong> (YOU)
            </div>

            {!linkTradeAnim && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={!myDirectOffer || busyAction}
                  onClick={onToggleReady}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider border transition-all cursor-pointer disabled:opacity-45 ${
                    myConfirmed
                      ? 'bg-emerald-500/20 border-emerald-400/75 text-emerald-200'
                      : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-emerald-400/60'
                  }`}
                >
                  {myConfirmed ? 'READY ✓' : 'MARK READY'}
                </button>

                <button
                  type="button"
                  onClick={() => setPickerOpen(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10px] font-bold text-slate-200 cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3 text-cyan-300" />
                  Change Pokémon
                </button>

                <span className="inline-flex items-center px-2 py-1 rounded-lg bg-slate-950/90 border border-slate-800 text-[10px] font-semibold text-slate-400">
                  Items: None
                </span>
              </div>
            )}

            {!isSwappedVisual && myEvoPreview && (
              <div className="pokeexchange-evo-banner rounded-lg border border-amber-400/55 bg-amber-950/35 px-2.5 py-1.5 text-[10px] font-black uppercase tracking-wide text-amber-200 flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5 text-amber-300 fill-amber-300 shrink-0" />
                <span>WILL EVOLVE INTO {myEvoPreview.toDisplayName.toUpperCase()} UPON TRADE</span>
              </div>
            )}
          </div>

          {/* CENTER DUAL HOLOGRAPHIC PODS + ANIMATED NEON ENERGY STREAM + GOTCHA TRADED BANNER */}
          <div className="relative flex flex-col md:flex-row items-center justify-center gap-2 sm:gap-4 py-2 min-h-[220px]">
            <HolographicPod
              pokemon={displayLeftPokemon}
              accent="cyan"
              isReady={myConfirmed}
              emptyLabel="Pick Offer"
              animPhase={linkTradeAnim?.phase || null}
            />

            {/* PHASE 1 BEAM TRAVEL: TWIN CROSSING ENERGY ORBS & RADIANT CORE SHOCKWAVE */}
            {linkTradeAnim?.phase === 'beam' && (
              <div
                aria-hidden="true"
                data-testid="trade-beam-phase"
                className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center overflow-visible"
              >
                <EnergyPokeballOrb color="cyan" className="trade-anim-orb-right absolute" />
                <EnergyPokeballOrb color="purple" className="trade-anim-orb-left absolute" />
                <div
                  className="trade-anim-shockwave absolute w-48 h-48 rounded-full"
                  style={{
                    animationDelay: '0.62s',
                    background:
                      'radial-gradient(circle, #FFFFFF 0%, #67E8F9 28%, #C084FC 60%, transparent 78%)',
                    boxShadow: '0 0 80px rgba(34,211,238,0.9), 0 0 110px rgba(192,132,252,0.8)',
                  }}
                />
              </div>
            )}

            {/* CENTER STREAM OR CELEBRATION BANNER */}
            <div className="relative z-20 flex flex-col items-center justify-center min-w-[200px] sm:min-w-[245px] gap-2">
              {linkTradeAnim?.phase === 'celebrate' ? (
                <div
                  data-testid="gotcha-traded-banner"
                  className="trade-anim-gotcha flex flex-col items-center text-center space-y-2 py-2"
                >
                  <div
                    className="font-display text-3xl sm:text-4xl font-black uppercase tracking-wider leading-[0.95] text-transparent bg-clip-text bg-gradient-to-b from-white via-amber-200 to-amber-400"
                    style={{
                      filter:
                        'drop-shadow(0 0 18px rgba(251,191,36,0.85)) drop-shadow(0 4px 12px rgba(0,0,0,0.9))',
                    }}
                  >
                    <div>GOTCHA!</div>
                    <div>TRADED!</div>
                  </div>
                  <span className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-cyan-950/90 border border-cyan-300/75 text-[10px] font-black uppercase tracking-[0.2em] text-cyan-200 shadow-[0_0_20px_rgba(34,211,238,0.45)]">
                    TRADE COMPLETE
                  </span>
                </div>
              ) : (
                <>
                  <div className="relative w-full h-16 flex items-center justify-center">
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 240 64"
                      className={`pokeexchange-energy-stream w-full h-full ${
                        linkTradeAnim?.phase === 'beam' ? 'scale-y-125 brightness-150' : ''
                      }`}
                      fill="none"
                    >
                      <defs>
                        <linearGradient id="linkBeamGrad" x1="0" y1="0" x2="240" y2="0" gradientUnits="userSpaceOnUse">
                          <stop offset="0%" stopColor="#22D3EE" />
                          <stop offset="50%" stopColor="#818CF8" />
                          <stop offset="100%" stopColor="#D946EF" />
                        </linearGradient>
                      </defs>
                      <path
                        d="M4 32 C 42 12, 74 52, 120 32 C 166 12, 198 52, 236 32"
                        stroke="url(#linkBeamGrad)"
                        strokeWidth={linkTradeAnim?.phase === 'beam' ? '5.5' : '3.5'}
                        strokeLinecap="round"
                      />
                      <path
                        d="M4 32 C 46 48, 82 14, 120 32 C 158 50, 194 14, 236 32"
                        stroke="url(#linkBeamGrad)"
                        strokeWidth={linkTradeAnim?.phase === 'beam' ? '3.5' : '2'}
                        strokeOpacity="0.8"
                        strokeLinecap="round"
                      />
                      <line
                        x1="6"
                        y1="32"
                        x2="234"
                        y2="32"
                        stroke="url(#linkBeamGrad)"
                        strokeWidth="1.5"
                        strokeDasharray="6 6"
                        strokeOpacity="0.85"
                      />
                    </svg>

                    <div className="absolute inset-0 flex items-center justify-center">
                      <div
                        className={`w-11 h-11 rounded-full bg-[#091022]/95 border-2 border-cyan-300/80 flex items-center justify-center shadow-[0_0_24px_rgba(34,211,238,0.45)] ${
                          linkTradeAnim ? 'animate-spin' : ''
                        }`}
                      >
                        <ArrowLeftRight className="w-5 h-5 text-cyan-200" />
                      </div>
                    </div>
                  </div>

                  <div className="text-center space-y-0.5">
                    <div className="text-[10px] font-mono-num font-black uppercase tracking-[0.14em] text-slate-300">
                      {linkTradeAnim?.phase === 'dematerialize'
                        ? 'CONVERTING TO ENERGY ORBS...'
                        : linkTradeAnim?.phase === 'beam'
                          ? 'TRANSFERRING VIA LINK CHANNEL...'
                          : linkTradeAnim?.phase === 'materialize'
                            ? 'MATERIALIZING SWAPPED POKÉMON...'
                            : 'TRADE SYNC STABILITY: 99%'}
                    </div>
                    {activeEvoAlert ? (
                      <div className="text-[10px] font-black uppercase tracking-wider text-amber-300">
                        INSTANT EVOLUTION DETECTED ({activeEvoAlert.fromDisplayName || activeEvoAlert.fromName} ⇄{' '}
                        {activeEvoAlert.toDisplayName})
                      </div>
                    ) : (
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                        ENCRYPTED LINK CHANNEL ACTIVE
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>

            <HolographicPod
              pokemon={displayRightPokemon}
              accent="purple"
              isReady={partnerConfirmed}
              emptyLabel="Waiting Partner"
              animPhase={linkTradeAnim?.phase || null}
            />
          </div>

          {/* RIGHT INFO CARD: FRIEND OFFER SLOT */}
          <div className="rounded-2xl border border-violet-400/40 bg-[#0E0E24]/90 p-4 space-y-2.5 shadow-[inset_0_0_24px_rgba(168,85,247,0.08)]">
            <div className="text-[10px] font-black uppercase tracking-[0.16em] text-violet-300">
              {isSwappedVisual ? 'SENT TO PARTNER' : 'FRIEND OFFER SLOT'}
            </div>

            {displayRightPokemon ? (
              <>
                <div className="flex items-baseline justify-between gap-2">
                  <div className="font-display text-lg font-black text-white truncate">
                    {displayRightPokemon.nickname || displayRightPokemon.display_name}
                  </div>
                  <div className="font-mono-num text-sm font-black text-amber-300 shrink-0">
                    CP {Number(displayRightPokemon.cp || 0).toLocaleString()}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[11px] font-mono-num text-slate-400">
                    Level {displayRightPokemon.level || 20}
                  </span>
                  {partnerT1 && (
                    <span
                      className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase border ${partnerT1.bg} ${partnerT1.text} ${partnerT1.border}`}
                    >
                      {partnerT1.label}
                    </span>
                  )}
                  {partnerT2 && (
                    <span
                      className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase border ${partnerT2.bg} ${partnerT2.text} ${partnerT2.border}`}
                    >
                      {partnerT2.label}
                    </span>
                  )}
                </div>
              </>
            ) : (
              <div className="py-2 text-xs text-slate-400">
                Share code <strong className="font-mono-num text-violet-300">{displayedHostCode}</strong> or invite a Practice Partner.
              </div>
            )}

            <div className="text-[11px] text-slate-400 truncate">
              PARTNER:{' '}
              <strong className="text-violet-200">
                {linkTradeAnim?.partnerName || room?.guest_display_name || 'Awaiting Trainer'}
              </strong>{' '}
              ({partnerConnected ? 'CONNECTED' : 'WAITING'})
            </div>

            {!linkTradeAnim && (
              <div className="flex items-center gap-2 pt-0.5">
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider border ${
                    partnerConfirmed
                      ? 'bg-emerald-500/20 border-emerald-400/75 text-emerald-200'
                      : 'bg-slate-900 border-slate-700 text-slate-400'
                  }`}
                >
                  {partnerConfirmed ? 'READY ✓' : 'NOT READY'}
                </span>
              </div>
            )}

            {!isSwappedVisual && partnerEvoPreview && (
              <div className="pokeexchange-evo-banner rounded-lg border border-amber-400/60 bg-gradient-to-r from-amber-950/50 via-violet-950/60 to-amber-950/40 px-2.5 py-1.5 text-[10px] font-black uppercase tracking-wide text-amber-200 flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5 text-amber-300 fill-amber-300 shrink-0" />
                <span>WILL EVOLVE INTO {partnerEvoPreview.toDisplayName.toUpperCase()} UPON TRADE</span>
              </div>
            )}
          </div>
        </div>

        {/* BOTTOM CENTERED ACTION BUTTONS */}
        <div className="relative z-20 flex flex-wrap items-center justify-center gap-3 pt-1">
          {linkTradeAnim?.phase === 'celebrate' ? (
            <button
              type="button"
              onClick={onDismissTradeAnim}
              className="px-8 py-3 rounded-xl bg-gradient-to-r from-amber-400 via-cyan-400 to-fuchsia-500 hover:brightness-110 text-slate-950 font-black text-xs sm:text-sm uppercase tracking-[0.14em] inline-flex items-center gap-2 shadow-[0_0_32px_rgba(251,191,36,0.4)] transition-all cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              {linkTradeAnim.evolved ? 'CONTINUE TO EVOLUTION!' : 'COLLECT POKÉMON & CONTINUE'}
            </button>
          ) : (
            <>
              <button
                type="button"
                disabled={busyAction || Boolean(linkTradeAnim) || !myDirectOffer || !partnerDirectOffer}
                onPointerMove={handleGlowPointerMove}
                onPointerLeave={handleGlowPointerLeave}
                onClick={() => {
                  playSwapConfirm();
                  onConfirmTrade();
                }}
                className="pl-exchange-glow-surface pl-lane-link px-7 py-2.5 rounded-xl bg-gradient-to-r from-cyan-400 via-sky-400 to-fuchsia-500 hover:brightness-110 disabled:opacity-40 text-slate-950 font-black text-xs uppercase tracking-[0.12em] inline-flex items-center gap-2 shadow-[0_0_28px_rgba(34,211,238,0.32)] transition-all cursor-pointer"
              >
                <Check className="w-4 h-4 stroke-[2.8]" />
                CONFIRM &amp; LOCK TRADE
              </button>

              <button
                type="button"
                disabled={Boolean(linkTradeAnim) || (!room && !myDirectOffer)}
                onClick={onCancelRoom}
                className="px-6 py-2.5 rounded-xl bg-rose-950/55 hover:bg-rose-900/70 disabled:opacity-40 border border-rose-500/60 text-rose-200 font-black text-xs uppercase tracking-[0.12em] inline-flex items-center gap-1.5 transition-all cursor-pointer"
              >
                <X className="w-4 h-4" />
                CANCEL TRADE
              </button>
            </>
          )}
        </div>

        {/* INLINE POKÉMON SELECTOR DRAWER */}
        {!linkTradeAnim && (pickerOpen || (room && !myDirectOffer)) && (
          <div className="relative z-10 rounded-2xl border border-cyan-400/35 bg-[#070D1B]/95 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-black uppercase tracking-wider text-cyan-200">
                Select Pokémon for Your Offer Slot ({filteredPickerPokemon.length} Eligible)
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={pickerSearch}
                  onChange={(e) => setPickerSearch(e.target.value)}
                  placeholder="Search eligible Pokémon..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white placeholder-slate-500 outline-none focus:border-cyan-400"
                />
              </div>
            </div>

            {filteredPickerPokemon.length === 0 ? (
              <p className="text-xs text-slate-400 py-4 text-center">
                No unlocked PokéBox Pokémon match your search. Remove one from Squad or unlock it in My Squad first.
              </p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 xl:grid-cols-6 gap-2.5 max-h-56 overflow-y-auto pr-1">
                {filteredPickerPokemon.map((p) => {
                  const selected =
                    room &&
                    (myRoomRole === 'host'
                      ? room.host_offer_caught_id
                      : room.guest_offer_caught_id) === p.id;
                  const evo = getTradeEvolutionPreview(p);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => handlePickPokemon(p)}
                      className={`rounded-xl border p-2 text-left flex items-center gap-2 transition-all cursor-pointer ${
                        selected
                          ? 'bg-cyan-500/20 border-cyan-400 text-white shadow-[0_0_16px_rgba(34,211,238,0.25)]'
                          : 'bg-slate-950/85 border-slate-800 hover:border-cyan-400/55 text-slate-300'
                      }`}
                    >
                      <img
                        src={p.artwork_url}
                        alt={p.display_name}
                        className="w-10 h-10 object-contain shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold text-white truncate">
                          {p.nickname || p.display_name}
                        </div>
                        <div className="text-[10px] font-mono-num text-amber-300">
                          CP {Number(p.cp || 0).toLocaleString()}
                        </div>
                        {evo && (
                          <div className="text-[9px] font-bold text-violet-300 truncate">
                            ⚡ → {evo.toDisplayName}
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
      {/* BOTTOM PRIMARY ACTION DOCK FOR DIRECT 1v1 LINK TRADE */}
      {linkTradeAnim?.phase === 'celebrate' ? (
        <PrimaryActionDock
          dockTestId="exchange-direct-trade-dock"
          testId="exchange-direct-primary-cta"
          variant="amber"
          label={linkTradeAnim.evolved ? 'CONTINUE TO EVOLUTION!' : 'COLLECT POKÉMON & CONTINUE'}
          sublabel="Direct 1v1 Link Trade Complete"
          icon={<Sparkles className="w-4 h-4" />}
          onClick={() => {
            playCapsuleSelect();
            onDismissTradeAnim?.();
          }}
        />
      ) : room && myDirectOffer && partnerDirectOffer ? (
        <PrimaryActionDock
          dockTestId="exchange-direct-trade-dock"
          testId="exchange-direct-primary-cta"
          variant="violet"
          disabled={busyAction || Boolean(linkTradeAnim)}
          label="CONFIRM & LOCK TRADE"
          sublabel={`Room ${room.invite_code} • Both Offers Seated`}
          icon={<Check className="w-4 h-4" />}
          onClick={() => {
            playSwapConfirm();
            onConfirmTrade?.();
          }}
        />
      ) : (
        <PrimaryActionDock
          dockTestId="exchange-direct-trade-dock"
          testId="exchange-direct-primary-cta"
          variant="violet"
          disabled={busyAction || Boolean(linkTradeAnim)}
          label={room ? 'INVITE PRACTICE PARTNER OR SHARE CODE' : 'GENERATE NEW TRADE ROOM CODE'}
          sublabel={
            room
              ? `Active Room ${room.invite_code} • Waiting for Partner Offer`
              : 'Open an encrypted 1v1 Link Trade glass chamber'
          }
          icon={<Zap className="w-4 h-4" />}
          onClick={() => {
            playCapsuleSelect();
            if (room) {
              onInvitePracticePartner?.();
            } else {
              onHostRoom?.();
            }
          }}
        />
      )}
    </section>
  );
}
