import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Check,
  Clock,
  Crown,
  Eye,
  Flag,
  GitCompare,
  Loader2,
  Lock,
  Monitor,
  Play,
  Radio,
  RotateCcw,
  Shield,
  SkipForward,
  Sparkles,
  Swords,
  Trophy,
  User,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import AudioControls from '../AudioControls.tsx';
import BackButton from '../BackButton.jsx';
import DraftTeamBoard from '../DraftTeamBoard.jsx';
import PokemonImage from '../PokemonImage.jsx';
import PokemonTypes from '../PokemonTypes.jsx';
import BattleModeModal from './BattleModeModal.tsx';
import PokeDraftBackdrop from './PokeDraftBackdrop.jsx';
import { formatDexNumber } from '../../data/pokemonMeta.js';
import { useAudio } from '../../context/AudioContext.tsx';
import { playSound } from '../../services/soundManager.js';
import { playMatchStartOnce, playSfx } from '../../lib/audioEngine.ts';
import {
  assessPokemonForRole,
  getDefaultRolesForTeamSize,
  getRoleById,
  normalizeSelectedRoles,
  recommendPokemonRoles,
} from '../../utils/pokemonRoleRecommendations.js';

export function estimateDraftPokemonCp(entry) {
  if (!entry) return 0;
  if (Number(entry.cp) > 0) return Math.round(Number(entry.cp));
  const p = entry.pokemon || entry;
  if (Number(p?.cp) > 0) return Math.round(Number(p.cp));
  const stats = p?.pokemon_stats || p?.base_stats || {};
  const hp = Number(stats.hp ?? 75);
  const atk = Number(stats.attack ?? 80);
  const def = Number(stats.defense ?? 75);
  const spa = Number(stats.special_attack ?? 80);
  const spd = Number(stats.special_defense ?? 75);
  const spe = Number(stats.speed ?? 80);
  const rawBst = Number(p?.base_stat_total || hp + atk + def + spa + spd + spe);
  const weighted = hp + atk * 1.35 + spa * 1.3 + def * 1.05 + spd * 1.05 + spe * 1.15;
  return Math.max(450, Math.round(Math.max(rawBst * 3.8, weighted * 3.6)));
}

function getParticipantRosterSorted(participant) {
  if (!participant?.slotsMap || !(participant.slotsMap instanceof Map)) return [];
  return Array.from(participant.slotsMap.entries())
    .sort((a, b) => Number(a[0]) - Number(b[0]))
    .map(([, entry]) => entry)
    .filter(Boolean);
}

function getParticipantDisplayName(participant, fallback = 'Trainer') {
  if (!participant) return fallback;
  return (
    participant.member?.player_profiles?.display_name ||
    participant.member?.player_profiles?.username ||
    participant.member?.name ||
    participant.roleLabel ||
    fallback
  );
}

function getRoleBadgeColorClass(roleId = '') {
  const r = String(roleId).toLowerCase();
  if (r.includes('attack') || r.includes('critical')) {
    return 'bg-amber-500/20 border-amber-400/50 text-amber-200';
  }
  if (r.includes('defense') || r.includes('tank')) {
    return 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200';
  }
  if (r.includes('support') || r.includes('iq') || r.includes('type')) {
    return 'bg-purple-500/20 border-purple-400/50 text-purple-200';
  }
  return 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200';
}

function formatElapsedClock(totalSeconds) {
  const safe = Math.max(0, Math.floor(Number(totalSeconds || 0)));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

const STAT_BAR_ROWS = [
  { key: 'hp', label: 'HP', max: 200, barClass: 'from-emerald-400 to-teal-300' },
  { key: 'attack', label: 'ATK', max: 190, barClass: 'from-orange-500 to-rose-400' },
  { key: 'defense', label: 'DEF', max: 200, barClass: 'from-amber-400 to-orange-300' },
  { key: 'special_attack', label: 'SPA', max: 195, barClass: 'from-cyan-400 to-sky-300' },
  { key: 'special_defense', label: 'SPD', max: 200, barClass: 'from-amber-500 to-yellow-400' },
  { key: 'speed', label: 'SPE', max: 185, barClass: 'from-yellow-400 to-amber-300' },
];

function SquadRosterColumn({
  participant,
  side = 'left', // 'left' | 'right'
  teamSize = 6,
  activeRoles = [],
  onInspectPokemon = null,
}) {
  const isLeft = side === 'left';
  const isCpu = Boolean(participant?.member?.is_cpu || participant?.id === 'cpu');
  const displayName = getParticipantDisplayName(
    participant,
    isLeft ? 'Trainer' : isCpu ? 'PokéBot' : 'Opponent'
  );
  const slotsMap = participant?.slotsMap instanceof Map ? participant.slotsMap : new Map();
  const pickedCount = slotsMap.size;
  const roleNumbers = Array.from({ length: teamSize }, (_, idx) => idx + 1);

  return (
    <aside
      aria-label={`${displayName} Squad`}
      className={`bg-[#0d1422]/65 backdrop-blur-md border border-white/15 rounded-2xl p-4 sm:p-5 space-y-3.5 transition-all ${
        isLeft
          ? 'border-l-4 border-l-cyan-400 shadow-[0_10px_30px_rgba(34,211,238,0.15)]'
          : 'border-r-4 border-r-amber-400 shadow-[0_10px_30px_rgba(245,158,11,0.15)]'
      } ${participant?.isActiveTurn ? 'ring-1 ring-inset ring-white/25' : ''}`}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-white/10">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${
              isLeft
                ? 'bg-cyan-500/15 border-cyan-400/45 text-cyan-300'
                : 'bg-amber-500/15 border-amber-400/45 text-amber-300'
            }`}
          >
            {isCpu ? <Bot className="w-4 h-4" /> : <User className="w-4 h-4" />}
          </div>
          <div className="min-w-0">
            <h2
              className={`font-display text-sm sm:text-base font-extrabold uppercase tracking-wide truncate ${
                isLeft ? 'text-cyan-200' : 'text-amber-200'
              }`}
            >
              {displayName}
              {participant?.isSelf ? ' (YOU)' : ''}
            </h2>
            <p className="text-[11px] font-mono-num text-slate-400">
              {pickedCount} / {teamSize} Picks Complete
            </p>
          </div>
        </div>

        {participant?.isActiveTurn && (
          <span
            className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider border shrink-0 animate-pulse ${
              isLeft
                ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-200'
                : 'bg-amber-500/20 border-amber-400/60 text-amber-200'
            }`}
          >
            Active
          </span>
        )}
      </div>

      {/* Roster Slots */}
      <div className="space-y-2.5">
        {roleNumbers.map((slotNum) => {
          const entry = slotsMap.get(slotNum) || null;
          const roleId = activeRoles[slotNum - 1] || null;
          const roleDef = getRoleById(roleId);
          const roleLabel = (roleDef?.label || `Pick ${slotNum}`).toUpperCase();

          if (!entry) {
            return (
              <div
                key={slotNum}
                className="border border-dashed border-white/20 bg-[#070b14]/30 rounded-xl py-3 px-3 text-center flex items-center justify-center gap-2"
              >
                <span className="px-3 py-0.5 rounded-full bg-white/[0.04] border border-white/10 text-[11px] font-bold tracking-wider uppercase text-slate-400">
                  PICK {slotNum}
                </span>
              </div>
            );
          }

          const poke = entry.pokemon || entry;
          const pokeName = poke?.display_name || poke?.name || `Pokémon #${entry.pokemon_id}`;
          const typesLabel = [poke?.primary_type, poke?.secondary_type]
            .filter(Boolean)
            .map((t) => String(t).toUpperCase())
            .join(' / ');
          const cp = estimateDraftPokemonCp(entry);
          const badgeTone = getRoleBadgeColorClass(roleId || roleLabel);

          return (
            <button
              key={slotNum}
              type="button"
              onClick={() => poke?.id && onInspectPokemon?.(poke.id)}
              className="w-full text-left rounded-xl bg-[#070b14]/60 hover:bg-[#101a2e]/75 border border-white/12 hover:border-cyan-400/45 p-2.5 flex items-center gap-2.5 transition-all cursor-pointer group"
            >
              <div className="w-11 h-11 rounded-lg bg-[#0d1422]/80 border border-white/10 flex items-center justify-center p-1 shrink-0 overflow-hidden">
                <PokemonImage
                  officialArtworkUrl={poke?.official_artwork_url}
                  frontSpriteUrl={poke?.front_default_sprite}
                  alt={pokeName}
                  className="w-10 h-10 object-contain group-hover:scale-105 transition-transform"
                />
              </div>
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="text-xs sm:text-[13px] font-extrabold text-white truncate">
                  {pokeName}
                </div>
                <div className="text-[10px] font-mono-num text-slate-400 truncate">
                  {typesLabel || 'NORMAL'} • CP {cp.toLocaleString()}
                </div>
                <span
                  className={`inline-block mt-0.5 px-2 py-0.5 rounded-md border text-[9px] font-black uppercase tracking-wider ${badgeTone}`}
                >
                  {roleLabel} ROLE
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </aside>
  );
}

function HeroSelectionCard({
  pokemon,
  activePlayerName,
  allowPass,
  canPass,
  passesRemaining,
  actionLoading,
  actionType,
  skipStatusMessage,
  teamSize,
  roleNumbers,
  activeRoles = [],
  typeMatrix = null,
  mySlotsMap,
  recommendedRoles,
  onPlaceSlot,
  onPass,
  onOpenSquadsModal,
}) {
  // Determine default open role slot (prefer highest recommended open role)
  const openSlots = useMemo(
    () => roleNumbers.filter((slotNum) => !mySlotsMap.get(slotNum)),
    [roleNumbers, mySlotsMap]
  );

  const defaultSelectedSlot = useMemo(() => {
    for (const slotNum of openSlots) {
      const roleId = activeRoles[slotNum - 1];
      const roleDef = getRoleById(roleId);
      const roleName = roleDef?.label || `Slot ${slotNum}`;
      if (
        (roleId && recommendedRoles.includes(roleId)) ||
        recommendedRoles.includes(roleName)
      ) {
        return slotNum;
      }
    }
    return openSlots[0] ?? null;
  }, [openSlots, activeRoles, recommendedRoles]);

  const [selectedSlot, setSelectedSlot] = useState(defaultSelectedSlot);

  useEffect(() => {
    setSelectedSlot(defaultSelectedSlot);
  }, [pokemon?.id, pokemon?.species_id, defaultSelectedSlot]);

  useEffect(() => {
    if (!pokemon?.id && !pokemon?.species_id) return;
    playSfx('sfx-card-intro', { volumeScale: 0.72 });
  }, [pokemon?.id, pokemon?.species_id]);

  const effectiveSelectedSlot =
    selectedSlot && !mySlotsMap.get(selectedSlot) ? selectedSlot : defaultSelectedSlot;

  const stats = pokemon?.pokemon_stats || pokemon?.base_stats || {};
  const bst =
    Number(pokemon?.base_stat_total) ||
    STAT_BAR_ROWS.reduce((sum, row) => sum + Number(stats[row.key] || 0), 0);
  const remainingRoleCount = openSlots.length;

  const handleConfirmSelected = () => {
    if (!effectiveSelectedSlot || actionLoading) return;
    playSfx('sfx-role-lock', { forceGesture: true });
    onPlaceSlot?.(effectiveSelectedSlot);
  };

  return (
    <section
      aria-label="Active Pokémon Selection and Role Choice"
      className="bg-[#0a1222]/85 backdrop-blur-2xl border-2 border-cyan-400/50 rounded-2xl p-5 sm:p-6 shadow-[0_0_50px_rgba(34,211,238,0.28)] flex flex-col items-center relative overflow-hidden"
    >
      {/* Subtle Ambient Corner Glows */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-80 h-44 rounded-full bg-cyan-400/15 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-24 left-1/2 -translate-x-1/2 w-72 h-36 rounded-full bg-amber-400/12 blur-3xl"
      />

      {/* Top Row: Active Selection Pill + View Squads Button */}
      <div className="relative z-10 w-full flex flex-wrap items-center justify-between gap-2 mb-3">
        <span className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-gradient-to-r from-cyan-500/20 via-amber-400/15 to-cyan-500/20 border border-amber-400/45 text-[11px] font-black uppercase tracking-wider text-amber-200 shadow-[0_0_16px_rgba(245,158,11,0.18)]">
          <Zap className="w-3.5 h-3.5 text-amber-300" />
          ACTIVE SELECTION • CHOOSE ROLE
          <Zap className="w-3.5 h-3.5 text-amber-300" />
        </span>

        <button
          type="button"
          onClick={onOpenSquadsModal}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#0d1422]/75 hover:bg-white/10 border border-white/15 hover:border-cyan-400/50 text-[11px] font-bold text-slate-200 transition-colors cursor-pointer"
        >
          <Eye className="w-3.5 h-3.5 text-cyan-300" />
          <span>View Squads</span>
        </button>
      </div>

      {skipStatusMessage && (
        <div
          role="status"
          className="relative z-10 w-full mb-3 rounded-xl bg-sky-500/15 border border-sky-400/40 px-3 py-1.5 text-[11px] font-semibold text-sky-200 text-center"
        >
          {skipStatusMessage}
        </div>
      )}

      {/* Holographic Revolving Summon Ring + Dynamic Pokémon Artwork */}
      <div className="relative z-10 w-full flex flex-col items-center text-center pt-1 pb-3">
        <div className="relative w-full flex items-center justify-center py-2">
          {/* Holographic soundwave / energy horizon lines */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-4 top-1/2 -translate-y-1/2 h-14 opacity-45"
            style={{
              backgroundImage:
                'radial-gradient(ellipse at center, rgba(34,211,238,0.28) 0%, rgba(251,191,36,0.12) 45%, transparent 72%)',
            }}
          />
          <div className="relative w-32 h-32 sm:w-36 sm:h-36 flex items-center justify-center">
            {/* Outer revolving cyan ring */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-full border-2 border-dashed border-cyan-400/60 animate-[spin_18s_linear_infinite] shadow-[0_0_28px_rgba(34,211,238,0.35)]"
            />
            {/* Inner counter-revolving gold ring */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-2.5 rounded-full border border-amber-400/65 animate-[spin_12s_linear_infinite_reverse] shadow-[inset_0_0_20px_rgba(251,191,36,0.22)]"
            />
            {/* Floating sparkles */}
            <Sparkles
              aria-hidden="true"
              className="pointer-events-none absolute -top-1 right-2 w-4 h-4 text-amber-300 animate-pulse"
            />
            <Sparkles
              aria-hidden="true"
              className="pointer-events-none absolute bottom-1 -left-1 w-3.5 h-3.5 text-cyan-300 animate-pulse"
            />
            <div className="relative z-10 w-24 h-24 sm:w-28 sm:h-28 rounded-full bg-[#070b14]/75 border border-white/15 flex items-center justify-center p-2 overflow-hidden">
              <PokemonImage
                officialArtworkUrl={pokemon.official_artwork_url}
                frontSpriteUrl={pokemon.front_default_sprite}
                alt={pokemon.display_name}
                className="w-20 h-20 sm:w-24 sm:h-24 object-contain drop-shadow-[0_10px_22px_rgba(34,211,238,0.45)]"
                eager
              />
            </div>
          </div>
        </div>

        <h2 className="font-display text-2xl sm:text-3xl font-black uppercase tracking-wider text-white drop-shadow-[0_2px_12px_rgba(0,0,0,0.75)] mt-1">
          {pokemon.display_name}
        </h2>
        <div className="text-xs font-mono-num text-slate-300 mt-0.5">
          {formatDexNumber(pokemon.species_id)} • BASE STAT TOTAL{' '}
          <strong className="text-amber-300">{bst}</strong>
        </div>

        <PokemonTypes
          primaryType={pokemon.primary_type}
          secondaryType={pokemon.secondary_type}
          className="mt-2.5 justify-center"
        />

        {/* Trait Badges */}
        <div className="flex flex-wrap justify-center gap-1.5 mt-2.5">
          {(pokemon.pokemon_species?.is_legendary || pokemon.is_legendary) && (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/45 text-amber-200 text-[10px] font-bold">
              <Crown className="w-2.5 h-2.5" /> Legendary
            </span>
          )}
          {(pokemon.pokemon_species?.is_mythical || pokemon.is_mythical) && (
            <span className="px-2.5 py-0.5 rounded-full bg-pink-500/20 border border-pink-400/45 text-pink-200 text-[10px] font-bold">
              Mythical
            </span>
          )}
          {(pokemon.pokemon_abilities || []).slice(0, 2).map((ab, idx) => (
            <span
              key={`${ab.slot || idx}-${idx}`}
              className="px-2.5 py-0.5 rounded-full bg-[#070b14]/65 border border-white/12 text-slate-200 text-[10px] font-semibold"
            >
              {ab.abilities?.display_name || ab.display_name}
            </span>
          ))}
          {pokemon.pokemon_species?.generation_name && (
            <span className="px-2.5 py-0.5 rounded-full bg-[#070b14]/65 border border-cyan-400/25 text-cyan-200 text-[10px] font-semibold">
              {pokemon.pokemon_species.generation_name}
            </span>
          )}
        </div>
      </div>

      {/* 2x3 Compact Horizontal Stat Bars Grid */}
      <div className="relative z-10 w-full rounded-xl bg-[#070b14]/60 border border-white/10 px-4 py-3 grid grid-cols-2 gap-x-5 gap-y-2 mb-4">
        {STAT_BAR_ROWS.map((row) => {
          const val = Number(stats[row.key] ?? 0);
          const pct = Math.max(8, Math.min(100, Math.round((val / row.max) * 100)));
          return (
            <div key={row.key} className="flex items-center gap-2.5">
              <span className="text-[11px] font-bold uppercase text-slate-300 w-7 shrink-0">
                {row.label}
              </span>
              <div className="flex-1 h-2 rounded-full bg-white/10 overflow-hidden">
                <div
                  className={`h-full rounded-full bg-gradient-to-r ${row.barClass} transition-all duration-300`}
                  style={{ width: `${pct}%` }}
                />
              </div>
              <span className="font-mono-num text-xs font-extrabold text-white w-7 text-right shrink-0">
                {val}
              </span>
            </div>
          );
        })}
      </div>

      {/* Battle-Mechanic Role Selection Grid */}
      <div className="relative z-10 w-full space-y-2.5">
        <div className="flex items-center justify-between gap-2 text-[11px] font-black uppercase tracking-wider">
          <span className="text-slate-300">
            SELECT BATTLE-MECHANIC ROLE
            <span className="sr-only"> — PICK A ROLE for {activePlayerName}</span>
          </span>
          <span className="font-mono-num text-amber-300 drop-shadow-[0_0_10px_rgba(251,191,36,0.35)]">
            {remainingRoleCount} {remainingRoleCount === 1 ? 'ROLE' : 'ROLES'} REMAINING
          </span>
        </div>

        <div className={`grid gap-2.5 ${teamSize <= 4 ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-3'}`}>
          {roleNumbers.map((slotNum) => {
            const roleId = activeRoles[slotNum - 1] || null;
            const roleDef = getRoleById(roleId);
            const roleName = roleDef?.label || `Slot ${slotNum}`;
            const existingEntry = mySlotsMap.get(slotNum) || null;
            const isRecommended =
              (roleId && recommendedRoles.includes(roleId)) ||
              recommendedRoles.includes(roleName);
            const isSelected = effectiveSelectedSlot === slotNum;
            const assessment = roleId
              ? assessPokemonForRole(pokemon, roleId, { typeMatrix })
              : null;

            if (existingEntry) {
              return (
                <button
                  key={slotNum}
                  type="button"
                  disabled
                  title={`${roleName} already filled by ${existingEntry.pokemon?.display_name || 'Pokémon'}`}
                  className="opacity-45 bg-[#070b14]/70 border border-white/10 rounded-xl p-2.5 text-slate-500 text-xs font-semibold line-through cursor-not-allowed flex flex-col items-center justify-center gap-0.5"
                >
                  <span className="truncate max-w-full">{roleName}</span>
                  <span className="text-[10px] font-mono-num no-underline text-slate-500 truncate max-w-full">
                    {existingEntry.pokemon?.display_name || 'Filled'}
                  </span>
                </button>
              );
            }

            return (
              <button
                key={slotNum}
                type="button"
                disabled={actionLoading}
                onClick={() => {
                  playSfx('sfx-char-pick', { forceGesture: true });
                  setSelectedSlot(slotNum);
                }}
                onDoubleClick={() => onPlaceSlot?.(slotNum)}
                title={
                  assessment
                    ? `Confirm Placement in Slot ${slotNum} (${roleName}) — ${assessment.displayMetric} (${assessment.basisLabel})`
                    : `Confirm Placement in Slot ${slotNum} (${roleName})`
                }
                aria-label={`Confirm Placement in Slot ${slotNum}: ${roleName}`}
                aria-pressed={isSelected}
                className={`rounded-xl p-2.5 sm:p-3 flex flex-col items-center justify-center gap-0.5 text-xs transition-all cursor-pointer disabled:opacity-45 ${
                  isSelected
                    ? 'bg-gradient-to-b from-amber-500/20 to-amber-500/10 border-2 border-amber-400 shadow-[0_0_20px_rgba(245,158,11,0.3)] text-amber-200 font-black'
                    : isRecommended
                      ? 'bg-cyan-500/10 border border-cyan-400/45 hover:border-amber-400/70 text-cyan-200 font-extrabold shadow-[0_0_14px_rgba(34,211,238,0.12)]'
                      : 'bg-[#070b14]/65 border border-white/12 hover:border-white/30 text-slate-300 hover:text-white font-bold'
                }`}
              >
                <span className="flex items-center justify-center gap-1 max-w-full truncate uppercase tracking-wide">
                  {isSelected && <Check className="w-3.5 h-3.5 text-amber-300 shrink-0" />}
                  <span className="truncate">{roleName}</span>
                  {!isSelected && isRecommended && (
                    <span aria-hidden="true" className="text-amber-300 text-[11px] shrink-0">
                      ★
                    </span>
                  )}
                </span>
                {assessment && (
                  <span className="text-[10px] font-mono-num opacity-85 truncate max-w-full">
                    {assessment.displayMetric}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Primary CTA & Secondary Skip Button */}
      <div className="relative z-10 w-full mt-4 space-y-2">
        <button
          type="button"
          data-testid="confirm-role-draft-btn"
          disabled={!effectiveSelectedSlot || actionLoading}
          onClick={handleConfirmSelected}
          className="w-full min-h-[48px] px-4 rounded-xl bg-gradient-to-r from-cyan-400 via-sky-300 to-amber-300 hover:brightness-110 disabled:opacity-45 text-slate-950 font-display font-black text-xs sm:text-sm uppercase tracking-wider shadow-[0_0_24px_rgba(34,211,238,0.4)] inline-flex items-center justify-center gap-2 transition-all cursor-pointer"
        >
          {actionLoading && actionType !== 'skip' ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Zap className="w-4 h-4 fill-slate-950" />
          )}
          <span>
            CONFIRM ROLE &amp; DRAFT {String(pokemon.display_name || 'POKÉMON').toUpperCase()} ►
          </span>
        </button>

        {allowPass && (
          <div className="space-y-1">
            <button
              type="button"
              disabled={!canPass || actionLoading}
              onClick={onPass}
              className="w-full min-h-[44px] px-4 rounded-xl bg-[#070b14]/80 border border-amber-400/40 hover:bg-amber-400/10 disabled:opacity-40 disabled:cursor-not-allowed text-amber-300 font-bold text-xs tracking-wider uppercase inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <SkipForward className="w-3.5 h-3.5" />
              <span>
                {actionLoading && actionType === 'skip'
                  ? 'Skipping & drawing...'
                  : `PASS · Skip & Reroll (${passesRemaining} LEFT)`}
              </span>
            </button>

            {!canPass && (
              <p className="text-[11px] text-amber-300/90 text-center">
                No skips remaining — place this Pokémon in an empty role slot to complete your turn.
              </p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

export default function DraftArenaView({
  mode = 'online', // 'online' | 'local'
  matchId = null,
  participants = [],
  draftSession = null,
  teamSize = 6,
  selectedRoles = [],
  typeMatrix = null,
  activePlayerName = 'Player 1',
  isMyTurn = false,
  isCpuTurn = false,
  cpuDisplayName = 'PokéBot',
  waitingTurnLabel = null,
  mySlotsMap = new Map(),
  privatePokemon = null,
  canPass = false,
  passesRemaining = 0,
  passed = [],
  remainingSeconds = 0,
  realtimeStatus = 'SUBSCRIBED',
  actionLoading = false,
  actionType = null,
  skipStatusMessage = null,
  error = null,
  clearError,
  canStartBattle = false,
  onPlaceSlot,
  onPassPokemon,
  onStartBattleMode,
  onOpenTeamCompare = null,
  onOpenTeamAnalytics = null,
  onInspectPokemon = null,
  onBack = null,
  onExit,
  onGiveUp = null,
  forfeitResult = null,
  onReturnToLobby = null,
  onViewMatchDetails = null,
  localProgress = null,
  onRestartDraft = null,
  initialWatchModalOpen = false,
}) {
  const ds = draftSession;
  const isLocal = mode === 'local';
  const { isMuted, toggleMute } = useAudio();

  const [squadsModalOpen, setSquadsModalOpen] = useState(false);
  const [watchModalOpen, setWatchModalOpen] = useState(() => Boolean(initialWatchModalOpen));
  useEffect(() => {
    if (initialWatchModalOpen) {
      setWatchModalOpen(true);
    }
  }, [initialWatchModalOpen]);

  const [launchingWatchMode, setLaunchingWatchMode] = useState(null);
  const [confirmRestartOpen, setConfirmRestartOpen] = useState(false);
  const [confirmGiveUpOpen, setConfirmGiveUpOpen] = useState(false);
  const [forfeitSubmitting, setForfeitSubmitting] = useState(false);
  const [giveUpError, setGiveUpError] = useState(null);

  // Elapsed match duration clock for top-right tournament badge
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  useEffect(() => {
    if (ds?.status !== 'active') return undefined;
    const t = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(t);
  }, [ds?.status]);

  const autoOpenedWatchRef = useRef(false);

  useEffect(() => {
    if (!confirmGiveUpOpen) return undefined;
    const handleKeyDown = (ev) => {
      if (ev.key === 'Escape' && !forfeitSubmitting) {
        setConfirmGiveUpOpen(false);
        setGiveUpError(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [confirmGiveUpOpen, forfeitSubmitting]);

  useEffect(() => {
    if (!watchModalOpen) return undefined;
    const onKeyDown = (ev) => {
      if (ev.key === 'Escape' && !launchingWatchMode) {
        setWatchModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [watchModalOpen, launchingWatchMode]);

  const handleConfirmGiveUp = async () => {
    if (forfeitSubmitting || typeof onGiveUp !== 'function') return;
    setForfeitSubmitting(true);
    setGiveUpError(null);
    try {
      await onGiveUp();
      setConfirmGiveUpOpen(false);
    } catch (err) {
      setGiveUpError(err?.message || 'Unable to forfeit match right now. Please try again.');
    } finally {
      setForfeitSubmitting(false);
    }
  };

  const prevTurnSoundRef = useRef(null);
  const prevStatusSoundRef = useRef(null);

  // Play dreamy Cmaj9 match-start arpeggio once when live drafting officially begins (StrictMode/Realtime-safe)
  useEffect(() => {
    const sessionKey = ds?.id || matchId;
    if (!sessionKey || ds?.status === 'completed') return;
    playMatchStartOnce(`draft:${sessionKey}`);
  }, [ds?.id, ds?.status, matchId]);

  useEffect(() => {
    if (ds?.status === 'completed' && prevStatusSoundRef.current !== 'completed') {
      prevStatusSoundRef.current = 'completed';
      playSound('draftComplete');
      if (
        !autoOpenedWatchRef.current &&
        canStartBattle &&
        !forfeitResult &&
        ds?.completion_reason !== 'forfeit'
      ) {
        autoOpenedWatchRef.current = true;
        setWatchModalOpen(true);
      }
    } else if (ds?.status !== 'completed') {
      autoOpenedWatchRef.current = false;
      if (ds?.current_turn_number && prevTurnSoundRef.current !== ds.current_turn_number) {
        if (prevTurnSoundRef.current !== null) {
          playSound('turnChange');
        }
        prevTurnSoundRef.current = ds.current_turn_number;
      }
    }
  }, [ds?.current_turn_number, ds?.status, ds?.completion_reason, canStartBattle, forfeitResult]);

  const activeRoles = useMemo(() => {
    const raw =
      Array.isArray(selectedRoles) && selectedRoles.length > 0
        ? selectedRoles
        : ds?.selected_roles;
    return Array.isArray(raw) && raw.length > 0
      ? normalizeSelectedRoles(raw, teamSize)
      : getDefaultRolesForTeamSize(teamSize);
  }, [selectedRoles, ds?.selected_roles, teamSize]);

  const recommendedRoles = useMemo(
    () => recommendPokemonRoles(privatePokemon, activeRoles, { typeMatrix }),
    [privatePokemon, activeRoles, typeMatrix]
  );

  const handleQuickPlaceSlot = async (slotNumber) => {
    if (actionLoading) return;
    try {
      await onPlaceSlot?.(slotNumber);
    } catch {
      // Surfacing via error banner
    }
  };

  const handlePass = async () => {
    if (actionLoading) return;
    try {
      await onPassPokemon?.();
    } catch {
      // Surfacing via error banner
    }
  };

  const handleStartBattle = () => {
    if (actionLoading) return;
    setWatchModalOpen(true);
  };

  const handleChooseWatchMode = async (watchMode, opts = undefined) => {
    if (actionLoading || launchingWatchMode) return;
    setLaunchingWatchMode(watchMode);
    try {
      await onStartBattleMode?.(watchMode, opts);
      setWatchModalOpen(false);
    } catch {
      // Surfacing via error banner
    } finally {
      setLaunchingWatchMode(null);
    }
  };

  const roleNumbers = Array.from({ length: teamSize }, (_, idx) => idx + 1);
  const completedPicks = participants.reduce((sum, p) => sum + (p.slotsMap?.size || 0), 0);
  const currentRound = localProgress?.roundNumber
    ? localProgress.roundNumber
    : Math.min(teamSize, Math.floor(completedPicks / Math.max(1, participants.length)) + 1);

  const leftParticipant =
    participants.find((p) => p.isSelf) || participants[0] || null;
  const rightParticipant =
    participants.find((p) => p.id !== leftParticipant?.id) || participants[1] || null;
  const extraParticipants = participants.filter(
    (p) => p.id !== leftParticipant?.id && p.id !== rightParticipant?.id
  );

  const leftName = getParticipantDisplayName(leftParticipant, 'Player 1');
  const rightName = getParticipantDisplayName(
    rightParticipant,
    rightParticipant?.member?.is_cpu ? cpuDisplayName : 'Opponent'
  );

  const displayMatchId = String(
    matchId || ds?.room_id || ds?.id || 'LOCAL-TOURNAMENT'
  )
    .toUpperCase()
    .slice(0, 18);

  const vsSizeLabel = `${teamSize}v${teamSize}`;

  return (
    <div
      data-testid="draft-arena-turn-view"
      className="draft-arena-page min-h-dvh w-full relative isolate flex flex-col justify-between p-3 sm:p-6 overflow-x-clip bg-[#070b14] text-slate-100"
    >
      <PokeDraftBackdrop />

      <div className="relative z-20 w-full flex-1 flex flex-col">
        {/* TOP TOURNAMENT HEADER BAR */}
        <header className="w-full max-w-7xl mx-auto flex flex-col lg:flex-row items-center justify-between gap-3">
          {/* Left: Back & Give Up / Exit Glass Pills */}
          <div className="w-full lg:w-auto flex flex-wrap items-center justify-between lg:justify-start gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <BackButton
                label="Back"
                onClick={onBack || onExit}
                className="!bg-[#0d1422]/65 !backdrop-blur-md !border !border-white/15 hover:!bg-white/15 !text-white/90 !min-h-[44px] !px-4 !rounded-full"
              />
              {ds?.status === 'active' && typeof onGiveUp === 'function' ? (
                <button
                  type="button"
                  data-testid="draft-give-up-btn"
                  onClick={() => {
                    setGiveUpError(null);
                    setConfirmGiveUpOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 bg-[#0d1422]/65 backdrop-blur-md border border-white/15 hover:bg-rose-500/20 hover:border-rose-400/55 text-white/90 hover:text-rose-200 min-h-[44px] px-4 rounded-full text-xs font-bold transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5 text-rose-400" />
                  <span>Give Up</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onExit}
                  className="inline-flex items-center gap-1.5 bg-[#0d1422]/65 backdrop-blur-md border border-white/15 hover:bg-rose-500/20 hover:border-rose-400/55 text-white/90 min-h-[44px] px-4 rounded-full text-xs font-bold transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5 text-rose-400" />
                  <span>Exit</span>
                </button>
              )}
              {isLocal && onRestartDraft && ds?.status === 'active' && (
                <button
                  type="button"
                  onClick={() => setConfirmRestartOpen(true)}
                  className="inline-flex items-center gap-1.5 bg-[#0d1422]/65 backdrop-blur-md border border-white/15 hover:border-amber-400/50 text-slate-200 min-h-[44px] px-3.5 rounded-full text-xs font-bold transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Restart</span>
                </button>
              )}
            </div>

            {/* Tablet Status Cluster (mobile top bar already handles audio on < md) */}
            <div className="hidden md:flex lg:hidden items-center gap-1.5">
              <AudioControls variant="compact" iconsOnly />
            </div>
          </div>

          {/* Center: High-Energy Esports Tournament Banner */}
          <div className="flex flex-col items-center text-center">
            <div className="inline-flex items-center gap-1.5 text-cyan-300 font-extrabold text-[11px] sm:text-xs tracking-wider uppercase bg-cyan-950/50 backdrop-blur-md border border-cyan-400/35 px-4 py-1 rounded-full">
              <Zap className="w-3 h-3 text-amber-300" />
              <span>
                POKÉDROPIN — ROUND {currentRound}/{teamSize}
              </span>
              <Zap className="w-3 h-3 text-amber-300" />
            </div>

            {ds?.status === 'active' ? (
              <div className="draft-turn-pill bg-gradient-to-r from-amber-500/15 via-yellow-400/20 to-amber-500/15 backdrop-blur-md border border-amber-400/60 shadow-[0_0_16px_rgba(245,158,11,0.25)] text-amber-200 font-black text-base sm:text-xl px-5 sm:px-6 py-2 rounded-xl mt-1.5 tracking-wide inline-flex items-center gap-2">
                <Zap className="w-4 h-4 text-amber-300 animate-pulse shrink-0" />
                <span className="uppercase">
                  {isMyTurn
                    ? isLocal
                      ? `${activePlayerName}'S TURN TO PICK`
                      : `YOUR TURN TO PICK • ${remainingSeconds}s`
                    : `${activePlayerName}'S TURN${!isLocal ? ` • ${remainingSeconds}s` : ''}`}
                </span>
                <Zap className="w-4 h-4 text-amber-300 animate-pulse shrink-0" />
              </div>
            ) : (
              <div className="draft-turn-pill bg-gradient-to-r from-emerald-500/20 via-cyan-400/20 to-emerald-500/20 backdrop-blur-md border border-emerald-400/60 shadow-[0_0_18px_rgba(16,185,129,0.25)] text-emerald-200 font-black text-base sm:text-xl px-6 py-2 rounded-xl mt-1.5 tracking-wide inline-flex items-center gap-2">
                <Trophy className="w-4 h-4 text-amber-300" />
                <span>DRAFT COMPLETE!</span>
              </div>
            )}

            <div className="mt-1.5 flex items-center justify-center gap-2 text-[11px] sm:text-xs font-extrabold uppercase tracking-wider text-slate-200">
              <span className="text-cyan-200 truncate max-w-[140px] sm:max-w-[200px]">
                {leftName} (P1)
              </span>
              <span className="px-2 py-0.5 rounded-md bg-amber-400/20 border border-amber-400/50 text-amber-300 font-black text-[10px] shadow-[0_0_12px_rgba(251,191,36,0.3)]">
                VS
              </span>
              <span className="text-amber-200 truncate max-w-[140px] sm:max-w-[200px]">
                {rightName}
              </span>
            </div>
          </div>

          {/* Right: Compact Tournament Status Badges (Desktop) */}
          <div className="hidden lg:flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-full bg-[#0d1422]/65 backdrop-blur-md border border-white/15 text-[11px] font-extrabold uppercase tracking-wider text-emerald-300">
              {isLocal ? (
                <>
                  <Monitor className="w-3.5 h-3.5 text-amber-300" />
                  <span className="text-amber-200">LOCAL {participants.length}P</span>
                </>
              ) : (
                <>
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  <span>{realtimeStatus === 'SUBSCRIBED' ? 'LIVE SYNCED' : 'SYNCING'}</span>
                </>
              )}
            </span>

            <span className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-full bg-[#0d1422]/65 backdrop-blur-md border border-white/15 font-mono-num text-xs font-bold text-slate-200">
              <Clock className="w-3.5 h-3.5 text-amber-300" />
              <span>{formatElapsedClock(elapsedSeconds)}</span>
            </span>

            <AudioControls variant="compact" />
          </div>
        </header>

        {/* Error Alert Banner */}
        {error && (
          <div
            role="alert"
            className="max-w-3xl w-full mx-auto mt-3 rounded-xl bg-rose-500/15 backdrop-blur-md border border-rose-500/45 p-3 flex items-center justify-between gap-3 text-xs text-rose-200"
          >
            <span className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-rose-300" />
              {error}
            </span>
            <button
              type="button"
              onClick={clearError}
              className="text-rose-200 hover:underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* THREE-COLUMN DRAFT ARENA DASHBOARD */}
        <main className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-start max-w-7xl mx-auto w-full mt-4 sm:mt-5">
          {/* A. Left Column — Trainer Squad */}
          <div className="lg:col-span-3 order-2 lg:order-1">
            {leftParticipant && (
              <SquadRosterColumn
                participant={leftParticipant}
                side="left"
                teamSize={teamSize}
                activeRoles={activeRoles}
                onInspectPokemon={onInspectPokemon}
              />
            )}
          </div>

          {/* B. Center Column — Hero Draft Showcase Card */}
          <div className="lg:col-span-6 order-1 lg:order-2 space-y-4">
            {ds?.status === 'completed' ? (
              <section className="bg-[#0a1222]/85 backdrop-blur-2xl border-2 border-emerald-400/50 rounded-2xl p-6 sm:p-8 shadow-[0_0_50px_rgba(16,185,129,0.22)] flex flex-col items-center text-center space-y-5">
                <div className="w-16 h-16 rounded-2xl bg-emerald-500/15 border border-emerald-400/50 flex items-center justify-center shadow-[0_0_24px_rgba(16,185,129,0.3)]">
                  <Trophy className="w-8 h-8 text-amber-300" />
                </div>
                <div className="space-y-1">
                  <div className="text-[11px] font-black uppercase tracking-[0.22em] text-emerald-300">
                    ALL SQUADS LOCKED IN
                  </div>
                  <h2 className="font-display text-2xl sm:text-3xl font-black text-white">
                    READY FOR CHAMPIONSHIP BATTLE
                  </h2>
                </div>

                <div className="flex flex-wrap items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#070b14]/65 border border-white/10">
                  {activeRoles.map((rId, idx) => {
                    const def = getRoleById(rId);
                    return (
                      <span
                        key={`${rId}-${idx}`}
                        className="px-2.5 py-0.5 rounded-full bg-amber-400/12 border border-amber-400/35 text-[10px] font-bold text-amber-200"
                      >
                        #{idx + 1} {def?.label || rId}
                      </span>
                    );
                  })}
                </div>

                <div className="w-full flex flex-col sm:flex-row items-center justify-center gap-3 pt-1">
                  {canStartBattle || isLocal ? (
                    <button
                      type="button"
                      disabled={actionLoading}
                      onClick={handleStartBattle}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-8 min-h-[48px] rounded-xl bg-gradient-to-r from-cyan-400 via-sky-300 to-amber-300 hover:brightness-110 text-slate-950 font-display font-black text-sm uppercase tracking-wider shadow-[0_0_28px_rgba(34,211,238,0.4)] transition-all cursor-pointer disabled:opacity-50"
                    >
                      <Play className="w-4 h-4 fill-slate-950" />
                      <span>BATTLE</span>
                    </button>
                  ) : (
                    <div className="px-5 py-3 rounded-xl bg-[#070b14]/75 border border-white/15 text-xs text-slate-200">
                      Draft complete — waiting for Host to start battle...
                    </div>
                  )}

                  {onOpenTeamCompare && (
                    <button
                      type="button"
                      onClick={onOpenTeamCompare}
                      className="inline-flex items-center gap-1.5 px-4 min-h-[44px] rounded-xl bg-[#0d1422]/75 border border-white/15 hover:border-amber-400/50 text-xs font-bold text-amber-300 cursor-pointer"
                    >
                      <GitCompare className="w-3.5 h-3.5" /> Compare Teams
                    </button>
                  )}

                  {onOpenTeamAnalytics && (
                    <button
                      type="button"
                      onClick={onOpenTeamAnalytics}
                      className="inline-flex items-center gap-1.5 px-4 min-h-[44px] rounded-xl bg-[#0d1422]/75 border border-white/15 hover:border-cyan-400/50 text-xs font-bold text-cyan-300 cursor-pointer"
                    >
                      <Shield className="w-3.5 h-3.5" /> Team Analytics
                    </button>
                  )}
                </div>
              </section>
            ) : isMyTurn && privatePokemon ? (
              <HeroSelectionCard
                pokemon={privatePokemon}
                activePlayerName={activePlayerName}
                allowPass={ds?.allow_pass}
                canPass={canPass}
                passesRemaining={passesRemaining}
                actionLoading={actionLoading}
                actionType={actionType}
                skipStatusMessage={skipStatusMessage}
                teamSize={teamSize}
                roleNumbers={roleNumbers}
                activeRoles={activeRoles}
                typeMatrix={typeMatrix}
                mySlotsMap={mySlotsMap}
                recommendedRoles={recommendedRoles}
                onPlaceSlot={handleQuickPlaceSlot}
                onPass={handlePass}
                onOpenSquadsModal={() => setSquadsModalOpen(true)}
              />
            ) : (
              <section className="bg-[#0a1222]/85 backdrop-blur-2xl border-2 border-amber-400/40 rounded-2xl p-8 shadow-[0_0_44px_rgba(245,158,11,0.18)] flex flex-col items-center text-center space-y-4">
                <div className="w-16 h-16 rounded-full bg-amber-400/15 border border-amber-400/45 flex items-center justify-center">
                  {isCpuTurn || isLocal ? (
                    <Loader2 className="w-7 h-7 animate-spin text-amber-300" />
                  ) : (
                    <Lock className="w-7 h-7 text-amber-300" />
                  )}
                </div>
                <div className="space-y-1.5">
                  <div className="text-xs font-black uppercase tracking-widest text-amber-300">
                    {waitingTurnLabel ||
                      (isCpuTurn
                        ? `${cpuDisplayName} is choosing a Pokémon`
                        : isLocal
                          ? `Drawing mystery Pokémon for ${activePlayerName}...`
                          : `${activePlayerName} is choosing a Pokémon`)}
                  </div>
                  <p className="text-xs text-slate-300 max-w-sm">
                    {activePlayerName}&apos;s selection is private until locked into a battle-mechanic role slot.
                  </p>
                </div>
                {isCpuTurn && (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-cyan-500/15 border border-cyan-400/35 text-[11px] font-bold text-cyan-200 animate-pulse">
                    <Bot className="w-3.5 h-3.5" /> CPU is thinking...
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setSquadsModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#0d1422]/75 border border-white/15 hover:border-cyan-400/50 text-xs font-bold text-slate-200 cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5 text-cyan-300" />
                  <span>View Squads</span>
                </button>
              </section>
            )}

            {/* Compact Skipped Strip (if any Pokémon were skipped) */}
            {passed.length > 0 && (
              <section className="rounded-xl bg-[#0d1422]/60 backdrop-blur-md border border-white/12 p-3 space-y-2">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Skipped Pokémon ({passed.length})
                </div>
                <div className="flex flex-wrap gap-2">
                  {passed.map((entry) => (
                    <div
                      key={entry.id}
                      className="rounded-lg bg-[#070b14]/65 border border-white/10 px-2 py-1 flex items-center gap-1.5 text-[11px]"
                    >
                      <span className="font-mono-num text-[10px] text-slate-500">
                        T{entry.turn_number ?? entry.turnNumber}
                      </span>
                      <PokemonImage
                        officialArtworkUrl={entry.pokemon?.official_artwork_url ?? entry.official_artwork_url}
                        frontSpriteUrl={entry.pokemon?.front_default_sprite ?? entry.front_default_sprite}
                        alt={entry.pokemon?.display_name ?? entry.display_name}
                        className="w-5 h-5"
                      />
                      <span className="font-semibold text-slate-200">
                        {entry.pokemon?.display_name ?? entry.display_name}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>

          {/* C. Right Column — Opponent Squad */}
          <div className="lg:col-span-3 order-3 lg:order-3">
            {rightParticipant && (
              <SquadRosterColumn
                participant={rightParticipant}
                side="right"
                teamSize={teamSize}
                activeRoles={activeRoles}
                onInspectPokemon={onInspectPokemon}
              />
            )}
          </div>
        </main>

        {/* Additional Participants for 3P / 4P Local Pass & Play */}
        {extraParticipants.length > 0 && (
          <section
            aria-label="Additional Player Squads"
            className="max-w-7xl mx-auto w-full mt-5 grid grid-cols-1 md:grid-cols-2 gap-5"
          >
            {extraParticipants.map((p, idx) => (
              <SquadRosterColumn
                key={p.id}
                participant={p}
                side={idx % 2 === 0 ? 'left' : 'right'}
                teamSize={teamSize}
                activeRoles={activeRoles}
                onInspectPokemon={onInspectPokemon}
              />
            ))}
          </section>
        )}
      </div>

      {/* CLEAN UNDERSTATED TOURNAMENT METADATA FOOTER (NO BOTTOM DOCK) */}
      <footer className="relative z-10 w-full text-center pt-5 pb-1">
        <p className="text-[10px] sm:text-[11px] font-mono-num tracking-widest uppercase text-slate-400/80">
          POKÉDROPIN // TOURNAMENT MATCH ID: {displayMatchId} • © 2026 POKÉDROPIN
        </p>
      </footer>

      {/* Detailed View Squads Overlay Modal (uses shared DraftTeamBoard) */}
      {squadsModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Full Draft Squads Overview"
          onClick={() => setSquadsModalOpen(false)}
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-5xl rounded-2xl bg-[#0d1422]/90 backdrop-blur-xl border border-white/15 p-5 space-y-4 shadow-2xl max-h-[85vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/10">
              <div className="inline-flex items-center gap-2 text-sm font-display font-black uppercase tracking-wider text-white">
                <Swords className="w-4 h-4 text-cyan-300" />
                <span>Full Draft Squads Overview</span>
              </div>
              <button
                type="button"
                onClick={() => setSquadsModalOpen(false)}
                className="p-2 rounded-full bg-white/5 hover:bg-white/15 text-slate-300 hover:text-white cursor-pointer"
                aria-label="Close squads overview"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {participants.map((p) => (
                <DraftTeamBoard
                  key={p.id}
                  member={p.member}
                  roleLabel={p.roleLabel}
                  accent={p.accent}
                  teamSize={teamSize}
                  selectedRoles={activeRoles}
                  typeMatrix={typeMatrix}
                  slotsMap={p.slotsMap}
                  isActiveTurn={Boolean(p.isActiveTurn)}
                  isSelf={Boolean(p.isSelf)}
                  showBstBadge={true}
                  canSelectEmptySlot={false}
                  onInspectPokemon={onInspectPokemon}
                  passesUsed={p.passesUsed ?? 0}
                  maxPasses={ds?.max_passes_per_player ?? 5}
                  allowPass={ds?.allow_pass ?? true}
                />
              ))}
            </div>
          </div>
        </div>
      )}

      {/* HOW DO YOU WANT TO WATCH? — 3-Card Portal: WATCH IN THE ARENA | AUTO BATTLE | CLASSIC BATTLE SIM */}
      {watchModalOpen && (() => {
        const myParticipant = participants.find((p) => p.isSelf) || participants[0] || null;
        const oppParticipant =
          participants.find((p) => p.id !== myParticipant?.id) || participants[1] || null;
        const mySquad = getParticipantRosterSorted(myParticipant).map((entry) => ({
          ...entry,
          cp: estimateDraftPokemonCp(entry),
        }));
        const oppSquad = getParticipantRosterSorted(oppParticipant).map((entry) => ({
          ...entry,
          cp: estimateDraftPokemonCp(entry),
        }));
        const myTotalCp = mySquad.reduce((sum, entry) => sum + (entry.cp || 0), 0);
        const oppTotalCp = oppSquad.reduce((sum, entry) => sum + (entry.cp || 0), 0);

        return (
          <BattleModeModal
            open={watchModalOpen}
            mySquad={mySquad}
            oppSquad={oppSquad}
            myTotalCp={myTotalCp}
            oppTotalCp={oppTotalCp}
            vsSizeLabel={vsSizeLabel}
            launchingWatchMode={launchingWatchMode}
            onSelectMode={handleChooseWatchMode}
            onClose={() => setWatchModalOpen(false)}
          />
        );
      })()}

      {/* Dedicated Forfeit Result Screen */}
      {(forfeitResult || ds?.completion_reason === 'forfeit') && (() => {
        const selfParticipant = participants.find((p) => p.isSelf) || null;
        const selfId = selfParticipant?.id || null;
        const forfeitedById =
          forfeitResult?.forfeitedByPlayerId || ds?.forfeited_by_player_id || null;
        const winnerId = forfeitResult?.winnerPlayerId || ds?.winner_player_id || null;
        const winnerParticipant =
          participants.find((p) => p.id === winnerId) ||
          participants.find((p) => p.id !== forfeitedById) ||
          null;
        const winnerName =
          forfeitResult?.winnerName ||
          winnerParticipant?.member?.player_profiles?.display_name ||
          winnerParticipant?.member?.name ||
          (ds?.winner_side === 'CPU' ? cpuDisplayName : 'Opponent');
        const didSelfForfeit =
          typeof forfeitResult?.didSelfForfeit === 'boolean'
            ? forfeitResult.didSelfForfeit
            : Boolean(selfId && forfeitedById && selfId === forfeitedById);

        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Draft Match Forfeit Result"
            data-testid="draft-forfeit-result-screen"
            className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-4"
          >
            <div className="w-full max-w-md rounded-2xl bg-[#0d1422]/90 backdrop-blur-xl border border-white/15 p-6 sm:p-7 space-y-5 shadow-[0_24px_80px_rgba(0,0,0,0.85)] text-center">
              <div
                className={`w-14 h-14 rounded-2xl mx-auto flex items-center justify-center border ${
                  didSelfForfeit
                    ? 'bg-rose-500/15 border-rose-500/45 text-rose-400'
                    : 'bg-emerald-500/15 border-emerald-400/45 text-emerald-300'
                }`}
              >
                {didSelfForfeit ? (
                  <Flag className="w-7 h-7" />
                ) : (
                  <Trophy className="w-7 h-7" />
                )}
              </div>

              <div className="space-y-1.5">
                <div
                  className={`inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full text-[11px] font-black uppercase tracking-widest border ${
                    didSelfForfeit
                      ? 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                      : 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
                  }`}
                >
                  {didSelfForfeit ? 'You Forfeited' : 'Victory by Forfeit'}
                </div>

                {!didSelfForfeit && (
                  <h2 className="font-display text-2xl font-black text-white pt-1">
                    Winner: {winnerName}
                  </h2>
                )}
                {didSelfForfeit && (
                  <h2 className="font-display text-2xl font-black text-white pt-1">
                    Match Forfeited
                  </h2>
                )}

                <p className="text-xs sm:text-sm text-slate-300">
                  {didSelfForfeit
                    ? 'You gave up this match.'
                    : 'Your opponent has given up the match.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => (onReturnToLobby ? onReturnToLobby() : onExit?.())}
                  className="px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black uppercase tracking-wider cursor-pointer"
                >
                  Return to Lobby
                </button>
                {!didSelfForfeit && typeof onViewMatchDetails === 'function' && (
                  <button
                    type="button"
                    onClick={onViewMatchDetails}
                    className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-100 text-xs font-bold cursor-pointer"
                  >
                    View Match Details
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Give Up Confirmation Modal */}
      {confirmGiveUpOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="give-up-modal-title"
          data-testid="give-up-confirmation-modal"
          onClick={() => {
            if (!forfeitSubmitting) setConfirmGiveUpOpen(false);
          }}
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-[#0d1422]/90 backdrop-blur-xl border border-rose-500/40 p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-500/15 border border-rose-500/40 flex items-center justify-center shrink-0">
                <Flag className="w-5 h-5 text-rose-400" />
              </div>
              <div className="space-y-1">
                <h2 id="give-up-modal-title" className="font-display text-lg font-black text-white">
                  Give Up This Match?
                </h2>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Are you sure you want to give up? Your opponent will be declared the winner, and this match will be recorded as a forfeit.
                </p>
              </div>
            </div>

            {giveUpError && (
              <div
                role="alert"
                className="rounded-xl bg-rose-500/15 border border-rose-500/45 px-3.5 py-2.5 text-xs text-rose-200"
              >
                {giveUpError}
              </div>
            )}

            <div className="flex flex-wrap justify-end gap-2.5 pt-1">
              <button
                type="button"
                disabled={forfeitSubmitting}
                onClick={() => {
                  setConfirmGiveUpOpen(false);
                  setGiveUpError(null);
                }}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-bold text-slate-200 disabled:opacity-50 cursor-pointer"
              >
                Continue Playing
              </button>
              <button
                type="button"
                disabled={forfeitSubmitting}
                onClick={handleConfirmGiveUp}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black uppercase tracking-wider disabled:opacity-50 cursor-pointer"
              >
                {forfeitSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Yes, Give Up
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Restart confirmation dialog for One-Device mode */}
      {confirmRestartOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirm restart local draft"
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="w-full max-w-sm rounded-2xl bg-[#0d1422]/90 backdrop-blur-xl border border-white/15 p-5 space-y-4 shadow-2xl">
            <h2 className="font-display text-lg font-black text-white">Restart Local Draft?</h2>
            <p className="text-xs text-slate-300">
              This clears current local picks and returns you to Local Setup. Your online matches and saved rooms will not be affected.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmRestartOpen(false)}
                className="px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs font-semibold text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmRestartOpen(false);
                  onRestartDraft?.();
                }}
                className="px-4 py-2 rounded-xl bg-rose-500 text-white text-xs font-black uppercase cursor-pointer"
              >
                Restart Draft
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
