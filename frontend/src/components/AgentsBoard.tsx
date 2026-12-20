/** Agents tab: planner -> builder -> scorer -> recommender -> checker, with what they recommend and why. */
import React, { useEffect, useState } from "react";
import { BadgeCheck, Ban, Hammer, ListChecks, Play, Radar, Route, ShieldQuestion } from "lucide-react";
import { api } from "../api";

const KIND: Record<string, { label: string; color: string }> = {
  good_borrower: { label: "Good borrower others miss", color: "bg-emerald-100 text-emerald-800" },
  score_up: { label: "Score rising", color: "bg-sky-100 text-sky-800" },
  win_back: { label: "Bring customers back", color: "bg-amber-100 text-amber-800" },
  claim_help: { label: "Claim help", color: "bg-violet-100 text-violet-800" },
  collect_owed: { label: "Get money owed", color: "bg-rose-100 text-rose-800" },
};
const STATUS: Record<string, string> = {
  ready: "bg-emerald-600 text-white",
  needs_consent: "bg-amber-500 text-white",
  blocked: "bg-red-600 text-white",
  done: "bg-slate-300 text-slate-700",
  dismissed: "bg-slate-200 text-slate-500",
};
const AGENTS = [
  { stage: "agent_planner", name: "Planner", icon: Route, what: "Which checks a stall needs" },
  { stage: "agent_builder", name: "Builder", icon: Hammer, what: "Evidence from ledger + Paytm" },
  { stage: "agent_scorer", name: "Scorer", icon: Radar, what: "Cash-flow score, fixed formula" },
  { stage: "agent_recommender", name: "Recommender", icon: ListChecks, what: "Fixed rules → actions" },
  { stage: "agent_checker", name: "Checker", icon: BadgeCheck, what: "Evidence, numbers, wording, consent" },
];
const PART_LABEL: Record<string, string> = {
  growth: "Growth", steadiness: "Steadiness", record_keeping: "Records", digital_trail: "Paytm trail", margin: "Margin", dues_load: "Dues load",
};

const Spark: React.FC<{ pts: number[] }> = ({ pts }) => {
  if (pts.length < 2) return null;
  const lo = Math.min(...pts) - 2, hi = Math.max(...pts) + 2, W = 90, H = 26;
  const up = pts[pts.length - 1] >= pts[0];
  const d = pts.map((v, i) => `${(i / (pts.length - 1)) * W},${H - ((v - lo) / (hi - lo)) * H}`).join(" ");
  return <svg width={W} height={H}><polyline points={d} fill="none" stroke={up ? "#16a34a" : "#dc2626"} strokeWidth="2" /></svg>;
};

export const AgentsBoard: React.FC = () => {
  const [b, setB] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [sel, setSel] = useState<string | null>(null);
  const load = () => api.agentsBoard().then(setB).catch(() => undefined);
  useEffect(() => {
    load();
    const id = setInterval(load, 10000);
    return () => clearInterval(id);
  }, []);
  if (!b) return null;
  const runNow = async () => {
    setBusy(true);
    try {
      await api.runAgents();
      await load();
    } finally {
      setBusy(false);
    }
  };
  const mark = async (id: string, status: "done" | "dismissed") => {
    await api.setRecommendation(id, status);
    load();
  };
  const open = b.recommendations.filter((r: any) => ["ready", "needs_consent", "blocked"].includes(r.status));
  const timing = (stage: string) => {
    const ms = b.scores.flatMap((s: any) => s.steps).filter((st: any) => st.stage === stage && st.ms != null).map((st: any) => st.ms);
    return ms.length ? (ms.reduce((a: number, c: number) => a + c, 0) / ms.length).toFixed(1) : "—";
  };
  const focus = b.scores.find((s: any) => s.vendor_id === sel) || b.scores.find((s: any) => s.score != null);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate-600">
          Every recommendation comes from fixed rules over the ledger and Paytm settlements, and passes the checker before it shows.
          Credit and claims stay with the partner; nothing is shared without the vendor's consent.
        </p>
        <button onClick={runNow} disabled={busy} className="flex items-center gap-1.5 rounded-xl bg-paytm-navy px-3 py-1.5 text-xs font-bold text-white">
          <Play className="h-3.5 w-3.5" /> {busy ? "Running…" : "Run agents now"}
        </button>
      </div>

      <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-6">
        {AGENTS.map((a) => (
          <div key={a.stage} className="rounded-xl bg-white p-3 ring-1 ring-slate-200">
            <p className="flex items-center gap-1.5 text-sm font-bold text-slate-900"><a.icon className="h-4 w-4 text-paytm-navy" /> {a.name}</p>
            <p className="text-xs text-slate-500">{a.what}</p>
            <p className="mt-1 text-xs font-semibold text-slate-700">{timing(a.stage)} ms avg</p>
          </div>
        ))}
        <div className="rounded-xl bg-white p-3 ring-1 ring-slate-200">
          <p className="flex items-center gap-1.5 text-sm font-bold text-slate-900"><Radar className="h-4 w-4 text-emerald-600" /> Live</p>
          <p className="text-xs text-slate-500">After every close + every {Math.round(b.live_interval_s / 60)} min</p>
          <p className="mt-1 text-xs font-semibold text-slate-700">{open.length} open</p>
        </div>
      </div>

      <div className="grid gap-3 xl:grid-cols-5">
        <div className="space-y-2 xl:col-span-3">
          {open.length === 0 && <p className="rounded-xl bg-white p-4 text-sm text-slate-400 ring-1 ring-slate-200">Nothing to act on right now.</p>}
          {open.map((r: any) => (
            <div key={r.id} className="rounded-xl bg-white p-3 ring-1 ring-slate-200">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${KIND[r.kind]?.color}`}>{KIND[r.kind]?.label || r.kind}</span>
                <span className="text-sm font-semibold text-slate-900">{r.vendor_name}</span>
                <span className={`ml-auto rounded-full px-2 py-0.5 text-[11px] font-bold ${STATUS[r.status]}`}>
                  {r.status === "needs_consent" ? "ask vendor for consent" : r.status}
                </span>
              </div>
              <p className="mt-1.5 text-sm text-slate-800">{r.title}</p>
              <p className="mt-0.5 text-sm font-medium text-paytm-navy">→ {r.action}</p>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {r.checks.map((c: any) => (
                  <span key={c.name} title={c.detail} className={`flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${c.ok ? "bg-emerald-50 text-emerald-700" : c.name === "consent" ? "bg-amber-50 text-amber-700" : "bg-red-50 text-red-700"}`}>
                    {c.ok ? <BadgeCheck className="h-3 w-3" /> : c.name === "consent" ? <ShieldQuestion className="h-3 w-3" /> : <Ban className="h-3 w-3" />}
                    {c.name.replace(/_/g, " ")}
                  </span>
                ))}
                <span className="ml-auto flex gap-1.5">
                  <button onClick={() => mark(r.id, "done")} className="rounded-lg bg-paytm-light px-2 py-1 text-xs font-bold text-paytm-navy">Done</button>
                  <button onClick={() => mark(r.id, "dismissed")} className="rounded-lg bg-slate-100 px-2 py-1 text-xs font-bold text-slate-600">Dismiss</button>
                </span>
              </div>
            </div>
          ))}
        </div>

        <div className="space-y-2 xl:col-span-2">
          <div className="rounded-xl bg-white p-3 ring-1 ring-slate-200">
            <p className="text-sm font-bold text-slate-900">Saathi cash-flow score</p>
            <p className="text-xs text-slate-500">0–100 · rises with steady growth, daily records and a Paytm trail · not a bureau score, not a credit decision</p>
            <div className="mt-2 space-y-1">
              {b.scores.map((s: any) => (
                <button key={s.vendor_id} onClick={() => setSel(s.vendor_id)}
                  className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left ${focus?.vendor_id === s.vendor_id ? "bg-paytm-light" : "hover:bg-slate-50"}`}>
                  <span className="w-28 truncate text-sm font-semibold text-slate-800">{s.vendor_name}</span>
                  {s.score == null ? (
                    <span className="text-xs text-slate-400">{s.skipped}</span>
                  ) : (
                    <>
                      <span className="w-8 text-lg font-bold text-slate-900">{s.score}</span>
                      <Spark pts={s.history.map((h: any) => h.score)} />
                      <span className={`text-xs font-semibold ${s.history.length > 1 && s.score - s.history[0].score >= 0 ? "text-emerald-600" : "text-red-600"}`}>
                        {s.history.length > 1 ? `${s.score - s.history[0].score >= 0 ? "+" : ""}${s.score - s.history[0].score} wk` : ""}
                      </span>
                    </>
                  )}
                </button>
              ))}
            </div>
          </div>
          {focus?.parts && (
            <div className="rounded-xl bg-white p-3 ring-1 ring-slate-200">
              <p className="text-sm font-bold text-slate-900">{focus.vendor_name} · why {focus.score}</p>
              <div className="mt-2 space-y-1.5">
                {Object.entries(focus.parts).map(([k, v]: [string, any]) => {
                  const max = ({ growth: 25, steadiness: 20, record_keeping: 20, digital_trail: 15, margin: 10, dues_load: 10 } as any)[k];
                  return (
                    <div key={k} className="flex items-center gap-2 text-xs">
                      <span className="w-20 text-slate-600">{PART_LABEL[k] || k}</span>
                      <div className="h-2 flex-1 rounded bg-slate-100"><div className="h-2 rounded bg-paytm-navy/70" style={{ width: `${(v / max) * 100}%` }} /></div>
                      <span className="w-12 text-right font-mono text-slate-700">{v}/{max}</span>
                    </div>
                  );
                })}
              </div>
              <p className="mt-2 text-[11px] text-slate-500">
                Last run: {focus.steps.map((st: any) => `${st.stage.replace("agent_", "")} ${st.ms ?? "—"}ms`).join(" → ")}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
