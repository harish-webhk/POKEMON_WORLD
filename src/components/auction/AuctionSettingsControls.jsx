import {
  AUCTION_COUNTS,
  AUCTION_EXTENDED_TIMERS,
  BATTLE_FIRST_TO_OPTIONS,
  STARTING_COIN_PRESETS,
  TEAM_SIZE_PRESETS,
  summarizeAuctionSettings,
} from '../../utils/auctionConfig.js';

function PillButton({ active, disabled, onClick, children }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`px-3 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
        active
          ? 'bg-amber-400 text-slate-950 shadow-[0_0_16px_rgba(251,191,36,0.35)]'
          : 'bg-[#0B0F17] border border-slate-800 text-slate-300 hover:border-slate-600'
      }`}
    >
      {children}
    </button>
  );
}

function ToggleRow({ label, hint, checked, disabled, onChange }) {
  return (
    <div className="flex items-center justify-between gap-4 py-1.5">
      <div className="min-w-0">
        <div className="text-xs font-bold text-slate-100">{label}</div>
        <div className="text-[11px] text-slate-400">{hint}</div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative w-11 h-6 rounded-full transition-colors shrink-0 cursor-pointer disabled:opacity-45 ${
          checked ? 'bg-amber-400' : 'bg-slate-800 border border-slate-700'
        }`}
      >
        <span
          className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
            checked ? 'translate-x-5' : 'translate-x-0'
          }`}
        />
      </button>
    </div>
  );
}

export default function AuctionSettingsControls({
  settings,
  onChange,
  poolLabel = 'All Pokémon',
  readOnly = false,
  validationErrors = [],
}) {
  const summary = summarizeAuctionSettings(settings, poolLabel);

  return (
    <div className="space-y-4">
      {/* Battle Format: Best of 3 / 5 / 10 */}
      <div className="space-y-1.5 text-center">
        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
          Best Of
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          {BATTLE_FIRST_TO_OPTIONS.map((opt) => (
            <PillButton
              key={opt.value}
              active={Number(settings.battle_first_to) === opt.value}
              disabled={readOnly}
              onClick={() => onChange({ battle_first_to: opt.value })}
            >
              {opt.label}
            </PillButton>
          ))}
        </div>
      </div>

      {/* Bid Timer: 10s / 15s / 20s / 30s / 45s / 60s */}
      <div className="space-y-1.5 text-center">
        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
          Bid Timer
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          {AUCTION_EXTENDED_TIMERS.map((secs) => (
            <PillButton
              key={secs}
              active={Number(settings.bid_duration_seconds) === secs}
              disabled={readOnly}
              onClick={() => onChange({ bid_duration_seconds: secs })}
            >
              {secs}s
            </PillButton>
          ))}
        </div>
      </div>

      {/* Auction Rule Toggles */}
      <div className="rounded-xl bg-[#0B0F17]/90 border border-slate-800 px-3.5 py-2.5 divide-y divide-slate-800/70">
        <ToggleRow
          label="Hidden Stat Mode"
          hint="Stats revealed after you lock pick"
          checked={Boolean(settings.hidden_stat_mode)}
          disabled={readOnly}
          onChange={(val) => onChange({ hidden_stat_mode: val })}
        />
        <ToggleRow
          label="Rebid Ties"
          hint="Ties trigger a rebid instead of skip"
          checked={Boolean(settings.rebid_ties)}
          disabled={readOnly}
          onChange={(val) => onChange({ rebid_ties: val })}
        />
        <ToggleRow
          label="Coin Rewards"
          hint="Award coins for winning battle rounds"
          checked={Boolean(settings.coin_rewards)}
          disabled={readOnly}
          onChange={(val) => onChange({ coin_rewards: val })}
        />
      </div>

      {/* Starting Coins */}
      <div className="space-y-2 text-center">
        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
          Starting Coins
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          {STARTING_COIN_PRESETS.map((coins) => (
            <PillButton
              key={coins}
              active={Number(settings.starting_budget) === coins}
              disabled={readOnly}
              onClick={() => onChange({ starting_budget: coins })}
            >
              {coins.toLocaleString()}
            </PillButton>
          ))}
        </div>
      </div>

      {/* Required Pokémon Per Player (Team Size) & Total Pokémon in Auction */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-2 text-center">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Required Pokémon per Player
          </div>
          <div
            role="group"
            aria-label="Required Pokémon per player"
            className="flex flex-wrap items-center justify-center gap-1.5"
          >
            {TEAM_SIZE_PRESETS.map((sz) => (
              <PillButton
                key={sz}
                active={Number(settings.team_size ?? 3) === sz}
                disabled={readOnly}
                onClick={() => onChange({ team_size: sz })}
              >
                {sz}
              </PillButton>
            ))}
          </div>
        </div>

        <div className="space-y-2 text-center">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Total Pokémon in Auction
          </div>
          <div
            role="group"
            aria-label="Total Pokémon in auction"
            className="flex flex-wrap items-center justify-center gap-1.5"
          >
            {AUCTION_COUNTS.map((cnt) => (
              <PillButton
                key={cnt}
                active={Number(settings.auction_count) === cnt}
                disabled={readOnly}
                onClick={() => onChange({ auction_count: cnt })}
              >
                {cnt}
              </PillButton>
            ))}
          </div>
        </div>
      </div>

      {/* Compact Settings Summary */}
      <div className="rounded-xl bg-[#0B0F17]/95 border border-slate-800/90 px-4 py-3 text-center space-y-1">
        <div className="text-[10px] font-black uppercase tracking-widest text-slate-400">
          Settings Summary
        </div>
        <p className="text-[11px] text-slate-300 leading-relaxed">
          Pool: <strong className="text-slate-100">{summary.pool}</strong> · Bid:{' '}
          <strong className="text-slate-100">{summary.bidTimer}</strong> ·{' '}
          <strong className="text-slate-100">{summary.battleFormat}</strong> · Coins:{' '}
          <strong className="text-amber-300">{summary.coins}</strong> · Team Size:{' '}
          <strong className="text-emerald-300">{summary.teamSize}/player</strong> · Auction Pool:{' '}
          <strong className="text-slate-100">{summary.auctions}</strong> · Hidden Stat:{' '}
          <strong className="text-slate-100">{summary.hiddenStat}</strong> · Rebid:{' '}
          <strong className="text-slate-100">{summary.rebid}</strong> · Rewards:{' '}
          <strong className="text-slate-100">{summary.coinRewards}</strong>
        </p>
      </div>

      {validationErrors.length > 0 && (
        <div
          role="alert"
          className="rounded-xl bg-rose-500/15 border border-rose-500/40 px-3.5 py-2.5 text-xs text-rose-200 text-center"
        >
          {validationErrors[0]}
        </div>
      )}
    </div>
  );
}
