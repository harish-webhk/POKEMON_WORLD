import { useState } from 'react';
import { Download, Sparkles } from 'lucide-react';
import { TYPE_STYLES } from '../../data/pokemonMeta.js';
import { SPLICE_VISUAL_STYLES } from '../../fusion/fusionEngine.js';

function loadImageCors(src) {
  return new Promise((resolve) => {
    if (!src) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export default function FusionChamberPreview({
  fusion,
  spliceStyle = 'dual-core',
  onChangeSpliceStyle,
  pulseKey = 0,
}) {
  const [exporting, setExporting] = useState(false);

  if (!fusion) return null;

  const primaryMeta = TYPE_STYLES[fusion.primary_type] || TYPE_STYLES.psychic;
  const secondaryMeta = TYPE_STYLES[fusion.secondary_type || fusion.primary_type] || primaryMeta;

  const tierColors = {
    'S+': 'from-fuchsia-400 via-purple-300 to-cyan-300 text-fuchsia-200 border-fuchsia-400/60 bg-fuchsia-950/75',
    S: 'from-amber-300 to-orange-300 text-amber-200 border-amber-400/60 bg-amber-950/75',
    A: 'from-cyan-300 to-sky-300 text-cyan-200 border-cyan-400/60 bg-cyan-950/75',
    B: 'from-emerald-300 to-teal-300 text-emerald-200 border-emerald-400/60 bg-emerald-950/75',
    C: 'from-slate-300 to-slate-400 text-slate-200 border-slate-500/60 bg-slate-900/75',
  };
  const tierBadgeClass = tierColors[fusion.synergy?.tier] || tierColors.A;

  const handleExportCard = async () => {
    setExporting(true);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 960;
      canvas.height = 540;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // Cosmic lab background gradient
      const bgGrad = ctx.createLinearGradient(0, 0, 960, 540);
      bgGrad.addColorStop(0, '#09071A');
      bgGrad.addColorStop(0.5, '#170B33');
      bgGrad.addColorStop(1, '#071426');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, 960, 540);

      // Dual radial type glows
      const glowA = ctx.createRadialGradient(310, 250, 20, 310, 250, 260);
      glowA.addColorStop(0, `${primaryMeta.hex}55`);
      glowA.addColorStop(1, 'transparent');
      ctx.fillStyle = glowA;
      ctx.fillRect(0, 0, 960, 540);

      const glowB = ctx.createRadialGradient(640, 250, 20, 640, 250, 260);
      glowB.addColorStop(0, `${secondaryMeta.hex}55`);
      glowB.addColorStop(1, 'transparent');
      ctx.fillStyle = glowB;
      ctx.fillRect(0, 0, 960, 540);

      // Outer border
      ctx.strokeStyle = '#A855F7';
      ctx.lineWidth = 4;
      ctx.strokeRect(14, 14, 932, 512);

      // Header text
      ctx.fillStyle = '#C084FC';
      ctx.font = 'bold 16px sans-serif';
      ctx.fillText(`POKÉFUSION LAB · ${fusion.codename}`, 40, 54);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 40px sans-serif';
      ctx.fillText(fusion.name, 40, 100);

      ctx.fillStyle = '#CBD5E1';
      ctx.font = '600 18px sans-serif';
      ctx.fillText(
        `${fusion.alpha.display_name} × ${fusion.beta.display_name}  |  ${fusion.types.map((t) => t.toUpperCase()).join(' / ')}  |  TIER ${fusion.synergy.tier}`,
        40,
        132
      );

      // Parent artworks
      const [imgA, imgB] = await Promise.all([
        loadImageCors(fusion.alpha.artworkUrl),
        loadImageCors(fusion.beta.artworkUrl),
      ]);

      if (imgA) {
        ctx.drawImage(imgA, 150, 155, 250, 250);
      }
      if (imgB) {
        ctx.drawImage(imgB, 345, 155, 250, 250);
      }

      // Stats panel on right
      ctx.fillStyle = 'rgba(9, 13, 28, 0.82)';
      ctx.fillRect(620, 155, 295, 285);
      ctx.strokeStyle = 'rgba(168, 85, 247, 0.5)';
      ctx.lineWidth = 2;
      ctx.strokeRect(620, 155, 295, 285);

      ctx.fillStyle = '#E2E8F0';
      ctx.font = 'bold 16px sans-serif';
      ctx.fillText(`BST ${fusion.stats.base_stat_total} · ${fusion.synergy.role}`, 640, 188);

      const statRows = [
        ['HP', fusion.stats.hp],
        ['ATK', fusion.stats.attack],
        ['DEF', fusion.stats.defense],
        ['SPA', fusion.stats.special_attack],
        ['SPD', fusion.stats.special_defense],
        ['SPE', fusion.stats.speed],
      ];

      statRows.forEach(([label, val], idx) => {
        const y = 222 + idx * 34;
        ctx.fillStyle = '#94A3B8';
        ctx.font = 'bold 14px monospace';
        ctx.fillText(label, 640, y);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(String(val), 686, y);

        ctx.fillStyle = 'rgba(148, 163, 184, 0.2)';
        ctx.fillRect(728, y - 12, 166, 12);
        const barW = Math.min(166, Math.round((val / 200) * 166));
        const barGrad = ctx.createLinearGradient(728, 0, 894, 0);
        barGrad.addColorStop(0, primaryMeta.hex);
        barGrad.addColorStop(1, '#20E6F0');
        ctx.fillStyle = barGrad;
        ctx.fillRect(728, y - 12, barW, 12);
      });

      // Footer
      ctx.fillStyle = '#94A3B8';
      ctx.font = '600 14px sans-serif';
      ctx.fillText(
        `Ability: ${fusion.selectedAbility?.display_name || 'Genetic Synergy'}  ·  Moves: ${fusion.selectedMoves.map((m) => m.display_name).join(', ')}`,
        40,
        494
      );

      const link = document.createElement('a');
      link.download = `${fusion.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-fusion-card.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
    } catch {
      // Non-blocking export failure
    } finally {
      setExporting(false);
    }
  };

  return (
    <div
      key={pulseKey}
      className="relative overflow-hidden rounded-2xl border border-purple-500/50 bg-[#0A081A]/95 shadow-[0_0_45px_rgba(168,85,247,0.2)]"
    >
      {/* Dynamic elemental background aura */}
      <div
        aria-hidden="true"
        className="absolute inset-0 opacity-45 pointer-events-none"
        style={{
          background: `radial-gradient(circle at 28% 48%, ${primaryMeta.hex}55 0%, transparent 56%), radial-gradient(circle at 72% 48%, ${secondaryMeta.hex}55 0%, transparent 56%), linear-gradient(180deg, rgba(16,10,36,0.92), rgba(7,10,22,0.98))`,
        }}
      />

      {/* Subtle Lab Grid & DNA Helix Decorative Strands */}
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none opacity-20"
        style={{
          backgroundImage:
            'linear-gradient(rgba(192,132,252,0.22) 1px, transparent 1px), linear-gradient(90deg, rgba(32,230,240,0.16) 1px, transparent 1px)',
          backgroundSize: '36px 36px',
        }}
      />

      <svg
        aria-hidden="true"
        viewBox="0 0 120 320"
        className="hidden sm:block absolute left-2 top-1/2 -translate-y-1/2 h-[85%] w-16 opacity-35 pointer-events-none"
      >
        <path
          d="M25 10 C95 60, 25 110, 95 160 C25 210, 95 260, 25 310"
          fill="none"
          stroke={primaryMeta.hex}
          strokeWidth="3"
        />
        <path
          d="M95 10 C25 60, 95 110, 25 160 C95 210, 25 260, 95 310"
          fill="none"
          stroke="#20E6F0"
          strokeWidth="3"
        />
        {[35, 85, 135, 185, 235, 285].map((cy) => (
          <line key={cy} x1="32" y1={cy} x2="88" y2={cy} stroke="#E879F9" strokeWidth="1.5" strokeDasharray="4 4" />
        ))}
      </svg>

      <svg
        aria-hidden="true"
        viewBox="0 0 120 320"
        className="hidden sm:block absolute right-2 top-1/2 -translate-y-1/2 h-[85%] w-16 opacity-35 pointer-events-none"
      >
        <path
          d="M95 10 C25 60, 95 110, 25 160 C95 210, 25 260, 95 310"
          fill="none"
          stroke={secondaryMeta.hex}
          strokeWidth="3"
        />
        <path
          d="M25 10 C95 60, 25 110, 95 160 C25 210, 95 260, 25 310"
          fill="none"
          stroke="#A855F7"
          strokeWidth="3"
        />
        {[35, 85, 135, 185, 235, 285].map((cy) => (
          <line key={cy} x1="32" y1={cy} x2="88" y2={cy} stroke="#38BDF8" strokeWidth="1.5" strokeDasharray="4 4" />
        ))}
      </svg>

      {/* Top Chamber HUD Bar */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 px-4 pt-4">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-purple-950/90 border border-purple-400/50 text-[10px] font-black uppercase tracking-widest text-purple-200">
            <span className="w-1.5 h-1.5 rounded-full bg-fuchsia-400 animate-pulse" />
            {fusion.codename}
          </span>
          <span className={`px-2.5 py-1 rounded-md border text-[10px] font-black uppercase tracking-wider ${tierBadgeClass}`}>
            TIER {fusion.synergy?.tier} · {fusion.synergy?.score}/100
          </span>
        </div>

        <button
          type="button"
          onClick={handleExportCard}
          disabled={exporting}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900/90 border border-purple-400/40 hover:border-cyan-400/70 text-[11px] font-bold text-slate-100 hover:text-cyan-200 transition-colors cursor-pointer disabled:opacity-50"
        >
          <Download className="w-3.5 h-3.5 text-purple-300" />
          <span>{exporting ? 'Exporting...' : 'Export Card PNG'}</span>
        </button>
      </div>

      {/* Main Spliced Artwork Stage */}
      <div className="relative z-10 flex flex-col items-center justify-center px-4 pt-3 pb-4">
        <div className="relative w-full max-w-[440px] h-[230px] sm:h-[260px] flex items-center justify-center">
          {/* Center Energy Pedestal Ring */}
          <div
            aria-hidden="true"
            className="absolute bottom-3 w-72 h-14 rounded-full blur-md opacity-70"
            style={{
              background: `linear-gradient(90deg, ${primaryMeta.hex}99, #C084FCbb, ${secondaryMeta.hex}99)`,
            }}
          />
          <div
            aria-hidden="true"
            className="absolute bottom-5 w-64 h-8 rounded-full border border-purple-300/45 bg-purple-950/40 shadow-[0_0_24px_rgba(192,132,252,0.4)]"
          />

          {/* Central Lightning / Energy Conduit */}
          <div
            aria-hidden="true"
            className="absolute inset-y-4 left-1/2 -translate-x-1/2 w-[3px] rounded-full opacity-80 blur-[1px]"
            style={{
              background: `linear-gradient(180deg, transparent, #F0ABFC, #20E6F0, #C084FC, transparent)`,
            }}
          />

          {spliceStyle === 'dual-core' && (
            <div className="relative flex items-center justify-center w-full h-full">
              <img
                src={fusion.alpha.artworkUrl}
                alt={fusion.alpha.display_name}
                className="relative z-10 w-40 h-40 sm:w-48 sm:h-48 object-contain -mr-10 transition-all duration-300 hover:scale-105"
                style={{
                  filter: `drop-shadow(0 0 18px ${primaryMeta.hex}aa)`,
                }}
              />
              <div className="relative z-20 flex items-center justify-center w-10 h-10 rounded-full bg-purple-950/90 border border-fuchsia-400/70 shadow-[0_0_24px_rgba(232,121,249,0.75)]">
                <Sparkles className="w-5 h-5 text-fuchsia-300 animate-pulse" />
              </div>
              <img
                src={fusion.beta.artworkUrl}
                alt={fusion.beta.display_name}
                className="relative z-10 w-40 h-40 sm:w-48 sm:h-48 object-contain -ml-10 transition-all duration-300 hover:scale-105"
                style={{
                  filter: `drop-shadow(0 0 18px ${secondaryMeta.hex}aa)`,
                }}
              />
            </div>
          )}

          {spliceStyle === 'chromatic-split' && (
            <div className="relative w-56 h-56 sm:w-64 sm:h-64 flex items-center justify-center">
              <img
                src={fusion.alpha.artworkUrl}
                alt={fusion.alpha.display_name}
                className="absolute inset-0 w-full h-full object-contain"
                style={{
                  clipPath: 'polygon(0 0, 52% 0, 48% 100%, 0 100%)',
                  filter: `drop-shadow(-6px 0 18px ${primaryMeta.hex}cc)`,
                }}
              />
              <img
                src={fusion.beta.artworkUrl}
                alt={fusion.beta.display_name}
                className="absolute inset-0 w-full h-full object-contain"
                style={{
                  clipPath: 'polygon(52% 0, 100% 0, 100% 100%, 48% 100%)',
                  filter: `drop-shadow(6px 0 18px ${secondaryMeta.hex}cc)`,
                }}
              />
            </div>
          )}

          {spliceStyle === 'astral-merge' && (
            <div className="relative w-56 h-56 sm:w-64 sm:h-64 flex items-center justify-center">
              <img
                src={fusion.beta.artworkUrl}
                alt={fusion.beta.display_name}
                className="absolute inset-0 w-full h-full object-contain scale-105 opacity-70 translate-x-3 -translate-y-1"
                style={{
                  filter: `hue-rotate(18deg) saturate(1.4) drop-shadow(0 0 24px ${secondaryMeta.hex})`,
                  mixBlendMode: 'screen',
                }}
              />
              <img
                src={fusion.alpha.artworkUrl}
                alt={fusion.alpha.display_name}
                className="relative z-10 w-48 h-48 sm:w-56 sm:h-56 object-contain -translate-x-2"
                style={{
                  filter: `drop-shadow(0 0 22px ${primaryMeta.hex}cc)`,
                }}
              />
            </div>
          )}
        </div>

        {/* Fusion Name, Parents & Type Badges */}
        <div className="text-center space-y-2 mt-1">
          <h2 className="font-display text-2xl sm:text-3xl font-black tracking-tight text-white drop-shadow-[0_0_16px_rgba(192,132,252,0.5)]">
            {fusion.name}
          </h2>
          <p className="text-xs text-slate-300 font-medium">
            <span className="text-purple-300 font-bold">{fusion.alpha.display_name}</span>
            <span className="mx-2 text-fuchsia-400">×</span>
            <span className="text-cyan-300 font-bold">{fusion.beta.display_name}</span>
            <span className="mx-2 text-slate-600">·</span>
            <span className="text-slate-300">{fusion.synergy?.role}</span>
          </p>

          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            {fusion.types.map((t) => {
              const st = TYPE_STYLES[t] || TYPE_STYLES.normal;
              return (
                <span
                  key={t}
                  className={`px-3 py-1 rounded-full text-[11px] font-black uppercase tracking-wider border ${st.bg} ${st.text} ${st.border}`}
                >
                  {st.label}
                </span>
              );
            })}
            <span className="px-3 py-1 rounded-full text-[11px] font-mono-num font-black border border-purple-400/40 bg-purple-950/70 text-purple-200">
              BST {fusion.stats.base_stat_total}
              {fusion.stats.deltaVsAvg !== 0 && (
                <span className={fusion.stats.deltaVsAvg > 0 ? 'text-emerald-300 ml-1' : 'text-rose-300 ml-1'}>
                  ({fusion.stats.deltaVsAvg > 0 ? `+${fusion.stats.deltaVsAvg}` : fusion.stats.deltaVsAvg})
                </span>
              )}
            </span>
          </div>
        </div>

        {/* Splice Visual Mode Switcher */}
        <div className="mt-4 flex flex-wrap items-center justify-center gap-1.5">
          {SPLICE_VISUAL_STYLES.map((styleOpt) => {
            const active = spliceStyle === styleOpt.id;
            return (
              <button
                key={styleOpt.id}
                type="button"
                onClick={() => onChangeSpliceStyle?.(styleOpt.id)}
                className={`px-3 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer border ${
                  active
                    ? 'bg-purple-500/25 border-purple-400 text-purple-100 shadow-[0_0_12px_rgba(168,85,247,0.35)]'
                    : 'bg-slate-900/75 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-purple-500/40'
                }`}
              >
                {styleOpt.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
