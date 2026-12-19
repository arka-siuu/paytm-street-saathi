/** Browser Web SpeechSynthesis (TTS) and SpeechRecognition (STT) helpers for low-cost Android phones. */

const LANG_BCP47: Record<string, string> = {
  hi: "hi-IN",
  kn: "kn-IN",
  ta: "ta-IN",
  te: "te-IN",
  en: "en-IN",
};

export function speakText(text: string, lang = "hi"): void {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = LANG_BCP47[lang] || "en-IN";
    utter.rate = 0.96;
    window.speechSynthesis.speak(utter);
  } catch {
    // Graceful no-op if browser blocks TTS
  }
}

// Natural voice from the API (Gemini TTS), fetched once per sentence and reused; browser voice if it fails.
const voiceCache = new Map<string, Promise<string | null>>();
let current: HTMLAudioElement | null = null;

function fetchVoice(text: string, lang: string): Promise<string | null> {
  const key = `${lang}|${text}`;
  let p = voiceCache.get(key);
  if (!p) {
    p = fetch("/api/speak", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, language: lang }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => (j ? `data:${j.mime_type};base64,${j.audio_base64}` : null))
      .catch(() => null);
    p.then((url) => {
      if (!url) voiceCache.delete(key); // retry next time instead of caching a failure
    });
    voiceCache.set(key, p);
  }
  return p;
}

/** Start generating the voice in the background so Listen plays instantly. */
export function prefetchVoice(text: string, lang = "hi"): void {
  if (text) void fetchVoice(text, lang);
}

/** Speak in the natural API voice; falls back to the browser voice. */
export async function speakNatural(text: string, lang = "hi"): Promise<void> {
  if (!text) return;
  current?.pause();
  window.speechSynthesis?.cancel();
  const url = await fetchVoice(text, lang);
  if (!url) return speakText(text, lang);
  current = new Audio(url);
  current.play().catch(() => speakText(text, lang));
}

export function playSoundboxChime(amountInr: number): void {
  // Web Audio pleasant UPI chime + Hindi Soundbox announcement
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (AudioCtx) {
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      osc.frequency.setValueAtTime(1174.66, ctx.currentTime + 0.12);
      gain.gain.setValueAtTime(0.18, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.36);
    }
  } catch {
    // ignore
  }
  setTimeout(() => {
    speakText(`Paytm par ${amountInr} rupaye prapt hue`, "hi");
  }, 320);
}

export function isWebSpeechSupported(): boolean {
  return typeof window !== "undefined" && Boolean((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);
}

export function startWebSpeech(
  lang: string,
  onResult: (transcript: string) => void,
  onError: (msg: string) => void,
  onEnd: () => void,
): (() => void) | null {
  const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
  if (!SR) {
    onError("Web Speech API not supported in this browser — use Audio Recording or Text/Clip fallback.");
    return null;
  }
  const rec = new SR();
  rec.lang = LANG_BCP47[lang] || "hi-IN";
  rec.interimResults = false;
  rec.maxAlternatives = 1;
  rec.onresult = (ev: any) => {
    const text = ev.results?.[0]?.[0]?.transcript || "";
    if (text) onResult(text);
  };
  rec.onerror = (ev: any) => onError(ev.error || "speech_error");
  rec.onend = () => onEnd();
  rec.start();
  return () => {
    try {
      rec.stop();
    } catch {
      // ignore
    }
  };
}

export function formatINR(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "—";
  return `₹${Math.round(n).toLocaleString("en-IN")}`;
}
