import { BookOpen, Compass, Crown, User, Users } from 'lucide-react';

const TABS = [
  { label: 'Home', icon: Compass, route: 'home', matches: (route) => route === 'home' },
  {
    label: 'Pokédex',
    icon: BookOpen,
    route: 'pokedex',
    matches: (route) => route === 'pokedex' || route === 'detail',
  },
  { label: 'My Pokémon', icon: Crown, route: 'squad', matches: (route) => route === 'squad' },
  {
    label: 'Friends',
    icon: Users,
    route: 'community',
    matches: (route) => route === 'community' || route === 'friends-chat',
  },
  { label: 'Profile', icon: User, route: 'profile', matches: (route) => route === 'profile' },
];

const FULLSCREEN_GAMEPLAY_ROUTES = new Set([
  'catch',
  'battle',
  'arena-3d',
  'raid',
  'gauntlet',
]);

export default function MobileBottomNav({ route, onNavigate }) {
  if (FULLSCREEN_GAMEPLAY_ROUTES.has(route)) {
    return null;
  }

  return (
    <nav
      aria-label="Mobile navigation"
      data-testid="mobile-bottom-nav"
      className="fixed bottom-0 left-0 right-0 z-40 grid grid-cols-5 items-center border-t border-cyan-500/20 bg-slate-950/95 px-1 py-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] backdrop-blur-md md:hidden"
    >
      {TABS.map(({ label, icon: Icon, route: targetRoute, matches }) => {
        const active = matches(route);
        return (
          <button
            key={label}
            type="button"
            data-nav-slot={label}
            aria-current={active ? 'page' : undefined}
            onClick={() => onNavigate(targetRoute)}
            className={`relative flex min-h-12 min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl px-0.5 text-[10px] font-bold whitespace-nowrap transition-colors ${
              active ? 'text-cyan-400' : 'text-slate-400 hover:text-cyan-300'
            }`}
          >
            {active && (
              <span
                aria-hidden="true"
                className="absolute top-0 h-0.5 w-8 rounded-full bg-cyan-400 shadow-[0_0_10px_rgba(34,211,238,0.8)]"
              />
            )}
            <Icon className="h-4 w-4" />
            <span>{label}</span>
          </button>
        );
      })}
    </nav>
  );
}
