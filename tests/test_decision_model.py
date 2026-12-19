"""The in-repo trained decision model loads, is small and fast, and never overrides the policy on triggers."""

from __future__ import annotations

import pytest

from backend.adapters.decision import DecisionAdapter, DecisionState
from backend.ml import decision_model as dm

pytestmark = pytest.mark.skipif(dm.load() is None, reason="model weights not trained yet")


def test_model_is_under_one_million_parameters_and_fast() -> None:
    assert 500_000 < dm.param_count(dm.load()) < 1_000_000
    out = DecisionAdapter(mode="local_model").evaluate(DecisionState(cash_gap_inr=600, pending_dues_inr=400, cash_in_hand_inr=1200, tomorrow_restock_inr=1400))
    assert out.source == "local_model" and out.model_name == dm.MODEL_NAME
    assert out.latency_ms < 50
    assert out.emphasized_card == "gap"


def test_triggers_always_match_policy() -> None:
    policy = DecisionAdapter(mode="deterministic")
    model = DecisionAdapter(mode="local_model")
    states = [
        DecisionState(cash_gap_inr=g, pending_dues_inr=d, dues_due_soon=soon, cash_in_hand_inr=1000, recent_shocks=sh)
        for g in (0, 1, 500) for d in (0, 1, 999) for soon in (False, True) for sh in ([], ["credit_crunch"])
    ]
    for s in states:
        m, p = model.evaluate(s), policy.evaluate(s)
        assert (m.fire_restock_trigger, m.fire_due_trigger) == (p.fire_restock_trigger, p.fire_due_trigger)


def test_missing_weights_fall_back_to_policy(monkeypatch) -> None:
    monkeypatch.setattr(dm, "predict", lambda state: None)
    assert DecisionAdapter(mode="local_model").evaluate(DecisionState(cash_gap_inr=500)).source == "deterministic"
