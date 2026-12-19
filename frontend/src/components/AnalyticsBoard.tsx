/** Analytics tab — "What Paytm sees" (design doc section 7): zones, habit, where money goes, open intents, schema. */
import React, { useEffect, useState } from "react";
import { api } from "../api";
import { formatINR } from "../speech";

const ZONE_COLORS = ["#2563eb", "#16a34a", "#ea580c", "#9333ea", "#0891b2"];
const PIE_COLORS = ["#2563eb", "#0f766e", "#d97706", "#7c3aed", "#db2777", "#64748b"];

const Card: React.FC<{ title: string; children: React.ReactNode; className?: string }> = ({ title, children, className = "" }) => (
  <div className={`rounded-2xl border border-slate-200 bg-white p-4 ${className}`}>
    <p className="text-sm font-semibold text-slate-900">{title}</p>
    <div className="mt-3">{children}</div>
  </div>
);

const Bars: React.FC<{ rows: { label: string; value: number; text?: string }[]; color: string }> = ({ rows, color }) => {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <div className="space-y-2">
      {rows.map((r) => (
        <div key={r.label} className="flex items-center gap-3 text-sm">
          <span className="w-28 truncate text-slate-700">{r.label}</span>
          <div className="h-4 flex-1 rounded bg-slate-50">
            <div className="h-full rounded" style={{ width: `${(r.value / max) * 100}%`, background: color }} />
          </div>
          <span className="w-16 text-right font-semibold text-slate-900">{r.text ?? r.value}</span>
        </div>
      ))}
    </div>
  );
};

const Pie: React.FC<{ items: { label: string; value: number }[] }> = ({ items }) => {
  const total = items.reduce((a, b) => a + b.value, 0);
  if (!total) return <p className="text-sm text-slate-400">No spend yet</p>;
  const R = 42;
  const C = 2 * Math.PI * R;
  let off = 0;
  return (
    <div className="flex items-center gap-4">
      <svg viewBox="0 0 120 120" className="h-36 w-36 shrink-0 -rotate-90">
        {items.map((p, i) => {
          const len = (p.value / total) * C;
          const el = (
            <circle key={i} cx="60" cy="60" r={R} fill="none" stroke={PIE_COLORS[i % PIE_COLORS.length]} strokeWidth="18"
              strokeDasharray={`${Math.max(0, len - 1.5)} ${C}`} strokeDashoffset={-off} />
          );
          off += len;
          return el;
        })}
      </svg>
      <div className="min-w-0 flex-1 space-y-1.5 text-sm">
        {items.map((p, i) => (
          <div key={p.label} className="flex items-center gap-2">
            <span className="h-3 w-3 shrink-0 rounded-sm" style={{ background: PIE_COLORS[i % PIE_COLORS.length] }} />
            <span className="min-w-0 flex-1 truncate text-slate-700">{p.label}</span>
            <span className="text-slate-500">{Math.round((100 * p.value) / total)}%</span>
          </div>
        ))}
      </div>
    </div>
  );
};

const Trend: React.FC<{ dates: string[]; series: Record<string, (number | null)[]> }> = ({ dates, series }) => {
  const W = 560, H = 200, P = { l: 34, r: 8, t: 8, b: 22 };
  const vals = Object.values(series).flat().filter((v): v is number => v != null);
  if (!vals.length) return null;
  const lo = Math.floor(Math.min(...vals) / 500) * 500;
  const hi = Math.ceil(Math.max(...vals) / 500) * 500;
  const x = (i: number) => P.l + (i / (dates.length - 1)) * (W - P.l - P.r);
  const y = (v: number) => H - P.b - ((v - lo) / (hi - lo || 1)) * (H - P.t - P.b);
  const ticks = [lo, (lo + hi) / 2, hi];
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={P.l} x2={W - P.r} y1={y(t)} y2={y(t)} stroke="#eef2f7" />
            <text x={P.l - 5} y={y(t) + 3} textAnchor="end" fontSize="10" fill="#94a3b8">{(t / 1000).toFixed(1)}k</text>
          </g>
        ))}
        {Object.entries(series).map(([z, s], k) => (
          <polyline key={z} fill="none" stroke={ZONE_COLORS[k % ZONE_COLORS.length]} strokeWidth="2"
            points={s.map((v, i) => (v == null ? null : `${x(i)},${y(v)}`)).filter(Boolean).join(" ")} />
        ))}
        {dates.map((d, i) => (i % 2 === 0 ? <text key={d} x={x(i)} y={H - 6} textAnchor="middle" fontSize="10" fill="#94a3b8">{Number(d.slice(8))}</text> : null))}
      </svg>
      <div className="flex flex-wrap gap-3 text-xs text-slate-500">
        {Object.keys(series).map((z, k) => (
          <span key={z} className="flex items-center gap-1.5"><span className="h-0.5 w-4" style={{ background: ZONE_COLORS[k % ZONE_COLORS.length] }} /> {z}</span>
        ))}
      </div>
    </div>
  );
};

export const AnalyticsBoard: React.FC = () => {
  const [a, setA] = useState<any>(null);
  const [schema, setSchema] = useState<any[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    api.zoneAnalytics().then(setA).catch(() => undefined);
    api.dataSchema().then(setSchema).catch(() => undefined);
  }, []);
  if (!a) return null;
  const k = a.kpis;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-lg font-semibold text-slate-900">Street Saathi · Bengaluru zones</p>
        <p className="text-xs text-slate-400">{a.note}</p>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          ["Active businesses", `${k.active_businesses}`, `of ${k.businesses}`, "text-blue-600"],
          ["Recording 4 of 7 days", `${k.recording_4_of_7_pct}%`, "target 40%", "text-emerald-600"],
          ["Avg earned / day", formatINR(k.avg_earned_per_day_inr), "last 7 days", "text-emerald-700"],
          ["Open intents", `${k.open_intents}`, "dishes vendors may add", "text-amber-600"],
        ].map(([l, v, sub, c]) => (
          <div key={l} className="rounded-2xl border border-slate-200 bg-white p-4">
            <p className="text-xs text-slate-500">{l}</p>
            <p className={`mt-1 text-3xl font-bold ${c}`}>{v}</p>
            <p className="text-xs text-slate-400">{sub}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <Card title="Zones · earned per day · recording" className="lg:col-span-2">
          <div className="grid grid-cols-2 gap-2">
            {a.zones.map((z: any, i: number) => (
              <div key={z.zone} className="rounded-xl p-3 text-white" style={{ background: ZONE_COLORS[i % ZONE_COLORS.length] }}>
                <p className="text-xs opacity-90">{z.zone}</p>
                <p className="text-xl font-bold">{formatINR(z.avg_earned_per_day_inr)}</p>
                <p className="text-[11px] opacity-80">per day · {z.businesses} · {z.recording_4_of_7_pct}%</p>
              </div>
            ))}
          </div>
        </Card>
        <Card title="Avg earned per day by zone · 14 days" className="lg:col-span-3">
          <Trend dates={a.trend.dates} series={a.trend.series} />
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-4">
        <Card title="Where the money goes · all stalls, 14 days" className="lg:col-span-2">
          <Pie items={a.spend_by_item.map((s: any) => ({ label: s.item, value: s.amount_inr }))} />
        </Card>
        <Card title="Habit funnel">
          <Bars rows={a.funnel.map((f: any) => ({ label: f.step, value: f.count }))} color="#2563eb" />
        </Card>
        <Card title="Open intents">
          {a.open_intents.length ? (
            <Bars rows={a.open_intents.map((o: any) => ({ label: o.item, value: o.count }))} color="#ca8a04" />
          ) : (
            <p className="text-sm text-slate-400">None yet</p>
          )}
        </Card>
      </div>

      <Card title="Data schema">
        <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
          {schema.map((t) => (
            <button key={t.table} onClick={() => setOpen(open === t.table ? null : t.table)} className="rounded-xl border border-slate-200 p-3 text-left hover:border-paytm-cyan">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-sm font-semibold text-paytm-navy">{t.table}</span>
                <span className="text-xs text-slate-400">{t.rows} rows</span>
              </div>
              <p className="mt-0.5 text-xs text-slate-500">{t.purpose}</p>
              {open === t.table && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {t.columns.map((c: any) => (
                    <span key={c.name} className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${c.pk ? "bg-paytm-navy text-white" : "bg-slate-100 text-slate-700"}`}>
                      {c.name}
                    </span>
                  ))}
                </div>
              )}
            </button>
          ))}
        </div>
      </Card>
    </div>
  );
};
