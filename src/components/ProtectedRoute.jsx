import { Lock, Play } from 'lucide-react';
import { useAuth } from '../hooks/useAuth.jsx';

export default function ProtectedRoute({
  children,
  requireOnboarding = true,
  onNavigate,
}) {
  const { loading, profileLoading, profile, isAuthenticated, needsOnboarding, continueAsGuest } = useAuth();

  // Only show loading placeholder if session hasn't resolved yet (or registered user has no cached profile yet)
  if (loading || (isAuthenticated && profileLoading && !profile)) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10 space-y-4">
        <div className="h-12 rounded-2xl bg-[#111827] border border-slate-800 animate-pulse" />
        <div className="h-64 rounded-2xl bg-[#111827] border border-slate-800 animate-pulse" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="max-w-lg mx-auto px-4 sm:px-6 py-12">
        <div className="rounded-2xl bg-[#111827] border border-slate-800 p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-amber-400/15 border border-amber-400/35 flex items-center justify-center text-amber-300 mx-auto">
            <Lock className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h2 className="font-display text-xl font-bold text-slate-100">
              Account Required for Private Online Rooms
            </h2>
            <p className="text-sm text-slate-400">
              Private multiplayer lobbies, invite codes, and live online rooms validate trainer ownership on the server. Sign in to continue online, or jump straight into PokéDraft vs CPU as a Guest!
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => {
                continueAsGuest();
                onNavigate('draft-local', 'cpu:normal');
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-400 text-slate-950 font-bold text-sm hover:bg-emerald-300 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" fill="currentColor" />
              Continue as Guest (vs CPU)
            </button>
            <button
              type="button"
              onClick={() => onNavigate('login')}
              className="px-4 py-2 rounded-xl bg-amber-400 text-slate-950 font-semibold text-sm hover:bg-amber-300 cursor-pointer"
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => onNavigate('register')}
              className="px-4 py-2 rounded-xl bg-slate-900 border border-slate-700 text-slate-200 font-semibold text-sm hover:border-slate-600 cursor-pointer"
            >
              Create Account
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (requireOnboarding && needsOnboarding) {
    return (
      <div className="max-w-lg mx-auto px-4 sm:px-6 py-12">
        <div className="rounded-2xl bg-[#111827] border border-amber-400/30 p-8 text-center space-y-4">
          <h2 className="font-display text-xl font-bold text-slate-100">
            Complete Trainer Onboarding
          </h2>
          <p className="text-sm text-slate-400">
            Choose your unique trainer username and avatar before entering private rooms.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('onboarding')}
            className="px-5 py-2.5 rounded-xl bg-amber-400 text-slate-950 font-semibold text-sm hover:bg-amber-300 cursor-pointer"
          >
            Finish Onboarding
          </button>
        </div>
      </div>
    );
  }

  return children;
}
