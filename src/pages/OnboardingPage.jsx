import { useEffect, useMemo, useState } from 'react';
import { Check, Sparkles, X } from 'lucide-react';
import BackButton from '../components/BackButton.jsx';
import PokeLabBackdrop from '../components/lab/PokeLabBackdrop.tsx';
import { useAuth } from '../hooks/useAuth.jsx';
import { useProgression } from '../hooks/useProgression.jsx';
import { LEVEL_1_STARTERS } from '../progression/progressionConfig.js';
import {
  checkUsernameAvailable,
  validateDisplayName,
  validateUsername,
} from '../services/authService.js';

const STARTER_DISPLAY_ORDER = ['pikachu', 'charmander', 'bulbasaur', 'squirtle'];

const STARTER_THEME = {
  pikachu: {
    cardIdle:
      'border-yellow-500/25 hover:border-yellow-400/70 bg-gradient-to-b from-yellow-500/10 via-[#0C1322] to-[#090F1A]',
    cardSelected:
      'border-yellow-400 ring-2 ring-yellow-400/35 bg-gradient-to-b from-yellow-500/22 via-amber-500/10 to-[#0B1220] shadow-[0_0_28px_rgba(250,204,21,0.32)]',
    glowOrb: 'bg-yellow-400/25',
    badge: 'bg-yellow-400 text-slate-950',
    titleText: 'text-yellow-300',
    typePill: 'bg-yellow-400/15 border-yellow-400/45 text-yellow-200',
    particleDot: 'bg-yellow-300',
  },
  charmander: {
    cardIdle:
      'border-orange-500/25 hover:border-orange-400/70 bg-gradient-to-b from-orange-500/10 via-[#0C1322] to-[#090F1A]',
    cardSelected:
      'border-orange-400 ring-2 ring-orange-400/35 bg-gradient-to-b from-orange-500/22 via-red-500/10 to-[#0B1220] shadow-[0_0_28px_rgba(249,115,22,0.32)]',
    glowOrb: 'bg-orange-500/25',
    badge: 'bg-orange-400 text-slate-950',
    titleText: 'text-orange-300',
    typePill: 'bg-orange-400/15 border-orange-400/45 text-orange-200',
    particleDot: 'bg-orange-300',
  },
  bulbasaur: {
    cardIdle:
      'border-emerald-500/25 hover:border-emerald-400/70 bg-gradient-to-b from-emerald-500/10 via-[#0C1322] to-[#090F1A]',
    cardSelected:
      'border-emerald-400 ring-2 ring-emerald-400/35 bg-gradient-to-b from-emerald-500/22 via-teal-500/10 to-[#0B1220] shadow-[0_0_28px_rgba(34,197,94,0.32)]',
    glowOrb: 'bg-emerald-500/25',
    badge: 'bg-emerald-400 text-slate-950',
    titleText: 'text-emerald-300',
    typePill: 'bg-emerald-400/15 border-emerald-400/45 text-emerald-200',
    secondaryTypePill: 'bg-purple-400/15 border-purple-400/45 text-purple-200',
    particleDot: 'bg-emerald-300',
  },
  squirtle: {
    cardIdle:
      'border-sky-500/25 hover:border-sky-400/70 bg-gradient-to-b from-sky-500/10 via-[#0C1322] to-[#090F1A]',
    cardSelected:
      'border-sky-400 ring-2 ring-sky-400/35 bg-gradient-to-b from-sky-500/22 via-cyan-500/10 to-[#0B1220] shadow-[0_0_28px_rgba(56,189,248,0.32)]',
    glowOrb: 'bg-sky-400/25',
    badge: 'bg-sky-400 text-slate-950',
    titleText: 'text-sky-300',
    typePill: 'bg-sky-400/15 border-sky-400/45 text-sky-200',
    particleDot: 'bg-sky-300',
  },
};

export default function OnboardingPage({ onNavigate }) {
  const { profile, guestSession, pendingGuestMigration, completeOnboarding } = useAuth();
  const { selectStarter, refreshProgression } = useProgression();
  const initialGuestSeed = pendingGuestMigration || guestSession;

  const [username, setUsername] = useState(profile?.username || '');
  const [displayName, setDisplayName] = useState(
    profile?.display_name && profile.display_name !== 'Trainer'
      ? profile.display_name
      : initialGuestSeed?.displayName || ''
  );
  // Do not preselect any starter silently; player must consciously choose one.
  const [selectedStarterId, setSelectedStarterId] = useState(null);
  const [usernameAvailable, setUsernameAvailable] = useState(null);
  const [checkingUsername, setCheckingUsername] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  const orderedStarters = useMemo(() => {
    return STARTER_DISPLAY_ORDER.map((key) =>
      LEVEL_1_STARTERS.find((s) => s.avatarKey === key)
    ).filter(Boolean);
  }, []);

  const selectedStarter = useMemo(
    () => orderedStarters.find((s) => s.id === selectedStarterId) || null,
    [orderedStarters, selectedStarterId]
  );

  useEffect(() => {
    const clean = username.trim();
    if (validateUsername(clean)) {
      setUsernameAvailable(null);
      return;
    }

    let cancelled = false;
    setCheckingUsername(true);
    const timer = setTimeout(async () => {
      try {
        const available = await checkUsernameAvailable(clean);
        if (!cancelled) setUsernameAvailable(available);
      } catch {
        if (!cancelled) setUsernameAvailable(null);
      } finally {
        if (!cancelled) setCheckingUsername(false);
      }
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [username]);

  const usernameError = validateUsername(username);
  const displayNameError = validateDisplayName(displayName);
  const canSubmit =
    !submitting &&
    !checkingUsername &&
    !usernameError &&
    !displayNameError &&
    usernameAvailable !== false &&
    Boolean(selectedStarter);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);

    if (usernameError) return setError(usernameError);
    if (displayNameError) return setError(displayNameError);
    if (usernameAvailable === false) {
      return setError('That username is already taken. Choose a unique username.');
    }
    if (!selectedStarter) {
      return setError('Please choose one of the four starter Pokémon to begin your journey.');
    }

    setSubmitting(true);
    try {
      await completeOnboarding({
        username: username.trim().toLowerCase(),
        displayName: displayName.trim(),
        avatarKey: selectedStarter.avatarKey,
        avatarUrl: selectedStarter.artworkUrl,
      });

      try {
        await selectStarter(selectedStarter.id);
      } catch (starterErr) {
        // If a starter was already permanently linked (e.g. guest migration), keep going cleanly.
        const msg = String(starterErr?.message || '').toLowerCase();
        if (!msg.includes('already')) {
          throw starterErr;
        }
      }
      await refreshProgression();
      onNavigate('profile', null, { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative isolate min-h-dvh overflow-x-clip max-w-3xl mx-auto px-4 sm:px-6 py-10">
      <PokeLabBackdrop />
      <div className="relative z-10 pl-glass-card p-6 sm:p-8 space-y-6">
        <div className="flex items-center justify-between gap-2">
          <BackButton fallbackRoute="profile" onNavigate={onNavigate} />
          <img
            src="/pokedropin-logo.png"
            alt="PokéDropIn"
            className="h-9 sm:h-11 w-auto object-contain select-none pointer-events-none"
          />
        </div>

        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-amber-300 text-xs font-bold uppercase tracking-wider">
            <Sparkles className="w-4 h-4" />
            Trainer Onboarding
          </div>
          <h1 className="font-display text-2xl font-extrabold pl-title-gradient">
            Claim your Trainer Identity
          </h1>
          <p className="text-xs text-slate-300">
            Your username is permanently unique across PokéDropIn. Unlock and equip new Pokémon avatars through Trainer Level progression.
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-xl bg-rose-500/10 border border-rose-500/35 p-3.5 text-xs text-rose-300"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-300" htmlFor="onboard-username">
                Unique Username
              </label>
              <input
                id="onboard-username"
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="e.g. red_kanto"
                className="w-full px-3.5 py-2.5 min-h-[44px] pl-input text-sm"
              />
              <div className="text-[11px] min-h-[16px]">
                {checkingUsername && (
                  <span className="text-slate-400">Checking availability...</span>
                )}
                {!checkingUsername && usernameAvailable === true && (
                  <span className="inline-flex items-center gap-1 text-emerald-300">
                    <Check className="w-3 h-3" /> Username available
                  </span>
                )}
                {!checkingUsername && usernameAvailable === false && (
                  <span className="inline-flex items-center gap-1 text-rose-300">
                    <X className="w-3 h-3" /> Username already taken
                  </span>
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-300" htmlFor="onboard-display">
                Display Name
              </label>
              <input
                id="onboard-display"
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g. Champion Red"
                className="w-full px-3.5 py-2.5 min-h-[44px] pl-input text-sm"
              />
            </div>
          </div>

          {/* CHOOSE YOUR STARTER POKÉMON */}
          <div className="space-y-3" data-testid="choose-starter-section">
            <div>
              <h2 className="text-xs font-black uppercase tracking-widest text-amber-300">
                CHOOSE YOUR STARTER POKÉMON
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Every great journey begins with a partner. Choose your first Pokémon!
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              {orderedStarters.map((starter) => {
                const selected = selectedStarterId === starter.id;
                const theme = STARTER_THEME[starter.avatarKey] || STARTER_THEME.pikachu;
                return (
                  <button
                    key={starter.id}
                    type="button"
                    data-testid={`starter-card-${starter.avatarKey}`}
                    aria-pressed={selected}
                    onClick={() => setSelectedStarterId(starter.id)}
                    className={`group relative overflow-hidden rounded-2xl border p-4 flex flex-col items-center text-center gap-2.5 transition-all duration-300 cursor-pointer ${
                      selected
                        ? `${theme.cardSelected} -translate-y-1`
                        : `${theme.cardIdle} hover:-translate-y-1`
                    }`}
                  >
                    {/* Subtle elemental glow behind artwork */}
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none absolute top-5 w-24 h-24 rounded-full blur-2xl transition-opacity duration-300 ${
                        theme.glowOrb
                      } ${selected ? 'opacity-90' : 'opacity-35 group-hover:opacity-65'}`}
                    />

                    {/* Subtle energy particles when selected */}
                    {selected && (
                      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
                        <span
                          className={`absolute top-4 left-4 w-1.5 h-1.5 rounded-full animate-ping ${theme.particleDot}`}
                        />
                        <span
                          className={`absolute bottom-12 right-4 w-1.5 h-1.5 rounded-full animate-pulse ${theme.particleDot}`}
                        />
                      </div>
                    )}

                    {/* Selected Checkmark */}
                    <div
                      className={`absolute top-2.5 right-2.5 w-6 h-6 rounded-full flex items-center justify-center transition-all ${
                        selected
                          ? `${theme.badge} scale-100 shadow-md`
                          : 'bg-slate-900/70 border border-slate-700/70 text-transparent scale-90'
                      }`}
                    >
                      <Check className="w-3.5 h-3.5 stroke-[3]" />
                    </div>

                    <div className="relative z-10 w-24 h-24 flex items-center justify-center mt-1">
                      <img
                        src={starter.artworkUrl}
                        alt={starter.displayName}
                        className={`w-24 h-24 object-contain drop-shadow-[0_10px_18px_rgba(0,0,0,0.65)] transition-transform duration-300 ${
                          selected ? 'scale-110' : 'group-hover:scale-105'
                        }`}
                      />
                    </div>

                    <div className="relative z-10 space-y-1.5 w-full">
                      <div
                        className={`text-sm font-black tracking-wide ${
                          selected ? theme.titleText : 'text-white'
                        }`}
                      >
                        {starter.displayName}
                      </div>

                      <div className="flex flex-wrap items-center justify-center gap-1">
                        <span
                          className={`px-2 py-0.5 rounded-full border text-[10px] font-black uppercase tracking-wider ${theme.typePill}`}
                        >
                          {starter.primaryType}
                        </span>
                        {starter.secondaryType && (
                          <span
                            className={`px-2 py-0.5 rounded-full border text-[10px] font-black uppercase tracking-wider ${
                              theme.secondaryTypePill || theme.typePill
                            }`}
                          >
                            {starter.secondaryType}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="submit"
            disabled={!canSubmit}
            className="w-full pl-btn-primary uppercase tracking-wider text-xs sm:text-sm disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
          >
            {submitting
              ? 'Saving Trainer Profile...'
              : selectedStarter
                ? `Begin Journey with ${selectedStarter.displayName}`
                : 'Select a Starter Pokémon to Continue'}
          </button>
        </form>
      </div>
    </div>
  );
}
