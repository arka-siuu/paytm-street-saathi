"""Per-run and cumulative API budget guard (INR)."""

from __future__ import annotations

import sqlite3
from typing import Any

from backend.config import get_settings


class BudgetExceededError(RuntimeError):
    """Raised when cumulative or per-close spend exceeds the configured hard cap."""


def get_budget_status(conn: sqlite3.Connection) -> dict[str, Any]:
    settings = get_settings()
    row = conn.execute(
        "SELECT COALESCE(SUM(cost_inr), 0.0) AS total_spent, COUNT(DISTINCT run_id) AS run_count FROM agent_steps"
    ).fetchone()
    total_spent = float(row["total_spent"])
    run_count = int(row["run_count"])

    close_row = conn.execute(
        "SELECT COALESCE(AVG(cost_inr), 0.0) AS avg_close_cost, COUNT(*) AS close_count FROM voice_closes"
    ).fetchone()
    avg_close_cost = float(close_row["avg_close_cost"])
    close_count = int(close_row["close_count"])

    remaining = max(0.0, settings.hackathon_budget_cap_inr - total_spent)
    return {
        "total_spent_inr": round(total_spent, 4),
        "budget_cap_inr": settings.hackathon_budget_cap_inr,
        "remaining_inr": round(remaining, 4),
        "max_cost_per_close_inr": settings.max_cost_per_close_inr,
        "avg_cost_per_close_inr": round(avg_close_cost, 4),
        "total_runs": run_count,
        "total_closes": close_count,
        "budget_exceeded": total_spent >= settings.hackathon_budget_cap_inr,
    }


def check_budget_before_call(conn: sqlite3.Connection) -> None:
    status = get_budget_status(conn)
    if status["budget_exceeded"]:
        raise BudgetExceededError(
            f"Hard API budget cap of Rs {status['budget_cap_inr']:.2f} reached "
            f"(spent Rs {status['total_spent_inr']:.2f}). Switching to fallback/manual mode."
        )
