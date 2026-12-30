import TypeEffectRenderer from './TypeEffectRenderer.jsx';
import { resolveMoveAnimationMeta } from './typeEffectConfig.js';

/**
 * Animates a typed projectile, multi-hit barrage, beam sweep, or melee slash
 * across the stage between Left ('A') and Right ('B') Pokémon slots.
 */
export default function ProjectileEffect({
  projectile = null, // { id, moveName, moveType, damageClass, actorSide, targetSide, delivery, motif, isCrit }
}) {
  if (!projectile) return null;

  const meta = resolveMoveAnimationMeta({
    moveName: projectile.moveName,
    moveType: projectile.moveType,
    damageClass: projectile.damageClass,
  });

  const actorSide = projectile.actorSide || 'A';
  const direction = actorSide === 'A' ? 'ltr' : 'rtl';
  const delivery = projectile.delivery || meta.delivery;
  const motif = projectile.motif || meta.motif;

  if (delivery === 'beam') {
    return (
      <div
        key={`beam-${projectile.id}`}
        data-testid="stage-projectile-beam"
        className="pointer-events-none absolute inset-x-[16%] top-[56%] -translate-y-1/2 z-30"
      >
        <div className={`animate-battle-beam ${direction === 'ltr' ? 'origin-left' : 'origin-right'}`}>
          <TypeEffectRenderer
            moveType={meta.type}
            motif={motif}
            variant="beam"
            size={48}
            direction={direction}
            isCrit={Boolean(projectile.isCrit)}
          />
        </div>
      </div>
    );
  }

  if (delivery === 'aoe') {
    return (
      <div
        key={`aoe-${projectile.id}`}
        data-testid="stage-projectile-aoe"
        className={`pointer-events-none absolute top-[58%] z-30 ${
          projectile.targetSide === 'A' ? 'left-[24%]' : 'left-[76%]'
        }`}
      >
        <div className="animate-battle-burst">
          <TypeEffectRenderer
            moveType={meta.type}
            motif={motif}
            variant="wave"
            size={112}
            direction={direction}
            isCrit={Boolean(projectile.isCrit)}
          />
        </div>
      </div>
    );
  }

  if (delivery === 'melee') {
    return (
      <div
        key={`melee-${projectile.id}`}
        data-testid="stage-projectile-melee"
        className={`pointer-events-none absolute top-[54%] z-30 ${
          projectile.targetSide === 'A' ? 'left-[24%]' : 'left-[76%]'
        }`}
      >
        <div className="animate-battle-burst">
          <TypeEffectRenderer
            moveType={meta.type}
            motif={motif}
            variant="slash"
            size={84}
            direction={direction}
            isCrit={Boolean(projectile.isCrit)}
          />
        </div>
      </div>
    );
  }

  const count = meta.isMultiHit ? 3 : 1;
  const startClass = actorSide === 'A' ? 'left-[22%] right-[22%]' : 'left-[22%] right-[22%]';
  const flyAnimClass = actorSide === 'A' ? 'animate-battle-proj-ltr' : 'animate-battle-proj-rtl';
  const anchorSideClass = actorSide === 'A' ? 'left-0' : 'right-0';

  return (
    <div
      key={`proj-${projectile.id}`}
      data-testid="stage-projectile-flight"
      className={`pointer-events-none absolute ${startClass} top-[54%] -translate-y-1/2 h-16 z-30`}
    >
      {Array.from({ length: count }, (_, idx) => (
        <div
          key={idx}
          style={{
            animationDelay: `${idx * 75}ms`,
            marginTop: `${(idx - (count - 1) / 2) * 14}px`,
          }}
          className={`absolute ${anchorSideClass} top-1/2 -translate-y-1/2 w-full flex ${
            actorSide === 'A' ? 'justify-start' : 'justify-end'
          }`}
        >
          <div className={flyAnimClass}>
            <TypeEffectRenderer
              moveType={meta.type}
              motif={motif}
              variant="projectile"
              size={meta.isMultiHit ? 46 : 56}
              direction={direction}
              isCrit={Boolean(projectile.isCrit)}
            />
          </div>
        </div>
      ))}
    </div>
  );
}
