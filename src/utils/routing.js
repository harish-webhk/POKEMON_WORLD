/**
 * Parse a path or legacy hash route string (`#/pokedex`, `/pokedex`, `/pokemon/6-charizard`).
 * Exported as `parseHashRoute` for full compatibility across existing callers and tests.
 */
export function parseHashRoute(
  hashOrPath = typeof window !== 'undefined' ? window.location.hash || window.location.pathname : ''
) {
  const raw = String(hashOrPath || '')
    .split('?')[0]
    .replace(/^#/, '')
    .replace(/^\/+/, '')
    .replace(/\/+$/, '');
  const [segment, param, subParam] = raw.split('/');

  if (segment === 'home' || !segment) {
    return { route: 'home', pokemonId: null, roomId: null };
  }
  if (segment === 'pokedex') {
    return { route: 'pokedex', pokemonId: null, roomId: null };
  }
  if (segment === 'pokemon') {
    const match = param ? /^(\d+)/.exec(param) : null;
    const numericId = match ? Number.parseInt(match[1], 10) : null;
    return {
      route: 'detail',
      pokemonId: Number.isInteger(numericId) && numericId > 0 ? numericId : null,
      roomId: null,
    };
  }
  if (segment === 'login') return { route: 'login', pokemonId: null, roomId: null };
  if (segment === 'register') return { route: 'register', pokemonId: null, roomId: null };
  if (segment === 'onboarding') return { route: 'onboarding', pokemonId: null, roomId: null };
  if (segment === 'profile') return { route: 'profile', pokemonId: null, roomId: null };
  if (segment === 'community') return { route: 'community', pokemonId: null, roomId: null };
  if (segment === 'friends' && param === 'chat') {
    return { route: 'friends-chat', pokemonId: null, roomId: subParam || null };
  }
  if (segment === 'trainer') return { route: 'public-profile', pokemonId: null, roomId: param || null };
  if (segment === 'character-creator') return { route: 'character-creator', pokemonId: null, roomId: null };
  if (segment === 'rooms' && param === 'create') {
    return { route: 'create-room', pokemonId: null, roomId: null };
  }
  if (segment === 'rooms' && param === 'join') {
    return { route: 'join-room', pokemonId: null, roomId: null };
  }
  if (segment === 'setup') {
    return { route: 'setup', pokemonId: null, roomId: param || subParam || null };
  }
  if (segment === 'matchup') {
    return { route: 'matchup', pokemonId: null, roomId: param || subParam || null };
  }
  if (segment === 'draft') {
    return { route: 'draft', pokemonId: null, roomId: param || subParam || null };
  }
  if (segment === 'lobby') {
    return { route: 'lobby', pokemonId: null, roomId: param || subParam || null };
  }
  if (segment === 'auction') {
    if (param === 'local') {
      return { route: 'auction-local', pokemonId: null, roomId: subParam || null };
    }
    return { route: 'auction', pokemonId: null, roomId: param || subParam || null };
  }
  if (segment === 'team') {
    return { route: 'team', pokemonId: null, roomId: param || subParam || null };
  }
  if (segment === 'team-compare') {
    return { route: 'team-compare', pokemonId: null, roomId: param || subParam || null };
  }
  if (segment === 'comparison') {
    return { route: 'comparison', pokemonId: null, roomId: param || subParam || null };
  }
  if (segment === 'auction-hub') {
    return { route: 'auction-hub', pokemonId: null, roomId: null };
  }
  if (segment === 'pokedraft' || segment === 'draft-hub') {
    if (param === 'local') {
      return { route: 'draft-local', pokemonId: null, roomId: subParam || null };
    }
    return { route: 'draft-hub', pokemonId: null, roomId: null };
  }
  if (segment === 'battle') {
    return { route: 'battle', pokemonId: null, roomId: param || subParam || null };
  }
  if (segment === 'arena-3d' || segment === 'arena-2d') {
    return { route: 'arena-3d', pokemonId: null, roomId: param || subParam || null };
  }
  if (segment === 'raid' || segment === 'pokeraid') {
    const rest = [param, subParam].filter(Boolean).join('/') || null;
    return { route: 'raid', pokemonId: null, roomId: rest };
  }
  if (segment === 'scale') {
    return { route: 'scale', pokemonId: null, roomId: param || subParam || null };
  }
  if (segment === 'gauntlet') {
    return { route: 'gauntlet', pokemonId: null, roomId: param || subParam || null };
  }
  if (segment === 'pokequiz' || segment === 'quiz') {
    return { route: 'pokequiz', pokemonId: null, roomId: param || subParam || null };
  }
  if (segment === 'fusion' || segment === 'lab' || segment === 'pokelab') {
    const rest = [param, subParam].filter(Boolean).join('/') || null;
    return { route: 'fusion', pokemonId: null, roomId: rest };
  }
  if (segment === 'pokepacks' || segment === 'packs') {
    const rest = [param, subParam].filter(Boolean).join('/') || null;
    return { route: 'pokepacks', pokemonId: null, roomId: rest };
  }
  if (segment === 'pokegrid') {
    return { route: 'pokegrid', pokemonId: null, roomId: param || subParam || null };
  }
  if (segment === 'catch') {
    return { route: 'catch', pokemonId: null, roomId: param || subParam || null };
  }
  if (segment === 'squad') {
    return { route: 'squad', pokemonId: null, roomId: param || subParam || null };
  }
  if (segment === 'exchange' || segment === 'pokeexchange') {
    const rest = [param, subParam].filter(Boolean).join('/') || null;
    return { route: 'exchange', pokemonId: null, roomId: rest };
  }
  if (segment === 'upgrade' || segment === 'pro') {
    return { route: 'upgrade', pokemonId: null, roomId: null };
  }
  if (segment === 'donate' || segment === 'support') {
    return { route: 'donate', pokemonId: null, roomId: null };
  }
  if (segment === 'about' || segment === 'about-dev' || segment === 'dev') {
    return { route: 'about', pokemonId: null, roomId: null };
  }
  if (segment === 'privacy' || segment === 'privacy-policy') {
    return { route: 'privacy', pokemonId: null, roomId: null };
  }
  if (segment === 'terms' || segment === 'terms-of-service' || segment === 'tos') {
    return { route: 'terms', pokemonId: null, roomId: null };
  }
  if (segment === 'admin') {
    return { route: 'admin', pokemonId: null, roomId: null };
  }
  if (segment === 'battle-results' || segment === 'results') {
    return { route: 'battle-results', pokemonId: null, roomId: param || subParam || null };
  }
  // Legacy retired routes gracefully redirect to Home
  if (segment === 'compare' || segment === 'intelligence') {
    return { route: 'home', pokemonId: null, roomId: null };
  }

  return { route: 'not-found', pokemonId: null, roomId: null };
}

/**
 * Resolve browser location preferring Clean History URLs (`/pokedex`, `/pokemon/6`),
 * while transparently supporting legacy `#/...` deep links.
 */
export function parseAppLocation(
  pathname = typeof window !== 'undefined' ? window.location.pathname : '/',
  hash = typeof window !== 'undefined' ? window.location.hash : ''
) {
  if (hash && /^#\/.+/.test(hash)) {
    return { ...parseHashRoute(hash), fromLegacyHash: true };
  }
  return { ...parseHashRoute(pathname), fromLegacyHash: false };
}

export function slugifyPokemonName(name = '') {
  return String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Build canonical SEO-clean URL pathname for any internal route.
 */
export function buildPathForRoute(route, param = null, slug = null) {
  switch (route) {
    case 'pokedex':
      return '/pokedex';
    case 'detail':
      if (!param) return '/pokemon';
      return slug ? `/pokemon/${param}-${slugifyPokemonName(slug)}` : `/pokemon/${param}`;
    case 'login':
      return '/login';
    case 'register':
      return '/register';
    case 'onboarding':
      return '/onboarding';
    case 'profile':
      return '/profile';
    case 'community':
      return '/community';
    case 'friends-chat':
      return param ? `/friends/chat/${encodeURIComponent(param)}` : '/friends/chat';
    case 'public-profile':
      return param ? `/trainer/${encodeURIComponent(param)}` : '/community';
    case 'character-creator':
      return '/character-creator';
    case 'create-room':
      return '/rooms/create';
    case 'join-room':
      return '/rooms/join';
    case 'auction-hub':
      return '/auction-hub';
    case 'auction-local':
      return param ? `/auction/local/${param}` : '/auction/local';
    case 'draft-hub':
      return '/pokedraft';
    case 'draft-local':
      return param ? `/pokedraft/local/${param}` : '/pokedraft/local';
    case 'setup':
      return param ? `/setup/${param}` : '/setup';
    case 'matchup':
      return param ? `/matchup/${param}` : '/matchup';
    case 'draft':
      return param ? `/draft/${param}` : '/draft';
    case 'lobby':
      return param ? `/lobby/${param}` : '/lobby';
    case 'auction':
      return param ? `/auction/${param}` : '/auction';
    case 'team':
      return param ? `/team/${param}` : '/team';
    case 'team-compare':
      return param ? `/team-compare/${param}` : '/team-compare';
    case 'comparison':
      return param ? `/comparison/${param}` : '/comparison';
    case 'battle':
      return param ? `/battle/${param}` : '/battle';
    case 'arena-3d':
    case 'arena-2d':
      return param ? `/arena-3d/${param}` : '/arena-3d';
    case 'raid':
      return param ? `/raid/${param}` : '/raid';
    case 'scale':
      return param ? `/scale/${param}` : '/scale';
    case 'gauntlet':
      return param ? `/gauntlet/${param}` : '/gauntlet';
    case 'pokequiz':
      return param ? `/pokequiz/${param}` : '/pokequiz';
    case 'fusion':
      return param ? `/fusion/${param}` : '/fusion';
    case 'pokepacks':
      return param ? `/pokepacks/${param}` : '/pokepacks';
    case 'pokegrid':
      return param ? `/pokegrid/${param}` : '/pokegrid';
    case 'catch':
      return param ? `/catch/${param}` : '/catch';
    case 'squad':
      return param ? `/squad/${param}` : '/squad';
    case 'exchange':
      return param ? `/exchange/${param}` : '/exchange';
    case 'donate':
      return '/donate';
    case 'upgrade':
      return '/upgrade';
    case 'about':
      return '/about';
    case 'privacy':
      return '/privacy';
    case 'terms':
      return '/terms';
    case 'admin':
      return '/admin';
    case 'battle-results':
    case 'results':
      return param ? `/battle-results/${param}` : '/battle-results';
    case 'home':
    default:
      return '/';
  }
}
