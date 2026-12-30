import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ESPORTS_SIDEBAR_ITEMS } from '../src/components/EsportsSidebar.jsx';
import { resolveFallbackDestination } from '../src/hooks/useNavigationHistory.jsx';
import { buildPathForRoute, parseHashRoute } from '../src/utils/routing.js';
import {
  COMMUNITY_GAME_MODES,
  formatGameModeBadge,
  formatGameModeLabel,
  formatPartnerName,
} from '../src/services/communityService.js';

vi.mock('../src/hooks/useAuth.jsx', () => ({
  useAuth: () => ({
    user: null,
    isRegistered: false,
    profile: null,
    activeTrainer: { displayName: 'Tester', avatarKey: 'pikachu' },
  }),
}));

vi.mock('../src/hooks/useProgression.jsx', () => ({
  useProgression: () => ({
    bundle: {
      progression: { level: 12 },
      achievements: [{ id: 'first_victory', unlocked: true }],
      collection: [],
    },
  }),
}));

describe('Community Hub & Social System', () => {
  it('places COMMUNITY in the sidebar between TRAINER PROFILE and DRAFT HISTORY', () => {
    const ids = ESPORTS_SIDEBAR_ITEMS.map((item) => item.id);
    const profileIdx = ids.indexOf('profile');
    const communityIdx = ids.indexOf('community');
    const historyIdx = ids.indexOf('history');
    expect(profileIdx).toBeGreaterThan(-1);
    expect(communityIdx).toBe(profileIdx + 1);
    expect(historyIdx).toBe(communityIdx + 1);
  });

  it('parses and builds /community and /trainer/:id routes with safe fallbacks', () => {
    expect(parseHashRoute('/community')).toEqual({
      route: 'community',
      pokemonId: null,
      roomId: null,
    });
    expect(parseHashRoute('/trainer/TRN-882104')).toEqual({
      route: 'public-profile',
      pokemonId: null,
      roomId: 'TRN-882104',
    });
    expect(buildPathForRoute('community')).toBe('/community');
    expect(buildPathForRoute('public-profile', 'TRN-882104')).toBe('/trainer/TRN-882104');
    expect(resolveFallbackDestination('community')).toEqual({ route: 'home', param: null });
    expect(resolveFallbackDestination('public-profile')).toEqual({
      route: 'community',
      param: null,
    });
  });

  it('formats game modes and partner names accurately', () => {
    expect(COMMUNITY_GAME_MODES.map((m) => m.id)).toEqual([
      'pokedraft',
      'pokeauction',
      'arena',
      'scale',
    ]);
    expect(formatPartnerName('mega-charizard-x')).toBe('Mega Charizard X');
    expect(formatGameModeBadge('pokedraft')).toBe('In Game: PokéDraft');
    expect(formatGameModeLabel('pokeauction')).toBe('PokéAuction');
  });

  it('renders CommunityHubPage with exact reference sections and no hardcoded mock friends', async () => {
    const { default: CommunityHubPage } = await import('../src/pages/CommunityHubPage.jsx');
    const html = renderToStaticMarkup(
      createElement(CommunityHubPage, { onNavigate: () => {} })
    );

    expect(html).toContain('bg-transparent');
    expect(html).toContain('bg-[#0d1422]/60');
    expect(html).toContain('backdrop-blur-md');
    expect(html).toContain('FRIENDS HUB');
    expect(html).toContain('POKÉMON LEGENDS');
    expect(html).not.toContain('COMMUNITY HUB');
    expect(html).toContain('Total Friends');
    expect(html).toContain('Online Friends');
    expect(html).toContain('Pending Requests');
    expect(html).toContain('Incoming Invitations');
    expect(html).toContain('Search trainers by username, Trainer ID, or status...');
    expect(html).toContain('FRIENDS LIST');
    expect(html).toContain('FRIEND REQUESTS');
    expect(html).toContain('SQUAD VS. SQUAD — PUBLIC ACTIVE SQUADS');
    expect(html).toContain('OPEN SQUAD CHALLENGE ARENA');
    expect(html).toContain('GAME INVITATIONS (0)');
    expect(html).toContain('SEND QUICK GAME INVITE');
    expect(html).toContain('Arena 3D');
    expect(html).toContain('COMMUNITY LEADERBOARD');
    expect(html).toContain('COLLECTIBLE BADGES');
    expect(html).not.toContain('GLOBAL CHAT');
    expect(html).not.toContain('ShadowKanto');
    expect(html).not.toContain('@ash_champion');
  });

  it('includes complete RLS, tables, RPCs, and realtime publication in migration 032', () => {
    const sql = readFileSync(
      resolve('supabase/migrations/032_community_hub_social_system.sql'),
      'utf8'
    );
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.friend_requests');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.friendships');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.game_invitations');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.trainer_presence');
    expect(sql).toContain('ENABLE ROW LEVEL SECURITY');
    expect(sql).toContain('search_public_trainers');
    expect(sql).toContain('send_friend_request');
    expect(sql).toContain('respond_friend_request');
    expect(sql).toContain('get_community_social_bundle');
    expect(sql).toContain('send_game_invitation');
    expect(sql).toContain('respond_game_invitation');
    expect(sql).toContain('get_community_leaderboard');
    expect(sql).toContain('get_public_trainer_profile');
    expect(sql).toContain('supabase_realtime ADD TABLE public.friend_requests');
  });

  it('passes supabase client as first arg to createRealtimeChannel in subscribeCommunityRealtime', () => {
    const serviceSrc = readFileSync(resolve('src/services/communityService.js'), 'utf8');
    expect(serviceSrc).toContain('createRealtimeChannel(supabase, `community-social-${userId}`)');
    expect(serviceSrc).toContain('supabase.removeChannel(channel)');
  });

  it('opens Settings modal (not Trainer Profile) from bottom-dock SETTINGS button while keeping View Profile intact', () => {
    const pageSrc = readFileSync(resolve('src/pages/CommunityHubPage.jsx'), 'utf8');
    expect(pageSrc).toContain('HubSettingsCompanionModal');
    expect(pageSrc).toContain('data-testid="community-settings-btn"');
    expect(pageSrc).toContain('setSettingsOpen(true)');
    expect(pageSrc).not.toMatch(/onClick=\{\(\)\s*=>\s*onNavigate\?\.\('profile'\)\}[\s\S]{0,160}SETTINGS/);
    expect(pageSrc).toContain('openPublicProfile(trainer)');
    expect(pageSrc).toContain('openPublicProfile(friend)');
  });
});
