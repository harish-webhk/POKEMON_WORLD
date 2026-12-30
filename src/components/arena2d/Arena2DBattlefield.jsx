import PokemonImage from '../PokemonImage.jsx';
import { TypeBadge } from '../PokemonTypes.jsx';
import HPBarAnimation from '../battle/animations/HPBarAnimation.jsx';
import PokemonFaintAnimation from '../battle/animations/PokemonFaintAnimation.jsx';
import ProtectShieldEffect from '../battle/animations/ProtectShieldEffect.jsx';
import TypeEffectRenderer from '../battle/animations/TypeEffectRenderer.jsx';
import {
  getTypeEffectTheme,
  prefersReducedMotionSafe,
  resolveMoveAnimationMeta,
} from '../battle/animations/typeEffectConfig.js';
import {
  ARENA_2D_WORLD,
  ARENA_TERRAIN_ZONES,
  DEFAULT_ARENA_SPAWNS,
  worldToMinimapPercent,
} from '../../arena2d/arena2dConfig.js';
import { getArenaEnvironment } from '../../arena2d/arena2dEnvironments.js';

const POPUP_TONE_CLASSES = {
  damage: 'text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]',
  super: 'text-amber-300 text-sm sm:text-base drop-shadow-[0_2px_10px_rgba(251,191,36,0.9)]',
  crit: 'text-rose-300 text-sm font-black drop-shadow-[0_2px_10px_rgba(244,63,94,0.9)]',
  resist: 'text-slate-300 text-[11px]',
  heal: 'text-emerald-300 font-black drop-shadow-[0_2px_8px_rgba(52,211,153,0.8)]',
  ult: 'text-yellow-300 text-[11px] font-black tracking-wider',
  guard: 'text-cyan-300 text-xs font-black tracking-wider',
  miss: 'text-slate-200 text-xs font-black',
  status: 'text-purple-300 text-xs font-black',
  faint: 'text-rose-400 text-sm font-black uppercase',
  info: 'text-sky-200 text-xs font-black',
};

function ArenaUnit({ fighter, side }) {
  if (!fighter) return null;
  const pos = fighter.position || DEFAULT_ARENA_SPAWNS[side] || { x: 500, y: 290 };
  const leftPct = (pos.x / ARENA_2D_WORLD.width) * 100;
  const topPct = (pos.y / ARENA_2D_WORLD.height) * 100;
  const hpMax = Math.max(1, Number(fighter.maxHp ?? fighter.max_hp ?? 100));
  const hpNow = Math.max(0, Number(fighter.currentHp ?? fighter.current_hp ?? hpMax));
  const facingScale =
    pos.facing === 'left' || (pos.facing !== 'right' && side === 'B') ? '-scale-x-100' : '';
  const isFlashing = (fighter.flashTimerMs || 0) > 0;
  const isLunging = (fighter.lungeTimerMs || 0) > 0;
  const isProtected = (fighter.protectRemainingMs || 0) > 0;
  const isProtectRippling = (fighter.protectRippleMs || 0) > 0;
  const isFainted = Boolean(fighter.fainted || hpNow <= 0);
  const atkTheme = getTypeEffectTheme(fighter.attackAnimType || fighter.primaryType || 'normal');
  const knockX = (fighter.hitReactionMs || 0) > 0 ? Math.round((fighter.hitReactionDirX || 0) * 8) : 0;
  const knockY = (fighter.hitReactionMs || 0) > 0 ? Math.round((fighter.hitReactionDirY || 0) * 6) : 0;

  return (
    <div
      style={{
        left: `${leftPct}%`,
        top: `${topPct}%`,
        transform: knockX || knockY ? `translate(-50%, -50%) translate3d(${knockX}px, ${knockY}px, 0)` : undefined,
      }}
      className={`absolute ${knockX || knockY ? '' : '-translate-x-1/2 -translate-y-1/2'} transition-transform duration-75 z-20 select-none pointer-events-none`}
    >
      {/* Floating Nameplate + Status + Smooth HPBarAnimation */}
      <div className="mb-1 px-2 py-0.5 rounded-lg bg-slate-950/85 backdrop-blur-md border border-slate-700/80 shadow-lg min-w-[118px]">
        <div className="flex items-center justify-between gap-2 text-[10px] font-bold text-white">
          <span className="truncate">{fighter.displayName || fighter.pokemon_name}</span>
          <span className="font-mono-num text-[9px] text-slate-300 shrink-0">
            {hpNow}/{hpMax}
          </span>
        </div>
        <HPBarAnimation
          currentHp={hpNow}
          maxHp={hpMax}
          heightClass="h-1.5 mt-0.5"
          trackClass="bg-slate-800"
        />
        {fighter.status && (
          <div className="mt-0.5 text-[8px] font-black uppercase tracking-wider text-purple-300">
            {fighter.status}
          </div>
        )}
      </div>

      {/* Pokémon Sprite + Attack Highlight + Protect Shield + Faint Animation */}
      <div className="relative flex flex-col items-center">
        <ProtectShieldEffect
          active={isProtected}
          rippling={isProtectRippling}
          showBadge={isProtectRippling}
          label="PROTECTED!"
        />

        {isLunging && (
          <div
            aria-hidden="true"
            style={{ background: `radial-gradient(circle, ${atkTheme.glow} 0%, transparent 70%)` }}
            className="animate-battle-aura absolute -inset-2 rounded-full opacity-80 blur-sm"
          />
        )}

        <PokemonFaintAnimation
          fainted={isFainted}
          pokemonName={fighter.displayName || fighter.pokemon_name || 'Pokémon'}
        >
          <div
            className={`relative z-10 w-18 h-18 sm:w-22 sm:h-22 transition-all duration-100 ${facingScale} ${
              isFlashing
                ? fighter.hitReactionCrit
                  ? 'brightness-200 contrast-150 scale-90 drop-shadow-[0_0_16px_rgba(244,63,94,0.9)]'
                  : 'brightness-200 contrast-150 scale-95 drop-shadow-[0_0_10px_rgba(255,255,255,0.75)]'
                : ''
            } ${isLunging ? 'scale-115' : ''}`}
          >
            <PokemonImage
              officialArtworkUrl={fighter.artworkUrl || fighter.official_artwork_url}
              frontSpriteUrl={fighter.spriteUrl || fighter.front_default_sprite}
              alt={fighter.displayName || fighter.pokemon_name || 'Pokémon Fighter'}
              className="w-full h-full animate-[floatSlow_3s_ease-in-out_infinite]"
              eager
            />
          </div>
        </PokemonFaintAnimation>
        <div
          aria-hidden="true"
          className={`-mt-2.5 w-14 h-3.5 rounded-full blur-[1.5px] ${
            side === 'A'
              ? 'bg-sky-950/75 ring-2 ring-sky-400/45'
              : 'bg-rose-950/75 ring-2 ring-rose-400/45'
          }`}
        />
      </div>
    </div>
  );
}

/**
 * Interactive Top-Down 3D Arena Battlefield
 * Renders 7 selectable arena themes, real-time typed projectiles, impact bursts,
 * floating damage/effectiveness popups, unit sprites, weather tint, and tactical radar minimap.
 */
export default function Arena2DBattlefield({
  fighterA = null,
  fighterB = null,
  environment = null,
  projectiles = [],
  effects = [],
  popups = [],
  cameraFocus = { x: 0, y: 0, zoom: 1 },
  cameraShakeMs = 0,
  weather = null,
  showMinimap = true,
  onFieldClick = null,
  overlayTopLeft = null,
  overlayBottom = null,
}) {
  const env = environment?.bgGradStart ? environment : getArenaEnvironment(environment?.key || 'grass');
  const activeWeather = weather ?? env.weather;
  const shouldShake = cameraShakeMs > 0 && !prefersReducedMotionSafe();

  const miniA = fighterA ? worldToMinimapPercent(fighterA.position || DEFAULT_ARENA_SPAWNS.A) : null;
  const miniB = fighterB ? worldToMinimapPercent(fighterB.position || DEFAULT_ARENA_SPAWNS.B) : null;

  const handleContainerClick = (e) => {
    if (!onFieldClick) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = ((e.clientX - rect.left) / rect.width) * ARENA_2D_WORLD.width;
    const y = ((e.clientY - rect.top) / rect.height) * ARENA_2D_WORLD.height;
    onFieldClick({ x, y });
  };

  return (
    <div
      className={`relative w-full overflow-hidden rounded-3xl border-2 border-slate-700/75 bg-[#09121a] shadow-[0_24px_64px_rgba(0,0,0,0.7)] ${
        shouldShake ? 'animate-battle-crit-shake' : ''
      }`}
    >
      <div
        onClick={handleContainerClick}
        role={onFieldClick ? 'application' : undefined}
        aria-label={`Pokémon Arena 3D — ${env.name}`}
        className={`relative w-full aspect-[16/9] min-h-[340px] sm:min-h-[450px] overflow-hidden select-none ${
          onFieldClick ? 'cursor-crosshair' : ''
        }`}
      >
        <div
          style={{
            transform: `translate3d(${cameraFocus.x || 0}px, ${cameraFocus.y || 0}px, 0) scale(${
              cameraFocus.zoom || 1
            })`,
          }}
          className="absolute inset-0 transition-transform duration-300 ease-out"
        >
          {/* Arena Theme Background SVG */}
          <svg
            viewBox={`0 0 ${ARENA_2D_WORLD.width} ${ARENA_2D_WORLD.height}`}
            preserveAspectRatio="none"
            className="absolute inset-0 w-full h-full"
            aria-hidden="true"
          >
            <defs>
              <radialGradient id={`arenaBg-${env.key}`} cx="50%" cy="48%" r="68%">
                <stop offset="0%" stopColor={env.bgGradStart} />
                <stop offset="56%" stopColor={env.bgGradMid} />
                <stop offset="100%" stopColor={env.bgGradEnd} />
              </radialGradient>
            </defs>

            <rect width={ARENA_2D_WORLD.width} height={ARENA_2D_WORLD.height} fill={`url(#arenaBg-${env.key})`} />

            {/* Subtle Field Stripes */}
            {[0, 2, 4, 6, 8].map((band) => (
              <rect
                key={band}
                x={band * 100}
                y={0}
                width={100}
                height={ARENA_2D_WORLD.height}
                fill={env.stripeTint}
              />
            ))}

            {/* Environment-specific Terrain Accents */}
            {env.key === 'volcano' && (
              <g stroke="rgba(251,146,60,0.45)" strokeWidth="3" fill="none">
                <path d="M 80 120 Q 210 190 160 320 T 260 510" />
                <path d="M 880 90 Q 760 220 820 350 T 720 500" />
                <path d="M 410 40 L 455 150 M 590 540 L 545 430" />
              </g>
            )}
            {env.key === 'seaside' && (
              <g stroke="rgba(186,230,253,0.3)" strokeWidth="3" fill="none">
                <path d="M 40 70 Q 160 50 280 70 T 520 70 T 760 70 T 960 70" />
                <path d="M 40 510 Q 180 490 320 510 T 620 510 T 960 510" />
              </g>
            )}
            {env.key === 'ice' && (
              <g fill="rgba(224,242,254,0.1)" stroke="rgba(165,243,252,0.35)" strokeWidth="1.5">
                <polygon points="150,90 185,120 165,160 125,145" />
                <polygon points="840,420 885,445 860,490 815,470" />
              </g>
            )}
            {env.key === 'ruins' && (
              <g stroke="rgba(216,180,254,0.28)" strokeWidth="2" fill="none">
                <circle cx={ARENA_2D_WORLD.width / 2} cy={ARENA_2D_WORLD.height / 2} r="145" strokeDasharray="16 8" />
                <rect x="110" y="95" width="780" height="390" rx="18" strokeDasharray="6 14" />
              </g>
            )}

            {/* Arena Center Circle & Boundary Lines matching reference video */}
            <rect
              x="44"
              y="40"
              width={ARENA_2D_WORLD.width - 88}
              height={ARENA_2D_WORLD.height - 80}
              rx="28"
              fill="none"
              stroke={env.ringColor}
              strokeWidth="2.5"
              strokeDasharray="10 8"
            />
            <ellipse
              cx={ARENA_2D_WORLD.width / 2}
              cy={ARENA_2D_WORLD.height / 2}
              rx="155"
              ry="95"
              fill={env.centerFill}
              stroke={env.ringColor}
              strokeWidth="2"
            />
            <line
              x1={ARENA_2D_WORLD.width / 2}
              y1="40"
              x2={ARENA_2D_WORLD.width / 2}
              y2={ARENA_2D_WORLD.height - 40}
              stroke="rgba(255,255,255,0.16)"
              strokeWidth="2"
              strokeDasharray="6 8"
            />

            {/* Cover & Tall Grass Zones */}
            {ARENA_TERRAIN_ZONES.map((zone) =>
              zone.type === 'tall_grass' ? (
                <g key={zone.id}>
                  <ellipse
                    cx={zone.x}
                    cy={zone.y}
                    rx={zone.rx}
                    ry={zone.ry}
                    fill={env.centerFill}
                    stroke={env.ringColor}
                    strokeWidth="1.4"
                  />
                  {[-48, -14, 20, 52].map((dx, i) => (
                    <path
                      key={dx}
                      d={`M ${zone.x + dx} ${zone.y + (i % 2 === 0 ? 8 : -4)} l -4 -14 l 5 8 l 5 -11 l 3 12 z`}
                      fill={env.ringColor}
                      opacity="0.55"
                    />
                  ))}
                </g>
              ) : (
                <g key={zone.id}>
                  <ellipse cx={zone.x} cy={zone.y + 8} rx={zone.radius} ry={zone.radius * 0.65} fill="rgba(0,0,0,0.45)" />
                  <circle cx={zone.x} cy={zone.y} r={zone.radius * 0.85} fill="#475569" stroke="#94a3b8" strokeWidth="2" />
                </g>
              )
            )}
          </svg>

          {/* Ambient Particles */}
          <div aria-hidden="true" className="absolute inset-0 pointer-events-none overflow-hidden">
            {[10, 24, 41, 59, 76, 90].map((leftPct, idx) => (
              <span
                key={leftPct}
                style={{
                  left: `${leftPct}%`,
                  top: `${16 + ((idx * 19) % 66)}%`,
                  backgroundColor: env.particleColor,
                  boxShadow: `0 0 8px ${env.particleColor}`,
                  animationDelay: `${idx * 0.4}s`,
                }}
                className="absolute w-1.5 h-1.5 rounded-full animate-pulse opacity-75"
              />
            ))}
          </div>

          {/* Active Units */}
          <ArenaUnit fighter={fighterA} side="A" />
          <ArenaUnit fighter={fighterB} side="B" />

          {/* Real-Time Typed Projectiles (18-Type Vector Visuals) */}
          {projectiles.map((proj) => {
            const meta = resolveMoveAnimationMeta({
              moveName: proj.move?.display_name || proj.move?.name,
              moveType: proj.move?.type_name,
              damageClass: proj.move?.damage_class,
              moveObj: proj.move,
            });
            const leftPct = (proj.x / ARENA_2D_WORLD.width) * 100;
            const topPct = (proj.y / ARENA_2D_WORLD.height) * 100;
            const sizePx = Math.max(28, (proj.radius || 18) * 1.9);
            const angleDeg = Math.round((Math.atan2(proj.vy || 0, proj.vx || 1) * 180) / Math.PI);
            return (
              <div
                key={proj.id}
                style={{
                  left: `${leftPct}%`,
                  top: `${topPct}%`,
                  transform: `translate(-50%, -50%) rotate(${angleDeg}deg)`,
                }}
                className="absolute pointer-events-none z-25"
              >
                <TypeEffectRenderer
                  moveType={meta.type}
                  motif={meta.motif}
                  variant={meta.delivery === 'beam' ? 'beam' : 'projectile'}
                  size={sizePx}
                />
              </div>
            );
          })}

          {/* Type-Themed Impact Bursts, Slashes, Heals & Waves */}
          {effects.map((fx) => {
            const leftPct = (fx.x / ARENA_2D_WORLD.width) * 100;
            const topPct = (fx.y / ARENA_2D_WORLD.height) * 100;
            const progress = 1 - fx.ttlMs / Math.max(1, fx.maxTtlMs || 420);
            const scale = 0.65 + progress * 0.9;
            const opacity = Math.max(0, 1 - progress * 0.88);
            const variant =
              fx.kind === 'slash'
                ? 'slash'
                : fx.kind === 'wave'
                  ? 'wave'
                  : fx.kind === 'heal'
                    ? 'heal'
                    : 'impact';
            return (
              <div
                key={fx.id}
                style={{
                  left: `${leftPct}%`,
                  top: `${topPct}%`,
                  transform: `translate(-50%, -50%) scale(${scale})`,
                  opacity,
                }}
                className="absolute pointer-events-none z-25"
              >
                <TypeEffectRenderer
                  moveType={fx.moveType || 'normal'}
                  variant={variant}
                  size={Math.round((fx.radius || 44) * 1.65)}
                />
              </div>
            );
          })}

          {/* Floating Damage / Effectiveness / Crit Popups */}
          {popups.map((p) => {
            const leftPct = (p.x / ARENA_2D_WORLD.width) * 100;
            const topPct = (p.y / ARENA_2D_WORLD.height) * 100;
            return (
              <div
                key={p.id}
                style={{ left: `${leftPct}%`, top: `${topPct}%` }}
                className={`absolute -translate-x-1/2 -translate-y-1/2 font-display font-black whitespace-nowrap pointer-events-none z-35 ${
                  POPUP_TONE_CLASSES[p.tone] || POPUP_TONE_CLASSES.damage
                }`}
              >
                {p.text}
              </div>
            );
          })}
        </div>

        {/* Active Weather Overlay */}
        {activeWeather === 'rain' && <div className="absolute inset-0 bg-sky-500/10 pointer-events-none" />}
        {activeWeather === 'sun' && <div className="absolute inset-0 bg-amber-400/10 pointer-events-none" />}
        {activeWeather === 'hail' && <div className="absolute inset-0 bg-cyan-200/10 pointer-events-none" />}
        {activeWeather === 'sandstorm' && <div className="absolute inset-0 bg-amber-900/15 pointer-events-none" />}

        {overlayTopLeft && <div className="absolute top-3 left-3 z-30">{overlayTopLeft}</div>}

        {showMinimap && (
          <div
            aria-label="Arena 3D Minimap"
            className="hidden sm:block absolute top-3 right-3 z-30 w-32 aspect-[16/9] rounded-xl bg-slate-950/80 backdrop-blur-md border border-emerald-400/35 p-1.5 shadow-xl pointer-events-none"
          >
            <div className="relative w-full h-full rounded-lg bg-[#0a1912] border border-white/10 overflow-hidden">
              <div className="absolute inset-y-0 left-1/2 w-px bg-white/15" />
              {miniA && (
                <span
                  style={{ left: `${miniA.leftPct}%`, top: `${miniA.topPct}%` }}
                  className="absolute -translate-x-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full bg-sky-400 ring-2 ring-white/80"
                />
              )}
              {miniB && (
                <span
                  style={{ left: `${miniB.leftPct}%`, top: `${miniB.topPct}%` }}
                  className="absolute -translate-x-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full bg-rose-400 ring-2 ring-white/80"
                />
              )}
            </div>
            <div className="mt-0.5 flex items-center justify-between text-[8px] font-bold text-slate-300 px-0.5">
              <span className="text-sky-300">P1</span>
              <span className="uppercase tracking-wider text-emerald-300/90">Arena Radar</span>
              <span className="text-rose-300">P2</span>
            </div>
          </div>
        )}

        {overlayBottom && <div className="absolute inset-x-3 bottom-3 z-30">{overlayBottom}</div>}
      </div>

      {(fighterA || fighterB) && (
        <div className="px-4 py-2 bg-[#080f16] border-t border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300">
          <div className="flex items-center gap-2">
            {fighterA && (
              <>
                <span className="font-bold text-sky-300">{fighterA.displayName || fighterA.pokemon_name}</span>
                {fighterA.primaryType && <TypeBadge type={fighterA.primaryType} size="xs" />}
              </>
            )}
          </div>
          <span className="text-[10px] uppercase tracking-widest text-slate-400 font-bold">
            {env.name} {activeWeather ? `· ${activeWeather.toUpperCase()}` : ''}
          </span>
          <div className="flex items-center gap-2">
            {fighterB && (
              <>
                {fighterB.primaryType && <TypeBadge type={fighterB.primaryType} size="xs" />}
                <span className="font-bold text-rose-300">{fighterB.displayName || fighterB.pokemon_name}</span>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
