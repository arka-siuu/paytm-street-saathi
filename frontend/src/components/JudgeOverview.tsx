import React from "react";
import { ArrowRight, Cpu, Flame, Mic, Network } from "lucide-react";

interface Props {
  onOpenFeature: (tab: string) => void;
}

const FIELD_PHOTOS = [
  { img: "/field/visit-5.jpg", title: "Paytm QR on the cart", note: "Cash half still lives in the vendor's head." },
  { img: "/field/visit-3.jpg", title: "10 of 12 tried voice close", note: "30s Hindi speech beats typing at 10:30 PM." },
  { img: "/field/visit-7.jpg", title: "#1 pain: cost spikes", note: "Oil & veg jumps caught too late today." },
  { img: "/field/visit-8.jpg", title: "One clear number tonight", note: "Exact rupee set-aside for tomorrow's stock." },
];

const DEMO_STOPS = [
  { num: "01", time: "0:30", title: "Voice Close & Sudden Shock", tab: "vendor", icon: Mic },
  { num: "02", time: "0:35", title: "50-Stall Survival Arena", tab: "arena", icon: Flame },
  { num: "03", time: "0:25", title: "Community Knowledge Graph", tab: "community", icon: Network },
  { num: "04", time: "0:30", title: "AI Brain, Trace & AI-Off", tab: "ops", icon: Cpu },
];

/** Dedicated, calm 2-Minute Judge Overview (ONLY shown when Judge View toggle is switched ON). */
export const JudgeOverview: React.FC<Props> = ({ onOpenFeature }) => {
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4 py-2 lg:h-full lg:justify-center">
      {/* Header + 3 key facts */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-paytm-navy">
            2-Minute Judge View · Ground-Level Bengaluru Field Visits
          </p>
          <h2 className="mt-0.5 text-xl font-bold text-slate-900">
            Paytm sees the digital half. Street Saathi captures the cash half in 30 seconds.
          </h2>
        </div>
        <div className="flex flex-wrap gap-2 text-xs font-semibold">
          <span className="rounded-full bg-white px-3 py-1 text-slate-700 ring-1 ring-slate-200">12 carts met · 10 tried</span>
          <span className="rounded-full bg-white px-3 py-1 text-paytm-navy ring-1 ring-slate-200">1.64 Cr Paytm devices</span>
          <span className="rounded-full bg-emerald-50 px-3 py-1 text-emerald-800 ring-1 ring-emerald-200">0 hallucinated rupees</span>
        </div>
      </div>

      {/* Hero: 4 Real Field Photos (Clean, uncropped, minimal 1-line captions) */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {FIELD_PHOTOS.map((p, i) => (
          <div key={i} className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <div className="h-52 w-full bg-slate-100">
              <img src={p.img} alt={p.title} className="h-full w-full object-cover object-top" />
            </div>
            <div className="p-3">
              <p className="text-sm font-bold text-slate-900">{p.title}</p>
              <p className="mt-0.5 text-xs text-slate-500">{p.note}</p>
            </div>
          </div>
        ))}
      </div>

      {/* 4 Clean Jump Cards into the Live Functional Prototype */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {DEMO_STOPS.map((s) => {
          const Icon = s.icon;
          return (
            <button
              key={s.num}
              onClick={() => onOpenFeature(s.tab)}
              className="group flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-4 text-left transition hover:border-paytm-navy hover:shadow-sm"
            >
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-paytm-light text-paytm-navy">
                  <Icon className="h-4 w-4" />
                </div>
                <div>
                  <p className="font-mono text-[10px] font-bold text-slate-400">
                    {s.num} · {s.time}
                  </p>
                  <p className="text-sm font-bold text-slate-900">{s.title}</p>
                </div>
              </div>
              <ArrowRight className="h-4 w-4 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-paytm-navy" />
            </button>
          );
        })}
      </div>
    </div>
  );
};
