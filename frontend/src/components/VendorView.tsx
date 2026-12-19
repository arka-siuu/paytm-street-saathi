import React, { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  History,
  Mic,
  MicOff,
  Play,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Volume2,
  Wallet,
} from "lucide-react";
import { api } from "../api";
import { formatINR, isWebSpeechSupported, playSoundboxChime, speakText, startWebSpeech } from "../speech";

interface Props {
  vendorId: string;
  summary: any;
  clips: any[];
  onRefresh: () => void;
  onJumpToTab: (tab: string) => void;
}

const LANG_OPTIONS = [
  { code: "hi", label: "हिंदी" },
  { code: "kn", label: "ಕನ್ನಡ" },
  { code: "ta", label: "தமிழ்" },
  { code: "te", label: "తెలుగు" },
  { code: "en", label: "English" },
];

export const VendorView: React.FC<Props> = ({ vendorId, summary, clips, onRefresh, onJumpToTab }) => {
  const vendor = summary?.vendor;
  const aiEnabled: boolean = summary?.ai_enabled ?? true;
  const hasConsent: boolean = summary?.has_ledger_consent ?? false;
  const latestClose = summary?.latest_close;
  const settlement = summary?.today_settlement;

  const [lang, setLang] = useState<string>(vendor?.language || "hi");
  const [consentScript, setConsentScript] = useState<any>(null);
  const [recording, setRecording] = useState(false);
  const [audioRecording, setAudioRecording] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  // Fallback text & follow-up state
  const [textInput, setTextInput] = useState("");
  const [showFallbackPanel, setShowFallbackPanel] = useState(false);
  const [pendingTranscript, setPendingTranscript] = useState<string | null>(null);
  const [followupReply, setFollowupReply] = useState("");
  const [mismatchConfirmed, setMismatchConfirmed] = useState(false);

  // Manual AI-Off form state
  const [manCash, setManCash] = useState("");
  const [manPur, setManPur] = useState("");
  const [manDue, setManDue] = useState("");

  // Voice history state
  const [histQuery, setHistQuery] = useState("last Tuesday kitna kamaya");
  const [histResult, setHistResult] = useState<any>(null);
  const [showWhyFirst, setShowWhyFirst] = useState(false);

  const decision = summary?.decision;
  const decisionInputs = summary?.decision_inputs;

  const stopSpeechRef = useRef<(() => void) | null>(null);
  const mediaRecRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  useEffect(() => {
    if (vendor?.language) setLang(vendor.language);
    setMismatchConfirmed(false);
    setErrorMsg(null);
    setStatusBanner(null);
    setHistResult(null);
    setPendingTranscript(null);
  }, [vendorId, vendor?.language]);

  useEffect(() => {
    if (!hasConsent) {
      api.consentScript(lang).then(setConsentScript).catch(() => {});
    }
  }, [hasConsent, lang]);

  const handleGrantLedgerConsent = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      await api.grantConsent(vendorId, "ledger", "paytm_street_saathi", lang);
      setStatusBanner("Spoken consent recorded in audit trail! You can now record your daily close.");
      onRefresh();
    } catch (e: any) {
      setErrorMsg(e.message);
    } finally {
      setBusy(false);
    }
  };

  const runLiveClose = async (
    transcript: string,
    inputMode: string,
    followupAnswer?: string,
    cachedKey?: string | null,
  ) => {
    setBusy(true);
    setErrorMsg(null);
    setStatusBanner(null);
    try {
      const res = await api.submitVoiceClose(vendorId, {
        transcript,
        language: lang,
        input_mode: inputMode,
        followup_answer: followupAnswer || undefined,
        cached_scenario_key: cachedKey || undefined,
      });
      if (res.extraction?.needs_followup && !followupAnswer) {
        setPendingTranscript(transcript);
        speakText(res.followup_question || "", lang);
      } else {
        setPendingTranscript(null);
        setFollowupReply("");
        if (res.next_step?.explanation_text) {
          speakText(res.next_step.explanation_text, lang);
        }
      }
      if (res.extraction?.prompt_injection_detected) {
        setStatusBanner("Security Notice: Spoken adversarial instruction was detected, isolated as untrusted data, and ignored.");
      } else if (res.is_cached_replay) {
        setStatusBanner("Labelled Cached Replay used (provider fallback).");
      } else {
        setStatusBanner(
          `Close recorded in ${res.latency_ms}ms via ${res.provider_used} (Audio deleted & logged).`,
        );
      }
      onRefresh();
    } catch (e: any) {
      setErrorMsg(e.message || "Failed to process close");
    } finally {
      setBusy(false);
    }
  };

  // Toggle Browser Web Speech API live mic
  const handleToggleWebSpeech = () => {
    if (recording) {
      stopSpeechRef.current?.();
      setRecording(false);
      return;
    }
    setErrorMsg(null);
    if (!isWebSpeechSupported()) {
      setShowFallbackPanel(true);
      setErrorMsg("Browser Web Speech not available here — use Live Audio Upload, Pre-recorded Clips, or Text Mode below.");
      return;
    }
    setRecording(true);
    stopSpeechRef.current = startWebSpeech(
      lang,
      (text) => {
        setRecording(false);
        setTextInput(text);
        runLiveClose(text, "web_speech");
      },
      (err) => {
        setRecording(false);
        setShowFallbackPanel(true);
        setErrorMsg(`Mic error (${err}) — switched open fallback clips & text mode.`);
      },
      () => setRecording(false),
    );
  };

  // Live MediaRecorder -> sends raw audio to Gemini STT -> immediate deletion logged
  const handleToggleAudioUpload = async () => {
    if (audioRecording && mediaRecRef.current) {
      mediaRecRef.current.stop();
      setAudioRecording(false);
      return;
    }
    setErrorMsg(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      audioChunksRef.current = [];
      mr.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: mr.mimeType || "audio/webm" });
        const reader = new FileReader();
        reader.onloadend = async () => {
          const b64 = String(reader.result || "").split(",")[1] || "";
          setBusy(true);
          try {
            const res = await api.submitAudioClose(vendorId, {
              audio_base64: b64,
              mime_type: blob.type || "audio/webm",
              language: lang,
            });
            if (res.next_step?.explanation_text) speakText(res.next_step.explanation_text, lang);
            setStatusBanner(`Live audio transcribed via Gemini & immediately deleted (${res.latency_ms}ms).`);
            onRefresh();
          } catch (e: any) {
            setErrorMsg(e.message);
            setShowFallbackPanel(true);
          } finally {
            setBusy(false);
          }
        };
        reader.readAsDataURL(blob);
      };
      mediaRecRef.current = mr;
      mr.start();
      setAudioRecording(true);
    } catch {
      setShowFallbackPanel(true);
      setErrorMsg("Microphone permission unavailable — use Pre-recorded Clips or Text Mode below.");
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    try {
      await api.submitManualClose(vendorId, {
        cash_sales_inr: Number(manCash) || 0,
        purchases_total_inr: Number(manPur) || 0,
        pending_dues_inr: Number(manDue) || 0,
      });
      setStatusBanner("Manual form saved (AI is OFF — no voice extraction or coaching).");
      setManCash("");
      setManPur("");
      setManDue("");
      onRefresh();
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleHistoryQuery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!histQuery.trim()) return;
    try {
      const res = await api.queryHistory(vendorId, histQuery, lang);
      setHistResult(res);
      speakText(res.answer_text, lang);
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  const recon = latestClose?.reconciliation;
  const gap = latestClose?.gap;
  const nextStep = latestClose?.next_step;
  const vendorClips = clips.filter((c) => c.vendor_id === vendorId || c.id.startsWith("clip_ramesh"));

  return (
    <div className="mx-auto max-w-md space-y-4 pb-10">
      {/* Top Stall Header + Language Switch + Soundbox Cold-Open */}
      <div className="rounded-2xl bg-paytm-navy p-4 text-white shadow-lg">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-paytm-cyan">Paytm Street Saathi</p>
            <h2 className="text-lg font-bold">{vendor?.name || "Loading..."}</h2>
            <p className="text-xs text-blue-200">
              {vendor?.stall_type} · MID {vendor?.paytm_mid}
            </p>
          </div>
          <button
            onClick={() => playSoundboxChime(settlement?.amount_inr || 1150)}
            className="flex items-center gap-1.5 rounded-xl bg-paytm-cyan px-3 py-2 text-xs font-bold text-paytm-navy shadow hover:bg-sky-300 active:scale-95"
            title="Cold Open: Play Paytm Soundbox UPI announcement"
          >
            <Volume2 className="h-4 w-4" />
            Soundbox
          </button>
        </div>

        {/* Status Chips (AI mode, Reconciliation, Decision Policy) */}
        <div className="mt-2.5 flex flex-wrap gap-1.5 text-[10px] font-bold">
          <span className={`rounded-full px-2 py-0.5 ${aiEnabled ? "bg-emerald-500/20 text-emerald-200" : "bg-red-500/30 text-red-100"}`}>
            {aiEnabled ? `AI: ${latestClose?.provider_used || "live"}` : "AI: OFF"}
          </span>
          <span
            className={`rounded-full px-2 py-0.5 ${
              recon?.status === "mismatch_flagged"
                ? "bg-amber-400/25 text-amber-200"
                : "bg-sky-400/20 text-sky-100"
            }`}
          >
            {recon?.status === "mismatch_flagged" ? "Mismatch Flagged" : "Settlement Reconciled"}
          </span>
          <span className="rounded-full bg-white/15 px-2 py-0.5 text-blue-100">
            Policy: {decision?.source || "deterministic"}
          </span>
        </div>

        {/* Language Switch */}
        <div className="mt-3 flex flex-wrap gap-1.5">
          {LANG_OPTIONS.map((l) => (
            <button
              key={l.code}
              onClick={() => setLang(l.code)}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                lang === l.code
                  ? "bg-white text-paytm-navy shadow"
                  : "bg-blue-900/60 text-blue-100 hover:bg-blue-800"
              }`}
            >
              {l.label}
            </button>
          ))}
        </div>
      </div>

      {/* Status / Error banners */}
      {errorMsg && (
        <div className="flex items-start gap-2 rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}
      {statusBanner && (
        <div className="flex items-start gap-2 rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-900">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{statusBanner}</span>
        </div>
      )}

      {/* 1. SPOKEN CONSENT GATE (Non-negotiable #4) */}
      {!hasConsent && (
        <div className="rounded-2xl border-2 border-amber-400 bg-amber-50 p-5 shadow-md">
          <div className="flex items-center gap-2 text-amber-900">
            <ShieldCheck className="h-6 w-6 text-amber-600" />
            <h3 className="text-base font-bold">Spoken Consent Required (DPDP)</h3>
          </div>
          <p className="mt-2 rounded-xl bg-white p-3 text-sm leading-relaxed text-slate-800 shadow-inner">
            {consentScript?.script_text || "Loading consent script in vendor's language..."}
          </p>
          <p className="mt-2 text-xs text-amber-800">
            Script {consentScript?.script_version} · Audio deleted immediately after transcription · Zero partner sharing without separate offer consent.
          </p>
          <div className="mt-4 flex gap-2">
            <button
              onClick={() => speakText(consentScript?.script_text || "", lang)}
              className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-amber-400 bg-white py-3 text-sm font-bold text-amber-900"
            >
              <Volume2 className="h-4 w-4" /> Play Aloud
            </button>
            <button
              onClick={handleGrantLedgerConsent}
              disabled={busy}
              className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3 text-sm font-bold text-white shadow hover:bg-emerald-700"
            >
              <CheckCircle2 className="h-4 w-4" /> I Agree / Haan
            </button>
          </div>
        </div>
      )}

      {/* 2. AI-OFF DEGRADED SCREEN (Judge Wow #4 Proof!) */}
      {hasConsent && !aiEnabled && (
        <div className="rounded-2xl border-2 border-red-400 bg-white p-5 shadow-md">
          <div className="flex items-center gap-2 text-red-700">
            <ShieldAlert className="h-6 w-6" />
            <h3 className="text-base font-extrabold">AI IS OFF — Product Degraded to Empty Form</h3>
          </div>
          <p className="mt-1 text-xs text-slate-600">
            Without AI, code-mixed speech cannot be understood or structured. A vendor who does not type is stuck with a blank manual form.
          </p>
          <form onSubmit={handleManualSubmit} className="mt-4 space-y-3">
            <div>
              <label className="block text-xs font-bold text-slate-700">Cash Sales (₹)</label>
              <input
                type="number"
                value={manCash}
                onChange={(e) => setManCash(e.target.value)}
                placeholder="Type cash sales..."
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700">Today's Purchases (₹)</label>
              <input
                type="number"
                value={manPur}
                onChange={(e) => setManPur(e.target.value)}
                placeholder="Type total purchases..."
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700">Supplier Dues (₹)</label>
              <input
                type="number"
                value={manDue}
                onChange={(e) => setManDue(e.target.value)}
                placeholder="Type dues..."
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base"
                required
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-slate-800 py-3 text-sm font-bold text-white"
            >
              Save Manual Entry (No AI Coaching)
            </button>
          </form>
        </div>
      )}

      {/* 3. BIG THUMB-FRIENDLY VOICE RECORD BUTTON (AI ON + Consented) */}
      {hasConsent && aiEnabled && (
        <div className="rounded-2xl bg-white p-5 text-center shadow-md ring-1 ring-slate-200">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            30-Second Daily Close · Speak in Your Own Words
          </p>
          <div className="mt-4 flex flex-col items-center gap-3">
            <button
              onClick={handleToggleWebSpeech}
              disabled={busy || audioRecording}
              className={`flex h-28 w-28 flex-col items-center justify-center rounded-full text-white shadow-xl transition active:scale-95 ${
                recording
                  ? "animate-pulse bg-red-600 ring-8 ring-red-200"
                  : "bg-gradient-to-br from-paytm-cyan to-paytm-navy hover:brightness-110"
              }`}
            >
              {recording ? <MicOff className="h-10 w-10" /> : <Mic className="h-10 w-10" />}
              <span className="mt-1 text-xs font-bold">{recording ? "Listening..." : busy ? "Working..." : "SPEAK"}</span>
            </button>

            {(recording || audioRecording) && (
              <div className="flex h-6 items-end justify-center gap-1" aria-label="Live voice waveform">
                {[12, 22, 16, 26, 18, 24, 14, 20, 15].map((h, idx) => (
                  <span
                    key={idx}
                    className="w-1 rounded-full bg-paytm-cyan animate-bounce"
                    style={{ height: `${h}px`, animationDelay: `${idx * 70}ms` }}
                  />
                ))}
              </div>
            )}

            <div className="flex flex-wrap justify-center gap-2">
              <button
                onClick={handleToggleAudioUpload}
                disabled={busy || recording}
                className={`rounded-full px-3 py-1.5 text-xs font-semibold border ${
                  audioRecording
                    ? "border-red-500 bg-red-50 text-red-700"
                    : "border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100"
                }`}
              >
                {audioRecording ? "⏹ Stop & Transcribe (Gemini Audio)" : "🎙 Record Audio (Gemini STT)"}
              </button>
              <button
                onClick={() => setShowFallbackPanel((v) => !v)}
                className="rounded-full border border-paytm-cyan bg-paytm-light px-3 py-1.5 text-xs font-semibold text-paytm-navy"
              >
                {showFallbackPanel ? "Hide Demo Clips / Text" : "Demo Clips & Text Mode"}
              </button>
            </div>
          </div>

          {/* Demo Resilience Drawer: Pre-recorded clips + Manual text through SAME live pipeline */}
          {showFallbackPanel && (
            <div className="mt-4 space-y-3 rounded-xl bg-slate-50 p-3 text-left ring-1 ring-slate-200">
              <div>
                <p className="text-xs font-bold text-slate-700">Pre-recorded Demo Clips (Runs Through Live Pipeline)</p>
                <div className="mt-1.5 space-y-1.5">
                  {vendorClips.map((c) => (
                    <button
                      key={c.id}
                      disabled={busy}
                      onClick={() => runLiveClose(c.transcript, "clip_fallback", undefined, c.cached_scenario_key)}
                      className="flex w-full items-center justify-between rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-left text-xs hover:border-paytm-cyan"
                    >
                      <span className="font-medium text-slate-800">{c.label}</span>
                      <Play className="h-3.5 w-3.5 shrink-0 text-paytm-navy" />
                    </button>
                  ))}
                </div>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (textInput.trim()) runLiveClose(textInput.trim(), "text_fallback");
                }}
                className="space-y-2 border-t border-slate-200 pt-2"
              >
                <label className="block text-xs font-bold text-slate-700">Text Fallback (Same Live Extraction)</label>
                <textarea
                  rows={2}
                  value={textInput}
                  onChange={(e) => setTextInput(e.target.value)}
                  placeholder="Type or speak any fresh close in Hindi/Kannada/Tamil/Telugu/English..."
                  className="w-full rounded-lg border border-slate-300 bg-white p-2 text-xs"
                />
                <button
                  type="submit"
                  disabled={busy || !textInput.trim()}
                  className="w-full rounded-lg bg-paytm-navy py-2 text-xs font-bold text-white disabled:opacity-50"
                >
                  Run Live Pipeline
                </button>
              </form>
            </div>
          )}
        </div>
      )}

      {/* SINGLE FOLLOW-UP QUESTION (Max 1 per close) */}
      {pendingTranscript && latestClose?.followup_question && (
        <div className="rounded-2xl border-2 border-sky-400 bg-sky-50 p-4 shadow">
          <p className="text-xs font-bold uppercase text-sky-800">1 Quick Follow-up Question</p>
          <p className="mt-1 text-base font-bold text-slate-900">{latestClose.followup_question}</p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (followupReply.trim()) runLiveClose(pendingTranscript, "followup_reply", followupReply.trim());
            }}
            className="mt-3 flex gap-2"
          >
            <input
              type="text"
              value={followupReply}
              onChange={(e) => setFollowupReply(e.target.value)}
              placeholder="e.g. 1600 cash aaya"
              className="flex-1 rounded-xl border border-sky-300 bg-white px-3 py-2 text-sm"
            />
            <button type="submit" disabled={busy} className="rounded-xl bg-paytm-navy px-4 py-2 text-sm font-bold text-white">
              Answer
            </button>
          </form>
        </div>
      )}

      {/* RECONCILIATION MISMATCH FLAG (Non-negotiable #8 — Keep BOTH figures, Settlement authoritative) */}
      {recon?.status === "mismatch_flagged" && (
        <div className="rounded-2xl border-2 border-amber-500 bg-amber-50 p-4 shadow">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
            <div className="flex-1">
              <p className="text-xs font-extrabold uppercase text-amber-900">
                Settlement Mismatch Flagged · Read-Only Paytm Feed Authoritative
              </p>
              <p className="mt-1 text-sm text-amber-950">{recon.flag_message}</p>
              <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-lg bg-white p-2 ring-1 ring-amber-300">
                  <span className="block text-slate-500">Paytm Settlement (Kept)</span>
                  <span className="text-base font-extrabold text-paytm-navy">{formatINR(recon.settlement_digital_inr)}</span>
                </div>
                <div className="rounded-lg bg-white p-2 ring-1 ring-amber-200">
                  <span className="block text-slate-500">Spoken Claim (Logged)</span>
                  <span className="text-base font-bold text-amber-700">{formatINR(recon.claimed_digital_inr)}</span>
                </div>
              </div>
              {!mismatchConfirmed ? (
                <button
                  onClick={() => setMismatchConfirmed(true)}
                  className="mt-3 w-full rounded-xl bg-amber-600 py-2 text-xs font-bold text-white hover:bg-amber-700"
                >
                  Confirm Paytm Settlement ({formatINR(recon.settlement_digital_inr)})
                </button>
              ) : (
                <p className="mt-2 text-xs font-bold text-emerald-700">✓ Confirmed by vendor. Both figures preserved in ledger.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 4 LARGE SUNLIGHT-READABLE LEDGER TILES (Dynamically Reordered by Typed Decision Layer) */}
      <div className="space-y-2">
        <div className="flex items-center justify-between px-1 text-[11px]">
          <span className="font-bold text-slate-600">
            Smart Card Order ({decision?.source || "deterministic"} · {decision?.latency_ms ?? 0}ms)
          </span>
          <button
            onClick={() => setShowWhyFirst((v) => !v)}
            className="font-bold text-paytm-navy underline hover:text-paytm-cyan"
          >
            {showWhyFirst ? "Hide scores" : "Why is this card first?"}
          </button>
        </div>

        {showWhyFirst && decision && (
          <div className="rounded-xl border border-paytm-cyan/40 bg-paytm-light/60 p-3 text-xs text-slate-800">
            <div className="flex items-center justify-between font-bold text-paytm-navy">
              <span>Typed Policy Scores ({decision.source})</span>
              <span>Urgency: {decision.urgency_label.toUpperCase()} ({decision.next_step_urgency})</span>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-1.5 font-mono text-[11px]">
              {Object.entries(decision.card_scores || {}).map(([k, v]: any) => (
                <div key={k} className="flex items-center justify-between rounded bg-white px-2 py-1">
                  <span className="uppercase">{k}</span>
                  <b>{Number(v).toFixed(2)}</b>
                </div>
              ))}
            </div>
            {decision.rationale_factors?.length > 0 && (
              <ul className="mt-2 space-y-1 text-[11px] text-slate-700">
                {decision.rationale_factors.map((f: any, idx: number) => (
                  <li key={idx}>
                    • <b>{f.feature}={String(f.value)}</b>: {f.effect} (+{f.weight_delta})
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          {(decision?.card_order || ["sales", "purchases", "dues", "gap"]).map((cardKey: string, idx: number) => {
            const isTop = idx === 0 && (decision?.card_scores?.[cardKey] || 0) >= 0.5;
            const highlightClass = isTop
              ? "ring-2 ring-paytm-cyan shadow-md transition-all duration-300"
              : "ring-1 ring-slate-200 shadow-sm transition-all duration-300";

            if (cardKey === "sales") {
              return (
                <div key="sales" className={`rounded-2xl bg-white p-4 ${highlightClass}`}>
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold text-slate-500">SALES TODAY</p>
                    {isTop && <span className="rounded bg-paytm-light px-1.5 py-0.5 text-[9px] font-extrabold text-paytm-navy">TOP</span>}
                  </div>
                  <p className="mt-1 text-2xl font-extrabold text-paytm-navy">
                    {formatINR(summary?.today_ledger?.total_sales_inr)}
                  </p>
                  <p className="mt-1 text-xs text-slate-600">
                    Cash {formatINR(summary?.today_ledger?.cash_sales_inr)} · UPI {formatINR(summary?.today_ledger?.digital_sales_inr)}
                  </p>
                </div>
              );
            }

            if (cardKey === "purchases") {
              return (
                <div key="purchases" className={`rounded-2xl bg-white p-4 ${highlightClass}`}>
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold text-slate-500">PURCHASES</p>
                    {isTop && <span className="rounded bg-paytm-light px-1.5 py-0.5 text-[9px] font-extrabold text-paytm-navy">TOP</span>}
                  </div>
                  <p className="mt-1 text-2xl font-extrabold text-slate-900">
                    {formatINR(summary?.today_ledger?.purchases_inr)}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {latestClose?.extraction?.purchases?.map((p: any) => p.item).join(", ") || "Today's stock"}
                  </p>
                </div>
              );
            }

            if (cardKey === "dues") {
              return (
                <div key="dues" className={`rounded-2xl bg-white p-4 ${highlightClass}`}>
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold text-slate-500">SUPPLIER DUES</p>
                    {isTop && <span className="rounded bg-orange-100 px-1.5 py-0.5 text-[9px] font-extrabold text-orange-800">URGENT</span>}
                  </div>
                  <p className="mt-1 text-2xl font-extrabold text-orange-600">
                    {formatINR(summary?.today_ledger?.dues_inr)}
                  </p>
                  {(summary?.today_ledger?.dues_inr || 0) > 0 && (
                    <button
                      onClick={() => onJumpToTab("payments")}
                      className="mt-1 text-xs font-bold text-paytm-navy underline"
                    >
                      Propose Payment →
                    </button>
                  )}
                </div>
              );
            }

            // "gap" card with visual Cash-Gap Meter
            const totalNeed = Math.max(1, (gap?.tomorrow_restock_estimate_inr || 1000) + (gap?.pending_dues_inr || 0));
            const cashCovPct = Math.min(100, Math.round(((gap?.cash_in_hand_inr || 0) / totalNeed) * 100));
            return (
              <div
                key="gap"
                className={`rounded-2xl p-4 ${
                  (gap?.cash_gap_inr || 0) > 0
                    ? `bg-rose-50 ${isTop ? "ring-2 ring-rose-500 shadow-md" : "ring-1 ring-rose-300"}`
                    : `bg-emerald-50 ${isTop ? "ring-2 ring-emerald-500 shadow-md" : "ring-1 ring-emerald-300"}`
                }`}
              >
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-slate-600">TOMORROW'S GAP</p>
                  {isTop && <span className="rounded bg-rose-600 px-1.5 py-0.5 text-[9px] font-extrabold text-white">PRIORITY</span>}
                </div>
                <p
                  className={`mt-1 text-2xl font-extrabold ${
                    (gap?.cash_gap_inr || 0) > 0 ? "text-rose-700" : "text-emerald-700"
                  }`}
                >
                  {(gap?.cash_gap_inr || 0) > 0 ? formatINR(gap.cash_gap_inr) : "₹0 Safe"}
                </p>
                {/* Cash-Gap Coverage Meter */}
                <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white/80 ring-1 ring-slate-200">
                  <div
                    className={`h-full transition-all duration-500 ${cashCovPct < 100 ? "bg-rose-500" : "bg-emerald-500"}`}
                    style={{ width: `${cashCovPct}%` }}
                  />
                </div>
                <p className="mt-1 text-[10px] text-slate-600">
                  Cash covers {cashCovPct}% of {formatINR(totalNeed)} need
                </p>
              </div>
            );
          })}
        </div>
      </div>

      {/* EXACTLY ONE EXPLAINED NEXT STEP + VOICE READBACK */}
      {nextStep && (
        <div className="rounded-2xl bg-gradient-to-br from-paytm-navy to-blue-900 p-5 text-white shadow-lg">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-paytm-cyan">
              <Sparkles className="h-4 w-4" /> One Next Step
            </span>
            <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-200 ring-1 ring-emerald-400/40">
              Number Validator: {nextStep.number_validator_passed ? "PASS (0 hallucinated)" : "FALLBACK"}
            </span>
          </div>

          <p className="mt-2.5 text-base font-medium leading-relaxed">{nextStep.explanation_text}</p>

          <div className="mt-4 flex gap-2">
            <button
              onClick={() => speakText(nextStep.explanation_text, lang)}
              className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-paytm-cyan py-3 text-sm font-extrabold text-paytm-navy shadow hover:bg-sky-300 active:scale-95"
            >
              <Volume2 className="h-5 w-5" /> Voice Readback
            </button>
            <button
              onClick={() => onJumpToTab("arena")}
              className="flex items-center justify-center gap-1.5 rounded-xl bg-emerald-400 px-4 py-3 text-sm font-extrabold text-slate-950 shadow hover:bg-emerald-300 active:scale-95"
            >
              <Sparkles className="h-4 w-4" /> Test My Plan
            </button>
          </div>

          {/* Mock Partner Offer card (strictly labelled mock & partner-decided) */}
          {nextStep.show_mock_partner_offer && (
            <div className="mt-3 rounded-xl bg-white/10 p-3 text-xs backdrop-blur">
              <div className="flex items-center justify-between">
                <span className="font-bold text-amber-300">Mock Partner Offer — Partner Decides</span>
                <button
                  onClick={() => onJumpToTab("consent")}
                  className="rounded-lg bg-white px-2.5 py-1 font-bold text-paytm-navy"
                >
                  Review Consent →
                </button>
              </div>
              <p className="mt-1 text-blue-100">
                Indicative restock line from Kiran NBFC (Mock). Not an approval or eligibility claim; partner independently assesses and issues Key Fact Statement.
              </p>
            </div>
          )}
        </div>
      )}

      {/* Proactive Triggers (e.g., Lakshmi Kannada bajji intent, Selvi missed close / sales dip) */}
      {summary?.proactive_triggers?.length > 0 && (
        <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
          <p className="text-xs font-bold uppercase text-slate-500">Active Triggers (Deterministic Rules)</p>
          <div className="mt-2 space-y-2">
            {summary.proactive_triggers.map((t: any, idx: number) => (
              <div key={idx} className="rounded-xl bg-slate-50 p-2.5 text-xs">
                <span className="rounded bg-paytm-light px-1.5 py-0.5 font-mono text-[10px] font-bold text-paytm-navy">
                  {t.rule_id}
                </span>
                <p className="mt-1 text-slate-800">{t.message}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* P1: HISTORY BY VOICE */}
      <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
        <div className="flex items-center gap-1.5 text-xs font-bold uppercase text-slate-600">
          <History className="h-4 w-4 text-paytm-navy" /> Ask History by Voice (Deterministic SQL)
        </div>
        <form onSubmit={handleHistoryQuery} className="mt-2 flex gap-2">
          <input
            type="text"
            value={histQuery}
            onChange={(e) => setHistQuery(e.target.value)}
            placeholder="e.g. last Tuesday kitna kamaya"
            className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs"
          />
          <button type="submit" className="rounded-xl bg-paytm-navy px-3 py-2 text-xs font-bold text-white">
            Ask
          </button>
        </form>
        {histResult && (
          <div className="mt-2.5 rounded-xl bg-paytm-light p-3 text-xs text-paytm-navy">
            <p className="font-bold">{histResult.answer_text}</p>
            <p className="mt-1 text-[11px] text-slate-600">
              Query window: {histResult.window_label} · Source: {histResult.computed_by}
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
