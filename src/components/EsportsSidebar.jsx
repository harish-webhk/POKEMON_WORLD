import { useState } from 'react';
import {
  ArrowLeftRight,
  BookOpen,
  ChevronLeft,
  Compass,
  Dna,
  Flame,
  Gavel,
  Grid3x3,
  HelpCircle,
  History,
  Home,
  Info,
  Layers,
  LayoutGrid,
  Menu,
  PackageOpen,
  Swords,
  Trophy,
  UserCheck,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { getAvatarUrl } from '../data/avatars.js';
import { useAuth } from '../hooks/useAuth.jsx';
import { usePokemonStorage } from '../hooks/usePokemonStorage.jsx';
import { useProgression } from '../hooks/useProgression.jsx';
import { useSidebarState } from '../hooks/useSidebarState.js';
import { playSound } from '../services/soundManager.js';
import GlobalSoundControl from './GlobalSoundControl.jsx';
import TradeNotificationBell from './exchange/TradeNotificationBell.jsx';

export const ESPORTS_SIDEBAR_ITEMS = [
  { id: 'home', label: 'HOME', route: 'home', icon: Home },
  { id: 'pokedex', label: 'POKÉDEX', route: 'pokedex', icon: BookOpen },
  { id: 'detail', label: 'DETAILS', route: 'detail', icon: Info },
  { id: 'draft-hub', label: 'DRAFT', route: 'draft-hub', icon: Swords },
  { id: 'auction-hub', label: 'AUCTION', route: 'auction-hub', icon: Gavel },
  { id: 'arena-3d', label: 'ARENA 3D', route: 'arena-3d', icon: Zap },
  { id: 'scale', label: 'SCALE', route: 'scale', icon: Flame },
  { id: 'gauntlet', label: 'GAUNTLET', route: 'gauntlet', icon: Trophy },
  { id: 'pokequiz', label: 'POKÉQUIZ', route: 'pokequiz', icon: HelpCircle },
  { id: 'fusion', label: 'POKÉFUSION LAB', route: 'fusion', icon: Dna },
  { id: 'catch', label: 'POKÉMON CATCH', route: 'catch', icon: Compass },
  { id: 'squad', label: 'MY SQUAD', route: 'squad', icon: Layers },
  { id: 'exchange', label: 'POKÉEXCHANGE', route: 'exchange', icon: ArrowLeftRight },
  { id: 'pokepacks', label: 'POKÉPACKS', route: 'pokepacks', icon: PackageOpen },
  { id: 'pokegrid', label: 'POKÉGRID', route: 'pokegrid', icon: Grid3x3 },
  { id: 'profile', label: 'TRAINER PROFILE', route: 'profile', icon: UserCheck },
  { id: 'community', label: 'COMMUNITY', route: 'community', icon: Users },
  { id: 'history', label: 'DRAFT HISTORY', route: 'history', icon: History },
];

export default function EsportsSidebar({
  activeId = 'home',
  onNavigate,
  onOpenHistory,
  onMoreGames,
}) {
  const { profile, isRegistered, activeTrainer } = useAuth();
  const { bundle } = useProgression();
  const { activeSquad } = usePokemonStorage();
  const { collapsed, toggleCollapsed } = useSidebarState();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const resolvedName =
    activeTrainer?.displayName || profile?.display_name || 'Trainer_4821';
  const avatarSrc = getAvatarUrl(activeTrainer?.avatarKey, activeTrainer?.avatarUrl);
  const trainerLevel = Number(bundle?.progression?.level || 1);

  const handleNav = (route, param) => {
    setMobileMenuOpen(false);
    playSound('ui.sidebar.select', { forceGesture: true });
    onNavigate?.(route, param);
  };

  const handleHistory = () => {
    setMobileMenuOpen(false);
    if (onOpenHistory) {
      onOpenHistory();
      return;
    }
    if (typeof window !== 'undefined') {
      try {
        window.sessionStorage.setItem('poke_focus_draft_history', '1');
      } catch {
        // Ignore storage errors
      }
      window.dispatchEvent(new CustomEvent('poke-focus-draft-history'));
    }
    onNavigate?.('profile');
  };

  const handleMore = () => {
    setMobileMenuOpen(false);
    if (onMoreGames) {
      onMoreGames();
    } else {
      onNavigate?.('home');
    }
  };

  const renderContent = ({ forceExpanded = false, includeToggle = true } = {}) => {
    const isCollapsed = forceExpanded ? false : collapsed;

    return (
      <div
        className={`flex flex-col h-full justify-between gap-4 transition-[padding] duration-200 ${
          isCollapsed ? 'px-2 py-3.5 items-center' : 'px-3 py-4'
        }`}
      >
        <div className={`space-y-4 w-full ${isCollapsed ? 'flex flex-col items-center' : ''}`}>
          {/* Top Branding & Collapse/Expand Toggle */}
          <div
            className={`relative flex w-full ${
              isCollapsed
                ? 'flex-col items-center gap-2.5'
                : 'items-start justify-center pt-0.5 pb-1'
            }`}
          >
            {includeToggle && (
              <button
                type="button"
                onClick={toggleCollapsed}
                data-testid="sidebar-toggle-btn"
                aria-expanded={!isCollapsed}
                aria-label={isCollapsed ? 'Expand sidebar navigation' : 'Collapse sidebar navigation'}
                title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                className={`esports-sidebar-toggle shrink-0 ${
                  isCollapsed ? 'order-1' : 'absolute top-0 right-0 z-10'
                }`}
              >
                <Menu className="w-4 h-4 shrink-0" />
                {!isCollapsed && <ChevronLeft className="w-3 h-3 shrink-0 opacity-75" />}
              </button>
            )}

            <button
              type="button"
              onClick={() => handleNav('home')}
              title={isCollapsed ? 'Poké Legends — Home' : 'Pokémon Draft Arena — Home'}
              aria-label="Poké Legends Home"
              className={`cursor-pointer group transition-all duration-200 ${
                isCollapsed
                  ? 'order-2 flex items-center justify-center w-11 h-11 bg-transparent border-0'
                  : 'flex items-center justify-center w-full pt-1 bg-transparent border-0'
              }`}
            >
              {isCollapsed ? (
                <img
                  src="/images/poke-legends-mark.png"
                  alt="Poké Legends"
                  width="44"
                  height="51"
                  decoding="async"
                  className="w-10 h-auto object-contain select-none transition-transform duration-200 group-hover:scale-105 drop-shadow-[0_0_10px_rgba(32,230,240,0.28)]"
                />
              ) : (
                <>
                  <img
                    src="/images/poke-legends-logo.png"
                    alt="Poké Legends — Draft · Auction · 3D"
                    width="112"
                    height="129"
                    decoding="async"
                    className="w-[108px] h-auto object-contain select-none transition-transform duration-200 group-hover:scale-[1.03] drop-shadow-[0_0_14px_rgba(32,230,240,0.24)]"
                  />
                  <span className="sr-only">POKÉ LEGENDS — POKÉDRAFT · ARENA</span>
                </>
              )}
            </button>
          </div>

          <nav aria-label="Primary sidebar navigation" className="space-y-1 w-full">
            {ESPORTS_SIDEBAR_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = item.id === activeId;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (item.id === 'history') {
                      handleHistory();
                    } else {
                      handleNav(item.route);
                    }
                  }}
                  title={isCollapsed ? item.label : undefined}
                  aria-label={item.label}
                  aria-current={isActive ? 'page' : undefined}
                  className={`esports-nav-item ${isActive ? 'is-active' : ''} ${
                    isActive && item.id === 'fusion'
                      ? '!bg-gradient-to-r !from-cyan-500/25 !via-indigo-500/20 !to-purple-500/30 !border-purple-400/70 !shadow-[0_0_18px_rgba(168,85,247,0.35)]'
                      : isActive && item.id === 'pokepacks'
                        ? '!bg-gradient-to-r !from-amber-500/25 !to-orange-500/25 !border-amber-400/75 !text-amber-200 !shadow-[0_0_18px_rgba(245,158,11,0.3)]'
                        : isActive && item.id === 'pokegrid'
                          ? '!bg-gradient-to-r !from-emerald-500/25 !to-cyan-500/25 !border-emerald-400/75 !text-emerald-200 !shadow-[0_0_18px_rgba(16,185,129,0.3)]'
                          : isActive && item.id === 'exchange'
                            ? '!bg-gradient-to-r !from-violet-500/25 !to-cyan-500/25 !border-violet-400/75 !text-violet-100 !shadow-[0_0_18px_rgba(139,92,246,0.35)]'
                            : ''
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="esports-nav-label truncate">{item.label}</span>
                  {item.id === 'squad' && !isCollapsed && (
                    <span className="ml-auto px-1.5 py-0.5 rounded bg-cyan-500/20 border border-cyan-400/45 font-mono-num text-[9px] font-black text-cyan-200">
                      {activeSquad.length}/6
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div
          className={`space-y-2.5 pt-3 border-t border-slate-800/80 w-full ${
            isCollapsed ? 'flex flex-col items-center' : ''
          }`}
        >
          <TradeNotificationBell
            variant="sidebar"
            compact={isCollapsed}
            onOpenReceipt={(receiptId) => handleNav('exchange', `receipt/${receiptId}`)}
          />

          <button
            type="button"
            onClick={() => handleNav('profile')}
            title={
              isCollapsed
                ? `${profile?.username ? `@${profile.username}` : resolvedName} · Lv.${trainerLevel}`
                : undefined
            }
            aria-label={`Trainer profile: ${resolvedName}, Level ${trainerLevel}`}
            className={`rounded-xl bg-slate-900/90 border border-slate-800 hover:border-[#20E6F0]/55 flex items-center text-left transition-all cursor-pointer ${
              isCollapsed ? 'w-10 h-10 p-1 justify-center' : 'w-full p-2 gap-2'
            }`}
          >
            <img
              src={avatarSrc}
              alt={resolvedName}
              className={`rounded-lg bg-[#080C15] p-0.5 object-contain border border-cyan-400/35 shrink-0 ${
                isCollapsed ? 'w-7 h-7' : 'w-8 h-8'
              }`}
            />
            {!isCollapsed && (
              <div className="min-w-0 flex-1">
                <div className="text-[11px] font-bold text-white truncate">
                  {profile?.username ? `@${profile.username}` : resolvedName}
                </div>
                <div className="flex items-center gap-1.5 mt-0.5">
                  <span className="px-1.5 py-0.5 rounded bg-amber-400/20 border border-amber-400/45 font-mono-num text-[9px] font-black text-amber-300">
                    Lv.{trainerLevel}
                  </span>
                  <span className="text-[10px] text-slate-400">
                    {isRegistered ? 'Trainer' : 'Guest'}
                  </span>
                </div>
              </div>
            )}
          </button>

          {!isRegistered && !isCollapsed && (
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => handleNav('login')}
                className="py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-[10px] font-bold text-slate-200 hover:border-cyan-400/60 cursor-pointer"
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => handleNav('register')}
                className="py-1.5 rounded-lg bg-amber-400 text-slate-950 text-[10px] font-black hover:bg-amber-300 cursor-pointer"
              >
                Register
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={handleMore}
            title={isCollapsed ? 'More Games' : undefined}
            aria-label="More Games"
            className={`more-games-button flex items-center justify-center transition-all ${
              isCollapsed ? 'w-10 h-10 p-0' : 'w-full gap-1.5'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
            {!isCollapsed && <span>More Games</span>}
          </button>
        </div>
      </div>
    );
  };

  return (
    <>
      <aside
        className={`esports-sidebar hidden lg:flex ${collapsed ? 'is-collapsed' : ''}`}
        data-collapsed={collapsed ? 'true' : 'false'}
        aria-label="Main Sidebar"
      >
        {renderContent({ includeToggle: true })}
      </aside>

      <div className="lg:hidden relative z-30 flex items-center justify-between gap-3 px-4 py-3 border-b border-cyan-400/20 bg-[#0A0F1A]/90 backdrop-blur-md">
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          aria-label="Open navigation menu"
          className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-900 border border-cyan-400/35 text-xs font-bold text-cyan-200 cursor-pointer"
        >
          <Menu className="w-4 h-4 text-[#20E6F0]" />
          <span>MENU</span>
        </button>

        <button
          type="button"
          onClick={() => handleNav('home')}
          aria-label="Poké Legends Home"
          className="inline-flex items-center gap-2 cursor-pointer group shrink-0"
        >
          <img
            src="/images/poke-legends-mark.png"
            alt="Poké Legends"
            width="36"
            height="41"
            decoding="async"
            className="h-9 w-auto object-contain select-none drop-shadow-[0_0_8px_rgba(32,230,240,0.24)] transition-transform duration-200 group-hover:scale-105"
          />
          <span className="hidden sm:inline font-display text-sm font-black uppercase tracking-tight text-white">
            POKÉ <span className="text-amber-300">LEGENDS</span>
          </span>
        </button>

        <div className="flex items-center gap-2">
          <TradeNotificationBell
            variant="header"
            onOpenReceipt={(receiptId) => handleNav('exchange', `receipt/${receiptId}`)}
          />
          <GlobalSoundControl />
          <button
            type="button"
            onClick={() => handleNav('profile')}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-[11px] font-bold text-white cursor-pointer"
          >
            <img src={avatarSrc} alt="" className="w-4 h-4 object-contain" />
            <span className="font-mono-num text-amber-300">Lv.{trainerLevel}</span>
          </button>
        </div>
      </div>

      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-black/75 backdrop-blur-sm"
            aria-hidden="true"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside
            aria-label="Mobile navigation drawer"
            className="relative z-10 w-64 max-w-[82vw] h-full bg-[#0A0F1B] border-r border-cyan-400/30 shadow-2xl overflow-y-auto"
          >
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close navigation menu"
              className="absolute top-3 right-3 z-20 p-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-300 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
            {renderContent({ forceExpanded: true, includeToggle: false })}
          </aside>
        </div>
      )}
    </>
  );
}
