import React, { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  ChevronRight,
  History,
  Home,
  Keyboard,
  Mic,
  Play,
  Settings,
  ShoppingBasket,
  Square,
  TrendingDown,
  Volume2,
  Wallet,
  HandCoins,
  ShieldCheck,
} from "lucide-react";
import { api } from "../api";
import { formatINR, playSoundboxChime, prefetchVoice, speakNatural } from "../speech";
import { LANGS, T, langOf, localeOf, type Lang } from "../i18n";

interface Props {
  vendorId: string;
  summary: any;
  clips: any[];
  onRefresh: () => void;
  onJumpToTab: (tab: string) => void;
}

type Tab = "today" | "history" | "dues" | "settings";

/** The vendor's phone (design doc 5.1): one big record button, four tiles, one next step, language at the top.
 *  Everything the vendor reads is in their own script. Demo-only controls live in the presenter panel beside it. */
export const VendorView: React.FC<Props> = ({ vendorId, summary, clips, onRefresh, onJumpToTab }) => {
  const vendor = summary?.vendor;
  const aiEnabled: boolean = summary?.ai_enabled ?? true;
  const hasConsent: boolean = summary?.has_ledger_consent ?? false;
  const latestClose = summary?.latest_close;
  const ledger = summary?.today_ledger;

  const [lang, setLang] = useState<Lang>(langOf(vendor?.language));
  const [tab, setTab] = useState<Tab>("today");
  const [readAloud, setReadAloud] = useState(true);
  const [recording, setRecording] = useState<null | "close" | "followup">(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [typing, setTyping] = useState(false);
  const [typed, setTyped] = useState("");
  const [pendingTranscript, setPendingTranscript] = useState<string | null>(null);
  const [followupText, setFollowupText] = useState("");
  const [mismatchOk, setMismatchOk] = useState(false);
  const [consentScript, setConsentScript] = useState<string>("");
  const [history, setHistory] = useState<any>(null);
  const [manual, setManual] = useState({ cash: "", pur: "", due: "" });
  const [lastRun, setLastRun] = useState<any>(null);

  const mediaRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const t = T[lang];

  useEffect(() => {
    setLang(langOf(vendor?.language));
    setTab("today");
    setPendingTranscript(null);
    setMismatchOk(false);
    setError(null);
    setHistory(null);
  }, [vendorId, vendor?.language]);

  useEffect(() => {
    if (hasConsent) return;
    let live = true; // ignore a slower reply for a language the screen has already left
    api
      .consentScript(lang)
      .then((r) => {
        if (!live) return;
        setConsentScript(r.script_text);
        prefetchVoice(r.script_text, lang);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [hasConsent, lang]);

  const nextStepText: string | undefined = latestClose?.next_step?.explanation_text;
  useEffect(() => {
    if (nextStepText) prefetchVoice(nextStepText, lang); // so Listen plays at once
  }, [nextStepText, lang]);

  const say = (text?: string) => {
    if (readAloud && text) speakNatural(text, lang);
  };

  const afterClose = (res: any, transcript: string, followup: boolean) => {
    setLastRun(res);
    if (res.extraction?.needs_followup && !followup) {
      setPendingTranscript(res.transcript || transcript);
      say(res.followup_question);
    } else {
      setPendingTranscript(null);
      setFollowupText("");
      say(res.next_step?.explanation_text);
    }
    setMismatchOk(false);
    onRefresh();
  };

  const runTextClose = async (transcript: string, mode: string, followupAnswer?: string, cachedKey?: string) => {
    setBusy(true);
    setError(null);
    try {
      const res = await api.submitVoiceClose(vendorId, {
        transcript,
        language: lang,
        input_mode: mode,
        followup_answer: followupAnswer,
        cached_scenario_key: cachedKey,
      });
      afterClose(res, transcript, Boolean(followupAnswer));
      setTyping(false);
      setTyped("");
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const blobToB64 = (blob: Blob) =>
    new Promise<string>((resolve) => {
      const r = new FileReader();
      r.onloadend = () => resolve(String(r.result || "").split(",")[1] || "");
      r.readAsDataURL(blob);
    });

  /** Record with the phone mic; audio goes to the API speech provider and is deleted after transcription. */
  const toggleRecord = async (purpose: "close" | "followup") => {
    if (recording && mediaRef.current) {
      mediaRef.current.stop();
      setRecording(null);
      return;
    }
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setTyping(true);
      setError(t.noMic);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      chunksRef.current = [];
      mr.ondataavailable = (ev) => ev.data.size > 0 && chunksRef.current.push(ev.data);
      mr.onstop = async () => {
        stream.getTracks().forEach((tr) => tr.stop());
        const blob = new Blob(chunksRef.current, { type: mr.mimeType || "audio/webm" });
        const b64 = await blobToB64(blob);
        setBusy(true);
        try {
          if (purpose === "followup" && pendingTranscript) {
            const r = await api.transcribe(vendorId, { audio_base64: b64, mime_type: blob.type, language: lang });
            setBusy(false);
            await runTextClose(pendingTranscript, "followup_reply", r.transcript);
          } else {
            const res = await api.submitAudioClose(vendorId, { audio_base64: b64, mime_type: blob.type, language: lang });
            afterClose(res, res.transcript, false);
          }
        } catch (e: any) {
          setError(e.message);
        } finally {
          setBusy(false);
        }
      };
      mediaRef.current = mr;
      mr.start();
      setRecording(purpose);
    } catch {
      setTyping(true);
      setError(t.noMic);
    }
  };

  const grantConsent = async () => {
    setBusy(true);
    try {
      await api.grantConsent(vendorId, "ledger", "paytm_street_saathi", lang);
      onRefresh();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const saveManual = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.submitManualClose(vendorId, {
        cash_sales_inr: Number(manual.cash) || 0,
        purchases_total_inr: Number(manual.pur) || 0,
        pending_dues_inr: Number(manual.due) || 0,
      });
      setManual({ cash: "", pur: "", due: "" });
      onRefresh();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const askHistory = async (q: string) => {
    try {
      const r = await api.queryHistory(vendorId, q, lang);
      setHistory(r);
      say(r.answer_text);
    } catch (e: any) {
      setError(e.message);
    }
  };

  const today = new Intl.DateTimeFormat(localeOf(lang), { weekday: "long", day: "numeric", month: "long" }).format(new Date());
  const recon = latestClose?.reconciliation;
  const gap = latestClose?.gap;
  const nextStep = latestClose?.next_step;
  const dues: any[] = latestClose?.extraction?.dues || [];

  // ---------------------------------------------------------------- screens
  const bigMic = (purpose: "close" | "followup", label: string) => {
    const active = recording === purpose;
    return (
      <div className="flex flex-col items-center">
        <button
          onClick={() => toggleRecord(purpose)}
          disabled={busy || (recording !== null && !active)}
          aria-label={label}
          className={`flex items-center justify-center rounded-full text-white shadow-xl transition active:scale-95 disabled:opacity-60 ${
            purpose === "close" ? "h-40 w-40" : "h-20 w-20"
          } ${active ? "animate-pulse bg-rose-600 ring-8 ring-rose-200" : "bg-paytm-navy ring-8 ring-paytm-cyan/25"}`}
        >
          {active ? <Square className={purpose === "close" ? "h-12 w-12" : "h-7 w-7"} /> : <Mic className={purpose === "close" ? "h-16 w-16" : "h-8 w-8"} />}
        </button>
        <p className="mt-4 text-center text-xl font-extrabold text-paytm-navy">
          {busy ? t.working : active ? t.listening : label}
        </p>
      </div>
    );
  };

  const typeBox = () => (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (typed.trim()) runTextClose(typed.trim(), "text_fallback");
      }}
      className="mt-4 flex gap-2"
    >
      <input
        autoFocus
        value={typed}
        onChange={(e) => setTyped(e.target.value)}
        placeholder={t.typePlaceholder}
        className="min-w-0 flex-1 rounded-2xl border border-slate-300 px-4 py-3 text-base"
      />
      <button disabled={busy || !typed.trim()} className="rounded-2xl bg-paytm-navy px-4 text-base font-bold text-white disabled:opacity-40">
        {t.send}
      </button>
    </form>
  );

  const Tile = ({ icon: Icon, label, value, sub, tone }: any) => (
    <div className={`rounded-2xl p-4 ${tone === "bad" ? "bg-rose-50" : tone === "good" ? "bg-emerald-50" : "bg-slate-50"}`}>
      <Icon className={`h-6 w-6 ${tone === "bad" ? "text-rose-600" : tone === "good" ? "text-emerald-600" : "text-paytm-navy"}`} />
      <p className="mt-2 text-sm font-semibold text-slate-600">{label}</p>
      <p className={`text-2xl font-extrabold ${tone === "bad" ? "text-rose-700" : "text-slate-900"}`}>{value}</p>
      {sub && <p className="mt-0.5 text-xs leading-snug text-slate-500">{sub}</p>}
    </div>
  );

  const renderToday = () => {
    if (!hasConsent) {
      return (
        <div className="flex flex-1 flex-col justify-center gap-5 px-5">
          <ShieldCheck className="mx-auto h-14 w-14 text-paytm-navy" />
          <h2 className="text-center text-2xl font-extrabold text-paytm-navy">{t.beforeStart}</h2>
          <p className="rounded-2xl bg-slate-50 p-4 text-base leading-relaxed text-slate-800">{consentScript}</p>
          <button onClick={() => speakNatural(consentScript, lang)} className="flex items-center justify-center gap-2 rounded-2xl border-2 border-paytm-navy py-3 text-lg font-bold text-paytm-navy">
            <Volume2 className="h-6 w-6" /> {t.listen}
          </button>
          <button onClick={grantConsent} disabled={busy} className="flex items-center justify-center gap-2 rounded-2xl bg-emerald-600 py-4 text-xl font-extrabold text-white shadow">
            <Check className="h-7 w-7" /> {t.agree}
          </button>
        </div>
      );
    }

    if (!aiEnabled) {
      return (
        <form onSubmit={saveManual} className="flex flex-1 flex-col gap-4 px-5 pt-4">
          <div className="rounded-2xl bg-slate-100 p-4 text-center">
            <p className="text-lg font-extrabold text-slate-800">{t.aiOffTitle}</p>
            <p className="text-sm text-slate-600">{t.aiOffBody}</p>
          </div>
          {([["cash", t.cash], ["pur", t.bought], ["due", t.owe]] as const).map(([k, label]) => (
            <label key={k} className="block">
              <span className="text-base font-bold text-slate-700">{label} (₹)</span>
              <input
                type="number"
                inputMode="numeric"
                required
                value={(manual as any)[k]}
                onChange={(e) => setManual({ ...manual, [k]: e.target.value })}
                className="mt-1 w-full rounded-2xl border border-slate-300 px-4 py-3 text-xl"
              />
            </label>
          ))}
          <button disabled={busy} className="rounded-2xl bg-slate-800 py-4 text-lg font-bold text-white">
            {t.save}
          </button>
        </form>
      );
    }

    if (pendingTranscript && latestClose?.followup_question) {
      return (
        <div className="flex flex-1 flex-col items-center justify-center gap-6 px-5">
          <p className="text-sm font-bold uppercase tracking-wide text-paytm-cyan">{t.oneQuestion}</p>
          <p className="text-center text-2xl font-extrabold leading-snug text-slate-900">{latestClose.followup_question}</p>
          <button onClick={() => say(latestClose.followup_question)} className="flex items-center gap-2 text-base font-bold text-paytm-navy">
            <Volume2 className="h-5 w-5" /> {t.listen}
          </button>
          {bigMic("followup", t.speak)}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (followupText.trim()) runTextClose(pendingTranscript, "followup_reply", followupText.trim());
            }}
            className="flex w-full gap-2"
          >
            <input
              value={followupText}
              onChange={(e) => setFollowupText(e.target.value)}
              inputMode="numeric"
              placeholder="₹"
              className="min-w-0 flex-1 rounded-2xl border border-slate-300 px-4 py-3 text-xl"
            />
            <button disabled={busy || !followupText.trim()} className="rounded-2xl bg-paytm-navy px-5 text-base font-bold text-white disabled:opacity-40">
              {t.send}
            </button>
          </form>
        </div>
      );
    }

    if (!latestClose) {
      return (
        <div className="flex flex-1 flex-col items-center justify-center px-6">
          {bigMic("close", t.tellToday)}
          <p className="mt-2 text-center text-base text-slate-500">{t.speakHint}</p>
          {typing ? (
            typeBox()
          ) : (
            <button onClick={() => setTyping(true)} className="mt-8 flex items-center gap-1.5 text-sm font-semibold text-slate-500 underline">
              <Keyboard className="h-4 w-4" /> {t.typeInstead}
            </button>
          )}
        </div>
      );
    }

    const order: string[] = summary?.decision?.card_order || ["gap", "sales", "dues", "purchases"];
    const tiles: Record<string, React.ReactNode> = {
      sales: (
        <Tile
          key="sales"
          icon={Wallet}
          label={t.sales}
          value={formatINR(ledger?.total_sales_inr)}
          sub={`${t.cash} ${formatINR(ledger?.cash_sales_inr)} · Paytm ${formatINR(ledger?.digital_sales_inr)}`}
        />
      ),
      purchases: (
        <Tile
          key="purchases"
          icon={ShoppingBasket}
          label={t.bought}
          value={formatINR(ledger?.purchases_inr)}
          sub={(latestClose?.extraction?.purchases || []).map((p: any) => p.item).join(", ")}
        />
      ),
      dues: <Tile key="dues" icon={HandCoins} label={t.owe} value={formatINR(ledger?.dues_inr)} sub={dues.map((d) => d.counterparty).join(", ")} />,
      gap:
        (gap?.cash_gap_inr || 0) > 0 ? (
          <Tile key="gap" icon={TrendingDown} label={t.short} value={formatINR(gap.cash_gap_inr)} tone="bad" />
        ) : (
          <Tile key="gap" icon={Check} label={t.covered} value="✓" tone="good" />
        ),
    };

    return (
      <div className="flex-1 space-y-4 overflow-y-auto px-4 pb-4">
        <div className="flex items-end justify-between pt-1">
          <div>
            <p className="text-sm font-semibold text-slate-500">{t.todaySales}</p>
            <p className="text-4xl font-extrabold tracking-tight text-paytm-navy">{formatINR(ledger?.total_sales_inr)}</p>
          </div>
          <button
            onClick={() => toggleRecord("close")}
            disabled={busy}
            className={`flex items-center gap-1.5 rounded-full px-4 py-2.5 text-sm font-bold text-white shadow ${recording ? "animate-pulse bg-rose-600" : "bg-paytm-navy"}`}
          >
            {recording ? <Square className="h-4 w-4" /> : <Mic className="h-4 w-4" />} {busy ? t.working : recording ? t.listening.split("…")[0] : t.speakAgain}
          </button>
        </div>

        {recon?.status === "mismatch_flagged" && (
          <div className="flex items-center gap-3 rounded-2xl bg-amber-50 p-3">
            <AlertTriangle className="h-6 w-6 shrink-0 text-amber-600" />
            <p className="flex-1 text-sm font-semibold text-amber-950">
              {t.mismatch(formatINR(recon.settlement_digital_inr), formatINR(recon.claimed_digital_inr))}
            </p>
            {mismatchOk ? (
              <span className="text-sm font-bold text-emerald-700">{t.confirmed}</span>
            ) : (
              <button onClick={() => setMismatchOk(true)} className="rounded-xl bg-amber-600 px-3 py-2 text-sm font-bold text-white">
                {t.ok}
              </button>
            )}
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">{order.filter((k) => tiles[k]).map((k) => tiles[k])}</div>

        {nextStep && (
          <div className="rounded-2xl bg-paytm-navy p-4 text-white">
            <p className="text-sm font-bold text-paytm-cyan">{t.oneThing}</p>
            <p className="mt-1.5 text-lg font-semibold leading-relaxed">{nextStep.explanation_text}</p>
            <button
              onClick={() => speakNatural(nextStep.explanation_text, lang)}
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-paytm-cyan py-3 text-lg font-extrabold text-paytm-navy active:scale-95"
            >
              <Play className="h-5 w-5" /> {t.listen}
            </button>
            {nextStep.show_mock_partner_offer && (
              <button onClick={() => onJumpToTab("consent")} className="mt-2 flex w-full items-center justify-center gap-1 text-sm text-blue-100 underline">
                {t.partnerOffer} <ChevronRight className="h-4 w-4" />
              </button>
            )}
          </div>
        )}
        {typing && typeBox()}
      </div>
    );
  };

  const renderHistory = () => {
    const days: any[] = (summary?.history_14d || []).slice(0, 7);
    const max = Math.max(1, ...days.map((d) => d.cash_sales + d.digital_sales));
    const fmtDay = (iso: string) => new Intl.DateTimeFormat(localeOf(lang), { weekday: "short", day: "numeric" }).format(new Date(iso));
    return (
      <div className="flex-1 space-y-4 overflow-y-auto px-4 pb-4">
        <div className="space-y-2.5 pt-1">
          {days.map((d) => {
            const total = d.cash_sales + d.digital_sales;
            return (
              <div key={d.entry_date} className="flex items-center gap-3">
                <span className="w-20 shrink-0 text-sm font-semibold text-slate-600">{fmtDay(d.entry_date)}</span>
                <div className="h-7 flex-1 rounded-lg bg-slate-100">
                  <div className="h-7 rounded-lg bg-paytm-cyan" style={{ width: `${(total / max) * 100}%` }} />
                </div>
                <span className="w-20 shrink-0 text-right text-base font-extrabold text-slate-900">{formatINR(total)}</span>
              </div>
            );
          })}
        </div>
        <p className="pt-2 text-base font-bold text-slate-700">{t.askHistory}</p>
        <div className="flex flex-wrap gap-2">
          {([["yesterday", t.yesterday], ["last 7 days", t.last7], ["last 14 days", t.last14]] as const).map(([q, label]) => (
            <button key={q} onClick={() => askHistory(q)} className="rounded-full bg-slate-100 px-4 py-2.5 text-base font-bold text-paytm-navy">
              {label}
            </button>
          ))}
        </div>
        {history && (
          <div className="rounded-2xl bg-paytm-light p-4">
            <p className="text-lg font-semibold leading-relaxed text-slate-900">{history.answer_text}</p>
            <button onClick={() => speakNatural(history.answer_text, lang)} className="mt-2 flex items-center gap-1.5 text-base font-bold text-paytm-navy">
              <Volume2 className="h-5 w-5" /> {t.listen}
            </button>
          </div>
        )}
      </div>
    );
  };

  const renderDues = () => (
    <div className="flex-1 space-y-3 overflow-y-auto px-4 pb-4 pt-1">
      {dues.length === 0 ? (
        <p className="pt-16 text-center text-lg font-semibold text-slate-500">{t.noDues}</p>
      ) : (
        dues.map((d, i) => (
          <div key={i} className="flex items-center gap-3 rounded-2xl bg-slate-50 p-4">
            <HandCoins className="h-7 w-7 text-orange-600" />
            <div className="flex-1">
              <p className="text-base font-bold text-slate-900">{d.counterparty}</p>
              <p className="text-2xl font-extrabold text-orange-700">{formatINR(d.amount_inr)}</p>
            </div>
            <button onClick={() => onJumpToTab("payments")} className="rounded-xl bg-paytm-navy px-4 py-3 text-base font-bold text-white">
              {t.pay}
            </button>
          </div>
        ))
      )}
    </div>
  );

  const renderSettings = () => (
    <div className="flex-1 space-y-5 overflow-y-auto px-4 pb-4 pt-1">
      <div>
        <p className="text-base font-bold text-slate-700">{t.language}</p>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {LANGS.map((l) => (
            <button
              key={l.code}
              onClick={() => setLang(l.code)}
              lang={l.code}
              className={`vendor-app rounded-2xl py-3 text-lg font-bold ${lang === l.code ? "bg-paytm-navy text-white" : "bg-slate-100 text-slate-800"}`}
            >
              {l.name}
            </button>
          ))}
        </div>
      </div>
      <button onClick={() => setReadAloud((v) => !v)} className="flex w-full items-center justify-between rounded-2xl bg-slate-50 p-4">
        <span className="flex items-center gap-2 text-base font-bold text-slate-800">
          <Volume2 className="h-5 w-5" /> {t.readAloud}
        </span>
        <span className={`relative h-7 w-12 rounded-full ${readAloud ? "bg-emerald-500" : "bg-slate-300"}`}>
          <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition ${readAloud ? "left-5" : "left-0.5"}`} />
        </span>
      </button>
      <button onClick={() => onJumpToTab("consent")} className="flex w-full items-center justify-between rounded-2xl bg-slate-50 p-4 text-base font-bold text-slate-800">
        <span className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5" /> {t.myConsent}
        </span>
        <ChevronRight className="h-5 w-5" />
      </button>
    </div>
  );

  const nav: { id: Tab; icon: any; label: string }[] = [
    { id: "today", icon: Home, label: t.navToday },
    { id: "history", icon: History, label: t.navHistory },
    { id: "dues", icon: HandCoins, label: t.navDues },
    { id: "settings", icon: Settings, label: t.navSettings },
  ];

  return (
    <div className="flex flex-col items-start justify-center gap-6 pb-10 lg:flex-row">
      {/* ---------------- Phone ---------------- */}
      <div className="mx-auto w-full max-w-[390px] shrink-0 lg:mx-0">
        <div lang={lang} className="vendor-app flex h-[780px] flex-col overflow-hidden rounded-[2.5rem] border-[10px] border-slate-900 bg-white shadow-2xl">
          {/* Header: stall, date, language switch */}
          <div className="flex items-center justify-between px-5 pb-2 pt-4">
            <div className="min-w-0">
              <p className="truncate text-base font-extrabold text-paytm-navy">{vendor?.name}</p>
              <p className="text-xs text-slate-500">{today}</p>
            </div>
            <div className="flex rounded-full bg-slate-100 p-0.5">
              {LANGS.map((l) => (
                <button
                  key={l.code}
                  lang={l.code}
                  onClick={() => setLang(l.code)}
                  className={`vendor-app h-8 min-w-8 rounded-full px-1.5 text-sm font-bold ${lang === l.code ? "bg-paytm-navy text-white" : "text-slate-600"}`}
                  aria-label={l.name}
                >
                  {l.short}
                </button>
              ))}
            </div>
          </div>

          {error && (
            <button onClick={() => setError(null)} className="mx-4 mb-2 flex items-center gap-2 rounded-xl bg-rose-50 px-3 py-2 text-left text-sm font-semibold text-rose-800">
              <AlertTriangle className="h-4 w-4 shrink-0" /> {error === t.noMic ? t.noMic : t.tryAgain}
            </button>
          )}

          {tab === "today" && renderToday()}
          {tab === "history" && renderHistory()}
          {tab === "dues" && renderDues()}
          {tab === "settings" && renderSettings()}

          {/* Bottom navigation */}
          {hasConsent && (
            <div className="grid grid-cols-4 border-t border-slate-200 bg-white">
              {nav.map((n) => {
                const Icon = n.icon;
                const active = tab === n.id;
                return (
                  <button key={n.id} onClick={() => setTab(n.id)} className={`flex flex-col items-center gap-0.5 py-2.5 ${active ? "text-paytm-navy" : "text-slate-400"}`}>
                    <Icon className="h-6 w-6" />
                    <span className="text-[11px] font-bold">{n.label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* ---------------- Presenter panel (not part of the vendor's phone) ---------------- */}
      <PresenterPanel
        vendorId={vendorId}
        summary={summary}
        clips={clips}
        lastRun={lastRun}
        error={error}
        busy={busy}
        onClip={(c: any) => runTextClose(c.transcript, "clip_fallback", undefined, c.cached_scenario_key)}
        onSoundbox={() => playSoundboxChime(summary?.today_settlement?.amount_inr || 1150)}
      />
    </div>
  );
};

function PresenterPanel({ vendorId, summary, clips, lastRun, error, busy, onClip, onSoundbox }: any) {
  const decision = summary?.decision;
  const vendorClips = clips.filter((c: any) => c.vendor_id === vendorId || c.id.startsWith("clip_ramesh"));
  return (
    <aside className="w-full space-y-3 rounded-2xl bg-white p-4 text-sm shadow-sm ring-1 ring-slate-200 lg:sticky lg:top-28 lg:max-w-sm">
      <p className="text-xs font-extrabold uppercase tracking-wide text-slate-500">Presenter tools · not shown to vendors</p>
      <button onClick={onSoundbox} className="flex w-full items-center justify-center gap-2 rounded-xl bg-paytm-cyan py-2 font-bold text-paytm-navy">
        <Volume2 className="h-4 w-4" /> Play Soundbox announcement
      </button>
      <div>
        <p className="text-xs font-bold text-slate-600">Demo clips (run through the live pipeline)</p>
        <div className="mt-1 space-y-1">
          {vendorClips.map((c: any) => (
            <button key={c.id} disabled={busy} onClick={() => onClip(c)} className="flex w-full items-center justify-between rounded-lg border border-slate-200 px-2.5 py-1.5 text-left text-xs hover:border-paytm-cyan">
              <span className="truncate">{c.label}</span>
              <Play className="h-3.5 w-3.5 shrink-0 text-paytm-navy" />
            </button>
          ))}
        </div>
      </div>
      {lastRun && (
        <div className="rounded-lg bg-slate-50 p-2 text-xs text-slate-700">
          <p className="font-bold">Last close</p>
          <p>
            {lastRun.provider_used} · {lastRun.latency_ms} ms · ₹{lastRun.cost_inr} · number check{" "}
            {lastRun.next_step?.number_validator_passed ? "passed" : "fell back"}
          </p>
          {lastRun.transcript && <p className="mt-1 italic">“{lastRun.transcript}”</p>}
          {lastRun.extraction?.prompt_injection_detected && <p className="mt-1 font-bold text-rose-700">Spoken instruction detected and ignored.</p>}
        </div>
      )}
      {error && <p className="rounded-lg bg-rose-50 p-2 text-xs text-rose-800">{error}</p>}
      {decision && (
        <div className="text-xs">
          <p className="font-bold text-slate-600">
            Why this card order · {decision.model_name} ({decision.latency_ms} ms)
          </p>
          <div className="mt-1 grid grid-cols-2 gap-1 font-mono">
            {decision.card_order.map((k: string) => (
              <span key={k} className="flex justify-between rounded bg-slate-50 px-2 py-0.5">
                {k} <b>{Number(decision.card_scores[k]).toFixed(2)}</b>
              </span>
            ))}
          </div>
        </div>
      )}
    </aside>
  );
}
