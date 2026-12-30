import { Receipt, Wallet } from 'lucide-react';

export default function WalletSummaryCard({ wallet, transactions = [] }) {
  if (!wallet) return null;

  const remainingSlots = Math.max(0, 6 - (wallet.pokemon_count || 0));

  return (
    <div className="rounded-2xl bg-[#111827] border border-slate-800 p-5 space-y-4">
      <div className="flex items-center justify-between">
        <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-300">
          <Wallet className="w-4 h-4" />
          Your Auction Wallet
        </div>
        <span className="font-mono-num text-xs text-slate-400">
          Initial: {wallet.initial_balance} pts
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2.5 text-xs">
        <div className="rounded-xl bg-[#0B0F17] border border-slate-800 p-3">
          <div className="text-slate-400">Available</div>
          <div className="font-mono-num text-2xl font-bold text-emerald-300">
            {wallet.available_balance}
            <span className="text-xs font-normal text-slate-400 ml-1">pts</span>
          </div>
        </div>
        <div className="rounded-xl bg-[#0B0F17] border border-slate-800 p-3">
          <div className="text-slate-400">Spent</div>
          <div className="font-mono-num text-2xl font-bold text-slate-200">
            {wallet.spent_balance}
            <span className="text-xs font-normal text-slate-400 ml-1">pts</span>
          </div>
        </div>
        <div className="rounded-xl bg-[#0B0F17] border border-slate-800 p-3">
          <div className="text-slate-400">Owned Pokémon</div>
          <div className="font-mono-num text-lg font-bold text-amber-300">
            {wallet.pokemon_count} / 6
          </div>
        </div>
        <div className="rounded-xl bg-[#0B0F17] border border-slate-800 p-3">
          <div className="text-slate-400">Remaining Slots</div>
          <div className="font-mono-num text-lg font-bold text-sky-300">
            {remainingSlots}
          </div>
        </div>
      </div>

      <div className="pt-2 border-t border-slate-800 space-y-2">
        <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          <Receipt className="w-3.5 h-3.5" />
          Wallet Ledger ({transactions.length})
        </div>
        <div className="max-h-36 overflow-y-auto space-y-1.5">
          {transactions.map((tx) => (
            <div
              key={tx.id}
              className="rounded-lg bg-[#0B0F17] border border-slate-800/80 px-2.5 py-2 flex items-center justify-between gap-2 text-[11px]"
            >
              <div className="min-w-0">
                <div className="text-slate-200 truncate">
                  {tx.note || tx.transaction_type}
                </div>
                <div className="text-[10px] text-slate-500 font-mono-num">
                  {tx.previous_balance} → {tx.new_balance} pts
                </div>
              </div>
              <span
                className={`font-mono-num font-bold shrink-0 ${
                  tx.amount >= 0 ? 'text-emerald-300' : 'text-rose-300'
                }`}
              >
                {tx.amount >= 0 ? `+${tx.amount}` : tx.amount}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
