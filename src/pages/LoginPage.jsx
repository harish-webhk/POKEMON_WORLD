import { useState } from 'react';
import { AlertTriangle, CheckCircle2, KeyRound, LogIn, Play, Sparkles } from 'lucide-react';
import BackButton from '../components/BackButton.jsx';
import { useAuth } from '../hooks/useAuth.jsx';
import { validateEmail, validatePassword } from '../services/authService.js';
import { isSupabaseConfigured } from '../services/supabaseClient.js';

export default function LoginPage({ onNavigate }) {
  const {
    signIn,
    resendVerification,
    resetPassword,
    updatePassword,
    passwordRecoveryMode,
    authCallbackError,
    clearAuthCallbackError,
    continueAsGuest,
    activeTrainer,
  } = useAuth();
  const [mode, setMode] = useState(passwordRecoveryMode ? 'update-password' : 'login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState(authCallbackError?.errorMessage || null);
  const [message, setMessage] = useState(null);

  const showResendVerification = Boolean(
    error &&
      (error.toLowerCase().includes('confirm your email') ||
        error.toLowerCase().includes('verification link'))
  );

  const handleResendVerification = async () => {
    setMessage(null);
    setResending(true);
    try {
      await resendVerification(email);
      setError(null);
      clearAuthCallbackError?.();
      setMessage(`A fresh verification link was sent to ${email.trim()}.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setResending(false);
    }
  };

  const configured = isSupabaseConfigured();

  const handleLogin = async (e) => {
    e.preventDefault();
    setError(null);
    setMessage(null);

    const emailErr = validateEmail(email);
    if (emailErr) return setError(emailErr);
    if (!password) return setError('Password is required.');

    setSubmitting(true);
    try {
      await signIn({ email, password });
      onNavigate('profile', null, { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetRequest = async (e) => {
    e.preventDefault();
    setError(null);
    setMessage(null);

    const emailErr = validateEmail(email);
    if (emailErr) return setError(emailErr);

    setSubmitting(true);
    try {
      await resetPassword(email);
      setMessage('Password reset instructions have been sent to your email address.');
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handlePasswordUpdate = async (e) => {
    e.preventDefault();
    setError(null);
    setMessage(null);

    const passErr = validatePassword(newPassword);
    if (passErr) return setError(passErr);

    setSubmitting(true);
    try {
      await updatePassword(newPassword);
      setMessage('Password updated successfully.');
      setMode('login');
      onNavigate('profile', null, { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-dvh overflow-x-hidden max-w-md mx-auto px-4 sm:px-6 py-10 flex items-center">
      <div className="w-full pl-glass-card p-6 sm:p-8 space-y-6">
        <div className="flex items-center justify-between gap-2">
          <BackButton fallbackRoute="home" onNavigate={onNavigate} />
        </div>
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-amber-300 text-xs font-bold uppercase tracking-wider">
            {mode === 'login' ? (
              <>
                <LogIn className="w-4 h-4" />
                Trainer Login
              </>
            ) : (
              <>
                <KeyRound className="w-4 h-4" />
                Password Recovery
              </>
            )}
          </div>
          <h1 className="font-display text-2xl font-extrabold pl-title-gradient">
            {mode === 'login'
              ? 'Sign in to Draft Arena'
              : mode === 'reset'
                ? 'Reset your password'
                : 'Set a new password'}
          </h1>
          <p className="text-xs text-slate-300">
            {mode === 'login'
              ? 'Access private multiplayer lobbies and your trainer profile.'
              : mode === 'reset'
                ? 'Enter your account email and Supabase will send a recovery link.'
                : 'Choose a strong new password (minimum 8 characters).'}
          </p>
        </div>

        {!configured && (
          <div className="rounded-xl bg-amber-500/10 border border-amber-500/35 p-3.5 text-xs text-amber-200 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              Supabase environment keys are not configured in <code className="bg-slate-900 px-1 rounded">.env</code>.
            </span>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-xl bg-rose-500/10 border border-rose-500/35 p-3.5 text-xs text-rose-300 space-y-2.5"
          >
            <div>{error}</div>
            {showResendVerification && (
              <button
                type="button"
                disabled={resending}
                onClick={handleResendVerification}
                className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-[11px] disabled:opacity-50 cursor-pointer"
              >
                {resending ? 'Sending verification link...' : 'Resend Verification Email'}
              </button>
            )}
          </div>
        )}

        {message && (
          <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/35 p-3.5 text-xs text-emerald-300 flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{message}</span>
          </div>
        )}

        {mode === 'login' && (
          <div className="pl-glass-inset border-cyan-400/35 p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-extrabold uppercase tracking-wider text-cyan-300 inline-flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                Play Immediately · No Account Needed
              </span>
              {activeTrainer?.isGuest && (
                <span className="font-mono-num text-[11px] font-bold text-slate-200">
                  {activeTrainer.displayName}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                continueAsGuest();
                onNavigate('home');
              }}
              className="w-full pl-btn-cyan text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Play className="w-4 h-4" fill="currentColor" />
              Continue as Guest
            </button>
          </div>
        )}

        {mode === 'login' && (
          <form onSubmit={handleLogin} className="space-y-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-300" htmlFor="login-email">
                Email Address
              </label>
              <input
                id="login-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="trainer@example.com"
                className="w-full px-3.5 py-2.5 min-h-[44px] pl-input text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-semibold text-slate-300" htmlFor="login-password">
                  Password
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setMessage(null);
                    setMode('reset');
                  }}
                  className="text-xs text-amber-300 hover:underline cursor-pointer"
                >
                  Forgot password?
                </button>
              </div>
              <input
                id="login-password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-3.5 py-2.5 min-h-[44px] pl-input text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={submitting || !configured}
              className="w-full pl-btn-primary text-sm disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
            >
              {submitting ? 'Signing in...' : 'Sign In'}
            </button>
          </form>
        )}

        {mode === 'reset' && (
          <form onSubmit={handleResetRequest} className="space-y-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-300" htmlFor="reset-email">
                Account Email
              </label>
              <input
                id="reset-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="trainer@example.com"
                className="w-full px-3.5 py-2.5 min-h-[44px] pl-input text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={submitting || !configured}
              className="w-full pl-btn-gold text-sm disabled:opacity-50 cursor-pointer"
            >
              {submitting ? 'Sending link...' : 'Send Reset Email'}
            </button>

            <button
              type="button"
              onClick={() => setMode('login')}
              className="w-full py-2 text-xs text-slate-400 hover:text-slate-200 cursor-pointer"
            >
              Back to Sign In
            </button>
          </form>
        )}

        {mode === 'update-password' && (
          <form onSubmit={handlePasswordUpdate} className="space-y-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-300" htmlFor="new-password">
                New Password
              </label>
              <input
                id="new-password"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Minimum 8 characters"
                className="w-full px-3.5 py-2.5 min-h-[44px] pl-input text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="w-full pl-btn-gold text-sm disabled:opacity-50 cursor-pointer"
            >
              {submitting ? 'Updating...' : 'Update Password'}
            </button>
          </form>
        )}

        <div className="pt-4 border-t border-white/10 text-center text-xs text-slate-300">
          New to Pokémon Draft Arena?{' '}
          <button
            type="button"
            onClick={() => onNavigate('register')}
            className="text-amber-300 font-semibold hover:underline cursor-pointer"
          >
            Create an account
          </button>
        </div>
      </div>
    </div>
  );
}
