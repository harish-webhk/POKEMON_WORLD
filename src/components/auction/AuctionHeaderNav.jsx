import { Coins } from 'lucide-react';
import { formatCoins } from '../../utils/auctionConfig.js';

const TABS = [
  { key: 'auction', label: 'AUCTION' },
  { key: 'battle', label: 'BATTLE' },
  { key: 'results', label: 'RESULTS' },
];

export default function AuctionHeaderNav({
  activePhase = 'auction',
  myLabel = 'YOU',
  myCoins = 0,
  oppLabel = 'OPPONENT',
  oppCoins = 0,
  subtitle = null,
}) {
  return (
    <header className="w-full max-w-4xl mx-auto flex flex-col items-center gap-2 pt-2 pb-1">
      <div className="w-full flex items-center justify-between gap-2 sm:gap-4">
        {/* Left Player Coin Pill */}
        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-amber-400 text-slate-950 font-black text-xs shadow-md shrink-0">
          <span className="uppercase tracking-wide truncate max-w-[90px] sm:max-w-[140px]">
            {myLabel}
          </span>
          <span className="inline-flex items-center gap-1 font-mono-num">
            <Coins className="w-3.5 h-3.5" />
            {formatCoins(myCoins)}
          </span>
        </div>

        {/* Center 3-Stage Stepper */}
        <nav aria-label="Auction phases" className="flex items-center gap-4 sm:gap-7">
          {TABS.map((tab) => {
            const isActive = activePhase === tab.key;
            return (
              <span
                key={tab.key}
                className={`text-xs sm:text-sm font-black tracking-[0.16em] uppercase pb-1 transition-colors ${
                  isActive
                    ? 'text-amber-400 border-b-2 border-amber-400'
                    : 'text-slate-500'
                }`}
              >
                {tab.label}
              </span>
            );
          })}
        </nav>

        {/* Right Opponent Coin Pill */}
        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#0d1422]/65 backdrop-blur-md border border-white/15 text-slate-100 font-bold text-xs shrink-0 shadow-[0_8px_32px_rgba(0,0,0,0.35)]">
          <span className="inline-flex items-center gap-1 font-mono-num text-amber-300">
            <Coins className="w-3.5 h-3.5" />
            {formatCoins(oppCoins)}
          </span>
          <span className="uppercase tracking-wide truncate max-w-[90px] sm:max-w-[140px]">
            {oppLabel}
          </span>
        </div>
      </div>

      {subtitle && (
        <div className="text-center font-mono-num text-xs font-bold text-slate-300">
          {subtitle}
        </div>
      )}
    </header>
  );
}
