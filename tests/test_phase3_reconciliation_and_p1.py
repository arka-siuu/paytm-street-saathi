"""Phase 3 & P1 backend unit tests: reconciliation mismatch, gap math, idempotency, expiry, consent-gated partner inbox, history by voice."""

from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import pytest

from backend.adapters.paytm import PartnerAdapter, PaymentProposalAdapter, SettlementAdapter
from backend.core.math_engine import check_proactive_vendor_triggers, compute_cash_gap, query_history_by_voice
from backend.db.database import get_conn
from backend.db.seed import seed_database
from backend.services.close_pipeline import ClosePipelineError, run_voice_close
from backend.services.consent import grant_consent, revoke_consent


@pytest.fixture()
def seeded_db(tmp_path: Path) -> Path:
    db_path = tmp_path / "test_phase3.db"
    seed_database(db_path=db_path, reset=True, reference_date=date(2026, 12, 19))
    return db_path


def test_ramesh_headline_close_flags_mismatch_and_computes_cash_gap(seeded_db: Path) -> None:
    with get_conn(seeded_db) as conn:
        result = run_voice_close(
            conn,
            "vendor_ramesh",
            transcript="Aaj 1,800 cash aaya, 1,200 Paytm pe, tel aur pyaaz 900 ka liya, gas wale ko 400 dena baaki hai.",
            close_date="2026-12-19",
            idempotency_key="ramesh_demo_001",
            provider_override="fallback_local",
        )
        # Reconciliation caught Rs 1,200 claimed vs Rs 1,150 authoritative settlement!
        assert result["reconciliation_status"] == "mismatch_flagged"
        assert result["reconciliation"]["settlement_digital_inr"] == 1150
        assert result["reconciliation"]["claimed_digital_inr"] == 1200
        assert result["reconciliation"]["authoritative_digital_inr"] == 1150
        assert result["reconciliation"]["needs_vendor_confirmation"] is True

        # Both figures stored in ledger_entries (settlement authoritative, spoken non-authoritative)
        digital_rows = conn.execute(
            "SELECT source, amount_inr, is_authoritative FROM ledger_entries WHERE close_id = ? AND mode = 'digital'",
            (result["id"],),
        ).fetchall()
        by_src = {r["source"]: (r["amount_inr"], r["is_authoritative"]) for r in digital_rows}
        assert by_src["settlement"] == (1150, 1)
        assert by_src["spoken"] == (1200, 0)

        # Money check: float 300 + cash 1800 - purchases 900 = 1200 cash in hand, plus Rs 1150 received on Paytm
        # = 2350 available; restock (~1350) + gas due (400) = ~1750 needed -> covered, so the step is paying the due.
        assert result["gap"]["cash_in_hand_inr"] == 1200
        assert result["gap"]["paytm_received_inr"] == 1150
        assert result["gap"]["money_available_inr"] == 2350
        assert result["gap"]["cash_gap_inr"] == 0
        assert result["next_step"]["type"] == "pay_due"
        assert result["next_step"]["number_validator_passed"] is True
        assert result["next_step"]["wording_validator_passed"] is True
        assert result["next_step"]["unsupported_numbers"] == []

        # Idempotent replay returns same close without double-posting
        replay = run_voice_close(
            conn,
            "vendor_ramesh",
            transcript="Aaj 1,800 cash aaya, 1,200 Paytm pe, tel aur pyaaz 900 ka liya, gas wale ko 400 dena baaki hai.",
            close_date="2026-12-19",
            idempotency_key="ramesh_demo_001",
            provider_override="fallback_local",
        )
        assert replay["idempotent_replay"] is True
        assert replay["id"] == result["id"]


def test_close_blocked_without_consent_and_when_ai_off(seeded_db: Path) -> None:
    with get_conn(seeded_db) as conn:
        # Lakshmi has no ledger consent yet -> MUST block
        with pytest.raises(ClosePipelineError) as exc:
            run_voice_close(conn, "vendor_lakshmi", transcript="Ivattu 1200 cash marata", provider_override="fallback_local")
        assert exc.value.code == "CONSENT_REQUIRED"

        # Turn AI OFF -> Ramesh voice close MUST block
        conn.execute("UPDATE system_settings SET value = 'false' WHERE key = 'ai_enabled'")
        with pytest.raises(ClosePipelineError) as exc2:
            run_voice_close(conn, "vendor_ramesh", transcript="Aaj 1800 cash", provider_override="fallback_local")
        assert exc2.value.code == "AI_DISABLED"


def test_payment_proposal_idempotency_expiry_single_use_and_anomaly_hold(seeded_db: Path) -> None:
    adapter = PaymentProposalAdapter()
    with get_conn(seeded_db) as conn:
        # Normal proposal to verified gas supplier
        p1 = adapter.create_proposal(conn, "vendor_ramesh", "Balaji Gas", 400, idempotency_key="pay_key_1")
        assert p1["state"] == "proposed"
        assert p1["is_simulated"] is True
        assert p1["fee_inr"] == 0.0

        # Idempotent replay with same params succeeds
        p1_dup = adapter.create_proposal(conn, "vendor_ramesh", "Balaji Gas", 400, idempotency_key="pay_key_1")
        assert p1_dup["idempotent_replay"] is True
        assert p1_dup["id"] == p1["id"]

        # Reusing same idempotency key with DIFFERENT amount is rejected
        with pytest.raises(ValueError, match="different payment parameters"):
            adapter.create_proposal(conn, "vendor_ramesh", "Balaji Gas", 500, idempotency_key="pay_key_1")

        # Approve stops at simulated PIN handoff; second approval (reuse) is rejected
        approved = adapter.approve_proposal(conn, "vendor_ramesh", p1["id"])
        assert approved["state"] == "approved_pin_handoff"
        assert approved["money_moved"] is False
        with pytest.raises(ValueError, match="already used"):
            adapter.approve_proposal(conn, "vendor_ramesh", p1["id"])

        # Expired proposal (>10 mins) is rejected
        p_exp = adapter.create_proposal(conn, "vendor_ramesh", "Balaji Gas", 400, idempotency_key="pay_key_exp")
        future = datetime.now(timezone.utc) + timedelta(minutes=11)
        with pytest.raises(ValueError, match="expired"):
            adapter.approve_proposal(conn, "vendor_ramesh", p_exp["id"], now_override=future)

        # Anomaly hold: amount far above typical (Rs 2,500 vs Rs 400 typical)
        p_anom = adapter.create_proposal(conn, "vendor_ramesh", "Balaji Gas", 2500, idempotency_key="pay_key_anom")
        assert p_anom["state"] == "held_for_review"
        assert p_anom["fee_inr"] == 10.0  # 0.4% of 2500 shown before approval
        with pytest.raises(ValueError, match="held for review"):
            adapter.approve_proposal(conn, "vendor_ramesh", p_anom["id"])

        # Anomaly hold: new unverified payee
        p_new = adapter.create_proposal(conn, "vendor_ramesh", "Unknown Stranger", 300, idempotency_key="pay_key_new")
        assert "new_unverified_payee" in p_new["anomaly_flags"]


def test_partner_inbox_consent_gate_empty_grant_revoke(seeded_db: Path) -> None:
    partner = PartnerAdapter()
    with get_conn(seeded_db) as conn:
        # 1. Before consent -> EMPTY & blocked read logged
        inbox1 = partner.read_partner_inbox(conn, "partner_kiran_nbfc", "vendor_ramesh", "offer_ramesh_wc")
        assert inbox1["access_granted"] is False
        assert inbox1["consented_payload"] is None

        # 2. Vendor grants purpose-bound consent -> ONLY consented fields returned
        cns = grant_consent(
            conn, "vendor_ramesh", "share_with:partner_kiran_nbfc:offer_ramesh_wc", "partner_kiran_nbfc", "hi"
        )
        inbox2 = partner.read_partner_inbox(conn, "partner_kiran_nbfc", "vendor_ramesh", "offer_ramesh_wc")
        assert inbox2["access_granted"] is True
        assert "14d_avg_daily_sales_inr" in inbox2["consented_payload"]
        assert "phone" not in inbox2["consented_payload"]

        # 3. Vendor revokes -> IMMEDIATELY empty again & blocked read logged
        revoke_consent(conn, "vendor_ramesh", cns["id"])
        inbox3 = partner.read_partner_inbox(conn, "partner_kiran_nbfc", "vendor_ramesh", "offer_ramesh_wc")
        assert inbox3["access_granted"] is False
        assert inbox3["consented_payload"] is None

        # Verify blocked reads are logged in partner_access_logs
        blocked_count = conn.execute(
            "SELECT COUNT(*) AS c FROM partner_access_logs WHERE vendor_id = 'vendor_ramesh' AND allowed = 0"
        ).fetchone()["c"]
        assert blocked_count == 2


def test_voice_history_and_proactive_triggers(seeded_db: Path) -> None:
    with get_conn(seeded_db) as conn:
        hist = query_history_by_voice(
            conn, "vendor_ramesh", "last Tuesday kitna kamaya", language="hi", reference_date=date(2026, 12, 19)
        )
        assert hist["total_sales_inr"] == hist["cash_sales_inr"] + hist["digital_sales_inr"]
        assert hist["total_sales_inr"] > 0
        assert "2026-12-15" in hist["dates_queried"]

        # Selvi has missed_close and sales_dip triggers!
        selvi_triggers = check_proactive_vendor_triggers(conn, "vendor_selvi", reference_date=date(2026, 12, 19))
        rule_ids = {t["rule_id"] for t in selvi_triggers}
        assert "missed_close" in rule_ids
        assert "sales_dip" in rule_ids
