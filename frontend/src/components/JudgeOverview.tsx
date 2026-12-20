import React, { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Flame,
  Maximize2,
  Mic,
  Network,
  Play,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";

interface Props {
  onOpenFeature: (tab: string) => void;
}

const FIELD_PHOTOS = [
  { img: "/field/visit-5.jpg", title: "Paytm QR already on the cart", note: "Digital half is visible; cash half lives in memory." },
  { img: "/field/visit-3.jpg", title: "10 of 12 tried voice close", note: "30s Hindi voice works at 10:30 PM; typing fails." },
  { img: "/field/visit-7.jpg", title: "#1 pain: sudden cost spikes", note: "Oil & veg jumps hit cash before morning mandi." },
  { img: "/field/visit-8.jpg", title: "One clear rupee number", note: "Exact amount to set aside tonight for tomorrow." },
];

interface StoryChapter {
  id: number;
  tag: string;
  time: string;
  headline: string;
  subline: string;
  tab: string;
  cta: string;
  icon: any;
  metrics: { label: string; value: string }[];
  bullets: string[];
}

const CHAPTERS: StoryChapter[] = [
  {
    id: 1,
    tag: "Chapter 1 of 5 · Real Bengaluru Field Discovery",
    time: "0:00 – 0:25",
    headline: "Paytm hears every UPI rupee. Cash, oil spend & gas dues still live only in Ramesh's head.",
    subline: "We interviewed 12 street-food vendors across Bengaluru — 10 tried our live voice close right at their carts.",
    tab: "vendor",
    cta: "Open Live Vendor Phone",
    icon: Users,
    metrics: [
      { label: "Field Interviews", value: "12 met · 10 tried" },
      { label: "Paytm Device Base (Fact)", value: "1.64 Cr merchants" },
      { label: "Unorganised Food (Fact)", value: "₹3.19L Cr (NRAI)" },
    ],
    bullets: [],
  },
  {
    id: 2,
    tag: "Chapter 2 of 5 · Ramesh's 30-Second Voice Close",
    time: "0:25 – 0:50",
    headline: "Ramesh speaks in Hindi. Paytm's read-only settlement catches a ₹50 mismatch automatically.",
    subline: "AI extracts speech into JSON; deterministic Python code reconciles Paytm, computes tomorrow's cash gap, and adapts to sudden shocks.",
    tab: "vendor",
    cta: "Try Ramesh's Voice Close & Sudden Shock",
    icon: Mic,
    metrics: [
      { label: "Spoken vs Paytm", value: "₹1,200 vs ₹1,150" },
      { label: "Unsupported Numbers", value: "0 / 50 eval cases" },
      { label: "Audio Retention", value: "Deleted immediately" },
    ],
    bullets: [
      "Spoken consent in vendor's native script before first close; audio deleted & logged right after STT.",
      "Read-only Paytm settlement wins on mismatch — both figures are preserved, never silently overwritten.",
      "Merchant can log a sudden shock (e.g. Heavy Rain or Oil +₹40/L) and recalculate tomorrow's restock immediately.",
    ],
  },
  {
    id: 3,
    tag: "Chapter 3 of 5 · Jevolution-Inspired Survival Arena",
    time: "0:50 – 1:15",
    headline: "Before touching real vendors, we stress-test Ramesh's plan across 50 stalls over 30 days.",
    subline: "A seeded, reproducible pixel-map Bengaluru market comparing Do Nothing vs Saathi Plan under identical rain, oil-spike, and credit shocks.",
    tab: "arena",
    cta: "Launch Live 50-Stall Survival Arena",
    icon: Flame,
    metrics: [
      { label: "Saathi Plan Survival", value: "74 / 100 bad months" },
      { label: "Do Nothing Baseline", value: "26 / 100 bad months" },
      { label: "Live Compute Time", value: "~65 ms (deterministic)" },
    ],
    bullets: [
      "Watch 50 pixel-art Indian thelas across 4 Bengaluru food streets with KR Market Mandi, Gas Cylinders, Namma Metro, autos & peer signals (! + > ?).",
      "Inspect exact rupee-by-rupee causal explainability (Stockout Sales Protected, Perishable Stock Saved, Late Fees Avoided) and test ANY real-world shock.",
      "Strictly labelled offline simulation — not a prediction, not a credit score, never sent to any partner.",
    ],
  },
  {
    id: 4,
    tag: "Chapter 4 of 5 · Community Merchant Knowledge Graph",
    time: "1:15 – 1:35",
    headline: "One anonymized oil-spike or bajji-demand signal helps an entire food street prepare early.",
    subline: "Interactive React Flow knowledge graph connecting Bengaluru zones, shared ingredient/shock signals, and proven survival habits.",
    tab: "community",
    cta: "Explore Community Knowledge Graph",
    icon: Network,
    metrics: [
      { label: "Privacy Threshold", value: "≥20 stalls / zone" },
      { label: "Partner Inbox (No Consent)", value: "Empty & logged" },
      { label: "PII Exposed to Peers", value: "Zero (pooled only)" },
    ],
    bullets: [
      "3 anonymized Koramangala stalls reporting an oil jump warn BTM & neighboring carts 12 hours before morning mandi.",
      "Pooled HSR evening bajji margin insights power Lakshmi's Kannada bell reminder.",
      "DPDP-compliant by construction: individual rupee figures never leave the vendor's private ledger.",
    ],
  },
  {
    id: 5,
    tag: "Chapter 5 of 5 · AI Brain, Guardrails & 30-Day Pilot",
    time: "1:35 – 2:00",
    headline: "Remove the AI and the product breaks — keep the AI and deterministic code guards every rupee.",
    subline: "Inspect our 0.86M-parameter trained decision model, append-only audit trace, live AI-Off switch, and falsifiable Bengaluru pilot.",
    tab: "ops",
    cta: "Inspect Operator Console & AI-Off Switch",
    icon: Cpu,
    metrics: [
      { label: "In-Repo Decision Model", value: "0.86M params (<1ms)" },
      { label: "Prompt Injections Blocked", value: "6 / 6 (100%)" },
      { label: "Pilot Kill Metric (Wk 4)", value: "≥40% prove / <20% kill" },
    ],
    bullets: [
      "Flip AI OFF in the Operator Console to watch the vendor phone degrade into a blank manual form.",
      "Partner offers are strictly mock & partner-decided (never 'approved' or 'eligible'); payment proposals expire in 10 min with zero money moved.",
      "Smallest pilot: 25 Bengaluru food vendors, 30 days — measured on 4-of-7 weekly voice-close retention.",
    ],
  },
];

/** Clean 5-Chapter User Story Walkthrough (ONLY shown when Judge View is toggled ON). */
const VIDEO_SRC = "/api/media/explainer.mp4";
const SPEEDS = [1, 1.5, 2];

/** Inline player for the 60-second explainer: fills the space under the field photos and plays in place. */
const InlinePlayer: React.FC = () => {
  const ref = useRef<HTMLVideoElement>(null);
  const [started, setStarted] = useState(false);
  const [speed, setSpeed] = useState(1);
  const play = () => {
    const v = ref.current;
    if (!v) return;
    v.playbackRate = speed;
    v.play();
    setStarted(true);
  };
  const pick = (r: number) => {
    setSpeed(r);
    if (ref.current) ref.current.playbackRate = r;
  };
  return (
    <div className="flex w-full flex-col gap-3">
      <div className="relative aspect-video w-full overflow-hidden rounded-xl bg-slate-950 shadow-lg ring-1 ring-slate-800">
        <video
          ref={ref}
          src={VIDEO_SRC}
          poster="/video/explainer-poster.jpg"
          preload="metadata"
          playsInline
          controls={started}
          onPlay={() => setStarted(true)}
          onLoadedMetadata={() => ref.current && (ref.current.playbackRate = speed)}
          className="absolute inset-0 h-full w-full object-contain"
        />
        {!started && (
          <button onClick={play} aria-label="Play the 60-second story" className="group absolute inset-0 flex items-center justify-center bg-black/30 transition hover:bg-black/20">
            <span className="flex h-20 w-20 items-center justify-center rounded-full bg-white/95 shadow-2xl ring-4 ring-white/30 transition group-hover:scale-105">
              <Play className="ml-1 h-9 w-9 fill-paytm-navy text-paytm-navy" />
            </span>
            <span className="absolute bottom-3 left-4 rounded-md bg-black/60 px-2 py-1 text-xs font-bold text-white">Street Saathi in 60 seconds · 1:00</span>
          </button>
        )}
        <div className="absolute right-3 top-3 flex gap-1 rounded-lg bg-black/55 p-1">
          {SPEEDS.map((r) => (
            <button
              key={r}
              onClick={() => pick(r)}
              className={`rounded-md px-2 py-0.5 text-xs font-extrabold ${speed === r ? "bg-amber-400 text-slate-900" : "text-white hover:bg-white/20"}`}
            >
              {r}×
            </button>
          ))}
        </div>
      </div>
      <div className="rounded-xl border border-sky-100 bg-sky-50/70 px-3.5 py-2.5 text-xs text-slate-700">
        <p className="font-bold text-paytm-navy">From Bengaluru streets to working prototype</p>
        <p className="mt-0.5 leading-relaxed text-slate-600">
          Click any field photo on the left to inspect full-size, or watch the 60-second walkthrough above. Every screen in this prototype maps directly to a pain reported at these carts.
        </p>
      </div>
    </div>
  );
};

export const JudgeOverview: React.FC<Props> = ({ onOpenFeature }) => {
  const [idx, setIdx] = useState(0);
  const [lightbox, setLightbox] = useState<(typeof FIELD_PHOTOS)[number] | null>(null);
  const ch = CHAPTERS[idx];
  const Icon = ch.icon;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setLightbox(null);
        return;
      }
      if (lightbox) return;
      if (e.key === "ArrowRight") setIdx((i) => Math.min(CHAPTERS.length - 1, i + 1));
      else if (e.key === "ArrowLeft") setIdx((i) => Math.max(0, i - 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lightbox]);

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-4 py-2 lg:h-full lg:overflow-y-auto lg:pr-1">
      {/* Top Progress Strip + Chapter Dots */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="rounded-full bg-paytm-navy px-2.5 py-1 font-mono text-[11px] font-bold text-white">
            {ch.time}
          </span>
          <span className="text-xs font-bold uppercase tracking-wide text-paytm-navy">{ch.tag}</span>
        </div>

        <div className="flex items-center gap-1.5">
          {CHAPTERS.map((c, i) => (
            <button
              key={c.id}
              onClick={() => setIdx(i)}
              className={`h-2.5 rounded-full transition-all ${
                i === idx ? "w-8 bg-paytm-navy" : "w-2.5 bg-slate-300 hover:bg-slate-400"
              }`}
              title={c.tag}
            />
          ))}
        </div>
      </div>

      {/* Main Story Card */}
      <div className="flex flex-1 flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-3xl">
              <h2 className="text-2xl font-extrabold leading-snug text-slate-900">{ch.headline}</h2>
              <p className="mt-1.5 text-sm text-slate-600">{ch.subline}</p>
            </div>
            <button
              onClick={() => onOpenFeature(ch.tab)}
              className="flex shrink-0 items-center gap-2 rounded-xl bg-paytm-navy px-4 py-2.5 text-xs font-extrabold text-white shadow-sm transition hover:brightness-110"
            >
              <Icon className="h-4 w-4 text-paytm-cyan" />
              {ch.cta}
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>

          {/* 3 Clean Key Metrics */}
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            {ch.metrics.map((m, i) => (
              <div key={i} className="rounded-xl border border-slate-100 bg-slate-50 px-4 py-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{m.label}</p>
                <p className="mt-0.5 text-lg font-extrabold text-paytm-navy">{m.value}</p>
              </div>
            ))}
          </div>

          {/* Chapter 1 shows Large Real Bengaluru Field Photos + 60s Inline Explainer; Chapters 2-5 show 3 crisp story beats */}
          {idx === 0 ? (
            <div className="mt-5 grid items-start gap-5 lg:grid-cols-12">
              <div className="grid gap-3.5 sm:grid-cols-2 lg:col-span-7">
                {FIELD_PHOTOS.map((p, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setLightbox(p)}
                    className="group overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 text-left shadow-sm transition hover:border-paytm-cyan hover:shadow-md"
                  >
                    <div className="relative h-48 w-full overflow-hidden bg-slate-200 sm:h-52">
                      <img
                        src={p.img}
                        alt={p.title}
                        className="h-full w-full object-cover object-[center_22%] transition duration-300 group-hover:scale-105"
                      />
                      <span className="absolute right-2.5 top-2.5 flex items-center gap-1 rounded-full bg-slate-900/70 px-2 py-1 text-[10px] font-bold text-white opacity-85 transition group-hover:bg-paytm-navy group-hover:opacity-100">
                        <Maximize2 className="h-3 w-3" /> Zoom
                      </span>
                    </div>
                    <div className="px-3.5 py-2.5">
                      <p className="text-sm font-extrabold text-slate-900">{p.title}</p>
                      <p className="mt-0.5 text-xs leading-snug text-slate-600">{p.note}</p>
                    </div>
                  </button>
                ))}
              </div>
              <div className="lg:col-span-5">
                <InlinePlayer />
              </div>
            </div>
          ) : (
            <div className="mt-5 space-y-2.5">
              {ch.bullets.map((b, i) => (
                <div key={i} className="flex items-start gap-2.5 rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-700">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  <span>{b}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Bottom Prev / Next Story Controls (Cleanly separated, never overlaps photos) */}
        <div className="mt-6 flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
          <button
            disabled={idx === 0}
            onClick={() => setIdx((i) => Math.max(0, i - 1))}
            className="flex items-center gap-2 rounded-xl border-2 border-slate-300 bg-white px-5 py-3 text-sm font-extrabold text-slate-800 shadow-sm transition hover:border-paytm-navy hover:bg-slate-50 active:scale-95 disabled:opacity-40"
          >
            <ChevronLeft className="h-5 w-5" /> Previous
          </button>

          <span className="text-xs font-semibold text-slate-500">
            Chapter {idx + 1} of {CHAPTERS.length} · ← / → keys
          </span>

          {idx < CHAPTERS.length - 1 ? (
            <button
              onClick={() => setIdx((i) => Math.min(CHAPTERS.length - 1, i + 1))}
              className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-paytm-navy to-[#0074a8] px-7 py-3 text-sm font-black text-white shadow-lg ring-2 ring-amber-400 transition hover:brightness-110 active:scale-95"
            >
              Next Chapter <ChevronRight className="h-5 w-5 text-amber-300" />
            </button>
          ) : (
            <button
              onClick={() => onOpenFeature("vendor")}
              className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-7 py-3 text-sm font-black text-white shadow-lg ring-2 ring-emerald-300 transition hover:brightness-110 active:scale-95"
            >
              Launch Live Prototype <ArrowRight className="h-5 w-5" />
            </button>
          )}
        </div>
      </div>

      {/* Full-size Photo Lightbox Modal */}
      {lightbox && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-sm"
          onClick={() => setLightbox(null)}
        >
          <div
            className="relative max-h-[90vh] w-full max-w-4xl overflow-hidden rounded-2xl bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setLightbox(null)}
              aria-label="Close photo"
              className="absolute right-3 top-3 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-slate-900/75 text-white transition hover:bg-slate-900"
            >
              <X className="h-5 w-5" />
            </button>
            <div className="bg-slate-950">
              <img src={lightbox.img} alt={lightbox.title} className="mx-auto max-h-[72vh] w-full object-contain" />
            </div>
            <div className="px-5 py-4">
              <p className="text-base font-extrabold text-paytm-navy">{lightbox.title}</p>
              <p className="mt-1 text-sm text-slate-600">{lightbox.note}</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
