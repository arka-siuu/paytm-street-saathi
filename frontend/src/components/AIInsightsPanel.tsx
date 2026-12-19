import { useEffect, useState } from "react";
import { Sparkles, Mic, Volume2, BrainCircuit, RefreshCw, Play } from "lucide-react";
import { api } from "../api";

const SAMPLE_HI = "आज आपका 577 रुपये का कैश गैप है। कल के स्टॉक के लिए पैसे अलग रखें।";

function fmtParams(n?: number | null) {
  if (!n) return "—";
  return n >= 1e6 ? `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 2)}M` : `${(n / 1e3).toFixed(0)}K`;
}

/** On-device model observability: STT, TTS and our trained decision model, with live up/down,
 *  the training data they learn from, and the opt-in learning loop. */
export function AIInsightsPanel({ health, onRefresh }: { health: any; onRefresh: () => void }) {
  const [data, setData] = useState<any>(null);
  const [replay, setReplay] = useState<any>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [ttsInfo, setTtsInfo] = useState<string | null>(null);

  const load = () => api.insights().then(setData).catch(() => undefined);
  useEffect(() => {
    load();
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, []);

  if (!data) return null;
  const loop = data.learning;
  const sttProvider = health?.system_settings?.stt_provider;
  const icons = [Mic, Volume2, BrainCircuit];

  const playSample = async () => {
    setBusy("tts");
    try {
      const r = await api.tts(SAMPLE_HI);
      await new Audio(`data:${r.mime_type};base64,${r.audio_base64}`).play();
      setTtsInfo(`${r.audio_s}s of speech made in ${r.latency_ms} ms (${r.real_time_factor}× real time)`);
      load();
    } finally {
      setBusy(null);
    }
  };
  const toggleLocalStt = async () => {
    setBusy("stt");
    try {
      const next = sttProvider === "local_whisper" ? "gemini" : "local_whisper";
      await api.updateProvider(health?.system_settings?.llm_provider || "gemini", next);
      onRefresh();
    } finally {
      setBusy(null);
    }
  };
  const toggleLoop = async () => {
    setBusy("loop");
    try {
      await api.setLearningLoop(!loop.enabled);
      await load();
    } finally {
      setBusy(null);
    }
  };
  const runReplay = async () => {
    setBusy("replay");
    try {
      setReplay(await api.learningReplay());
      load();
    } finally {
      setBusy(null);
    }
  };

  const maxCloses = Math.max(1, ...loop.by_day.map((d: any) => d.closes));

  return (
    <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
      <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-paytm-navy">
        <Sparkles className="h-4 w-4 text-paytm-cyan" /> AI Insights — On-Device Models
      </h3>
      <p className="mt-0.5 text-[11px] text-slate-500">
        All three run on this laptop's CPU (4 threads each), with no network and no per-call cost. Status turns red if the last
        call failed.
      </p>

      {/* Model cards */}
      <div className="mt-3 grid gap-3 md:grid-cols-3">
        {data.models.map((m: any, i: number) => {
          const Icon = icons[i] || Sparkles;
          const st = m.stats || {};
          const recent: any[] = st.recent || [];
          const up = m.installed && (recent.length === 0 || recent[recent.length - 1].ok);
          return (
            <div key={m.model} className="rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200">
              <div className="flex items-center justify-between">
                <p className="flex items-center gap-1 text-[11px] font-extrabold uppercase text-slate-600">
                  <Icon className="h-3.5 w-3.5" /> {m.role}
                </p>
                <span className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${up ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800"}`}>
                  <span className={`h-1.5 w-1.5 rounded-full ${up ? "bg-emerald-500" : "bg-rose-500"}`} /> {up ? "UP" : "DOWN"}
                </span>
              </div>
              <p className="mt-1 text-sm font-extrabold text-paytm-navy">{m.model}</p>
              <p className="text-[10px] text-slate-500">{m.engine}</p>
              <div className="mt-2 grid grid-cols-3 gap-1 text-center">
                <div className="rounded bg-white p-1">
                  <p className="text-[9px] uppercase text-slate-500">Params</p>
                  <p className="text-xs font-extrabold">{fmtParams(m.parameters)}</p>
                </div>
                <div className="rounded bg-white p-1">
                  <p className="text-[9px] uppercase text-slate-500">Size</p>
                  <p className="text-xs font-extrabold">{m.size_mb} MB</p>
                </div>
                <div className="rounded bg-white p-1">
                  <p className="text-[9px] uppercase text-slate-500">p50</p>
                  <p className="text-xs font-extrabold">{st.p50_latency_ms ?? "—"} ms</p>
                </div>
              </div>
              <p className="mt-1.5 text-[10px] text-slate-500">
                {st.calls != null ? `${st.calls} calls · ${st.success_rate_pct ?? "—"}% ok` : "Inference time measured at training"}
              </p>
              {recent.length > 0 && (
                <div className="mt-1 flex gap-0.5">
                  {recent.slice(-24).map((c: any, k: number) => (
                    <span key={k} title={`${c.latency_ms} ms`} className={`h-3 w-1.5 rounded-sm ${c.ok ? "bg-emerald-400" : "bg-rose-400"}`} />
                  ))}
                </div>
              )}
              {i === 0 && (
                <button disabled={busy !== null} onClick={toggleLocalStt} className="mt-2 w-full rounded-lg bg-paytm-navy px-2 py-1 text-[11px] font-bold text-white disabled:opacity-50">
                  {sttProvider === "local_whisper" ? "In use for voice closes · switch to Gemini" : "Use for voice closes"}
                </button>
              )}
              {i === 1 && (
                <>
                  <button disabled={busy !== null} onClick={playSample} className="mt-2 flex w-full items-center justify-center gap-1 rounded-lg bg-paytm-navy px-2 py-1 text-[11px] font-bold text-white disabled:opacity-50">
                    <Play className="h-3 w-3" /> {busy === "tts" ? "Speaking…" : "Play Hindi readback"}
                  </button>
                  {ttsInfo && <p className="mt-1 text-[10px] text-slate-500">{ttsInfo}</p>}
                </>
              )}
              {i === 2 && (
                <p className="mt-2 text-[10px] text-slate-500">
                  Trained here on {data.training.train_examples?.toLocaleString()} evenings · top-card accuracy{" "}
                  {data.training.test_agreement_pct?.top_card}%
                </p>
              )}
            </div>
          );
        })}
      </div>

      {/* Training data preview */}
      <div className="mt-4">
        <p className="text-[11px] font-bold uppercase text-slate-500">Training data sample: simulated vendor evenings and their labels</p>
        <div className="mt-1 overflow-x-auto">
          <table className="w-full text-[11px]">
            <thead>
              <tr className="bg-paytm-navy text-left text-white">
                {["Cash gap", "Dues", "Cash in hand", "Mismatch", "Due soon", "Shocks", "→ Top card", "→ Restock?", "→ Due alert?"].map((h) => (
                  <th key={h} className="px-2 py-1 font-bold">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.training_preview.map((r: any, k: number) => (
                <tr key={k} className={k % 2 ? "bg-slate-50" : ""}>
                  <td className="px-2 py-1 font-mono">₹{r.cash_gap_inr}</td>
                  <td className="px-2 py-1 font-mono">₹{r.pending_dues_inr}</td>
                  <td className="px-2 py-1 font-mono">₹{r.cash_in_hand_inr}</td>
                  <td className="px-2 py-1">{r.mismatch ? "yes" : "no"}</td>
                  <td className="px-2 py-1">{r.due_soon ? "yes" : "no"}</td>
                  <td className="px-2 py-1">{r.shocks.join(", ") || "—"}</td>
                  <td className="px-2 py-1 font-bold text-paytm-navy">{r.label_top_card}</td>
                  <td className="px-2 py-1">{r.label_restock ? "yes" : "no"}</td>
                  <td className="px-2 py-1">{r.label_due ? "yes" : "no"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Learning loop */}
      <div className="mt-4 rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-extrabold text-paytm-navy">Learning loop: every close teaches the speech model</p>
            <p className="text-[10px] text-slate-500">
              Item and supplier words from confirmed closes (never amounts, never names) become a hint for on-device Whisper.
            </p>
          </div>
          <button
            disabled={busy !== null}
            onClick={toggleLoop}
            className={`relative h-6 w-11 rounded-full transition ${loop.enabled ? "bg-emerald-500" : "bg-slate-300"}`}
            aria-label="Toggle learning loop"
          >
            <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition ${loop.enabled ? "left-5" : "left-0.5"}`} />
          </button>
        </div>

        <div className="mt-2 grid grid-cols-3 gap-2 text-center">
          {[
            ["Closes learned from", loop.closes_learned],
            ["Vendor corrections", loop.vendor_corrections],
            ["Words learned", loop.vocab_size],
          ].map(([k, v]) => (
            <div key={k as string} className="rounded-lg bg-white p-2">
              <p className="text-[9px] font-bold uppercase text-slate-500">{k}</p>
              <p className="text-lg font-extrabold text-paytm-navy">{v}</p>
            </div>
          ))}
        </div>

        {loop.top_terms.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1">
            {loop.top_terms.map((t: any) => (
              <span key={t.term} className="rounded-full bg-paytm-cyan/15 px-2 py-0.5 text-[11px] font-bold text-paytm-navy">
                {t.term} ×{t.count}
              </span>
            ))}
          </div>
        )}

        {loop.by_day.length > 0 && (
          <div className="mt-2">
            <p className="text-[10px] font-bold uppercase text-slate-500">Closes per day (bar) · correction rate</p>
            <div className="mt-1 flex items-end gap-1.5">
              {loop.by_day.map((d: any) => (
                <div key={d.day} className="flex flex-col items-center">
                  <div className="w-6 rounded-t bg-paytm-cyan" style={{ height: `${8 + (d.closes / maxCloses) * 40}px` }} title={`${d.closes} closes`} />
                  <span className="text-[9px] text-slate-500">{d.day.slice(5)}</span>
                  <span className="text-[9px] font-bold text-slate-700">{d.correction_rate_pct ?? "—"}%</span>
                </div>
              ))}
            </div>
          </div>
        )}

        <p className="mt-2 text-[10px] text-slate-500">
          Current hint: <span className="font-mono text-slate-700">{loop.current_hint}</span>
        </p>

        <button
          disabled={busy !== null}
          onClick={runReplay}
          className="mt-2 flex items-center gap-1 rounded-lg bg-paytm-navy px-3 py-1.5 text-[11px] font-bold text-white disabled:opacity-50"
        >
          <RefreshCw className={`h-3 w-3 ${busy === "replay" ? "animate-spin" : ""}`} /> Replay test: base vs learned vocabulary
        </button>
        {replay && (
          <div className="mt-2 space-y-1.5">
            <p className="text-[10px] text-slate-500">
              Piper speaks a held-out close; Whisper transcribes it twice. Reference: <span className="font-mono">{replay.reference}</span>
            </p>
            {replay.runs.map((r: any) => (
              <div key={r.label} className="rounded-lg bg-white p-2 text-[11px]">
                <p className="font-bold text-paytm-navy">
                  {r.label}: {r.keywords_found.length}/{r.keywords_total} words · {r.amounts_correct}/{r.amounts_total} amounts ·{" "}
                  {r.latency_ms ?? "—"} ms
                </p>
                <p className="font-mono text-slate-700">{r.transcript || r.error}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
