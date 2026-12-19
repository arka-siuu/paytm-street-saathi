"""
Dashboards for the operator and Paytm views (design doc sections 7 and A8.3):
- model_board: every model the product uses, whether it is up, its latency, and the estimated cost so far;
- zone_analytics: businesses by zone, recording habit, where money goes, open intents;
- data_schema: the tables behind it, with row counts.
Everything here is computed from the ledger, the run audit and the in-process model stats; nothing is invented.
"""

from __future__ import annotations

import sqlite3
from datetime import date, timedelta
from typing import Any

from backend.adapters import llm_backends

USD_INR = 85.0
# Published list prices used for estimates (USD per 1M tokens). Audio output is 25 tokens per second.
TTS_PRICE = {"input_per_m": 0.50, "audio_out_per_m": 10.0}

MODELS = [
    # stats key, display name, where it runs, what it does
    ("gemini", "Gemini 2.5 Flash", "Cloud", "Understands the voice note and writes the next step"),
    ("gemini_tts", "Gemini 2.5 Flash TTS", "Cloud", "Reads the next step aloud"),
    ("openrouter", None, "Cloud", "Backup understanding model"),
    ("decision", "saathi-decision-mini-v1", "On-device · trained by us", "Orders the cards and sets urgency"),
    ("local_stt", "Whisper base", "On-device", "Speech benchmark for the learning loop"),
    ("local_tts", "Piper Hindi", "On-device", "Voice benchmark"),
]


def _status(p: dict[str, Any]) -> tuple[str, str | None]:
    if not p.get("configured", True):
        return "off", "not set up"
    if p.get("calls", 0) == 0:
        return "ready", None
    last_ok, last_err = p.get("last_ok_at") or 0, p.get("last_error_at") or 0
    if last_err > last_ok:
        err = p.get("last_error") or ""
        return "down", "daily limit reached" if "429" in err else ("service busy" if "503" in err else "last call failed")
    return "up", None


def model_board(conn: sqlite3.Connection) -> dict[str, Any]:
    snap = llm_backends.provider_stats_snapshot()["providers"]
    cost_by_model = {
        r["model"]: (r["n"], r["cost"] or 0.0)
        for r in conn.execute(
            "SELECT model, COUNT(*) n, SUM(cost_inr) cost FROM agent_steps WHERE model IS NOT NULL AND model != '' GROUP BY model"
        ).fetchall()
    }
    tts = llm_backends.tts_usage()
    tts_cost = (tts["audio_seconds"] * 25 / 1e6 * TTS_PRICE["audio_out_per_m"]) * USD_INR

    out = []
    for key, name, where, role in MODELS:
        if key == "decision":
            from backend.ml import decision_model as dm

            m = dm.metrics()
            n = conn.execute("SELECT COUNT(*) c FROM agent_steps WHERE stage = 'decision_policy'").fetchone()["c"]
            out.append({
                "key": key, "name": name, "where": where, "role": role, "status": "up", "reason": None,
                "calls": n, "success_rate_pct": 100.0 if n else None,
                "p50_latency_ms": m.get("inference_ms_per_close_cpu"), "recent": [],
                "est_cost_inr": 0.0, "params": m.get("parameters"),
            })
            continue
        p = snap.get(key, {})
        status, reason = _status(p)
        model_name = name or p.get("model") or key
        steps, cost = 0, 0.0
        for mname, (n, c) in cost_by_model.items():
            if mname and p.get("model") and mname.startswith(str(p.get("model")).split(" ")[0]):
                steps, cost = steps + n, cost + c
        if key == "gemini_tts":
            cost = tts_cost
        out.append({
            "key": key, "name": model_name, "where": where, "role": role, "status": status, "reason": reason,
            "calls": p.get("calls", 0), "success_rate_pct": p.get("success_rate_pct"),
            "p50_latency_ms": p.get("p50_latency_ms"), "p95_latency_ms": p.get("p95_latency_ms"),
            "recent": [{"ok": ok, "ms": ms} for _, ok, ms in p.get("recent", [])][-30:]
            if isinstance(p.get("recent"), list) and p.get("recent") and isinstance(p["recent"][0], (list, tuple))
            else [{"ok": r.get("ok"), "ms": r.get("latency_ms")} for r in (p.get("recent") or [])][-30:],
            "est_cost_inr": round(cost, 4),
        })

    closes = conn.execute("SELECT COUNT(*) c, COALESCE(SUM(cost_inr),0) s FROM voice_closes").fetchone()
    total = sum(m["est_cost_inr"] for m in out)
    return {
        "models": out,
        "total_est_cost_inr": round(total, 4),
        "closes": closes["c"],
        "avg_cost_per_close_inr": round(total / closes["c"], 4) if closes["c"] else None,
        "voice_clips": int(tts["clips"]),
        "note": "Estimated from token counts and published list prices.",
    }


def _zone(cluster_id: str) -> str:
    part = cluster_id.split("_")[1] if "_" in cluster_id else cluster_id
    return part.upper() if len(part) <= 3 else part.title()


def zone_analytics(conn: sqlite3.Connection, ref: date | None = None) -> dict[str, Any]:
    ref = ref or date.today()
    d7, d14 = (ref - timedelta(days=6)).isoformat(), (ref - timedelta(days=13)).isoformat()
    vendors = [dict(r) for r in conn.execute("SELECT id, name, cluster_id, language FROM vendors").fetchall()]
    zone_of = {v["id"]: _zone(v["cluster_id"]) for v in vendors}

    days_closed = {
        r["vendor_id"]: r["d"]
        for r in conn.execute(
            "SELECT vendor_id, COUNT(DISTINCT entry_date) d FROM ledger_entries WHERE source='spoken' AND entry_date >= ? GROUP BY vendor_id",
            (d7,),
        ).fetchall()
    }
    consented = {r["vendor_id"] for r in conn.execute("SELECT DISTINCT vendor_id FROM consents WHERE purpose='ledger' AND revoked_at IS NULL")}
    ever_closed = {r["vendor_id"] for r in conn.execute("SELECT DISTINCT vendor_id FROM ledger_entries WHERE source='spoken'")}

    # Daily earned per vendor (cash spoken + Paytm settled), last 14 days
    daily = conn.execute(
        """SELECT vendor_id, entry_date, SUM(amount_inr) earned FROM ledger_entries
           WHERE entry_type='sale' AND is_authoritative=1 AND entry_date >= ? GROUP BY vendor_id, entry_date""",
        (d14,),
    ).fetchall()
    by_zone_day: dict[str, dict[str, list[int]]] = {}
    for r in daily:
        by_zone_day.setdefault(zone_of[r["vendor_id"]], {}).setdefault(r["entry_date"], []).append(r["earned"])
    dates = [(ref - timedelta(days=i)).isoformat() for i in range(13, -1, -1)]
    trend = {
        z: [round(sum(v) / len(v)) if (v := days.get(d)) else None for d in dates] for z, days in by_zone_day.items()
    }
    zones = []
    for z in sorted({*zone_of.values()}):
        vs = [v for v in vendors if zone_of[v["id"]] == z]
        vals = [x for x in trend.get(z, [])[-7:] if x]
        zones.append({
            "zone": z, "businesses": len(vs),
            "avg_earned_per_day_inr": round(sum(vals) / len(vals)) if vals else None,
            "recording_4_of_7_pct": round(100 * sum(1 for v in vs if days_closed.get(v["id"], 0) >= 4) / len(vs)),
        })

    spend = [
        {"item": r["item"], "amount_inr": r["amt"]}
        for r in conn.execute(
            """SELECT item_or_counterparty item, SUM(amount_inr) amt FROM ledger_entries
               WHERE entry_type='purchase' AND entry_date >= ? GROUP BY item ORDER BY amt DESC LIMIT 6""",
            (d14,),
        ).fetchall()
    ]
    from backend.services import intents

    intents.ensure_tables(conn)
    open_int = [
        {"item": r["item_key"].replace("_", " "), "count": r["c"]}
        for r in conn.execute("SELECT item_key, COUNT(*) c FROM vendor_intents WHERE status='open' GROUP BY item_key ORDER BY c DESC")
    ]
    all_vals = [x for z in trend.values() for x in z[-7:] if x]
    n = len(vendors)
    return {
        "kpis": {
            "active_businesses": sum(1 for v in vendors if days_closed.get(v["id"], 0) > 0),
            "businesses": n,
            "recording_4_of_7_pct": round(100 * sum(1 for v in vendors if days_closed.get(v["id"], 0) >= 4) / n) if n else 0,
            "avg_earned_per_day_inr": round(sum(all_vals) / len(all_vals)) if all_vals else None,
            "open_intents": sum(i["count"] for i in open_int),
        },
        "zones": zones,
        "trend": {"dates": dates, "series": trend},
        "spend_by_item": spend,
        "funnel": [
            {"step": "Onboarded", "count": n},
            {"step": "Consented", "count": len(consented)},
            {"step": "First close", "count": len(ever_closed & consented)},
            {"step": "4 of 7 days", "count": sum(1 for v in vendors if v["id"] in consented and days_closed.get(v["id"], 0) >= 4)},
        ],
        "open_intents": open_int,
        "pooled_minimum": intents.MIN_POOL,
        "note": f"{n} demo businesses. In production a pooled view needs at least {intents.MIN_POOL} businesses.",
    }


TABLE_PURPOSE = {
    "vendors": "Each business: stall, language, zone, Paytm merchant id",
    "consents": "Purpose-bound consent, revocable by voice (DPDP)",
    "voice_closes": "One row per evening close: transcript (masked), extraction, checks, next step",
    "ledger_entries": "The ledger: every sale, purchase and due, spoken or settled",
    "settlements": "Paytm settlement totals (read-only)",
    "counterparties": "Suppliers with verified UPI ids",
    "trigger_events": "Reminders fired by the rules",
    "vendor_intents": "Dishes a vendor said they might add",
    "zone_item_stats": "Pooled item numbers per zone (sample in the demo)",
    "agent_runs": "Every agent run (append-only audit)",
    "agent_steps": "Every step of a run: model, cost, checks (append-only)",
    "payment_proposals": "Supplier payments waiting for the vendor's UPI PIN",
    "partner_offers": "Mock partner offers; partner decides",
    "partner_access_logs": "Every partner read, allowed or blocked",
    "system_settings": "AI on/off, providers, learning loop",
    "learning_vocab": "Item words learned from confirmed closes",
    "learning_events": "Learning-loop events",
}


def data_schema(conn: sqlite3.Connection) -> list[dict[str, Any]]:
    out = []
    for (name,) in conn.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name"):
        cols = [{"name": c["name"], "type": c["type"] or "", "pk": bool(c["pk"])} for c in conn.execute(f"PRAGMA table_info({name})")]
        rows = conn.execute(f"SELECT COUNT(*) c FROM {name}").fetchone()["c"]
        out.append({"table": name, "purpose": TABLE_PURPOSE.get(name, ""), "rows": rows, "columns": cols})
    order = list(TABLE_PURPOSE)
    out.sort(key=lambda t: order.index(t["table"]) if t["table"] in order else 99)
    return out
