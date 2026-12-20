/** Models tab: which models are up, how fast, how much they cost so far, and where the decision engine is heading. */
import React, { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { api } from "../api";

const STATUS: Record<string, { dot: string; label: string }> = {
  up: { dot: "bg-emerald-500", label: "Up" },
  ready: { dot: "bg-sky-400", label: "Ready" },
  down: { dot: "bg-red-500", label: "Down" },
  off: { dot: "bg-slate-300", label: "Off" },
};

const Latency: React.FC<{ recent: { ok: boolean; ms: number }[] }> = ({ recent }) => {
  if (!recent.length) return <div className="flex h-12 items-center text-xs text-slate-400">No calls yet</div>;
  const max = Math.max(...recent.map((r) => r.ms || 0), 1);
  return (
    <div className="flex h-12 items-end gap-[3px]">
      {recent.map((r, i) => (
        <div
          key={i}
          title={`${r.ms} ms`}
          className={`w-2 rounded-t ${r.ok ? "bg-paytm-cyan" : "bg-red-400"}`}
          style={{ height: `${Math.max(8, ((r.ms || 0) / max) * 100)}%` }}
        />
      ))}
    </div>
  );
};

const ROADMAP = [
  { stage: "Rules", now: true, text: "Code computes every number; fixed rules pick the next step" },
  { stage: "Trained model", now: true, text: "0.86M-parameter model orders the cards; rules guard every yes/no" },
  { stage: "Learning from outcomes", now: true, text: "Forecast agent scores every prediction against the next day's real sales" },
  { stage: "Reinforcement learning", now: false, text: "A bandit chooses which next step to show, inside the rule guard" },
];

const ForecastCard: React.FC = () => {
  const [c, setC] = useState<any>(null);
  useEffect(() => {
    api.forecastCalibration().then(setC).catch(() => undefined);
  }, []);
  if (!c) return null;
  const rows: [string, any][] = [["Live closes", c.live], ["Walk-forward on history", c.backfill]];
  const recent = (c.recent || []).slice(-24);
  const max = Math.max(1, ...recent.map((r: any) => Math.max(r.p90, r.actual)));
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4">
      <p className="text-sm font-semibold text-slate-900">Forecast agent · predictions vs what really happened</p>
      <p className="mt-0.5 text-xs text-slate-500">
        Monte Carlo on each stall's own days, every close. Target: the 80% range should hold about {c.target_coverage_pct}% of real outcomes.
      </p>
      <div className="mt-3 grid gap-3 md:grid-cols-3">
        {rows.map(([k, v]) => (
          <div key={k} className="rounded-xl bg-slate-50 p-3">
            <p className="text-xs text-slate-500">{k}</p>
            <p className="text-xl font-bold text-slate-900">{v.band_coverage_pct == null ? "—" : `${v.band_coverage_pct}%`}</p>
            <p className="text-xs text-slate-500">in range · {v.resolved} scored · median error {v.median_abs_err_pct ?? "—"}%</p>
          </div>
        ))}
        <div className="rounded-xl bg-slate-50 p-3">
          <p className="text-xs text-slate-500">Last {recent.length} outcomes</p>
          <div className="mt-1 flex h-14 items-end gap-[3px]">
            {recent.map((r: any, i: number) => (
              <div key={i} className="relative w-2 flex-1" title={`${r.for_date}: range ${r.p10}–${r.p90}, actual ${r.actual}`}>
                <div className="absolute w-full rounded-sm bg-paytm-cyan/40" style={{ bottom: `${(r.p10 / max) * 100}%`, height: `${Math.max(2, ((r.p90 - r.p10) / max) * 100)}%` }} />
                <div className={`absolute h-[3px] w-full rounded ${r.in_band ? "bg-emerald-600" : "bg-red-500"}`} style={{ bottom: `${(r.actual / max) * 100}%` }} />
              </div>
            ))}
          </div>
          <p className="mt-1 text-[11px] text-slate-500">bar = predicted range · line = actual (red = outside)</p>
        </div>
      </div>
    </div>
  );
};

export const ModelsBoard: React.FC = () => {
  const [b, setB] = useState<any>(null);
  const load = () => api.modelBoard().then(setB).catch(() => undefined);
  useEffect(() => {
    load();
    const id = setInterval(load, 5000);
    return () => clearInterval(id);
  }, []);
  if (!b) return null;
  const inr = (n: number | null | undefined, d = 2) => (n == null ? "—" : `₹${Number(n).toFixed(d)}`);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          ["Models up", `${b.models.filter((m: any) => m.status === "up" || m.status === "ready").length} / ${b.models.length}`],
          ["Estimated cost so far", inr(b.total_est_cost_inr, 3)],
          ["Cost per close", inr(b.avg_cost_per_close_inr, 3)],
          ["Closes", String(b.closes)],
        ].map(([k, v]) => (
          <div key={k} className="rounded-2xl border border-slate-200 bg-white p-4">
            <p className="text-xs text-slate-500">{k}</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">{v}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {b.models.map((m: any) => {
          const st = STATUS[m.status] || STATUS.off;
          return (
            <div key={m.key} className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-900">{m.name}</p>
                  <p className="text-xs text-slate-500">{m.where}</p>
                </div>
                <span className="flex shrink-0 items-center gap-1.5 text-xs font-semibold text-slate-700">
                  <span className={`h-2.5 w-2.5 rounded-full ${st.dot}`} /> {st.label}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-500">{m.role}</p>
              {m.reason && <p className="mt-1 text-xs font-semibold text-red-600">{m.reason}</p>}
              <div className="mt-3">
                <Latency recent={m.recent} />
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                <div>
                  <p className="text-[11px] text-slate-500">Calls</p>
                  <p className="text-sm font-bold text-slate-900">{m.calls}</p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500">p50</p>
                  <p className="text-sm font-bold text-slate-900">{m.p50_latency_ms != null ? `${m.p50_latency_ms} ms` : "—"}</p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500">Est. cost</p>
                  <p className="text-sm font-bold text-slate-900">{inr(m.est_cost_inr, 3)}</p>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <ForecastCard />

      <div className="rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex items-center justify-between">
          <p className="text-sm font-semibold text-slate-900">Decision engine: from rules to learning</p>
          <button onClick={load} className="text-slate-400 hover:text-slate-700" aria-label="refresh">
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
        <div className="mt-3 grid gap-3 md:grid-cols-4">
          {ROADMAP.map((r, i) => (
            <div key={r.stage} className={`rounded-xl p-3 ${r.now ? "bg-paytm-light" : "bg-slate-50"}`}>
              <div className="flex items-center gap-2">
                <span className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${r.now ? "bg-paytm-navy text-white" : "bg-slate-200 text-slate-600"}`}>
                  {i + 1}
                </span>
                <span className="text-sm font-semibold text-slate-900">{r.stage}</span>
              </div>
              <p className="mt-1.5 text-xs text-slate-600">{r.text}</p>
              <p className={`mt-2 text-[11px] font-bold ${r.now ? "text-emerald-700" : "text-slate-400"}`}>{r.now ? "Live" : "Next"}</p>
            </div>
          ))}
        </div>
      </div>
      <p className="text-xs text-slate-400">{b.note}</p>
    </div>
  );
};
