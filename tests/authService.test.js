import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const authCalls = [];
const rpcMock = vi.fn();
const fromMock = vi.fn();

const mockSupabase = {
  auth: {
    signUp: vi.fn(async (args) => {
      authCalls.push(['signUp', args]);
      return { data: { user: { id: 'u-1', email: args.email }, session: null }, error: null };
    }),
    signInWithPassword: vi.fn(async (args) => {
      authCalls.push(['signIn', args]);
      if (args.password === 'wrongpass') {
        return { data: null, error: { message: 'Invalid login credentials' } };
      }
      return {
        data: {
          user: { id: 'u-1', email: args.email },
          session: { access_token: 'tok', user: { id: 'u-1', email: args.email } },
        },
        error: null,
      };
    }),
    signOut: vi.fn(async () => ({ error: null })),
    resend: vi.fn(async (args) => {
      authCalls.push(['resend', args]);
      return { data: {}, error: null };
    }),
    resetPasswordForEmail: vi.fn(async () => ({ error: null })),
    updateUser: vi.fn(async () => ({ data: { user: { id: 'u-1' } }, error: null })),
  },
  rpc: rpcMock,
  from: fromMock,
};

vi.mock('../src/services/supabaseClient.js', () => ({
  isSupabaseConfigured: () => true,
  supabase: mockSupabase,
}));

const {
  checkUsernameAvailable,
  completePlayerOnboarding,
  ensureMyTrainerProfile,
  mapAuthError,
  parseAuthCallbackError,
  resendVerificationEmail,
  sendPasswordResetEmail,
  signInWithEmail,
  signOut,
  signUpWithEmail,
  updatePlayerProfile,
  validateDisplayName,
  validateEmail,
  validatePassword,
  validateUsername,
} = await import('../src/services/authService.js');

describe('Phase 3 Authentication & Player Profile Service', () => {
  beforeEach(() => {
    authCalls.length = 0;
    rpcMock.mockReset();
    fromMock.mockReset();
  });

  it('validates email, password, username, and display name inputs', () => {
    expect(validateEmail('bad-email')).toBeTruthy();
    expect(validateEmail('red@kanto.gg')).toBeNull();
    expect(validatePassword('short')).toBeTruthy();
    expect(validatePassword('strongpass1')).toBeNull();
    expect(validateUsername('ab')).toBeTruthy();
    expect(validateUsername('bad name!')).toBeTruthy();
    expect(validateUsername('red_kanto')).toBeNull();
    expect(validateDisplayName('')).toBeTruthy();
    expect(validateDisplayName('Champion Red')).toBeNull();
  });

  it('handles sign up, sign in, friendly invalid credential errors, sign out, and password reset', async () => {
    const signUpRes = await signUpWithEmail({
      email: 'red@kanto.gg',
      password: 'password123',
    });
    expect(signUpRes.user.email).toBe('red@kanto.gg');

    const signInRes = await signInWithEmail({
      email: 'red@kanto.gg',
      password: 'password123',
    });
    expect(signInRes.session.access_token).toBe('tok');

    await expect(
      signInWithEmail({ email: 'red@kanto.gg', password: 'wrongpass' })
    ).rejects.toThrow(/Incorrect email or password/i);

    await sendPasswordResetEmail('red@kanto.gg');
    expect(mockSupabase.auth.resetPasswordForEmail).toHaveBeenCalledTimes(1);

    await signOut();
    expect(mockSupabase.auth.signOut).toHaveBeenCalledTimes(1);
  });

  it('prevents duplicate usernames via server availability check and unique error mapping', async () => {
    rpcMock.mockResolvedValueOnce({ data: false, error: null });
    const available = await checkUsernameAvailable('red_kanto');
    expect(available).toBe(false);

    rpcMock.mockResolvedValueOnce({
      data: null,
      error: { code: '23505', message: 'Username "red_kanto" is already taken' },
    });
    await expect(
      completePlayerOnboarding({
        username: 'red_kanto',
        displayName: 'Red',
        avatarKey: 'pikachu',
      })
    ).rejects.toThrow(/already taken/i);

    expect(mapAuthError({ code: '23505', message: 'duplicate key value' })).toMatch(
      /already taken/i
    );
  });

  it('completes onboarding and updates display name and avatar via RPC', async () => {
    rpcMock.mockResolvedValueOnce({
      data: {
        id: 'u-1',
        username: 'blue_oak',
        display_name: 'Blue',
        avatar_key: 'blastoise',
        onboarding_completed: true,
      },
      error: null,
    });

    const onboarded = await completePlayerOnboarding({
      username: 'blue_oak',
      displayName: 'Blue',
      avatarKey: 'blastoise',
    });
    expect(onboarded.onboarding_completed).toBe(true);
    expect(onboarded.username).toBe('blue_oak');

    rpcMock.mockResolvedValueOnce({
      data: {
        id: 'u-1',
        username: 'blue_oak',
        display_name: 'Champion Blue',
        avatar_key: 'charizard',
      },
      error: null,
    });

    const updated = await updatePlayerProfile({
      displayName: 'Champion Blue',
      avatarKey: 'charizard',
    });
    expect(updated.display_name).toBe('Champion Blue');
  });

  it('handles verification email resend, expired callback links, duplicate signup obfuscation, and profile recovery', async () => {
    const resent = await resendVerificationEmail('red@kanto.gg');
    expect(resent).toEqual({ sent: true, email: 'red@kanto.gg' });
    expect(authCalls.some(([type, args]) => type === 'resend' && args.type === 'signup')).toBe(true);

    const expired = parseAuthCallbackError(
      '?error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired',
      ''
    );
    expect(expired?.errorCode).toBe('otp_expired');
    expect(expired?.errorMessage).toContain('expired or is invalid');

    mockSupabase.auth.signUp.mockResolvedValueOnce({
      data: { user: { id: 'u-dup', email: 'red@kanto.gg', identities: [] }, session: null },
      error: null,
    });
    await expect(
      signUpWithEmail({ email: 'red@kanto.gg', password: 'password123' })
    ).rejects.toThrow(/already exists/i);

    rpcMock.mockResolvedValueOnce({
      data: { id: 'u-1', display_name: 'Trainer', onboarding_completed: false },
      error: null,
    });
    const recovered = await ensureMyTrainerProfile();
    expect(recovered.id).toBe('u-1');
    expect(rpcMock).toHaveBeenCalledWith('ensure_my_trainer_profile');

    const sql = readFileSync(
      resolve('supabase/migrations/034_auto_trainer_profile_and_auth_recovery.sql'),
      'utf8'
    );
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.handle_new_auth_user');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.ensure_my_trainer_profile');
    expect(sql).toContain('public._prog_ensure_trainer_row');
    expect(sql).toContain('ON CONFLICT (id) DO NOTHING');
  });
});
