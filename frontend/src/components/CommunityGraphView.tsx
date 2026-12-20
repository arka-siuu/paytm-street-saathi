import React, { useEffect, useState } from "react";
import {
  Camera,
  CheckCircle2,
  Mic,
  Network,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Users,
} from "lucide-react";
import { api } from "../api";

interface Props {
  vendorId: string;
  onJumpToTab: (tab: string) => void;
}

const NODE_COLORS: Record<string, { bg: string; stroke: string; label: string }> = {
  cluster: { bg: "#004e74", stroke: "#38BDF8", label: "Bengaluru Cluster" },
  ingredient: { bg: "#D97706", stroke: "#FCD34D", label: "Ingredient / Cost" },
  shock: { bg: "#E11D48", stroke: "#FDA4AF", label: "Live Shock" },
  dish: { bg: "#7C3AED", stroke: "#C4B5FD", label: "Dish Opportunity" },
  habit: { bg: "#059669", stroke: "#6EE7B7", label: "Survival Habit" },
};

const HOW_IT_WORKS = [
  {
    step: "01",
    title: "30s Voice Close",
    desc: "Vendor speaks cash, stock, dues or sudden shocks in native Hindi, Kannada, Tamil or Telugu. Audio deleted immediately.",
    icon: Mic,
  },
  {
    step: "02",
    title: "Code Reconciles & Guards",
    desc: "Read-only Paytm settlement catches mismatches; deterministic code computes tomorrow's gap (0 hallucinated rupees).",
    icon: ShieldCheck,
  },
  {
    step: "03",
    title: "Community & Plan Shield",
    desc: "Pooled cluster signals warn neighbors early on oil spikes & rain; Survival Arena stress-tests tomorrow's plan.",
    icon: TrendingUp,
  },
];

export const CommunityGraphView: React.FC<Props> = ({ vendorId, onJumpToTab }) => {
  const [graph, setGraph] = useState<any>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string>("ing_oil");
  const [activePhotoIdx, setActivePhotoIdx] = useState<number>(0);

  useEffect(() => {
    api.communityGraph(vendorId).then(setGraph).catch(() => {});
  }, [vendorId]);

  if (!graph) {
    return (
      <div className="flex h-64 items-center justify-center text-sm font-semibold text-slate-500">
        Loading Community Knowledge Graph & Bengaluru Field Stories...
      </div>
    );
  }

  const nodes: any[] = graph.nodes || [];
  const edges: any[] = graph.edges || [];
  const selectedNode = nodes.find((n) => n.id === selectedNodeId) || nodes[0];
  const connectedEdges = edges.filter((e) => e.from === selectedNode?.id || e.to === selectedNode?.id);
  const connectedIds = new Set<string>([
    selectedNode?.id,
    ...connectedEdges.map((e) => e.from),
    ...connectedEdges.map((e) => e.to),
  ]);
  const nodeById = Object.fromEntries(nodes.map((n) => [n.id, n]));
  const stories: any[] = graph.field_stories || [];

  return (
    <div className="space-y-4 pb-8 lg:h-full lg:overflow-y-auto lg:pr-1">
      {/* 2-MINUTE HIGH-IMPACT HERO + 3-STEP FLOW */}
      <div className="rounded-2xl bg-gradient-to-r from-[#004e74] via-[#00395a] to-slate-900 p-4 text-white shadow-lg">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-sky-300">
              <Network className="h-4 w-4" /> Community Merchant Knowledge Graph & Ground-Level Proof
            </p>
            <h2 className="mt-0.5 text-lg font-black sm:text-xl">
              One vendor's anonymized signal protects an entire Bengaluru food street
            </h2>
            <p className="mt-0.5 text-xs text-sky-100/90">
              Pooled & anonymized insights only (≥{graph.privacy_threshold_min_stalls} consenting stalls required per zone in live pilot · zero individual records exposed).
            </p>
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => onJumpToTab("vendor")}
              className="rounded-xl bg-sky-400 px-3 py-2 text-xs font-extrabold text-slate-950 shadow hover:bg-sky-300 active:scale-95"
            >
              Try Voice Phone
            </button>
            <button
              onClick={() => onJumpToTab("arena")}
              className="rounded-xl bg-emerald-400 px-3 py-2 text-xs font-extrabold text-slate-950 shadow hover:bg-emerald-300 active:scale-95"
            >
              Open 50-Stall Arena
            </button>
          </div>
        </div>

        {/* 3-Step Visual Storytelling Strip */}
        <div className="mt-3 grid gap-2.5 md:grid-cols-3">
          {HOW_IT_WORKS.map((s) => {
            const Icon = s.icon;
            return (
              <div key={s.step} className="flex items-start gap-2.5 rounded-xl bg-white/10 p-2.5 backdrop-blur">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-sky-400/20 text-sky-300 ring-1 ring-sky-300/40">
                  <Icon className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-xs font-extrabold text-white">
                    <span className="font-mono text-sky-300">{s.step}</span> · {s.title}
                  </p>
                  <p className="mt-0.5 text-[11px] leading-snug text-sky-100/85">{s.desc}</p>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* MAIN ROW: INTERACTIVE KNOWLEDGE GRAPH + PEER SIGNALS */}
      <div className="grid gap-4 lg:grid-cols-3">
        {/* Interactive SVG Community Knowledge Graph */}
        <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-paytm-navy">
                <Users className="h-4 w-4 text-sky-600" /> Interactive Merchant Knowledge Graph (Click Any Node)
              </h3>
              <p className="text-[11px] text-slate-500">
                Shows how pooled ingredient prices, rain drops, dish margins, and survival habits flow across clusters.
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5 text-[10px] font-bold">
              {Object.entries(NODE_COLORS).map(([k, v]) => (
                <span key={k} className="flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-slate-700">
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: v.bg }} />
                  {v.label}
                </span>
              ))}
            </div>
          </div>

          <div className="mt-2.5 overflow-hidden rounded-xl bg-slate-950 ring-1 ring-slate-800">
            <svg viewBox="0 0 100 100" className="h-72 w-full select-none">
              {/* Edges */}
              {edges.map((e, idx) => {
                const a = nodeById[e.from];
                const b = nodeById[e.to];
                if (!a || !b) return null;
                const hi = e.from === selectedNode?.id || e.to === selectedNode?.id;
                const mx = (a.x + b.x) / 2;
                const my = (a.y + b.y) / 2;
                return (
                  <g key={idx}>
                    <line
                      x1={a.x}
                      y1={a.y}
                      x2={b.x}
                      y2={b.y}
                      stroke={hi ? "#38BDF8" : "#334155"}
                      strokeWidth={hi ? "0.9" : "0.45"}
                      strokeDasharray={hi ? "2.2,1.2" : undefined}
                      opacity={hi ? 0.95 : 0.45}
                    />
                    {hi && (
                      <g transform={`translate(${mx}, ${my})`}>
                        <rect x="-8.5" y="-2.2" width="17" height="4.2" rx="1.4" fill="#0F172A" stroke="#38BDF8" strokeWidth="0.3" />
                        <text x="0" y="0.7" textAnchor="middle" fontSize="2.1" fill="#E0F2FE" fontWeight="bold">
                          {e.signal} {e.label}
                        </text>
                      </g>
                    )}
                  </g>
                );
              })}

              {/* Nodes */}
              {nodes.map((n) => {
                const st = NODE_COLORS[n.kind] || NODE_COLORS.cluster;
                const isSel = n.id === selectedNode?.id;
                const isConn = connectedIds.has(n.id);
                return (
                  <g
                    key={n.id}
                    transform={`translate(${n.x}, ${n.y})`}
                    onClick={() => setSelectedNodeId(n.id)}
                    className="cursor-pointer"
                    opacity={isConn ? 1 : 0.38}
                  >
                    {isSel && <circle cx="0" cy="0" r="6.5" fill="none" stroke="#FFD700" strokeWidth="0.8" />}
                    <circle cx="0" cy="0" r={n.kind === "cluster" ? "4.6" : "3.9"} fill={st.bg} stroke={st.stroke} strokeWidth="0.65" />
                    <text x="0" y="7.5" textAnchor="middle" fontSize="2.7" fill="#F8FAFC" fontWeight="bold">
                      {n.label}
                    </text>
                    <text x="0" y="10.4" textAnchor="middle" fontSize="2.1" fill="#94A3B8">
                      {n.metric}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Selected Node Detail Bar */}
          {selectedNode && (
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-sky-50 px-3.5 py-2.5 text-xs ring-1 ring-sky-200">
              <div>
                <span className="font-extrabold text-paytm-navy">{selectedNode.label}</span>
                <span className="ml-2 rounded-full bg-white px-2 py-0.5 font-mono text-[10px] font-bold text-sky-800">
                  {selectedNode.metric}
                </span>
                <p className="mt-0.5 text-slate-700">{selectedNode.detail}</p>
              </div>
              <span className="rounded-lg bg-white px-2 py-1 font-mono text-[10px] font-bold text-slate-600">
                {connectedEdges.length} pooled links
              </span>
            </div>
          )}
        </div>

        {/* Peer Insights Feed + Privacy Guard */}
        <div className="flex flex-col justify-between space-y-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
          <div>
            <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-paytm-navy">
              <Sparkles className="h-4 w-4 text-amber-500" /> How Pooled Signals Help Neighbors
            </h3>
            <div className="mt-2.5 space-y-2.5">
              {(graph.peer_insights || []).map((pi: any) => (
                <div key={pi.id} className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded bg-paytm-navy px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-white">
                      {pi.signal} {pi.cluster}
                    </span>
                  </div>
                  <p className="mt-1.5 font-extrabold text-slate-900">{pi.title}</p>
                  <p className="mt-0.5 leading-snug text-slate-600">{pi.impact}</p>
                  <p className="mt-1.5 flex items-center gap-1 text-[10px] font-semibold text-emerald-700">
                    <CheckCircle2 className="h-3 w-3" /> {pi.privacy_tag}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-950">
            <b>DPDP Privacy Rule:</b> {graph.disclaimer}
          </div>
        </div>
      </div>

      {/* REAL GROUND-LEVEL BENGALURU FIELD PHOTOS GALLERY */}
      <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-paytm-navy">
              <Camera className="h-4 w-4 text-sky-600" /> Ground-Level Bengaluru Merchant Validation (Real Field Visits)
            </h3>
            <p className="text-[11px] text-slate-500">
              Built directly with Bengaluru street-food vendors — 12 met, 10 tried our live voice close at their carts.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5 text-[11px] font-bold">
            <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-emerald-800">₹3.19L Cr Unorganised Food (Fact · NRAI)</span>
            <span className="rounded-full bg-sky-100 px-2.5 py-0.5 text-sky-900">1.64 Cr Paytm Devices (Fact · Q2 FY27)</span>
          </div>
        </div>

        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {stories.map((st: any, idx: number) => (
            <div
              key={st.id}
              onClick={() => setActivePhotoIdx(idx)}
              className={`cursor-pointer overflow-hidden rounded-xl border transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md ${
                activePhotoIdx === idx ? "border-paytm-navy ring-2 ring-sky-300" : "border-slate-200"
              }`}
            >
              <div className="relative h-44 w-full overflow-hidden bg-slate-900">
                <img
                  src={st.image}
                  alt={st.location}
                  className="h-full w-full object-cover object-top"
                  loading="lazy"
                />
                <span className="absolute left-2 top-2 rounded-full bg-slate-950/80 px-2 py-0.5 text-[10px] font-bold text-sky-300 backdrop-blur">
                  {st.badge}
                </span>
              </div>
              <div className="p-2.5 text-xs">
                <p className="font-extrabold text-slate-900">{st.location}</p>
                <p className="mt-1 italic text-slate-600">“{st.quote}”</p>
                <p className="mt-1.5 text-[11px] font-semibold text-paytm-navy">{st.takeaway}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
