import {
  ArrowLeftRight,
  Bookmark,
  Check,
  FlaskConical,
  GitBranch,
  Lock,
  Share2,
  Sparkles,
  Swords,
  Zap,
} from 'lucide-react';
import { TYPE_STYLES } from '../../data/pokemonMeta.js';
import { extractPokemonArtwork } from '../../fusion/fusionEngine.js';
import type { FusionArtworkResult } from '../../services/fusionArtworkService';
import FusionChamberRenderer from './FusionChamberRenderer';

interface FusionChamberStageProps {
  phase: 'idle' | 'partial' | 'loaded' | 'splicing' | 'completed';
  headPokemon: any | null;
  bodyPokemon: any | null;
  fusion: any | null;
  regenerateNonce: number;
  onProgressChange?: (pct: number) => void;
  onFusionArtComplete: (artworkUrl: string | null, meta?: FusionArtworkResult) => void;
  onSnapshotCaptured?: (dataUrl: string) => void;
  onFuse: () => void;
  onSwap: () => void;
  onOpenArena: () => void;
  onSaveToSquad: () => void;
  onOpenGeneticTree: () => void;
  onFuseAnother: () => void;
  onShareHybrid: () => void;
  onRequestAiEnhance?: () => void;
  onViewInSquad?: () => void;
  savedJustNow: boolean;
  savedInCollection?: boolean;
  sharedJustNow: boolean;
}

export default function FusionChamberStage({
  phase,
  headPokemon,
  bodyPokemon,
  fusion,
  regenerateNonce,
  onProgressChange,
  onFusionArtComplete,
  onSnapshotCaptured,
  onFuse,
  onSwap,
  onOpenArena,
  onSaveToSquad,
  onOpenGeneticTree,
  onFuseAnother,
  onShareHybrid,
  onRequestAiEnhance,
  onViewInSquad,
  savedJustNow,
  savedInCollection = false,
  sharedJustNow,
}: FusionChamberStageProps) {
  const hasHead = Boolean(headPokemon);
  const hasBody = Boolean(bodyPokemon);
  const bothReady = hasHead && hasBody && Boolean(fusion);
  const isSplicing = phase === 'splicing';
  const isCompleted = phase === 'completed';

  const leftTubeAnim = isSplicing || hasHead ? 'fusion-tube-flow-fast' : 'fusion-tube-flow';
  const rightTubeAnim = isSplicing || hasBody ? 'fusion-tube-flow-fast' : 'fusion-tube-flow';
  const leftTubeOpacity = isSplicing ? 1 : hasHead ? 0.95 : 0.6;
  const rightTubeOpacity = isSplicing ? 1 : hasBody ? 0.95 : 0.6;

  const partialPokemon = headPokemon || bodyPokemon;
  const missingRole = headPokemon ? 'Secondary (Body)' : 'Primary (Head)';

  const pressureReadout = isSplicing
    ? 'CORE PRESSURE: 4.82 ATM // SPLICING SURGE'
    : isCompleted
      ? 'CORE PRESSURE: 1.00 ATM // HYBRID STABLE'
      : bothReady
        ? 'CORE PRESSURE: 2.14 ATM // GENOMES LOCKED'
        : phase === 'partial'
          ? 'CORE PRESSURE: 1.45 ATM // PARTIAL LINK'
          : 'CORE PRESSURE: 1.01 ATM // VOLTAGE: NOMINAL';

  return (
    <section
      aria-label="Central Genetic Fusion Chamber"
      className="fusion-reactor-frame relative rounded-xl overflow-hidden px-3 sm:px-5 py-4 flex flex-col items-center justify-between min-h-[560px]"
    >
      {/* INDUSTRIAL LABORATORY ROOM ARCHITECTURE & GLOWING ENERGY CONDUIT TUBES */}
      <svg
        aria-hidden="true"
        viewBox="0 0 720 460"
        className="absolute inset-0 w-full h-full pointer-events-none select-none"
        preserveAspectRatio="xMidYMid slice"
      >
        <defs>
          <linearGradient id="labSteelWall" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#162033" stopOpacity="0.65" />
            <stop offset="55%" stopColor="#090F1E" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#101A2E" stopOpacity="0.82" />
          </linearGradient>
          <linearGradient id="purplePipeGlow" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#A855F7" />
            <stop offset="55%" stopColor="#E879F9" />
            <stop offset="100%" stopColor="#C084FC" />
          </linearGradient>
          <linearGradient id="cyanPipeGlow" x1="1" y1="0" x2="0" y2="0">
            <stop offset="0%" stopColor="#06B6D4" />
            <stop offset="55%" stopColor="#67E8F9" />
            <stop offset="100%" stopColor="#38BDF8" />
          </linearGradient>
          <filter id="neonTubeBlur" x="-25%" y="-25%" width="150%" height="150%">
            <feGaussianBlur stdDeviation="4" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Chamber Architectural Structural Bays & Perspective Floor */}
        <polygon points="0,0 165,55 165,335 0,410" fill="url(#labSteelWall)" stroke="#1E293B" strokeWidth="1.5" />
        <polygon points="720,0 555,55 555,335 720,410" fill="url(#labSteelWall)" stroke="#1E293B" strokeWidth="1.5" />
        <polygon points="0,410 165,335 555,335 720,410 720,460 0,460" fill="#0A1020" fillOpacity="0.72" />

        {/* Overhead Reactor Structural Pipes & Cooling Ribs */}
        <path d="M 48 0 L 145 50 L 210 50" fill="none" stroke="#1E293B" strokeWidth="12" strokeLinecap="round" />
        <path d="M 672 0 L 575 50 L 510 50" fill="none" stroke="#1E293B" strokeWidth="12" strokeLinecap="round" />
        <line x1="165" y1="55" x2="555" y2="55" stroke="#1E293B" strokeWidth="2" />
        <line x1="115" y1="335" x2="605" y2="335" stroke="#1E293B" strokeWidth="2" />

        {/* Floor Conduit Tracks */}
        <line x1="255" y1="342" x2="185" y2="455" stroke="#334155" strokeWidth="2" strokeOpacity="0.55" />
        <line x1="465" y1="342" x2="535" y2="455" stroke="#334155" strokeWidth="2" strokeOpacity="0.55" />

        {/* LEFT PURPLE ENERGY CONDUIT TUBES (From Specimen Dock A into Reactor) */}
        <g opacity={leftTubeOpacity}>
          {/* Upper Purple Conduit Housing */}
          <path
            d="M 0 155 C 75 155, 85 260, 175 268 L 222 268"
            fill="none"
            stroke="#1E1B3A"
            strokeWidth="16"
            strokeLinecap="round"
          />
          <path
            d="M 0 155 C 75 155, 85 260, 175 268 L 222 268"
            fill="none"
            stroke="url(#purplePipeGlow)"
            strokeWidth="6"
            filter="url(#neonTubeBlur)"
          />
          <path
            d="M 0 155 C 75 155, 85 260, 175 268 L 222 268"
            fill="none"
            stroke="#F5D0FE"
            strokeWidth="2.5"
            className={leftTubeAnim}
          />

          {/* Lower Purple Conduit Housing */}
          <path
            d="M 0 212 C 62 212, 90 296, 175 300 L 228 300"
            fill="none"
            stroke="#1E1B3A"
            strokeWidth="12"
            strokeLinecap="round"
          />
          <path
            d="M 0 212 C 62 212, 90 296, 175 300 L 228 300"
            fill="none"
            stroke="#9333EA"
            strokeWidth="4.5"
            filter="url(#neonTubeBlur)"
          />
          <path
            d="M 0 212 C 62 212, 90 296, 175 300 L 228 300"
            fill="none"
            stroke="#E879F9"
            strokeWidth="2"
            className={leftTubeAnim}
          />
        </g>

        {/* RIGHT CYAN ENERGY CONDUIT TUBES (From Specimen Dock B into Reactor) */}
        <g opacity={rightTubeOpacity}>
          {/* Upper Cyan Conduit Housing */}
          <path
            d="M 720 155 C 645 155, 635 260, 545 268 L 498 268"
            fill="none"
            stroke="#0F293B"
            strokeWidth="16"
            strokeLinecap="round"
          />
          <path
            d="M 720 155 C 645 155, 635 260, 545 268 L 498 268"
            fill="none"
            stroke="url(#cyanPipeGlow)"
            strokeWidth="6"
            filter="url(#neonTubeBlur)"
          />
          <path
            d="M 720 155 C 645 155, 635 260, 545 268 L 498 268"
            fill="none"
            stroke="#ECFEFF"
            strokeWidth="2.5"
            className={rightTubeAnim}
          />

          {/* Lower Cyan Conduit Housing */}
          <path
            d="M 720 212 C 658 212, 630 296, 545 300 L 492 300"
            fill="none"
            stroke="#0F293B"
            strokeWidth="12"
            strokeLinecap="round"
          />
          <path
            d="M 720 212 C 658 212, 630 296, 545 300 L 492 300"
            fill="none"
            stroke="#0891B2"
            strokeWidth="4.5"
            filter="url(#neonTubeBlur)"
          />
          <path
            d="M 720 212 C 658 212, 630 296, 545 300 L 492 300"
            fill="none"
            stroke="#67E8F9"
            strokeWidth="2"
            className={rightTubeAnim}
          />
        </g>

        {/* Technical Callout Pointer Line: REACTOR CORE V4.2 */}
        <g opacity="0.82">
          <polyline
            points="490,112 528,88 575,88"
            fill="none"
            stroke="#67E8F9"
            strokeWidth="1"
            strokeOpacity="0.6"
          />
          <circle cx="490" cy="112" r="2.5" fill="#67E8F9" />
          <text x="534" y="81" fill="#94A3B8" fontSize="9" fontFamily="monospace" fontWeight="700" letterSpacing="1">
            REACTOR CORE
          </text>
          <text x="534" y="99" fill="#67E8F9" fontSize="8.5" fontFamily="monospace" fontWeight="700">
            V4.2
          </text>
        </g>
      </svg>

      {/* Ambient Floating Lab Particles around Reactor */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden z-[2]">
        {[
          { left: '22%', top: '62%', color: '#C084FC', delay: '0s' },
          { left: '34%', top: '70%', color: '#38BDF8', delay: '1.1s' },
          { left: '66%', top: '66%', color: '#22D3EE', delay: '0.6s' },
          { left: '76%', top: '58%', color: '#A855F7', delay: '1.8s' },
        ].map((pt, i) => (
          <span
            key={i}
            className="fusion-particle-drift absolute w-1.5 h-1.5 rounded-full"
            style={{
              left: pt.left,
              top: pt.top,
              backgroundColor: pt.color,
              boxShadow: `0 0 10px ${pt.color}`,
              animationDelay: pt.delay,
            }}
          />
        ))}
      </div>

      {/* STEP 3 VICTORY TOP BANNER */}
      {isCompleted && fusion && (
        <div className="relative z-20 text-center space-y-1 mb-1 fusion-pop-in">
          <div className="flex items-center justify-center gap-2">
            <Sparkles className="w-4 h-4 text-amber-300 animate-pulse" />
            <h2 className="font-display text-xl sm:text-2xl font-black tracking-wide bg-gradient-to-r from-amber-200 via-yellow-100 to-fuchsia-200 bg-clip-text text-transparent drop-shadow-[0_0_18px_rgba(251,191,36,0.45)]">
              FUSION SUCCESSFUL!
            </h2>
            <Sparkles className="w-4 h-4 text-amber-300 animate-pulse" />
          </div>
          <p className="text-xs sm:text-sm font-black uppercase tracking-[0.2em] text-amber-200/95">
            {fusion.name.toUpperCase()} IS BORN!
          </p>
          <div className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-gradient-to-r from-amber-500/20 via-purple-600/35 to-amber-500/20 border border-amber-400/60 text-[10px] font-black uppercase tracking-wider text-amber-200">
            <span>✦ {fusion.synergy.classLabel} ✦</span>
            <span className="text-purple-200">Sync Rate: {fusion.synergy.syncRate}%</span>
          </div>
        </div>
      )}

      {/* CENTRAL METALLIC CONTAINMENT REACTOR VESSEL + OPTIONAL COMPLETED CALLOUT */}
      <div className="relative z-10 w-full flex flex-col md:flex-row items-center justify-center gap-4">
        <div className="relative flex flex-col items-center">
          {/* Upper Heavy Gunmetal Reactor Collar */}
          <div
            aria-hidden="true"
            className={`relative h-10 rounded-t-2xl border-t-2 border-x-2 border-slate-500/70 bg-gradient-to-b from-slate-700 via-slate-800 to-slate-900 shadow-[0_6px_22px_rgba(0,0,0,0.65)] flex items-center justify-between px-4 transition-all duration-300 ${
              bothReady ? 'w-[292px] sm:w-[336px]' : 'w-[248px] sm:w-[272px]'
            }`}
          >
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-slate-500 border border-slate-400" />
              <span className={`w-5 h-1.5 rounded-full ${hasHead ? 'bg-purple-400 shadow-[0_0_10px_#c084fc]' : 'bg-purple-500/40'}`} />
            </div>
            <div className="w-16 h-2.5 rounded bg-slate-950 border border-cyan-500/45 flex items-center justify-center">
              <span className="w-10 h-1 rounded-full bg-cyan-400/80 animate-pulse" />
            </div>
            <div className="flex items-center gap-1.5">
              <span className={`w-5 h-1.5 rounded-full ${hasBody ? 'bg-cyan-400 shadow-[0_0_10px_#22d3ee]' : 'bg-cyan-500/40'}`} />
              <span className="w-2 h-2 rounded-full bg-slate-500 border border-slate-400" />
            </div>
          </div>

          {/* Glowing Upper Gasket Ring */}
          <div
            aria-hidden="true"
            className={`h-2.5 rounded-full border bg-gradient-to-r from-purple-500/50 via-cyan-400/75 to-cyan-500/50 transition-all duration-300 ${
              bothReady ? 'w-[302px] sm:w-[346px]' : 'w-[258px] sm:w-[282px]'
            } ${
              isCompleted
                ? 'border-fuchsia-300 shadow-[0_0_24px_rgba(232,121,249,0.75)]'
                : 'border-cyan-300/80 shadow-[0_0_18px_rgba(34,211,238,0.5)]'
            }`}
          />

          {/* Cylindrical Glass Containment Tank — expands prominently for 3D Hybrid inspection */}
          <div
            className={`relative border-x-2 backdrop-blur-[3px] flex flex-col items-center justify-between overflow-hidden px-2 py-2 transition-all duration-300 ${
              bothReady
                ? 'w-[292px] sm:w-[336px] h-[296px] sm:h-[332px]'
                : 'w-[248px] sm:w-[272px] h-[256px] sm:h-[272px]'
            } ${
              isCompleted
                ? 'border-fuchsia-400/75 bg-gradient-to-b from-purple-950/35 via-indigo-950/30 to-cyan-950/40 shadow-[inset_0_0_45px_rgba(192,132,252,0.35),0_0_38px_rgba(192,132,252,0.35)]'
                : bothReady
                  ? 'border-cyan-300/75 bg-gradient-to-b from-cyan-950/30 via-indigo-950/35 to-purple-950/35 shadow-[inset_0_0_42px_rgba(34,211,238,0.28),0_0_30px_rgba(56,189,248,0.28)]'
                  : 'border-cyan-400/55 bg-gradient-to-b from-cyan-950/25 via-slate-900/45 to-purple-950/25 shadow-[inset_0_0_36px_rgba(34,211,238,0.2)]'
            }`}
          >
            {/* Cylindrical Specular Glass Reflections */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 left-2.5 w-6 bg-gradient-to-r from-white/14 via-white/5 to-transparent"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 right-3 w-2.5 bg-gradient-to-l from-cyan-200/14 to-transparent"
            />

            {/* Subtle Internal HUD Overlays (Radar Reticle Left + ECG Oscilloscope Right) */}
            {(phase === 'idle' || phase === 'partial') && (
              <>
                <svg
                  aria-hidden="true"
                  viewBox="0 0 60 60"
                  className="pointer-events-none absolute left-2.5 bottom-9 w-12 h-12 opacity-40 fusion-scanner-spin"
                >
                  <circle cx="30" cy="30" r="24" fill="none" stroke="#67E8F9" strokeWidth="1" strokeDasharray="6 4" />
                  <circle cx="30" cy="30" r="14" fill="none" stroke="#C084FC" strokeWidth="1" />
                  <line x1="30" y1="2" x2="30" y2="58" stroke="#67E8F9" strokeWidth="0.6" strokeOpacity="0.6" />
                  <line x1="2" y1="30" x2="58" y2="30" stroke="#67E8F9" strokeWidth="0.6" strokeOpacity="0.6" />
                </svg>

                <svg
                  aria-hidden="true"
                  viewBox="0 0 74 36"
                  className="pointer-events-none absolute right-2.5 bottom-12 w-14 h-7 opacity-55"
                >
                  <rect x="1" y="1" width="72" height="34" rx="3" fill="#060C1A" fillOpacity="0.55" stroke="#38BDF8" strokeOpacity="0.4" />
                  <polyline
                    points="6,20 18,20 24,10 30,28 36,14 42,20 52,20 58,12 64,20 68,20"
                    fill="none"
                    stroke="#67E8F9"
                    strokeWidth="1.5"
                  />
                </svg>
              </>
            )}

            {/* Top Glass Status Readout */}
            {!isCompleted && (
              <div className="relative z-10 text-center w-full">
                <div className="text-[10px] font-black uppercase tracking-[0.14em] text-cyan-100 drop-shadow-[0_0_8px_rgba(34,211,238,0.6)]">
                  {isSplicing
                    ? 'CHAMBER STATUS: SPLICING ACTIVE'
                    : bothReady
                      ? 'CHAMBER STATUS: CORES LOCKED // READY'
                      : phase === 'partial'
                        ? 'CHAMBER STATUS: PARTIAL GENOME LINKED'
                        : 'CHAMBER STATUS: IDLE // CORE READY'}
                </div>
                {phase === 'idle' && (
                  <div className="text-[10px] text-slate-300/80 font-medium">
                    Awaiting Genetic Materials
                  </div>
                )}
              </div>
            )}

            {/* STATE 1: IDLE CHAMBER — DNA DOUBLE-HELIX HOLOGRAM */}
            {phase === 'idle' && (
              <div className="relative z-10 flex flex-col items-center justify-center flex-1 w-full gap-2">
                <div className="rounded-md border border-slate-500/60 bg-slate-950/80 px-3 py-1.5 text-center shadow-lg">
                  <div className="text-[10px] font-black uppercase tracking-wider text-white leading-tight">
                    INSERT PRIMARY &amp; SECONDARY SPECIMENS
                  </div>
                </div>

                {/* Glowing Animated DNA Double Helix Hologram */}
                <div className="relative flex items-center justify-center fusion-helix-float">
                  <div
                    aria-hidden="true"
                    className="absolute w-24 h-24 rounded-full blur-2xl opacity-55"
                    style={{
                      background:
                        'radial-gradient(circle, rgba(192,132,252,0.75) 0%, rgba(34,211,238,0.45) 60%, transparent 80%)',
                    }}
                  />
                  <svg viewBox="0 0 100 130" className="relative z-10 w-24 h-28 drop-shadow-[0_0_12px_rgba(192,132,252,0.85)]">
                    <path
                      d="M28 8 C76 28, 24 54, 72 74 C24 94, 76 112, 28 126"
                      fill="none"
                      stroke="#E879F9"
                      strokeWidth="4.2"
                      strokeLinecap="round"
                    />
                    <path
                      d="M72 8 C24 28, 76 54, 28 74 C76 94, 24 112, 72 126"
                      fill="none"
                      stroke="#67E8F9"
                      strokeWidth="4.2"
                      strokeLinecap="round"
                    />
                    {[20, 34, 48, 62, 76, 90, 104, 116].map((y, idx) => (
                      <line
                        key={y}
                        x1={idx % 2 === 0 ? 34 : 39}
                        y1={y}
                        x2={idx % 2 === 0 ? 66 : 61}
                        y2={y}
                        stroke={idx % 2 === 0 ? '#F5D0FE' : '#CFFAFE'}
                        strokeWidth="2.2"
                        strokeOpacity="0.85"
                        strokeLinecap="round"
                      />
                    ))}
                  </svg>
                </div>
              </div>
            )}

            {/* STATE 1.5: PARTIAL SELECTION — 1 POKÉMON LOADED */}
            {phase === 'partial' && partialPokemon && (
              <div className="relative z-10 flex flex-col items-center justify-center flex-1 w-full gap-1.5">
                <div className="relative w-32 h-32 flex items-center justify-center">
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 rounded-full blur-2xl opacity-50 animate-pulse"
                    style={{
                      background: headPokemon
                        ? 'radial-gradient(circle, rgba(192,132,252,0.75), transparent 72%)'
                        : 'radial-gradient(circle, rgba(34,211,238,0.75), transparent 72%)',
                    }}
                  />
                  <img
                    src={extractPokemonArtwork(partialPokemon)}
                    alt={partialPokemon.display_name}
                    className="relative z-10 w-28 h-28 object-contain opacity-80 fusion-helix-float"
                    style={{
                      filter: headPokemon
                        ? 'drop-shadow(0 0 18px rgba(192,132,252,0.85))'
                        : 'drop-shadow(0 0 18px rgba(34,211,238,0.85))',
                    }}
                  />
                </div>
                <div className="rounded-md border border-cyan-400/45 bg-slate-950/85 px-2.5 py-1 text-center">
                  <div className="text-[10px] font-black text-white">
                    {partialPokemon.display_name} DNA Linked
                  </div>
                  <div className="text-[9px] text-cyan-200/90">
                    Insert {missingRole} Specimen
                  </div>
                </div>
              </div>
            )}

            {/* STATE 2 / 2.5 / 3: REAL-TIME 3D HYBRID POKÉMON & SYNTHESIS RENDERER */}
            {bothReady && fusion && (
              <div className="relative z-10 flex items-center justify-center flex-1 w-full min-h-0">
                <FusionChamberRenderer
                  head={fusion.alpha}
                  body={fusion.beta}
                  fusion={fusion}
                  fusedName={fusion.name}
                  types={fusion.types}
                  ability={fusion.splicedAbility?.display_name || ''}
                  isFusing={isSplicing}
                  isCompleted={isCompleted}
                  regenerateNonce={regenerateNonce}
                  onProgressChange={onProgressChange}
                  onFusionComplete={onFusionArtComplete}
                  onSnapshotCaptured={onSnapshotCaptured}
                  onRequestAiEnhance={onRequestAiEnhance}
                />
              </div>
            )}

            {/* Bottom Internal Telemetry Rim */}
            <div className="relative z-10 w-full text-center pt-1 border-t border-cyan-400/25">
              <span className="text-[8px] font-mono font-bold uppercase tracking-widest text-cyan-200/80">
                {pressureReadout}
              </span>
            </div>
          </div>

          {/* Lower Glowing Gasket Ring & Heavy Metallic Base Pedestal */}
          <div
            aria-hidden="true"
            className={`h-2.5 rounded-full border bg-gradient-to-r from-purple-500/60 via-cyan-300/85 to-cyan-500/60 transition-all duration-300 ${
              bothReady ? 'w-[304px] sm:w-[348px]' : 'w-[260px] sm:w-[286px]'
            } ${
              isCompleted
                ? 'border-amber-300 shadow-[0_0_26px_rgba(232,121,249,0.7)]'
                : 'border-cyan-300/80 shadow-[0_0_20px_rgba(34,211,238,0.45)]'
            }`}
          />
          <div
            aria-hidden="true"
            className={`h-7 rounded-b-2xl border-b-2 border-x-2 border-slate-500/70 bg-gradient-to-b from-slate-800 via-slate-900 to-slate-950 shadow-[0_12px_28px_rgba(0,0,0,0.75)] flex items-center justify-center gap-3 transition-all duration-300 ${
              bothReady ? 'w-[318px] sm:w-[362px]' : 'w-[274px] sm:w-[300px]'
            }`}
          >
            <span className="w-8 h-1 rounded-full bg-purple-400/75" />
            <span className="w-16 h-1.5 rounded-full bg-cyan-400/80" />
            <span className="w-8 h-1 rounded-full bg-cyan-400/75" />
          </div>
        </div>

        {/* STEP 3: FLOATING HOLOGRAPHIC SPLICED DETAIL CALLOUT BESIDE REACTOR */}
        {isCompleted && fusion && (
          <div className="w-full md:w-[205px] rounded-xl border border-purple-400/50 bg-[#0B1022]/94 backdrop-blur-md p-3 space-y-2 text-left shadow-[0_0_28px_rgba(168,85,247,0.28)] fusion-pop-in">
            <div className="flex items-baseline justify-between gap-1 border-b border-slate-800 pb-1.5">
              <span className="font-display text-sm font-black tracking-wide text-white uppercase truncate">
                {fusion.name}
              </span>
              <span className="font-mono-num text-[10px] font-bold text-slate-400 shrink-0">
                {fusion.dexPair}
              </span>
            </div>

            <div className="space-y-1.5 text-[11px]">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-slate-400 font-semibold">Type:</span>
                {fusion.types.map((t: string) => {
                  const st = TYPE_STYLES[t] || TYPE_STYLES.normal;
                  return (
                    <span
                      key={t}
                      className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase border ${st.bg} ${st.text} ${st.border}`}
                    >
                      {st.label}
                    </span>
                  );
                })}
              </div>

              <div>
                <div className="text-[10px] text-slate-400">Base Stat Total:</div>
                <div className="font-mono-num font-black text-amber-300">
                  {fusion.stats.base_stat_total} ({fusion.synergy.rankLabel})
                </div>
              </div>

              <div>
                <div className="text-[10px] text-slate-400">Signature Ability:</div>
                <div className="font-bold text-purple-200">{fusion.splicedAbility.display_name}</div>
              </div>

              <div>
                <div className="text-[10px] text-slate-400">Unique Spliced Move:</div>
                <div className="font-bold text-cyan-300">{fusion.signatureMove.display_name}</div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* LOWER METALLIC REACTOR CONTROL CONSOLE */}
      <div className="relative z-20 w-full max-w-[430px] space-y-2 mt-3">
        {/* IDLE & PARTIAL CONTROLS (Matching Screenshot 2) */}
        {(phase === 'idle' || phase === 'partial') && (
          <div className="space-y-2">
            <button
              type="button"
              disabled
              className="w-full py-2.5 px-4 rounded-lg bg-gradient-to-r from-[#261B47] via-[#2C1E54] to-[#241A45] border border-purple-500/45 text-xs font-black uppercase tracking-wider text-purple-200/75 flex items-center justify-center gap-2 cursor-not-allowed shadow-inner"
            >
              <Lock className="w-3.5 h-3.5 text-purple-300/75" />
              <span>INITIALIZE GENETIC SPLICING</span>
            </button>

            <div className="rounded-lg border border-slate-700/80 bg-[#0B1020]/90 py-2 px-3 text-center">
              <div className="text-[11px] font-black uppercase tracking-wider text-slate-200">
                READY TO SPLICING CORE
              </div>
              <div className="text-[10px] text-slate-400">
                {phase === 'partial'
                  ? `Partial genome linked — waiting for ${missingRole} specimen`
                  : 'Idle, waiting for specimens'}
              </div>
            </div>

            <div className="space-y-1.5">
              <button
                type="button"
                disabled
                className="w-full py-1.5 rounded-lg bg-[#0D1324]/85 border border-slate-700/75 text-[11px] font-bold text-slate-500 flex items-center justify-center gap-1.5 cursor-not-allowed"
              >
                <ArrowLeftRight className="w-3 h-3" />
                <span>Swap Head &amp; Body</span>
              </button>
              <div className="flex justify-center">
                <button
                  type="button"
                  disabled
                  className="px-5 py-1.5 rounded-lg bg-[#0D1324]/80 border border-slate-700/70 text-[11px] font-bold text-slate-500 flex items-center gap-1.5 cursor-not-allowed"
                >
                  <Swords className="w-3 h-3" />
                  <span>Test in Arena</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* BOTH LOADED / SPLICING CONTROLS */}
        {(phase === 'loaded' || isSplicing) && fusion && (
          <div className="space-y-2 text-center">
            <div className="space-y-0.5">
              <div className="flex flex-wrap items-center justify-center gap-2">
                <h2 className="font-display text-base sm:text-lg font-black tracking-wide text-white uppercase">
                  {fusion.name}{' '}
                  <span className="text-slate-400 font-mono-num text-xs">({fusion.dexPair})</span>
                </h2>
                {fusion.types.map((t: string) => {
                  const st = TYPE_STYLES[t] || TYPE_STYLES.normal;
                  return (
                    <span
                      key={t}
                      className={`px-2 py-0.5 rounded text-[9px] font-black uppercase border ${st.bg} ${st.text} ${st.border}`}
                    >
                      {st.label}
                    </span>
                  );
                })}
              </div>
              <div className="text-[11px] font-bold text-emerald-400">
                SYNC RATE: {fusion.synergy.syncRate}% ({fusion.synergy.stabilityLabel}) ·{' '}
                <span className="text-purple-200">{fusion.splicedAbility.display_name}</span>
              </div>
            </div>

            <button
              type="button"
              disabled={isSplicing}
              onClick={onFuse}
              className="w-full py-2.5 px-5 rounded-lg bg-gradient-to-r from-purple-600 via-indigo-500 to-cyan-500 hover:from-purple-500 hover:via-indigo-400 hover:to-cyan-400 text-xs sm:text-sm font-black uppercase tracking-wider text-white flex items-center justify-center gap-2 border border-purple-300/60 shadow-[0_0_28px_rgba(139,92,246,0.6)] transition-all cursor-pointer fusion-cta-pulse disabled:opacity-60"
            >
              <Zap className="w-4 h-4 fill-white" />
              <span>{isSplicing ? 'SPLICING GENETIC CORE...' : 'INITIALIZE GENETIC SPLICING'}</span>
            </button>

            <div className="rounded-lg border border-cyan-500/40 bg-cyan-950/25 py-1.5 px-3 text-center">
              <div className="text-[10px] font-black uppercase tracking-wider text-cyan-200">
                READY TO SPLICING CORE
              </div>
              <div className="text-[9px] text-slate-300">
                {fusion.alpha.display_name} + {fusion.beta.display_name} synchronized — ready to fuse
              </div>
            </div>

            <button
              type="button"
              disabled={isSplicing}
              onClick={onSwap}
              className="w-full py-1.5 rounded-lg bg-gradient-to-b from-slate-800/90 to-slate-900 border border-slate-700 hover:border-cyan-400/70 text-xs font-bold text-slate-100 flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
            >
              <ArrowLeftRight className="w-3.5 h-3.5 text-cyan-300" />
              <span>Swap Head &amp; Body</span>
            </button>

            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                disabled={isSplicing}
                onClick={onOpenArena}
                className="py-1.5 px-2 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-700 hover:border-cyan-400/60 text-[11px] font-bold text-slate-200 flex items-center justify-center gap-1 cursor-pointer"
              >
                <Swords className="w-3 h-3 text-cyan-300" />
                <span>Test in Arena</span>
              </button>
              <button
                type="button"
                disabled={isSplicing}
                onClick={onSaveToSquad}
                className="py-1.5 px-2 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-700 hover:border-purple-400/60 text-[11px] font-bold text-slate-200 flex items-center justify-center gap-1 cursor-pointer"
              >
                {savedJustNow ? (
                  <Check className="w-3 h-3 text-emerald-400" />
                ) : (
                  <Bookmark className="w-3 h-3 text-purple-300" />
                )}
                <span>{savedJustNow ? 'Saved!' : 'Save to Squad'}</span>
              </button>
              <button
                type="button"
                disabled={isSplicing}
                onClick={onOpenGeneticTree}
                className="py-1.5 px-2 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-700 hover:border-fuchsia-400/60 text-[11px] font-bold text-slate-200 flex items-center justify-center gap-1 cursor-pointer"
              >
                <GitBranch className="w-3 h-3 text-fuchsia-300" />
                <span>Genetic Tree</span>
              </button>
            </div>
          </div>
        )}

        {/* STEP 3: COMPLETED METRICS & VICTORY ACTIONS */}
        {isCompleted && fusion && (
          <div className="space-y-2.5 fusion-pop-in">
            <div className="grid grid-cols-2 gap-2 rounded-lg border border-amber-400/45 bg-gradient-to-r from-cyan-950/65 via-[#10162B]/95 to-amber-950/50 px-3 py-2">
              <div className="border-r border-slate-700/80 pr-2">
                <div className="text-[9px] font-black uppercase tracking-widest text-slate-400">
                  SYNC STABILITY:
                </div>
                <div className="font-mono-num text-sm font-black text-emerald-300">
                  {fusion.synergy.syncRate}%{' '}
                  <span className="text-[9px] font-bold text-emerald-200">
                    ({fusion.synergy.stabilityLabel.toUpperCase()})
                  </span>
                </div>
              </div>
              <div className="pl-2 flex items-center gap-2">
                <Zap className="w-4 h-4 text-amber-300 fill-amber-300 shrink-0" />
                <div>
                  <div className="text-[9px] font-black uppercase tracking-widest text-slate-400">
                    COMBAT POWER:
                  </div>
                  <div className="font-mono-num text-sm font-black text-amber-200">
                    {fusion.synergy.combatPower.toLocaleString()}
                  </div>
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-white/15 bg-[#0d1422]/75 backdrop-blur-md p-2.5 space-y-2">
              {savedInCollection ? (
                <div className="flex flex-col sm:flex-row gap-1.5">
                  <div
                    data-testid="saved-in-collection-badge"
                    className="flex-1 py-2.5 px-3 rounded-lg bg-emerald-500/20 border border-emerald-400/65 text-xs font-black uppercase tracking-wider text-emerald-200 flex items-center justify-center gap-1.5"
                  >
                    <Check className="w-4 h-4 text-emerald-300" />
                    <span>✓ SAVED IN MY COLLECTION</span>
                  </div>
                  {onViewInSquad && (
                    <button
                      type="button"
                      data-testid="view-in-my-squad-btn"
                      onClick={onViewInSquad}
                      className="py-2.5 px-3.5 rounded-lg bg-gradient-to-r from-amber-300 to-orange-400 hover:brightness-110 text-slate-950 text-xs font-black uppercase tracking-wider cursor-pointer shrink-0"
                    >
                      VIEW IN MY SQUAD →
                    </button>
                  )}
                </div>
              ) : (
                <button
                  type="button"
                  data-testid="add-to-my-collection-btn"
                  onClick={onSaveToSquad}
                  className="w-full py-2.5 px-4 rounded-lg bg-gradient-to-r from-amber-300 via-amber-400 to-orange-400 hover:brightness-110 text-slate-950 text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 shadow-[0_0_24px_rgba(251,191,36,0.45)] transition-all cursor-pointer"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>✨ ADD TO MY POKÉMON COLLECTION</span>
                </button>
              )}

              <button
                type="button"
                data-testid="test-in-battle-arena-btn"
                onClick={onOpenArena}
                className="w-full py-2 px-4 rounded-lg bg-gradient-to-r from-sky-500 via-indigo-500 to-purple-600 hover:from-sky-400 hover:via-indigo-400 hover:to-fuchsia-500 text-xs font-black uppercase tracking-wider text-white flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(99,102,241,0.4)] transition-all cursor-pointer"
              >
                <Swords className="w-4 h-4" />
                <span>⚔️ TEST IN BATTLE ARENA</span>
              </button>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={onFuseAnother}
                  className="py-1.5 px-3 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-white/15 hover:border-cyan-400/60 text-[11px] font-bold uppercase tracking-wider text-slate-200 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <FlaskConical className="w-3.5 h-3.5 text-cyan-300" />
                  <span>FUSE ANOTHER</span>
                </button>
                <button
                  type="button"
                  onClick={onShareHybrid}
                  className="py-1.5 px-3 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-white/15 hover:border-purple-400/60 text-[11px] font-bold uppercase tracking-wider text-slate-200 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {sharedJustNow ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Share2 className="w-3.5 h-3.5 text-purple-300" />}
                  <span>{sharedJustNow ? 'COPIED!' : 'SHARE HYBRID'}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
