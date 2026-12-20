/** Owner / operator dashboard in the design-doc layout: business list, KPI tiles, trend, items, "How it happened". */
import React, { useEffect, useState } from "react";
import { api } from "../api";
import { formatINR } from "../speech";

const LANG_NAME: Record<string, string> = { hi: "Hindi", kn: "Kannada", ta: "Tamil", te: "Telugu", en: "English" };
const AVATAR = ["bg-blue-600", "bg-teal-600", "bg-amber-600", "bg-violet-600", "bg-pink-600"];

const areaOf = (cluster?: string) => {
  const part = (cluster || "").split("_")[1] || "";
  return part.length <= 3 ? part.toUpperCase() : part.charAt(0).toUpperCase() + part.slice(1);
};
const initials = (name: string) =>
  name
    .split(" ")
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
const clock = (iso?: string) =>
  iso ? new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }) : "";

/** Oldest-first daily series from the summary's 14-day history. */
function series(summary: any) {
  const rows = [...(summary?.history_14d || [])].reverse();
  return rows.map((r: any) => {
    const earned = (r.cash_sales || 0) + (r.digital_sales || 0);
    const cost = r.purchases || 0;
    return { date: r.entry_date as string, earned, cost, kept: earned - cost };
  });
}

const Spark: React.FC<{ values: number[]; color: string; w?: number; h?: number }> = ({ values, color, w = 110, h = 26 }) => {
  if (values.length < 2) return null;
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * w},${h - 2 - ((v - lo) / (hi - lo || 1)) * (h - 4)}`);
  return (
    <svg width={w} height={h} className="overflow-visible">
      <polyline points={pts.join(" ")} fill="none" stroke={color} strokeWidth={1.8} strokeLinejoin="round" />
    </svg>
  );
};

// ------------------------------------------------------------------ business list (left rail)
export const BusinessList: React.FC<{ vendorId: string; onSelect?: (id: string) => void; refreshKey?: unknown; className?: string }> = ({
  vendorId,
  onSelect,
  refreshKey,
  className = "hidden w-64 shrink-0 md:block",
}) => {
  const [rows, setRows] = useState<any[]>([]);
  useEffect(() => {
    let live = true;
    api
      .listVendors()
      .then((vs) => Promise.all(vs.map((v: any) => api.vendorSummary(v.id, "owner").catch(() => null))))
      .then((ss) => live && setRows(ss.filter(Boolean)));
    return () => {
      live = false;
    };
  }, [refreshKey]);

  return (
    <aside className={className}>
      <p className="px-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Businesses · {rows.length}</p>
      <div className="mt-1.5 space-y-0.5">
        {rows.map((s, i) => {
          const v = s.vendor;
          const earned = series(s).map((d) => d.earned);
          const up = earned.length > 1 && earned[earned.length - 1] >= earned[earned.length - 2];
          const closedToday = s.last_close_date === new Date().toISOString().slice(0, 10);
          return (
            <button
              key={v.id}
              onClick={() => onSelect?.(v.id)}
              className={`flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left ${
                v.id === vendorId ? "bg-paytm-light" : "hover:bg-slate-100"
              }`}
            >
              <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white ${AVATAR[i % AVATAR.length]}`}>
                {initials(v.name)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-slate-900">{v.name}</span>
                <span className="flex items-center gap-1 text-[11px] text-slate-500">
                  <span className={`h-1.5 w-1.5 rounded-full ${closedToday ? "bg-emerald-500" : "bg-slate-300"}`} />
                  {areaOf(v.cluster_id)} · {LANG_NAME[v.language] || v.language}
                </span>
              </span>
              <Spark values={earned.slice(-7)} color={up ? "#16a34a" : "#dc2626"} w={44} h={18} />
            </button>
          );
        })}
      </div>
    </aside>
  );
};

// ------------------------------------------------------------------ header
export const ConsoleHeader: React.FC<{
  summary: any;
  trace: any;
  aiEnabled: boolean;
  busy: boolean;
  onToggleAI: () => void;
  onReset: () => void;
  showControls?: boolean;
}> = ({ summary, trace, aiEnabled, busy, onToggleAI, onReset, showControls = true }) => {
  const v = summary?.vendor;
  if (!v) return null;
  const closedAt = summary?.latest_close ? clock(trace?.run?.ended_at || summary.latest_close.created_at) : "";
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 className="text-xl font-bold text-slate-900">{v.name}</h2>
        <p className="text-sm text-slate-500">
          {v.stall_type} · {areaOf(v.cluster_id)} · {LANG_NAME[v.language] || v.language}
          {closedAt ? ` · closed ${closedAt}` : " · not closed yet"}
        </p>
      </div>
      {showControls && <div className="flex items-center gap-2 text-xs font-semibold">
        <button
          onClick={onToggleAI}
          disabled={busy}
          className={`rounded-full px-3 py-1.5 ${aiEnabled ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-700"}`}
        >
          AI {aiEnabled ? "on" : "off"}
        </button>
        <button onClick={onReset} disabled={busy} className="rounded-full bg-slate-100 px-3 py-1.5 text-slate-700 hover:bg-slate-200">
          Reset demo
        </button>
      </div>}
    </div>
  );
};

// ------------------------------------------------------------------ overview
const Kpi: React.FC<{ label: string; value: string; delta?: number | null; spark?: number[]; color: string; tone?: "bad"; note?: string }> = ({
  label,
  value,
  delta,
  spark,
  color,
  tone,
  note,
}) => (
  <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3">
    <p className="text-xs text-slate-500">{label}</p>
    <p className={`mt-0.5 text-2xl font-bold ${tone === "bad" ? "text-red-600" : "text-slate-900"}`}>{value}</p>
    <div className="mt-1 flex items-end justify-between">
      {delta !== undefined && delta !== null ? (
        <span className={`text-xs font-semibold ${delta >= 0 ? "text-emerald-600" : "text-red-600"}`}>
          {delta >= 0 ? "▲" : "▼"} {formatINR(Math.abs(delta))}
        </span>
      ) : (
        <span />
      )}
      {spark && <Spark values={spark} color={color} />}
    </div>
    {note && <p className="mt-1 text-xs text-slate-500">{note}</p>}
  </div>
);

const TrendChart: React.FC<{ data: { date: string; earned: number; cost: number }[] }> = ({ data }) => {
  if (data.length < 2) return <p className="py-10 text-center text-sm text-slate-400">Not enough days yet</p>;
  const W = 640;
  const H = 220;
  const P = { l: 36, r: 10, t: 10, b: 24 };
  const max = Math.ceil(Math.max(...data.map((d) => Math.max(d.earned, d.cost))) / 1000) * 1000 || 1000;
  const x = (i: number) => P.l + (i / (data.length - 1)) * (W - P.l - P.r);
  const y = (v: number) => H - P.b - (v / max) * (H - P.t - P.b);
  const line = (k: "earned" | "cost") => data.map((d, i) => `${x(i)},${y(d[k])}`).join(" ");
  const ticks = Array.from({ length: max / 1000 + 1 }, (_, i) => i * 1000);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full">
      {ticks.map((t) => (
        <g key={t}>
          <line x1={P.l} x2={W - P.r} y1={y(t)} y2={y(t)} stroke="#eef2f7" />
          <text x={P.l - 6} y={y(t) + 3} textAnchor="end" fontSize="10" fill="#94a3b8">
            {t / 1000}k
          </text>
        </g>
      ))}
      <polygon points={`${x(0)},${y(0)} ${line("earned")} ${x(data.length - 1)},${y(0)}`} fill="#2563eb" opacity="0.07" />
      <polyline points={line("earned")} fill="none" stroke="#2563eb" strokeWidth="2.2" />
      <polyline points={line("cost")} fill="none" stroke="#f59e0b" strokeWidth="2.2" />
      <circle cx={x(data.length - 1)} cy={y(data[data.length - 1].earned)} r="3.5" fill="#2563eb" />
      <circle cx={x(data.length - 1)} cy={y(data[data.length - 1].cost)} r="3.5" fill="#f59e0b" />
      {data.map((d, i) => (
        <text key={d.date} x={x(i)} y={H - 6} textAnchor="middle" fontSize="10" fill="#94a3b8">
          {Number(d.date.slice(8))}
        </text>
      ))}
    </svg>
  );
};

export const Overview: React.FC<{ summary: any; trace: any; onOpenHow: () => void }> = ({ summary, trace, onOpenHow }) => {
  const days = series(summary);
  const today = days[days.length - 1];
  const prev = days[days.length - 2];
  const close = summary?.latest_close;
  const gap = close?.gap;
  const recon = close?.reconciliation;
  const purchases: any[] = close?.extraction?.purchases || [];
  const dues: any[] = close?.extraction?.dues || [];
  const maxItem = Math.max(1, ...purchases.map((p) => p.amount_inr || 0), ...dues.map((d) => d.amount_inr || 0));
  const short = gap?.cash_gap_inr || 0;
  const fc = (trace?.steps || []).find((st: any) => st.stage === "forecast")?.output;
  const fcNote = fc?.status === "forecast" ? `${Math.round(fc.prob_short * 100)}% chance short tomorrow · ${fc.n_sims} sims` : undefined;

  return (
    <div className="space-y-3 lg:flex lg:h-full lg:flex-col lg:space-y-0 lg:gap-3">
      <div className="grid shrink-0 grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Earned" value={formatINR(today?.earned)} delta={today && prev ? today.earned - prev.earned : null} spark={days.map((d) => d.earned)} color="#2563eb" />
        <Kpi label="Cost" value={formatINR(today?.cost)} delta={today && prev ? today.cost - prev.cost : null} spark={days.map((d) => d.cost)} color="#f59e0b" />
        <Kpi label="Kept" value={formatINR(today?.kept)} delta={today && prev ? today.kept - prev.kept : null} spark={days.map((d) => d.kept)} color="#16a34a" />
        {short > 0 ? (
          <Kpi label="Short for tomorrow" value={formatINR(short)} color="#dc2626" tone="bad" note={fcNote} />
        ) : (
          <Kpi label="Ready for tomorrow" value={formatINR(gap?.money_available_inr ?? gap?.cash_in_hand_inr)} color="#16a34a" note={fcNote} />
        )}
      </div>

      <div className="grid gap-3 lg:min-h-0 lg:flex-1 lg:grid-cols-3">
        <div className="space-y-3 lg:col-span-2 lg:min-h-0 lg:overflow-y-auto">
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <p className="text-sm font-semibold text-slate-900">
              Earned vs cost <span className="font-normal text-slate-400">· last {days.length} days</span>
            </p>
            <TrendChart data={days} />
            <div className="flex gap-4 text-xs text-slate-500">
              <span className="flex items-center gap-1.5"><span className="h-0.5 w-4 bg-blue-600" /> earned</span>
              <span className="flex items-center gap-1.5"><span className="h-0.5 w-4 bg-amber-500" /> cost</span>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <p className="text-sm font-semibold text-slate-900">
              Today <span className="font-normal text-slate-400">· from the voice note</span>
            </p>
            {!close ? (
              <p className="mt-3 text-sm text-slate-400">No close yet today</p>
            ) : (
              <div className="mt-3 space-y-2.5 text-sm">
                {[
                  ...purchases.map((p) => ({ label: p.item, amt: p.amount_inr, tag: "bought", color: "bg-amber-200" })),
                  ...dues.map((d) => ({ label: d.counterparty, amt: d.amount_inr, tag: "owed", color: "bg-rose-200" })),
                ].map((r, i) => (
                  <div key={i} className="flex items-center gap-3">
                    <span className="w-36 truncate text-slate-700">{r.label}</span>
                    <div className="h-3.5 flex-1 rounded bg-slate-50">
                      <div className={`h-full rounded ${r.color}`} style={{ width: `${((r.amt || 0) / maxItem) * 100}%` }} />
                    </div>
                    <span className="w-16 text-right font-semibold text-slate-900">{formatINR(r.amt)}</span>
                    <span className="w-12 text-right text-xs text-slate-400">{r.tag}</span>
                  </div>
                ))}
                {recon && (
                  <div className="flex items-center gap-3">
                    <span className="w-36 truncate text-slate-700">Paytm received</span>
                    <div className="h-3.5 flex-1 rounded bg-slate-50">
                      <div className="h-full rounded bg-sky-200" style={{ width: `${Math.min(100, ((recon.settlement_digital_inr || 0) / Math.max(maxItem, recon.settlement_digital_inr || 1)) * 100)}%` }} />
                    </div>
                    <span className="w-16 text-right font-semibold text-slate-900">{formatINR(recon.settlement_digital_inr)}</span>
                    <span className={`w-12 text-right text-xs ${recon.difference_inr ? "font-semibold text-amber-600" : "text-slate-400"}`}>
                      {recon.difference_inr ? `${formatINR(recon.difference_inr)} off` : "match"}
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="lg:flex lg:min-h-0 lg:flex-col">
          <HowItHappened trace={trace} summary={summary} scroll />
          {trace && (
            <button onClick={onOpenHow} className="mt-2 px-1 text-xs font-semibold text-paytm-navy hover:underline">
              Full steps →
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

// ------------------------------------------------------------------ how it happened
function describe(step: any): { title: string; detail?: string; tone: "ai" | "code" | "warn" | "bad" } | null {
  const o = step.output || {};
  const bad = step.guard_decision === "block" || step.validator_result === "fail";
  switch (step.stage) {
    case "stt":
      return { title: "Speech turned into text", tone: "ai" };
    case "audio_deletion":
      return { title: "Voice note received", detail: o.audio_deleted ? "Audio deleted" : undefined, tone: "code" };
    case "pii_masking":
      return {
        title: "Transcript",
        detail: o.masked_transcript ? `“${String(o.masked_transcript).slice(0, 90)}${String(o.masked_transcript).length > 90 ? "…" : ""}”` : undefined,
        tone: "code",
      };
    case "extraction": {
      const n = [o.cash_sales_inr, o.digital_sales_claimed_inr].filter((v) => v !== null && v !== undefined).length + (o.purchases?.length || 0) + (o.dues?.length || 0);
      return {
        title: `${n} amounts understood${o.needs_followup ? " · 1 question asked" : ""}`,
        detail: o.prompt_injection_detected ? "Injection attempt ignored" : undefined,
        tone: bad ? "bad" : "ai",
      };
    }
    case "reconciliation":
      return {
        title: `Matched ${o.txn_count ?? ""} Paytm payments · ${formatINR(o.settlement_digital_inr ?? o.authoritative_digital_inr)}`,
        detail: o.difference_inr ? `Vendor said ${formatINR(o.claimed_digital_inr)} · ${formatINR(o.difference_inr)} off` : undefined,
        tone: o.difference_inr ? "warn" : "code",
      };
    case "cash_gap_math":
      return o.cash_gap_inr > 0
        ? { title: `Short ${formatINR(o.cash_gap_inr)} for tomorrow`, detail: `Needs ${formatINR(o.total_needed_inr)}, has ${formatINR(o.money_available_inr ?? o.cash_in_hand_inr)} (cash + Paytm)`, tone: "warn" }
        : { title: "Tomorrow is covered", detail: `Has ${formatINR(o.money_available_inr ?? o.cash_in_hand_inr)} (cash + Paytm), needs ${formatINR(o.total_needed_inr)}`, tone: "code" };
    case "cash_check":
      if (o.status === "not_stated") return null;
      return o.status === "matched"
        ? { title: `Cash counted ${formatINR(o.stated_cash_inr)} · matches`, tone: "code" }
        : o.status === "asked"
          ? { title: `Cash ${formatINR(Math.abs(o.difference_inr))} off · asked where it went`, detail: `Expected ${formatINR(o.expected_cash_inr)}, said ${formatINR(o.stated_cash_inr)}`, tone: "warn" }
          : { title: `${formatINR(Math.abs(o.difference_inr))} not accounted for`, detail: `Expected ${formatINR(o.expected_cash_inr)}, counted ${formatINR(o.stated_cash_inr)}`, tone: "warn" };
    case "explanation_and_validation":
      return { title: bad ? "Next step blocked by number check" : "Next step written · numbers checked", detail: o.explanation_text, tone: bad ? "bad" : "ai" };
    case "triggers": {
      const fired = (o.fired_triggers || []).filter((t: any) => t.decision === "fire").length;
      return { title: fired ? `${fired} reminder${fired > 1 ? "s" : ""} queued` : "No reminders needed", tone: "code" };
    }
    case "outcome_check":
      if (!o.forecast_id) return { title: "No forecast to check yet", tone: "code" };
      return {
        title: `Yesterday's forecast ${o.in_band ? "held" : "missed"} · made ${formatINR(o.actual_sales)}`,
        detail: `Predicted ${formatINR(o.predicted_range?.[0])}–${formatINR(o.predicted_range?.[1])} · ${o.abs_err_pct}% off the middle`,
        tone: o.in_band ? "code" : "warn",
      };
    case "forecast":
      if (o.status !== "forecast") return { title: "Forecast needs a few more days of history", tone: "code" };
      return {
        title: `Tomorrow ${formatINR(o.sales_p10)}–${formatINR(o.sales_p90)} · ${Math.round(o.prob_short * 100)}% chance short`,
        detail: `${o.n_sims.toLocaleString("en-IN")} simulations of this stall's last ${o.history_days} days${
          o.cost_hike_pct ? ` · stock costs up ${o.cost_hike_pct}%, about ${formatINR(o.hike_week_cost_inr)} less kept a week` : ""
        }`,
        tone: o.risk || o.cost_hike_pct ? "warn" : "code",
      };
    case "decision_policy":
      return { title: "Screen order chosen", detail: (o.card_order || []).join(" · "), tone: "code" };
    default:
      return { title: String(step.stage).replace(/_/g, " "), tone: bad ? "bad" : "code" };
  }
}

const DOT = { ai: "bg-blue-600", code: "bg-emerald-600", warn: "bg-amber-500", bad: "bg-red-600" };

export const HowItHappened: React.FC<{ trace: any; summary: any; full?: boolean; scroll?: boolean }> = ({ trace, summary, full, scroll }) => {
  const close = summary?.latest_close;
  const steps = (trace?.steps || []).map((s: any) => ({ s, d: describe(s) })).filter((x: any) => x.d);
  return (
    <div className={`rounded-2xl border border-slate-200 bg-white p-4 ${scroll ? "lg:min-h-0 lg:flex-1 lg:overflow-y-auto" : ""}`}>
      <p className="text-sm font-semibold text-slate-900">
        How it happened <span className="font-normal text-slate-400">· tonight's close</span>
      </p>
      {!steps.length ? (
        <p className="mt-3 text-sm text-slate-400">No close yet</p>
      ) : (
        <ol className="relative mt-3 space-y-4 border-l border-slate-200 pl-5">
          {steps.map(({ s, d }: any) => (
            <li key={s.id} className="relative">
              <span className={`absolute -left-[26px] top-1 h-3 w-3 rounded-full ring-4 ring-white ${DOT[d.tone as keyof typeof DOT]}`} />
              <div className="flex items-start justify-between gap-2">
                <p className="text-sm font-medium text-slate-900">{d.title}</p>
                <span className="shrink-0 font-mono text-[11px] text-slate-400">{clock(s.created_at)}</span>
              </div>
              {d.detail && <p className={`mt-0.5 text-xs text-slate-500 ${full ? "" : "line-clamp-2"}`}>{d.detail}</p>}
              {full && s.model && <p className="mt-0.5 text-[11px] text-slate-400">{s.model}</p>}
            </li>
          ))}
        </ol>
      )}
      {full && close && (
        <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500">
          <span className="rounded-full bg-slate-100 px-2.5 py-1">{close.provider_used}</span>
          <span className="rounded-full bg-slate-100 px-2.5 py-1">{close.latency_ms} ms</span>
          <span className="rounded-full bg-slate-100 px-2.5 py-1">₹{Number(close.cost_inr || 0).toFixed(3)}</span>
          <span className="flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1"><span className="h-2 w-2 rounded-full bg-blue-600" /> AI</span>
          <span className="flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1"><span className="h-2 w-2 rounded-full bg-emerald-600" /> code</span>
        </div>
      )}
    </div>
  );
};
