import { afterEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

vi.mock('../src/services/supabaseClient.js', () => ({
  isSupabaseConfigured: () => false,
  supabase: null,
}));

const { AuthProvider } = await import('../src/hooks/useAuth.jsx');
const { ProgressionProvider } = await import('../src/hooks/useProgression.jsx');
const {
  SIDEBAR_STORAGE_KEY,
  SIDEBAR_EXPANDED_WIDTH,
  SIDEBAR_COLLAPSED_WIDTH,
  readStoredSidebarCollapsed,
  syncSidebarDocumentVars,
} = await import('../src/hooks/useSidebarState.js');
const { default: EsportsSidebar, ESPORTS_SIDEBAR_ITEMS } = await import(
  '../src/components/EsportsSidebar.jsx'
);

function renderSidebar(props = {}) {
  return renderToStaticMarkup(
    createElement(
      AuthProvider,
      null,
      createElement(
        ProgressionProvider,
        null,
        createElement(EsportsSidebar, {
          activeId: 'pokedex',
          onNavigate: () => {},
          ...props,
        })
      )
    )
  );
}

describe('Collapsible Esports Sidebar Navigation', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('renders expanded sidebar by default with logo, toggle control, all 9 items, active highlight, and More Games', () => {
    const html = renderSidebar({ activeId: 'pokedex' });

    expect(html).toContain('data-collapsed="false"');
    expect(html).not.toContain('is-collapsed');
    expect(html).toContain('data-testid="sidebar-toggle-btn"');
    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain('aria-label="Collapse sidebar navigation"');
    expect(html).toContain('data-testid="pokedropin-crest-svg"');
    expect(html).toContain('POKÉ');
    expect(html).toContain('DROPIN');
    expect(html).toContain('POKÉDRAFT · ARENA');

    for (const item of ESPORTS_SIDEBAR_ITEMS) {
      expect(html).toContain(item.label);
    }

    // Active item highlight & aria-current
    expect(html).toContain('esports-nav-item is-active');
    expect(html).toContain('aria-current="page"');

    // Bottom More Games & mobile drawer trigger
    expect(html).toContain('More Games');
    expect(html).toContain('aria-label="Open navigation menu"');
  });

  it('restores collapsed state from localStorage with compact logo mark, centered icons, tooltips, and accessible controls', () => {
    const store = new Map([[SIDEBAR_STORAGE_KEY, 'true']]);
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (key) => store.get(key) ?? null,
        setItem: (key, val) => store.set(key, String(val)),
      },
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => true,
    });

    expect(readStoredSidebarCollapsed()).toBe(true);

    const html = renderSidebar({ activeId: 'detail' });

    expect(html).toContain('is-collapsed');
    expect(html).toContain('data-collapsed="true"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('aria-label="Expand sidebar navigation"');
    expect(html).toContain('title="Expand sidebar"');

    // Compact text-free SVG crest emblem in place of expanded lockup inside desktop rail
    expect(html).toContain('data-testid="pokedropin-crest-svg"');
    expect(html).toContain('PokéDropIn');

    // Every navigation icon keeps aria-label, title tooltip, and active indicator
    for (const item of ESPORTS_SIDEBAR_ITEMS) {
      expect(html).toContain(`aria-label="${item.label}"`);
      expect(html).toContain(`title="${item.label}"`);
    }
    expect(html).toContain('esports-nav-item is-active');
    expect(html).toContain('aria-current="page"');

    // More Games remains accessible via icon + aria-label + tooltip
    expect(html).toContain('title="More Games"');
    expect(html).toContain('aria-label="More Games"');
  });

  it('syncs CSS width variables and dataset state cleanly between expanded and collapsed widths', () => {
    const propCalls = [];
    const mockDoc = {
      documentElement: {
        dataset: {},
        style: {
          setProperty: (k, v) => propCalls.push([k, v]),
        },
      },
    };
    vi.stubGlobal('document', mockDoc);

    syncSidebarDocumentVars(true);
    expect(mockDoc.documentElement.dataset.sidebarCollapsed).toBe('true');
    expect(propCalls.at(-1)).toEqual(['--esports-sidebar-width', `${SIDEBAR_COLLAPSED_WIDTH}px`]);

    syncSidebarDocumentVars(false);
    expect(mockDoc.documentElement.dataset.sidebarCollapsed).toBe('false');
    expect(propCalls.at(-1)).toEqual(['--esports-sidebar-width', `${SIDEBAR_EXPANDED_WIDTH}px`]);
  });

  it('applies CSS transition animations and integrates sidebar-free widescreen layout across all app sections', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/styles/index.css'), 'utf8');
    expect(css).toContain('--esports-sidebar-width: 0px');
    expect(css).toContain('.esports-sidebar.is-collapsed { width:64px; }');
    expect(css).toContain('transition:width 240ms cubic-bezier(0.22,1,0.36,1)');
    expect(css).toContain('.esports-nav-label');
    expect(css).toContain('.esports-content-offset');
    expect(css).toContain('.esports-sidebar-toggle');
    expect(css).toContain('@media (max-width:1023px)');
    expect(css).toContain('prefers-reduced-motion: reduce');

    const appSource = readFileSync(resolve(process.cwd(), 'src/App.jsx'), 'utf8');
    for (const routeName of [
      "'home'",
      "'pokedex'",
      "'detail'",
      "'draft-hub'",
      "'auction-hub'",
      "'arena-3d'",
      "'scale'",
      "'profile'",
    ]) {
      expect(appSource).toContain(routeName);
    }
    expect(appSource).toContain('SIDEBAR_ROUTES');
    expect(appSource).not.toContain('<EsportsSidebar');

    const detailSource = readFileSync(resolve(process.cwd(), 'src/pages/PokemonDetailPage.jsx'), 'utf8');
    expect(detailSource).not.toContain('<EsportsSidebar');

    const sidebarSource = readFileSync(resolve(process.cwd(), 'src/components/EsportsSidebar.jsx'), 'utf8');
    expect(sidebarSource).toContain('forceExpanded: true');
    expect(sidebarSource).toContain('setMobileMenuOpen(false)');

    const navbarSource = readFileSync(resolve(process.cwd(), 'src/components/Navbar.jsx'), 'utf8');
    expect(navbarSource).toContain('PokeDropInCrest');

    const indexHtml = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8');
    expect(indexHtml).toContain('/icons/pokedropin-crest.svg');
  });
});
