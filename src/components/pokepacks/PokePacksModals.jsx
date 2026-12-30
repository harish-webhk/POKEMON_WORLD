import { useState } from 'react';
import { ArrowLeftRight, Coins, Gavel, Star, Trash2, X } from 'lucide-react';
import { getRarityMeta } from '../../pokepacks/pokepacksCatalog.js';
import PokeTradingCard from './PokeTradingCard.jsx';

export function CardInspectorModal({
  entry,
  isReadOnly = false,
  onClose,
  onSetFeatured,
  onOpenListing,
  onRequestDelete,
}) {
  if (!entry?.card) return null;
  const { card } = entry;
  const rarityMeta = getRarityMeta(card.rarity);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Inspect ${card.name}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-md p-4"
    >
      <div className="w-full max-w-2xl rounded-2xl border border-amber-400/50 bg-[#0B1020] p-5 shadow-2xl space-y-4">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div>
            <div className="text-[10px] font-black uppercase tracking-widest text-amber-300">
              {card.set_name} • {card.card_number} • Pokémon Legends Custom Card
            </div>
            <h2 className="font-display text-xl font-black text-white">{card.name}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close inspector"
            className="p-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-[auto_1fr] gap-5 items-center">
          <div className="flex justify-center">
            <PokeTradingCard card={card} size="lg" slabbed />
          </div>

          <div className="space-y-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`px-2.5 py-1 rounded border text-[10px] font-black uppercase ${rarityMeta.badgeClass}`}>
                {rarityMeta.label}
              </span>
              <span className="px-2.5 py-1 rounded bg-slate-900 border border-slate-700 font-mono-num text-amber-300 font-black">
                Market Value: {Number(card.market_value || 0).toLocaleString()} 🪙
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-950/80 border border-slate-800 p-3">
              <div>
                <div className="text-[10px] text-slate-400">HP / Type</div>
                <div className="font-bold text-white uppercase">
                  HP {card.hp} · {card.card_type}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400">Variant</div>
                <div className="font-bold text-cyan-200">
                  {card.is_shiny ? 'Shiny Foil' : card.is_holo ? 'Holographic' : 'Standard'}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400">Weakness / Resistance</div>
                <div className="font-bold text-slate-200 capitalize">
                  {card.weakness || 'None'} / {card.resistance || 'None'}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400">Retreat Cost</div>
                <div className="font-bold text-slate-200">{card.retreat_cost} Energy</div>
              </div>
            </div>

            {card.ability_json && (
              <div className="rounded-xl bg-purple-950/25 border border-purple-500/35 p-3">
                <div className="text-[10px] font-black uppercase text-purple-300">
                  Ability — {card.ability_json.name}
                </div>
                <p className="text-slate-300 mt-0.5">{card.ability_json.text}</p>
              </div>
            )}

            <div className="space-y-1.5">
              <div className="text-[10px] font-black uppercase text-slate-400">Attacks</div>
              {(card.attacks_json || []).map((atk, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between rounded-lg bg-slate-950/80 border border-slate-800 px-3 py-2"
                >
                  <span className="font-bold text-white">{atk.name}</span>
                  <span className="font-mono-num font-black text-amber-300">{atk.damage} DMG</span>
                </div>
              ))}
            </div>

            {!isReadOnly && (
              <div className="flex flex-wrap gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    onSetFeatured?.(entry.id);
                    onClose();
                  }}
                  className="flex-1 py-2 px-3 rounded-xl bg-amber-400/20 border border-amber-400/60 hover:bg-amber-400/30 text-amber-200 font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Star className="w-3.5 h-3.5" />
                  Feature Card
                </button>
                <button
                  type="button"
                  disabled={entry.is_listed}
                  onClick={() => {
                    onClose();
                    onOpenListing?.(entry, 'auction');
                  }}
                  className="flex-1 py-2 px-3 rounded-xl bg-cyan-500/20 border border-cyan-400/60 hover:bg-cyan-500/30 text-cyan-200 font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45"
                >
                  <Gavel className="w-3.5 h-3.5" />
                  {entry.is_listed ? 'Listed' : 'List on PokéAuction'}
                </button>
                {onRequestDelete && (
                  <button
                    type="button"
                    onClick={() => onRequestDelete(entry)}
                    className="py-2 px-3 rounded-xl bg-rose-950/60 border border-rose-500/55 hover:bg-rose-600 text-rose-200 hover:text-white font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function CardMarketListingModal({
  entry,
  initialType = 'auction',
  onClose,
  onSubmitListing,
}) {
  const [listingType, setListingType] = useState(initialType);
  const [price, setPrice] = useState(() => Number(entry?.card?.market_value || 250));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);

  if (!entry?.card) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      await onSubmitListing({
        collectionId: entry.id,
        listingType,
        askingPrice: price,
      });
      onClose();
    } catch (error) {
      setErr(error?.message || 'Unable to create listing.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="List Card on Market"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-md p-4"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-2xl border border-amber-400/50 bg-[#0B1020] p-5 shadow-2xl space-y-4"
      >
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div>
            <div className="text-[10px] font-black uppercase tracking-widest text-amber-300">
              PokéAuction &amp; Trade Desk
            </div>
            <h3 className="font-display text-lg font-black text-white">
              List {entry.card.name}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setListingType('auction')}
            className={`py-2.5 rounded-xl border text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer ${
              listingType === 'auction'
                ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                : 'bg-slate-950 border-slate-800 text-slate-400'
            }`}
          >
            <Gavel className="w-3.5 h-3.5" />
            PokéAuction
          </button>
          <button
            type="button"
            onClick={() => setListingType('trade')}
            className={`py-2.5 rounded-xl border text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer ${
              listingType === 'trade'
                ? 'bg-purple-500/20 border-purple-400 text-purple-200'
                : 'bg-slate-950 border-slate-800 text-slate-400'
            }`}
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
            Community Trade
          </button>
        </div>

        <div className="space-y-1.5">
          <label className="text-[10px] font-black uppercase tracking-wider text-slate-400">
            Asking Price (PokéCoins) · Est. Market: {entry.card.market_value} 🪙
          </label>
          <div className="flex items-center gap-2 rounded-xl bg-slate-950 border border-slate-700 px-3 py-2">
            <Coins className="w-4 h-4 text-amber-400" />
            <input
              type="number"
              min={10}
              max={999999}
              value={price}
              onChange={(e) => setPrice(Number(e.target.value))}
              className="w-full bg-transparent text-sm font-mono-num font-black text-white focus:outline-none"
            />
          </div>
        </div>

        {err && <div className="text-xs text-rose-300">{err}</div>}

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-xs font-bold text-slate-300 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 font-black text-xs uppercase cursor-pointer disabled:opacity-50"
          >
            {busy ? 'Listing...' : 'Publish Listing'}
          </button>
        </div>
      </form>
    </div>
  );
}
