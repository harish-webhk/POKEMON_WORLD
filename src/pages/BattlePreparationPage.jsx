import { CheckCircle2, Clock, Crown, LogOut, Radio, Shield, Swords } from 'lucide-react';
import ArenaHeroBackdrop from '../components/ArenaHeroBackdrop.jsx';
import BackButton from '../components/BackButton.jsx';
import PrimaryActionDock from '../components/ui/PrimaryActionDock.tsx';
import PokemonImage from '../components/PokemonImage.jsx';
import PokemonTypes, { TypeBadge } from '../components/PokemonTypes.jsx';
import { getAvatarUrl } from '../data/avatars.js';

export default function BattlePreparationPage({
  battle,
  profileA = {},
  profileB = {},
  currentUserId,
  onNavigate,
  onBack = null,
  onExit = null,
  backLabel = 'Back',
  backFallbackRoute = 'comparison',
  backFallbackParam = null,
  hideBackButton = false,
  hideBackdrop = false,
}) {
  const bm = battle.battleMatch;
  const isPrep = bm?.phase === 'preparation';
  const isLeadSelection = bm?.phase === 'lead_selection';
  const mySelectedLeadSlot = battle.myAction?.action_type === 'lead'
    ? battle.myAction.target_slot_number
    : null;

  const teamATrainer = profileA.display_name || profileA.username || 'Player 1 (Host)';
  const teamBTrainer = profileB.display_name || profileB.username || 'Player 2';

  const renderRosterSide = ({ side, trainerName, profile, slots, isMine }) => {
    const isBlue = side === 'A';
    return (
      <section
        className={`rounded-2xl bg-[#111827]/95 backdrop-blur border p-4 sm:p-5 space-y-4 ${
          isBlue ? 'border-sky-500/40' : 'border-rose-500/40'
        }`}
      >
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-800">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={getAvatarUrl(profile.avatar_key, profile.avatar_url)}
              alt={trainerName}
              className="w-12 h-12 rounded-xl bg-[#0B0F17] border border-slate-800 p-1 object-contain shrink-0"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span
                  className={`text-[10px] font-black uppercase tracking-widest ${
                    isBlue ? 'text-sky-300' : 'text-rose-300'
                  }`}
                >
                  Team {side}
                </span>
                {side === 'A' && <Crown className="w-3 h-3 text-amber-300" />}
                {isMine && (
                  <span className="px-1.5 py-0.5 rounded bg-slate-800 text-[9px] font-bold text-slate-200">
                    YOU
                  </span>
                )}
              </div>
              <h2 className="font-display text-lg font-extrabold text-slate-50 truncate">
                {trainerName}
              </h2>
            </div>
          </div>

          <span className="px-2.5 py-1 rounded-lg bg-[#0B0F17] border border-slate-800 font-mono-num text-xs font-bold text-amber-300">
            {slots.length} Pokémon
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {slots.map((slot) => {
            const picked = isMine && mySelectedLeadSlot === slot.slot_number;
            const stats = slot.base_stats || {};
            const moves = Array.isArray(slot.moves) ? slot.moves : [];
            const canPick = isLeadSelection && isMine && !battle.actionLoading;

            return (
              <div
                key={slot.id || slot.slot_number}
                className={`rounded-xl bg-[#0B0F17] border p-3 space-y-2.5 transition-all ${
                  picked
                    ? 'border-emerald-400 ring-2 ring-emerald-400/30'
                    : isMine && isLeadSelection
                      ? 'border-slate-700 hover:border-amber-400/60'
                      : 'border-slate-800'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <PokemonImage
                    officialArtworkUrl={slot.artwork_url}
                    frontSpriteUrl={slot.sprite_url}
                    alt={slot.pokemon_name}
                    className="w-14 h-14 shrink-0"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-display text-xs font-bold text-slate-100 truncate">
                        #{slot.slot_number} {slot.pokemon_name}
                      </span>
                      <span className="font-mono-num text-[10px] font-bold text-emerald-300 shrink-0">
                        HP {slot.max_hp}
                      </span>
                    </div>
                    <PokemonTypes
                      primaryType={slot.primary_type}
                      secondaryType={slot.secondary_type}
                      size="sm"
                    />
                    <div className="text-[10px] text-slate-400 truncate">
                      Ability: <strong className="text-slate-200">{slot.ability_display_name}</strong>{' '}
                      <span className={slot.ability_supported ? 'text-emerald-300' : 'text-slate-500'}>
                        ({slot.ability_supported ? 'Active' : 'Display'})
                      </span>
                    </div>
                  </div>
                </div>

                {/* Base Stats */}
                <div className="grid grid-cols-6 gap-1 text-center font-mono-num text-[9px] bg-slate-900/80 rounded-lg p-1.5 border border-slate-800/80">
                  <div>
                    <div className="text-slate-500">HP</div>
                    <div className="text-slate-200 font-bold">{stats.hp ?? '-'}</div>
                  </div>
                  <div>
                    <div className="text-slate-500">ATK</div>
                    <div className="text-slate-200 font-bold">{stats.attack ?? '-'}</div>
                  </div>
                  <div>
                    <div className="text-slate-500">DEF</div>
                    <div className="text-slate-200 font-bold">{stats.defense ?? '-'}</div>
                  </div>
                  <div>
                    <div className="text-slate-500">SPA</div>
                    <div className="text-slate-200 font-bold">{stats.special_attack ?? '-'}</div>
                  </div>
                  <div>
                    <div className="text-slate-500">SPD</div>
                    <div className="text-slate-200 font-bold">{stats.special_defense ?? '-'}</div>
                  </div>
                  <div>
                    <div className="text-slate-500">SPE</div>
                    <div className="text-slate-200 font-bold">{stats.speed ?? '-'}</div>
                  </div>
                </div>

                {/* Available Moves */}
                <div className="space-y-1">
                  <div className="text-[9px] font-bold uppercase tracking-wider text-slate-500">
                    Moveset ({moves.length})
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    {moves.map((mv, idx) => (
                      <div
                        key={`${mv.id}-${idx}`}
                        className="rounded bg-slate-900/90 border border-slate-800 px-1.5 py-1 flex items-center justify-between gap-1 text-[10px]"
                      >
                        <span className="text-slate-200 truncate">{mv.display_name}</span>
                        <TypeBadge type={mv.type_name} size="sm" />
                      </div>
                    ))}
                  </div>
                </div>

                {isMine && isLeadSelection && (
                  <button
                    type="button"
                    disabled={!canPick}
                    onClick={() => battle.chooseLead(slot.slot_number)}
                    className={`w-full py-1.5 rounded-lg text-[11px] font-bold uppercase tracking-wider transition-colors cursor-pointer disabled:opacity-50 ${
                      picked
                        ? 'bg-emerald-400 text-slate-950'
                        : 'bg-amber-400 text-slate-950 hover:bg-amber-300'
                    }`}
                  >
                    {picked ? 'Selected Opening Lead ✓' : `Select as Lead (#${slot.slot_number})`}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </section>
    );
  };

  return (
    <div className="relative min-h-[calc(100dvh-4.5rem)] overflow-x-clip">
      {!hideBackdrop && (
        <ArenaHeroBackdrop imageUrl="/images/bg-arena-ensemble.jpg" opacityClass="opacity-[0.22]" />
      )}

      <div className="relative z-20 max-w-[1440px] mx-auto px-4 sm:px-6 py-6 pl-dock-clearance space-y-6">
        {/* Top VS Banner */}
        <section className="rounded-2xl bg-[#111827]/95 backdrop-blur border-2 border-amber-400/50 p-5 sm:p-6 shadow-2xl">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-2 text-xs font-black uppercase tracking-widest text-amber-300">
                <Swords className="w-4 h-4" />
                {isPrep ? 'Battle Preparation · Team Inspection' : 'VS Clash · Select Your Opening Pokémon'}
              </div>
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-50 flex flex-wrap items-center gap-3">
                <span className="text-sky-300">{teamATrainer}</span>
                <span className="animate-battle-enter-left px-3 py-1 rounded-xl bg-amber-400 text-slate-950 font-black text-base shadow-[0_0_24px_rgba(251,191,36,0.45)]">
                  VS
                </span>
                <span className="text-rose-300">{teamBTrainer}</span>
              </h1>
              <p className="text-xs text-slate-300">
                {isPrep
                  ? 'Review both trainers’ 6-Pokémon rosters, stats, abilities, and database-verified movesets before locking in your opening lead.'
                  : 'Both trainers choose their opening Pokémon secretly. Combat begins automatically once both leads are locked in!'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              {!hideBackButton && (
                <BackButton
                  label={backLabel}
                  fallbackRoute={backFallbackRoute}
                  fallbackParam={backFallbackParam}
                  onClick={onBack || undefined}
                  onNavigate={onNavigate}
                />
              )}
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#0B0F17] border border-slate-800 text-xs font-semibold text-emerald-300">
                <Radio className="w-3.5 h-3.5" />
              {battle.realtimeStatus === 'SUBSCRIBED' ? 'Realtime Synced' : 'Live Sync'}
              </span>
              {(onExit || onNavigate) && (
                <button
                  type="button"
                  onClick={() => (onExit ? onExit() : onNavigate('home'))}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs font-bold text-rose-200 hover:bg-rose-500/25 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Exit
                </button>
              )}

              {!isPrep && (
                <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#0B0F17] border border-slate-800 text-xs">
                  {mySelectedLeadSlot ? (
                    <span className="inline-flex items-center gap-1.5 text-emerald-300 font-semibold">
                      <CheckCircle2 className="w-4 h-4" />
                      Your Lead (#{mySelectedLeadSlot}) Locked ·{' '}
                      {battle.opponentSubmitted ? 'Starting Battle...' : 'Waiting for Opponent'}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-amber-300 font-semibold">
                      <Clock className="w-4 h-4" />
                      Choose your opening Pokémon below
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>
        </section>

        {battle.error && (
          <div role="alert" className="rounded-xl bg-rose-500/15 border border-rose-500/40 p-3 text-xs text-rose-200">
            {battle.error}
          </div>
        )}

        {/* Side-by-Side 6-Pokémon Preparation Rosters */}
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
          {renderRosterSide({
            side: 'A',
            trainerName: teamATrainer,
            profile: profileA,
            slots: battle.teamASlots,
            isMine: currentUserId === bm?.team_a_player_id,
          })}
          {renderRosterSide({
            side: 'B',
            trainerName: teamBTrainer,
            profile: profileB,
            slots: battle.teamBSlots,
            isMine: currentUserId === bm?.team_b_player_id,
          })}
        </div>

        <div className="text-center text-[11px] text-slate-400 flex items-center justify-center gap-1.5">
          <Shield className="w-3.5 h-3.5 text-emerald-300" />
          Server-authoritative 6v6 combat: all moves, stats, abilities, and HP are verified on the database.
        </div>
        <PrimaryActionDock
          dockTestId="battle-prep-action-dock"
          testId="proceed-to-lead-selection-btn"
          variant={isPrep ? 'emerald' : 'amber'}
          disabled={!isPrep || battle.actionLoading}
          loading={isPrep && battle.actionLoading}
          loadingLabel="STARTING VS..."
          label={isPrep ? 'PROCEED TO LEAD SELECTION ▶' : 'SELECT YOUR OPENING LEAD ABOVE'}
          disabledLabel={
            isPrep
              ? 'STARTING VS...'
              : mySelectedLeadSlot
                ? battle.opponentSubmitted
                  ? `LEAD #${mySelectedLeadSlot} LOCKED · STARTING BATTLE...`
                  : `LEAD #${mySelectedLeadSlot} LOCKED · WAITING FOR OPPONENT`
                : 'SELECT YOUR OPENING POKÉMON LEAD ABOVE'
          }
          icon={<Swords className="w-4 h-4" />}
          onClick={isPrep ? () => battle.enterLeadSelection() : undefined}
        />
      </div>
    </div>
  );
}
