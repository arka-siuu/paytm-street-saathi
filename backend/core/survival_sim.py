"""Seeded, Deterministic Agent-Based Merchant Survival Arena (50 stalls x 30 days).

HARD GUARDRAIL:
"Simulation, not a prediction. Not a credit assessment."
Never implies loan eligibility or approval; never sent to any partner.
All simulation math is 100% deterministic code with unit tests.
"""

from __future__ import annotations

import math
import random
import statistics
import time
from typing import Any

from backend.adapters.decision import DecisionAdapter, DecisionState
from backend.core.validators import validate_explanation_numbers, validate_regulatory_wording

SIMULATION_DISCLAIMER = (
    "Simulation, not a prediction. Not a credit assessment. "
    "Parameters are assumption-based for cohort policy comparison and never imply loan eligibility or approval."
)

SHOCK_DEFINITIONS: dict[str, dict[str, Any]] = {
    "monsoon_drop": {
        "id": "monsoon_drop",
        "label": "Monsoon Footfall Drop",
        "description": "Heavy Bengaluru rain cuts street footfall by 35% for 5 days.",
        "duration_days": 5,
        "sales_mult": 0.65,
        "cost_mult": 1.0,
        "due_pressure": False,
        "missed_close_penalty": False,
        "default_start_day": 8,
    },
    "ingredient_spike": {
        "id": "ingredient_spike",
        "label": "Ingredient Price Spike",
        "description": "Edible oil & onion prices jump +28% for 6 days.",
        "duration_days": 6,
        "sales_mult": 1.0,
        "cost_mult": 1.28,
        "due_pressure": False,
        "missed_close_penalty": False,
        "default_start_day": 12,
    },
    "festival_rush": {
        "id": "festival_rush",
        "label": "Festival Rush",
        "description": "Demand surges +45% for 4 days, requiring +30% upfront restock cash.",
        "duration_days": 4,
        "sales_mult": 1.45,
        "cost_mult": 1.30,
        "due_pressure": False,
        "missed_close_penalty": False,
        "default_start_day": 16,
    },
    "credit_crunch": {
        "id": "credit_crunch",
        "label": "Supplier Credit Crunch",
        "description": "Suppliers tighten credit cycle to 1 day; unpaid dues trigger ₹180 late fee.",
        "duration_days": 6,
        "sales_mult": 1.0,
        "cost_mult": 1.05,
        "due_pressure": True,
        "missed_close_penalty": False,
        "default_start_day": 10,
    },
    "missed_closes": {
        "id": "missed_closes",
        "label": "Missed Closes (Blind Drift)",
        "description": "Vendor skips closing for 4 days; unmonitored spoilage/leakage rises.",
        "duration_days": 4,
        "sales_mult": 0.94,
        "cost_mult": 1.12,
        "due_pressure": False,
        "missed_close_penalty": True,
        "default_start_day": 6,
    },
}

PLAN_DEFINITIONS: dict[str, dict[str, str]] = {
    "do_nothing": {
        "id": "do_nothing",
        "label": "Do Nothing (Baseline)",
        "description": "No daily set-aside, no gap warning, late supplier dues.",
    },
    "saathi_plan": {
        "id": "saathi_plan",
        "label": "Saathi Plan (Typed Policy)",
        "description": "Daily set-aside + typed decision restock-gap adjustment + early due reminders.",
    },
    "pay_dues_early": {
        "id": "pay_dues_early",
        "label": "Pay Dues Early",
        "description": "Always clears supplier dues before discretionary restock.",
    },
    "restock_smaller": {
        "id": "restock_smaller",
        "label": "Restock Smaller More Often",
        "description": "Buys 18% tighter daily batches to protect cash buffer.",
    },
}

# Cohort baselines grounded in the 4 seeded personas (Farid, Ramesh, Lakshmi, Selvi)
COHORT_SPECS = [
    {
        "cohort": "cash_heavy",
        "count": 18,
        "persona_ref": "Farid & Ramesh",
        "base_sales": 2850,
        "base_cost": 1650,
        "start_cash": 1150,
        "base_due": 350,
        "min_operating_cash": 450,
        "cash_share": 0.76,
    },
    {
        "cohort": "upi_heavy",
        "count": 16,
        "persona_ref": "Selvi & Lakshmi",
        "base_sales": 2300,
        "base_cost": 1300,
        "start_cash": 1050,
        "base_due": 300,
        "min_operating_cash": 400,
        "cash_share": 0.42,
    },
    {
        "cohort": "credit_reliant",
        "count": 16,
        "persona_ref": "Ramesh (High-Due)",
        "base_sales": 2550,
        "base_cost": 1520,
        "start_cash": 900,
        "base_due": 620,
        "min_operating_cash": 450,
        "cash_share": 0.60,
    },
]

STALL_PREFIXES = [
    "Koramangala Chaat", "HSR Tea & Bajji", "Indiranagar Tiffin", "BTM Biryani",
    "Jayanagar Dosa", "Malleswaram Idli", "Marathahalli Roll", "Bellandur Momos",
    "Whitefield Chai", "JP Nagar Vada", "Yelahanka Poha", "Banashankari Puri",
    "Hebbal Kebab", "Electronic City Paratha", "MG Road Juice", "Church St Sandwich",
]


def _percentile(sorted_vals: list[int], pct: float) -> int:
    if not sorted_vals:
        return 0
    idx = (len(sorted_vals) - 1) * pct
    lo = int(math.floor(idx))
    hi = int(math.ceil(idx))
    if lo == hi:
        return sorted_vals[lo]
    return int(round(sorted_vals[lo] + (sorted_vals[hi] - sorted_vals[lo]) * (idx - lo)))


BENGALURU_ZONES = [
    {"id": "koramangala", "label": "Koramangala 80ft", "cx": 24.0, "cy": 26.0},
    {"id": "hsr", "label": "HSR 27th Main", "cx": 76.0, "cy": 26.0},
    {"id": "indiranagar", "label": "Indiranagar 100ft", "cx": 24.0, "cy": 74.0},
    {"id": "btm", "label": "BTM Food St", "cx": 76.0, "cy": 74.0},
]

CART_TYPES = ["chaat", "tea", "tiffin", "biryani", "momos", "dosa"]


def _build_stalls(seed: int) -> list[dict[str, Any]]:
    rng = random.Random(seed)
    stalls: list[dict[str, Any]] = []
    idx = 0
    for spec in COHORT_SPECS:
        for _ in range(spec["count"]):
            # Organic Bengaluru neighborhood street-market clusters (2 rows per food street, NOT a flat lattice)
            z = BENGALURU_ZONES[idx % len(BENGALURU_ZONES)]
            slot = idx // len(BENGALURU_ZONES)
            lane_col = slot % 6
            lane_side = -1 if (slot // 6) % 2 == 0 else 1
            gx = round(max(6.0, min(94.0, z["cx"] - 17.5 + lane_col * 7.0 + rng.uniform(-1.4, 1.4))), 1)
            gy = round(max(10.0, min(92.0, z["cy"] + lane_side * 9.5 + rng.uniform(-2.2, 2.2))), 1)
            prefix = STALL_PREFIXES[idx % len(STALL_PREFIXES)]
            stalls.append(
                {
                    "id": f"stall_{idx + 1:02d}",
                    "name": f"{prefix} #{idx + 1}",
                    "cohort": spec["cohort"],
                    "zone": z["label"],
                    "zone_id": z["id"],
                    "cart_type": CART_TYPES[idx % len(CART_TYPES)],
                    "persona_ref": spec["persona_ref"],
                    "grid_x": gx,
                    "grid_y": gy,
                    "base_sales": int(spec["base_sales"] * rng.uniform(0.86, 1.15)),
                    "base_cost": int(spec["base_cost"] * rng.uniform(0.88, 1.14)),
                    "start_cash": int(spec["start_cash"] * rng.uniform(0.82, 1.20)),
                    "base_due": int(spec["base_due"] * rng.uniform(0.80, 1.25)),
                    "min_operating_cash": spec["min_operating_cash"],
                    "cash_share": spec["cash_share"],
                    # Jevolution-inspired inherited sticky stall traits (0..1)
                    "init_traits": {
                        "stock_discipline": round(rng.uniform(0.35, 0.72), 2),
                        "upi_push": round(min(0.95, max(0.20, (1.0 - spec["cash_share"]) + rng.uniform(-0.1, 0.15))), 2),
                        "restock_thrift": round(rng.uniform(0.35, 0.70), 2),
                        "due_vigilance": round(rng.uniform(0.30, 0.68), 2),
                    },
                    # Pre-generate 30 daily demand/cost noise multipliers so ALL plans face the exact same world!
                    "daily_demand_noise": [round(rng.uniform(0.78, 1.22), 3) for _ in range(30)],
                    "daily_cost_noise": [round(rng.uniform(0.90, 1.12), 3) for _ in range(30)],
                    "personal_dip_day": rng.randint(4, 24),
                }
            )
            idx += 1
    return stalls


def _active_shocks_for_day(day: int, shocks: list[dict[str, Any]]) -> list[str]:
    active: list[str] = []
    for sh in shocks:
        sid = sh["id"]
        defn = SHOCK_DEFINITIONS.get(sid)
        if not defn:
            continue
        start = int(sh.get("start_day", defn["default_start_day"]))
        dur = int(sh.get("duration_days", defn["duration_days"]))
        if start <= day < start + dur:
            active.append(sid)
    return active


def run_survival_arena(
    *,
    seed: int = 42,
    horizon_days: int = 30,
    plans: list[str] | None = None,
    shocks: list[dict[str, Any]] | None = None,
    custom_shock: dict[str, Any] | None = None,
    is_sample: bool = False,
) -> dict[str, Any]:
    """
    Executes the deterministic 50-stall x 30-day Merchant Survival Arena across selected plans.
    All plans face identical stalls, identical random draws, and identical shocks.
    """
    t0 = time.perf_counter()
    selected_plans = plans or ["do_nothing", "saathi_plan"]
    selected_plans = [p for p in selected_plans if p in PLAN_DEFINITIONS]
    if not selected_plans:
        selected_plans = ["do_nothing", "saathi_plan"]

    active_shock_schedule = shocks if shocks is not None else [
        {"id": "monsoon_drop", "start_day": 8, "duration_days": 5},
        {"id": "ingredient_spike", "start_day": 15, "duration_days": 5},
    ]

    stalls_template = _build_stalls(seed)
    decision_adapter = DecisionAdapter(mode="deterministic")
    plan_results: dict[str, Any] = {}

    for plan_id in selected_plans:
        stall_outputs: list[dict[str, Any]] = []
        daily_cash_matrix: list[list[int]] = [[] for _ in range(horizon_days)]
        daily_health_counts: list[dict[str, int]] = [
            {"healthy": 0, "tight": 0, "danger": 0, "closed": 0} for _ in range(horizon_days)
        ]
        daily_signal_stats: list[dict[str, Any]] = [
            {"sent": 0, "dropped": 0, "habit_sum": 0.0, "links": []} for _ in range(horizon_days)
        ]
        daily_causal_sums: list[dict[str, int]] = [
            {
                "cum_sales": 0,
                "cum_cost": 0,
                "cum_penalty": 0,
                "cum_restock_saved": 0,
                "cum_due_paid": 0,
                "buffer": 0,
            }
            for _ in range(horizon_days)
        ]

        survived_count = 0
        ending_cashes: list[int] = []

        for st_idx, st in enumerate(stalls_template):
            cash = st["start_cash"]
            buffer_savings = 0
            due = st["base_due"]
            ever_failed = False
            traits = dict(st["init_traits"])
            cum_sales = 0
            cum_cost = 0
            cum_penalty = 0
            cum_restock_saved = 0
            cum_due_paid = 0
            daily_states: list[dict[str, Any]] = []

            for day_idx in range(horizon_days):
                day_num = day_idx + 1
                day_shocks = _active_shocks_for_day(day_num, active_shock_schedule)

                sales_mult = 1.0
                cost_mult = 1.0
                extra_shock_cost = 0
                due_pressure = False
                missed_drift = False
                for sid in day_shocks:
                    sdef = SHOCK_DEFINITIONS[sid]
                    sales_mult *= sdef["sales_mult"]
                    cost_mult *= sdef["cost_mult"]
                    if sdef["due_pressure"]:
                        due_pressure = True
                    if sdef["missed_close_penalty"]:
                        missed_drift = True

                # Apply merchant's custom sudden situation shock if active on this day
                if custom_shock:
                    cs_start = int(custom_shock.get("start_day", 5))
                    cs_dur = int(custom_shock.get("duration_days", 5))
                    if cs_start <= day_num < cs_start + cs_dur:
                        sales_mult *= float(custom_shock.get("sales_mult", 0.85))
                        cost_mult *= float(custom_shock.get("cost_mult", 1.15))
                        extra_shock_cost += int(custom_shock.get("extra_cost_inr", 0))
                        if custom_shock.get("due_pressure"):
                            due_pressure = True
                        day_shocks = [*day_shocks, "custom_merchant_shock"]

                # Personal random stall dip day (equipment/rain/family)
                if day_num == st["personal_dip_day"]:
                    sales_mult *= 0.72

                base_sales_today = int(round(st["base_sales"] * st["daily_demand_noise"][day_idx] * sales_mult))
                base_cost_today = int(round(st["base_cost"] * st["daily_cost_noise"][day_idx] * cost_mult)) + extra_shock_cost

                # Evaluate Typed Decision Layer for this stall's state
                projected_gap = max(0, (base_cost_today + due) - (cash + buffer_savings))
                dec_state = DecisionState(
                    cash_gap_inr=projected_gap,
                    pending_dues_inr=due,
                    dues_due_soon=(due >= 400 or due_pressure),
                    mismatch_flag=(day_num % 9 == 0),
                    close_streak_days=0 if missed_drift else min(7, day_num),
                    hour_of_day=21,
                    cash_in_hand_inr=cash + buffer_savings,
                    tomorrow_restock_inr=base_cost_today,
                    recent_shocks=day_shocks,
                )
                decision = decision_adapter.evaluate(dec_state)

                # Apply plan policy deterministically and capture exact causal reason
                action_taken = "do_nothing"
                sales_today = base_sales_today
                cost_today = base_cost_today
                penalty = 0
                due_paid_today = 0
                set_aside_today = 0
                buffer_drawn_today = 0
                fixed_overhead = 650  # daily household draw + stall rent + fuel
                reasons: list[str] = []

                if plan_id == "do_nothing":
                    action_taken = "do_nothing"
                    if missed_drift:
                        penalty += 190
                        reasons.append("missed close caused ₹190 spoilage/leakage")
                    if due_pressure and due > 300:
                        penalty += 180
                        reasons.append("unpaid supplier due triggered ₹180 late fee")
                    if projected_gap > 0:
                        lost = base_sales_today - int(round(sales_today * 0.84))
                        sales_today = int(round(sales_today * 0.84))
                        reasons.append(f"cash gap ₹{projected_gap} caused 16% stockout (-₹{lost} sales)")
                    if not reasons:
                        reasons.append("no active safeguard; full mandi batch purchased")
                elif plan_id == "saathi_plan":
                    action_taken = decision.recommended_stall_action
                    if decision.fire_restock_trigger or action_taken == "restock_smaller":
                        saved_c = cost_today - int(round(cost_today * 0.82))
                        cost_today = int(round(cost_today * 0.82))
                        sales_today = int(round(sales_today * 0.96))
                        reasons.append(f"gap alert trimmed perishable stock 18% (+₹{saved_c} saved)")
                    if decision.fire_due_trigger and cash >= 250:
                        pay_amt = min(due, 250)
                        cash -= pay_amt
                        due = max(0, due - pay_amt)
                        due_paid_today = pay_amt
                        reasons.append(f"paid ₹{pay_amt} supplier due early (no late fee)")
                    if action_taken == "set_aside_buffer" and cash > st["min_operating_cash"] + 450:
                        set_aside_today = 150
                        cash -= set_aside_today
                        buffer_savings += set_aside_today
                        reasons.append("set aside ₹150 rainy-day buffer")
                    if missed_drift:
                        penalty += 45
                        reasons.append("missed-close reminder cut drift penalty to ₹45")
                    if not reasons:
                        reasons.append("healthy day; cash flow matched restock")
                elif plan_id == "pay_dues_early":
                    action_taken = "pay_due_early"
                    if due > 0 and cash >= 300:
                        pay_amt = min(due, 300)
                        cash -= pay_amt
                        due = max(0, due - pay_amt)
                        due_paid_today = pay_amt
                        reasons.append(f"cleared ₹{pay_amt} supplier due early")
                    if missed_drift:
                        penalty += 140
                        reasons.append("missed-close drift ₹140")
                    if not reasons:
                        reasons.append("dues clear; normal trading day")
                elif plan_id == "restock_smaller":
                    action_taken = "restock_smaller"
                    saved_c = cost_today - int(round(cost_today * 0.82))
                    cost_today = int(round(cost_today * 0.82))
                    sales_today = int(round(sales_today * (0.90 if "festival_rush" in day_shocks else 0.95)))
                    reasons.append(f"smaller daily batch saved ₹{saved_c} restock cash")
                    if due_pressure and due > 350:
                        penalty += 140
                        reasons.append("supplier crunch fee ₹140")

                # Update daily cash
                net_day = sales_today - cost_today - fixed_overhead - penalty
                cash += net_day

                # Tap set-aside buffer automatically when a shock hits
                if cash < st["min_operating_cash"] and buffer_savings > 0:
                    buffer_drawn_today = min(buffer_savings, st["min_operating_cash"] + 300 - cash)
                    buffer_savings -= buffer_drawn_today
                    cash += buffer_drawn_today
                    reasons.append(f"drew ₹{buffer_drawn_today} from set-aside buffer")

                cum_sales += sales_today
                cum_cost += cost_today
                cum_penalty += penalty
                cum_restock_saved += max(0, base_cost_today - cost_today)
                cum_due_paid += due_paid_today

                daily_causal_sums[day_idx]["cum_sales"] += cum_sales
                daily_causal_sums[day_idx]["cum_cost"] += cum_cost
                daily_causal_sums[day_idx]["cum_penalty"] += cum_penalty
                daily_causal_sums[day_idx]["cum_restock_saved"] += cum_restock_saved
                daily_causal_sums[day_idx]["cum_due_paid"] += cum_due_paid
                daily_causal_sums[day_idx]["buffer"] += buffer_savings

                total_liquid = cash + buffer_savings
                if total_liquid < st["min_operating_cash"]:
                    ever_failed = True
                    health = "closed" if total_liquid <= 0 else "danger"
                elif total_liquid < st["min_operating_cash"] + 400:
                    health = "tight"
                else:
                    health = "healthy"

                daily_cash_matrix[day_idx].append(total_liquid)
                daily_health_counts[day_idx][health] += 1

                # Jevolution-inspired sticky habit evolution & local peer signaling (!, +, >, ?)
                signal = ""
                if plan_id == "saathi_plan":
                    traits["stock_discipline"] = round(min(0.98, traits["stock_discipline"] + (0.015 if health != "closed" else -0.02)), 2)
                    traits["restock_thrift"] = round(min(0.98, traits["restock_thrift"] + (0.018 if action_taken == "restock_smaller" else 0.005)), 2)
                    traits["due_vigilance"] = round(min(0.98, traits["due_vigilance"] + (0.015 if decision.fire_due_trigger else 0.006)), 2)
                    traits["upi_push"] = round(min(0.98, traits["upi_push"] + 0.008), 2)
                    if missed_drift and st_idx % 5 == 0:
                        signal = "?"
                        daily_signal_stats[day_idx]["dropped"] += 1
                    elif day_shocks and st_idx % 4 == 0:
                        signal = "!"
                        daily_signal_stats[day_idx]["sent"] += 1
                    elif action_taken == "set_aside_buffer" and st_idx % 6 == 0:
                        signal = "+"
                        daily_signal_stats[day_idx]["sent"] += 1
                    elif decision.fire_due_trigger and st_idx % 5 == 0:
                        signal = ">"
                        daily_signal_stats[day_idx]["sent"] += 1
                else:
                    if missed_drift or health in ("danger", "closed"):
                        traits["stock_discipline"] = round(max(0.10, traits["stock_discipline"] - 0.018), 2)
                        traits["due_vigilance"] = round(max(0.10, traits["due_vigilance"] - 0.015), 2)
                        if st_idx % 4 == 0:
                            signal = "?"
                            daily_signal_stats[day_idx]["dropped"] += 1

                avg_tr = sum(traits.values()) / 4.0
                daily_signal_stats[day_idx]["habit_sum"] += avg_tr
                if signal in ("!", "+", ">") and len(daily_signal_stats[day_idx]["links"]) < 10:
                    # Link to a nearby stall in the same Bengaluru zone for visual peer-signal arcs
                    peer_idx = (st_idx + 4) % len(stalls_template)
                    peer = stalls_template[peer_idx]
                    daily_signal_stats[day_idx]["links"].append(
                        {
                            "from_x": st["grid_x"],
                            "from_y": st["grid_y"],
                            "to_x": peer["grid_x"],
                            "to_y": peer["grid_y"],
                            "signal": signal,
                        }
                    )

                daily_states.append(
                    {
                        "day": day_num,
                        "cash_inr": total_liquid,
                        "base_sales_inr": base_sales_today,
                        "sales_inr": sales_today,
                        "base_cost_inr": base_cost_today,
                        "cost_inr": cost_today,
                        "fixed_overhead_inr": fixed_overhead,
                        "penalty_inr": penalty,
                        "due_paid_inr": due_paid_today,
                        "set_aside_inr": set_aside_today,
                        "buffer_drawn_inr": buffer_drawn_today,
                        "net_day_inr": net_day,
                        "projected_gap_inr": projected_gap,
                        "due_inr": due,
                        "health": health,
                        "action": action_taken,
                        "reason_text": "; ".join(reasons),
                        "signal": signal,
                        "traits": dict(traits),
                        "buffer_inr": buffer_savings,
                        "decision_source": decision.source,
                        "decision_scores": decision.action_scores,
                        "decision_latency_ms": decision.latency_ms,
                    }
                )

            if not ever_failed:
                survived_count += 1
            ending_cash = daily_states[-1]["cash_inr"]
            ending_cashes.append(ending_cash)

            stall_outputs.append(
                {
                    "id": st["id"],
                    "name": st["name"],
                    "cohort": st["cohort"],
                    "zone": st["zone"],
                    "zone_id": st["zone_id"],
                    "cart_type": st["cart_type"],
                    "persona_ref": st["persona_ref"],
                    "grid_x": st["grid_x"],
                    "grid_y": st["grid_y"],
                    "attributes": {
                        "start_cash_inr": st["start_cash"],
                        "base_sales_inr": st["base_sales"],
                        "base_cost_inr": st["base_cost"],
                        "base_due_inr": st["base_due"],
                        "fixed_overhead_inr": 650,
                        "min_operating_cash_inr": st["min_operating_cash"],
                        "cash_share_pct": int(round(st["cash_share"] * 100)),
                    },
                    "survived": not ever_failed,
                    "ending_cash_inr": ending_cash,
                    "final_traits": dict(traits),
                    "daily_states": daily_states,
                }
            )

        # Aggregate daily fan curves (p10, median, p90)
        daily_series: list[dict[str, Any]] = []
        worst_day_info = {"day": 1, "median_cash_inr": 10**9, "stalls_in_danger_or_closed": 0}
        for day_idx in range(horizon_days):
            vals = sorted(daily_cash_matrix[day_idx])
            med = int(round(statistics.median(vals)))
            p10 = _percentile(vals, 0.10)
            p90 = _percentile(vals, 0.90)
            counts = daily_health_counts[day_idx]
            danger_closed = counts["danger"] + counts["closed"]
            if med < worst_day_info["median_cash_inr"]:
                worst_day_info = {
                    "day": day_idx + 1,
                    "median_cash_inr": med,
                    "stalls_in_danger_or_closed": danger_closed,
                }
            sig = daily_signal_stats[day_idx]
            csum = daily_causal_sums[day_idx]
            n_st = max(1, len(stalls_template))
            daily_series.append(
                {
                    "day": day_idx + 1,
                    "median_cash_inr": med,
                    "p10_cash_inr": p10,
                    "p90_cash_inr": p90,
                    "surviving_count": counts["healthy"] + counts["tight"],
                    "healthy": counts["healthy"],
                    "tight": counts["tight"],
                    "danger": counts["danger"],
                    "closed": counts["closed"],
                    "signals_sent": sig["sent"],
                    "signals_dropped": sig["dropped"],
                    "signal_links": sig["links"],
                    "avg_habit_pct": int(round(100.0 * sig["habit_sum"] / n_st)),
                    "avg_cum_sales_inr": int(round(csum["cum_sales"] / n_st)),
                    "avg_cum_cost_inr": int(round(csum["cum_cost"] / n_st)),
                    "avg_cum_penalty_inr": int(round(csum["cum_penalty"] / n_st)),
                    "avg_cum_restock_saved_inr": int(round(csum["cum_restock_saved"] / n_st)),
                    "avg_cum_due_paid_inr": int(round(csum["cum_due_paid"] / n_st)),
                    "avg_buffer_inr": int(round(csum["buffer"] / n_st)),
                    "active_shocks": _active_shocks_for_day(day_idx + 1, active_shock_schedule),
                }
            )

        sorted_end = sorted(ending_cashes)
        survival_pct = round(100.0 * survived_count / len(stalls_template), 1)
        plan_results[plan_id] = {
            "plan": PLAN_DEFINITIONS[plan_id],
            "stalls_total": len(stalls_template),
            "stalls_survived": survived_count,
            "survival_rate_pct": survival_pct,
            "survived_out_of_100": int(round(survival_pct)),
            "median_ending_cash_inr": int(round(statistics.median(sorted_end))),
            "confidence_range_inr": {
                "p10": _percentile(sorted_end, 0.10),
                "p90": _percentile(sorted_end, 0.90),
            },
            "worst_day": worst_day_info,
            "daily_series": daily_series,
            "stalls": stall_outputs,
        }

    # Plain-language headline validated with the Number Validator & Regulatory Wording Guardrail
    saathi_s = plan_results.get("saathi_plan", {}).get("survived_out_of_100")
    base_s = plan_results.get("do_nothing", {}).get("survived_out_of_100")
    if saathi_s is not None and base_s is not None:
        headline = (
            f"Saathi plan: {saathi_s} of 100 bad months survived vs {base_s} doing nothing "
            f"(Simulation across {len(stalls_template)} stalls over {horizon_days} days; not a prediction or credit assessment)."
        )
        allowed_nums = {saathi_s, base_s, 100, len(stalls_template), horizon_days}
    else:
        first_p = next(iter(plan_results.values()))
        headline = (
            f"{first_p['plan']['label']}: {first_p['survived_out_of_100']} of 100 bad months survived "
            f"(Simulation across {len(stalls_template)} stalls over {horizon_days} days; not a prediction or credit assessment)."
        )
        allowed_nums = {first_p["survived_out_of_100"], 100, len(stalls_template), horizon_days}

    nums_ok, bad_nums = validate_explanation_numbers(headline, allowed_nums)
    words_ok, _ = validate_regulatory_wording(headline)
    compute_ms = round((time.perf_counter() - t0) * 1000.0, 2)

    return {
        "mode": "sample_prerecorded" if is_sample else "live_deterministic",
        "decision_source": "deterministic",
        "disclaimer": SIMULATION_DISCLAIMER,
        "seed": seed,
        "horizon_days": horizon_days,
        "stalls_count": len(stalls_template),
        "danger_line_inr": 450,
        "shocks": active_shock_schedule,
        "available_shocks": list(SHOCK_DEFINITIONS.values()),
        "available_plans": list(PLAN_DEFINITIONS.values()),
        "compute_ms": compute_ms,
        "headline_summary": headline,
        "summary_validator_passed": nums_ok and words_ok,
        "summary_unsupported_numbers": bad_nums,
        "plans": plan_results,
    }


# Cached pre-recorded sample run (zero live computation on stage fallback!)
_CACHED_SAMPLE_ARENA: dict[str, Any] | None = None


def get_prerecorded_sample_arena() -> dict[str, Any]:
    global _CACHED_SAMPLE_ARENA
    if _CACHED_SAMPLE_ARENA is None:
        _CACHED_SAMPLE_ARENA = run_survival_arena(
            seed=42,
            horizon_days=30,
            plans=["do_nothing", "saathi_plan", "pay_dues_early", "restock_smaller"],
            shocks=[
                {"id": "monsoon_drop", "start_day": 8, "duration_days": 5},
                {"id": "ingredient_spike", "start_day": 15, "duration_days": 5},
            ],
            is_sample=True,
        )
    return _CACHED_SAMPLE_ARENA
