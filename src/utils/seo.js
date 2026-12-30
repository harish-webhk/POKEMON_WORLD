import { formatDexNumber } from '../data/pokemonMeta.js';
import { buildPathForRoute } from './routing.js';

export const SITE_NAME = 'Pokémon Draft Arena';
export const DEFAULT_OG_IMAGE = '/images/hero-arena-banner.jpg';

export const INDEXABLE_ROUTES = new Set(['home', 'pokedex', 'detail', 'auction-hub', 'draft-hub', 'arena-3d', 'scale', 'fusion', 'pokepacks', 'pokegrid', 'catch', 'squad', 'exchange']);

export function isIndexableRoute(route) {
  return INDEXABLE_ROUTES.has(route);
}

export function getSiteOrigin() {
  const configured =
    (typeof import.meta !== 'undefined' && import.meta.env?.VITE_SITE_URL) || '';
  if (configured) return String(configured).replace(/\/+$/, '');
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin;
  }
  return 'https://pokemon-draft-arena.vercel.app';
}

export function buildRouteSeo(route, { pokemonId = null, pokemonDetail = null } = {}) {
  const origin = getSiteOrigin();

  if (route === 'detail' && pokemonDetail) {
    const dex = formatDexNumber(pokemonDetail.species_id || pokemonDetail.id);
    const types = [pokemonDetail.primary_type, pokemonDetail.secondary_type]
      .filter(Boolean)
      .map((t) => t.charAt(0).toUpperCase() + t.slice(1))
      .join(' / ');
    const bst = pokemonDetail.base_stat_total ?? '';
    const title = `${pokemonDetail.display_name} (${dex}) — ${types} Stats, Abilities & Moves | ${SITE_NAME}`;
    const desc = `Complete ${pokemonDetail.display_name} (${dex}) competitive breakdown: ${types} typing${bst ? `, ${bst} BST` : ''}, base stats, abilities, type effectiveness matchups, evolution chain, and learnable moves.`;
    const canonicalPath = buildPathForRoute('detail', pokemonDetail.id, pokemonDetail.name);
    const canonicalUrl = `${origin}${canonicalPath}`;
    const imageUrl =
      pokemonDetail.official_artwork_url ||
      pokemonDetail.front_default_sprite ||
      `${origin}${DEFAULT_OG_IMAGE}`;

    const jsonLd = {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Home', item: `${origin}/` },
            { '@type': 'ListItem', position: 2, name: 'Pokédex', item: `${origin}/pokedex` },
            { '@type': 'ListItem', position: 3, name: pokemonDetail.display_name, item: canonicalUrl },
          ],
        },
        {
          '@type': 'WebPage',
          name: title,
          description: desc,
          url: canonicalUrl,
          primaryImageOfPage: imageUrl,
          about: {
            '@type': 'Thing',
            name: pokemonDetail.display_name,
            identifier: dex,
            additionalType: types,
          },
        },
      ],
    };

    return {
      title,
      description: desc,
      robots: 'index, follow, max-image-preview:large, max-snippet:-1',
      canonicalUrl,
      ogType: 'article',
      ogImage: imageUrl,
      jsonLd,
    };
  }

  const ROUTE_META = {
    home: {
      title: 'Pokémon Draft Arena — Competitive Pokédex, PokéDraft, Auction & 6v6 Battle',
      description:
        'Discover 1,351+ Pokémon varieties, build your dream squad in live wallet Auctions or alternating PokéDraft rooms, and battle 6-versus-6 against trainers or CPU.',
      path: '/',
      ogImage: `${origin}/images/hero-arena-banner.jpg`,
    },
    pokedex: {
      title: 'Pokédex Catalogue — Filter 1,351+ Pokémon by Type, Gen & Stats | Pokémon Draft Arena',
      description:
        'Browse and filter the complete Pokémon catalogue by National Dex number, generation, primary/secondary type, Mega/Regional forms, and Base Stat Total.',
      path: '/pokedex',
      ogImage: `${origin}/images/card-pokedex-ash.jpg`,
    },
    detail: {
      title: `Pokémon Details & Competitive Inspector | ${SITE_NAME}`,
      description:
        'Search any Pokémon to inspect full stats, abilities, type weaknesses, evolutions, alternate forms, and battle movesets.',
      path: pokemonId ? `/pokemon/${pokemonId}` : '/pokemon',
      ogImage: `${origin}/images/card-details-mewtwo.jpg`,
    },
    'auction-hub': {
      title: `Pokémon Auction — Live Wallet Bidding Mode | ${SITE_NAME}`,
      description:
        'Enter private multiplayer or CPU Pokémon Auction rooms with 100-point trainer wallets, real-time countdown timers, and late-bid extensions.',
      path: '/auction-hub',
      ogImage: `${origin}/images/card-auction-orb.jpg`,
    },
    'draft-hub': {
      title: `PokéDraft — Alternating Team Draft & 6v6 Pokémon Battle | ${SITE_NAME}`,
      description:
        'Customize Pokémon selection pools, alternate private random reveals with Skip & Reroll, and battle 6v6 against friends or PokéBot.',
      path: '/pokedraft',
      ogImage: `${origin}/images/card-draft-charizards.jpg`,
    },
    'draft-local': {
      title: `Local Multiplayer PokéDraft (2–4 Players) | ${SITE_NAME}`,
      description:
        'Draft and battle Pokémon together with 2–4 friends on one device in pass-and-play Privacy Handoff and Round-Robin tournament modes.',
      path: '/pokedraft/local',
      ogImage: `${origin}/images/card-draft-charizards.jpg`,
    },
    'arena-3d': {
      title: `Pokémon Arena 3D — Real-Time 3D Battle Stadium | ${SITE_NAME}`,
      description:
        'Enter the battlefield, command your Pokémon and battle opponents in a real-time 3D battle stadium against CPU, local trainers, or online rooms.',
      path: '/arena-3d',
      ogImage: `${origin}/images/bg-arena-ensemble.jpg`,
    },
    scale: {
      title: `Pokémon Scale — Mystery Pokémon Guessing Challenge | ${SITE_NAME}`,
      description:
        'Can you discover the mystery Pokémon? Compare stats, follow the clues, and find the hidden Pokémon before your opponents!',
      path: '/scale',
      ogImage: `${origin}/images/card-details-mewtwo.jpg`,
    },
    fusion: {
      title: `PokéFusion Lab — Fuse Any Two Pokémon & Test Matchups | ${SITE_NAME}`,
      description:
        'Combine types, base stats, abilities, and movesets from any two Pokémon to engineer custom hybrid fighters and battle them in the Gene Splicer lab.',
      path: '/fusion',
      ogImage: `${origin}/images/card-fusion-lab.jpg`,
    },
    pokepacks: {
      title: `PokéPacks — Rip Booster Packs & Build Your Showcase Binder | ${SITE_NAME}`,
      description:
        'Open themed Pokémon booster packs, pull rare holographic & Shiny Vault trading cards, inspect full art, and share your Showcase Binder.',
      path: '/pokepacks',
      ogImage: `${origin}/images/card-pokepacks-hero.jpg`,
    },
    pokegrid: {
      title: `PokéGrid — Daily 3×3 Pokémon Logic Matrix | ${SITE_NAME}`,
      description:
        'Solve the daily 3×3 Pokémon matrix in 9 exact guesses. Match types, generations, stats, and forms, hunt for rare picks, and climb daily streaks.',
      path: '/pokegrid',
      ogImage: `${origin}/images/card-pokegrid.jpg`,
    },
    catch: {
      title: `Pokémon Catch — 3D Virtual Expedition Mode | ${SITE_NAME}`,
      description:
        'Explore 4 virtual 3D biomes, aim for the shrinking target ring, throw Poké Balls with physics arcs, and build your Pokédex & Squad.',
      path: '/catch',
      ogImage: `${origin}/images/card-pokemon-catch.jpg`,
    },
    squad: {
      title: `My Pokémon Squad & PokéBox Storage | ${SITE_NAME}`,
      description:
        'Organize your 6-slot Active Squad, manage caught Pokémon and fused hybrids, deploy into Arena 3D, or send specimens straight to PokéFusion Lab.',
      path: '/squad',
      ogImage: `${origin}/images/card-pokemon-catch.jpg`,
    },
    exchange: {
      title: `PokéExchange — Trainer Link Trading, GTS & Wonder Trade | ${SITE_NAME}`,
      description:
        'Trade caught Pokémon 1v1 with friends via invite codes, browse the Global Trade Station (GTS), launch Wonder Trades, and trigger classic Trade Evolutions.',
      path: '/exchange',
      ogImage: `${origin}/images/card-pokeexchange.jpg`,
    },
    donate: {
      title: `Support Pokémon Legends — 100% Free & Community Supported | ${SITE_NAME}`,
      description:
        'Everything in Pokémon Legends is 100% free — PokéDraft, PokéAuction, Trainer Profile, Community Hub & Online Matches with Friends. Voluntary ₹20+ support donations welcome!',
      path: '/donate',
      ogImage: `${origin}/images/poke-legends-bg.png`,
    },
    upgrade: {
      title: `Support Pokémon Legends — 100% Free & Community Supported | ${SITE_NAME}`,
      description:
        'Everything in Pokémon Legends is 100% free. Support server hosting and future updates with a voluntary donation.',
      path: '/donate',
      ogImage: `${origin}/images/poke-legends-bg.png`,
    },
    admin: {
      title: `Creator Admin Panel — Trainer Management | ${SITE_NAME}`,
      description:
        'Manage trainer entitlements, gift free Pro Trainer passes, and audit game activity.',
      path: '/admin',
      ogImage: `${origin}/images/poke-legends-bg.png`,
    },
    about: {
      title: `About Harish Dev • Pokémon Legends — Solo Indie Developer`,
      description:
        'Meet Harish Dev, the 18-year-old solo indie developer building Pokémon Legends 100% free from scratch. Track the live ₹2,000 monthly server support goal.',
      path: '/about',
      ogImage: `${origin}/images/poke-legends-bg.png`,
    },
    privacy: {
      title: `Privacy Policy — ${SITE_NAME}`,
      description:
        'Plain-English Privacy Policy for Pokémon Legends covering account data, gameplay storage, external donations, Supabase/Netlify/PokéAPI infrastructure, and account deletion rights.',
      path: '/privacy',
      ogImage: `${origin}/images/poke-legends-bg.png`,
    },
    terms: {
      title: `Terms of Service — ${SITE_NAME}`,
      description:
        'Terms of Service for Pokémon Legends covering our unofficial fan project disclaimer, fair play guidelines, virtual items, voluntary donations, and service availability.',
      path: '/terms',
      ogImage: `${origin}/images/poke-legends-bg.png`,
    },
    'not-found': {
      title: `404 — Wild Page Fled! | ${SITE_NAME}`,
      description: 'The requested page could not be found in Pokémon Legends.',
      path: '/',
      ogImage: `${origin}/og-banner.png`,
    },
  };

  if (ROUTE_META[route]) {
    const meta = ROUTE_META[route];
    const canonicalUrl = `${origin}${meta.path}`;
    const graph = [
      {
        '@type': 'WebSite',
        name: SITE_NAME,
        url: `${origin}/`,
        potentialAction: {
          '@type': 'SearchAction',
          target: `${origin}/pokedex?q={search_term_string}`,
          'query-input': 'required name=search_term_string',
        },
      },
      {
        '@type': 'VideoGame',
        name: SITE_NAME,
        applicationCategory: 'GameApplication',
        operatingSystem: 'Web Browser',
        genre: ['Strategy', 'Turn-Based Battle', 'Draft Simulator'],
        url: canonicalUrl,
        description: meta.description,
      },
    ];

    if (route === 'home') {
      graph.push({
        '@type': 'FAQPage',
        mainEntity: [
          {
            '@type': 'Question',
            name: 'How does PokéDraft 6v6 Battle work?',
            acceptedAnswer: {
              '@type': 'Answer',
              text: 'Trainers draft up to 6 Pokémon in alternating private turns using configurable skip allowances, then face off in a turn-based 6v6 battle with abilities, weather, type effectiveness, and STAB.',
            },
          },
          {
            '@type': 'Question',
            name: 'Can I play Pokémon Draft Arena solo against a CPU opponent?',
            acceptedAnswer: {
              '@type': 'Answer',
              text: 'Yes. Choose Play Against CPU in Easy, Normal, or Hard difficulty for solo PokéDraft, Pokémon Auction, and 6v6 battles.',
            },
          },
        ],
      });
    }

    return {
      title: meta.title,
      description: meta.description,
      robots: 'index, follow, max-image-preview:large, max-snippet:-1',
      canonicalUrl,
      ogType: 'website',
      ogImage: meta.ogImage,
      jsonLd: { '@context': 'https://schema.org', '@graph': graph },
    };
  }

  if (route === 'pokequiz') {
    const canonicalUrl = `${origin}${buildPathForRoute('pokequiz')}`;
    return {
      title: `PokéQuiz Silhouette Arcade | ${SITE_NAME}`,
      description:
        "Who's That Pokémon? Silhouette Arcade with progressive zoom clues, Solo Endless Streak, and 2–4P Live Speed Party Rooms.",
      robots: 'index, follow',
      canonicalUrl,
      ogType: 'website',
      ogImage: `${origin}${DEFAULT_OG_IMAGE}`,
      jsonLd: null,
    };
  }

  if (route === 'gauntlet') {
    const canonicalUrl = `${origin}${buildPathForRoute('gauntlet')}`;
    return {
      title: `Gym Leader & Elite Four Gauntlet | ${SITE_NAME}`,
      description:
        '13-stage Pokémon roguelite championship: 8 Gym Leaders, 4 Elite Four Masters, and the League Champion in Solo or 1v1 Online Seed Race.',
      robots: 'index, follow',
      canonicalUrl,
      ogType: 'website',
      ogImage: `${origin}${DEFAULT_OG_IMAGE}`,
      jsonLd: null,
    };
  }

  if (route === 'community') {
    const canonicalUrl = `${origin}${buildPathForRoute('community')}`;
    return {
      title: `Trainer Community Hub | ${SITE_NAME}`,
      description:
        'Find rivals, manage friends, track live trainer presence, climb leaderboards, and send multiplayer game invitations.',
      robots: 'index, follow',
      canonicalUrl,
      ogType: 'website',
      ogImage: `${origin}${DEFAULT_OG_IMAGE}`,
      jsonLd: null,
    };
  }

  if (route === 'public-profile') {
    const canonicalUrl = `${origin}${buildPathForRoute('community')}`;
    return {
      title: `Public Trainer Profile | ${SITE_NAME}`,
      description: 'Inspect trainer rank, partner Pokémon, competitive stats, and achievement badges.',
      robots: 'noindex, follow',
      canonicalUrl,
      ogType: 'website',
      ogImage: `${origin}${DEFAULT_OG_IMAGE}`,
      jsonLd: null,
    };
  }

  if (route === 'character-creator') {
    const canonicalUrl = `${origin}${buildPathForRoute('character-creator')}`;
    return {
      title: `Trainer Character Studio | ${SITE_NAME}`,
      description: 'Create and customize your 2D anime Trainer character appearance.',
      robots: 'noindex, nofollow',
      canonicalUrl,
      ogType: 'website',
      ogImage: `${origin}${DEFAULT_OG_IMAGE}`,
      jsonLd: null,
    };
  }

  const canonicalUrl = `${origin}${buildPathForRoute(route)}`;
  return {
    title: `${SITE_NAME} — Multiplayer Room`,
    description:
      'Private multiplayer lobby, room configuration, live auction, and 6v6 battle session in Pokémon Draft Arena.',
    robots: 'noindex, nofollow',
    canonicalUrl,
    ogType: 'website',
    ogImage: `${origin}${DEFAULT_OG_IMAGE}`,
    jsonLd: null,
  };
}

function upsertMetaTag(attrName, attrValue, content) {
  if (typeof document === 'undefined' || !content) return;
  let el = document.head.querySelector(`meta[${attrName}="${attrValue}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attrName, attrValue);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertLinkRel(rel, href) {
  if (typeof document === 'undefined' || !href) return;
  let el = document.head.querySelector(`link[rel="${rel}"]`);
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', rel);
    document.head.appendChild(el);
  }
  el.setAttribute('href', href);
}

export function applySeoToDocument(seo) {
  if (typeof document === 'undefined' || !seo) return;
  document.title = seo.title;
  upsertMetaTag('name', 'description', seo.description);
  upsertMetaTag('name', 'robots', seo.robots);
  upsertMetaTag('property', 'og:type', seo.ogType || 'website');
  upsertMetaTag('property', 'og:site_name', SITE_NAME);
  upsertMetaTag('property', 'og:title', seo.title);
  upsertMetaTag('property', 'og:description', seo.description);
  upsertMetaTag('property', 'og:url', seo.canonicalUrl);
  upsertMetaTag('property', 'og:image', seo.ogImage);
  upsertMetaTag('name', 'twitter:title', seo.title);
  upsertMetaTag('name', 'twitter:description', seo.description);
  upsertMetaTag('name', 'twitter:image', seo.ogImage);
  upsertLinkRel('canonical', seo.canonicalUrl);

  const scriptId = 'seo-jsonld';
  let jsonScript = document.getElementById(scriptId);
  if (seo.jsonLd) {
    if (!jsonScript) {
      jsonScript = document.createElement('script');
      jsonScript.id = scriptId;
      jsonScript.type = 'application/ld+json';
      document.head.appendChild(jsonScript);
    }
    jsonScript.textContent = JSON.stringify(seo.jsonLd);
  } else if (jsonScript) {
    jsonScript.remove();
  }
}
