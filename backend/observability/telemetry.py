"""Persistent telemetry for every model call, pipeline span and API request.

Kept in its own SQLite file (data/telemetry.db) so a demo reset, which rebuilds the app
database, never wipes the latency history. Writes are best effort: telemetry must never
break a vendor's close.
"""

from __future__ import annotations

import contextvars
import sqlite3
import threading
import time
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Iterator

import httpx

from backend.config import get_settings

SCHEMA = """
CREATE TABLE IF NOT EXISTS telemetry_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ts REAL NOT NULL,              -- unix seconds
    kind TEXT NOT NULL,            -- 'model' | 'span' | 'http'
    name TEXT NOT NULL,            -- provider (model calls), span name, or route
    model TEXT,
    op TEXT,                       -- extract | explain | transcribe | tts | stt_local | ...
    ok INTEGER NOT NULL,
    latency_ms REAL NOT NULL,
    status INTEGER,                -- HTTP status where there is one
    error_kind TEXT,               -- rate_limit | server | timeout | bad_output | client | other
    tokens_in INTEGER NOT NULL DEFAULT 0,
    tokens_out INTEGER NOT NULL DEFAULT 0,
    cost_inr REAL NOT NULL DEFAULT 0,
    attempt INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS ix_tel_kind_name_ts ON telemetry_events(kind, name, ts);
"""

_LOCK = threading.Lock()
_READY: set[str] = set()

# What the current model call is for, and which attempt it is (set by the callers in language.py).
CURRENT_OP: contextvars.ContextVar[str | None] = contextvars.ContextVar("CURRENT_OP", default=None)
CURRENT_ATTEMPT: contextvars.ContextVar[int] = contextvars.ContextVar("CURRENT_ATTEMPT", default=1)


def db_path() -> Path:
    import os

    override = os.getenv("TELEMETRY_DB_PATH")
    return Path(override) if override else get_settings().database_path.parent / "telemetry.db"


def connect() -> sqlite3.Connection:
    path = db_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(path), timeout=2)
    conn.row_factory = sqlite3.Row
    if str(path) not in _READY:
        conn.executescript(SCHEMA)
        _READY.add(str(path))
    return conn


@contextmanager
def op(name: str) -> Iterator[None]:
    token = CURRENT_OP.set(name)
    try:
        yield
    finally:
        CURRENT_OP.reset(token)


@contextmanager
def attempt(n: int) -> Iterator[None]:
    token = CURRENT_ATTEMPT.set(n)
    try:
        yield
    finally:
        CURRENT_ATTEMPT.reset(token)


def classify_error(e: BaseException | None) -> tuple[str | None, int | None]:
    """Map an exception to (error_kind, http_status)."""
    if e is None:
        return None, None
    if isinstance(e, httpx.HTTPStatusError):
        code = e.response.status_code
        if code == 429:
            return "rate_limit", code
        if code >= 500:
            return "server", code
        return "client", code
    if isinstance(e, httpx.TimeoutException):
        return "timeout", None
    if isinstance(e, (ValueError, KeyError, IndexError)):  # includes JSONDecodeError
        return "bad_output", None
    return "other", None


def log(
    kind: str,
    name: str,
    ok: bool,
    latency_ms: float,
    *,
    model: str | None = None,
    op_name: str | None = None,
    status: int | None = None,
    error_kind: str | None = None,
    tokens_in: int = 0,
    tokens_out: int = 0,
    cost_inr: float = 0.0,
    attempt_n: int | None = None,
) -> None:
    try:
        with _LOCK:
            conn = connect()
            try:
                conn.execute(
                    "INSERT INTO telemetry_events (ts, kind, name, model, op, ok, latency_ms, status, error_kind,"
                    " tokens_in, tokens_out, cost_inr, attempt) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
                    (
                        time.time(), kind, name, model, op_name if op_name is not None else CURRENT_OP.get(),
                        int(ok), float(latency_ms), status, error_kind, int(tokens_in), int(tokens_out),
                        float(cost_inr), attempt_n if attempt_n is not None else CURRENT_ATTEMPT.get(),
                    ),
                )
                conn.commit()
            finally:
                conn.close()
    except Exception:  # noqa: BLE001 - telemetry is best effort
        pass


def log_model_call(provider: str, ok: bool, latency_ms: float, *, model: str | None = None, error: BaseException | None = None,
                   tokens_in: int = 0, tokens_out: int = 0, cost_inr: float = 0.0) -> None:
    kind_, status = classify_error(error)
    log("model", provider, ok, latency_ms, model=model, status=status if not ok else 200, error_kind=kind_,
        tokens_in=tokens_in, tokens_out=tokens_out, cost_inr=cost_inr)


@contextmanager
def span(name: str, **extra: Any) -> Iterator[None]:
    """Time a block of the pipeline (e.g. the whole close) and record it."""
    t0 = time.perf_counter()
    ok = True
    try:
        yield
    except BaseException:
        ok = False
        raise
    finally:
        log("span", name, ok, (time.perf_counter() - t0) * 1000, op_name=extra.get("op"))


# --------------------------------------------------------------------------------------
# Reading: percentiles, histograms and time series for the dashboard and /metrics
# --------------------------------------------------------------------------------------

def pct(values: list[float], p: float) -> float | None:
    """Nearest-rank percentile (no interpolation, so p99 is a latency that really happened)."""
    if not values:
        return None
    v = sorted(values)
    k = max(0, min(len(v) - 1, int(-(-p * len(v) // 1)) - 1))
    return round(v[k], 1)


BUCKETS_MS = [50, 100, 250, 500, 1000, 2000, 4000, 8000, 16000, 32000]


def summarize(rows: list[sqlite3.Row]) -> dict[str, Any]:
    lat_ok = [r["latency_ms"] for r in rows if r["ok"]]
    lat_all = [r["latency_ms"] for r in rows]
    n = len(rows)
    fails = sum(1 for r in rows if not r["ok"])
    errors: dict[str, int] = {}
    for r in rows:
        if not r["ok"]:
            errors[r["error_kind"] or "other"] = errors.get(r["error_kind"] or "other", 0) + 1
    span_s = (rows[-1]["ts"] - rows[0]["ts"]) if n > 1 else 0
    hist = [0] * (len(BUCKETS_MS) + 1)
    for x in lat_all:
        i = next((j for j, b in enumerate(BUCKETS_MS) if x <= b), len(BUCKETS_MS))
        hist[i] += 1
    return {
        "count": n,
        "errors": fails,
        "error_rate_pct": round(100 * fails / n, 1) if n else None,
        "retries": sum(1 for r in rows if (r["attempt"] or 1) > 1),
        "p50_ms": pct(lat_ok, 0.50),
        "p90_ms": pct(lat_ok, 0.90),
        "p95_ms": pct(lat_ok, 0.95),
        "p99_ms": pct(lat_ok, 0.99),
        "max_ms": round(max(lat_ok), 1) if lat_ok else None,
        "mean_ms": round(sum(lat_ok) / len(lat_ok), 1) if lat_ok else None,
        "tail_ratio": round(pct(lat_ok, 0.99) / pct(lat_ok, 0.50), 2) if lat_ok and pct(lat_ok, 0.50) else None,
        "throughput_per_min": round(60 * n / span_s, 2) if span_s > 0 else None,
        "tokens_in": sum(r["tokens_in"] for r in rows),
        "tokens_out": sum(r["tokens_out"] for r in rows),
        "cost_inr": round(sum(r["cost_inr"] for r in rows), 4),
        "error_kinds": errors,
        "histogram": {"buckets_ms": BUCKETS_MS, "counts": hist},
        "series": [{"ts": r["ts"], "ms": round(r["latency_ms"], 1), "ok": bool(r["ok"])} for r in rows[-120:]],
    }


def fetch(kind: str, since_s: float | None = None) -> list[sqlite3.Row]:
    conn = connect()
    try:
        q = "SELECT * FROM telemetry_events WHERE kind = ?"
        args: list[Any] = [kind]
        if since_s:
            q += " AND ts >= ?"
            args.append(time.time() - since_s)
        return conn.execute(q + " ORDER BY ts", args).fetchall()
    finally:
        conn.close()


def grouped(kind: str, key: str, since_s: float | None = None) -> dict[str, dict[str, Any]]:
    rows = fetch(kind, since_s)
    groups: dict[str, list[sqlite3.Row]] = {}
    for r in rows:
        if key == "name":
            k = r["name"]
        elif key == "model_op":  # one row per actual model, e.g. "gemini-2.5-flash · extract"
            k = f"{r['model'] or r['name']} · {r['op'] or 'other'}"
        else:
            k = f"{r['name']} · {r['op'] or 'other'}"
        groups.setdefault(k, []).append(r)
    return {k: {**summarize(v), "model": v[-1]["model"], "provider": v[-1]["name"]} for k, v in groups.items()}


def prometheus_text() -> str:
    """Prometheus exposition format, so Grafana or any scraper can read the same numbers."""
    lines: list[str] = []
    for kind, metric, label in (("model", "saathi_model_call_latency_ms", "provider"),
                                ("span", "saathi_pipeline_span_latency_ms", "span"),
                                ("http", "saathi_http_request_latency_ms", "route")):
        lines += [f"# HELP {metric} Latency in milliseconds.", f"# TYPE {metric} histogram"]
        groups: dict[tuple[str, str], list[sqlite3.Row]] = {}
        for r in fetch(kind):
            groups.setdefault((r["name"], r["op"] or ""), []).append(r)
        for (name, op_name), rows in groups.items():
            lab = f'{label}="{name}",op="{op_name}"'
            lat = [r["latency_ms"] for r in rows]
            for b in BUCKETS_MS:
                lines.append(f'{metric}_bucket{{{lab},le="{b}"}} {sum(1 for x in lat if x <= b)}')
            lines.append(f'{metric}_bucket{{{lab},le="+Inf"}} {len(lat)}')
            lines.append(f"{metric}_sum{{{lab}}} {round(sum(lat), 1)}")
            lines.append(f"{metric}_count{{{lab}}} {len(lat)}")
            if kind == "model":
                lines.append(f"saathi_model_call_errors_total{{{lab}}} {sum(1 for r in rows if not r['ok'])}")
                lines.append(f"saathi_model_cost_inr_total{{{lab}}} {round(sum(r['cost_inr'] for r in rows), 6)}")
    return "\n".join(lines) + "\n"
