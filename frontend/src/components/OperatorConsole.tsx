import React, { useEffect, useState } from "react";
import {
  Activity,
  Cpu,
  DollarSign,
  Power,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Volume2,
} from "lucide-react";
import { api } from "../api";
import { TrainedModelPanel } from "./TrainedModelPanel";
import { AIInsightsPanel } from "./AIInsightsPanel";
import { ProviderHealthPanel } from "./ProviderHealthPanel";
import { formatINR, playSoundboxChime } from "../speech";
import { ModelsBoard } from "./ModelsBoard";
import { AgentsBoard } from "./AgentsBoard";
import { ObservabilityBoard } from "./ObservabilityBoard";
import { AnalyticsBoard } from "./AnalyticsBoard";
import { BusinessList, Overview, HowItHappened, ConsoleHeader } from "./OwnerDashboard";
import { OnDeviceModels } from "./OnDeviceModels";

interface Props {
  vendorId: string;
  health: any;
  summary: any;
  onRefresh: () => void;
  onSelectVendor?: (id: string) => void;
}

type Tab = "overview" | "how" | "agents" | "models" | "observability" | "analytics" | "hood";

export const OperatorConsole: React.FC<Props> = ({ vendorId, health, summary, onRefresh, onSelectVendor }) => {
  const [tab, setTab] = useState<Tab>("overview");
  const [traces, setTraces] = useState<any[]>([]);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [webhookAmt, setWebhookAmt] = useState("1150");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [showDetails, setShowDetails] = useState(false);

  const loadTraces = async () => {
    const data = await api.opsTraces(vendorId);
    setTraces(data);
    if (data.length > 0 && !selectedRunId) {
      setSelectedRunId(data[0].run.id);
    }
  };

  useEffect(() => {
    setSelectedRunId(null);
    loadTraces();
  }, [vendorId, health]);

  const aiEnabled = health?.ai_enabled ?? true;
  const budget = health?.budget;
  const activeTrace = traces.find((t) => t.run.id === selectedRunId) || traces[0];

  const handleToggleAI = async () => {
    setBusy(true);
    try {
      await api.toggleAI(!aiEnabled);
      setNotice(
        !aiEnabled
          ? "AI on."
          : "AI off: the vendor now sees a manual form.",
      );
      onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const handleProviderChange = async (llm: string) => {
    setBusy(true);
    try {
      await api.updateProvider(llm, health?.system_settings?.stt_provider || "gemini");
      setNotice(`Provider: ${llm}`);
      onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const handleResetDemo = async () => {
    setBusy(true);
    try {
      await api.resetDemo();
      setNotice("Demo reset.");
      onRefresh();
      loadTraces();
    } finally {
      setBusy(false);
    }
  };

  const handleSimulateWebhook = async () => {
    setBusy(true);
    try {
      const amt = Number(webhookAmt) || 1150;
      const res = await api.simulateWebhook(vendorId, amt, 29);
      playSoundboxChime(amt);
      setNotice(`Paytm payment ${formatINR(amt)} sent (${res.soundbox_event_id}).`);
      onRefresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="gap-3 pb-6 lg:grid lg:h-full lg:grid-cols-[272px_minmax(0,1fr)] lg:pb-0">
      {/* Left rail: businesses, uptime, controls, on-device models */}
      <aside className="mb-3 space-y-2.5 lg:mb-0 lg:min-h-0 lg:overflow-y-auto">
        <BusinessList
          vendorId={vendorId}
          onSelect={onSelectVendor}
          refreshKey={health}
          className="rounded-2xl bg-white p-2 ring-1 ring-slate-200"
        />
        <ProviderHealthPanel health={health} compact />
        <div className="grid grid-cols-3 gap-2">
          <button
            onClick={handleToggleAI}
            disabled={busy}
            title={aiEnabled ? "Turn AI off (vendor gets a manual form)" : "Turn AI on"}
            className={`rounded-xl p-2 text-left ring-1 ${aiEnabled ? "bg-emerald-50 ring-emerald-200" : "bg-red-50 ring-red-200"}`}
          >
            <span className="flex items-center gap-1 text-[11px] font-bold uppercase text-slate-500"><Power className="h-3 w-3" /> AI</span>
            <span className={`block text-sm font-extrabold ${aiEnabled ? "text-emerald-700" : "text-red-700"}`}>{aiEnabled ? "On" : "Off"}</span>
            <span className="block text-[11px] text-slate-500">tap to {aiEnabled ? "turn off" : "turn on"}</span>
          </button>
          <div className="rounded-xl bg-white p-2 ring-1 ring-slate-200" title={`₹${(budget?.total_spent_inr ?? 0).toFixed(4)} of ₹${budget?.budget_cap_inr ?? 10000} · ${budget?.total_closes ?? 0} closes`}>
            <span className="flex items-center gap-1 text-[11px] font-bold uppercase text-slate-500"><DollarSign className="h-3 w-3" /> Cost</span>
            <span className="block text-sm font-extrabold text-paytm-navy">₹{(budget?.avg_cost_per_close_inr ?? 0).toFixed(3)}</span>
            <span className="block text-[11px] text-slate-500">per close · {budget?.total_closes ?? 0}</span>
          </div>
          <button
            onClick={handleResetDemo}
            disabled={busy}
            className="rounded-xl bg-white p-2 text-left ring-1 ring-slate-200 hover:bg-slate-50"
          >
            <span className="flex items-center gap-1 text-[11px] font-bold uppercase text-slate-500"><RefreshCw className="h-3 w-3" /> Demo</span>
            <span className="block text-sm font-extrabold text-slate-800">Reset</span>
            <span className="block text-[11px] text-slate-500">fresh data</span>
          </button>
        </div>
        <OnDeviceModels refreshKey={health} />
      </aside>

      <div className="min-w-0 space-y-3 lg:flex lg:min-h-0 lg:flex-col lg:space-y-0 lg:gap-2.5">
        <ConsoleHeader
          summary={summary}
          trace={activeTrace}
          aiEnabled={aiEnabled}
          busy={busy}
          onToggleAI={handleToggleAI}
          onReset={handleResetDemo}
          showControls={false}
        />
        <div className="flex shrink-0 gap-6 overflow-x-auto border-b border-slate-200 text-sm">
          {([
            ["overview", "Overview"],
            ["how", "How it happened"],
            ["agents", "Agents"],
            ["models", "Models"],
            ["observability", "Observability"],
            ["analytics", "Analytics"],
            ["hood", "Under the hood"],
          ] as [Tab, string][]).map(([id, label]) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={`-mb-px shrink-0 border-b-2 pb-2 font-semibold ${
                tab === id ? "border-paytm-navy text-paytm-navy" : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {notice && (
          <div className="shrink-0 rounded-xl bg-paytm-light px-4 py-1.5 text-sm font-medium text-paytm-navy">{notice}</div>
        )}
        <div className={`lg:min-h-0 lg:flex-1 ${tab === "overview" ? "" : "lg:overflow-y-auto lg:pr-1"}`}>
        {tab === "overview" && <Overview summary={summary} trace={activeTrace} onOpenHow={() => setTab("how")} />}
        {tab === "how" && <HowItHappened trace={activeTrace} summary={summary} full />}
        {tab === "agents" && <AgentsBoard />}
        {tab === "models" && <ModelsBoard />}
        {tab === "observability" && <ObservabilityBoard />}
        {tab === "analytics" && <AnalyticsBoard />}
        {tab === "hood" && (
    <div className="space-y-4">

      {/* AI switch, cost per close and uptime are in the left rail */}
      <div className="grid gap-4 lg:grid-cols-5">
        {/* Providers and demo: one wide, short card */}
        <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 lg:col-span-3">
          <p className="text-xs font-extrabold uppercase text-slate-700">Providers and demo</p>
          <p className="mt-0.5 text-xs text-slate-500">Which model answers closes, a test Paytm payment, and a fresh demo.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {["gemini", "openrouter", "ollama", "fallback_local", "cached_replay"].map((p) => (
              <button
                key={p}
                onClick={() => handleProviderChange(p)}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                  health?.system_settings?.llm_provider === p
                    ? "bg-paytm-navy text-white"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                {p}
              </button>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
            <span className="text-xs font-semibold text-slate-600">Test payment ₹</span>
            <input
              type="number"
              value={webhookAmt}
              onChange={(e) => setWebhookAmt(e.target.value)}
              className="w-24 rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
            />
            <button
              onClick={handleSimulateWebhook}
              disabled={busy}
              className="flex items-center gap-1.5 rounded-lg bg-paytm-light px-3 py-1.5 text-xs font-bold text-paytm-navy"
            >
              <Volume2 className="h-3.5 w-3.5" /> Paytm payment
            </button>
            <button
              onClick={handleResetDemo}
              disabled={busy}
              className="ml-auto flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Reset demo
            </button>
          </div>
        </div>

        {/* Run List */}
        <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 lg:col-span-2">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-slate-800">
              <Activity className="h-4 w-4 text-paytm-navy" /> Runs
            </h3>
            <button onClick={loadTraces} className="text-xs font-bold text-paytm-navy underline">
              Refresh
            </button>
          </div>
          <div className="mt-2 grid max-h-[176px] gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
            {traces.map((t) => (
              <button
                key={t.run.id}
                onClick={() => setSelectedRunId(t.run.id)}
                className={`w-full rounded-xl border p-2.5 text-left text-xs transition ${
                  activeTrace?.run.id === t.run.id
                    ? "border-paytm-cyan bg-paytm-light"
                    : "border-slate-200 bg-slate-50 hover:bg-slate-100"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono font-bold text-paytm-navy">{t.run.trigger_type}</span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                      t.run.outcome === "done"
                        ? "bg-emerald-100 text-emerald-800"
                        : t.run.outcome === "blocked"
                          ? "bg-red-100 text-red-800"
                          : "bg-amber-100 text-amber-800"
                    }`}
                  >
                    {t.run.outcome}
                  </span>
                </div>
                <p className="mt-1 font-mono text-[10px] text-slate-500">
                  {t.run.id} · {t.steps.length} steps · ₹{Number(t.run.total_cost_inr || 0).toFixed(4)}
                </p>
              </button>
            ))}
          </div>
        </div>

      </div>

      <AIInsightsPanel />

      <TrainedModelPanel />

      {/* DECISION BRAIN PANEL (Live Typed Decision Policy Bar Chart) */}
      {summary?.decision && (
        <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-paytm-navy">
              <Cpu className="h-4 w-4 text-paytm-cyan" /> Card order
            </h3>
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
              <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-emerald-900">
                Source: {summary.decision.source} ({summary.decision.model_name})
              </span>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-mono text-slate-700">
                Latency: {summary.decision.latency_ms}ms
              </span>
              <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-amber-900">
                Urgency: {summary.decision.urgency_label.toUpperCase()} ({summary.decision.next_step_urgency})
              </span>
            </div>
          </div>

          <div className="mt-3 grid gap-4 md:grid-cols-2">
            {/* Bar chart of scores per card */}
            <div className="space-y-2">
              <p className="text-[11px] font-bold uppercase text-slate-500">Scores</p>
              {Object.entries(summary.decision.card_scores || {}).map(([card, score]: any) => {
                const isTop = card === summary.decision.emphasized_card;
                return (
                  <div key={card} className="flex items-center gap-2 text-xs">
                    <span className="w-24 font-mono font-bold uppercase text-slate-700">
                      {card} {isTop ? "★" : ""}
                    </span>
                    <div className="h-3.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={`h-full transition-all duration-500 ${isTop ? "bg-paytm-cyan" : "bg-paytm-navy/75"}`}
                        style={{ width: `${Math.round(Number(score) * 100)}%` }}
                      />
                    </div>
                    <span className="w-10 text-right font-mono font-bold text-slate-900">
                      {Number(score).toFixed(2)}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Inputs & Rationale Factors */}
            <div className="rounded-xl bg-slate-50 p-3 text-xs">
              <p className="text-[11px] font-bold uppercase text-slate-500">Why</p>
              <ul className="mt-2 space-y-1 text-[11px] text-slate-700">
                {(summary.decision.rationale_factors || []).map((f: any, idx: number) => (
                  <li key={idx}>
                    • <b>{f.feature}={String(f.value)}</b> → {f.effect} (+{f.weight_delta})
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* AGENT TRACE VIEWER (Append-Only Audit Trail) */}
      <div className="grid gap-4 lg:grid-cols-3">
        {/* Step-by-step AI vs Code Split Inspector */}
        <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 lg:col-span-3">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-slate-800">
              <Cpu className="h-4 w-4 text-paytm-navy" /> Steps
            </h3>
            <button
              onClick={() => setShowDetails((d) => !d)}
              className={`rounded-full px-3 py-1 text-xs font-bold ${showDetails ? "bg-paytm-navy text-white" : "bg-slate-100 text-slate-700"}`}
            >
              {showDetails ? "Hide details" : "Show details"}
            </button>
          </div>
          {!activeTrace ? (
            <p className="mt-4 text-xs text-slate-500">No close yet.</p>
          ) : (
            <div className="mt-3 grid gap-2.5 md:grid-cols-2">
              {activeTrace.steps.map((s: any) => {
                const isAI = s.stage === "extraction" || s.stage === "stt" || s.stage === "explanation_and_validation";
                return (
                  <div key={s.id} className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-paytm-navy text-[10px] font-bold text-white">
                          {s.seq}
                        </span>
                        <span className="font-bold uppercase text-slate-900">{s.stage}</span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            isAI ? "bg-purple-100 text-purple-800" : "bg-sky-100 text-sky-900"
                          }`}
                        >
                          {isAI ? "AI" : "Code"}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                            s.guard_decision === "allow"
                              ? "bg-emerald-100 text-emerald-800"
                              : s.guard_decision === "flag"
                                ? "bg-amber-100 text-amber-900"
                                : "bg-red-100 text-red-800"
                          }`}
                        >
                          {s.guard_decision === "allow" ? (
                            <ShieldCheck className="h-3 w-3" />
                          ) : (
                            <ShieldAlert className="h-3 w-3" />
                          )}
                          {s.guard_decision} · validator:{s.validator_result}
                        </span>
                        {s.cost_inr > 0 && (
                          <span className="font-mono text-[10px] text-slate-600">₹{Number(s.cost_inr).toFixed(5)}</span>
                        )}
                      </div>
                    </div>

                    {showDetails && <><p className="mt-1.5 font-mono text-[11px] text-slate-500">
                      tool={s.tool} · input_hash={s.input_hash}
                      {s.model ? ` · model=${s.model}` : ""}
                      {s.approved_by ? ` · approved_by=${s.approved_by}` : ""}
                    </p>

                    <details className="mt-2">
                      <summary className="cursor-pointer text-[11px] font-bold text-slate-500">Output</summary>
                      <pre className="mt-1 max-h-48 overflow-auto rounded-lg bg-slate-900 p-2.5 font-mono text-[11px] text-emerald-300">
                        {JSON.stringify(s.output, null, 2)}
                      </pre>
                    </details></>}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
        )}
        </div>
      </div>
    </div>
  );
};
