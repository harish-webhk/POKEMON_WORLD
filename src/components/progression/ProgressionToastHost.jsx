import { AlertTriangle, Award, Crown, Sparkles, Trophy, X } from 'lucide-react';
import { useProgression } from '../../hooks/useProgression.jsx';
import StarterSelectionModal from './StarterSelectionModal.jsx';
import MilestoneRewardModal, { ArceusRevealModal } from './MilestoneRewardModal.jsx';
import MysteryRevealModal from './MysteryRevealModal.jsx';

export default function ProgressionToastHost() {
  const {
    toasts,
    dismissToast,
    starterModalOpen,
    setStarterModalOpen,
    selectStarter,
    activeMilestoneLevel,
    setActiveMilestoneLevel,
    activeMysteryLevel,
    setActiveMysteryLevel,
    revealedMysteryPokemon,
    setRevealedMysteryPokemon,
    revealMysteryMilestone,
    bundle,
    claimMilestone,
    busyAction,
    isClaimingKey,
    level100RewardEntry,
    arceusRevealOpen,
    setArceusRevealOpen,
    equipAvatar,
  } = useProgression();

  const activeMilestone = activeMilestoneLevel
    ? (bundle?.milestones || []).find((m) => m.milestone_level === activeMilestoneLevel) || null
    : null;

  return (
    <>
      <StarterSelectionModal
        open={starterModalOpen}
        onClose={() => setStarterModalOpen(false)}
        onSelectStarter={selectStarter}
        busy={busyAction}
      />

      <MilestoneRewardModal
        milestone={activeMilestone}
        onClose={() => setActiveMilestoneLevel(null)}
        onClaimMilestone={claimMilestone}
        busy={
          activeMilestone
            ? Boolean(isClaimingKey?.(`milestone:${activeMilestone.milestone_level}`))
            : false
        }
      />

      <MysteryRevealModal
        milestoneLevel={activeMysteryLevel}
        revealedPokemon={revealedMysteryPokemon}
        onReveal={revealMysteryMilestone}
        onEquip={equipAvatar}
        onClose={() => {
          setActiveMysteryLevel(null);
          setRevealedMysteryPokemon(null);
        }}
        busy={
          activeMysteryLevel
            ? Boolean(isClaimingKey?.(`mystery:${activeMysteryLevel}`))
            : false
        }
      />

      <ArceusRevealModal
        open={arceusRevealOpen}
        rewardEntry={level100RewardEntry}
        onClose={() => setArceusRevealOpen(false)}
        onEquipReward={equipAvatar}
      />

      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="fixed bottom-[calc(88px+env(safe-area-inset-bottom,0px))] md:bottom-24 right-4 z-[60] flex flex-col gap-2.5 max-w-sm w-[calc(100vw-2rem)] pointer-events-none"
        >
          {toasts.map((toast) => {
            const Icon =
              toast.kind === 'error'
                ? AlertTriangle
                : toast.kind === 'level_up'
                  ? Crown
                  : toast.kind === 'achievement'
                    ? Award
                    : toast.kind === 'reward'
                      ? Trophy
                      : Sparkles;
            const tone =
              toast.kind === 'error'
                ? 'border-rose-400/75 bg-[#220B12]/95 text-rose-100'
                : toast.kind === 'level_up'
                  ? 'border-amber-300/75 bg-gradient-to-r from-[#1A1508]/95 to-[#0E1627]/95 text-amber-200'
                  : toast.kind === 'achievement'
                    ? 'border-emerald-400/60 bg-[#0D1A18]/95 text-emerald-200'
                    : 'border-amber-400/45 bg-[#0D1322]/95 text-slate-100';

            return (
              <div
                key={toast.id}
                className={`pointer-events-auto rounded-2xl border px-4 py-3 shadow-2xl backdrop-blur-md flex items-start justify-between gap-3 transition-all ${tone}`}
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <div
                    className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 mt-0.5 ${
                      toast.kind === 'error'
                        ? 'bg-rose-500/20 border-rose-400/50 text-rose-300'
                        : 'bg-amber-400/15 border-amber-400/35 text-amber-300'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-display text-xs sm:text-sm font-black truncate">
                      {toast.title}
                    </div>
                    {toast.subtitle && (
                      <div className="text-[11px] text-slate-300 mt-0.5 leading-snug">
                        {toast.subtitle}
                      </div>
                    )}
                    {toast.actionLabel && typeof toast.onAction === 'function' && (
                      <button
                        type="button"
                        onClick={() => {
                          dismissToast(toast.id);
                          toast.onAction();
                        }}
                        className="mt-2 min-h-[34px] px-3 py-1 rounded-lg bg-rose-500/25 hover:bg-rose-500/40 border border-rose-400/60 text-rose-100 text-[11px] font-black uppercase tracking-wider cursor-pointer"
                      >
                        {toast.actionLabel}
                      </button>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => dismissToast(toast.id)}
                  aria-label="Dismiss notification"
                  className="text-slate-400 hover:text-white p-0.5 cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
