import React, { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronRight,
  Compass,
  Flame,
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
  Bell,
  X,
  Coins,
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
  onSimulateSituation?: (arenaShock: any) => void;
  judgeView?: boolean;
}

type Tab = "today" | "history" | "dues" | "settings";

/** The vendor's phone (design doc 5.1): one big record button, four tiles, one next step, language at the top.
 *  Everything the vendor reads is in their own script. Demo-only controls live in the presenter panel beside it. */
export const VendorView: React.FC<Props> = ({ vendorId, summary, clips, onRefresh, onJumpToTab, onSimulateSituation, judgeView = true }) => {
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
  const [showBell, setShowBell] = useState(false);
  const [counting, setCounting] = useState(false);
  const [countText, setCountText] = useState("");
  const [hidden, setHidden] = useState<string[]>([]);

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
    setShowBell(false);
    setCounting(false);
    setHidden([]);
  }, [vendorId, vendor?.language]);

  useEffect(() => {
    if (hasConsent) return;
    let live = true; // ignore a slower reply for a language the screen has already left
    api
      .consentScript(lang)
      .then((r) => {
        if (!live) return;
        setConsentScript(r.script_text);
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
  const cashCheck = gap?.cash_check;
  const notes: any[] = (summary?.notifications || []).filter((n: any) => !hidden.includes(n.id));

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

        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="rounded-full bg-emerald-50 px-3 py-1 font-bold text-emerald-800">
            {t.kept} {formatINR((ledger?.total_sales_inr || 0) - (ledger?.purchases_inr || 0))}
          </span>
          {cashCheck?.status === "matched" ? (
            <span className="flex items-center gap-1 rounded-full bg-emerald-50 px-3 py-1 font-bold text-emerald-800">
              <Check className="h-4 w-4" /> {t.cashMatched(formatINR(cashCheck.stated_cash_inr))}
            </span>
          ) : cashCheck?.status === "unexplained" ? (
            <span className="rounded-full bg-amber-50 px-3 py-1 font-bold text-amber-800">
              {t.cashUnexplained(formatINR(Math.abs(cashCheck.difference_inr)))}
            </span>
          ) : (
            <button onClick={() => setCounting((v) => !v)} className="flex items-center gap-1 rounded-full bg-slate-100 px-3 py-1 font-bold text-paytm-navy">
              <Coins className="h-4 w-4" /> {t.countCash}
            </button>
          )}
        </div>
        {counting && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const n = Number(countText.replace(/[^0-9]/g, ""));
              if (!n) return;
              setCounting(false);
              setCountText("");
              // Re-run today's close with the counted cash; the pipeline checks it and asks once if it doesn't match.
              runTextClose(`${latestClose.transcript}. galle mein ${n} bacha hai`, "cash_count");
            }}
            className="flex gap-2"
          >
            <input
              autoFocus
              value={countText}
              onChange={(e) => setCountText(e.target.value)}
              inputMode="numeric"
              placeholder={t.cashInBox}
              className="min-w-0 flex-1 rounded-2xl border border-slate-300 px-4 py-3 text-lg"
            />
            <button disabled={busy || !countText.trim()} className="rounded-2xl bg-paytm-navy px-5 text-base font-bold text-white disabled:opacity-40">
              {t.send}
            </button>
          </form>
        )}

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

        <MoneyDonut
          title={t.moneyWent}
          items={[
            ...(latestClose?.extraction?.purchases || []).map((p: any) => ({ label: p.item, amount: p.amount_inr || 0 })),
            ...(gap?.cash_taken_home_inr ? [{ label: t.takenHome, amount: gap.cash_taken_home_inr }] : []),
          ]}
        />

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

  const fmtDate = (iso: string) => new Intl.DateTimeFormat(localeOf(lang), { day: "numeric", month: "short" }).format(new Date(iso));
  const renderBell = () => (
    <div className="flex-1 space-y-3 overflow-y-auto px-4 pb-4 pt-1">
      <div className="flex items-center justify-between">
        <p className="text-xl font-extrabold text-paytm-navy">{t.notifications}</p>
        <button onClick={() => setShowBell(false)} className="rounded-full p-1 text-slate-500" aria-label="close">
          <X className="h-6 w-6" />
        </button>
      </div>
      {notes.length === 0 && <p className="pt-16 text-center text-lg font-semibold text-slate-500">{t.noNotifications}</p>}
      {notes.map((n) =>
        n.kind === "intent_followup" ? (
          <div key={n.id} className="rounded-2xl bg-paytm-light p-4 ring-1 ring-paytm-cyan/40">
            <p className="text-lg font-extrabold leading-snug text-slate-900">{t.youSaid(fmtDate(n.said_on), n.quote)}</p>
            {n.zone && (
              <div className="mt-3 space-y-1.5 text-base">
                {([
                  [t.stallsNearby, String(n.zone.stalls_selling)],
                  [t.avgSales, formatINR(n.zone.avg_sales_per_day_inr)],
                  [t.bestHours, n.zone.best_hours],
                  [t.startCost, `~${formatINR(n.zone.start_cost_inr)}`],
                  ...(n.your_margin_pct != null ? [[t.yourMargin, `${n.your_margin_pct}%`]] : []),
                  ...(n.zone.typical_margin_pct != null ? [[t.itemMargin, `~${n.zone.typical_margin_pct}%`]] : []),
                ] as [string, string][]).map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-2">
                    <span className="text-slate-700">{k}</span>
                    <span className="font-extrabold text-slate-900">{v}</span>
                  </div>
                ))}
                {n.zone.source === "sample" && <p className="text-xs text-slate-400">{t.sampleData}</p>}
              </div>
            )}
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button
                onClick={async () => {
                  setHidden((h) => [...h, n.id]);
                  await api.updateIntent(vendorId, n.id, "dismissed").catch(() => undefined);
                  onRefresh();
                }}
                className="rounded-xl border border-slate-300 bg-white py-2.5 text-base font-bold text-slate-700"
              >
                {t.notNow}
              </button>
              <button
                onClick={async () => {
                  setHidden((h) => [...h, n.id]);
                  await api.updateIntent(vendorId, n.id, "started").catch(() => undefined);
                  onRefresh();
                }}
                className="rounded-xl bg-paytm-navy py-2.5 text-base font-bold text-white"
              >
                {t.willTry}
              </button>
            </div>
          </div>
        ) : n.kind === "due" ? (
          <div key={n.id} className="flex items-center gap-3 rounded-2xl border border-slate-200 p-4">
            <HandCoins className="h-6 w-6 shrink-0 text-orange-600" />
            <p className="flex-1 text-base font-bold text-slate-900">{t.dueNote(n.counterparty, formatINR(n.amount_inr))}</p>
            <button onClick={() => onJumpToTab("payments")} className="rounded-xl bg-paytm-navy px-3 py-2 text-sm font-bold text-white">
              {t.pay}
            </button>
          </div>
        ) : (
          <div key={n.id} className="rounded-2xl border border-slate-200 p-4 text-base font-bold text-slate-900">
            {t.missedNote(n.days)}
          </div>
        ),
      )}
    </div>
  );

  const nav: { id: Tab; icon: any; label: string }[] = [
    { id: "today", icon: Home, label: t.navToday },
    { id: "history", icon: History, label: t.navHistory },
    { id: "dues", icon: HandCoins, label: t.navDues },
    { id: "settings", icon: Settings, label: t.navSettings },
  ];

  return (
    <div className="flex flex-col items-start justify-center gap-5 pb-10 lg:flex-row">
      {/* ---------------- Phone ---------------- */}
      <div className="mx-auto w-full max-w-[390px] shrink-0 lg:mx-0">
        <div lang={lang} className="vendor-app flex h-[780px] flex-col overflow-hidden rounded-[2.5rem] border-[10px] border-slate-900 bg-white shadow-2xl">
          {/* Header: stall, date, language switch */}
          <div className="flex items-center justify-between px-5 pb-2 pt-4">
            <div className="min-w-0">
              <p className="truncate text-base font-extrabold text-paytm-navy">{vendor?.name}</p>
              <p className="text-xs text-slate-500">{today}</p>
            </div>
            {hasConsent && (
              <button onClick={() => setShowBell((v) => !v)} className="relative mr-1 rounded-full p-1.5 text-paytm-navy" aria-label={t.notifications}>
                <Bell className="h-6 w-6" />
                {notes.length > 0 && (
                  <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-600 px-1 text-[11px] font-bold text-white">
                    {notes.length}
                  </span>
                )}
              </button>
            )}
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

          {showBell ? (
            renderBell()
          ) : (
            <>
          {tab === "today" && renderToday()}
          {tab === "history" && renderHistory()}
          {tab === "dues" && renderDues()}
          {tab === "settings" && renderSettings()}
            </>
          )}

          {/* Bottom navigation */}
          {hasConsent && (
            <div className="grid grid-cols-4 border-t border-slate-200 bg-white">
              {nav.map((n) => {
                const Icon = n.icon;
                const active = tab === n.id;
                return (
                  <button key={n.id} onClick={() => { setTab(n.id); setShowBell(false); }} className={`flex flex-col items-center gap-0.5 py-2.5 ${active ? "text-paytm-navy" : "text-slate-400"}`}>
                    <Icon className="h-6 w-6" />
                    <span className="text-[11px] font-bold">{n.label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* ---------------- Saathi Recommendation Analyser (Live Deterministic Action & Math Breakdown) ---------------- */}
      <RecommendationAnalyser
        summary={summary}
        latestClose={latestClose}
        ledger={ledger}
        onJumpToTab={onJumpToTab}
        onSimulateSituation={onSimulateSituation}
      />

      {/* ---------------- Presenter panel (only shown in Judge View; hidden in pure Vendor User View!) ---------------- */}
      {judgeView && (
        <PresenterPanel
          vendorId={vendorId}
          summary={summary}
          clips={clips}
          lastRun={lastRun}
          error={error}
          busy={busy}
          onClip={(c: any) => runTextClose(c.transcript, "clip_fallback", undefined, c.cached_scenario_key)}
          onSoundbox={() => playSoundboxChime(summary?.today_settlement?.amount_inr || 1150)}
          onJump={async () => {
            await api.ageIntents(vendorId, 3);
            onRefresh();
            setShowBell(true);
          }}
          onSimulateSituation={onSimulateSituation}
          openIntents={summary?.open_intents || []}
        />
      )}
    </div>
  );
};

const QUICK_SITUATIONS = [
  { id: "sudden_rain", label: "🌧 Heavy rain" },
  { id: "oil_price_jump", label: "🏷 Oil +₹40/L" },
  { id: "cylinder_empty", label: "🔥 Cylinder empty" },
  { id: "festival_crowd", label: "🎉 Crowd surge" },
];

/** Deterministic Recommendation Analyser on the Vendor Screen: breaks down WHY the next step was chosen & exact actions to take. */
function RecommendationAnalyser({
  summary,
  latestClose,
  ledger,
  onJumpToTab,
  onSimulateSituation,
}: {
  summary: any;
  latestClose: any;
  ledger: any;
  onJumpToTab: (tab: string) => void;
  onSimulateSituation?: (arenaShock: any) => void;
}) {
  const gap = latestClose?.gap;
  const recon = latestClose?.reconciliation;
  const nextStep = latestClose?.next_step;
  const decision = summary?.decision;
  const dues: any[] = latestClose?.extraction?.dues || [];
  const history7: any[] = (summary?.history_14d || []).slice(0, 7);

  const avg7Sales = history7.length
    ? Math.round(history7.reduce((s, d) => s + (d.cash_sales || 0) + (d.digital_sales || 0), 0) / history7.length)
    : 0;
  const todaySales = ledger?.total_sales_inr ?? (ledger?.cash_sales_inr || 0) + (ledger?.digital_sales_inr || 0);
  const salesDeltaPct = avg7Sales > 0 ? Math.round(((todaySales - avg7Sales) / avg7Sales) * 100) : 0;

  const cashInHand = gap?.cash_in_hand_inr ?? Math.max(0, (ledger?.cash_sales_inr || 0) - (ledger?.purchases_inr || 0));
  const paytmAvail = gap?.paytm_received_inr ?? ledger?.digital_sales_inr ?? summary?.today_settlement?.amount_inr ?? 0;
  const moneyAvailable = gap?.money_available_inr ?? cashInHand + paytmAvail;
  const restockNeed = gap?.tomorrow_restock_estimate_inr ?? (ledger?.purchases_inr || 800);
  const duesPending = gap?.pending_dues_inr ?? ledger?.dues_inr ?? 0;
  const totalNeeded = gap?.total_needed_inr ?? restockNeed + duesPending;
  const cashGap = gap?.cash_gap_inr ?? Math.max(0, totalNeeded - moneyAvailable);
  const surplus = gap?.surplus_inr ?? Math.max(0, moneyAvailable - totalNeeded);
  const suggestedSetAside = gap?.suggested_set_aside_inr ?? (surplus >= 100 ? Math.min(300, Math.max(100, Math.floor(surplus / 50) * 50)) : 0);

  const hasMismatch = recon?.status === "mismatch_flagged";
  const mismatchDiff = hasMismatch ? Math.abs((recon.claimed_digital_inr || 0) - (recon.settlement_digital_inr || 0)) : 0;

  const statusTone =
    cashGap > 0
      ? { badge: "Cash Gap Alert", cls: "bg-rose-100 text-rose-800 ring-rose-200", bar: "bg-rose-500" }
      : hasMismatch
        ? { badge: "Reconciliation Check", cls: "bg-amber-100 text-amber-900 ring-amber-200", bar: "bg-amber-500" }
        : duesPending > 0
          ? { badge: "Supplier Due Active", cls: "bg-orange-100 text-orange-900 ring-orange-200", bar: "bg-orange-500" }
          : { badge: "Cushion Healthy", cls: "bg-emerald-100 text-emerald-800 ring-emerald-200", bar: "bg-emerald-500" };

  // Deterministic 3-step recommendation playbook computed strictly from ledger + gap numbers
  const actions: { step: string; title: string; detail: string; cta?: { label: string; onClick: () => void } }[] = [];

  if (cashGap > 0) {
    const trimTarget = Math.min(restockNeed, Math.max(100, Math.round(cashGap * 0.6 / 50) * 50));
    actions.push({
      step: "1 · Tonight (Cash Protection)",
      title: `Cover ${formatINR(cashGap)} tomorrow shortfall before mandi`,
      detail: `Available ${formatINR(moneyAvailable)} is short of ${formatINR(totalNeeded)} needed. Trim perishable stock by ~${formatINR(trimTarget)} tomorrow morning and avoid cash lockup.`,
    });
  } else {
    actions.push({
      step: "1 · Tonight (Buffer Discipline)",
      title: suggestedSetAside > 0 ? `Set aside ${formatINR(suggestedSetAside)} into safety buffer` : `Hold ${formatINR(surplus)} surplus above ₹450 floor`,
      detail: `Money on hand (${formatINR(moneyAvailable)}) covers tomorrow's ${formatINR(totalNeeded)} stock + dues with ${formatINR(surplus)} cushion.`,
    });
  }

  if (hasMismatch) {
    actions.push({
      step: "2 · Paytm Soundbox Check",
      title: `Verify ${formatINR(mismatchDiff)} Paytm difference before closing`,
      detail: `Paytm settled ${formatINR(recon.settlement_digital_inr)} vs spoken ${formatINR(recon.claimed_digital_inr)}. Settlement is authoritative — confirm pending QR payment before counting profit.`,
    });
  } else if (duesPending > 0) {
    const topDue = dues[0];
    actions.push({
      step: "2 · Supplier Due Move",
      title: `Plan ${formatINR(duesPending)} due${topDue?.counterparty ? ` (${topDue.counterparty})` : ""}`,
      detail: `Clearing or splitting supplier dues early avoids late-gas penalties and keeps morning mandi credit open.`,
      cta: { label: "Review Payment Proposal", onClick: () => onJumpToTab("payments") },
    });
  } else {
    actions.push({
      step: "2 · Morning Mandi Rule",
      title: `Cap tomorrow's restock near ${formatINR(restockNeed)}`,
      detail: `Based on trailing purchase average; keeps working cash liquid if oil or vegetable prices jump overnight.`,
    });
  }

  const openIntent = (summary?.open_intents || [])[0];
  if (openIntent) {
    actions.push({
      step: "3 · Growth & Stress Test",
      title: `Track "${openIntent.item_said}" demand before investing`,
      detail: `Check the bell icon for pooled zone margin & start-cost estimates before buying extra ingredients.`,
    });
  } else {
    actions.push({
      step: "3 · 7-Day Trend & Stress Test",
      title: avg7Sales > 0 ? `Today ${salesDeltaPct >= 0 ? "+" : ""}${salesDeltaPct}% vs 7-day avg (${formatINR(avg7Sales)})` : "Test this plan under rain or oil shocks",
      detail: `Simulate how this exact cash buffer holds up across 30 bad days before changing daily stock.`,
    });
  }

  const coveragePct = totalNeeded > 0 ? Math.min(100, Math.round((moneyAvailable / totalNeeded) * 100)) : 100;

  return (
    <section className="w-full min-w-0 flex-1 space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:sticky lg:top-28">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-paytm-navy text-paytm-cyan">
            <Compass className="h-4 w-4" />
          </div>
          <div>
            <p className="text-sm font-extrabold text-paytm-navy">Saathi Recommendation Analyser</p>
            <p className="text-[11px] text-slate-500">
              Deterministic math · Zero AI arithmetic · {nextStep?.number_validator_passed === false ? "Fallback guard" : "Number check PASS"}
            </p>
          </div>
        </div>
        <span className={`rounded-full px-2.5 py-1 text-[11px] font-extrabold ring-1 ${statusTone.cls}`}>
          {statusTone.badge}
        </span>
      </div>

      {!latestClose ? (
        <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-5 text-center">
          <p className="text-sm font-bold text-slate-700">Speak or play a demo clip on the phone to run the analyser</p>
          <p className="mt-1 text-xs text-slate-500">
            Once today's close arrives, Saathi reconciles Paytm settlement, computes tomorrow's cash gap, and produces a 3-step action plan here.
          </p>
        </div>
      ) : (
        <>
          {/* Coverage & Rupee Waterfall */}
          <div className="rounded-xl bg-slate-50 p-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-slate-700">Tomorrow's Cash Coverage</span>
              <span className="font-mono font-extrabold text-paytm-navy">
                {formatINR(moneyAvailable)} / {formatINR(totalNeeded)} ({coveragePct}%)
              </span>
            </div>
            <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-200">
              <div className={`h-full rounded-full transition-all duration-300 ${statusTone.bar}`} style={{ width: `${coveragePct}%` }} />
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
              <div className="rounded-lg bg-white p-2 ring-1 ring-slate-200/70">
                <p className="text-[10px] font-semibold uppercase text-slate-400">Cash ({gap?.cash_source || "est."})</p>
                <p className="mt-0.5 font-mono text-sm font-extrabold text-slate-900">{formatINR(cashInHand)}</p>
              </div>
              <div className="rounded-lg bg-white p-2 ring-1 ring-slate-200/70">
                <p className="text-[10px] font-semibold uppercase text-slate-400">Paytm Settled</p>
                <p className="mt-0.5 font-mono text-sm font-extrabold text-paytm-navy">{formatINR(paytmAvail)}</p>
              </div>
              <div className="rounded-lg bg-white p-2 ring-1 ring-slate-200/70">
                <p className="text-[10px] font-semibold uppercase text-slate-400">Restock + Dues</p>
                <p className="mt-0.5 font-mono text-sm font-extrabold text-slate-900">{formatINR(totalNeeded)}</p>
              </div>
              <div className={`rounded-lg p-2 ring-1 ${cashGap > 0 ? "bg-rose-50 ring-rose-200" : "bg-emerald-50 ring-emerald-200"}`}>
                <p className="text-[10px] font-semibold uppercase text-slate-500">{cashGap > 0 ? "Cash Gap" : "Surplus"}</p>
                <p className={`mt-0.5 font-mono text-sm font-extrabold ${cashGap > 0 ? "text-rose-700" : "text-emerald-700"}`}>
                  {cashGap > 0 ? `−${formatINR(cashGap)}` : `+${formatINR(surplus)}`}
                </p>
              </div>
            </div>
          </div>

          {/* 3-Step Concrete Action Plan ("What To Do") */}
          <div className="space-y-2">
            <p className="text-[11px] font-extrabold uppercase tracking-wide text-slate-500">Recommended Action Plan (What To Do)</p>
            {actions.map((a) => (
              <div key={a.step} className="rounded-xl border border-slate-200 bg-white p-3">
                <p className="text-[10px] font-extrabold uppercase tracking-wide text-paytm-cyan">{a.step}</p>
                <p className="mt-0.5 text-sm font-extrabold text-slate-900">{a.title}</p>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">{a.detail}</p>
                {a.cta && (
                  <button
                    onClick={a.cta.onClick}
                    className="mt-2 inline-flex items-center gap-1 rounded-lg bg-paytm-light px-2.5 py-1 text-xs font-bold text-paytm-navy hover:bg-sky-100"
                  >
                    {a.cta.label} <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>

          {/* Decision Brain Score Breakdown + 1-Click Stress Test */}
          {decision && (
            <div className="rounded-xl bg-slate-50 p-3">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-bold text-slate-700">Decision Brain Priority Scores</span>
                <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-600 ring-1 ring-slate-200">
                  {decision.source || "deterministic"} · {decision.model_name}
                </span>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2">
                {decision.card_order.map((k: string) => {
                  const score = Number(decision.card_scores?.[k] ?? 0);
                  return (
                    <div key={k} className="text-[11px]">
                      <div className="flex justify-between">
                        <span className="font-semibold capitalize text-slate-700">{k}</span>
                        <span className="font-mono font-bold text-paytm-navy">{score.toFixed(2)}</span>
                      </div>
                      <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                        <div className="h-full rounded-full bg-paytm-navy" style={{ width: `${Math.min(100, Math.round(score * 100))}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              onClick={() =>
                onSimulateSituation
                  ? onSimulateSituation(null)
                  : onJumpToTab("arena")
              }
              className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-paytm-navy px-4 py-2.5 text-xs font-extrabold text-white shadow-sm transition hover:brightness-110"
            >
              <Flame className="h-4 w-4 text-amber-300" />
              Stress-Test This Plan in 50-Stall Survival Arena
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
          <p className="text-[10px] text-slate-400">
            Operational guidance only — not a credit score or loan offer. Every rupee figure is computed deterministically in code.
          </p>
        </>
      )}
    </section>
  );
}

function PresenterPanel({ vendorId, summary, clips, lastRun, error, busy, onClip, onSoundbox, onJump, onSimulateSituation, openIntents }: any) {
  const decision = summary?.decision;
  const vendorClips = clips.filter((c: any) => c.vendor_id === vendorId || c.id.startsWith("clip_ramesh"));
  const [sitText, setSitText] = useState("");
  const [sitBusy, setSitBusy] = useState(false);
  const [sitResult, setSitResult] = useState<any>(null);

  const submitSituation = async (text: string, presetId?: string) => {
    if (!text.trim()) return;
    setSitBusy(true);
    try {
      const res = await api.reportSituation(vendorId, text.trim(), presetId);
      setSitResult(res);
      setSitText("");
    } finally {
      setSitBusy(false);
    }
  };

  return (
    <aside className="w-full space-y-3 rounded-2xl bg-white p-4 text-sm shadow-sm ring-1 ring-slate-200 lg:sticky lg:top-28 lg:max-w-sm">
      <p className="text-xs font-extrabold uppercase tracking-wide text-slate-500">Presenter tools · not shown to vendors</p>
      <button onClick={onSoundbox} className="flex w-full items-center justify-center gap-2 rounded-xl bg-paytm-cyan py-2 font-bold text-paytm-navy">
        <Volume2 className="h-4 w-4" /> Play Soundbox announcement
      </button>

      {/* Merchant Sudden Situation Input (Live Shock Testing) */}
      <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-2.5">
        <p className="text-[11px] font-extrabold uppercase text-amber-900">Sudden Situation Input (Merchant)</p>
        <div className="mt-1.5 flex flex-wrap gap-1">
          {QUICK_SITUATIONS.map((q) => (
            <button
              key={q.id}
              disabled={sitBusy}
              onClick={() => submitSituation(q.label, q.id)}
              className="rounded-full bg-white px-2 py-0.5 text-[11px] font-bold text-amber-950 ring-1 ring-amber-300 hover:bg-amber-100"
            >
              {q.label}
            </button>
          ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitSituation(sitText);
          }}
          className="mt-1.5 flex gap-1"
        >
          <input
            type="text"
            value={sitText}
            onChange={(e) => setSitText(e.target.value)}
            placeholder="Or type: oil jumped 300..."
            className="flex-1 rounded-lg border border-amber-300 bg-white px-2 py-1 text-xs"
          />
          <button type="submit" disabled={sitBusy} className="rounded-lg bg-amber-600 px-2.5 py-1 text-xs font-bold text-white">
            {sitBusy ? "..." : "Go"}
          </button>
        </form>
        {sitResult && (
          <div className="mt-2 rounded-lg bg-white p-2 text-[11px] text-slate-800 ring-1 ring-amber-200">
            <p className="font-bold text-paytm-navy">{sitResult.advice_hint}</p>
            <p className="mt-0.5 text-slate-600">
              Restock: {formatINR(sitResult.impact.base_restock_inr)} → <b>{formatINR(sitResult.impact.adjusted_restock_inr)}</b> · New gap:{" "}
              <b className="text-rose-700">{formatINR(sitResult.impact.new_cash_gap_inr)}</b>
            </p>
            <button
              onClick={() =>
                onSimulateSituation?.({
                  label: sitResult.situation_text,
                  start_day: 4,
                  duration_days: 5,
                  sales_mult: sitResult.impact.projected_sales_impact_pct < 0 ? 0.68 : 1.0,
                  cost_mult: 1.25,
                  extra_cost_inr: sitResult.impact.recommended_trim_inr,
                  due_pressure: sitResult.matched_preset === "cylinder_empty" || sitResult.matched_preset === "supplier_cash_demand",
                })
              }
              className="mt-1.5 w-full rounded-lg bg-paytm-navy py-1.5 text-xs font-bold text-white hover:brightness-110"
            >
              Simulate This Situation in 50-Stall Arena →
            </button>
          </div>
        )}
      </div>

      {openIntents.length > 0 && (
        <button onClick={onJump} className="flex w-full items-center justify-center gap-2 rounded-xl border border-paytm-navy py-2 font-bold text-paytm-navy">
          <Bell className="h-4 w-4" /> Jump 3 days ahead ({openIntents.map((i: any) => i.item_said).join(", ")})
        </button>
      )}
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

const DONUT_COLORS = ["#2563eb", "#0f766e", "#d97706", "#7c3aed", "#db2777", "#64748b"];

/** "Where the money went" (design doc screen 2): today's spend by item, total in the middle. */
function MoneyDonut({ title, items }: { title: string; items: { label: string; amount: number }[] }) {
  const parts = items.filter((i) => i.amount > 0);
  const total = parts.reduce((a, b) => a + b.amount, 0);
  if (!total) return null;
  const R = 42;
  const C = 2 * Math.PI * R;
  let offset = 0;
  return (
    <div className="rounded-2xl bg-slate-50 p-4">
      <p className="text-base font-bold text-slate-800">{title}</p>
      <div className="mt-2 flex items-center gap-4">
        <svg viewBox="0 0 120 120" className="h-32 w-32 shrink-0 -rotate-90">
          {parts.map((p, i) => {
            const len = (p.amount / total) * C;
            const el = (
              <circle key={i} cx="60" cy="60" r={R} fill="none" stroke={DONUT_COLORS[i % DONUT_COLORS.length]} strokeWidth="16"
                strokeDasharray={`${Math.max(0, len - 1.5)} ${C}`} strokeDashoffset={-offset} />
            );
            offset += len;
            return el;
          })}
          <text x="60" y="60" textAnchor="middle" dominantBaseline="central" transform="rotate(90 60 60)" className="fill-slate-900 text-[15px] font-extrabold">
            {formatINR(total)}
          </text>
        </svg>
        <div className="min-w-0 flex-1 space-y-1.5">
          {parts.map((p, i) => (
            <div key={i} className="flex items-center gap-2 text-sm">
              <span className="h-3 w-3 shrink-0 rounded-sm" style={{ background: DONUT_COLORS[i % DONUT_COLORS.length] }} />
              <span className="min-w-0 flex-1 truncate text-slate-700">{p.label}</span>
              <span className="font-bold text-slate-900">{formatINR(p.amount)}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
