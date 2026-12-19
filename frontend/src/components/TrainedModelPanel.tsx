import { useEffect, useState } from "react";
import { BrainCircuit } from "lucide-react";
import { api } from "../api";

/** Training card for Saathi Decision Mini: size, speed, agreement with the policy, and loss curve. */
export function TrainedModelPanel() {
  const [card, setCard] = useState<any>(null);
  useEffect(() => {
    api.modelCard().then(setCard).catch(() => setCard(null));
  }, []);
  const m = card?.decision_model;
  if (!m) return null;

  const curve: any[] = m.curve || [];
  const losses = curve.map((c) => c.train_loss);
  const maxL = Math.max(...losses), minL = Math.min(...losses);
  const W = 220, H = 60;
  const pts = losses
    .map((l, i) => `${(i / Math.max(1, losses.length - 1)) * W},${H - ((l - minL) / Math.max(1e-9, maxL - minL)) * (H - 6) - 3}`)
    .join(" ");
  const a = m.test_agreement_pct || {};
  const stats: [string, string][] = [
    ["Parameters", `${(m.parameters / 1e6).toFixed(2)}M`],
    ["Inference", `${m.inference_ms_per_close_cpu} ms/close`],
    ["Weights", `${m.weights_mb} MB`],
    ["Train time", `${m.train_time_s} s on CPU`],
  ];
  const agree: [string, number][] = [
    ["Top card", a.top_card],
    ["Stall action", a.action],
    ["Urgency level", a.urgency_label],
    ["Restock yes/no", a.restock_trigger],
    ["Due yes/no", a.due_trigger],
  ];

  return (
    <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-paytm-navy">
          <BrainCircuit className="h-4 w-4 text-paytm-cyan" /> Trained Model — {m.model}
        </h3>
        <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-900">
          Runs on-device · no network · mode: {card.decision_mode}
        </span>
      </div>
      <p className="mt-1 text-[11px] text-slate-500">
        {m.architecture}. Trained on {m.train_examples.toLocaleString()} simulated vendor evenings, tested on{" "}
        {m.test_examples.toLocaleString()} unseen ones.
      </p>
      <div className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-4">
        {stats.map(([k, v]) => (
          <div key={k} className="rounded-xl bg-slate-50 p-2">
            <p className="text-[10px] font-bold uppercase text-slate-500">{k}</p>
            <p className="text-sm font-extrabold text-paytm-navy">{v}</p>
          </div>
        ))}
      </div>
      <div className="mt-3 grid gap-4 md:grid-cols-2">
        <div className="space-y-1.5">
          <p className="text-[11px] font-bold uppercase text-slate-500">Test accuracy vs. policy</p>
          {agree.map(([k, v]) => (
            <div key={k} className="flex items-center gap-2 text-[11px]">
              <span className="w-24 text-slate-600">{k}</span>
              <div className="h-2 flex-1 rounded bg-slate-100">
                <div className="h-2 rounded bg-paytm-cyan" style={{ width: `${v}%` }} />
              </div>
              <span className="w-12 text-right font-mono font-bold text-slate-700">{v}%</span>
            </div>
          ))}
        </div>
        <div>
          <p className="text-[11px] font-bold uppercase text-slate-500">Training loss by epoch</p>
          <svg viewBox={`0 0 ${W} ${H}`} className="mt-1 h-16 w-full">
            <polyline points={pts} fill="none" stroke="#00BAF2" strokeWidth="2" />
          </svg>
          <p className="text-[10px] text-slate-500">
            {curve.length} epochs · loss {losses[0]?.toFixed(4)} → {losses[losses.length - 1]?.toFixed(4)} · yes/no triggers are
            always checked by the policy guard
          </p>
        </div>
      </div>
    </div>
  );
}
