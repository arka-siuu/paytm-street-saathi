import React, { useEffect } from "react";
import { ChevronLeft, ChevronRight, Compass, X } from "lucide-react";

interface TourStep {
  title: string;
  timing: string;
  tab: string;
  caption: string;
}

export const TOUR_STEPS: TourStep[] = [
  {
    title: "1. Cold Open (Soundbox vs Cash Silence)",
    timing: "0:00–0:30",
    tab: "vendor",
    caption: "In Presenter tools, play the Soundbox announcement: Paytm hears every UPI payment, but cash, purchases, and dues live only in the vendor's head.",
  },
  {
    title: "2. Wow 1 & 2: Live Voice Close + Reconciliation Catch",
    timing: "0:30–1:45",
    tab: "vendor",
    caption: "Tap the big mic and speak (or run the Ramesh demo clip from Presenter tools). Spoken ₹1,200 vs Paytm ₹1,150 shows as a mismatch the vendor confirms; the settlement is never overwritten.",
  },
  {
    title: "3. Wow 3: Dynamic Cards + Cash Gap + One Next Step",
    timing: "1:45–2:30",
    tab: "vendor",
    caption: "Tomorrow's shortfall tile comes first (card order from the trained decision model, shown in Presenter tools). Tap Listen for the readback, then switch the language at the top to show Kannada.",
  },
  {
    title: "4. Wow 4 (60s): Merchant Survival Arena",
    timing: "2:30–3:30",
    tab: "arena",
    caption: "Watch 50 seeded stalls run 30 days side-by-side. Fire 'Monsoon Drop' live, see Saathi Plan outlive Do Nothing, and click any stall to inspect its scores.",
  },
  {
    title: "5. Wow 5: Operator Console — Decision Brain + AI-Off Switch",
    timing: "3:30–4:20",
    tab: "ops",
    caption: "Show Decision Brain scores, append-only trace (AI vs Code split + Number Validator PASS), then flip AI OFF to prove the product breaks into a blank form.",
  },
  {
    title: "6. Close: Consent-Gated Partner Inbox + 30-Day Pilot",
    timing: "4:20–5:00",
    tab: "consent",
    caption: "10-sec beat: Partner inbox is empty -> Grant Share Consent -> Consented fields only -> Revoke -> Empty again. Close with 25-vendor, 30-day pilot kill metric.",
  },
];

interface Props {
  stepIdx: number;
  onStepChange: (nextIdx: number) => void;
  onClose: () => void;
}

export const GuidedTour: React.FC<Props> = ({ stepIdx, onStepChange, onClose }) => {
  const step = TOUR_STEPS[stepIdx];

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
    <div className="fixed bottom-4 right-4 z-50 w-[340px] max-w-[calc(100vw-2rem)] rounded-2xl border-2 border-paytm-cyan bg-paytm-navy p-4 text-white shadow-2xl">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-paytm-cyan">
          <Compass className="h-4 w-4" /> Presenter Guided Tour ({stepIdx + 1}/{TOUR_STEPS.length})
        </span>
        <button onClick={onClose} className="rounded p-0.5 text-blue-200 hover:bg-white/10 hover:text-white">
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="mt-1.5 flex items-center justify-between">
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
        <span className="text-[10px] text-blue-200">← / → keys or Esc</span>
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
