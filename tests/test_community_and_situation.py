"""Unit tests for Jevolution-inspired Arena traits/signals, merchant sudden situations, and Community Knowledge Graph."""

from __future__ import annotations

from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from backend.api.main import app
from backend.core.survival_sim import run_survival_arena
from backend.db.seed import seed_database


def test_arena_traits_signals_and_custom_merchant_shock() -> None:
    res = run_survival_arena(
        seed=42,
        horizon_days=30,
        plans=["do_nothing", "saathi_plan"],
        shocks=[{"id": "monsoon_drop", "start_day": 8, "duration_days": 5}],
        custom_shock={
            "label": "Gas cylinder burst + sudden oil jump",
            "start_day": 4,
            "duration_days": 4,
            "sales_mult": 0.80,
            "cost_mult": 1.25,
            "extra_cost_inr": 350,
            "due_pressure": True,
        },
    )
    saathi = res["plans"]["saathi_plan"]
    base = res["plans"]["do_nothing"]

    # Every stall has Bengaluru zone, cart type, and sticky habits/traits
    s0 = saathi["stalls"][0]
    assert s0["zone"] in {"Koramangala 80ft", "HSR 27th Main", "Indiranagar 100ft", "BTM Food St"}
    assert "stock_discipline" in s0["final_traits"]
    assert "due_vigilance" in s0["final_traits"]

    # Saathi plan builds stronger sticky habits & sends peer signals
    assert saathi["daily_series"][-1]["avg_habit_pct"] > base["daily_series"][-1]["avg_habit_pct"]
    assert sum(d["signals_sent"] for d in saathi["daily_series"]) > 0
    assert saathi["survival_rate_pct"] > base["survival_rate_pct"]

    # Causal ground-truth explainability: stall attributes + per-day rupee accounting + reasons present
    assert s0["attributes"]["fixed_overhead_inr"] == 650
    assert s0["attributes"]["base_sales_inr"] > 0
    day0 = s0["daily_states"][0]
    assert day0["net_day_inr"] == day0["sales_inr"] - day0["cost_inr"] - day0["fixed_overhead_inr"] - day0["penalty_inr"]
    assert len(day0["reason_text"]) > 5
    # Saathi plan saves perishable restock & avoids penalties vs Do Nothing
    assert saathi["daily_series"][-1]["avg_cum_cost_inr"] < base["daily_series"][-1]["avg_cum_cost_inr"]
    assert saathi["daily_series"][-1]["avg_cum_penalty_inr"] <= base["daily_series"][-1]["avg_cum_penalty_inr"]


def test_sudden_situation_and_community_knowledge_graph_api(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    db_path = tmp_path / "test_comm.db"
    monkeypatch.setenv("DATABASE_PATH", str(db_path))
    monkeypatch.setenv("LLM_PROVIDER", "fallback_local")
    seed_database(db_path=db_path, reset=True)

    with TestClient(app) as client:
        # Merchant reports a sudden real-world situation
        sit = client.post(
            "/api/vendors/vendor_ramesh/situation",
            json={"situation_text": "Refined oil rate jumped 350 rupees today and heavy rain started"},
        )
        assert sit.status_code == 200
        body = sit.json()
        assert body["validator_passed"] is True
        assert body["unsupported_numbers"] == []
        assert body["impact"]["adjusted_restock_inr"] > body["impact"]["base_restock_inr"]
        assert body["decision"]["source"] in {"deterministic", "local_model"}

        # Community Knowledge Graph returns pooled nodes, edges, peer insights, and field stories
        graph = client.get("/api/community/graph?vendor_id=vendor_ramesh")
        assert graph.status_code == 200
        g = graph.json()
        assert g["privacy_threshold_min_stalls"] == 20
        assert len(g["nodes"]) >= 10
        assert len(g["edges"]) >= 10
        assert len(g["field_stories"]) == 4
        # Ensure zero individual vendor phone numbers or VPAs leak in community graph
        assert "+91" not in str(g)
        assert "@paytm" not in str(g)

        # Universal scenario interpreter accepts ANY scenario with transparent ground-truth context & honest limits
        for text, expected_cat in [
            ("wife is leaving and family crisis", "Personal / Family Emergency"),
            ("BBMP bandh and road dug up", "Civic / Bandh / Street Disruption"),
            ("global geopolitical oil shock news", "Wholesale Mandi Price Spike"),
            ("random unexpected macro news event", "Macro / External News Shock"),
        ]:
            ir = client.post("/api/arena/interpret-shock", json={"scenario_text": text, "start_day": 8})
            assert ir.status_code == 200
            ib = ir.json()
            assert ib["category"] == expected_cat
            assert len(ib["ground_truth_context"]) > 20
            assert len(ib["evidence_note"]) > 20
            assert len(ib["honest_limit"]) > 15


def test_situation_counts_paytm_money_like_the_close(tmp_path):
    """The sudden-situation check must start from cash + Paytm (money_available), not cash alone."""
    from backend.db.database import get_conn, init_db
    from backend.db.seed import seed_database
    from backend.services.close_pipeline import run_voice_close
    from backend.services.community_graph import evaluate_sudden_situation

    db = tmp_path / "s.db"
    init_db(db)
    seed_database(db, reset=True)
    with get_conn(db) as conn:
        r = run_voice_close(conn, "vendor_ramesh", transcript="Aaj 1,800 cash aaya, 1,200 Paytm pe, tel aur pyaaz 900 ka liya, gas wale ko 400 dena baaki hai.",
                            language="hi", idempotency_key="sit", provider_override="fallback_local")
        out = evaluate_sudden_situation(conn, "vendor_ramesh", "it rained all evening, few customers came")
        assert r["gap"]["money_available_inr"] > r["gap"]["cash_in_hand_inr"]
        # with no shock to costs, cash + Paytm (2,350) still covers restock + dues for Ramesh
        assert out["impact"]["projected_cash_inr"] >= r["gap"]["cash_in_hand_inr"]
