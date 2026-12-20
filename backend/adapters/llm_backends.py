"""Live model backends (Gemini direct, OpenRouter, local Ollama, Sarvam) plus in-process provider health stats.

`language.py` decides *what* to ask; this module decides *who* answers and records how each
provider behaves (success rate, latency, last error) so the Operator Console can show uptime.
"""

from __future__ import annotations

import base64
import json
import os
import re
import subprocess
import threading
import time
from collections import deque
from dataclasses import dataclass, field
from typing import Any

import httpx

from backend.config import get_settings

OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions"
USD_TO_INR = 86.0


# --------------------------------------------------------------------------------------
# Provider health tracking
# --------------------------------------------------------------------------------------

@dataclass
class _ProviderStats:
    calls: int = 0
    failures: int = 0
    last_ok_at: float | None = None
    last_error_at: float | None = None
    last_error: str | None = None
    latencies_ms: deque = field(default_factory=lambda: deque(maxlen=200))
    recent: deque = field(default_factory=lambda: deque(maxlen=50))  # (ts, ok, latency_ms)


_STATS: dict[str, _ProviderStats] = {}
_LOCK = threading.Lock()
_STARTED_AT = time.time()


def record_call(provider: str, ok: bool, latency_ms: int, error: str | None = None, *, exc: BaseException | None = None,
                model: str | None = None, tokens_in: int = 0, tokens_out: int = 0, cost_inr: float = 0.0) -> None:
    from backend.observability import telemetry

    telemetry.log_model_call(provider, ok, latency_ms, model=model, error=exc, tokens_in=tokens_in, tokens_out=tokens_out, cost_inr=cost_inr)
    with _LOCK:
        s = _STATS.setdefault(provider, _ProviderStats())
        s.calls += 1
        now = time.time()
        s.recent.append((now, ok, latency_ms))
        if ok:
            s.last_ok_at = now
            s.latencies_ms.append(latency_ms)
        else:
            s.failures += 1
            s.last_error_at = now
            s.last_error = (error or "error")[:200]


def _pct(values: list[int], p: float) -> int | None:
    if not values:
        return None
    vals = sorted(values)
    return vals[min(len(vals) - 1, int(round(p * (len(vals) - 1))))]


def _local_speech_installed() -> dict[str, bool]:
    from backend.adapters import local_speech

    return {"local_stt": local_speech.stt_installed(), "local_tts": local_speech.tts_installed()}


def provider_stats_snapshot() -> dict[str, Any]:
    settings = get_settings()
    configured = {
        "gemini": bool(settings.google_api_key),
        "openrouter": bool(settings.openrouter_api_key),
        "sarvam": bool(settings.sarvam_api_key),
        "bedrock": bedrock_configured(),
        "ollama": ollama_available(),
        **_local_speech_installed(),
    }
    models = {
        "gemini": settings.gemini_model,
        "openrouter": settings.openrouter_model,
        "ollama": settings.ollama_model,
        "local_stt": "whisper-base (int8, on-device)",
        "local_tts": "piper hi_IN-pratham-medium (on-device)",
        "sarvam": settings.sarvam_stt_model,
        "bedrock": os.getenv("BEDROCK_MODEL_ID"),
    }
    out: dict[str, Any] = {}
    with _LOCK:
        names = set(configured) | set(_STATS)
        for name in sorted(names):
            s = _STATS.get(name, _ProviderStats())
            lat = list(s.latencies_ms)
            out[name] = {
                "configured": configured.get(name, True),
                "model": models.get(name),
                "calls": s.calls,
                "failures": s.failures,
                "success_rate_pct": round(100 * (s.calls - s.failures) / s.calls, 1) if s.calls else None,
                "p50_latency_ms": _pct(lat, 0.5),
                "p95_latency_ms": _pct(lat, 0.95),
                "last_ok_at": s.last_ok_at,
                "last_error_at": s.last_error_at,
                "last_error": s.last_error,
                "recent": [{"ts": ts, "ok": ok, "latency_ms": ms} for ts, ok, ms in s.recent],
            }
    return {"server_started_at": _STARTED_AT, "server_uptime_s": int(time.time() - _STARTED_AT), "providers": out}


# --------------------------------------------------------------------------------------
# Backend selection
# --------------------------------------------------------------------------------------

_OLLAMA_CHECK: dict[str, Any] = {"at": 0.0, "ok": False}


def ollama_available() -> bool:
    """True if a local Ollama server answers; cached for 10 s so it is cheap to call per request."""
    now = time.time()
    if now - _OLLAMA_CHECK["at"] < 10:
        return _OLLAMA_CHECK["ok"]
    try:
        ok = httpx.get(f"{get_settings().ollama_url}/api/tags", timeout=0.5).status_code == 200
    except Exception:
        ok = False
    _OLLAMA_CHECK.update(at=now, ok=ok)
    return ok


def resolve_live_backend(requested: str | None) -> str | None:
    """Pick the live LLM backend for a requested provider name, or None for offline modes.

    The requested backend wins if its key is set; otherwise any configured backend is used,
    so a demo with only an OpenRouter key (or only a Gemini key) still runs live.
    """
    if requested in {"fallback_local", "cached_replay"}:
        return None
    if requested == "ollama":
        # Local model only when explicitly chosen: never silently swap a cloud call for it.
        return "ollama" if ollama_available() else None
    settings = get_settings()
    available = {"gemini": bool(settings.google_api_key), "openrouter": bool(settings.openrouter_api_key)}
    if requested == "bedrock" and bedrock_configured():
        return "bedrock"
    if requested in available and available[requested]:
        return requested
    for name in ("gemini", "openrouter"):
        if available[name]:
            return name
    return None


@dataclass
class BackendResult:
    data: dict[str, Any]
    provider: str
    model: str
    tokens_in: int = 0
    tokens_out: int = 0
    cost_inr: float = 0.0
    latency_ms: int = 0


def _parse_json_text(text: str) -> dict[str, Any]:
    text = text.strip()
    fenced = re.match(r"^```(?:json)?\s*(.*?)\s*```$", text, re.S)
    if fenced:
        text = fenced.group(1)
    return json.loads(text)


def _timed(provider: str, fn, model: str | None = None, record_success: bool = True):
    """Run one provider call. Failures are always recorded; a success is recorded here unless the
    caller records it itself once it knows the token counts and cost."""
    t0 = time.perf_counter()
    try:
        result = fn()
    except Exception as e:
        record_call(provider, False, int((time.perf_counter() - t0) * 1000), f"{type(e).__name__}: {e}", exc=e, model=model)
        raise
    latency_ms = int((time.perf_counter() - t0) * 1000)
    if record_success:
        record_call(provider, True, latency_ms, model=model)
    return result, latency_ms


# --------------------------------------------------------------------------------------
# Gemini (direct Google AI Studio API)
# --------------------------------------------------------------------------------------

_TTS_CACHE: dict[tuple[str, str], bytes] = {}
_TTS_LOCK = threading.Lock()
_TTS_USAGE = {"clips": 0, "audio_seconds": 0.0}


def tts_usage() -> dict[str, float]:
    return dict(_TTS_USAGE)
TTS_STYLE = {
    "hi": "Speak gently and warmly, like a friendly neighbour, in natural everyday Hindi",
    "kn": "Speak gently and warmly, like a friendly neighbour, in natural Kannada",
    "ta": "Speak gently and warmly, like a friendly neighbour, in natural Tamil",
    "te": "Speak gently and warmly, like a friendly neighbour, in natural Telugu",
    "en": "Speak gently and warmly, like a friendly neighbour, with an Indian English accent",
}


def gemini_tts_wav(text: str, lang: str = "hi", voice: str = "Kore", timeout_s: float = 30.0) -> bytes:
    """Natural spoken readback via Gemini TTS; returns a 24 kHz mono WAV. Cached per (text, language)."""
    key = (text, lang)
    with _TTS_LOCK:
        if key in _TTS_CACHE:
            return _TTS_CACHE[key]
    # Disk cache: the free tier allows ~10 voice clips a day, so a sentence is generated once and kept.
    import hashlib
    from pathlib import Path

    cache_dir = Path(__file__).resolve().parents[2] / "data" / "tts_cache"
    cache_file = cache_dir / (hashlib.sha256(f"{lang}|{voice}|{text}".encode()).hexdigest()[:24] + ".wav")
    if cache_file.exists():
        wav = cache_file.read_bytes()
        with _TTS_LOCK:
            _TTS_CACHE[key] = wav
        return wav
    settings = get_settings()
    if not settings.google_api_key:
        raise RuntimeError("Gemini key not configured")
    url = "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent"
    payload = {
        "contents": [{"parts": [{"text": f"{TTS_STYLE.get(lang, TTS_STYLE['en'])}: {text}"}]}],
        "generationConfig": {
            "responseModalities": ["AUDIO"],
            "speechConfig": {"voiceConfig": {"prebuiltVoiceConfig": {"voiceName": voice}}},
        },
    }
    t0 = time.perf_counter()
    try:
        r = httpx.post(url, headers={"x-goog-api-key": settings.google_api_key}, json=payload, timeout=timeout_s)
        r.raise_for_status()
        b64 = r.json()["candidates"][0]["content"]["parts"][0]["inlineData"]["data"]
    except Exception as e:  # noqa: BLE001
        record_call("gemini_tts", False, int((time.perf_counter() - t0) * 1000), f"{type(e).__name__}: {str(e)[:160]}",
                    exc=e, model="gemini-2.5-flash-preview-tts")
        raise
    record_call("gemini_tts", True, int((time.perf_counter() - t0) * 1000), model="gemini-2.5-flash-preview-tts")
    pcm = base64.b64decode(b64)
    import io, wave

    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(24000)
        w.writeframes(pcm)
    wav = buf.getvalue()
    _TTS_USAGE["clips"] += 1
    _TTS_USAGE["audio_seconds"] += len(pcm) / 48000  # 24 kHz, 16-bit mono
    try:
        cache_dir.mkdir(parents=True, exist_ok=True)
        cache_file.write_bytes(wav)
    except OSError:
        pass
    with _TTS_LOCK:
        if len(_TTS_CACHE) > 64:
            _TTS_CACHE.pop(next(iter(_TTS_CACHE)))
        _TTS_CACHE[key] = wav
    return wav


def _gemini_generate(parts: list[dict[str, Any]], system_instruction: str | None, temperature: float, timeout_s: float,
                     model: str | None = None) -> BackendResult:
    settings = get_settings()
    model = model or settings.gemini_model
    # Key goes in a header, never the URL, so httpx error messages (shown in the uptime panel) cannot leak it.
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
    headers = {"x-goog-api-key": settings.google_api_key}
    payload: dict[str, Any] = {
        "contents": [{"role": "user", "parts": parts}],
        "generationConfig": {"temperature": temperature, "responseMimeType": "application/json"},
    }
    if system_instruction:
        payload["system_instruction"] = {"parts": [{"text": system_instruction}]}

    def call():
        with httpx.Client(timeout=timeout_s) as client:
            resp = client.post(url, json=payload, headers=headers)
            resp.raise_for_status()
            body = resp.json()
        return _parse_json_text(body["candidates"][0]["content"]["parts"][0]["text"]), body.get("usageMetadata", {})

    (data, usage), latency_ms = _timed("gemini", call, model=model, record_success=False)
    tok_in = int(usage.get("promptTokenCount", 0))
    tok_out = int(usage.get("candidatesTokenCount", 0)) + int(usage.get("thoughtsTokenCount", 0))
    cost = tok_in * settings.input_token_cost_inr + tok_out * settings.output_token_cost_inr
    record_call("gemini", True, latency_ms, model=model, tokens_in=tok_in, tokens_out=tok_out, cost_inr=round(cost, 6))
    return BackendResult(data, "gemini", model, tok_in, tok_out, round(cost, 6), latency_ms)


# --------------------------------------------------------------------------------------
# OpenRouter (OpenAI-compatible chat completions; audio must be wav or mp3)
# --------------------------------------------------------------------------------------

def _openrouter_chat(content: list[dict[str, Any]] | str, system_instruction: str | None, temperature: float, timeout_s: float, model: str) -> BackendResult:
    settings = get_settings()
    messages: list[dict[str, Any]] = []
    if system_instruction:
        messages.append({"role": "system", "content": system_instruction})
    messages.append({"role": "user", "content": content})
    payload = {
        "model": model,
        "messages": messages,
        "temperature": temperature,
        "response_format": {"type": "json_object"},
        "usage": {"include": True},
    }
    headers = {
        "Authorization": f"Bearer {settings.openrouter_api_key}",
        "X-Title": "Street Saathi",
    }

    def call():
        with httpx.Client(timeout=timeout_s) as client:
            resp = client.post(OPENROUTER_URL, json=payload, headers=headers)
            resp.raise_for_status()
            body = resp.json()
        if "error" in body:
            raise RuntimeError(str(body["error"])[:200])
        return _parse_json_text(body["choices"][0]["message"]["content"]), body.get("usage", {})

    (data, usage), latency_ms = _timed("openrouter", call, model=model, record_success=False)
    tok_in = int(usage.get("prompt_tokens", 0))
    tok_out = int(usage.get("completion_tokens", 0))
    if usage.get("cost") is not None:
        cost = float(usage["cost"]) * USD_TO_INR
    else:
        cost = tok_in * settings.input_token_cost_inr + tok_out * settings.output_token_cost_inr
    record_call("openrouter", True, latency_ms, model=model, tokens_in=tok_in, tokens_out=tok_out, cost_inr=round(cost, 6))
    return BackendResult(data, "openrouter", model, tok_in, tok_out, round(cost, 6), latency_ms)


def convert_to_wav(audio_bytes: bytes, mime_type: str) -> bytes:
    """Convert browser audio (webm/ogg/m4a) to 16 kHz mono wav in memory via ffmpeg pipes (no temp files)."""
    if "wav" in (mime_type or ""):
        return audio_bytes
    proc = subprocess.run(
        ["ffmpeg", "-hide_banner", "-loglevel", "error", "-i", "pipe:0", "-ac", "1", "-ar", "16000", "-f", "wav", "pipe:1"],
        input=audio_bytes,
        capture_output=True,
        timeout=20,
    )
    if proc.returncode != 0 or not proc.stdout:
        raise RuntimeError(f"ffmpeg conversion failed: {proc.stderr.decode(errors='ignore')[:200]}")
    return proc.stdout


# --------------------------------------------------------------------------------------
# Ollama (local edge model on this laptop)
# --------------------------------------------------------------------------------------

def _ollama_chat(prompt: str, system_instruction: str | None, temperature: float, timeout_s: float, model: str | None = None) -> BackendResult:
    settings = get_settings()
    model = model or settings.ollama_model
    messages = ([{"role": "system", "content": system_instruction}] if system_instruction else []) + [
        {"role": "user", "content": prompt}
    ]
    payload = {
        "model": model,
        "messages": messages,
        "format": "json",
        "stream": False,
        "keep_alive": "2m",  # free VRAM/RAM soon after the demo goes idle
        "options": {"temperature": temperature, "num_thread": settings.ollama_num_thread, "num_ctx": 2048},
    }

    def call():
        with httpx.Client(timeout=timeout_s) as client:
            resp = client.post(f"{settings.ollama_url}/api/chat", json=payload)
            resp.raise_for_status()
            return resp.json()

    body, latency_ms = _timed("ollama", call, model=model)
    return BackendResult(
        _parse_json_text(body["message"]["content"]),
        "ollama",
        model,
        tokens_in=int(body.get("prompt_eval_count") or 0),
        tokens_out=int(body.get("eval_count") or 0),
        cost_inr=0.0,
        latency_ms=latency_ms,
    )


# --------------------------------------------------------------------------------------
# Public entry points used by language.py
# --------------------------------------------------------------------------------------

# --------------------------------------------------------------------------------------
# Amazon Bedrock (paid from AWS credits; optional, on when BEDROCK_MODEL_ID is set)
# --------------------------------------------------------------------------------------

# USD per 1M tokens (input, output) for the models we expect to use; unknown models cost-estimate as Nova Lite.
BEDROCK_PRICES = {"nova-micro": (0.035, 0.14), "nova-lite": (0.06, 0.24), "nova-pro": (0.8, 3.2)}


def bedrock_configured() -> bool:
    import os

    if not os.getenv("BEDROCK_MODEL_ID"):
        return False
    try:
        import boto3  # noqa: F401
    except ImportError:
        return False
    return True


def _bedrock_converse(prompt: str, system_instruction: str | None, temperature: float, timeout_s: float) -> BackendResult:
    import os

    import boto3
    from botocore.config import Config

    model = os.environ["BEDROCK_MODEL_ID"]
    client = boto3.client(
        "bedrock-runtime",
        region_name=os.getenv("BEDROCK_REGION") or os.getenv("AWS_REGION") or "ap-south-1",
        config=Config(read_timeout=timeout_s, connect_timeout=5, retries={"max_attempts": 1}),
    )

    def call():
        kwargs: dict[str, Any] = {
            "modelId": model,
            "messages": [{"role": "user", "content": [{"text": prompt + "\nReturn ONLY a JSON object."}]}],
            "inferenceConfig": {"temperature": temperature, "maxTokens": 1200},
        }
        if system_instruction:
            kwargs["system"] = [{"text": system_instruction}]
        resp = client.converse(**kwargs)
        text = "".join(part.get("text", "") for part in resp["output"]["message"]["content"])
        return _parse_json_text(text), resp.get("usage", {})

    (data, usage), latency_ms = _timed("bedrock", call, model=model, record_success=False)
    tok_in, tok_out = int(usage.get("inputTokens", 0)), int(usage.get("outputTokens", 0))
    price = next((v for k, v in BEDROCK_PRICES.items() if k in model), BEDROCK_PRICES["nova-lite"])
    cost = (tok_in * price[0] + tok_out * price[1]) / 1e6 * USD_TO_INR
    record_call("bedrock", True, latency_ms, model=model, tokens_in=tok_in, tokens_out=tok_out, cost_inr=round(cost, 6))
    return BackendResult(data, "bedrock", model, tok_in, tok_out, round(cost, 6), latency_ms)


def fallback_chain(backend: str) -> list[tuple[str, str | None]]:
    """Ordered (backend, model) attempts for one request.

    1. the chosen backend, twice (a Gemini 503 is usually momentary);
    2. Gemini's lighter models from GEMINI_FALLBACK_MODELS: same key and project, but each model
       has its own quota, so a daily limit on 2.5 Flash does not stop the close;
    3. Amazon Bedrock (Nova Lite) when BEDROCK_MODEL_ID is set: fast, paid from AWS credits;
    4. any other configured provider (OpenRouter's free model, slow).
    One project and one key per provider: we do not rotate keys to get around free-tier limits.
    """
    import os

    chain: list[tuple[str, str | None]] = [(backend, None), (backend, None)]
    if resolve_live_backend("gemini") == "gemini":
        for m in [m.strip() for m in os.getenv("GEMINI_FALLBACK_MODELS", "gemini-3.1-flash-lite").split(",") if m.strip()]:
            if m != get_settings().gemini_model:
                chain.append(("gemini", m))
    # Bedrock (fast, paid from AWS credits) before the free OpenRouter model, whose answers take 8-32 s.
    if backend != "bedrock" and bedrock_configured():
        chain.append(("bedrock", None))
    for b in ("gemini", "openrouter"):
        if b != backend and resolve_live_backend(b) == b:
            chain.append((b, None))
    return chain


def call_llm_json(prompt: str, system_instruction: str, backend: str, timeout_s: float = 15.0, temperature: float = 0.1,
                  model: str | None = None) -> BackendResult:
    if backend == "gemini":
        return _gemini_generate([{"text": prompt}], system_instruction, temperature, timeout_s, model=model)
    if backend == "openrouter":
        return _openrouter_chat(prompt, system_instruction, temperature, timeout_s, get_settings().openrouter_model)
    if backend == "bedrock":
        return _bedrock_converse(prompt, system_instruction, temperature, timeout_s)
    if backend == "ollama":
        # Local small models are slower to load cold; give them longer.
        return _ollama_chat(prompt, system_instruction, temperature, max(timeout_s, 60.0))
    raise ValueError(f"Unknown live backend: {backend}")


def transcribe_with_llm(audio_bytes: bytes, mime_type: str, instruction: str, backend: str, timeout_s: float = 25.0,
                        model: str | None = None) -> BackendResult:
    if backend == "gemini":
        b64 = base64.b64encode(audio_bytes).decode("ascii")
        return _gemini_generate(
            [{"text": instruction}, {"inline_data": {"mime_type": mime_type, "data": b64}}], None, 0.0, timeout_s, model=model
        )
    if backend == "openrouter":
        wav = convert_to_wav(audio_bytes, mime_type)
        content = [
            {"type": "text", "text": instruction},
            {"type": "input_audio", "input_audio": {"data": base64.b64encode(wav).decode("ascii"), "format": "wav"}},
        ]
        settings = get_settings()
        return _openrouter_chat(content, None, 0.0, timeout_s, settings.openrouter_stt_model or settings.openrouter_model)
    raise ValueError(f"Unknown live backend: {backend}")


def transcribe_with_sarvam(audio_bytes: bytes, mime_type: str, language: str, timeout_s: float = 20.0) -> BackendResult:
    settings = get_settings()
    lang_map = {"hi": "hi-IN", "kn": "kn-IN", "ta": "ta-IN", "te": "te-IN", "en": "en-IN"}

    def call():
        with httpx.Client(timeout=timeout_s) as client:
            resp = client.post(
                "https://api.sarvam.ai/speech-to-text",
                headers={"api-subscription-key": settings.sarvam_api_key},
                files={"file": ("close.webm", audio_bytes, mime_type)},
                data={"language_code": lang_map.get(language, "hi-IN"), "model": settings.sarvam_stt_model},
            )
            resp.raise_for_status()
            return resp.json()

    body, latency_ms = _timed("sarvam", call, model=settings.sarvam_stt_model)
    return BackendResult(
        {"transcript": body.get("transcript", ""), "confidence": 0.90},
        "sarvam",
        settings.sarvam_stt_model,
        cost_inr=round(settings.audio_second_cost_inr * 15, 6),
        latency_ms=latency_ms,
    )


def probe_backends() -> dict[str, Any]:
    """Send a tiny JSON request to each configured LLM backend and report ok/latency."""
    results: dict[str, Any] = {}
    settings = get_settings()
    for name, configured in (
        ("gemini", bool(settings.google_api_key)),
        ("openrouter", bool(settings.openrouter_api_key)),
        ("ollama", ollama_available()),
    ):
        if not configured:
            results[name] = {"configured": False}
            continue
        try:
            r = call_llm_json('Reply with JSON {"ok": true}', "You are a health check. Return only JSON.", name, timeout_s=10.0 if name != "ollama" else 60.0, temperature=0.0)
            results[name] = {"configured": True, "ok": bool(r.data.get("ok", True)), "latency_ms": r.latency_ms, "model": r.model}
        except Exception as e:
            results[name] = {"configured": True, "ok": False, "error": f"{type(e).__name__}: {str(e)[:150]}"}
    return results
