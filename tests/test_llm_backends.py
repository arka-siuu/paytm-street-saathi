"""OpenRouter / Gemini backend selection, audio conversion and provider health stats (HTTP mocked)."""

from __future__ import annotations

import base64
import json
import shutil
import subprocess

import httpx
import pytest

from backend.adapters import llm_backends
from backend.adapters.language import extract_close_record, transcribe_audio_bytes


@pytest.fixture(autouse=True)
def clean_env(monkeypatch):
    for k in ("GOOGLE_API_KEY", "OPENROUTER_API_KEY", "SARVAM_API_KEY", "OPENROUTER_MODEL", "OPENROUTER_STT_MODEL"):
        monkeypatch.delenv(k, raising=False)
    llm_backends._STATS.clear()


def _mock_http(monkeypatch, handler):
    real_client = httpx.Client
    monkeypatch.setattr(
        llm_backends.httpx, "Client",
        lambda timeout=None, **kw: real_client(transport=httpx.MockTransport(handler), timeout=timeout),
    )


def _openrouter_reply(content: dict, cost: float = 0.00001) -> httpx.Response:
    return httpx.Response(200, json={
        "choices": [{"message": {"content": json.dumps(content)}}],
        "usage": {"prompt_tokens": 120, "completion_tokens": 40, "cost": cost},
    })


def test_resolve_backend_prefers_requested_then_any_configured(monkeypatch):
    assert llm_backends.resolve_live_backend("gemini") is None
    monkeypatch.setenv("OPENROUTER_API_KEY", "sk-or-test")
    assert llm_backends.resolve_live_backend("gemini") == "openrouter"  # only OpenRouter configured
    monkeypatch.setenv("GOOGLE_API_KEY", "g-test")
    assert llm_backends.resolve_live_backend("gemini") == "gemini"
    assert llm_backends.resolve_live_backend("openrouter") == "openrouter"
    assert llm_backends.resolve_live_backend("fallback_local") is None
    assert llm_backends.resolve_live_backend("cached_replay") is None


def test_openrouter_extraction_request_shape_and_stats(monkeypatch):
    monkeypatch.setenv("OPENROUTER_API_KEY", "sk-or-test")
    seen = {}

    def handler(req: httpx.Request):
        seen["url"] = str(req.url)
        seen["auth"] = req.headers["authorization"]
        seen["body"] = json.loads(req.content)
        return _openrouter_reply({
            "cash_sales_inr": 1800, "digital_sales_claimed_inr": 1200,
            "purchases": [{"item": "oil and onion", "amount_inr": 900, "confidence": 0.9}],
            "purchases_total_inr": 900,
            "dues": [{"counterparty": "gas supplier", "amount_inr": 400, "direction": "owe", "confidence": 0.9}],
            "confidences": {"cash_sales": 0.95, "digital_sales_claimed": 0.9, "purchases": 0.9, "dues": 0.9, "overall": 0.9},
            "needs_followup": False, "followup_field": None, "followup_question": None,
            "detected_intent": None, "prompt_injection_detected": False,
        })

    _mock_http(monkeypatch, handler)
    rec, meta = extract_close_record("Aaj 1800 cash aaya, 1200 Paytm, tel pyaaz 900, gas 400 dena", "hi", provider_override="openrouter")

    assert seen["url"] == llm_backends.OPENROUTER_URL
    assert seen["auth"] == "Bearer sk-or-test"
    assert seen["body"]["model"] == "google/gemini-3.1-flash-lite"
    assert seen["body"]["response_format"] == {"type": "json_object"}
    assert rec.cash_sales_inr == 1800 and rec.purchases_total_inr == 900
    assert meta.provider == "openrouter" and not meta.is_fallback
    assert meta.cost_inr == pytest.approx(0.00001 * llm_backends.USD_TO_INR)

    stats = llm_backends.provider_stats_snapshot()["providers"]["openrouter"]
    assert stats["calls"] == 1 and stats["failures"] == 0 and stats["success_rate_pct"] == 100.0


def test_openrouter_failure_falls_back_and_never_leaks_key(monkeypatch):
    monkeypatch.setenv("OPENROUTER_API_KEY", "sk-or-SECRET")
    _mock_http(monkeypatch, lambda req: httpx.Response(429, json={"error": "rate limited"}))

    rec, meta = extract_close_record("Aaj 1800 cash aaya", "hi", provider_override="openrouter")
    assert meta.provider == "fallback_local" and meta.is_fallback  # deterministic parser took over
    assert rec.cash_sales_inr == 1800

    stats = llm_backends.provider_stats_snapshot()["providers"]["openrouter"]
    assert stats["failures"] == 1 and stats["success_rate_pct"] == 0.0
    assert "SECRET" not in json.dumps(stats)


def test_gemini_key_sent_in_header_not_url(monkeypatch):
    monkeypatch.setenv("GOOGLE_API_KEY", "g-SECRET")
    seen = {}

    def handler(req: httpx.Request):
        seen["url"] = str(req.url)
        seen["key"] = req.headers.get("x-goog-api-key")
        return httpx.Response(500, json={"error": "boom"})

    _mock_http(monkeypatch, handler)
    with pytest.raises(httpx.HTTPStatusError):
        llm_backends.call_llm_json("hi", "sys", "gemini")
    assert "g-SECRET" not in seen["url"] and seen["key"] == "g-SECRET"
    assert "SECRET" not in json.dumps(llm_backends.provider_stats_snapshot())


@pytest.mark.skipif(shutil.which("ffmpeg") is None, reason="ffmpeg not installed")
def test_openrouter_audio_converts_webm_to_wav(monkeypatch):
    monkeypatch.setenv("OPENROUTER_API_KEY", "sk-or-test")
    webm = subprocess.run(
        ["ffmpeg", "-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "sine=frequency=440:duration=1",
         "-c:a", "libopus", "-f", "webm", "pipe:1"],
        capture_output=True, check=True,
    ).stdout
    seen = {}

    def handler(req: httpx.Request):
        seen["body"] = json.loads(req.content)
        return _openrouter_reply({"transcript": "aaj 1800 cash aaya", "confidence": 0.93})

    _mock_http(monkeypatch, handler)
    text, conf, meta = transcribe_audio_bytes(webm, "audio/webm;codecs=opus", "hi", provider_override="openrouter")

    audio_part = seen["body"]["messages"][-1]["content"][1]
    assert audio_part["type"] == "input_audio" and audio_part["input_audio"]["format"] == "wav"
    assert base64.b64decode(audio_part["input_audio"]["data"])[:4] == b"RIFF"
    assert text == "aaj 1800 cash aaya" and conf == pytest.approx(0.93)
    assert meta.provider == "openrouter_audio"


def test_placeholder_keys_are_treated_as_unset(monkeypatch):
    monkeypatch.setenv("GOOGLE_API_KEY", "your_gemini_api_key_here")
    assert llm_backends.resolve_live_backend("gemini") is None
