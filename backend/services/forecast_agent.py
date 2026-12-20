"""Forecast agent: probabilistic reasoning on each vendor's own ledger, with outcome tracking.

Each close, the agent runs two tool steps (both logged in the trace):
1. outcome_check: score yesterday's forecast against what the vendor actually made today.
2. forecast: Monte Carlo over the vendor's own recent days (bootstrap) to get tomorrow's sales
   range, the chance that tomorrow's stock plus dues exceed the money on hand, and the week ahead.
   If recent purchases cost clearly more than before (a price hike), the agent prices that in
   and says how much it costs the vendor over a week.

Every forecast is stored and later resolved, so calibration (does the 80% range really hold
80% of outcomes?) is measured from outcomes, not assumed. Numbers here never feed a credit
decision: partner offers stay consent-gated and the partner decides.
"""

from __future__ import annotations

import hashlib
import sqlite3
import uuid
from datetime import date, timedelta
from typing import Any

import numpy as np

SCHEMA = """
CREATE TABLE IF NOT EXISTS agent_forecasts (
    id TEXT PRIMARY KEY,
    vendor_id TEXT NOT NULL,
    made_on TEXT NOT NULL,          -- close date the forecast was made at
    for_date TEXT NOT NULL,         -- the day it predicts
    method TEXT NOT NULL,           -- 'monte_carlo_bootstrap' | 'walk_forward_backfill'
    n_sims INTEGER NOT NULL,
    history_days INTEGER NOT NULL,
    sales_p10 INTEGER, sales_p50 INTEGER, sales_p90 INTEGER,
    cost_p50 INTEGER,
    cost_hike_pct REAL NOT NULL DEFAULT 0,
    prob_short REAL,
    week_kept_p10 INTEGER, week_kept_p50 INTEGER, week_kept_p90 INTEGER,
    hike_week_cost_inr INTEGER,
    status TEXT NOT NULL DEFAULT 'open',   -- open | resolved | expired
    actual_sales INTEGER, actual_cost INTEGER,
    in_band INTEGER, abs_err_pct REAL,
    resolved_on TEXT
);
CREATE INDEX IF NOT EXISTS ix_fc_vendor_for ON agent_forecasts(vendor_id, for_date);
"""

N_SIMS = 2000
HIKE_MIN_PCT = 8.0
RISK_FIRE = 0.35  # chance of being short tomorrow at which the agent queues a reminder


def ensure_tables(conn: sqlite3.Connection) -> None:
    conn.executescript(SCHEMA)


def daily_history(conn: sqlite3.Connection, vendor_id: str, before_date: str, days: int = 28) -> list[dict[str, Any]]:
    """Oldest-first daily totals: authoritative sales (cash spoken + Paytm settled) and purchases."""
    rows = conn.execute(
        """SELECT entry_date d,
                  SUM(CASE WHEN entry_type='sale' AND is_authoritative=1 THEN amount_inr ELSE 0 END) sales,
                  SUM(CASE WHEN entry_type='purchase' THEN amount_inr ELSE 0 END) cost
           FROM ledger_entries WHERE vendor_id = ? AND entry_date < ? AND entry_date >= ?
           GROUP BY entry_date HAVING sales > 0 ORDER BY entry_date""",
        (vendor_id, before_date, (date.fromisoformat(before_date) - timedelta(days=days)).isoformat()),
    ).fetchall()
    return [{"date": r["d"], "sales": int(r["sales"]), "cost": int(r["cost"])} for r in rows]


def detect_cost_hike(history: list[dict[str, Any]]) -> float:
    """% rise of the last 3 days' purchases over the 14 days before them (0 if no clear rise)."""
    if len(history) < 8:
        return 0.0
    recent = [h["cost"] for h in history[-3:]]
    base = [h["cost"] for h in history[-17:-3]]
    if not base or np.mean(base) <= 0:
        return 0.0
    pct = 100.0 * (np.mean(recent) / np.mean(base) - 1.0)
    return round(float(pct), 1) if pct >= HIKE_MIN_PCT else 0.0


def _rng(vendor_id: str, made_on: str) -> np.random.Generator:
    # Reproducible per vendor and day, so a re-run of the same close gives the same forecast.
    return np.random.default_rng(int(hashlib.sha256(f"{vendor_id}|{made_on}".encode()).hexdigest()[:12], 16))


def monte_carlo(history: list[dict[str, Any]], money_available: int, dues: int, rng: np.random.Generator,
                n: int = N_SIMS, hike_pct: float = 0.0) -> dict[str, Any] | None:
    """Bootstrap the vendor's own days. Older days' costs are scaled up by a detected hike."""
    if len(history) < 5:
        return None
    sales = np.array([h["sales"] for h in history], dtype=float)
    cost = np.array([h["cost"] for h in history], dtype=float)
    adj_cost = cost.copy()
    if hike_pct:
        adj_cost[:-3] *= 1.0 + hike_pct / 100.0  # the last 3 days already carry the new prices

    idx = rng.integers(0, len(history), size=(n, 7))          # 7 sampled days per simulation
    s, c, c_nohike = sales[idx], adj_cost[idx], cost[idx]
    tomorrow_sales, tomorrow_cost = s[:, 0], c[:, 0]
    week_kept = (s - c).sum(axis=1)
    week_kept_nohike = (s - c_nohike).sum(axis=1)
    q = lambda a, p: int(round(float(np.percentile(a, p))))  # noqa: E731
    return {
        "n_sims": n,
        "history_days": len(history),
        "sales_p10": q(tomorrow_sales, 10), "sales_p50": q(tomorrow_sales, 50), "sales_p90": q(tomorrow_sales, 90),
        "cost_p50": q(tomorrow_cost, 50),
        "prob_short": round(float(np.mean(tomorrow_cost + dues > money_available)), 3),
        "week_kept_p10": q(week_kept, 10), "week_kept_p50": q(week_kept, 50), "week_kept_p90": q(week_kept, 90),
        "cost_hike_pct": hike_pct,
        "hike_week_cost_inr": q(week_kept_nohike, 50) - q(week_kept, 50) if hike_pct else 0,
    }


def resolve(conn: sqlite3.Connection, vendor_id: str, close_date: str, actual_sales: int, actual_cost: int) -> dict[str, Any] | None:
    """Score the forecast made for today against today's actual sales. Older open ones expire."""
    conn.execute(
        "UPDATE agent_forecasts SET status='expired' WHERE vendor_id=? AND status='open' AND for_date < ?",
        (vendor_id, close_date),
    )
    row = conn.execute(
        "SELECT * FROM agent_forecasts WHERE vendor_id=? AND for_date=? AND method='monte_carlo_bootstrap' ORDER BY made_on DESC LIMIT 1",
        (vendor_id, close_date),
    ).fetchone()
    if not row:
        return None
    in_band = int(row["sales_p10"] <= actual_sales <= row["sales_p90"])
    err = round(100.0 * abs(actual_sales - row["sales_p50"]) / max(1, actual_sales), 1)
    conn.execute(
        "UPDATE agent_forecasts SET status='resolved', actual_sales=?, actual_cost=?, in_band=?, abs_err_pct=?, resolved_on=? WHERE id=?",
        (actual_sales, actual_cost, in_band, err, close_date, row["id"]),
    )
    return {"forecast_id": row["id"], "made_on": row["made_on"], "predicted_range": [row["sales_p10"], row["sales_p90"]],
            "predicted_p50": row["sales_p50"], "actual_sales": actual_sales, "in_band": bool(in_band), "abs_err_pct": err}


def run(conn: sqlite3.Connection, vendor_id: str, close_date: str, today_sales: int, today_cost: int,
        money_available: int, dues: int) -> dict[str, Any]:
    """Make (or remake, for a re-run of the same close) tomorrow's forecast."""
    ensure_tables(conn)
    history = daily_history(conn, vendor_id, close_date) + [{"date": close_date, "sales": today_sales, "cost": today_cost}]
    hike = detect_cost_hike(history)
    fc = monte_carlo(history, money_available, dues, _rng(vendor_id, close_date), hike_pct=hike)
    if fc is None:
        return {"status": "not_enough_history", "history_days": len(history)}
    for_date = (date.fromisoformat(close_date) + timedelta(days=1)).isoformat()
    conn.execute("DELETE FROM agent_forecasts WHERE vendor_id=? AND for_date=? AND status='open' AND method='monte_carlo_bootstrap'",
                 (vendor_id, for_date))
    fid = f"fc_{uuid.uuid4().hex[:10]}"
    conn.execute(
        """INSERT INTO agent_forecasts (id, vendor_id, made_on, for_date, method, n_sims, history_days, sales_p10, sales_p50,
           sales_p90, cost_p50, cost_hike_pct, prob_short, week_kept_p10, week_kept_p50, week_kept_p90, hike_week_cost_inr)
           VALUES (?, ?, ?, ?, 'monte_carlo_bootstrap', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (fid, vendor_id, close_date, for_date, fc["n_sims"], fc["history_days"], fc["sales_p10"], fc["sales_p50"], fc["sales_p90"],
         fc["cost_p50"], fc["cost_hike_pct"], fc["prob_short"], fc["week_kept_p10"], fc["week_kept_p50"], fc["week_kept_p90"],
         fc["hike_week_cost_inr"]),
    )
    return {"status": "forecast", "forecast_id": fid, "for_date": for_date, **fc, "risk": fc["prob_short"] >= RISK_FIRE}


def risk_trigger(fc: dict[str, Any]) -> dict[str, Any] | None:
    """A reminder the agent queues itself when tomorrow looks risky (or a price hike is eating the margin)."""
    if fc.get("status") != "forecast":
        return None
    if fc["risk"]:
        return {"rule_id": "forecast_short_risk", "decision": "fire",
                "inputs": {"prob_short": fc["prob_short"], "cost_p50": fc["cost_p50"]},
                "message": f"{round(100 * fc['prob_short'])}% chance tomorrow's stock and dues need more than today's money"}
    if fc["cost_hike_pct"] and fc["hike_week_cost_inr"] > 0:
        return {"rule_id": "forecast_cost_hike", "decision": "fire",
                "inputs": {"cost_hike_pct": fc["cost_hike_pct"], "hike_week_cost_inr": fc["hike_week_cost_inr"]},
                "message": f"Stock costs up {fc['cost_hike_pct']}% lately: about ₹{fc['hike_week_cost_inr']} less kept over a week"}
    return None


def calibration(conn: sqlite3.Connection, vendor_id: str | None = None) -> dict[str, Any]:
    """How the agent's forecasts did against real outcomes (both live and walk-forward backfill)."""
    ensure_tables(conn)
    q = "SELECT * FROM agent_forecasts WHERE status='resolved'" + (" AND vendor_id=?" if vendor_id else "")
    rows = conn.execute(q + " ORDER BY for_date", (vendor_id,) if vendor_id else ()).fetchall()
    def summ(rs):
        if not rs:
            return {"resolved": 0, "band_coverage_pct": None, "median_abs_err_pct": None}
        return {"resolved": len(rs), "band_coverage_pct": round(100.0 * sum(r["in_band"] for r in rs) / len(rs), 1),
                "median_abs_err_pct": round(float(np.median([r["abs_err_pct"] for r in rs])), 1)}
    live = [r for r in rows if r["method"] == "monte_carlo_bootstrap"]
    recent = [{"vendor_id": r["vendor_id"], "for_date": r["for_date"], "p10": r["sales_p10"], "p50": r["sales_p50"],
               "p90": r["sales_p90"], "actual": r["actual_sales"], "in_band": bool(r["in_band"]), "method": r["method"]}
              for r in rows[-30:]]
    return {"target_coverage_pct": 80, "all": summ(rows), "live": summ(live), "backfill": summ([r for r in rows if r not in live]),
            "recent": recent}


def backfill(conn: sqlite3.Connection, vendor_id: str, ref_date: str, days: int = 14) -> int:
    """Walk forward through the vendor's past: forecast each day from only the days before it, then
    score it against what really happened. Gives a calibration record from day one."""
    ensure_tables(conn)
    made = 0
    start = date.fromisoformat(ref_date) - timedelta(days=days)
    for k in range(days):
        d = (start + timedelta(days=k)).isoformat()
        hist = daily_history(conn, vendor_id, d)
        actual = conn.execute(
            """SELECT SUM(CASE WHEN entry_type='sale' AND is_authoritative=1 THEN amount_inr ELSE 0 END) s,
                      SUM(CASE WHEN entry_type='purchase' THEN amount_inr ELSE 0 END) c
               FROM ledger_entries WHERE vendor_id=? AND entry_date=?""", (vendor_id, d)).fetchone()
        if not actual or not actual["s"] or len(hist) < 5:
            continue
        fc = monte_carlo(hist, money_available=10**9, dues=0, rng=_rng(vendor_id, d), n=1000, hike_pct=detect_cost_hike(hist))
        in_band = int(fc["sales_p10"] <= actual["s"] <= fc["sales_p90"])
        conn.execute(
            """INSERT INTO agent_forecasts (id, vendor_id, made_on, for_date, method, n_sims, history_days, sales_p10, sales_p50,
               sales_p90, cost_p50, cost_hike_pct, status, actual_sales, actual_cost, in_band, abs_err_pct, resolved_on)
               VALUES (?, ?, ?, ?, 'walk_forward_backfill', ?, ?, ?, ?, ?, ?, ?, 'resolved', ?, ?, ?, ?, ?)""",
            (f"fc_{uuid.uuid4().hex[:10]}", vendor_id, hist[-1]["date"], d, fc["n_sims"], fc["history_days"], fc["sales_p10"],
             fc["sales_p50"], fc["sales_p90"], fc["cost_p50"], fc["cost_hike_pct"], int(actual["s"]), int(actual["c"] or 0), in_band,
             round(100.0 * abs(int(actual["s"]) - fc["sales_p50"]) / max(1, int(actual["s"])), 1), d),
        )
        made += 1
    return made
