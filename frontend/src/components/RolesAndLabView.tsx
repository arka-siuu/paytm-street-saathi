import React, { useEffect, useState } from "react";
import { FlaskConical, Shield, Users } from "lucide-react";
import { api } from "../api";

interface Props {
  vendorId: string;
}

const CARD = "rounded-2xl border border-slate-200 bg-white p-5";
const LABEL = "text-[11px] font-semibold uppercase tracking-wide text-slate-400";

const ROLES = [
  { id: "owner", label: "Owner", hint: "Full ledger" },
  { id: "staff", label: "Staff", hint: "Today's sales only" },
  { id: "field_agent", label: "Field agent", hint: "No money data" },
  { id: "ops", label: "Ops", hint: "Aggregates & traces" },
];

export const RolesAndLabView: React.FC<Props> = ({ vendorId }) => {
  const [role, setRole] = useState("field_agent");
  const [rolePayload, setRolePayload] = useState<any>(null);
  const [lab, setLab] = useState<any>(null);

  useEffect(() => {
    api.vendorSummary(vendorId, role).then(setRolePayload).catch(() => {});
  }, [vendorId, role]);

  useEffect(() => {
    api.scenarioLab().then(setLab).catch(() => {});
  }, []);

  return (
    <div className="space-y-5 pb-10">
      {/* Role views */}
      <div className={CARD}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className={`${LABEL} flex items-center gap-1`}>
            <Users className="h-3.5 w-3.5" /> Role views
          </p>
          <span className="flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
            <Shield className="h-3 w-3" /> Server-filtered
          </span>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {ROLES.map((r) => (
            <button
              key={r.id}
              onClick={() => setRole(r.id)}
              title={r.hint}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                role === r.id ? "bg-paytm-navy text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>
        <p className="mt-2 text-[11px] text-slate-400">{ROLES.find((r) => r.id === role)?.hint}</p>

        <details className="mt-4 rounded-xl bg-slate-50 p-3 text-xs">
          <summary className="cursor-pointer font-semibold text-slate-600">
            Details · <code className="text-slate-400">/summary?role={role}</code>
          </summary>
          <pre className="mt-2 max-h-72 overflow-auto font-mono text-[11px] text-slate-700">
            {JSON.stringify(rolePayload, null, 2)}
          </pre>
        </details>
      </div>

      {/* Scenario lab */}
      {lab && (
        <div className={CARD}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className={`${LABEL} flex items-center gap-1`}>
              <FlaskConical className="h-3.5 w-3.5" /> Scenario lab
            </p>
            <span className="rounded-full bg-purple-50 px-2 py-0.5 text-[10px] font-semibold text-purple-700">
              Offline · not live
            </span>
          </div>
          <p className="mt-1 text-[11px] text-slate-400">{lab.disclaimer}</p>

          <div className="mt-4 grid gap-4 md:grid-cols-3">
            {lab.cohorts.map((c: any) => (
              <div key={c.cohort_id} className="rounded-xl border border-slate-100 p-4">
                <p className="text-sm font-bold text-paytm-navy">{c.name}</p>
                <p className="text-[11px] text-slate-400">
                  n={c.sample_size} · base {c.baseline_weekly_close_rate_pct}%
                </p>
                <div className="mt-3 space-y-3">
                  {c.shocks.map((s: any, idx: number) => (
                    <div key={idx} className="text-xs">
                      <p className="font-semibold text-slate-800">{s.shock}</p>
                      <p className="text-[11px] text-slate-400">{s.nudge_policy}</p>
                      <div className="mt-1.5 flex items-center gap-2">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                          <div
                            className="h-full rounded-full bg-emerald-500"
                            style={{ width: `${Math.min(100, Math.max(0, Number(s.stockout_reduction_pct) || 0))}%` }}
                          />
                        </div>
                        <span className="w-24 text-right text-[11px] font-semibold text-emerald-700">
                          Stockout ↓{s.stockout_reduction_pct}%
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500">Wk4 habit {s.retention_week4_pct}%</p>
                      {s.note && <p className="mt-0.5 text-[10px] text-slate-400">{s.note}</p>}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
