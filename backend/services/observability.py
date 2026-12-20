"""Observability board: everything the Observability tab shows, from data/telemetry.db and data/evals/."""

from __future__ import annotations

import json
import time
from pathlib import Path
from typing import Any

from backend.config import get_settings
from backend.observability import telemetry

WINDOWS = {"1h": 3600, "24h": 86400, "7d": 7 * 86400, "all": None}

# Targets we hold ourselves to; the tab shows each as met or missed.
SLOS = [
    {"name": "Live close p95", "kind": "span", "key": "close_pipeline · live", "metric": "p95_ms", "target": 8000, "unit": "ms"},
    {"name": "Live close p99", "kind": "span", "key": "close_pipeline · live", "metric": "p99_ms", "target": 15000, "unit": "ms"},
    {"name": "Gemini error rate", "kind": "model", "key": "gemini", "metric": "error_rate_pct", "target": 5, "unit": "%"},
    {"name": "Numbers grounded", "kind": "guard", "key": "number_validator", "metric": "pass_pct", "target": 100, "unit": "%", "higher": True},
]

GUARD_LABELS = {
    "number_validator": "Every ₹ in the reply was computed by code",
    "wording_guard": "No loan or approval wording",
    "injection_clean": "No prompt injection in the voice note",
    "live_extraction": "Understood by a live model (not the offline parser)",
    "ai_wording_accepted": "AI wording used (else checked template)",
    "no_followup_needed": "Closed without a follow-up question",
    "agent_check_evidence": "Enough days of evidence",
    "agent_check_numbers_traceable": "Every number traced to the ledger",
    "agent_check_wording": "No approval or guarantee wording",
    "agent_check_not_repeated": "Not a repeat of a handled one",
    "agent_check_consent": "Vendor consent to share (else: ask first)",
}


def _evals_dir() -> Path:
    """Results written on this machine (data/evals), else the snapshot shipped in the image (evals_snapshot/)."""
    local = get_settings().database_path.parent / "evals"
    if any(local.glob("*.json")):
        return local
    return Path(__file__).resolve().parents[2] / "evals_snapshot"


def _read_json(name: str) -> Any:
    p = _evals_dir() / name
    try:
        return json.loads(p.read_text())
    except (OSError, ValueError):
        return None


def _guardrails(since: float | None, mode: str = "live") -> list[dict[str, Any]]:
    rows = [r for r in telemetry.fetch("guard", since) if r["op"] == mode]
    out: dict[str, dict[str, Any]] = {}
    for r in rows:
        g = out.setdefault(r["name"], {"name": r["name"], "label": GUARD_LABELS.get(r["name"], r["name"]), "total": 0, "passed": 0})
        g["total"] += 1
        g["passed"] += r["ok"]
    for g in out.values():
        g["pass_pct"] = round(100 * g["passed"] / g["total"], 1) if g["total"] else None
    order = list(GUARD_LABELS)
    return sorted(out.values(), key=lambda g: order.index(g["name"]) if g["name"] in order else 99)


def _fallbacks(since: float | None) -> dict[str, Any]:
    rows = telemetry.fetch("model", since)
    by_model: dict[str, int] = {}
    for r in rows:
        if r["ok"]:
            key = f"{r['name']} · {r['model'] or '?'}"
            by_model[key] = by_model.get(key, 0) + 1
    retried = sum(1 for r in rows if (r["attempt"] or 1) > 1)
    saved = sum(1 for r in rows if (r["attempt"] or 1) > 1 and r["ok"])
    return {"answered_by": by_model, "retry_attempts": retried, "saved_by_fallback": saved}


def board(window: str = "all") -> dict[str, Any]:
    since = WINDOWS.get(window)
    providers = telemetry.grouped("model", "name", since)
    ops = telemetry.grouped("model", "model_op", since)
    spans = telemetry.grouped("span", "op", since)
    http = telemetry.grouped("http", "name", since)
    guards = _guardrails(since, "live")
    guards_offline = _guardrails(since, "offline")
    lookup = {"model": providers, "span": spans, "guard": {g["name"]: g for g in guards}}
    slos = []
    for s in SLOS:
        val = (lookup.get(s["kind"], {}).get(s["key"]) or {}).get(s["metric"])
        met = None if val is None else (val >= s["target"] if s.get("higher") else val <= s["target"])
        slos.append({**s, "value": val, "met": met})
    total_cost = round(sum(p["cost_inr"] for p in providers.values()), 4)
    closes = (spans.get("close_pipeline · live") or {}).get("count", 0)
    return {
        "window": window,
        "generated_at": time.time(),
        "totals": {
            "model_calls": sum(p["count"] for p in providers.values()),
            "model_errors": sum(p["errors"] for p in providers.values()),
            "closes": closes,
            "offline_closes": (spans.get("close_pipeline · offline") or {}).get("count", 0),
            "cost_inr": total_cost,
            "cost_per_close_inr": round(total_cost / closes, 4) if closes else None,
            "tokens": sum(p["tokens_in"] + p["tokens_out"] for p in providers.values()),
        },
        "slos": slos,
        "providers": providers,
        "operations": ops,
        "spans": spans,
        "http": dict(sorted(http.items(), key=lambda kv: -kv[1]["count"])[:12]),
        "guardrails": guards,
        "guardrails_offline": guards_offline,
        "agent_checks": _guardrails(since, "agents"),
        "fallbacks": _fallbacks(since),
        "evals": {
            "benchmark_offline": _read_json("benchmark_fallback_local.json"),
            "benchmark_live": _read_json("benchmark_gemini.json"),
            "golden": _read_json("golden_latest.json"),
            "deepeval": _read_json("deepeval_latest.json"),
            "ragas": _read_json("ragas_latest.json"),
            "load": _read_json("load_latest.json"),
        },
    }
