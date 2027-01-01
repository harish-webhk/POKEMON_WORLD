#!/usr/bin/env node
import 'dotenv/config';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createClient } from '@supabase/supabase-js';

const ROOT_DIR = process.cwd();
const DIST_DIR = resolve(ROOT_DIR, 'dist');
const PUBLIC_DIR = resolve(ROOT_DIR, 'public');

const SITE_URL = String(
  process.env.VITE_SITE_URL || process.env.SITE_URL || 'https://pokedropin.com'
).replace(/\/+$/, '');

const STATIC_PUBLIC_ROUTES = [
  {
    path: '/',
    title: 'PokéDropIn — Competitive Pokédex, PokéDraft, PokéRaid & 3D Battle Hub',
    description:
      'Drop in and explore 1,025+ Pokémon across 9 generations, build teams in live wallet Auctions or alternating PokéDraft rooms, challenge 100 PokéRaid bosses, and battle 6v6.',
    ogImage: `${SITE_URL}/pokedropin-logo.png`,
    priority: '1.0',
    changefreq: 'daily',
    heading: 'PokéDropIn',
    lead: 'Discover Pokémon, draft competitive 6-Pokémon teams, compete in live point auctions, challenge 100 co-op Raid bosses, and battle 6v6 against friends or CPU.',
  },
  {
    path: '/pokedex',
    title: 'Pokédex Catalogue — Filter 1,025+ Pokémon by Type, Gen & Stats | PokéDropIn',
    description:
      'Browse and filter the complete Pokémon catalogue by National Dex number, generation, primary/secondary type, Mega/Regional forms, and Base Stat Total.',
    ogImage: `${SITE_URL}/images/card-pokedex-birds.jpg`,
    priority: '0.9',
    changefreq: 'daily',
    heading: 'Pokédex Catalogue — Complete Competitive Database',
    lead: 'Search and filter over 1,025 Pokémon species and forms by generation, elemental typing, Mega Evolution, and Base Stat Total.',
  },
  {
    path: '/pokemon',
    title: 'Pokémon Details & Competitive Inspector | PokéDropIn',
    description:
      'Inspect complete Pokémon base stats, abilities, type weaknesses, evolution lines, alternate forms, and learnable battle movesets.',
    ogImage: `${SITE_URL}/images/card-details-lugia.jpg`,
    priority: '0.8',
    changefreq: 'weekly',
    heading: 'Pokémon Details & Battle Inspector',
    lead: 'Inspect HP, Attack, Defense, Special Attack, Special Defense, Speed, abilities, weaknesses, and moves for every Pokémon.',
  },
  {
    path: '/auction-hub',
    title: 'Pokémon Auction — Live Wallet Bidding Mode | PokéDropIn',
    description:
      'Enter private multiplayer or CPU Pokémon Auction rooms with 100-point trainer wallets, live countdown timers, and late-bid extensions.',
    ogImage: `${SITE_URL}/images/card-auction-legendaries.jpg`,
    priority: '0.85',
    changefreq: 'weekly',
    heading: 'Pokémon Auction — Live Wallet Bidding Arena',
    lead: 'Bid against rivals or PokéBot using 100-point budgets to assemble a championship 6-Pokémon team.',
  },
  {
    path: '/pokedraft',
    title: 'PokéDraft — Alternating Team Draft & 6v6 Battle | PokéDropIn',
    description:
      'Customize Pokémon selection pools, alternate private random reveals with Skip & Reroll, and settle matches in turn-based 6v6 battle.',
    ogImage: `${SITE_URL}/images/card-draft-squad.jpg`,
    priority: '0.85',
    changefreq: 'weekly',
    heading: 'PokéDraft — Alternating Turn Team Draft & 6v6 Battle',
    lead: 'Configure Pokédex pool filters, draft in alternating private turns, and clash in deterministic 6-versus-6 battles.',
  },
  {
    path: '/privacy',
    title: 'Privacy Policy — PokéDropIn',
    description:
      'Plain-English Privacy Policy for PokéDropIn covering account data, gameplay storage, external donations, Supabase/Vercel/PokéAPI infrastructure, and account deletion rights.',
    ogImage: `${SITE_URL}/pokedropin-logo.png`,
    priority: '0.4',
    changefreq: 'monthly',
    heading: 'Privacy Policy',
    lead: 'Learn what data PokéDropIn collects, how payments are handled externally, and how to request data access or account deletion.',
  },
  {
    path: '/terms',
    title: 'Terms of Service — PokéDropIn',
    description:
      'Terms of Service for PokéDropIn covering our unofficial fan project disclaimer, user conduct, virtual items, voluntary donations, and service availability.',
    ogImage: `${SITE_URL}/pokedropin-logo.png`,
    priority: '0.4',
    changefreq: 'monthly',
    heading: 'Terms of Service',
    lead: 'Review our unofficial fan project disclaimer, fair play guidelines, virtual items policy, and voluntary donation terms.',
  },
];

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escapeXml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function injectSeoSnapshot(baseHtml, routeMeta) {
  const canonicalUrl = `${SITE_URL}${routeMeta.path === '/' ? '/' : routeMeta.path}`;
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: routeMeta.title,
    description: routeMeta.description,
    url: canonicalUrl,
    primaryImageOfPage: routeMeta.ogImage,
  };

  let html = baseHtml;
  html = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(routeMeta.title)}</title>`);
  html = html.replace(
    /<meta\s+name="description"[\s\S]*?\/>/i,
    `<meta name="description" content="${escapeHtml(routeMeta.description)}" />`
  );
  html = html.replace(
    /<link\s+rel="canonical"[\s\S]*?\/>/i,
    `<link rel="canonical" href="${escapeHtml(canonicalUrl)}" />`
  );
  html = html.replace(
    /<meta\s+property="og:url"[\s\S]*?\/>/i,
    `<meta property="og:url" content="${escapeHtml(canonicalUrl)}" />`
  );
  html = html.replace(
    /<meta\s+property="og:title"[\s\S]*?\/>/i,
    `<meta property="og:title" content="${escapeHtml(routeMeta.title)}" />`
  );
  html = html.replace(
    /<meta\s+property="og:description"[\s\S]*?\/>/i,
    `<meta property="og:description" content="${escapeHtml(routeMeta.description)}" />`
  );
  html = html.replace(
    /<meta\s+property="og:image"[\s\S]*?\/>/i,
    `<meta property="og:image" content="${escapeHtml(routeMeta.ogImage)}" />`
  );
  html = html.replace(
    /<meta\s+name="twitter:title"[\s\S]*?\/>/i,
    `<meta name="twitter:title" content="${escapeHtml(routeMeta.title)}" />`
  );
  html = html.replace(
    /<meta\s+name="twitter:description"[\s\S]*?\/>/i,
    `<meta name="twitter:description" content="${escapeHtml(routeMeta.description)}" />`
  );
  html = html.replace(
    /<meta\s+name="twitter:image"[\s\S]*?\/>/i,
    `<meta name="twitter:image" content="${escapeHtml(routeMeta.ogImage)}" />`
  );

  // Inject structured data cleanly into <head>
  html = html.replace(
    /<\/head>/i,
    `  <script id="seo-jsonld" type="application/ld+json">${JSON.stringify(jsonLd)}</script>\n  </head>`
  );

  // Inject lightweight semantic fallback inside <div id="root"> for non-JS crawlers (replaced on React mount)
  const fallbackHtml = `<main style="max-width:960px;margin:2rem auto;padding:1rem;font-family:sans-serif;color:#f1f5f9">
    <h1>${escapeHtml(routeMeta.heading)}</h1>
    <p>${escapeHtml(routeMeta.lead)}</p>
    <nav aria-label="Core sections">
      <a href="/">Home</a> · <a href="/pokedex">Pokédex</a> · <a href="/pokemon">Pokémon Details</a> · <a href="/auction-hub">Pokémon Auction</a> · <a href="/pokedraft">PokéDraft</a>
    </nav>
  </main>`;

  html = html.replace(/<div id="root"><\/div>/i, `<div id="root">${fallbackHtml}</div>`);
  return html;
}

async function fetchPublicPokemonForSeo() {
  const url = process.env.VITE_SUPABASE_URL;
  const key = process.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !key) return [];

  try {
    const client = createClient(url, key, { auth: { persistSession: false } });
    const rows = [];
    const pageSize = 1000;

    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await client
        .from('pokemon')
        .select('id, species_id, name, display_name, primary_type, secondary_type, base_stat_total, official_artwork_url')
        .order('id', { ascending: true })
        .range(offset, offset + pageSize - 1);

      if (error || !Array.isArray(data) || data.length === 0) break;
      rows.push(...data);
      if (data.length < pageSize) break;
    }

    return rows;
  } catch {
    return [];
  }
}

async function main() {
  const pokemonRows = await fetchPublicPokemonForSeo();

  if (existsSync(DIST_DIR) && existsSync(join(DIST_DIR, 'index.html'))) {
    const baseHtml = readFileSync(join(DIST_DIR, 'index.html'), 'utf8');

    // Prerender Home & static public routes cleanly
    writeFileSync(join(DIST_DIR, 'index.html'), injectSeoSnapshot(baseHtml, STATIC_PUBLIC_ROUTES[0]), 'utf8');

    for (const r of STATIC_PUBLIC_ROUTES.slice(1)) {
      const subDir = join(DIST_DIR, r.path.replace(/^\/+/, ''));
      mkdirSync(subDir, { recursive: true });
      writeFileSync(join(subDir, 'index.html'), injectSeoSnapshot(baseHtml, r), 'utf8');
    }

    // Prerender individual Pokémon HTML routes cleanly when DB catalogue rows are present
    for (const p of pokemonRows) {
      const dexStr = `#${String(p.species_id || p.id).padStart(4, '0')}`;
      const types = [p.primary_type, p.secondary_type]
        .filter(Boolean)
        .map((t) => t.charAt(0).toUpperCase() + t.slice(1))
        .join(' / ');
      const slug = String(p.name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
      const canonicalPath = slug ? `/pokemon/${p.id}-${slug}` : `/pokemon/${p.id}`;

      const pokeMeta = {
        path: canonicalPath,
        title: `${p.display_name} (${dexStr}) — ${types} Stats, Abilities & Moves | PokéDropIn`,
        description: `Complete ${p.display_name} (${dexStr}) competitive profile: ${types} typing, ${p.base_stat_total || ''} Base Stat Total, abilities, weaknesses, and moves.`,
        ogImage: p.official_artwork_url || `${SITE_URL}/images/card-details-lugia.jpg`,
        heading: `${p.display_name} (${dexStr}) — ${types}`,
        lead: `Competitive PokéDropIn profile for ${p.display_name} (${types}, BST ${p.base_stat_total || 'N/A'}).`,
      };

      const slugDir = join(DIST_DIR, canonicalPath.replace(/^\/+/, ''));
      mkdirSync(slugDir, { recursive: true });
      writeFileSync(join(slugDir, 'index.html'), injectSeoSnapshot(baseHtml, pokeMeta), 'utf8');

      // Also emit numeric alias /pokemon/<id>/index.html with same canonical URL
      const numDir = join(DIST_DIR, `pokemon/${p.id}`);
      mkdirSync(numDir, { recursive: true });
      writeFileSync(join(numDir, 'index.html'), injectSeoSnapshot(baseHtml, pokeMeta), 'utf8');
    }
  }

  console.log(
    `[seo:generate] Prerendered public routes (${pokemonRows.length} Pokémon profiles).`
  );
}

main().catch((err) => {
  console.error('[seo:generate warning]', err?.message || err);
  process.exitCode = 0; // Non-fatal if offline Supabase unavailable during static CI
});
