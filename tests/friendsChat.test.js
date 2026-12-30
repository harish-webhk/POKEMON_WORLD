import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { resolveFallbackDestination } from '../src/hooks/useNavigationHistory.jsx';
import { resolveBgmTrackForRoute } from '../src/lib/audioEngine.ts';
import {
  buildConversationKey,
  CHALLENGE_MODES,
  CHAT_PAGE_SIZE,
  isChatMigrationMissingError,
  isInviteHost,
  MAX_MESSAGE_LENGTH,
  resolveHostRouteForMode,
  sanitizeMessageBody,
} from '../src/lib/friendsChatService.ts';
import { resolveArena2DScreenFromParam } from '../src/arena2d/arena2dNavigation.js';
import { formatUnreadBadgeLabel, isViewingSenderThread } from '../src/hooks/useUnreadChatCount.ts';
import { buildPathForRoute, parseHashRoute } from '../src/utils/routing.js';

const mockAuthState = {
  user: { id: '11111111-1111-1111-1111-111111111111' },
  isRegistered: true,
  profile: {
    id: '11111111-1111-1111-1111-111111111111',
    username: 'shenron',
    display_name: 'Shenron',
    avatar_key: 'pikachu',
  },
  activeTrainer: { displayName: 'Shenron', avatarKey: 'pikachu' },
};

vi.mock('../src/hooks/useAuth.jsx', () => ({
  useAuth: () => mockAuthState,
}));

vi.mock('../src/hooks/useProgression.jsx', () => ({
  useProgression: () => ({
    bundle: {
      progression: { level: 14 },
      achievements: [],
      collection: [],
    },
  }),
}));

vi.mock('../src/context/AudioContext.tsx', () => ({
  useAudio: () => ({
    muted: false,
    settings: { muted: false, masterVolume: 1, musicVolume: 0.45, sfxVolume: 0.8 },
    toggleMute: () => {},
    setMasterVolume: () => {},
    setMusicVolume: () => {},
    setSfxVolume: () => {},
    playSfx: () => {},
  }),
}));

describe('Real-Time 1-on-1 Friends Chat', () => {
  it('validates migration 056_friends_chat.sql schema, friends-only RLS, triggers, RPCs, and Realtime setup', () => {
    const sql = readFileSync(resolve('supabase/migrations/056_friends_chat.sql'), 'utf8');

    // Friends-only helper & table
    expect(sql).toContain('public.are_accepted_friends');
    expect(sql).toContain('public.friendships');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.friend_messages');
    expect(sql).toContain("CHECK (message_type IN ('text', 'room_invite'))");
    expect(sql).toContain('CHECK (sender_id <> receiver_id)');
    expect(sql).toContain('char_length(body) <= 1000');

    // Indexes
    expect(sql).toContain('idx_friend_messages_conv_time');
    expect(sql).toContain('idx_friend_messages_unread');

    // Triggers
    expect(sql).toContain('friend_messages_normalize_key');
    expect(sql).toContain('friend_messages_guard_update');

    // Strict RLS (no public / global chat access)
    expect(sql).toContain('ENABLE ROW LEVEL SECURITY');
    expect(sql).toContain('friend_messages_select_friends_only');
    expect(sql).toContain('friend_messages_insert_friends_only');
    expect(sql).toContain('friend_messages_update_read_at_receiver_only');
    expect(sql).not.toMatch(/CREATE POLICY[^;]*TO\s+anon/i);

    // RPCs & safe permissions
    expect(sql).toContain('public.mark_conversation_read');
    expect(sql).toContain('public.get_friend_conversations_summary');
    expect(sql).toContain('supabase_realtime');

    const grantBlocks = sql.match(/GRANT[\s\S]*?;/gi) || [];
    expect(grantBlocks.length).toBeGreaterThanOrEqual(2);
    for (const stmt of grantBlocks) {
      expect(stmt).toMatch(/\bTO\s+authenticated\b/i);
      expect(stmt).not.toMatch(/\bFROM\s+/i);
    }

    // Even count of $$ dollar-quoting delimiters
    const dollarCount = (sql.match(/\$\$/g) || []).length;
    expect(dollarCount % 2).toBe(0);
  });

  it('builds deterministic conversation keys and sanitizes messages safely', () => {
    const a = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
    const b = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
    expect(buildConversationKey(a, b)).toBe(`${a}:${b}`);
    expect(buildConversationKey(b, a)).toBe(`${a}:${b}`);

    expect(sanitizeMessageBody('  Hello   world!  ')).toBe('Hello   world!');
    expect(sanitizeMessageBody('a'.repeat(1500)).length).toBe(MAX_MESSAGE_LENGTH);
    expect(CHAT_PAGE_SIZE).toBe(50);

    expect(CHALLENGE_MODES.map((m) => m.id)).toEqual(['pokedraft', 'pokeauction', 'arena3d', 'raid']);
    expect(CHALLENGE_MODES.every((m) => !m.title.includes('2D'))).toBe(true);

    expect(isChatMigrationMissingError({ code: '42P01', message: 'relation "friend_messages" does not exist' })).toBe(true);
    expect(isChatMigrationMissingError({ code: '23505', message: 'duplicate key' })).toBe(false);
  });

  it('parses /friends/chat and /friends/chat/:friendId routes and keeps hub BGM', () => {
    expect(parseHashRoute('/friends/chat')).toEqual({
      route: 'friends-chat',
      pokemonId: null,
      roomId: null,
    });

    const friendUuid = '22222222-2222-2222-2222-222222222222';
    expect(parseHashRoute(`/friends/chat/${friendUuid}`)).toEqual({
      route: 'friends-chat',
      pokemonId: null,
      roomId: friendUuid,
    });

    expect(buildPathForRoute('friends-chat')).toBe('/friends/chat');
    expect(buildPathForRoute('friends-chat', friendUuid)).toBe(`/friends/chat/${friendUuid}`);
    expect(resolveFallbackDestination('friends-chat')).toEqual({
      route: 'community',
      param: null,
    });
    expect(resolveBgmTrackForRoute('/friends/chat')).toBe('hub');
    expect(resolveBgmTrackForRoute(`/friends/chat/${friendUuid}`)).toBe('hub');
  });

  it('renders FriendsChatPage with frosted glassmorphism, zero global chat, and zero bottom dock', async () => {
    const { default: FriendsChatPage } = await import('../src/pages/FriendsChatPage.tsx');
    const html = renderToStaticMarkup(
      createElement(FriendsChatPage, {
        initialFriendId: null,
        onNavigate: () => {},
        onBack: () => {},
      })
    );

    expect(html).toContain('POKÉMON LEGENDS');
    expect(html).toContain('FRIENDS CHAT');
    expect(html).toContain('Connect. Chat. Challenge.');
    expect(html).toContain('bg-[#0d1422]/60');
    expect(html).toContain('backdrop-blur-md');
    expect(html).toContain('Search friends...');

    // Hard guardrails: no bottom dock, no global chat, no Arena 2D
    expect(html).not.toContain('GLOBAL CHAT');
    expect(html).not.toContain('COMMUNITY HUB');
    expect(html).not.toContain('FRIENDS HUB');
    expect(html).not.toContain('Arena 2D');
  }, 15000);

  it('renders signed-out guard cleanly on FriendsChatPage', async () => {
    const prevUser = mockAuthState.user;
    const prevReg = mockAuthState.isRegistered;
    mockAuthState.user = null;
    mockAuthState.isRegistered = false;

    try {
      const { default: FriendsChatPage } = await import('../src/pages/FriendsChatPage.tsx');
      const html = renderToStaticMarkup(
        createElement(FriendsChatPage, {
          initialFriendId: null,
          onNavigate: () => {},
          onBack: () => {},
        })
      );

      expect(html).toContain('Sign In to Chat with Friends');
      expect(html).toContain('Open Friends Hub');
      expect(html).not.toContain('GLOBAL CHAT');
    } finally {
      mockAuthState.user = prevUser;
      mockAuthState.isRegistered = prevReg;
    }
  });

  it('exposes Open Friends Chat entry point inside CommunityHubPage without introducing global chat', async () => {
    const { default: CommunityHubPage } = await import('../src/pages/CommunityHubPage.jsx');
    const html = renderToStaticMarkup(
      createElement(CommunityHubPage, { onNavigate: () => {} })
    );

    expect(html).toContain('Open Friends Chat');
    expect(html).not.toContain('GLOBAL CHAT');
  });

  it('distinguishes Host vs Guest invite cards and resolves direct host room routes across Draft, Auction & Arena 3D', () => {
    const hostId = '11111111-1111-1111-1111-111111111111';
    const guestId = '22222222-2222-2222-2222-222222222222';
    const roomId = '33333333-3333-3333-3333-333333333333';

    const inviteMsg = {
      sender_id: hostId,
      invite_payload: {
        mode: 'pokedraft',
        room_code: 'ABC123',
        room_id: roomId,
        label: '5-Slot Role Draft',
        host_handle: 'shenron',
        host_id: hostId,
      },
    };

    expect(isInviteHost(inviteMsg, hostId)).toBe(true);
    expect(isInviteHost(inviteMsg, guestId)).toBe(false);
    expect(isInviteHost(inviteMsg, null)).toBe(false);

    // Host route resolution for all 3 multiplayer invite modes
    expect(resolveHostRouteForMode('pokedraft', roomId, 'waiting')).toEqual({
      targetRoute: 'lobby',
      roomId,
    });
    expect(resolveHostRouteForMode('pokedraft', roomId, 'in_draft')).toEqual({
      targetRoute: 'draft',
      roomId,
    });
    expect(resolveHostRouteForMode('pokeauction', roomId, 'waiting')).toEqual({
      targetRoute: 'auction',
      roomId,
    });
    expect(resolveHostRouteForMode('arena3d', roomId, 'waiting')).toEqual({
      targetRoute: 'arena-3d',
      roomId,
    });

    // Arena 3D deep-link UUID resolves directly into the live Online room lobby (not Arena Home)
    expect(resolveArena2DScreenFromParam(roomId)).toEqual({
      screen: 'online',
      builderMode: null,
      onlineRoomId: roomId,
    });
    expect(resolveArena2DScreenFromParam('online')).toEqual({
      screen: 'online',
      builderMode: null,
    });
  });

  it('formats live unread chat badges cleanly (0 hidden, 1..9, 9+) and renders FRIENDS CHAT on Homepage dock', async () => {
    expect(formatUnreadBadgeLabel(0)).toBe('');
    expect(formatUnreadBadgeLabel(1)).toBe('1');
    expect(formatUnreadBadgeLabel(9)).toBe('9');
    expect(formatUnreadBadgeLabel(10)).toBe('9+');
    expect(formatUnreadBadgeLabel(42)).toBe('9+');

    expect(isViewingSenderThread('friend-1', 'friend-1')).toBe(true);
    expect(isViewingSenderThread('friend-1', 'friend-2')).toBe(false);
    expect(isViewingSenderThread(null, 'friend-1')).toBe(false);

    const { default: GameHomePage } = await import('../src/pages/GameHomePage.jsx');
    const html = renderToStaticMarkup(createElement(GameHomePage, { onNavigate: () => {} }));

    expect(html).toContain('dock-friends-hub-btn');
    expect(html).toContain('FRIENDS HUB');
    expect(html).toContain('dock-friends-chat-btn');
    expect(html).toContain('FRIENDS CHAT');
    expect(html).toContain('home-settings-btn');
    expect(html).toContain('SETTINGS');
    // Unread count defaults to 0 on SSR -> badge dot must NOT render when 0
    expect(html).not.toContain('dock-friends-chat-unread-badge');
    expect(html).not.toContain('GLOBAL CHAT');
    expect(html).not.toContain('COMMUNITY HUB');
  });
});
