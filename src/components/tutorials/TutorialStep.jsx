import { useState } from 'react';
import { ArrowRight, CheckCircle2, Sparkles } from 'lucide-react';
import GameRulesSummary from './GameRulesSummary.jsx';
import InteractiveHighlight from './InteractiveHighlight.jsx';

export default function TutorialStep({ tutorial, step, stepIndex }) {
  const [activeHighlightIdx, setActiveHighlightIdx] = useState(0);

  if (!step) return null;

  return (
    <div className="space-y-4" data-testid={`tutorial-step-${stepIndex + 1}`}>
      {/* Visual Hero Card with Real Verified Game Image + Optional Pokémon Sprites */}
      <div className="relative overflow-hidden rounded-2xl border border-slate-700/80 bg-[#070E1C]">
        {step.image && (
          <div className="relative h-44 sm:h-52 w-full overflow-hidden">
            <img
              src={step.image}
              alt={step.title}
              className="w-full h-full object-cover object-center opacity-70"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-t from-[#070E1C] via-[#070E1C]/45 to-transparent"
            />
            {/* Floating Annotated Callout Pill */}
            {step.callout && (
              <div className="absolute top-3 left-3 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#070D19]/90 border border-amber-400/65 text-[10px] font-black uppercase tracking-wider text-amber-300 shadow-lg">
                <Sparkles className="w-3 h-3" />
                {step.callout}
              </div>
            )}

            {/* Optional Showcase Pokémon Sprites */}
            {Array.isArray(step.pokemonSprites) && step.pokemonSprites.length > 0 && (
              <div className="absolute bottom-3 right-3 flex items-center gap-1.5">
                {step.pokemonSprites.map((sp) => (
                  <div
                    key={sp.id}
                    className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl bg-[#070E1C]/90 border border-cyan-400/50 p-1 flex items-center justify-center shadow-lg"
                    title={sp.name}
                  >
                    <img
                      src={`https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${sp.id}.png`}
                      alt={sp.name}
                      className="w-full h-full object-contain"
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="p-4 sm:p-5 space-y-2">
          <div className="text-[10px] font-black uppercase tracking-[0.2em] text-cyan-300">
            STEP {stepIndex + 1} · {step.phaseLabel}
          </div>
          <h3 className="font-display text-xl sm:text-2xl font-black text-white leading-tight">
            {step.title}
          </h3>
          <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">{step.description}</p>
        </div>
      </div>

      {/* Step Flow Diagram (Arrows showing exact click sequence) */}
      {Array.isArray(step.flowDiagram) && step.flowDiagram.length > 0 && (
        <div className="rounded-2xl border border-cyan-400/35 bg-[#0A1426]/95 p-3.5 space-y-2">
          <div className="text-[10px] font-black uppercase tracking-widest text-cyan-300">
            QUICK ACTION FLOW
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {step.flowDiagram.map((node, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <div className="rounded-xl bg-[#070E1C] border border-slate-700 px-3 py-1.5 flex items-center gap-2">
                  <span className="w-5 h-5 rounded-full bg-amber-400 text-slate-950 font-mono-num text-[10px] font-black flex items-center justify-center shrink-0">
                    {idx + 1}
                  </span>
                  <span className="text-xs font-bold text-white">{node}</span>
                </div>
                {idx < step.flowDiagram.length - 1 && (
                  <ArrowRight className="w-4 h-4 text-cyan-400 shrink-0" />
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Interactive Highlight Controls */}
      {Array.isArray(step.highlights) && step.highlights.length > 0 && (
        <InteractiveHighlight
          highlights={step.highlights}
          activeIndex={activeHighlightIdx}
          onSelect={setActiveHighlightIdx}
        />
      )}

      {/* Visual Example Scenario Box */}
      {step.example && (
        <div className="rounded-2xl border border-amber-400/45 bg-gradient-to-r from-amber-950/35 via-[#0B1426] to-cyan-950/30 p-4 space-y-1.5">
          <div className="text-[10px] font-black uppercase tracking-widest text-amber-300">
            EXAMPLE IN ACTION · {step.example.heading}
          </div>
          <p className="text-xs text-slate-100 leading-relaxed">{step.example.body}</p>
          {step.example.result && (
            <div className="inline-flex items-center gap-1.5 pt-1 text-xs font-black text-emerald-300">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{step.example.result}</span>
            </div>
          )}
        </div>
      )}

      {/* Final Step Complete Rules Summary */}
      {step.showSummary && <GameRulesSummary summary={tutorial?.summary} />}
    </div>
  );
}
