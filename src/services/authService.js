import { isSupabaseConfigured, supabase } from './supabaseClient.js';

function assertSupabase() {
  if (!isSupabaseConfigured() || !supabase) {
    throw new Error(
      'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env.'
    );
  }
  return supabase;
}

export function validateEmail(email) {
  const trimmed = String(email || '').trim();
  if (!trimmed) return 'Email address is required.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
    return 'Please enter a valid email address.';
  }
  return null;
}

export function validatePassword(password) {
  const val = String(password || '');
  if (!val) return 'Password is required.';
  if (val.length < 8) return 'Password must be at least 8 characters long.';
  return null;
}

export function validateUsername(username) {
  const trimmed = String(username || '').trim();
  if (!trimmed) return 'Username is required.';
  if (!/^[a-zA-Z0-9_]{3,24}$/.test(trimmed)) {
    return 'Username must be 3–24 characters using only letters, numbers, or underscores.';
  }
  return null;
}

export function validateDisplayName(displayName) {
  const trimmed = String(displayName || '').trim();
  if (!trimmed) return 'Display name is required.';
  if (trimmed.length > 40) return 'Display name must be 40 characters or fewer.';
  return null;
}

export function mapAuthError(error) {
  if (!error) return 'An unexpected authentication error occurred.';
  const msg = String(error.message || error || '');
  const lower = msg.toLowerCase();

  if (lower.includes('invalid login credentials')) {
    return 'Incorrect email or password. Please check your credentials and try again.';
  }
  if (lower.includes('email not confirmed')) {
    return 'Please confirm your email address using the link sent to your inbox before logging in.';
  }
  if (lower.includes('otp_expired') || lower.includes('link is invalid') || lower.includes('has expired')) {
    return 'This verification link has expired or is invalid. Request a new verification email below.';
  }
  if (lower.includes('user already registered')) {
    return 'An account with this email already exists. Try signing in instead.';
  }
  if (lower.includes('password should be at least')) {
    return 'Password is too short. Use at least 8 characters.';
  }
  if (lower.includes('rate limit') || lower.includes('too many requests')) {
    return 'Too many attempts. Please wait a moment and try again.';
  }
  if (error.code === '23505' || lower.includes('already taken') || lower.includes('duplicate key')) {
    return 'That username is already taken. Please choose a different username.';
  }
  return msg;
}

function getAuthRedirectUrl(path = '/login') {
  if (typeof window === 'undefined' || !window.location?.origin) return undefined;
  return `${window.location.origin}${path}`;
}

export function parseAuthCallbackError(
  search = typeof window !== 'undefined' ? window.location?.search ?? '' : '',
  hash = typeof window !== 'undefined' ? window.location?.hash ?? '' : ''
) {
  const searchParams = new URLSearchParams(search || '');
  const hashQuery = String(hash || '').replace(/^#/, '');
  const hashParams = new URLSearchParams(hashQuery.includes('=') ? hashQuery : '');

  const errorCode = searchParams.get('error_code') || hashParams.get('error_code') || '';
  const errorName = searchParams.get('error') || hashParams.get('error') || '';
  const errorDesc =
    searchParams.get('error_description') || hashParams.get('error_description') || '';

  if (!errorCode && !errorName && !errorDesc) return null;

  const combined = `${errorCode} ${errorName} ${errorDesc}`.trim();
  return {
    errorCode: errorCode || errorName || 'AUTH_CALLBACK_ERROR',
    errorMessage: mapAuthError({ message: combined }),
  };
}

export async function signUpWithEmail({ email, password }) {
  const client = assertSupabase();
  const redirectTo = getAuthRedirectUrl('/login');
  const { data, error } = await client.auth.signUp({
    email: String(email).trim(),
    password,
    options: redirectTo ? { emailRedirectTo: redirectTo } : undefined,
  });
  if (error) throw new Error(mapAuthError(error));

  // Supabase obfuscates existing confirmed emails by returning identities: [] with no session
  if (
    data?.user &&
    Array.isArray(data.user.identities) &&
    data.user.identities.length === 0 &&
    !data.session
  ) {
    throw new Error(
      'An account with this email already exists. Try signing in or resending your verification email.'
    );
  }
  return data;
}

export async function resendVerificationEmail(email) {
  const client = assertSupabase();
  const cleanEmail = String(email || '').trim();
  const emailErr = validateEmail(cleanEmail);
  if (emailErr) throw new Error(emailErr);

  const redirectTo = getAuthRedirectUrl('/login');
  const { error } = await client.auth.resend({
    type: 'signup',
    email: cleanEmail,
    options: redirectTo ? { emailRedirectTo: redirectTo } : undefined,
  });
  if (error) throw new Error(mapAuthError(error));
  return { sent: true, email: cleanEmail };
}

/**
 * Checks/attempts Supabase anonymous sign-in when enabled on the Supabase project.
 * If anonymous auth is disabled on the project (e.g. anonymous_provider_disabled),
 * throws an error tagged with `code = 'ANON_AUTH_DISABLED'` so callers fall back
 * seamlessly to client-side verified Guest Mode without blocking play.
 */
export async function signInAsAnonymousGuest({ displayName = null } = {}) {
  const client = assertSupabase();
  if (typeof client.auth?.signInAnonymously !== 'function') {
    const err = new Error('Supabase anonymous authentication is unavailable in this client.');
    err.code = 'ANON_AUTH_DISABLED';
    throw err;
  }
  const options = displayName
    ? { options: { data: { display_name: String(displayName).trim().slice(0, 40) } } }
    : undefined;
  const { data, error } = await client.auth.signInAnonymously(options);
  if (error) {
    const msg = String(error.message || '');
    if (/anonymous.*disabled|sign-?ins are disabled/i.test(msg)) {
      const err = new Error(msg);
      err.code = 'ANON_AUTH_DISABLED';
      throw err;
    }
    throw new Error(mapAuthError(error));
  }
  return data;
}

/**
 * Safely links an active Supabase anonymous user to a permanent email/password login
 * using `supabase.auth.updateUser`, preserving the existing user UUID without
 * creating duplicate profile records.
 */
export async function linkAnonymousGuestToEmail({ email, password }) {
  const client = assertSupabase();
  const { data: sessionRes } = await client.auth.getSession();
  const currentUser = sessionRes?.session?.user || null;
  if (!currentUser?.is_anonymous) {
    throw new Error('No active anonymous Supabase session to link.');
  }
  const { data, error } = await client.auth.updateUser({
    email: String(email).trim(),
    password,
  });
  if (error) throw new Error(mapAuthError(error));
  return data;
}

export async function signInWithEmail({ email, password }) {
  const client = assertSupabase();
  const { data, error } = await client.auth.signInWithPassword({
    email: String(email).trim(),
    password,
  });
  if (error) throw new Error(mapAuthError(error));
  return data;
}

export async function signOut() {
  const client = assertSupabase();
  const { error } = await client.auth.signOut();
  if (error) throw new Error(mapAuthError(error));
}

export async function sendPasswordResetEmail(email) {
  const client = assertSupabase();
  const redirectTo =
    typeof window !== 'undefined' ? `${window.location.origin}/#/login` : undefined;
  const { error } = await client.auth.resetPasswordForEmail(
    String(email).trim(),
    redirectTo ? { redirectTo } : undefined
  );
  if (error) throw new Error(mapAuthError(error));
}

export async function updatePassword(newPassword) {
  const client = assertSupabase();
  const { data, error } = await client.auth.updateUser({ password: newPassword });
  if (error) throw new Error(mapAuthError(error));
  return data;
}

export async function fetchPlayerProfile(userId) {
  const client = assertSupabase();
  const { data, error } = await client
    .from('player_profiles')
    .select('*')
    .eq('id', userId)
    .maybeSingle();

  if (error) throw new Error(mapAuthError(error));
  return data;
}

export async function ensureMyTrainerProfile() {
  const client = assertSupabase();
  const { data, error } = await client.rpc('ensure_my_trainer_profile');
  if (error) throw new Error(mapAuthError(error));
  return data;
}

export async function checkUsernameAvailable(username) {
  const client = assertSupabase();
  const { data, error } = await client.rpc('check_username_available', {
    p_username: String(username || '').trim(),
  });
  if (error) throw new Error(mapAuthError(error));
  return Boolean(data);
}

export async function completePlayerOnboarding({
  username,
  displayName,
  avatarKey,
  avatarUrl = null,
}) {
  const client = assertSupabase();
  const { data, error } = await client.rpc('complete_player_onboarding', {
    p_username: String(username).trim(),
    p_display_name: String(displayName).trim(),
    p_avatar_key: avatarKey || 'pikachu',
    p_avatar_url: avatarUrl,
  });
  if (error) throw new Error(mapAuthError(error));
  return data;
}

export async function updatePlayerProfile({
  displayName,
  avatarKey = null,
  avatarUrl = null,
}) {
  const client = assertSupabase();
  const { data, error } = await client.rpc('update_player_profile', {
    p_display_name: String(displayName).trim(),
    p_avatar_key: avatarKey,
    p_avatar_url: avatarUrl,
  });
  if (error) throw new Error(mapAuthError(error));
  return data;
}

export async function updateTrainerUsername(username) {
  const client = assertSupabase();
  const clean = String(username || '').trim().toLowerCase();
  const validationErr = validateUsername(clean);
  if (validationErr) throw new Error(validationErr);
  const { data, error } = await client.rpc('update_trainer_username', {
    p_username: clean,
  });
  if (error) throw new Error(mapAuthError(error));
  return data;
}

export async function fetchPlayerProfileStats(userId = null) {
  const client = assertSupabase();
  const { data, error } = await client.rpc('get_player_profile_stats');
  if (error) throw new Error(mapAuthError(error));

  const base = {
    rooms_created: data?.rooms_created ?? 0,
    rooms_joined: data?.rooms_joined ?? 0,
    active_room_id: data?.active_room_id ?? null,
    active_room: null,
    drafts_completed: null,
    pokemon_drafted: null,
    battles_won: null,
  };

  if (!userId) return base;

  const [draftsRes, slotsRes, winsRes, activeRoomRes] = await Promise.all([
    client
      .from('draft_sessions')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'completed')
      .or(`host_id.eq.${userId},guest_id.eq.${userId}`),
    client
      .from('draft_team_slots')
      .select('id', { count: 'exact', head: true })
      .eq('player_id', userId),
    client
      .from('battle_matches')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'completed')
      .eq('winner_player_id', userId),
    base.active_room_id
      ? client
          .from('rooms')
          .select('id, room_name, invite_code, game_mode, status, is_cpu_match')
          .eq('id', base.active_room_id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);

  if (!draftsRes.error && typeof draftsRes.count === 'number') {
    base.drafts_completed = draftsRes.count;
  }
  if (!slotsRes.error && typeof slotsRes.count === 'number') {
    base.pokemon_drafted = slotsRes.count;
  }
  if (!winsRes.error && typeof winsRes.count === 'number' && winsRes.count > 0) {
    base.battles_won = winsRes.count;
  }
  if (!activeRoomRes.error && activeRoomRes.data) {
    base.active_room = activeRoomRes.data;
  }

  return base;
}
