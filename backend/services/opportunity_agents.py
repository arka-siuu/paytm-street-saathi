"""Opportunity agents: find good borrowers others miss, money owed to vendors, insurance claims,
and customers who stopped paying, then recommend what Paytm (the operator) should do next.

Five agents, each a deterministic step logged in the audit trace and in telemetry:
- Planner: decides which checks a stall needs (consent, enough history, what offers/covers exist).
- Builder: builds the evidence from the ledger and Paytm settlements (no model guesses).
- Scorer: the Saathi cash-flow score (0-100) with named parts; it rises when a business grows
  steadily, keeps records and leaves a digital trail. Not a bureau score, not a credit decision.
- Recommenders: fixed rules turn evidence into recommendations.
- Checker: every recommendation must pass evidence, number-traceability, wording and consent
  checks before it is shown; failures are kept and visible.
The Live agent runs the sweep after every close and on a timer.

Lending and insurance decisions stay with the partner. A credit recommendation is always
"ask the vendor for consent to share with the partner", never an approval.
"""

from __future__ import annotations

import json
import os
import sqlite3
import statistics
import threading
import time
import uuid
from datetime import date, timedelta
from typing import Any

from backend.core.validators import validate_explanation_numbers, validate_regulatory_wording
from backend.observability import telemetry
from backend.services.audit import append_step, finish_run, start_run
from backend.services.consent import has_active_consent

SCHEMA = """
CREATE TABLE IF NOT EXISTS agent_recommendations (
    id TEXT PRIMARY KEY,
    vendor_id TEXT NOT NULL,
    kind TEXT NOT NULL,            -- good_borrower | score_up | win_back | claim_help | collect_owed
    title TEXT NOT NULL,
    action TEXT NOT NULL,
    evidence_json TEXT NOT NULL,
    checks_json TEXT NOT NULL,
    status TEXT NOT NULL,          -- ready | needs_consent | blocked | done | dismissed
    run_id TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS agent_scores (
    vendor_id TEXT NOT NULL,
    as_of TEXT NOT NULL,
    score INTEGER NOT NULL,
    parts_json TEXT NOT NULL,
    PRIMARY KEY (vendor_id, as_of)
);
CREATE TABLE IF NOT EXISTS vendor_covers (
    id TEXT PRIMARY KEY,
    vendor_id TEXT NOT NULL,
    insurer_id TEXT NOT NULL,
    insurer_name TEXT NOT NULL,
    cover TEXT NOT NULL,
    covers_json TEXT NOT NULL,      -- e.g. ["monsoon_sales_loss", "equipment"]
    since TEXT NOT NULL,
    is_mock INTEGER NOT NULL DEFAULT 1
);
"""

MIN_HISTORY_DAYS = 7
GOOD_BORROWER_SCORE = 70
SCORE_UP_POINTS = 5
WIN_BACK_DROP_PCT = 20
CLAIM_DIP_PCT = 25
OWED_MIN_INR = 200
COOLDOWN_DAYS = 3


def ensure_tables(conn: sqlite3.Connection) -> None:
    conn.executescript(SCHEMA)


def _now() -> str:
    from datetime import datetime, timezone

    return datetime.now(timezone.utc).isoformat()


def _timed(agent: str):
    """Context manager: time one agent and log it as a telemetry span."""
    class _T:
        def __enter__(self):
            self.t0 = time.perf_counter()
            return self

        def __exit__(self, exc_type, *_):
            self.ms = (time.perf_counter() - self.t0) * 1000
            telemetry.log("span", f"agent_{agent}", exc_type is None, self.ms, op_name="agents")
            return False
    return _T()


# ---------------------------------------------------------------------------------------------- planner
def plan(conn: sqlite3.Connection, vendor_id: str, as_of: str) -> dict[str, Any]:
    days = conn.execute(
        "SELECT COUNT(DISTINCT entry_date) c FROM ledger_entries WHERE vendor_id=? AND entry_date<=? AND entry_date>?",
        (vendor_id, as_of, (date.fromisoformat(as_of) - timedelta(days=14)).isoformat()),
    ).fetchone()["c"]
    if not has_active_consent(conn, vendor_id, "ledger"):
        return {"tasks": [], "skip": "no ledger consent: the vendor has not agreed to keep records", "history_days": days}
    if days < MIN_HISTORY_DAYS:
        return {"tasks": [], "skip": f"only {days} days of records (need {MIN_HISTORY_DAYS})", "history_days": days}
    tasks = ["build_evidence", "score", "score_up"]
    if conn.execute("SELECT 1 FROM partner_offers WHERE vendor_id=? AND partner_kind='lender'", (vendor_id,)).fetchone():
        tasks.append("good_borrower")
    if conn.execute("SELECT 1 FROM settlements WHERE vendor_id=?", (vendor_id,)).fetchone():
        tasks.append("win_back")
    if conn.execute("SELECT 1 FROM vendor_covers WHERE vendor_id=?", (vendor_id,)).fetchone():
        tasks.append("claim_help")
    tasks.append("collect_owed")
    return {"tasks": tasks, "skip": None, "history_days": days}


# ---------------------------------------------------------------------------------------------- builder
def build(conn: sqlite3.Connection, vendor_id: str, as_of: str, window: int = 14) -> dict[str, Any]:
    """Evidence for the 14 days up to and including as_of, straight from the ledger and settlements."""
    start = (date.fromisoformat(as_of) - timedelta(days=window - 1)).isoformat()
    rows = conn.execute(
        """SELECT entry_date d,
                  SUM(CASE WHEN entry_type='sale' AND is_authoritative=1 THEN amount_inr ELSE 0 END) sales,
                  SUM(CASE WHEN entry_type='sale' AND is_authoritative=1 AND mode='digital' THEN amount_inr ELSE 0 END) digital,
                  SUM(CASE WHEN entry_type='purchase' THEN amount_inr ELSE 0 END) cost
           FROM ledger_entries WHERE vendor_id=? AND entry_date BETWEEN ? AND ? GROUP BY entry_date ORDER BY entry_date""",
        (vendor_id, start, as_of),
    ).fetchall()
    days = [dict(r) for r in rows if r["sales"]]
    sales = [d["sales"] for d in days]
    half = len(days) // 2
    first, last = sales[:half] or [0], sales[half:] or [0]
    growth = round(100.0 * (statistics.mean(last) / statistics.mean(first) - 1), 1) if statistics.mean(first) else 0.0
    tx = conn.execute(
        "SELECT settlement_date d, txn_count t FROM settlements WHERE vendor_id=? AND settlement_date BETWEEN ? AND ? ORDER BY settlement_date",
        (vendor_id, start, as_of),
    ).fetchall()
    txs = [r["t"] for r in tx]
    tx_recent = statistics.mean(txs[-3:]) if len(txs) >= 3 else None
    tx_base = statistics.mean(txs[:-3]) if len(txs) > 6 else None
    owed = conn.execute(
        "SELECT COALESCE(SUM(amount_inr),0) a, COUNT(*) n FROM ledger_entries WHERE vendor_id=? AND entry_type='due' AND direction='owed' AND entry_date BETWEEN ? AND ?",
        (vendor_id, start, as_of),
    ).fetchone()
    owe = conn.execute(
        "SELECT COALESCE(SUM(amount_inr),0) a FROM ledger_entries WHERE vendor_id=? AND entry_type='due' AND direction='owe' AND entry_date BETWEEN ? AND ?",
        (vendor_id, start, as_of),
    ).fetchone()["a"]
    first = conn.execute("SELECT MIN(entry_date) d FROM ledger_entries WHERE vendor_id=?", (vendor_id,)).fetchone()["d"]
    # Days the stall could have recorded in this window (a new stall is not punished for its start date).
    possible = min(window, (date.fromisoformat(as_of) - date.fromisoformat(first)).days + 1) if first else window
    avg_sales = round(statistics.mean(sales)) if sales else 0
    base_sales = statistics.mean(sales[:-5]) if len(sales) > 7 else None
    dip_days = sum(1 for s in sales[-5:] if base_sales and s < base_sales * (1 - CLAIM_DIP_PCT / 100))
    return {
        "as_of": as_of,
        "record_days": len(days),
        "window_days": window,
        "possible_days": max(1, possible),
        "avg_daily_sales_inr": avg_sales,
        "growth_pct": growth,
        "consistency_cv": round(statistics.pstdev(sales) / statistics.mean(sales), 3) if len(sales) > 1 else None,
        "digital_share_pct": round(100.0 * sum(d["digital"] for d in days) / sum(sales)) if sales else 0,
        "kept_pct": round(100.0 * (sum(sales) - sum(d["cost"] for d in days)) / sum(sales)) if sales else 0,
        "dues_owe_inr": int(owe),
        "owed_to_vendor_inr": int(owed["a"]),
        "owed_entries": int(owed["n"]),
        "upi_txn_recent_avg": round(tx_recent, 1) if tx_recent is not None else None,
        "upi_txn_base_avg": round(tx_base, 1) if tx_base is not None else None,
        "upi_txn_change_pct": round(100.0 * (tx_recent / tx_base - 1), 1) if tx_recent and tx_base else None,
        "dip_days_last5": dip_days,
        "baseline_sales_inr": round(base_sales) if base_sales else None,
        "recent_sales_inr": [d["sales"] for d in days[-5:]],
    }


# ---------------------------------------------------------------------------------------------- scorer
def score(ev: dict[str, Any]) -> dict[str, Any]:
    """Saathi cash-flow score, 0-100. Each part is a fixed formula over the evidence."""
    clamp = lambda x, lo, hi: max(lo, min(hi, x))  # noqa: E731
    cv = ev["consistency_cv"] if ev["consistency_cv"] is not None else 1.0
    daily = ev["avg_daily_sales_inr"] or 1
    parts = {
        "growth": round(clamp(12.5 + ev["growth_pct"] * 1.25, 0, 25), 1),               # +10% over two weeks = full
        "steadiness": round(clamp(20 * (0.5 - cv) / 0.4, 0, 20), 1),                     # cv 0.1 or less = full
        "record_keeping": round(20 * min(1, ev["record_days"] / ev["possible_days"]), 1),  # a record every possible day = full
        "digital_trail": round(clamp(15 * ev["digital_share_pct"] / 50, 0, 15), 1),      # half of sales on Paytm = full
        "margin": round(clamp(10 * ev["kept_pct"] / 50, 0, 10), 1),                      # keeps half of sales = full
        "dues_load": round(clamp(10 * (1.5 - ev["dues_owe_inr"] / daily) / 1.3, 0, 10), 1),
    }
    return {"score": int(round(sum(parts.values()))), "parts": parts,
            "max": {"growth": 25, "steadiness": 20, "record_keeping": 20, "digital_trail": 15, "margin": 10, "dues_load": 10}}


def score_history(conn: sqlite3.Connection, vendor_id: str, as_of: str, days: int = 7) -> list[dict[str, Any]]:
    out = []
    for k in range(days - 1, -1, -1):
        d = (date.fromisoformat(as_of) - timedelta(days=k)).isoformat()
        ev = build(conn, vendor_id, d)
        if ev["record_days"] >= MIN_HISTORY_DAYS:
            out.append({"as_of": d, "score": score(ev)["score"]})
    return out


# ---------------------------------------------------------------------------------------------- recommenders
def recommend(conn: sqlite3.Connection, vendor_id: str, tasks: list[str], ev: dict[str, Any], sc: dict[str, Any],
              hist: list[dict[str, Any]]) -> list[dict[str, Any]]:
    recs: list[dict[str, Any]] = []
    s = sc["score"]
    week_ago = hist[0]["score"] if hist else s
    if "score_up" in tasks and s - week_ago >= SCORE_UP_POINTS:
        recs.append({"kind": "score_up", "title": f"Cash-flow score up {s - week_ago} points this week, now {s}",
                     "action": "Tell the vendor what is working: steady sales and daily records",
                     "evidence": {"score": s, "score_week_ago": week_ago, "score_change": s - week_ago, "growth_pct": ev["growth_pct"]}})
    if "good_borrower" in tasks and s >= GOOD_BORROWER_SCORE and ev["growth_pct"] >= 0 and ev["record_days"] >= 10:
        offer = conn.execute("SELECT * FROM partner_offers WHERE vendor_id=? AND partner_kind='lender' LIMIT 1", (vendor_id,)).fetchone()
        recs.append({"kind": "good_borrower",
                     "title": f"Good borrower a bureau-only check would miss: score {s}, sales {('up ' + str(ev['growth_pct']) + '%') if ev['growth_pct'] >= 2 else 'steady'} over 2 weeks, records on {ev['record_days']} of {ev['window_days']} days",
                     "action": f"Ask the vendor for consent to share these numbers with {offer['partner_name']}; the partner decides",
                     "evidence": {"score": s, "growth_pct": ev["growth_pct"], "record_days": ev["record_days"],
                                  "window_days": ev["window_days"], "avg_daily_sales_inr": ev["avg_daily_sales_inr"]},
                     "consent_purpose": f"share_with:{offer['partner_id']}:{offer['id']}"})
    ch = ev["upi_txn_change_pct"]
    if "win_back" in tasks and ch is not None and ch <= -WIN_BACK_DROP_PCT:
        drop = int(round(-ch))
        recs.append({"kind": "win_back", "title": f"Paytm customers down {drop}% in the last 3 days",
                     "action": "Offer a small Paytm cashback to past payers to bring them back (no customer data leaves Paytm)",
                     "evidence": {"upi_txn_change_pct": ch, "drop_pct": drop, "upi_txn_recent_avg": ev["upi_txn_recent_avg"],
                                  "upi_txn_base_avg": ev["upi_txn_base_avg"]}})
    if "claim_help" in tasks and ev["dip_days_last5"] >= 2 and ev["baseline_sales_inr"]:
        cover = conn.execute("SELECT * FROM vendor_covers WHERE vendor_id=? LIMIT 1", (vendor_id,)).fetchone()
        recs.append({"kind": "claim_help",
                     "title": f"Sales fell more than {CLAIM_DIP_PCT}% below normal on {ev['dip_days_last5']} of the last 5 days",
                     "action": f"Prepare a claim evidence pack (daily sales before and during, Paytm settlements) for {cover['insurer_name']}; the insurer decides",
                     "evidence": {"dip_days_last5": ev["dip_days_last5"], "baseline_sales_inr": ev["baseline_sales_inr"],
                                  "recent_sales_inr": ev["recent_sales_inr"], "cover": cover["cover"]},
                     "consent_purpose": f"share_with:{cover['insurer_id']}:claim"})
    if "collect_owed" in tasks and ev["owed_to_vendor_inr"] >= OWED_MIN_INR:
        recs.append({"kind": "collect_owed",
                     "title": f"Customers owe the vendor ₹{ev['owed_to_vendor_inr']} across {ev['owed_entries']} entries",
                     "action": "Send Paytm payment links so the money owed comes back",
                     "evidence": {"owed_to_vendor_inr": ev["owed_to_vendor_inr"], "owed_entries": ev["owed_entries"]}})
    return recs


# ---------------------------------------------------------------------------------------------- checker
def _flat_numbers(obj: Any) -> set[float]:
    out: set[float] = set()
    if isinstance(obj, bool):
        return out
    if isinstance(obj, (int, float)):
        out |= {float(obj), float(abs(obj)), round(float(obj)), round(abs(float(obj)))}
    elif isinstance(obj, dict):
        for v in obj.values():
            out |= _flat_numbers(v)
    elif isinstance(obj, (list, tuple)):
        for v in obj:
            out |= _flat_numbers(v)
    return out


def check(conn: sqlite3.Connection, vendor_id: str, rec: dict[str, Any], ev: dict[str, Any]) -> dict[str, Any]:
    allowed = _flat_numbers(rec["evidence"]) | _flat_numbers(ev) | {CLAIM_DIP_PCT, 2, 3, 5}
    nums_ok, bad = validate_explanation_numbers(rec["title"] + " " + rec["action"], allowed)
    words_ok, bad_words = validate_regulatory_wording(rec["title"] + " " + rec["action"])
    recent = conn.execute(
        "SELECT 1 FROM agent_recommendations WHERE vendor_id=? AND kind=? AND status IN ('done','dismissed') AND updated_at >= ?",
        (vendor_id, rec["kind"], (date.today() - timedelta(days=COOLDOWN_DAYS)).isoformat()),
    ).fetchone()
    checks = [
        {"name": "evidence", "ok": ev["record_days"] >= MIN_HISTORY_DAYS, "detail": f"{ev['record_days']} days of records"},
        {"name": "numbers_traceable", "ok": nums_ok, "detail": "every number comes from the evidence" if nums_ok else f"untraced: {bad}"},
        {"name": "wording", "ok": words_ok, "detail": "no approval or guarantee wording" if words_ok else f"blocked words: {bad_words}"},
        {"name": "not_repeated", "ok": recent is None, "detail": f"no recent handled {rec['kind']}" if recent is None else "handled recently"},
    ]
    if rec.get("consent_purpose"):
        has = has_active_consent(conn, vendor_id, rec["consent_purpose"])
        checks.append({"name": "consent", "ok": has, "detail": "vendor consented to share" if has else "ask the vendor first; nothing is shared"})
    hard = [c for c in checks if c["name"] != "consent"]
    status = "blocked" if not all(c["ok"] for c in hard) else ("needs_consent" if any(c["name"] == "consent" and not c["ok"] for c in checks) else "ready")
    for c in checks:
        telemetry.log("guard", f"agent_check_{c['name']}", c["ok"], 0, op_name="agents", model=rec["kind"])
    return {"checks": checks, "status": status}


# ---------------------------------------------------------------------------------------------- run
def run_for_vendor(conn: sqlite3.Connection, vendor_id: str, as_of: str | None = None, trigger: str = "on_demand") -> dict[str, Any]:
    ensure_tables(conn)
    as_of = as_of or date.today().isoformat()
    run_id = start_run(conn, vendor_id, f"opportunity_agents:{trigger}")
    seq = 1
    with _timed("planner") as t:
        p = plan(conn, vendor_id, as_of)
    append_step(conn, run_id, seq, "agent_planner", "planner", {"vendor_id": vendor_id, "as_of": as_of}, {**p, "ms": round(t.ms, 2)},
                validator_result="pass", guard_decision="allow" if p["tasks"] else "deny")
    seq += 1
    if not p["tasks"]:
        finish_run(conn, run_id, outcome="blocked")
        return {"vendor_id": vendor_id, "run_id": run_id, "plan": p, "recommendations": []}

    with _timed("builder") as t:
        ev = build(conn, vendor_id, as_of)
    append_step(conn, run_id, seq, "agent_builder", "ledger+settlements", {"window_days": 14}, {**ev, "ms": round(t.ms, 2)},
                validator_result="pass", guard_decision="allow")
    seq += 1

    with _timed("scorer") as t:
        sc = score(ev)
        hist = score_history(conn, vendor_id, as_of)
    conn.execute("INSERT OR REPLACE INTO agent_scores (vendor_id, as_of, score, parts_json) VALUES (?, ?, ?, ?)",
                 (vendor_id, as_of, sc["score"], json.dumps(sc["parts"])))
    append_step(conn, run_id, seq, "agent_scorer", "cashflow_score_rules", {"evidence_keys": list(ev)},
                {**sc, "history": hist, "ms": round(t.ms, 2)}, validator_result="pass", guard_decision="allow")
    seq += 1

    with _timed("recommender") as t:
        recs = recommend(conn, vendor_id, p["tasks"], ev, sc, hist)
    append_step(conn, run_id, seq, "agent_recommender", "deterministic_rules", {"tasks": p["tasks"]},
                {"recommendations": [{k: r[k] for k in ("kind", "title")} for r in recs], "ms": round(t.ms, 2)},
                validator_result="pass", guard_decision="allow")
    seq += 1

    stored = []
    with _timed("checker") as t:
        for r in recs:
            res = check(conn, vendor_id, r, ev)
            now = _now()
            existing = conn.execute(
                "SELECT id FROM agent_recommendations WHERE vendor_id=? AND kind=? AND status IN ('ready','needs_consent','blocked')",
                (vendor_id, r["kind"]),
            ).fetchone()
            rid = existing["id"] if existing else f"rec_{uuid.uuid4().hex[:10]}"
            conn.execute(
                """INSERT OR REPLACE INTO agent_recommendations (id, vendor_id, kind, title, action, evidence_json, checks_json, status, run_id, created_at, updated_at)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, COALESCE((SELECT created_at FROM agent_recommendations WHERE id=?), ?), ?)""",
                (rid, vendor_id, r["kind"], r["title"], r["action"], json.dumps(r["evidence"]), json.dumps(res["checks"]),
                 res["status"], run_id, rid, now, now),
            )
            stored.append({"id": rid, **r, **res})
    append_step(conn, run_id, seq, "agent_checker", "evidence+numbers+wording+consent",
                {"count": len(recs)}, {"results": [{"kind": s["kind"], "status": s["status"], "checks": s["checks"]} for s in stored],
                                       "ms": round(t.ms, 2)},
                validator_result="pass" if all(s["status"] != "blocked" for s in stored) else "fail",
                guard_decision="allow" if all(s["status"] != "blocked" for s in stored) else "flag")
    finish_run(conn, run_id, outcome="done")
    return {"vendor_id": vendor_id, "run_id": run_id, "plan": p, "score": sc, "history": hist, "recommendations": stored}


def sweep(conn: sqlite3.Connection, trigger: str = "on_demand", as_of: str | None = None) -> dict[str, Any]:
    t0 = time.perf_counter()
    ensure_tables(conn)
    out = [run_for_vendor(conn, v["id"], as_of, trigger) for v in conn.execute("SELECT id FROM vendors ORDER BY name")]
    telemetry.log("span", "agent_sweep", True, (time.perf_counter() - t0) * 1000, op_name="agents")
    return {"trigger": trigger, "vendors": len(out), "results": out}


def board(conn: sqlite3.Connection) -> dict[str, Any]:
    ensure_tables(conn)
    names = {r["id"]: r["name"] for r in conn.execute("SELECT id, name FROM vendors")}
    recs = [{**dict(r), "vendor_name": names.get(r["vendor_id"]), "evidence": json.loads(r["evidence_json"]),
             "checks": json.loads(r["checks_json"])}
            for r in conn.execute("SELECT * FROM agent_recommendations ORDER BY CASE status WHEN 'ready' THEN 0 WHEN 'needs_consent' THEN 1 WHEN 'blocked' THEN 2 ELSE 3 END, updated_at DESC")]
    scores = []
    for vid, name in names.items():
        rows = conn.execute("SELECT * FROM agent_scores WHERE vendor_id=? ORDER BY as_of DESC LIMIT 1", (vid,)).fetchone()
        last_run = conn.execute(
            "SELECT r.id, r.outcome, r.ended_at FROM agent_runs r WHERE r.vendor_id=? AND r.trigger_type LIKE 'opportunity_agents%' ORDER BY r.started_at DESC LIMIT 1",
            (vid,)).fetchone()
        steps = conn.execute("SELECT stage, output_json FROM agent_steps WHERE run_id=? ORDER BY seq", (last_run["id"],)).fetchall() if last_run else []
        hist = next((json.loads(s["output_json"]).get("history", []) for s in steps if s["stage"] == "agent_scorer"), [])
        plan_out = next((json.loads(s["output_json"]) for s in steps if s["stage"] == "agent_planner"), None)
        scores.append({"vendor_id": vid, "vendor_name": name, "score": rows["score"] if rows else None,
                       "parts": json.loads(rows["parts_json"]) if rows else None, "history": hist,
                       "skipped": plan_out.get("skip") if plan_out else None,
                       "last_run": dict(last_run) if last_run else None,
                       "steps": [{"stage": s["stage"], "ms": json.loads(s["output_json"]).get("ms")} for s in steps]})
    return {"recommendations": recs, "scores": scores, "live_interval_s": live_interval(),
            "thresholds": {"good_borrower_score": GOOD_BORROWER_SCORE, "score_up_points": SCORE_UP_POINTS,
                           "win_back_drop_pct": WIN_BACK_DROP_PCT, "claim_dip_pct": CLAIM_DIP_PCT, "owed_min_inr": OWED_MIN_INR}}


def set_status(conn: sqlite3.Connection, rec_id: str, status: str) -> bool:
    cur = conn.execute("UPDATE agent_recommendations SET status=?, updated_at=? WHERE id=?", (status, _now(), rec_id))
    return cur.rowcount > 0


# ---------------------------------------------------------------------------------------------- live agent
def live_interval() -> int:
    return int(os.getenv("LIVE_AGENT_INTERVAL_S", "600"))


def start_live_agent() -> None:
    """Background sweep every LIVE_AGENT_INTERVAL_S seconds (0 turns it off)."""
    interval = live_interval()
    if interval <= 0:
        return

    def loop():
        from backend.db.database import get_conn

        while True:
            time.sleep(interval)
            try:
                with get_conn() as conn:
                    sweep(conn, trigger="live_timer")
            except Exception:  # noqa: BLE001 - the next tick tries again; telemetry shows the gap
                telemetry.log("span", "agent_sweep", False, 0, op_name="agents")

    threading.Thread(target=loop, name="live-opportunity-agent", daemon=True).start()
