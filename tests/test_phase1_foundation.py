"""Phase 1 unit tests: seed data, consent gating & revocation, append-only audit trail, and RBAC."""

from __future__ import annotations

import sqlite3
from datetime import date
from pathlib import Path

import pytest

from backend.core.rbac import PermissionDeniedError, require_permission, scope_vendor_summary_for_role
from backend.db.database import get_conn
from backend.db.seed import seed_database
from backend.services.audit import append_step, finish_run, get_run_trace, start_run
from backend.services.consent import get_consent_script, grant_consent, has_active_consent, revoke_consent


@pytest.fixture()
def seeded_db(tmp_path: Path) -> Path:
    db_path = tmp_path / "test_phase1.db"
    seed_database(db_path=db_path, reset=True, reference_date=date(2026, 12, 19))
    return db_path


def test_seed_creates_4_personas_and_14_days_history(seeded_db: Path) -> None:
    with get_conn(seeded_db) as conn:
        vendors = conn.execute("SELECT * FROM vendors").fetchall()
        assert len(vendors) == 4
        names = {v["id"]: v["language"] for v in vendors}
        assert names == {
            "vendor_ramesh": "hi",
            "vendor_lakshmi": "kn",
            "vendor_selvi": "ta",
            "vendor_farid": "te",
        }

        # Ramesh has 14 historical settlements + 1 today = 15 settlements
        ramesh_stl = conn.execute(
            "SELECT * FROM settlements WHERE vendor_id = 'vendor_ramesh'"
        ).fetchall()
        assert len(ramesh_stl) == 15

        # Today's settlement for Ramesh is Rs 1,150 (deliberate mismatch vs Rs 1,200 spoken)
        today_stl = conn.execute(
            "SELECT amount_inr FROM settlements WHERE vendor_id = 'vendor_ramesh' AND settlement_date = '2026-12-19'"
        ).fetchone()
        assert today_stl["amount_inr"] == 1150

        # Selvi missed last 2 days -> 12 days * (cash + digital + 4 purchase lines) = 72 rows
        selvi_entries = conn.execute(
            "SELECT COUNT(*) AS c FROM ledger_entries WHERE vendor_id = 'vendor_selvi'"
        ).fetchone()["c"]
        assert selvi_entries == 72


def test_consent_lifecycle_and_audit(seeded_db: Path) -> None:
    with get_conn(seeded_db) as conn:
        # Lakshmi starts without ledger consent
        assert has_active_consent(conn, "vendor_lakshmi", "ledger") is False

        script = get_consent_script("kn")
        assert script["language"] == "kn"
        assert "ಡಿಲೀಟ್" in script["script_text"]  # Kannada script mentions audio deletion

        granted = grant_consent(conn, "vendor_lakshmi", "ledger", "paytm_street_saathi", "kn")
        assert has_active_consent(conn, "vendor_lakshmi", "ledger") is True

        # Revoke takes effect immediately
        revoked = revoke_consent(conn, "vendor_lakshmi", granted["id"])
        assert revoked is not None and revoked["revoked_at"] is not None
        assert has_active_consent(conn, "vendor_lakshmi", "ledger") is False

        # Audit trail captured both grant and revoke
        runs = conn.execute(
            "SELECT trigger_type FROM agent_runs WHERE vendor_id = 'vendor_lakshmi' ORDER BY started_at ASC"
        ).fetchall()
        triggers = [r["trigger_type"] for r in runs]
        assert "consent_grant" in triggers
        assert "consent_revoke" in triggers


def test_audit_steps_are_strictly_append_only(seeded_db: Path) -> None:
    with get_conn(seeded_db) as conn:
        run_id = start_run(conn, "vendor_ramesh", trigger_type="unit_test")
        step_id = append_step(
            conn,
            run_id,
            seq=1,
            stage="test",
            tool="test_tool",
            input_payload={"x": 1},
            output_payload={"y": 2},
        )
        finish_run(conn, run_id, outcome="done")

        trace = get_run_trace(conn, run_id)
        assert trace is not None
        assert len(trace["steps"]) == 1

        # Attempt to UPDATE must abort
        with pytest.raises(sqlite3.IntegrityError, match="append-only"):
            conn.execute("UPDATE agent_steps SET guard_decision = 'deny' WHERE id = ?", (step_id,))

        # Attempt to DELETE must abort
        with pytest.raises(sqlite3.IntegrityError, match="append-only"):
            conn.execute("DELETE FROM agent_steps WHERE id = ?", (step_id,))


def test_rbac_role_scoping() -> None:
    raw_summary = {
        "vendor": {
            "id": "vendor_ramesh",
            "name": "Ramesh Kumar",
            "stall_type": "Chaat Stall",
            "language": "hi",
            "cluster_id": "blr_koramangala_01",
            "segment": "mixed_daily_restocker",
        },
        "today_ledger": {
            "cash_sales_inr": 1800,
            "digital_sales_inr": 1150,
            "total_sales_inr": 2950,
            "purchases_inr": 900,
            "dues_inr": 400,
        },
        "has_ledger_consent": True,
        "closes_last_7_days": 6,
        "last_close_date": "2026-12-18",
        "recent_runs_count": 3,
    }

    # Staff sees today's sales ONLY — no purchases, no dues
    staff_view = scope_vendor_summary_for_role("staff", raw_summary)
    assert "today_sales" in staff_view
    assert "purchases_inr" not in str(staff_view)
    assert "dues_inr" not in str(staff_view)

    # Field agent sees ZERO money figures
    fa_view = scope_vendor_summary_for_role("field_agent", raw_summary)
    assert "today_sales" not in fa_view
    assert "1800" not in str(fa_view)
    assert "1150" not in str(fa_view)
    assert fa_view["activity"]["closes_last_7_days"] == 6

    # Partner cannot access vendor summary directly
    with pytest.raises(PermissionDeniedError):
        scope_vendor_summary_for_role("partner", raw_summary)

    # Staff cannot approve payments
    with pytest.raises(PermissionDeniedError):
        require_permission("staff", "approve_payment")
