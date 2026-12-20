/** Compact rail card: the models that run on this machine (decision model, speech benchmarks). */
import React, { useEffect, useState } from "react";
import { BrainCircuit } from "lucide-react";
import { api } from "../api";

export const OnDeviceModels: React.FC<{ refreshKey?: unknown }> = ({ refreshKey }) => {
  const [card, setCard] = useState<any>(null);
  const [stats, setStats] = useState<any>(null);
  useEffect(() => {
    api.modelCard().then(setCard).catch(() => undefined);
    api.providerStats().then(setStats).catch(() => undefined);
  }, [refreshKey]);
  const m = card?.decision_model;
  const p = stats?.providers || {};
  const rows: { name: string; what: string; ok: boolean; detail: string }[] = [];
  if (m) {
    rows.push({
      name: m.model,
      what: "Orders the cards",
      ok: card.decision_mode === "local_model",
      detail: `${(m.parameters / 1e6).toFixed(2)}M · ${m.inference_ms_per_close_cpu} ms · ${m.test_agreement_pct?.top_card ?? "—"}% top card`,
    });
  }
  const speech: [string, string, string][] = [
    ["local_stt", "Whisper base", "Speech-to-text benchmark"],
    ["local_tts", "Piper Hindi", "Text-to-speech benchmark"],
  ];
  for (const [key, name, what] of speech) {
    const s = p[key];
    if (!s) continue;
    rows.push({
      name,
      what,
      ok: !!s.configured,
      detail: !s.configured ? "not installed" : s.calls ? `${s.calls} runs · p50 ${s.p50_latency_ms ?? "—"} ms` : "ready",
    });
  }

  return (
    <div className="rounded-2xl bg-white p-3 ring-1 ring-slate-200">
      <p className="flex items-center gap-1.5 text-[12px] font-extrabold uppercase text-slate-700">
        <BrainCircuit className="h-3.5 w-3.5 text-paytm-cyan" /> On-device models
      </p>
      <div className="mt-1.5 space-y-1.5">
        {rows.map((r) => (
          <div key={r.name} className="text-[12px]">
            <div className="flex items-center gap-1.5">
              <span className={`h-2 w-2 shrink-0 rounded-full ${r.ok ? "bg-emerald-500" : "bg-slate-300"}`} />
              <span className="truncate font-semibold text-slate-800">{r.name}</span>
            </div>
            <p className="pl-3.5 text-[11px] text-slate-500">
              {r.what} · {r.detail}
            </p>
          </div>
        ))}
        {!rows.length && <p className="text-[12px] text-slate-400">Loading…</p>}
      </div>
    </div>
  );
};
