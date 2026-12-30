import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import PokeQuizBackdrop, {
  POKEQUIZ_DYNAMIC_BG_URL,
} from '../src/components/quiz/PokeQuizBackdrop.tsx';
import { parseHashRoute } from '../src/utils/routing.js';

const ROOT = process.cwd();

describe('PokéQuiz (/pokequiz & /quiz) Exclusive Dynamic Non-Linear Arcade Background', () => {
  it('ships the HD dynamic arcade background at public/assets/quiz/pokequiz-dynamic-bg.jpg', () => {
    const assetPath = path.join(ROOT, 'public/assets/quiz/pokequiz-dynamic-bg.jpg');
    expect(fs.existsSync(assetPath)).toBe(true);
    expect(fs.statSync(assetPath).size).toBeGreaterThan(200_000);
    expect(POKEQUIZ_DYNAMIC_BG_URL).toBe('/assets/quiz/pokequiz-dynamic-bg.jpg');
  });

  it('renders PokeQuizBackdrop as a fixed z-0 full-bleed layer with dark-slate readability scrim', () => {
    const html = renderToStaticMarkup(React.createElement(PokeQuizBackdrop));
    expect(html).toContain('data-testid="pokequiz-dynamic-backdrop"');
    expect(html).toContain('data-testid="pokequiz-dynamic-scrim"');
    expect(html).toContain('position:fixed');
    expect(html).toContain('z-index:0');
    expect(html).toMatch(/background-image:url\((?:&#x27;|')?\/assets\/quiz\/pokequiz-dynamic-bg\.jpg/);
  });

  it('routes /pokequiz, /quiz, and /quiz/* cleanly and locks the wallpaper in index.html, App.jsx, and PokeQuizPage', () => {
    expect(parseHashRoute('/pokequiz')).toEqual({ route: 'pokequiz', pokemonId: null, roomId: null });
    expect(parseHashRoute('/quiz')).toEqual({ route: 'pokequiz', pokemonId: null, roomId: null });
    expect(parseHashRoute('/quiz/room-99')).toEqual({
      route: 'pokequiz',
      pokemonId: null,
      roomId: 'room-99',
    });

    const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const appJsx = fs.readFileSync(path.join(ROOT, 'src/App.jsx'), 'utf8');
    const quizJsx = fs.readFileSync(path.join(ROOT, 'src/pages/PokeQuizPage.jsx'), 'utf8');

    expect(indexHtml).toContain('/assets/quiz/pokequiz-dynamic-bg.jpg');
    expect(indexHtml).toMatch(/\(pokequiz\|quiz\)/);
    expect(appJsx).toContain("route === 'pokequiz'");
    expect(appJsx).toContain("url('/assets/quiz/pokequiz-dynamic-bg.jpg')");
    expect(quizJsx).toContain('<PokeQuizBackdrop />');
  });
});
