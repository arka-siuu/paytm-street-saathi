import React, { useEffect } from "react";
import { ChevronLeft, ChevronRight, Compass, X } from "lucide-react";

interface TourStep {
  title: string;
  timing: string;
  tab: string;
  caption: string;
}

/** Razor-sharp 2-Minute High-Impact Judge Demo Tour (4 beats × 30s). */
export const TOUR_STEPS: TourStep[] = [
  {
    title: "1. Voice Close + Sudden Situation (30s)",
    timing: "0:00–0:30",
    tab: "vendor",
    caption: "Play Ramesh's clip (or speak live): Paytm ₹1,150 catches the ₹1,200 mismatch, code computes tomorrow's gap. Tap 'Heavy rain' or 'Oil +₹40/L' to show instant shock adaptation.",
  },
  {
    title: "2. Living 50-Stall Survival Arena (40s)",
    timing: "0:30–1:10",
    tab: "arena",
    caption: "Watch 50 Bengaluru food carts with walking customers & live peer signals (! + > ?). Throw a live shock, see Saathi Plan survive 68/100 vs 22/100, click any cart to inspect sticky habits.",
  },
  {
    title: "3. Community Knowledge Graph + Field Proof (25s)",
    timing: "1:10–1:35",
    tab: "community",
    caption: "Click 'Edible Oil + Onion' or 'Evening Bajji' to show how pooled, anonymized signals help neighboring carts — grounded in our 4 real Bengaluru field-visit photos.",
  },
  {
    title: "4. AI Brain, Guardrails & AI-Off Switch (25s)",
    timing: "1:35–2:00",
    tab: "ops",
    caption: "Show the append-only trace, 0.86M trained decision model, Observability & cost per close — flip AI OFF to prove the phone breaks without AI.",
  },
];

interface Props {
  stepIdx: number;
  onStepChange: (nextIdx: number) => void;
  onClose: () => void;
}

export const GuidedTour: React.FC<Props> = ({ stepIdx, onStepChange, onClose }) => {
  const step = TOUR_STEPS[stepIdx];
  const pct = Math.round(((stepIdx + 1) / TOUR_STEPS.length) * 100);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") {
        if (stepIdx < TOUR_STEPS.length - 1) onStepChange(stepIdx + 1);
      } else if (e.key === "ArrowLeft") {
        if (stepIdx > 0) onStepChange(stepIdx - 1);
      } else if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [stepIdx, onStepChange, onClose]);

  if (!step) return null;

  return (
    <div className="fixed bottom-4 right-4 z-50 w-[350px] max-w-[calc(100vw-2rem)] rounded-2xl border-2 border-paytm-cyan bg-paytm-navy p-4 text-white shadow-2xl">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-paytm-cyan">
          <Compass className="h-4 w-4" /> 2-Min Judge Tour ({stepIdx + 1}/{TOUR_STEPS.length})
        </span>
        <button onClick={onClose} className="rounded p-0.5 text-blue-200 hover:bg-white/10 hover:text-white">
          <X className="h-4 w-4" />
        </button>
      </div>
      {/* Progress bar */}
      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/15">
        <div className="h-full bg-emerald-400 transition-all duration-300" style={{ width: `${pct}%` }} />
      </div>
      <div className="mt-2 flex items-center justify-between">
        <h4 className="text-sm font-extrabold">{step.title}</h4>
        <span className="rounded bg-white/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-paytm-cyan">
          {step.timing}
        </span>
      </div>
      <p className="mt-1.5 text-xs leading-relaxed text-blue-100">{step.caption}</p>
      <div className="mt-3 flex items-center justify-between gap-2">
        <button
          disabled={stepIdx === 0}
          onClick={() => onStepChange(stepIdx - 1)}
          className="flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-bold disabled:opacity-40"
        >
          <ChevronLeft className="h-3.5 w-3.5" /> Prev
        </button>
        <span className="text-[10px] text-blue-200">{pct}% · ←/→ keys</span>
        {stepIdx < TOUR_STEPS.length - 1 ? (
          <button
            onClick={() => onStepChange(stepIdx + 1)}
            className="flex items-center gap-1 rounded-lg bg-paytm-cyan px-3 py-1.5 text-xs font-extrabold text-paytm-navy"
          >
            Next <ChevronRight className="h-3.5 w-3.5" />
          </button>
        ) : (
          <button
            onClick={onClose}
            className="rounded-lg bg-emerald-400 px-3 py-1.5 text-xs font-extrabold text-slate-950"
          >
            Finish Tour
          </button>
        )}
      </div>
    </div>
  );
};
