import {
  ArrowLeftRight,
  Compass,
  Dna,
  DoorOpen,
  Flame,
  Gavel,
  Grid3x3,
  Home,
  Layers,
  LayoutGrid,
  LogIn,
  LogOut,
  PackageOpen,
  Shield,
  Swords,
  UserCheck,
} from 'lucide-react';
import { getAvatarUrl } from '../data/avatars.js';
import { useAuth } from '../hooks/useAuth.jsx';
import { useProgression } from '../hooks/useProgression.jsx';
import { playSound } from '../services/soundManager.js';
import GlobalSoundControl from './GlobalSoundControl.jsx';
import TradeNotificationBell from './exchange/TradeNotificationBell.jsx';

const AUCTION_ROUTES = new Set(['auction-hub', 'auction', 'lobby']);
const DRAFT_ROUTES = new Set([
  'draft-hub',
  'setup',
  'matchup',
  'draft',
  'comparison',
  'battle',
  'battle-results',
]);
const ACTIVE_ROOM_ROUTES = new Set([
  'lobby',
  'setup',
  'matchup',
  'draft',
  'comparison',
  'auction',
  'team',
  'team-compare',
  'battle',
  'battle-results',
]);

export default function Navbar({
  currentRoute,
  onNavigate,
  activePokemonId,
  activeRoomId,
}) {
  const { isRegistered, isGuest, activeTrainer, profile, needsOnboarding } = useAuth();
  const { bundle, starterPending, pendingMilestones } = useProgression();
  const trainerLevel = Number(bundle?.progression?.level || 1);
  const hasPendingReward = Boolean(starterPending || pendingMilestones?.length > 0);
  const minimalDraftHeader =
    currentRoute === 'draft-hub' || currentRoute === 'draft-local';

  const handleNavClick = (fn) => {
    playSound('navigate', { forceGesture: true });
    fn();
  };

  const navItems = [
    {
      id: 'home',
      label: 'Home',
      icon: Home,
      isActive: currentRoute === 'home',
      onClick: () => onNavigate('home'),
    },
    {
      id: 'pokedex',
      label: 'Pokédex',
      icon: LayoutGrid,
      isActive: currentRoute === 'pokedex',
      onClick: () => onNavigate('pokedex'),
    },
    {
      id: 'detail',
      label: 'Pokémon Details',
      icon: Shield,
      isActive: currentRoute === 'detail',
      onClick: () => onNavigate('detail', activePokemonId || null),
    },
    {
      id: 'auction-hub',
      label: 'Pokémon Auction',
      icon: Gavel,
      isActive: AUCTION_ROUTES.has(currentRoute),
      onClick: () => onNavigate('auction-hub'),
    },
    {
      id: 'draft-hub',
      label: 'PokéDraft',
      icon: Swords,
      isActive: DRAFT_ROUTES.has(currentRoute),
      onClick: () => onNavigate('draft-hub'),
    },
    {
      id: 'arena-3d',
      label: 'Arena 3D',
      icon: Swords,
      isActive: currentRoute === 'arena-3d' || currentRoute === 'arena-2d',
      onClick: () => onNavigate('arena-3d'),
    },
    {
      id: 'scale',
      label: 'Pokémon Scale',
      icon: Flame,
      isActive: currentRoute === 'scale',
      onClick: () => onNavigate('scale'),
    },
    {
      id: 'fusion',
      label: 'Fusion Lab',
      icon: Dna,
      isActive: currentRoute === 'fusion',
      onClick: () => onNavigate('fusion'),
    },
    {
      id: 'catch',
      label: 'Pokémon Catch',
      icon: Compass,
      isActive: currentRoute === 'catch',
      onClick: () => onNavigate('catch'),
    },
    {
      id: 'squad',
      label: 'My Squad',
      icon: Layers,
      isActive: currentRoute === 'squad',
      onClick: () => onNavigate('squad'),
    },
    {
      id: 'exchange',
      label: 'PokéExchange',
      icon: ArrowLeftRight,
      isActive: currentRoute === 'exchange',
      onClick: () => onNavigate('exchange'),
    },
    {
      id: 'pokepacks',
      label: 'PokéPacks',
      icon: PackageOpen,
      isActive: currentRoute === 'pokepacks',
      onClick: () => onNavigate('pokepacks'),
    },
    {
      id: 'pokegrid',
      label: 'PokéGrid',
      icon: Grid3x3,
      isActive: currentRoute === 'pokegrid',
      onClick: () => onNavigate('pokegrid'),
    },
    ...(activeRoomId
      ? [
          {
            id: 'active-room',
            label: 'Active Room',
            icon: DoorOpen,
            badge: 'Live',
            isActive: ACTIVE_ROOM_ROUTES.has(currentRoute),
            onClick: () => onNavigate('lobby', activeRoomId),
          },
        ]
      : []),
  ];

  return (
    <header className={currentRoute === 'home' ? 'home-navbar' : 'border-b border-slate-800/90 bg-[#0D1320]/95 backdrop-blur sticky top-0 z-20'}>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3">
        {/* Native Brand Emblem */}
        <button
          type="button"
          onClick={() => handleNavClick(() => onNavigate('home'))}
          className="flex items-center gap-2.5 text-left cursor-pointer group shrink-0"
        >
          <img
            src="/images/poke-legends-mark.png"
            alt="Poké Legends"
            width="38"
            height="44"
            decoding="async"
            className="h-10 w-auto object-contain shrink-0 select-none drop-shadow-[0_0_10px_rgba(32,230,240,0.26)] transition-transform duration-200 group-hover:scale-105"
          />
          <div className="leading-tight">
            <span className="block font-display text-sm sm:text-base font-extrabold tracking-tight text-slate-50">
              {currentRoute === 'home' ? 'POKÉ LEGENDS' : 'Poké Legends'}
            </span>
            <span className="hidden sm:block text-[9px] font-bold uppercase tracking-[0.18em] text-cyan-300/80">
              Draft · Auction · 3D
            </span>
          </div>
        </button>

        {/* Primary Compact Links (hidden on PokéDraft minimal header) */}
        {!minimalDraftHeader && (
          <nav
            aria-label="Primary navigation"
            className="flex items-center gap-1.5 overflow-x-auto order-3 lg:order-2 w-full lg:w-auto pb-0.5 lg:pb-0"
          >
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavClick(item.onClick)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border whitespace-nowrap transition-colors cursor-pointer ${
                    item.isActive
                      ? 'bg-amber-400/15 text-amber-200 border-amber-400/50'
                      : 'bg-slate-900/70 text-slate-300 border-slate-800 hover:border-slate-700 hover:text-slate-100'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{item.label}</span>
                  {item.badge && (
                    <span className="px-1.5 py-0.5 rounded-md text-[9px] font-mono-num font-bold bg-emerald-400/20 text-emerald-300 border border-emerald-400/35">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        )}

        {/* Global Sound + Notifications + Exit + Profile Controls */}
        <div className="flex items-center gap-2 order-2 lg:order-3 shrink-0">
          <TradeNotificationBell
            variant="header"
            onOpenReceipt={(receiptId) => onNavigate('exchange', `receipt/${receiptId}`)}
          />
          <GlobalSoundControl />
          {currentRoute !== 'home' && (
            <button
              type="button"
              onClick={() => handleNavClick(() => onNavigate('home'))}
              title="Exit current page to Home"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs font-bold text-rose-200 hover:bg-rose-500/25 transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Exit</span>
            </button>
          )}
          {!minimalDraftHeader && (
            <>
              {isRegistered ? (
                <button
                  type="button"
                  onClick={() =>
                    handleNavClick(() => onNavigate(needsOnboarding ? 'onboarding' : 'profile'))
                  }
                  className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer ${
                    currentRoute === 'profile' || currentRoute === 'onboarding'
                      ? 'bg-amber-400/15 text-amber-200 border-amber-400/50'
                      : 'bg-slate-900 text-slate-200 border-slate-800 hover:border-slate-700'
                  }`}
                >
                  <img
                    src={getAvatarUrl(profile?.avatar_key, profile?.avatar_url)}
                    alt=""
                    className="w-5 h-5 object-contain"
                  />
                  <span>
                    {needsOnboarding
                      ? 'Finish Onboarding'
                      : profile?.username
                        ? `@${profile.username}`
                        : profile?.display_name || 'Profile'}
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-amber-400/20 border border-amber-400/45 font-mono-num text-[10px] font-black text-amber-200">
                    Lv.{trainerLevel}
                  </span>
                  {hasPendingReward && (
                    <span
                      title="Starter or Milestone Reward Available!"
                      className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"
                    />
                  )}
                  <UserCheck className="w-3.5 h-3.5 text-emerald-300" />
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  {isGuest && activeTrainer && (
                    <button
                      type="button"
                      onClick={() => handleNavClick(() => onNavigate('profile'))}
                      title="Guest Trainer Profile (Temporary Session)"
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer ${
                        currentRoute === 'profile'
                          ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400/55'
                          : 'bg-slate-900/90 text-slate-200 border-slate-700 hover:border-cyan-400/50'
                      }`}
                    >
                      <img
                        src={getAvatarUrl(activeTrainer.avatarKey, activeTrainer.avatarUrl)}
                        alt=""
                        className="w-5 h-5 object-contain"
                      />
                      <span className="max-w-[110px] truncate">{activeTrainer.displayName}</span>
                      <span className="px-1.5 py-0.5 rounded bg-amber-400/20 border border-amber-400/45 font-mono-num text-[9px] font-black text-amber-200">
                        Lv.{trainerLevel}
                      </span>
                      {hasPendingReward && (
                        <span
                          title="Starter or Milestone Reward Available!"
                          className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"
                        />
                      )}
                      <span className="px-1.5 py-0.5 rounded bg-cyan-500/20 border border-cyan-400/40 text-[9px] font-black uppercase tracking-wider text-cyan-300">
                        Guest
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleNavClick(() => onNavigate('login'))}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-xs font-semibold text-slate-200 hover:border-amber-400/50 cursor-pointer"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => handleNavClick(() => onNavigate('register'))}
                    className="px-3 py-1.5 rounded-xl bg-amber-400 text-slate-950 text-xs font-semibold hover:bg-amber-300 cursor-pointer"
                  >
                    Register
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </header>
  );
}
