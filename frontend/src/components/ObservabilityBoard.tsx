/** Observability tab: tail latency per model and operation, errors, fallbacks, guardrails, evals and load tests. */
import React, { useEffect, useState } from "react";
import { api } from "../api";

type Stats = {
  count: number; errors: number; error_rate_pct: number | null; retries: number;
  p50_ms: number | null; p90_ms: number | null; p95_ms: number | null; p99_ms: number | null; max_ms: number | null;
  mean_ms: number | null; tail_ratio: number | null; throughput_per_min: number | null;
  tokens_in: number; tokens_out: number; cost_inr: number; model?: string | null;
  error_kinds: Record<string, number>;
  histogram: { buckets_ms: number[]; counts: number[] };
  series: { ts: number; ms: number; ok: boolean }[];
};

const ms = (v: number | null | undefined) => (v == null ? "—" : v >= 1000 ? `${(v / 1000).toFixed(2)} s` : `${Math.round(v)} ms`);
const pctTxt = (v: number | null | undefined) => (v == null ? "—" : `${v}%`);
const ERR_COLORS: Record<string, string> = { rate_limit: "#d97706", server: "#dc2626", timeout: "#7c3aed", bad_output: "#db2777", client: "#64748b", other: "#94a3b8" };
const ERR_LABEL: Record<string, string> = { rate_limit: "Rate limit (429)", server: "Server error (5xx)", timeout: "Timeout", bad_output: "Bad output", client: "Client error (4xx)", other: "Other" };

const Card: React.FC<{ title: string; sub?: string; children: React.ReactNode; className?: string }> = ({ title, sub, children, className = "" }) => (
  <div className={`rounded-2xl border border-slate-200 bg-white p-4 ${className}`}>
    <div className="flex items-baseline justify-between gap-2">
      <p className="text-sm font-semibold text-slate-900">{title}</p>
      {sub && <p className="text-[11px] text-slate-400">{sub}</p>}
    </div>
    <div className="mt-3">{children}</div>
  </div>
);

/** Latency over time: one dot per call (red = failed) with p50 / p95 / p99 guide lines. */
const Scatter: React.FC<{ s: Stats }> = ({ s }) => {
  const W = 520, H = 150, P = { l: 40, r: 8, t: 8, b: 16 };
  const pts = s.series;
  if (!pts.length) return <p className="text-xs text-slate-400">No calls yet</p>;
  const max = Math.max(...pts.map((p) => p.ms), s.p99_ms || 0) * 1.1 || 1;
  const x = (i: number) => P.l + (pts.length === 1 ? 0.5 : i / (pts.length - 1)) * (W - P.l - P.r);
  const y = (v: number) => H - P.b - (v / max) * (H - P.t - P.b);
  const lines: [string, number | null, string][] = [["p50", s.p50_ms, "#16a34a"], ["p95", s.p95_ms, "#d97706"], ["p99", s.p99_ms, "#dc2626"]];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full">
      {[0, max / 2, max].map((t) => (
        <g key={t}>
          <line x1={P.l} x2={W - P.r} y1={y(t)} y2={y(t)} stroke="#eef2f7" />
          <text x={P.l - 4} y={y(t) + 3} textAnchor="end" fontSize="9" fill="#94a3b8">{ms(t)}</text>
        </g>
      ))}
      {lines.map(([n, v, c]) => v != null && (
        <g key={n}>
          <line x1={P.l} x2={W - P.r} y1={y(v)} y2={y(v)} stroke={c} strokeDasharray="4 3" strokeWidth="1" />
          <text x={W - P.r - 2} y={y(v) - 2} textAnchor="end" fontSize="9" fill={c}>{n} {ms(v)}</text>
        </g>
      ))}
      {pts.map((p, i) => <circle key={i} cx={x(i)} cy={y(p.ms)} r="2.6" fill={p.ok ? "#00BAF2" : "#dc2626"} />)}
      <text x={P.l} y={H - 3} fontSize="9" fill="#94a3b8">oldest</text>
      <text x={W - P.r} y={H - 3} textAnchor="end" fontSize="9" fill="#94a3b8">latest {pts.length} calls</text>
    </svg>
  );
};

const Histogram: React.FC<{ s: Stats }> = ({ s }) => {
  const { buckets_ms, counts } = s.histogram;
  const max = Math.max(1, ...counts);
  const labels = [...buckets_ms.map((b) => `≤${b >= 1000 ? b / 1000 + "s" : b}`), `>${buckets_ms[buckets_ms.length - 1] / 1000}s`];
  return (
    <div className="flex h-20 items-end gap-1">
      {counts.map((c, i) => (
        <div key={i} className="flex flex-1 flex-col items-center gap-1" title={`${labels[i]}: ${c}`}>
          <span className="text-[9px] text-slate-500">{c || ""}</span>
          <div className="w-full rounded-t bg-paytm-navy/70" style={{ height: `${(c / max) * 52}px` }} />
          <span className="text-[8px] text-slate-400">{labels[i]}</span>
        </div>
      ))}
    </div>
  );
};

const PctRow: React.FC<{ s: Stats }> = ({ s }) => (
  <div className="grid grid-cols-5 gap-1 text-center">
    {([["p50", s.p50_ms], ["p90", s.p90_ms], ["p95", s.p95_ms], ["p99", s.p99_ms], ["max", s.max_ms]] as const).map(([k, v]) => (
      <div key={k} className={`rounded-lg py-1.5 ${k === "p99" ? "bg-red-50" : "bg-slate-50"}`}>
        <p className="text-[10px] uppercase text-slate-500">{k}</p>
        <p className={`text-sm font-bold ${k === "p99" ? "text-red-700" : "text-slate-900"}`}>{ms(v)}</p>
      </div>
    ))}
  </div>
);

const Score: React.FC<{ label: string; v: number | null | undefined; max?: number; suffix?: string }> = ({ label, v, max = 1, suffix = "" }) => {
  const frac = v == null ? 0 : v / max;
  const color = v == null ? "bg-slate-200" : frac >= 0.9 ? "bg-emerald-500" : frac >= 0.7 ? "bg-amber-500" : "bg-red-500";
  return (
    <div className="text-sm">
      <div className="flex justify-between"><span className="text-slate-600">{label}</span><span className="font-bold text-slate-900">{v == null ? "—" : `${v}${suffix}`}</span></div>
      <div className="mt-1 h-1.5 rounded bg-slate-100"><div className={`h-full rounded ${color}`} style={{ width: `${Math.min(100, frac * 100)}%` }} /></div>
    </div>
  );
};

export const ObservabilityBoard: React.FC = () => {
  const [b, setB] = useState<any>(null);
  const [win, setWin] = useState("all");
  const [sel, setSel] = useState<string | null>(null);
  useEffect(() => {
    const load = () => api.observability(win).then(setB).catch(() => undefined);
    load();
    const id = setInterval(load, 5000);
    return () => clearInterval(id);
  }, [win]);
  if (!b) return null;
  const opKeys = Object.keys(b.operations);
  const key = sel && b.operations[sel] ? sel : opKeys[0];
  const cur: Stats | undefined = key ? b.operations[key] : undefined;
  const t = b.totals;
  const ev = b.evals || {};
  const load = ev.load || {};

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-lg font-semibold text-slate-900">Observability</p>
        <div className="flex items-center gap-2">
          {["1h", "24h", "7d", "all"].map((w) => (
            <button key={w} onClick={() => setWin(w)} className={`rounded-full px-3 py-1 text-xs font-semibold ${win === w ? "bg-paytm-navy text-white" : "bg-white text-slate-600 border border-slate-200"}`}>{w}</button>
          ))}
          <a href="/metrics" target="_blank" rel="noreferrer" className="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-slate-600 hover:border-paytm-cyan">/metrics</a>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
        {[
          ["Model calls", t.model_calls], ["Errors", `${t.model_errors}`], ["Live closes", t.closes],
          ["Offline closes", t.offline_closes], ["Tokens", t.tokens.toLocaleString("en-IN")], ["Cost / live close", t.cost_per_close_inr == null ? "—" : `₹${t.cost_per_close_inr}`],
        ].map(([k, v]) => (
          <div key={k} className="rounded-2xl border border-slate-200 bg-white p-3">
            <p className="text-xs text-slate-500">{k}</p>
            <p className="mt-0.5 text-2xl font-bold text-slate-900">{v}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {b.slos.map((s: any) => (
          <div key={s.name} className={`rounded-2xl border p-3 ${s.met == null ? "border-slate-200 bg-white" : s.met ? "border-emerald-200 bg-emerald-50" : "border-red-200 bg-red-50"}`}>
            <p className="text-xs text-slate-600">{s.name} {s.higher ? "≥" : "≤"} {s.unit === "ms" ? ms(s.target) : `${s.target}${s.unit}`}</p>
            <p className={`text-xl font-bold ${s.met == null ? "text-slate-400" : s.met ? "text-emerald-700" : "text-red-700"}`}>
              {s.value == null ? "no data" : s.unit === "ms" ? ms(s.value) : `${s.value}${s.unit}`}
            </p>
            <p className="text-[11px] text-slate-500">{s.met == null ? "" : s.met ? "target met" : "target missed"}</p>
          </div>
        ))}
      </div>

      <Card title="Every model, every operation" sub="latency of successful calls; error rate over all calls">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="text-left text-[11px] uppercase text-slate-500">
                <th className="py-1.5">Model · operation</th><th>Calls</th><th>Errors</th><th>Retries</th><th>p50</th><th>p95</th><th>p99</th><th>max</th><th>p99/p50</th><th>Tokens</th><th>Cost</th>
              </tr>
            </thead>
            <tbody>
              {opKeys.map((k) => {
                const s: Stats = b.operations[k];
                return (
                  <tr key={k} onClick={() => setSel(k)} className={`cursor-pointer border-t border-slate-100 ${k === key ? "bg-paytm-light" : "hover:bg-slate-50"}`}>
                    <td className="py-2"><span className="font-semibold text-slate-900">{k}</span><span className="block text-[11px] text-slate-500">via {(s as any).provider}</span></td>
                    <td>{s.count}</td>
                    <td className={s.errors ? "font-semibold text-red-600" : ""}>{s.errors} <span className="text-[11px] text-slate-400">({pctTxt(s.error_rate_pct)})</span></td>
                    <td>{s.retries}</td>
                    <td>{ms(s.p50_ms)}</td><td>{ms(s.p95_ms)}</td><td className="font-semibold text-red-700">{ms(s.p99_ms)}</td><td>{ms(s.max_ms)}</td>
                    <td>{s.tail_ratio ?? "—"}×</td>
                    <td>{(s.tokens_in + s.tokens_out).toLocaleString("en-IN")}</td>
                    <td>₹{s.cost_inr}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {cur && (
        <div className="grid gap-4 lg:grid-cols-5">
          <Card title={`${key} · latency over time`} sub="dots = calls, red = failed" className="lg:col-span-3">
            <Scatter s={cur} />
            <div className="mt-3"><PctRow s={cur} /></div>
          </Card>
          <div className="space-y-4 lg:col-span-2">
            <Card title="Latency histogram"><Histogram s={cur} /></Card>
            <Card title="Errors by kind">
              {Object.keys(cur.error_kinds).length ? (
                <div className="space-y-1.5">
                  {Object.entries(cur.error_kinds).map(([k, n]) => (
                    <div key={k} className="flex items-center gap-2 text-sm">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ background: ERR_COLORS[k] || "#94a3b8" }} />
                      <span className="flex-1 text-slate-700">{ERR_LABEL[k] || k}</span>
                      <span className="font-semibold">{n}</span>
                    </div>
                  ))}
                </div>
              ) : <p className="text-sm text-emerald-700">No errors</p>}
            </Card>
          </div>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-4">
        <Card title="Pipeline and agents" sub="server side, per close or agent step">
          <div className="space-y-3">
            {Object.entries(b.spans).map(([k, s]: [string, any]) => (
              <div key={k}>
                <p className="text-xs font-semibold text-slate-700">{k.replace("close_pipeline · ", "")} · {s.count} closes</p>
                <div className="mt-1"><PctRow s={s} /></div>
              </div>
            ))}
          </div>
        </Card>
        <Card title="Fallback chain" sub="flash ×2 → flash-lite → OpenRouter → offline">
          <div className="space-y-1.5 text-sm">
            {Object.entries(b.fallbacks.answered_by).map(([k, n]: [string, any]) => (
              <div key={k} className="flex justify-between"><span className="text-slate-700">{k}</span><span className="font-semibold">{n}</span></div>
            ))}
            <div className="mt-2 flex justify-between border-t border-slate-100 pt-2"><span className="text-slate-700">Calls that needed a retry or fallback</span><span className="font-semibold">{b.fallbacks.retry_attempts}</span></div>
            <div className="flex justify-between"><span className="text-slate-700">…and were saved by it</span><span className="font-semibold text-emerald-700">{b.fallbacks.saved_by_fallback}</span></div>
          </div>
        </Card>
        <Card title="Agent checker · every recommendation">
          <div className="space-y-2.5">
            {(b.agent_checks || []).length ? b.agent_checks.map((g: any) => <Score key={g.name} label={`${g.label} (${g.passed}/${g.total})`} v={g.pass_pct} max={100} suffix="%" />)
              : <p className="text-sm text-slate-400">No agent runs yet</p>}
          </div>
        </Card>
        <Card title="Guardrails · live closes">
          <div className="space-y-2.5">
            {b.guardrails.length ? b.guardrails.map((g: any) => <Score key={g.name} label={`${g.label} (${g.passed}/${g.total})`} v={g.pass_pct} max={100} suffix="%" />)
              : <p className="text-sm text-slate-400">No live closes yet</p>}
          </div>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Golden set · exact match" sub={ev.golden ? `${ev.golden.cases} cases · ${ev.golden.provider}` : "run collect_traces"}>
          {ev.golden ? (
            <div className="space-y-2.5">
              {Object.entries(ev.golden.field_accuracy_pct).map(([k, v]: [string, any]) => <Score key={k} label={k.replace(/_inr$/, "").replace(/_/g, " ")} v={v} max={100} suffix="%" />)}
              <Score label="intent detected" v={ev.golden.intent_accuracy_pct} max={100} suffix="%" />
              <Score label="numbers grounded" v={ev.golden.numbers_grounded_pct} max={100} suffix="%" />
            </div>
          ) : <p className="text-sm text-slate-400">Not run yet</p>}
        </Card>
        <Card title="DeepEval · LLM judge" sub={ev.deepeval ? `judge ${ev.deepeval.judge} · pass ≥ ${ev.deepeval.threshold}` : "run run_deepeval.py"}>
          {ev.deepeval ? (
            <div className="space-y-2.5">
              {Object.entries(ev.deepeval.metrics).map(([k, m]: [string, any]) => (
                <div key={k}>
                  <Score label={k.replace(/_/g, " ")} v={m.mean} />
                  <p className="mt-0.5 text-[11px] text-slate-500">pass {pctTxt(m.pass_rate_pct)} · min {m.min ?? "—"} · {m.scored} scored</p>
                </div>
              ))}
            </div>
          ) : <p className="text-sm text-slate-400">Not run yet</p>}
        </Card>
        <Card title="RAGAS" sub={ev.ragas ? `judge ${ev.ragas.judge}` : "run run_ragas.py"}>
          {ev.ragas ? (
            <div className="space-y-2.5">
              {Object.entries(ev.ragas.metrics).map(([k, m]: [string, any]) => (
                <div key={k}>
                  <Score label={k.replace(/_/g, " ")} v={m.mean} />
                  <p className="mt-0.5 text-[11px] text-slate-500">min {m.min ?? "—"} · {m.scored} scored</p>
                </div>
              ))}
              <p className="text-[11px] text-slate-400">Context = the numbers code computed; response = the spoken next step.</p>
            </div>
          ) : <p className="text-sm text-slate-400">Not run yet</p>}
        </Card>
      </div>

      <Card title="Load tests" sub="closed loop: N workers, each sends the next request when the last returns">
        {Object.keys(load).length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead><tr className="text-left text-[11px] uppercase text-slate-500"><th className="py-1.5">Run</th><th>Requests</th><th>Errors</th><th>Throughput</th><th>p50</th><th>p95</th><th>p99</th><th>max</th></tr></thead>
              <tbody>
                {Object.entries(load).map(([k, r]: [string, any]) => (
                  <tr key={k} className="border-t border-slate-100">
                    <td className="py-2 font-semibold">{r.label || `${r.mode} · ${r.concurrency} at once`}</td><td>{r.requests}</td>
                    <td className={r.error_rate_pct ? "text-red-600" : ""}>{pctTxt(r.error_rate_pct)}</td><td>{r.throughput_rps}/s</td>
                    <td>{ms(r.p50_ms)}</td><td>{ms(r.p95_ms)}</td><td className="font-semibold text-red-700">{ms(r.p99_ms)}</td><td>{ms(r.max_ms)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="text-sm text-slate-400">Run scripts/load_probe.py</p>}
      </Card>

      <Card title="API endpoints" sub="server time per route">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead><tr className="text-left text-[11px] uppercase text-slate-500"><th className="py-1.5">Route</th><th>Calls</th><th>5xx</th><th>p50</th><th>p95</th><th>p99</th></tr></thead>
            <tbody>
              {Object.entries(b.http).map(([k, s]: [string, any]) => (
                <tr key={k} className="border-t border-slate-100">
                  <td className="py-1.5 font-mono text-xs">{k}</td><td>{s.count}</td><td>{s.errors}</td><td>{ms(s.p50_ms)}</td><td>{ms(s.p95_ms)}</td><td className="font-semibold text-red-700">{ms(s.p99_ms)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
};
