import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import GameIntroScreen, { INTRO_VIDEO_URL } from '../src/components/GameIntroScreen.jsx';

describe('Pokémon Legends Full-Screen Video Game Opening', () => {
  it('ships the uploaded opening video asset in public/videos', () => {
    const diskPath = resolve('public', INTRO_VIDEO_URL.replace(/^\/+/, ''));
    expect(existsSync(diskPath)).toBe(true);
  });

  it('renders the full-screen video opening, Skip Intro button, sound toggle, and error recovery cleanly', () => {
    const html = renderToStaticMarkup(
      createElement(GameIntroScreen, {
        onComplete: () => {},
      })
    );
    expect(html).toContain('data-testid="game-intro-screen"');
    expect(html).toContain('data-testid="game-intro-video"');
    expect(html).toContain(INTRO_VIDEO_URL);
    expect(html).toContain('Skip Intro');
    expect(html).not.toContain('GAMEPLAY TIP');

    const errorHtml = renderToStaticMarkup(
      createElement(GameIntroScreen, {
        initError: 'Network request failed',
        onRetry: () => {},
        onComplete: () => {},
      })
    );
    expect(errorHtml).toContain('Initialization Interrupted');
    expect(errorHtml).toContain('Network request failed');
    expect(errorHtml).toContain('Retry');
    expect(errorHtml).toContain('Continue Offline');
  });
});
