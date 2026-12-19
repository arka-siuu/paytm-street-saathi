"""Unit tests for Typed Decision Layer, Card-Priority Scoring, and Merchant Survival Arena determinism & math."""

from __future__ import annotations

from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from backend.adapters.decision import DecisionAdapter, DecisionState
from backend.api.main import app
from backend.core.survival_sim import get_prerecorded_sample_arena, run_survival_arena
from backend.db.seed import seed_database


def test_decision_adapter_deterministic_scores_and_card_priority() -> None:
    adapter = DecisionAdapter(mode="deterministic")

    # Case 1: Cash gap dominates -> 'gap' card emphasized, high urgency
    out_gap = adapter.evaluate(
        DecisionState(
            cash_gap_inr=600,
            pending_dues_inr=400,
            dues_due_soon=False,
            mismatch_flag=False,
            cash_in_hand_inr=1200,
            tomorrow_restock_inr=1400,
        )
    )
    assert out_gap.source == "deterministic"
    assert out_gap.emphasized_card == "gap"
    assert out_gap.card_order[0] == "gap"
    assert out_gap.fire_restock_trigger is True
    assert all(0.0 <= v <= 1.0 for v in out_gap.card_scores.values())

    # Case 2: Settlement mismatch with zero gap -> 'sales' card rises to top
    out_mis = adapter.evaluate(
        DecisionState(
            cash_gap_inr=0,
            pending_dues_inr=0,
            mismatch_flag=True,
            cash_in_hand_inr=1800,
            tomorrow_restock_inr=1000,
        )
    )
    assert out_mis.emphasized_card == "sales"

    # Case 3: Urgent due with credit crunch -> 'dues' card rises to top
    out_due = adapter.evaluate(
        DecisionState(
            cash_gap_inr=0,
            pending_dues_inr=700,
            dues_due_soon=True,
            mismatch_flag=False,
            cash_in_hand_inr=1000,
            tomorrow_restock_inr=900,
            recent_shocks=["credit_crunch"],
        )
    )
    assert out_due.emphasized_card == "dues"
    assert out_due.fire_due_trigger is True

    # Case 4: Requesting external_model without URL/key safely falls back to deterministic
    safe_ext = DecisionAdapter(mode="external_model").evaluate(DecisionState(cash_gap_inr=500))
    assert safe_ext.source == "deterministic"


def test_survival_arena_reproducibility_fairness_and_speed() -> None:
    shocks = [
        {"id": "monsoon_drop", "start_day": 8, "duration_days": 5},
        {"id": "ingredient_spike", "start_day": 15, "duration_days": 5},
    ]
    run_a = run_survival_arena(seed=42, horizon_days=30, plans=["do_nothing", "saathi_plan"], shocks=shocks)
    run_b = run_survival_arena(seed=42, horizon_days=30, plans=["do_nothing", "saathi_plan"], shocks=shocks)

    # Bit-for-bit reproducible survival math (excluding compute_ms / latency_ms)
    assert run_a["stalls_count"] == 50
    assert run_a["horizon_days"] == 30
    assert run_a["plans"]["do_nothing"]["stalls_survived"] == run_b["plans"]["do_nothing"]["stalls_survived"]
    assert run_a["plans"]["saathi_plan"]["stalls_survived"] == run_b["plans"]["saathi_plan"]["stalls_survived"]
    assert run_a["plans"]["saathi_plan"]["median_ending_cash_inr"] == run_b["plans"]["saathi_plan"]["median_ending_cash_inr"]

    # Saathi plan beats or equals Do Nothing under shocks
    assert run_a["plans"]["saathi_plan"]["survival_rate_pct"] > run_a["plans"]["do_nothing"]["survival_rate_pct"]

    # Fast enough for live stage demo (< 5000ms target; typically < 150ms)
    assert run_a["compute_ms"] < 5000.0

    # Strict disclaimer & number/wording validation passed
    assert "Simulation, not a prediction. Not a credit assessment." in run_a["disclaimer"]
    assert run_a["summary_validator_passed"] is True
    assert run_a["summary_unsupported_numbers"] == []

    # Sample mode works with zero errors
    sample = get_prerecorded_sample_arena()
    assert sample["mode"] == "sample_prerecorded"
    assert len(sample["plans"]) == 4


def test_arena_and_decision_api_endpoints_and_partner_isolation(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    db_path = tmp_path / "test_arena_api.db"
    monkeypatch.setenv("DATABASE_PATH", str(db_path))
    monkeypatch.setenv("LLM_PROVIDER", "fallback_local")
    seed_database(db_path=db_path, reset=True)

    with TestClient(app) as client:
        # Live arena API
        res = client.post(
            "/api/arena/run",
            json={
                "seed": 42,
                "horizon_days": 30,
                "plans": ["do_nothing", "saathi_plan"],
                "shocks": [{"id": "monsoon_drop", "start_day": 8, "duration_days": 5}],
            },
        )
        assert res.status_code == 200
        body = res.json()
        assert body["mode"] == "live_deterministic"
        assert body["stalls_count"] == 50

        # Sample arena API
        sres = client.get("/api/arena/sample")
        assert sres.status_code == 200
        assert sres.json()["mode"] == "sample_prerecorded"

        # Close logs decision_policy in append-only audit trail
        cls = client.post(
            "/api/vendors/vendor_ramesh/closes",
            json={
                "transcript": "Aaj 1,800 cash aaya, 1,200 Paytm pe, tel aur pyaaz 900 ka liya, gas wale ko 400 dena baaki hai.",
                "provider_override": "fallback_local",
            },
        ).json()
        assert cls["decision"]["source"] in {"local_model", "deterministic"}
        traces = client.get("/api/ops/traces?vendor_id=vendor_ramesh").json()
        assert any(s["stage"] == "decision_policy" for s in traces[0]["steps"])

        # Partner inbox NEVER receives simulation output
        cns = client.post(
            "/api/vendors/vendor_ramesh/consents",
            json={"purpose": "share_with:partner_kiran_nbfc:offer_ramesh_wc", "grantee": "partner_kiran_nbfc", "language": "hi"},
        ).json()
        inbox = client.get("/api/partner/partner_kiran_nbfc/inbox/vendor_ramesh/offer_ramesh_wc").json()
        assert "survival" not in str(inbox).lower()
        assert "simulation" not in str(inbox).lower()
        client.post(f"/api/vendors/vendor_ramesh/consents/{cns['id']}/revoke")
