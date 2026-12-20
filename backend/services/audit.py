"""Append-only audit trail service (agent_run and agent_step)."""

from __future__ import annotations

import hashlib
import json
import sqlite3
import uuid
from datetime import datetime, timezone
from typing import Any


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def hash_input(payload: Any) -> str:
    serialized = json.dumps(payload, sort_keys=True, ensure_ascii=False, default=str)
    return hashlib.sha256(serialized.encode("utf-8")).hexdigest()[:16]


def start_run(
    conn: sqlite3.Connection,
    vendor_id: str,
    trigger_type: str,
    close_id: str | None = None,
) -> str:
    run_id = f"run_{uuid.uuid4().hex[:12]}"
    conn.execute(
        """
        INSERT INTO agent_runs (id, vendor_id, close_id, trigger_type, started_at, outcome, total_cost_inr)
        VALUES (?, ?, ?, ?, ?, 'in_progress', 0.0)
        """,
        (run_id, vendor_id, close_id, trigger_type, utc_now_iso()),
    )
    return run_id


def append_step(
    conn: sqlite3.Connection,
    run_id: str,
    seq: int,
    stage: str,
    tool: str,
    input_payload: Any,
    output_payload: Any,
    *,
    model: str | None = None,
    prompt_version: str | None = None,
    tokens_in: int = 0,
    tokens_out: int = 0,
    cost_inr: float = 0.0,
    validator_result: str = "n/a",
    guard_decision: str = "allow",
    idempotency_key: str | None = None,
    approved_by: str | None = None,
) -> str:
    step_id = f"step_{uuid.uuid4().hex[:12]}"
    preview = json.dumps(input_payload, ensure_ascii=False, default=str)[:400]
    output_json = json.dumps(output_payload, ensure_ascii=False, default=str)
    conn.execute(
        """
        INSERT INTO agent_steps (
            id, run_id, seq, stage, tool, input_hash, input_preview, output_json,
            model, prompt_version, tokens_in, tokens_out, cost_inr,
            validator_result, guard_decision, idempotency_key, approved_by, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            step_id,
            run_id,
            seq,
            stage,
            tool,
            hash_input(input_payload),
            preview,
            output_json,
            model,
            prompt_version,
            tokens_in,
            tokens_out,
            cost_inr,
            validator_result,
            guard_decision,
            idempotency_key,
            approved_by,
            utc_now_iso(),
        ),
    )
    return step_id


def finish_run(
    conn: sqlite3.Connection,
    run_id: str,
    outcome: str,
    total_cost_inr: float = 0.0,
    close_id: str | None = None,
) -> None:
    if close_id is not None:
        conn.execute(
            """
            UPDATE agent_runs
            SET ended_at = ?, outcome = ?, total_cost_inr = ?, close_id = ?
            WHERE id = ?
            """,
            (utc_now_iso(), outcome, total_cost_inr, close_id, run_id),
        )
    else:
        conn.execute(
            """
            UPDATE agent_runs
            SET ended_at = ?, outcome = ?, total_cost_inr = ?
            WHERE id = ?
            """,
            (utc_now_iso(), outcome, total_cost_inr, run_id),
        )


def get_run_trace(conn: sqlite3.Connection, run_id: str) -> dict[str, Any] | None:
    run_row = conn.execute("SELECT * FROM agent_runs WHERE id = ?", (run_id,)).fetchone()
    if not run_row:
        return None
    steps = conn.execute(
        "SELECT * FROM agent_steps WHERE run_id = ? ORDER BY seq ASC", (run_id,)
    ).fetchall()
    return {
        "run": dict(run_row),
        "steps": [
            {**dict(s), "output": json.loads(s["output_json"])}
            for s in steps
        ],
    }


def list_vendor_runs(conn: sqlite3.Connection, vendor_id: str, limit: int = 20, include_agents: bool = False) -> list[dict[str, Any]]:
    """Close runs for a vendor (newest first). Opportunity-agent sweeps have their own tab unless asked for."""
    rows = conn.execute(
        "SELECT * FROM agent_runs WHERE vendor_id = ? AND (? OR trigger_type NOT LIKE 'opportunity_agents%') ORDER BY started_at DESC LIMIT ?",
        (vendor_id, int(include_agents), limit),
    ).fetchall()
    result = []
    for r in rows:
        steps = conn.execute(
            "SELECT * FROM agent_steps WHERE run_id = ? ORDER BY seq ASC", (r["id"],)
        ).fetchall()
        result.append(
            {
                "run": dict(r),
                "steps": [{**dict(s), "output": json.loads(s["output_json"])} for s in steps],
            }
        )
    return result
