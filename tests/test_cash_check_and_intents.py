"""Cash count verification, the corrected money check, and 'thinking of adding X' follow-ups."""

from datetime import date, timedelta

from backend.core.math_engine import check_cash_count, compute_cash_gap
from backend.db.database import get_conn, init_db
from backend.db.seed import seed_database
from backend.services import intents
from backend.services.close_pipeline import run_voice_close


def _fresh(tmp_path):
    db = tmp_path / "t.db"
    init_db(db)
    seed_database(db, reset=True)
    return db


def test_paytm_money_counts_toward_tomorrow():
    g = compute_cash_gap(1800, 900, 400, 300, 1377, paytm_received_inr=1150)
    assert g["money_available_inr"] == 2350 and g["cash_gap_inr"] == 0 and g["next_step_type"] == "pay_due"
    short = compute_cash_gap(800, 900, 400, 300, 1377, paytm_received_inr=300)
    assert short["cash_gap_inr"] == 1377 + 400 - (200 + 300)


def test_counted_cash_overrides_the_estimate():
    g = compute_cash_gap(1800, 900, 0, 300, 1000, paytm_received_inr=0, counted_cash_inr=900)
    assert g["cash_in_hand_inr"] == 900 and g["expected_cash_inr"] == 1200 and g["cash_source"] == "counted"


def test_cash_count_tolerance():
    assert check_cash_count(1200, 1180)["status"] == "matched"
    assert check_cash_count(1200, 1000)["status"] == "mismatch"
    assert check_cash_count(1200, None) is None


def test_cash_mismatch_asks_once_then_rechecks(tmp_path):
    db = _fresh(tmp_path)
    t = "Aaj 1,800 cash aaya, 1,200 Paytm pe, tel aur pyaaz 900 ka liya, galle mein 1,000 bacha hai."
    with get_conn(db) as conn:
        first = run_voice_close(conn, "vendor_ramesh", transcript=t, close_date="2026-12-19",
                                idempotency_key="cc1", provider_override="fallback_local")
        assert first["extraction"]["followup_field"] == "cash_left"
        assert "₹200" in first["extraction"]["followup_question"]
        assert first["gap"]["cash_check"]["status"] == "asked"
        again = run_voice_close(conn, "vendor_ramesh", transcript=t, close_date="2026-12-19",
                                idempotency_key="cc2", provider_override="fallback_local",
                                followup_answer="200 ka doodh liya cash mein")
        assert again["gap"]["cash_check"]["status"] == "matched"
        assert again["gap"]["cash_in_hand_inr"] == 1000


def test_intent_is_remembered_and_followed_up(tmp_path):
    db = _fresh(tmp_path)
    today = date.today()
    with get_conn(db) as conn:
        run_voice_close(conn, "vendor_ramesh",
                        transcript="Aaj 1800 cash aaya, 900 ka tel liya, main chhole kulche bhi shuru karne ka soch raha hoon",
                        close_date=today.isoformat(), idempotency_key="in1", provider_override="fallback_local")
        assert [i["item_key"] for i in intents.open_intents(conn, "vendor_ramesh")] == ["chhole_kulche"]
        assert intents.due_followups(conn, "vendor_ramesh", today) == []  # too soon
        due = intents.due_followups(conn, "vendor_ramesh", today + timedelta(days=3))
        assert due and due[0]["zone"]["stalls_selling"] == 18 and due[0]["zone"]["source"] == "sample"
        # Seeded design-doc example: Lakshmi's bajji, three days ago
        assert intents.due_followups(conn, "vendor_lakshmi", today)[0]["item_key"] == "bajji"
