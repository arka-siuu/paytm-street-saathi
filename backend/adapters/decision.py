"""Typed Decision Layer (adapter interface + fast deterministic default policy).

Default: Saathi Decision Mini, a 0.86M-parameter model trained in-repo (backend/ml), guarded by
the deterministic policy on every yes/no trigger. Falls back to the policy if weights are missing.
Swappable to a hosted typed-decision model (e.g. Jev/Laya) via DECISION_ADAPTER_MODE=external_model
ONLY when explicit endpoint URL and API key are configured by the user.
Never calls any external API by default.
"""

from __future__ import annotations

import os
import time
from typing import Any, Literal

from pydantic import BaseModel, Field


class DecisionState(BaseModel):
    cash_gap_inr: int = 0
    pending_dues_inr: int = 0
    dues_due_soon: bool = False
    mismatch_flag: bool = False
    close_streak_days: int = 0
    hour_of_day: int = Field(default=21, ge=0, le=23)
    language: str = "hi"
    cash_in_hand_inr: int = 0
    tomorrow_restock_inr: int = 1000
    recent_shocks: list[str] = Field(default_factory=list)


class RationaleFactor(BaseModel):
    feature: str
    value: Any
    effect: str
    weight_delta: float


class DecisionOutput(BaseModel):
    source: Literal["deterministic", "local_model", "external_model"] = "deterministic"
    model_name: str = "deterministic-typed-policy-v1"
    latency_ms: float = 0.0
    card_scores: dict[str, float]
    card_order: list[str]
    emphasized_card: str
    next_step_urgency: float
    urgency_label: Literal["high", "medium", "low"]
    fire_restock_trigger: bool
    fire_due_trigger: bool
    recommended_stall_action: Literal[
        "do_nothing",
        "set_aside_buffer",
        "pay_due_early",
        "restock_smaller",
        "trim_waste_and_alert",
    ]
    action_scores: dict[str, float]
    rationale_factors: list[RationaleFactor]
    model_parameters: int | None = None
    policy_agreement: dict[str, bool] | None = None
    guard_overrides: list[str] = Field(default_factory=list)


def _clamp01(v: float) -> float:
    return round(max(0.0, min(1.0, v)), 3)


class DecisionAdapter:
    """
    Swappable typed decision policy adapter.
    Default: deterministic calibrated scoring policy.
    """

    def __init__(self, mode: str | None = None) -> None:
        self.mode = mode or os.getenv("DECISION_ADAPTER_MODE", "local_model")

    def evaluate(self, state: DecisionState) -> DecisionOutput:
        # Never call any external decision API unless explicitly configured with URL & key
        if self.mode == "external_model":
            ext_url = os.getenv("DECISION_API_URL", "")
            ext_key = os.getenv("DECISION_API_KEY", "")
            if not (ext_url and ext_key):
                # Safe deterministic fallback
                return self._evaluate_deterministic(state)
        if self.mode == "local_model":
            return self._evaluate_local_model(state)
        return self._evaluate_deterministic(state)

    def _evaluate_local_model(self, state: DecisionState) -> DecisionOutput:
        from backend.ml import decision_model as dm

        t0 = time.perf_counter()
        pred = dm.predict(state)
        policy = self._evaluate_deterministic(state)
        if pred is None:
            return policy
        cards = {k: _clamp01(v) for k, v in pred["card_scores"].items()}
        order = sorted(cards, key=lambda k: (-cards[k], k))
        actions = {k: _clamp01(v) for k, v in pred["action_scores"].items()}
        best = max(actions, key=lambda k: actions[k])
        urgency = _clamp01(pred["urgency"])
        restock, due = pred["p_restock"] >= 0.5, pred["p_due"] >= 0.5
        # Guard: yes/no triggers lead to money-related prompts, so the policy has the final say.
        overrides = []
        if restock != policy.fire_restock_trigger:
            overrides.append("fire_restock_trigger"); restock = policy.fire_restock_trigger
        if due != policy.fire_due_trigger:
            overrides.append("fire_due_trigger"); due = policy.fire_due_trigger
        latency_ms = round((time.perf_counter() - t0) * 1000.0, 3)
        p = dm.load()
        return DecisionOutput(
            source="local_model",
            model_name=dm.MODEL_NAME,
            latency_ms=latency_ms,
            card_scores=cards,
            card_order=order,
            emphasized_card=order[0],
            next_step_urgency=urgency,
            urgency_label="high" if urgency >= 0.70 else ("medium" if urgency >= 0.40 else "low"),
            fire_restock_trigger=restock,
            fire_due_trigger=due,
            recommended_stall_action=best,  # type: ignore[arg-type]
            action_scores=actions,
            rationale_factors=policy.rationale_factors,
            model_parameters=dm.param_count(p) if p else None,
            policy_agreement={
                "top_card": order[0] == policy.emphasized_card,
                "action": best == policy.recommended_stall_action,
                "urgency_label": (urgency >= 0.70) == (policy.next_step_urgency >= 0.70),
            },
            guard_overrides=overrides,
        )

    def _evaluate_deterministic(self, state: DecisionState) -> DecisionOutput:
        t0 = time.perf_counter()
        factors: list[RationaleFactor] = []

        # Base calibrated scores for the 4 vendor screen tiles
        gap_score = 0.25
        dues_score = 0.20
        sales_score = 0.35
        purchases_score = 0.22

        # 1. Cash gap signal
        if state.cash_gap_inr > 0:
            gap_ratio = state.cash_gap_inr / max(1, state.tomorrow_restock_inr)
            boost = min(0.72, 0.38 + gap_ratio * 0.45)
            gap_score += boost
            factors.append(
                RationaleFactor(
                    feature="cash_gap_inr",
                    value=state.cash_gap_inr,
                    effect="Elevates Tomorrow's Gap tile & urgency",
                    weight_delta=round(boost, 3),
                )
            )

        # 2. Supplier dues signal
        if state.pending_dues_inr > 0:
            due_boost = 0.35 + (0.25 if state.dues_due_soon else 0.0)
            if state.cash_in_hand_inr > 0 and state.pending_dues_inr >= 0.35 * state.cash_in_hand_inr:
                due_boost += 0.15
            dues_score += due_boost
            factors.append(
                RationaleFactor(
                    feature="pending_dues_inr",
                    value=state.pending_dues_inr,
                    effect="Elevates Supplier Dues tile" + (" (due soon)" if state.dues_due_soon else ""),
                    weight_delta=round(due_boost, 3),
                )
            )

        # 3. Settlement mismatch signal
        if state.mismatch_flag:
            sales_score += 0.52
            factors.append(
                RationaleFactor(
                    feature="mismatch_flag",
                    value=True,
                    effect="Highlights Sales tile to verify Paytm settlement vs spoken figure",
                    weight_delta=0.52,
                )
            )

        # 4. Recent shocks signal
        if "ingredient_spike" in state.recent_shocks:
            purchases_score += 0.45
            gap_score += 0.12
            factors.append(
                RationaleFactor(
                    feature="recent_shocks",
                    value="ingredient_spike",
                    effect="Highlights Purchases & Restock pressure",
                    weight_delta=0.45,
                )
            )
        if "monsoon_drop" in state.recent_shocks:
            gap_score += 0.18
            factors.append(
                RationaleFactor(
                    feature="recent_shocks",
                    value="monsoon_drop",
                    effect="Increases cash-buffer protection urgency",
                    weight_delta=0.18,
                )
            )
        if "credit_crunch" in state.recent_shocks:
            dues_score += 0.25
            factors.append(
                RationaleFactor(
                    feature="recent_shocks",
                    value="credit_crunch",
                    effect="Prioritizes early supplier due settlement",
                    weight_delta=0.25,
                )
            )

        # 5. Closing-time & streak nuance
        if state.hour_of_day >= 20 and state.cash_gap_inr > 0:
            gap_score += 0.06
            factors.append(
                RationaleFactor(
                    feature="hour_of_day",
                    value=state.hour_of_day,
                    effect="Late-evening close leaves short window before morning mandi",
                    weight_delta=0.06,
                )
            )
        if state.close_streak_days < 4:
            sales_score += 0.05
            factors.append(
                RationaleFactor(
                    feature="close_streak_days",
                    value=state.close_streak_days,
                    effect="Encourages consistent daily close habit (pilot 4-of-7 goal)",
                    weight_delta=0.05,
                )
            )

        card_scores = {
            "gap": _clamp01(gap_score),
            "dues": _clamp01(dues_score),
            "sales": _clamp01(sales_score),
            "purchases": _clamp01(purchases_score),
        }
        card_order = sorted(card_scores.keys(), key=lambda k: (-card_scores[k], k))
        emphasized = card_order[0]

        # Calibrated urgency score for next step
        urgency = _clamp01(
            0.15
            + (0.45 if state.cash_gap_inr > 0 else 0.0)
            + (0.20 if state.mismatch_flag else 0.0)
            + (0.15 if state.dues_due_soon else 0.0)
            + (0.10 if len(state.recent_shocks) > 0 else 0.0)
        )
        urgency_label: Literal["high", "medium", "low"] = (
            "high" if urgency >= 0.70 else ("medium" if urgency >= 0.40 else "low")
        )

        # Calibrated stall action scores (used by both Arena & Vendor policy)
        action_scores = {
            "set_aside_buffer": _clamp01(
                0.35 + (0.45 if state.cash_gap_inr == 0 and state.cash_in_hand_inr > state.tomorrow_restock_inr else 0.15)
                + (0.15 if "monsoon_drop" in state.recent_shocks else 0.0)
            ),
            "restock_smaller": _clamp01(
                0.25 + (0.55 if state.cash_gap_inr > 0 else 0.0)
                + (0.25 if "ingredient_spike" in state.recent_shocks else 0.0)
                + (0.20 if "monsoon_drop" in state.recent_shocks else 0.0)
            ),
            "pay_due_early": _clamp01(
                0.15 + (0.50 if state.pending_dues_inr > 0 and state.cash_in_hand_inr >= state.pending_dues_inr else 0.0)
                + (0.25 if state.dues_due_soon or "credit_crunch" in state.recent_shocks else 0.0)
            ),
            "trim_waste_and_alert": _clamp01(
                0.20 + (0.40 if state.mismatch_flag else 0.0) + (0.20 if state.cash_gap_inr > 0 else 0.0)
            ),
            "do_nothing": 0.10,
        }
        best_action = max(action_scores.keys(), key=lambda k: action_scores[k])

        latency_ms = round((time.perf_counter() - t0) * 1000.0, 3)

        return DecisionOutput(
            source="deterministic",
            model_name="deterministic-typed-policy-v1",
            latency_ms=latency_ms,
            card_scores=card_scores,
            card_order=card_order,
            emphasized_card=emphasized,
            next_step_urgency=urgency,
            urgency_label=urgency_label,
            fire_restock_trigger=state.cash_gap_inr > 0,
            fire_due_trigger=state.pending_dues_inr > 0 and (state.dues_due_soon or "credit_crunch" in state.recent_shocks),
            recommended_stall_action=best_action,  # type: ignore[arg-type]
            action_scores=action_scores,
            rationale_factors=factors,
        )
