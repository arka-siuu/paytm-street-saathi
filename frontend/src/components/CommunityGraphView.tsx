import React, { useEffect, useMemo, useState } from "react";
import {
  Background,
  Controls,
  MarkerType,
  Position,
  ReactFlow,
  type Edge,
  type Node,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { ShieldCheck } from "lucide-react";
import { api } from "../api";

interface Props {
  vendorId: string;
}

/** Clean 3-column layout: Clusters (left) -> Pooled Signals (middle) -> Actionable Habits (right). */
const NODE_POSITIONS: Record<string, { x: number; y: number }> = {
  // Column 1: Bengaluru Clusters
  cl_koramangala: { x: 20, y: 20 },
  cl_hsr: { x: 20, y: 135 },
  cl_indiranagar: { x: 20, y: 250 },
  cl_btm: { x: 20, y: 365 },

  // Column 2: Shared Signals & Dishes
  ing_oil: { x: 320, y: 20 },
  ing_rain: { x: 320, y: 120 },
  dish_bajji: { x: 320, y: 220 },
  dish_kulche: { x: 320, y: 320 },
  ing_gas: { x: 320, y: 420 },

  // Column 3: Proven Stall Habits
  hab_smaller: { x: 640, y: 110 },
  hab_buffer: { x: 640, y: 290 },
};

const KIND_STYLE: Record<string, { border: string; bg: string; badge: string }> = {
  cluster: { border: "#004e74", bg: "#f0f9ff", badge: "Zone" },
  ingredient: { border: "#d97706", bg: "#fffbeb", badge: "Cost" },
  shock: { border: "#e11d48", bg: "#fff1f2", badge: "Shock" },
  dish: { border: "#7c3aed", bg: "#f5f3ff", badge: "Dish" },
  habit: { border: "#059669", bg: "#ecfdf5", badge: "Habit" },
};

export const CommunityGraphView: React.FC<Props> = ({ vendorId }) => {
  const [graph, setGraph] = useState<any>(null);
  const [selectedId, setSelectedId] = useState<string>("ing_oil");

  useEffect(() => {
    api.communityGraph(vendorId).then(setGraph).catch(() => {});
  }, [vendorId]);

  const rawNodes: any[] = graph?.nodes || [];
  const rawEdges: any[] = graph?.edges || [];
  const selectedNode = rawNodes.find((n) => n.id === selectedId) || rawNodes[0];

  const connectedNodeIds = useMemo(() => {
    const s = new Set<string>();
    if (!selectedNode) return s;
    s.add(selectedNode.id);
    for (const e of rawEdges) {
      if (e.from === selectedNode.id) s.add(e.to);
      if (e.to === selectedNode.id) s.add(e.from);
    }
    return s;
  }, [selectedNode, rawEdges]);

  const rfNodes: Node[] = useMemo(
    () =>
      rawNodes.map((n) => {
        const pos = NODE_POSITIONS[n.id] || { x: 320, y: 200 };
        const st = KIND_STYLE[n.kind] || KIND_STYLE.cluster;
        const isSel = n.id === selectedNode?.id;
        const isConn = connectedNodeIds.has(n.id);
        return {
          id: n.id,
          position: pos,
          sourcePosition: Position.Right,
          targetPosition: Position.Left,
          data: {
            label: (
              <div className="text-left">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-bold text-slate-900">{n.label}</span>
                  <span
                    className="rounded px-1.5 py-0.5 text-[9px] font-bold uppercase"
                    style={{ background: st.border, color: "#fff" }}
                  >
                    {st.badge}
                  </span>
                </div>
                <p className="mt-0.5 text-[10px] font-medium text-slate-500">{n.metric}</p>
              </div>
            ),
          },
          style: {
            width: 200,
            padding: "8px 10px",
            borderRadius: 12,
            background: st.bg,
            border: `${isSel ? 2.5 : 1.5}px solid ${st.border}`,
            opacity: isConn ? 1 : 0.42,
            boxShadow: isSel ? "0 4px 12px rgba(0,78,116,0.18)" : "0 1px 2px rgba(0,0,0,0.04)",
            cursor: "pointer",
          },
        };
      }),
    [rawNodes, selectedNode, connectedNodeIds],
  );

  const rfEdges: Edge[] = useMemo(
    () =>
      rawEdges.map((e, i) => {
        const hi = e.from === selectedNode?.id || e.to === selectedNode?.id;
        return {
          id: `e-${i}`,
          source: e.from,
          target: e.to,
          label: hi ? e.label : undefined,
          type: "smoothstep",
          markerEnd: { type: MarkerType.ArrowClosed, width: 14, height: 14, color: hi ? "#004e74" : "#cbd5e1" },
          style: {
            stroke: hi ? "#004e74" : "#cbd5e1",
            strokeWidth: hi ? 2.2 : 1.2,
            opacity: hi ? 1 : 0.5,
          },
          labelStyle: { fontSize: 10, fontWeight: 700, fill: "#004e74" },
          labelBgStyle: { fill: "#ffffff", fillOpacity: 0.92 },
          labelBgPadding: [4, 2] as [number, number],
        };
      }),
    [rawEdges, selectedNode],
  );

  if (!graph) {
    return <div className="flex h-64 items-center justify-center text-xs text-slate-400">Loading graph…</div>;
  }

  return (
    <div className="grid gap-3 lg:h-full lg:grid-cols-[minmax(0,1fr)_300px]">
      {/* Left: Clean React Flow Interactive Knowledge Graph */}
      <div className="flex min-h-[500px] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white lg:h-full lg:min-h-[480px]">
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2.5">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              Community Knowledge Graph · Zones → Signals → Habits
            </p>
          </div>
          <span className="flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
            <ShieldCheck className="h-3.5 w-3.5" /> Pooled & Anonymized (≥{graph.privacy_threshold_min_stalls} stalls)
          </span>
        </div>

        <div className="min-h-0 flex-1">
          <ReactFlow
            nodes={rfNodes}
            edges={rfEdges}
            onNodeClick={(_, node) => setSelectedId(node.id)}
            fitView
            fitViewOptions={{ padding: 0.16 }}
            nodesDraggable={false}
            nodesConnectable={false}
            proOptions={{ hideAttribution: true }}
          >
            <Background color="#e2e8f0" gap={20} />
            <Controls showInteractive={false} />
          </ReactFlow>
        </div>
      </div>

      {/* Right: Minimal Selected Node Inspector + 3 Peer Signals */}
      <aside className="flex flex-col gap-3 lg:min-h-0 lg:overflow-y-auto">
        {selectedNode && (
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Selected Node</p>
            <h3 className="mt-1 text-base font-bold text-paytm-navy">{selectedNode.label}</h3>
            <p className="text-xs font-semibold text-sky-700">{selectedNode.metric}</p>
            <p className="mt-2 text-xs leading-relaxed text-slate-600">{selectedNode.detail}</p>
          </div>
        )}

        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Cluster Signals</p>
          <div className="mt-2.5 space-y-2">
            {(graph.peer_insights || []).map((pi: any) => (
              <div key={pi.id} className="rounded-xl bg-slate-50 p-2.5 text-xs">
                <p className="font-bold text-slate-900">{pi.title}</p>
                <p className="mt-0.5 text-[11px] text-slate-500">{pi.cluster}</p>
              </div>
            ))}
          </div>
          <p className="mt-3 text-[10px] text-slate-400">
            Sample cluster data. Individual vendor records are never shared with peers or partners.
          </p>
        </div>
      </aside>
    </div>
  );
};
