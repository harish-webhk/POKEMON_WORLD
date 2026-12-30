import { useState } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  FileCheck2,
  Hash,
  Layers,
  ShieldCheck,
  Sparkles,
  Zap,
} from 'lucide-react';
import { TYPE_STYLES } from '../../data/pokemonMeta.js';

const LEGENDARY_SPECIES_IDS = new Set([
  144, 145, 146, 150, 151, 243, 244, 245, 249, 250, 251, 377, 378, 379, 380, 381, 382, 383, 384,
  385, 386, 480, 481, 482, 483, 484, 485, 486, 487, 488, 491, 492, 493, 643, 644, 646, 716, 717,
  718, 888, 889, 890, 1007, 1008,
]);

export function formatTradeModeLabel(mode) {
  const m = String(mode || '').toLowerCase();
  if (m === 'gts' || m.includes('global')) return 'Global Trade Station';
  if (m === 'direct' || m.includes('1v1') || m.includes('link')) return 'Direct Link Trade';
  return 'Wonder Trade';
}

export function derivePokemonRarity(pokemon) {
  if (!pokemon) return { label: 'Common', cls: 'bg-slate-800 border-slate-600 text-slate-200' };
  const sid = Number(pokemon.species_id || pokemon.pokemon_id || 0);
  const cp = Number(pokemon.cp || 0);
  if (pokemon.is_shiny) {
    return {
      label: 'Shiny Rare',
      cls: 'bg-amber-400/20 border-amber-300/70 text-amber-200',
    };
  }
  if (LEGENDARY_SPECIES_IDS.has(sid)) {
    return {
      label: 'Legendary',
      cls: 'bg-fuchsia-500/20 border-fuchsia-400/65 text-fuchsia-200',
    };
  }
  if (cp >= 2200) {
    return {
      label: 'Epic',
      cls: 'bg-violet-500/20 border-violet-400/60 text-violet-200',
    };
  }
  if (cp >= 1200) {
    return {
      label: 'Rare',
      cls: 'bg-cyan-500/20 border-cyan-400/60 text-cyan-200',
    };
  }
  return {
    label: 'Standard',
    cls: 'bg-slate-800/90 border-slate-600/80 text-slate-300',
  };
}

function formatFullTimestamp(iso) {
  if (!iso) return 'Just now';
  try {
    return new Date(iso).toLocaleString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return String(iso);
  }
}

function ReceiptPokemonCard({
  roleLabel,
  trainerLabel,
  pokemon,
  instanceId,
  accent = 'cyan',
}) {
  const isCyan = accent === 'cyan';
  const t1 = TYPE_STYLES[String(pokemon?.primary_type || 'normal').toLowerCase()] || TYPE_STYLES.normal;
  const t2 = pokemon?.secondary_type
    ? TYPE_STYLES[String(pokemon.secondary_type).toLowerCase()] || TYPE_STYLES.normal
    : null;
  const rarity = derivePokemonRarity(pokemon);
  const speciesId = Number(pokemon?.species_id || pokemon?.pokemon_id || 0);
  const glowHex = pokemon?.is_shiny ? '#FACC15' : isCyan ? '#22D3EE' : '#A855F7';

  return (
    <div
      className={`relative overflow-hidden rounded-2xl border p-5 space-y-4 ${
        isCyan
          ? 'border-cyan-400/45 bg-gradient-to-b from-[#0B1C32]/95 via-[#091224]/98 to-[#080E1B]/98 shadow-[0_14px_38px_rgba(34,211,238,0.12)]'
          : 'border-violet-400/45 bg-gradient-to-b from-[#171232]/95 via-[#0E1124]/98 to-[#080E1B]/98 shadow-[0_14px_38px_rgba(168,85,247,0.14)]'
      }`}
    >
      {/* Top Role + Trainer Strip */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-800/90 pb-3">
        <span
          className={`text-[10px] font-black uppercase tracking-[0.18em] ${
            isCyan ? 'text-cyan-300' : 'text-violet-300'
          }`}
        >
          {roleLabel}
        </span>
        <span className="text-xs font-bold text-slate-200 truncate">
          {trainerLabel}
        </span>
      </div>

      {/* Artwork + Holographic Pedestal */}
      <div className="relative flex flex-col items-center justify-center py-3">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute w-40 h-40 rounded-full blur-2xl opacity-35"
          style={{
            background: `radial-gradient(circle, ${glowHex} 0%, transparent 72%)`,
          }}
        />
        {pokemon?.is_shiny && (
          <span className="absolute top-0 right-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[9px] font-black uppercase tracking-wider shadow-[0_0_12px_rgba(250,204,21,0.6)]">
            <Sparkles className="w-3 h-3" /> SHINY
          </span>
        )}
        <img
          src={
            pokemon?.artwork_url ||
            `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${speciesId || 25}.png`
          }
          alt={pokemon?.display_name || 'Pokémon'}
          className="relative z-10 w-32 h-32 sm:w-36 sm:h-36 object-contain drop-shadow-[0_12px_20px_rgba(0,0,0,0.75)]"
        />
        <div
          aria-hidden="true"
          className="relative -mt-3 w-40 h-8 rounded-[50%] border opacity-80"
          style={{
            borderColor: glowHex,
            background: `radial-gradient(ellipse at center, ${glowHex}44 0%, transparent 75%)`,
            boxShadow: `0 0 22px ${glowHex}55`,
          }}
        />
      </div>

      {/* Pokémon Details */}
      <div className="space-y-3">
        <div className="flex items-baseline justify-between gap-2">
          <div className="min-w-0">
            <h3 className="font-display text-xl font-black text-white truncate">
              {pokemon?.nickname || pokemon?.display_name || 'Pokémon'}
            </h3>
            {pokemon?.nickname && pokemon?.display_name && pokemon.nickname !== pokemon.display_name && (
              <div className="text-[11px] text-slate-400">{pokemon.display_name}</div>
            )}
          </div>
          <span className="font-mono-num text-sm font-black text-amber-300 shrink-0">
            CP {Number(pokemon?.cp || 0).toLocaleString()}
          </span>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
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
          <span
            className={`px-2 py-0.5 rounded text-[10px] font-black uppercase border ${rarity.cls}`}
          >
            {rarity.label}
          </span>
        </div>

        {/* Stat Detail Grid */}
        <div className="grid grid-cols-3 gap-2 pt-1">
          <div className="rounded-xl bg-slate-950/85 border border-slate-800/90 px-2.5 py-2">
            <div className="text-[9px] font-black uppercase tracking-wider text-slate-400">
              Pokédex
            </div>
            <div className="font-mono-num text-xs font-black text-white mt-0.5">
              #{String(speciesId || 0).padStart(3, '0')}
            </div>
          </div>
          <div className="rounded-xl bg-slate-950/85 border border-slate-800/90 px-2.5 py-2">
            <div className="text-[9px] font-black uppercase tracking-wider text-slate-400">
              Level
            </div>
            <div className="font-mono-num text-xs font-black text-cyan-200 mt-0.5">
              Lv.{pokemon?.level || 20}
            </div>
          </div>
          <div className="rounded-xl bg-slate-950/85 border border-slate-800/90 px-2.5 py-2">
            <div className="text-[9px] font-black uppercase tracking-wider text-slate-400">
              Ball
            </div>
            <div className="text-xs font-bold text-slate-200 truncate mt-0.5">
              {pokemon?.ball_used || 'Link Ball'}
            </div>
          </div>
        </div>

        {/* Exact Instance ID */}
        <div className="rounded-lg bg-slate-950/90 border border-slate-800/80 px-3 py-1.5 flex items-center justify-between gap-2 text-[10px] font-mono-num text-slate-400">
          <span className="uppercase tracking-wider">Instance ID</span>
          <span className="text-slate-200 truncate max-w-[200px]" title={instanceId || 'N/A'}>
            {instanceId || pokemon?.id || 'Verified'}
          </span>
        </div>
      </div>
    </div>
  );
}

export default function TradeReceiptView({
  receipt,
  loading = false,
  currentTrainerName = 'Trainer',
  onBackToHistory,
  onNavigateSquad,
}) {
  const [copiedTx, setCopiedTx] = useState(false);

  if (loading) {
    return (
      <section
        aria-label="Loading Trade Receipt"
        className="rounded-2xl border border-slate-800 bg-[#0A1120]/95 p-12 text-center space-y-3"
      >
        <FileCheck2 className="w-9 h-9 text-cyan-400 mx-auto animate-pulse" />
        <p className="text-sm font-bold text-slate-200">Loading verified trade receipt...</p>
      </section>
    );
  }

  if (!receipt) {
    return (
      <section
        aria-label="Trade Receipt Not Found"
        className="rounded-2xl border border-rose-500/40 bg-[#0A1120]/95 p-10 text-center space-y-4"
      >
        <FileCheck2 className="w-10 h-10 text-rose-400/80 mx-auto" />
        <div className="space-y-1">
          <h2 className="font-display text-lg font-black text-white">Trade Receipt Not Found</h2>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            This receipt may belong to a different Trainer account or has not been synced yet.
          </p>
        </div>
        <button
          type="button"
          onClick={onBackToHistory}
          className="px-5 py-2.5 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/55 text-xs font-black text-cyan-100 inline-flex items-center gap-2 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Return to Trade History
        </button>
      </section>
    );
  }

  const modeLabel = formatTradeModeLabel(receipt.mode);
  const yourName = receipt.trainerName && receipt.trainerName !== 'Trainer'
    ? receipt.trainerName
    : currentTrainerName;
  const otherName = String(receipt.partnerName || 'Global Trainer').startsWith('@')
    ? receipt.partnerName
    : `@${receipt.partnerName || 'GlobalTrainer'}`;
  const sentCp = Number(receipt.sentPokemon?.cp || 0);
  const recvCp = Number(receipt.receivedPokemon?.cp || 0);
  const cpDelta = recvCp - sentCp;
  const txId = receipt.transactionId || receipt.id;

  const handleCopyTx = () => {
    navigator.clipboard?.writeText(String(txId));
    setCopiedTx(true);
    window.setTimeout(() => setCopiedTx(false), 1800);
  };

  return (
    <section
      aria-label="Trade Receipt"
      data-testid="trade-receipt-view"
      className="space-y-5"
    >
      {/* OFFICIAL RECEIPT HEADER BANNER */}
      <div className="relative overflow-hidden rounded-2xl border border-emerald-400/45 bg-gradient-to-r from-[#081F26]/95 via-[#0B1427]/95 to-[#1A1230]/95 p-5 sm:p-6 shadow-[0_18px_46px_rgba(0,0,0,0.48),0_0_26px_rgba(16,185,129,0.12)] space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/65 text-[10px] font-black uppercase tracking-[0.16em] text-emerald-200">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300" />
                COMPLETED • VERIFIED EXCHANGE
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-cyan-500/15 border border-cyan-400/45 text-[10px] font-black uppercase tracking-[0.14em] text-cyan-200">
                {modeLabel}
              </span>
            </div>

            <h2 className="font-display text-2xl sm:text-3xl font-black text-white tracking-tight">
              Official PokéExchange Trade Receipt
            </h2>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-cyan-300" />
                {formatFullTimestamp(receipt.created_at)}
              </span>
              <span className="inline-flex items-center gap-1.5 font-mono-num text-slate-400">
                <Hash className="w-3.5 h-3.5 text-violet-300" />
                TX: <strong className="text-slate-100">{txId}</strong>
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyTx}
              className="px-3.5 py-2 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
            >
              {copiedTx ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-cyan-300" />}
              {copiedTx ? 'Copied TX ID' : 'Copy Transaction ID'}
            </button>

            <button
              type="button"
              onClick={onBackToHistory}
              className="px-4 py-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/50 text-xs font-black text-cyan-100 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Trade History
            </button>
          </div>
        </div>

        {/* Trade Evolution Callout if Triggered */}
        {receipt.evolvedTo && (
          <div className="rounded-xl border border-emerald-400/50 bg-emerald-950/45 px-4 py-2.5 flex items-center gap-2.5 text-xs font-bold text-emerald-100">
            <Zap className="w-4 h-4 text-amber-300 fill-amber-300 shrink-0" />
            <span>
              Trade Evolution Activated:{' '}
              <strong className="text-white">{receipt.evolvedFrom || 'Pre-Evolution'}</strong> evolved into{' '}
              <strong className="text-emerald-300">{receipt.evolvedTo}</strong> upon arrival!
            </span>
          </div>
        )}
      </div>

      {/* CLEAN SIDE-BY-SIDE EXCHANGE LAYOUT */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_auto_1fr] gap-4 items-center">
        <ReceiptPokemonCard
          roleLabel="POKÉMON YOU GAVE AWAY"
          trainerLabel={`You (${yourName})`}
          pokemon={receipt.sentPokemon}
          instanceId={receipt.sentPokemonId}
          accent="violet"
        />

        {/* Center Exchange Emblem & Delta */}
        <div className="flex flex-col items-center justify-center gap-2.5 py-2 px-2">
          <div className="w-16 h-16 rounded-full bg-gradient-to-tr from-cyan-500/25 via-indigo-500/25 to-fuchsia-500/25 border-2 border-cyan-300/70 flex items-center justify-center shadow-[0_0_32px_rgba(34,211,238,0.3)]">
            <ArrowLeftRight className="w-7 h-7 text-cyan-200" />
          </div>
          <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/55 text-[10px] font-black uppercase tracking-wider text-emerald-200">
            <ShieldCheck className="w-3.5 h-3.5" /> Ownership Verified
          </span>
          {cpDelta !== 0 && (
            <span
              className={`px-3 py-0.5 rounded-full font-mono-num text-xs font-black border ${
                cpDelta > 0
                  ? 'bg-teal-500/15 border-teal-400/50 text-teal-200'
                  : 'bg-slate-900 border-slate-700 text-slate-300'
              }`}
            >
              {cpDelta > 0 ? `+${cpDelta.toLocaleString()} CP Net` : `${cpDelta.toLocaleString()} CP Net`}
            </span>
          )}
        </div>

        <ReceiptPokemonCard
          roleLabel="POKÉMON YOU RECEIVED"
          trainerLabel={`From ${otherName}`}
          pokemon={receipt.receivedPokemon}
          instanceId={receipt.receivedPokemonId}
          accent="cyan"
        />
      </div>

      {/* RECEIPT FOOTER SUMMARY */}
      <div className="rounded-2xl border border-slate-800/90 bg-[#0A1120]/95 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-slate-400">
          Verified by <strong className="text-cyan-300">PokéExchange Ledger</strong> • Recorded atomically for both{' '}
          <strong className="text-white">{yourName}</strong> and{' '}
          <strong className="text-violet-200">{otherName}</strong>.
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onNavigateSquad}
            className="px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-400 to-fuchsia-500 hover:brightness-110 text-slate-950 font-black text-xs inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Layers className="w-3.5 h-3.5" />
            View in My Squad &amp; Box
          </button>
        </div>
      </div>
    </section>
  );
}
