from datetime import date, timedelta
from pathlib import Path

import numpy as np

from backend.db.database import get_conn, init_db
from backend.db.seed import seed_database
from backend.services import forecast_agent as fa
from backend.services.close_pipeline import run_voice_close


def _hist(costs, sales=3000):
    d0 = date(2026, 12, 1)
    return [{"date": (d0 + timedelta(days=i)).isoformat(), "sales": sales + (i % 3) * 50, "cost": c} for i, c in enumerate(costs)]


def test_detects_a_price_hike_and_prices_it_into_the_week():
    hist = _hist([1000] * 14 + [1250, 1260, 1240])
    hike = fa.detect_cost_hike(hist)
    assert 20 <= hike <= 30
    fc = fa.monte_carlo(hist, money_available=5000, dues=0, rng=np.random.default_rng(1), hike_pct=hike)
    assert fc["hike_week_cost_inr"] > 0 and fc["cost_p50"] >= 1200
    assert fa.detect_cost_hike(_hist([1000] * 17)) == 0.0


def test_short_risk_probability_and_self_queued_reminder():
    hist = _hist([900, 1100, 1300, 1000, 1200, 1400, 1000, 1250])
    risky = fa.monte_carlo(hist, money_available=1150, dues=0, rng=np.random.default_rng(2))
    safe = fa.monte_carlo(hist, money_available=5000, dues=0, rng=np.random.default_rng(2))
    assert 0.3 < risky["prob_short"] < 1.0 and safe["prob_short"] == 0.0
    trig = fa.risk_trigger({"status": "forecast", **risky, "risk": risky["prob_short"] >= fa.RISK_FIRE})
    assert trig and trig["rule_id"] == "forecast_short_risk"


def test_close_runs_forecast_steps_and_next_close_scores_the_outcome(tmp_path: Path):
    db = tmp_path / "t.db"
    init_db(db)
    seed_database(db, reset=True)
    d0, d1 = date.today().isoformat(), (date.today() + timedelta(days=1)).isoformat()
    with get_conn(db) as conn:
        cal = fa.calibration(conn)
        assert cal["backfill"]["resolved"] >= 20 and cal["backfill"]["band_coverage_pct"] is not None
        r = run_voice_close(conn, "vendor_ramesh", transcript="Aaj 1,800 cash aaya, 1,200 Paytm pe, tel 900 ka liya.",
                            close_date=d0, idempotency_key="a", provider_override="fallback_local")
        fc = r["forecast"]
        assert fc["status"] == "forecast" and fc["sales_p10"] <= fc["sales_p50"] <= fc["sales_p90"]
        # re-running the same close replaces, not duplicates, tomorrow's forecast
        run_voice_close(conn, "vendor_ramesh", transcript="Aaj 1,800 cash aaya, 1,200 Paytm pe, tel 900 ka liya.",
                        close_date=d0, idempotency_key="a2", provider_override="fallback_local", followup_answer="haan")
        n = conn.execute("SELECT COUNT(*) c FROM agent_forecasts WHERE vendor_id='vendor_ramesh' AND for_date=? AND status='open'", (d1,)).fetchone()["c"]
        assert n == 1
        r2 = run_voice_close(conn, "vendor_ramesh", transcript="Aaj 2,000 cash aaya, 1,000 Paytm pe, tel 900 ka liya.",
                             close_date=d1, idempotency_key="b", provider_override="fallback_local")
        oc = r2["outcome_check"]
        assert oc is not None and oc["actual_sales"] >= 2000  # cash 2,000 + whatever Paytm settled
        stages = [x["stage"] for x in conn.execute("SELECT stage FROM agent_steps WHERE run_id=? ORDER BY seq", (r2["run_id"],))]
        assert stages.index("outcome_check") < stages.index("forecast") < stages.index("explanation_and_validation")
        assert fa.calibration(conn, "vendor_ramesh")["live"]["resolved"] == 1
