"""On-device speech models: Whisper base (speech-to-text) and Piper Hindi (text-to-speech).

Observability only: these power the operator console's AI Insights panel (zone/ops viewers).
The vendor phone always uses the API speech providers.

Both run on the laptop CPU with a capped thread count, load lazily, and report every call to the
same provider stats the Operator Console shows for cloud models. Model files live in ./models
(gitignored); see README for the download commands.

Learning loop: when enabled, words from confirmed closes (items, suppliers, common phrases) form a
vocabulary hint for Whisper. The hint never contains digits, so the model cannot copy amounts from
it, and a transcript that merely echoes the hint is rejected.
"""

from __future__ import annotations

import io
import re
import subprocess
import threading
import time
import wave
from functools import lru_cache
from pathlib import Path
from typing import Any

from backend.adapters.llm_backends import record_call
from backend.config import BASE_DIR

MODELS_DIR = BASE_DIR / "models"
STT_DIR = MODELS_DIR / "stt" / "whisper-base"
TTS_PATH = MODELS_DIR / "tts" / "hi_IN-pratham-medium.onnx"
CPU_THREADS = 4

STT_CARD = {
    "role": "Speech-to-text",
    "model": "whisper-base (int8)",
    "engine": "faster-whisper / CTranslate2, CPU",
    "parameters": 74_000_000,
    "parameters_source": "published model size",
    "files": STT_DIR,
}
TTS_CARD = {
    "role": "Text-to-speech",
    "model": "piper hi_IN-pratham-medium",
    "engine": "Piper / ONNX Runtime, CPU",
    "parameters": 15_650_459,
    "parameters_source": "counted from ONNX initializers",
    "files": TTS_PATH,
}

# Seed words every Hindi close uses; the learning loop adds vendor-specific words on top.
BASE_VOCAB: list[str] = []  # base wording lives in build_vocab_hint

_lock = threading.Lock()


def _size_mb(path: Path) -> float:
    if path.is_dir():
        return round(sum(f.stat().st_size for f in path.rglob("*") if f.is_file()) / 1e6, 1)
    return round(path.stat().st_size / 1e6, 1) if path.exists() else 0.0


def stt_installed() -> bool:
    return (STT_DIR / "model.bin").exists()


def tts_installed() -> bool:
    return TTS_PATH.exists()


@lru_cache(maxsize=1)
def _stt_model():
    from faster_whisper import WhisperModel

    return WhisperModel(str(STT_DIR), device="cpu", compute_type="int8", cpu_threads=CPU_THREADS)


@lru_cache(maxsize=1)
def _tts_voice():
    from piper import PiperVoice

    return PiperVoice.load(str(TTS_PATH))


def decode_to_pcm16k(audio_bytes: bytes) -> Any:
    """Any browser/phone audio to 16 kHz mono float32 samples (ffmpeg, no temp files)."""
    import numpy as np

    out = subprocess.run(
        ["ffmpeg", "-loglevel", "error", "-i", "pipe:0", "-f", "s16le", "-ac", "1", "-ar", "16000", "pipe:1"],
        input=audio_bytes, capture_output=True, check=True, timeout=30,
    ).stdout
    return np.frombuffer(out, dtype=np.int16).astype(np.float32) / 32768.0


def build_vocab_hint(terms: list[str]) -> str:
    """A digit-free example sentence in the vendors' style. Whisper copies style from its prompt,
    so a natural sentence gives cleaner output than a word list. Learned items and suppliers are
    slotted in as 'X aur Y ka liya' and 'Z wale ko dena hai'."""
    items = [t for t in terms if not t.endswith(" wale") and re.fullmatch(r"[a-z]+", t)][:8]
    suppliers = [t for t in terms if t.endswith(" wale")][:4]
    parts = ["Aaj kitne sau cash aaya, kuch hazaar Paytm pe aaya"]
    parts.append(f"{' aur '.join(items)} ka liya" if items else "saaman ka liya")
    for s in suppliers or ["supplier wale"]:
        parts.append(f"{s} ko dena hai")
    return ", ".join(parts) + "."


def _echoes_hint(text: str, hint: str) -> bool:
    """True when Whisper copied the hint instead of hearing speech (a known failure on unclear audio).
    The hint carries template-only words ('kitne', 'kuch', 'saaman') a vendor's close would not use."""
    words = set(re.findall(r"[a-z]+", text.lower()))
    return len(words & {"kitne", "kuch", "saaman"}) >= 2 or "supplier wale" in text.lower()


def transcribe_local(audio_bytes: bytes, language: str = "hi", vocab_terms: list[str] | None = None) -> dict[str, Any]:
    if not stt_installed():
        raise RuntimeError("Local STT model not installed (models/stt/whisper-base)")
    t0 = time.perf_counter()
    try:
        pcm = decode_to_pcm16k(audio_bytes)
        hint = build_vocab_hint(vocab_terms or []) if vocab_terms is not None else None
        with _lock:
            segs, _info = _stt_model().transcribe(
                pcm, language=language, beam_size=1, initial_prompt=hint, condition_on_previous_text=False
            )
            text = " ".join(s.text for s in segs).strip()
        echo = bool(hint) and _echoes_hint(text, hint)
        if echo:
            raise RuntimeError("Transcript only echoed the vocabulary hint; rejected")
    except Exception as e:
        record_call("local_stt", False, int((time.perf_counter() - t0) * 1000), f"{type(e).__name__}: {e}", exc=e, model="whisper-base")
        raise
    ms = int((time.perf_counter() - t0) * 1000)
    record_call("local_stt", True, ms, model="whisper-base")
    return {"transcript": text, "latency_ms": ms, "audio_s": round(len(pcm) / 16000, 2), "vocab_hint": hint}


def synthesize_local(text: str) -> tuple[bytes, dict[str, Any]]:
    if not tts_installed():
        raise RuntimeError("Local TTS model not installed (models/tts)")
    t0 = time.perf_counter()
    try:
        buf = io.BytesIO()
        with _lock, wave.open(buf, "wb") as w:
            _tts_voice().synthesize_wav(text, w)
        data = buf.getvalue()
        with wave.open(io.BytesIO(data)) as w:
            audio_s = w.getnframes() / w.getframerate()
    except Exception as e:
        record_call("local_tts", False, int((time.perf_counter() - t0) * 1000), f"{type(e).__name__}: {e}", exc=e, model="piper-hi")
        raise
    ms = int((time.perf_counter() - t0) * 1000)
    record_call("local_tts", True, ms, model="piper-hi")
    return data, {"latency_ms": ms, "audio_s": round(audio_s, 2), "real_time_factor": round(ms / 1000 / max(audio_s, 0.01), 3)}


def model_cards() -> list[dict[str, Any]]:
    cards = []
    for card, installed in ((STT_CARD, stt_installed()), (TTS_CARD, tts_installed())):
        c = {k: v for k, v in card.items() if k != "files"}
        c |= {"installed": installed, "size_mb": _size_mb(card["files"]), "cpu_threads": CPU_THREADS}
        cards.append(c)
    return cards
