import { useState } from 'react';
import { AlertTriangle, CheckCircle2, Play, Sparkles, UserPlus } from 'lucide-react';
import BackButton from '../components/BackButton.jsx';
import { useAuth } from '../hooks/useAuth.jsx';
import { validateEmail, validatePassword } from '../services/authService.js';
import { isSupabaseConfigured } from '../services/supabaseClient.js';

export default function RegisterPage({ onNavigate }) {
  const { signUp, resendVerification, continueAsGuest, guestSession } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [resendMessage, setResendMessage] = useState(null);
  const [error, setError] = useState(null);
  const [confirmationPending, setConfirmationPending] = useState(false);

  const configured = isSupabaseConfigured();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);

    const emailErr = validateEmail(email);
    if (emailErr) return setError(emailErr);

    const passErr = validatePassword(password);
    if (passErr) return setError(passErr);

    if (password !== confirmPassword) {
      return setError('Passwords do not match.');
    }

    setSubmitting(true);
    try {
      const data = await signUp({ email, password });
      if (data?.session) {
        onNavigate('onboarding', null, { replace: true });
      } else {
        setConfirmationPending(true);
      }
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
            <UserPlus className="w-4 h-4" />
            Trainer Registration
          </div>
          <h1 className="font-display text-2xl font-extrabold pl-title-gradient">
            Create your Arena account
          </h1>
          <p className="text-xs text-slate-300">
            Register with email and password, then pick your unique trainer username during onboarding.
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
            className="rounded-xl bg-rose-500/10 border border-rose-500/35 p-3.5 text-xs text-rose-300"
          >
            {error}
          </div>
        )}

        {!confirmationPending && (
          <div className="pl-glass-inset border-cyan-400/35 p-4 space-y-2.5">
            <div className="text-xs font-extrabold uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
              Want to jump straight in?
            </div>
            {guestSession && (
              <p className="text-[11px] text-slate-200">
                Creating an account preserves your Guest identity (<strong className="text-amber-300">{guestSession.displayName}</strong>) and unlocks persistent history &amp; online multiplayer rooms.
              </p>
            )}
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

        {confirmationPending ? (
          <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/35 p-4 space-y-3 text-xs text-emerald-200">
            <div className="flex items-center gap-2 font-semibold">
              <CheckCircle2 className="w-4 h-4" />
              Account Created — Check Your Email
            </div>
            <p className="text-slate-300 leading-relaxed">
              We sent a verification link to <strong>{email}</strong>. Confirm your email address, then sign in to complete your trainer onboarding.
            </p>
            {resendMessage && (
              <div className="rounded-lg bg-emerald-500/15 border border-emerald-400/40 px-3 py-2 text-[11px] text-emerald-200">
                {resendMessage}
              </div>
            )}
            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                disabled={resending}
                onClick={async () => {
                  setError(null);
                  setResendMessage(null);
                  setResending(true);
                  try {
                    await resendVerification(email);
                    setResendMessage(`Verification email resent to ${email}.`);
                  } catch (err) {
                    setError(err.message);
                  } finally {
                    setResending(false);
                  }
                }}
                className="flex-1 py-2 rounded-xl bg-slate-900 border border-emerald-400/40 hover:border-emerald-300 text-emerald-200 font-semibold disabled:opacity-50 cursor-pointer"
              >
                {resending ? 'Resending...' : 'Resend Verification Email'}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('login')}
                className="flex-1 py-2 rounded-xl bg-amber-400 text-slate-950 font-semibold cursor-pointer"
              >
                Go to Sign In
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-300" htmlFor="reg-email">
                Email Address
              </label>
              <input
                id="reg-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="trainer@example.com"
                className="w-full px-3.5 py-2.5 min-h-[44px] pl-input text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-300" htmlFor="reg-password">
                Password
              </label>
              <input
                id="reg-password"
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 8 characters"
                className="w-full px-3.5 py-2.5 min-h-[44px] pl-input text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-300" htmlFor="reg-confirm">
                Confirm Password
              </label>
              <input
                id="reg-confirm"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter password"
                className="w-full px-3.5 py-2.5 min-h-[44px] pl-input text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={submitting || !configured}
              className="w-full pl-btn-primary text-sm disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
            >
              {submitting ? 'Creating account...' : 'Create Account'}
            </button>
          </form>
        )}

        <div className="pt-4 border-t border-white/10 text-center text-xs text-slate-300">
          Already have an account?{' '}
          <button
            type="button"
            onClick={() => onNavigate('login')}
            className="text-amber-300 font-semibold hover:underline cursor-pointer"
          >
            Sign in
          </button>
        </div>
      </div>
    </div>
  );
}
