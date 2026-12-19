import React, { useEffect, useState } from "react";
import { FlaskConical, Shield, Users } from "lucide-react";
import { api } from "../api";

interface Props {
  vendorId: string;
}

const ROLES = [
  { id: "owner", label: "Owner (Full Ledger)" },
  { id: "staff", label: "Staff (Today Sales Only)" },
  { id: "field_agent", label: "Field Agent (Zero Money)" },
  { id: "ops", label: "Ops (Aggregates & Traces)" },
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
    <div className="space-y-6 pb-10">
      {/* SERVER-ENFORCED ROLE BOUNDARIES */}
      <div className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-base font-extrabold text-paytm-navy">
            <Users className="h-5 w-5" /> Server-Enforced Least-Privilege Role Views
          </h3>
          <span className="flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
            <Shield className="h-3.5 w-3.5" /> Filtered on Backend (Not UI-Only)
          </span>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          {ROLES.map((r) => (
            <button
              key={r.id}
              onClick={() => setRole(r.id)}
              className={`rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                role === r.id
                  ? "bg-paytm-navy text-white shadow"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>

        <div className="mt-4">
          <p className="text-xs font-bold text-slate-600">
            Live API Response for <code className="rounded bg-slate-100 px-1.5 py-0.5">GET /api/vendors/{vendorId}/summary?role={role}</code>:
          </p>
          <pre className="mt-2 max-h-72 overflow-auto rounded-xl bg-slate-900 p-4 font-mono text-xs text-sky-300">
            {JSON.stringify(rolePayload, null, 2)}
          </pre>
        </div>
      </div>

      {/* P2: OFFLINE SCENARIO LAB */}
      {lab && (
        <div className="rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-base font-extrabold text-slate-800">
              <FlaskConical className="h-5 w-5 text-purple-700" /> Scenario Lab (Pre-Computed Offline Simulations)
            </h3>
            <span className="rounded-full bg-purple-100 px-3 py-0.5 text-[11px] font-extrabold text-purple-900">
              OFFLINE SANDBOX · NOT LIVE PATH
            </span>
          </div>
          <p className="mt-1 text-xs font-medium text-slate-600">{lab.disclaimer}</p>

          <div className="mt-4 grid gap-4 md:grid-cols-3">
            {lab.cohorts.map((c: any) => (
              <div key={c.cohort_id} className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
                <h4 className="text-sm font-extrabold text-paytm-navy">{c.name}</h4>
                <p className="text-[11px] text-slate-500">
                  Simulated n={c.sample_size} · Baseline 4-of-7 rate: {c.baseline_weekly_close_rate_pct}%
                </p>
                <div className="mt-3 space-y-2.5">
                  {c.shocks.map((s: any, idx: number) => (
                    <div key={idx} className="rounded-lg bg-slate-50 p-2.5 text-xs">
                      <p className="font-bold text-slate-800">{s.shock}</p>
                      <p className="mt-0.5 text-[11px] text-slate-600">Policy: {s.nudge_policy}</p>
                      <p className="mt-1 font-mono text-[11px] font-bold text-emerald-700">
                        Stockout ↓{s.stockout_reduction_pct}% · Wk4 Habit: {s.retention_week4_pct}%
                      </p>
                      <p className="mt-0.5 text-[10px] italic text-slate-400">{s.note}</p>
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
