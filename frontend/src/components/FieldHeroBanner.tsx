import React, { useState } from "react";
import { Camera, CheckCircle2, ChevronDown, ChevronUp, Flame, Mic, Network, ShieldCheck, Sparkles } from "lucide-react";

interface Props {
  onJumpToTab: (tab: string) => void;
}

const FIELD_CARDS = [
  {
    img: "/field/visit-5.jpg",
    tag: "Paytm QR On The Cart",
    title: "Bengaluru Chaat Cart",
    suggestion: "“Paytm shows my UPI total, but cash, oil spend & gas due live only in my head.”",
    built: "→ Built 30s Voice Close + Read-Only Paytm Reconciliation",
  },
  {
    img: "/field/visit-3.jpg",
    tag: "10/12 Tried Voice Close",
    title: "Tested Beside Gas Cylinders",
    suggestion: "“I won't type at 10:30 PM, but speaking in Hindi while packing up takes 30 seconds.”",
    built: "→ Built Native-Script Voice Phone + Early Gas Due Proposal",
  },
  {
    img: "/field/visit-7.jpg",
    tag: "#1 Pain: Sudden Cost Spikes",
    title: "Sikkim Hot Momos Cart",
    suggestion: "“When oil or veg rates spike suddenly, I realize cash is short only next morning.”",
    built: "→ Built Sudden-Situation Input + Community Price Alerts",
  },
  {
    img: "/field/visit-8.jpg",
    tag: "One Clear Next Step",
    title: "Evening Rush Interview",
    suggestion: "“Just tell me one clear rupee number to keep aside tonight for tomorrow's stock.”",
    built: "→ Built Deterministic Cash-Gap Math + 50-Cart Survival Ring",
  },
];

/** Hero Highlight proving real ground-level Bengaluru merchant interviews & how their suggestions shaped the product. */
export const FieldHeroBanner: React.FC<Props> = ({ onJumpToTab }) => {
  const [expanded, setExpanded] = useState(true);

  return (
    <section className="mb-3 overflow-hidden rounded-2xl bg-gradient-to-r from-[#002970] via-[#004e74] to-slate-900 text-white shadow-xl ring-1 ring-sky-400/30">
      {/* Compact Hero Top Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex items-center gap-3">
          <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl ring-2 ring-amber-300 shadow">
            <img src="/field/visit-5.jpg" alt="Real Bengaluru cart with Paytm QR" className="h-full w-full object-cover" />
            <span className="absolute bottom-0 right-0 rounded-tl bg-amber-400 px-1 text-[8px] font-black text-slate-950">REAL</span>
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="flex items-center gap-1 rounded-full bg-amber-400/20 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-amber-300 ring-1 ring-amber-300/40">
                <Camera className="h-3 w-3" /> Ground-Level Bengaluru Field Proof
              </span>
              <span className="rounded-full bg-emerald-400/20 px-2 py-0.5 text-[10px] font-bold text-emerald-200">
                12 Carts Met · 10 Tried Live Voice Close
              </span>
            </div>
            <h2 className="mt-0.5 text-sm font-black sm:text-base">
              Built directly with Bengaluru street-food merchants — every feature answers a real stall ask
            </h2>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            onClick={() => onJumpToTab("vendor")}
            className="flex items-center gap-1 rounded-lg bg-white/15 px-2.5 py-1.5 text-[11px] font-bold hover:bg-white/25"
          >
            <Mic className="h-3.5 w-3.5 text-sky-300" /> Voice Phone
          </button>
          <button
            onClick={() => onJumpToTab("arena")}
            className="flex items-center gap-1 rounded-lg bg-amber-400 px-2.5 py-1.5 text-[11px] font-extrabold text-slate-950 shadow hover:bg-amber-300"
          >
            <Flame className="h-3.5 w-3.5" /> Boxing Ring Arena
          </button>
          <button
            onClick={() => onJumpToTab("community")}
            className="flex items-center gap-1 rounded-lg bg-sky-400/20 px-2.5 py-1.5 text-[11px] font-bold text-sky-200 ring-1 ring-sky-300/40 hover:bg-sky-400/30"
          >
            <Network className="h-3.5 w-3.5" /> Knowledge Graph
          </button>
          <button
            onClick={() => setExpanded((e) => !e)}
            className="flex items-center gap-1 rounded-lg bg-white/10 px-2 py-1.5 text-[11px] font-bold text-sky-200 hover:bg-white/20"
            title={expanded ? "Collapse field photo gallery" : "Expand field photo gallery"}
          >
            {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            {expanded ? "Hide Photos" : "Show Field Photos"}
          </button>
        </div>
      </div>

      {/* Real Merchant Field Photos + Suggestions Strip */}
      {expanded && (
        <div className="grid gap-2.5 border-t border-white/10 bg-slate-950/35 px-4 py-3 sm:grid-cols-2 lg:grid-cols-4">
          {FIELD_CARDS.map((card, i) => (
            <div
              key={i}
              className="group flex flex-col overflow-hidden rounded-xl bg-white/10 ring-1 ring-white/15 transition hover:-translate-y-0.5 hover:bg-white/15 hover:ring-amber-300/60"
            >
              <div className="relative h-32 w-full overflow-hidden bg-slate-900">
                <img
                  src={card.img}
                  alt={card.title}
                  className="h-full w-full object-cover object-top transition duration-300 group-hover:scale-105"
                />
                <span className="absolute left-2 top-2 rounded-full bg-slate-950/85 px-2 py-0.5 text-[10px] font-extrabold text-amber-300 backdrop-blur">
                  {card.tag}
                </span>
              </div>
              <div className="flex flex-1 flex-col justify-between p-2.5 text-[11px]">
                <div>
                  <p className="font-extrabold text-white">{card.title}</p>
                  <p className="mt-0.5 italic leading-snug text-sky-100/90">{card.suggestion}</p>
                </div>
                <p className="mt-1.5 flex items-center gap-1 font-bold text-emerald-300">
                  <CheckCircle2 className="h-3 w-3 shrink-0" /> {card.built}
                </p>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};
