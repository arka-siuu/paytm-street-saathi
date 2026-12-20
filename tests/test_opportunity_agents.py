from datetime import date, timedelta
from pathlib import Path

import pytest

from backend.db.database import get_conn, init_db
from backend.db.seed import seed_database
from backend.services import opportunity_agents as oa
from backend.services.consent import grant_consent


@pytest.fixture()
def db(tmp_path: Path):
    p = tmp_path / "t.db"
    init_db(p)
    seed_database(p, reset=True)
    return p


def _by(board, vendor):
    return {r["kind"]: r for r in board["recommendations"] if r["vendor_id"] == vendor}


def test_rising_business_raises_the_score_and_flags_a_good_borrower(db):
    with get_conn(db) as conn:
        b = oa.board(conn)
        farid = next(s for s in b["scores"] if s["vendor_id"] == "vendor_farid")
        hist = [h["score"] for h in farid["history"]]
        assert hist[-1] > hist[0] and farid["score"] >= oa.GOOD_BORROWER_SCORE
        recs = _by(b, "vendor_farid")
        assert {"good_borrower", "score_up", "collect_owed"} <= set(recs)
        # credit is a consent request to the partner, never an approval
        assert recs["good_borrower"]["status"] == "needs_consent"
        assert "partner decides" in recs["good_borrower"]["action"]


def test_steady_business_scores_flat_and_declining_one_gets_win_back_and_claim_help(db):
    with get_conn(db) as conn:
        b = oa.board(conn)
        ramesh = next(s for s in b["scores"] if s["vendor_id"] == "vendor_ramesh")
        assert max(h["score"] for h in ramesh["history"]) - min(h["score"] for h in ramesh["history"]) <= 6
        selvi = _by(b, "vendor_selvi")
        assert "win_back" in selvi and "claim_help" in selvi
        assert selvi["claim_help"]["status"] == "needs_consent"


def test_planner_skips_without_ledger_consent_then_includes_after_consent(db):
    with get_conn(db) as conn:
        out = oa.run_for_vendor(conn, "vendor_lakshmi", trigger="test")
        assert out["plan"]["tasks"] == [] and "consent" in out["plan"]["skip"]
        grant_consent(conn, "vendor_lakshmi", "ledger", "paytm_street_saathi", "kn")
        out = oa.run_for_vendor(conn, "vendor_lakshmi", trigger="test")
        assert "build_evidence" in out["plan"]["tasks"] and out["score"]["score"] > 0


def test_checker_blocks_untraced_numbers_and_approval_wording(db):
    with get_conn(db) as conn:
        ev = oa.build(conn, "vendor_ramesh", (date.today() - timedelta(days=1)).isoformat())
        bad = {"kind": "good_borrower", "title": "Approved loan of ₹99,999", "action": "Guaranteed approval", "evidence": {"score": 80}}
        res = oa.check(conn, "vendor_ramesh", bad, ev)
        names = {c["name"]: c["ok"] for c in res["checks"]}
        assert res["status"] == "blocked" and not names["numbers_traceable"] and not names["wording"]


def test_every_agent_step_is_in_the_audit_trace(db):
    with get_conn(db) as conn:
        out = oa.run_for_vendor(conn, "vendor_farid", trigger="test")
        stages = [r["stage"] for r in conn.execute("SELECT stage FROM agent_steps WHERE run_id=? ORDER BY seq", (out["run_id"],))]
        assert stages == ["agent_planner", "agent_builder", "agent_scorer", "agent_recommender", "agent_checker"]
        # re-running updates the open recommendation instead of duplicating it
        n = conn.execute("SELECT COUNT(*) c FROM agent_recommendations WHERE vendor_id='vendor_farid' AND kind='good_borrower'").fetchone()["c"]
        assert n == 1
