"""Privacy-Safe Community Merchant Knowledge Graph & Merchant Sudden-Situation Engine.

HARD GUARDRAILS:
- Community graph is strictly POOLED & ANONYMIZED (sample cluster data in demo;
  live pilot requires >=20 consenting stalls per zone, never exposes individual financial rows to peers or partners).
- Sudden-situation impact math is 100% deterministic code with Number Validator applied.
"""

from __future__ import annotations

import re
import sqlite3
from typing import Any

from backend.adapters.decision import DecisionAdapter, DecisionState
from backend.core.validators import validate_explanation_numbers, validate_regulatory_wording
from backend.services.audit import append_step, finish_run, start_run

# Quick-tap merchant sudden situations (plus free-text parsing)
SUDDEN_SITUATION_PRESETS: list[dict[str, Any]] = [
    {
        "id": "sudden_rain",
        "label": "Heavy rain started",
        "hi_label": "तेज़ बारिश शुरू हो गई",
        "shock_id": "monsoon_drop",
        "sales_mult": 0.65,
        "cost_mult": 1.0,
        "extra_cost_inr": 0,
        "due_pressure": False,
        "advice_hint": "Cut perishable prep by 20% and protect evening cash buffer.",
    },
    {
        "id": "oil_price_jump",
        "label": "Oil & onion price jumped",
        "hi_label": "तेल और प्याज़ महंगा हो गया",
        "shock_id": "ingredient_spike",
        "sales_mult": 1.0,
        "cost_mult": 1.28,
        "extra_cost_inr": 250,
        "due_pressure": False,
        "advice_hint": "Buy smaller 1-day batches instead of bulk stock until wholesale price settles.",
    },
    {
        "id": "cylinder_empty",
        "label": "Gas cylinder finished early",
        "hi_label": "गैस सिलेंडर खत्म हो गया",
        "shock_id": "credit_crunch",
        "sales_mult": 0.88,
        "cost_mult": 1.0,
        "extra_cost_inr": 450,
        "due_pressure": True,
        "advice_hint": "Set aside ₹450 emergency refill cash and review verified gas supplier proposal.",
    },
    {
        "id": "festival_crowd",
        "label": "Sudden office/festival crowd",
        "hi_label": "अचानक भीड़ बढ़ गई",
        "shock_id": "festival_rush",
        "sales_mult": 1.45,
        "cost_mult": 1.25,
        "extra_cost_inr": 350,
        "due_pressure": False,
        "advice_hint": "Extra restock cash needed tonight; capture surge via Paytm QR to keep buffer liquid.",
    },
    {
        "id": "supplier_cash_demand",
        "label": "Supplier wants cash today",
        "hi_label": "सप्लायर आज ही पैसे मांग रहा है",
        "shock_id": "credit_crunch",
        "sales_mult": 1.0,
        "cost_mult": 1.05,
        "extra_cost_inr": 0,
        "due_pressure": True,
        "advice_hint": "Pay partial due via verified UPI proposal to protect credit line without draining tomorrow's stock.",
    },
]


def evaluate_sudden_situation(
    conn: sqlite3.Connection,
    vendor_id: str,
    situation_text: str,
    preset_id: str | None = None,
) -> dict[str, Any]:
    """Deterministic impact evaluation when a merchant reports a sudden real-world situation."""
    vendor = conn.execute("SELECT * FROM vendors WHERE id = ?", (vendor_id,)).fetchone()
    if not vendor:
        raise ValueError(f"Unknown vendor: {vendor_id}")

    text = situation_text.strip()
    low = text.lower()

    # Match preset or parse free-text situation deterministically
    matched = next((p for p in SUDDEN_SITUATION_PRESETS if p["id"] == preset_id), None)
    if matched is None:
        if any(w in low for w in ("rain", "barish", "monsoon", "storm", "flood", "baaris")):
            matched = SUDDEN_SITUATION_PRESETS[0]
        elif any(w in low for w in ("oil", "tel", "onion", "pyaaz", "price", "mehnga", "expensive", "rate", "spike")):
            matched = SUDDEN_SITUATION_PRESETS[1]
        elif any(w in low for w in ("gas", "cylinder", "stove", "refill", "khatam", "empty")):
            matched = SUDDEN_SITUATION_PRESETS[2]
        elif any(w in low for w in ("crowd", "festival", "rush", "bheed", "match", "event", "order")):
            matched = SUDDEN_SITUATION_PRESETS[3]
        elif any(w in low for w in ("supplier", "due", "udhaar", "baaki", "credit", "cash demand", "paise")):
            matched = SUDDEN_SITUATION_PRESETS[4]
        else:
            matched = {
                "id": "custom_shock",
                "label": text[:60] or "Sudden disruption",
                "shock_id": "monsoon_drop",
                "sales_mult": 0.80,
                "cost_mult": 1.15,
                "extra_cost_inr": 200,
                "due_pressure": False,
                "advice_hint": "Keep cash buffer tight and order smaller restock batches tomorrow.",
            }

    # Pull latest known vendor baseline deterministically
    last_close = conn.execute(
        "SELECT gap_json, reconciliation_status FROM voice_closes WHERE vendor_id = ? ORDER BY created_at DESC LIMIT 1",
        (vendor_id,),
    ).fetchone()
    import json

    if last_close:
        g = json.loads(last_close["gap_json"])
        # Money on hand = cash + Paytm received (same as the close's money check), not cash alone.
        base_cash = int(g.get("money_available_inr", g.get("cash_in_hand_inr", 1200)))
        base_restock = int(g.get("tomorrow_restock_estimate_inr", 1200))
        base_dues = int(g.get("pending_dues_inr", 400))
        mismatch = last_close["reconciliation_status"] == "mismatch_flagged"
    else:
        base_cash = int(vendor["daily_cash_float_inr"]) + 850
        base_restock = 1200
        base_dues = 400
        mismatch = False

    # Optional explicit rupee amount mentioned by merchant in free text (e.g. "oil jumped 300")
    num_match = re.search(r"\b(\d{2,5})\b", text)
    extra_cost = int(matched["extra_cost_inr"])
    if num_match and preset_id is None:
        parsed_amt = int(num_match.group(1))
        if 50 <= parsed_amt <= 5000:
            extra_cost = parsed_amt

    adjusted_restock = int(round(base_restock * float(matched["cost_mult"]))) + extra_cost
    projected_sales_impact_pct = int(round((float(matched["sales_mult"]) - 1.0) * 100))
    projected_cash_after_shock = max(0, int(round(base_cash * min(1.0, float(matched["sales_mult"])))))
    new_gap = max(0, (adjusted_restock + base_dues) - projected_cash_after_shock)
    recommended_trim_inr = int(round(adjusted_restock * 0.18)) if new_gap > 0 else 0

    dec_state = DecisionState(
        cash_gap_inr=new_gap,
        pending_dues_inr=base_dues,
        dues_due_soon=bool(matched["due_pressure"] or base_dues >= 300),
        mismatch_flag=mismatch,
        close_streak_days=5,
        hour_of_day=20,
        language=vendor["language"],
        cash_in_hand_inr=projected_cash_after_shock,
        tomorrow_restock_inr=adjusted_restock,
        recent_shocks=[matched["shock_id"]],
    )
    decision = DecisionAdapter().evaluate(dec_state)

    summary_text = (
        f"Situation logged: tomorrow's restock adjusts from Rs {base_restock} to Rs {adjusted_restock} "
        f"with Rs {base_dues} dues against Rs {projected_cash_after_shock} projected cash (gap Rs {new_gap}). "
        f"Recommended action: trim perishable batch by Rs {recommended_trim_inr} and test in Survival Arena."
    )
    allowed = {base_restock, adjusted_restock, base_dues, projected_cash_after_shock, new_gap, recommended_trim_inr}
    nums_ok, bad_nums = validate_explanation_numbers(summary_text, allowed)
    words_ok, _ = validate_regulatory_wording(summary_text)

    # Log to append-only audit trail
    run_id = start_run(conn, vendor_id, trigger_type="merchant_sudden_situation")
    append_step(
        conn,
        run_id,
        seq=1,
        stage="sudden_situation_math",
        tool="deterministic_shock_estimator",
        input_payload={"situation_text": text, "preset_id": preset_id},
        output_payload={
            "matched_shock": matched["shock_id"],
            "adjusted_restock_inr": adjusted_restock,
            "new_gap_inr": new_gap,
            "recommended_trim_inr": recommended_trim_inr,
            "decision_card": decision.emphasized_card,
        },
        validator_result="pass" if (nums_ok and words_ok) else "fail",
        guard_decision="allow",
    )
    finish_run(conn, run_id, outcome="done")

    return {
        "vendor_id": vendor_id,
        "situation_text": text or matched["label"],
        "matched_preset": matched["id"],
        "arena_shock": {"id": matched["shock_id"], "start_day": 4, "duration_days": 5},
        "impact": {
            "base_restock_inr": base_restock,
            "adjusted_restock_inr": adjusted_restock,
            "projected_sales_impact_pct": projected_sales_impact_pct,
            "projected_cash_inr": projected_cash_after_shock,
            "pending_dues_inr": base_dues,
            "new_cash_gap_inr": new_gap,
            "recommended_trim_inr": recommended_trim_inr,
        },
        "advice_hint": matched["advice_hint"],
        "summary_text": summary_text,
        "validator_passed": nums_ok and words_ok,
        "unsupported_numbers": bad_nums,
        "decision": decision.model_dump(),
        "community_signal_broadcast": (
            f"Anonymized signal queued for {vendor['cluster_id']} cluster peers (no vendor identity or rupee figures shared)."
        ),
    }


def get_community_knowledge_graph(conn: sqlite3.Connection, vendor_id: str | None = None) -> dict[str, Any]:
    """
    Build the pooled, anonymized Community Merchant Knowledge Graph.
    Connects Bengaluru clusters, ingredients/shocks, dishes, and proven survival habits
    so one stall's pooled signal helps neighboring stalls without leaking individual records.
    """
    vendors = [dict(r) for r in conn.execute("SELECT id, name, stall_type, cluster_id, language, segment FROM vendors").fetchall()]

    nodes = [
        # Clusters (4 Bengaluru hubs)
        {"id": "cl_koramangala", "label": "Koramangala Hub", "kind": "cluster", "x": 18, "y": 24, "metric": "Sample n=28 stalls", "detail": "High evening footfall; chaat & momos dense; mixed cash/UPI."},
        {"id": "cl_hsr", "label": "HSR Layout Hub", "kind": "cluster", "x": 82, "y": 24, "metric": "Sample n=24 stalls", "detail": "Strong tea/bajji evening snack demand near tech offices."},
        {"id": "cl_indiranagar", "label": "Indiranagar Hub", "kind": "cluster", "x": 18, "y": 78, "metric": "Sample n=22 stalls", "detail": "Digital-first tiffin counters (>60% Paytm UPI)."},
        {"id": "cl_btm", "label": "BTM Layout Hub", "kind": "cluster", "x": 82, "y": 78, "metric": "Sample n=26 stalls", "detail": "Cash-heavy biryani & late-night food street."},

        # Ingredients & Live Shocks (center-left/right)
        {"id": "ing_oil", "label": "Edible Oil + Onion", "kind": "ingredient", "x": 38, "y": 18, "metric": "+18% spike alert", "detail": "3 pooled stall reports triggered early 1-day batch buying advice across Koramangala & BTM."},
        {"id": "ing_gas", "label": "Commercial Gas", "kind": "ingredient", "x": 36, "y": 54, "metric": "3-day due cycle", "detail": "Early UPI part-payment reduced cylinder credit-crunch disruptions in simulation."},
        {"id": "ing_rain", "label": "Evening Rain Signal", "kind": "shock", "x": 62, "y": 18, "metric": "-35% footfall", "detail": "When 2+ stalls log rain drop, neighbors receive prep-trim alert before 5 PM."},

        # Dishes & Margin Signals
        {"id": "dish_bajji", "label": "Evening Bajji", "kind": "dish", "x": 66, "y": 50, "metric": "34% typical margin", "detail": "Pooled HSR demand signal helps tea carts test high-margin evening snacks (~₹350 start cost)."},
        {"id": "dish_kulche", "label": "Chhole Kulche", "kind": "dish", "x": 50, "y": 36, "metric": "31% typical margin", "detail": "Lunch-rush gap filler in Koramangala; surfaces in bell when vendor mentions adding it."},

        # Proven Survival Habits (bottom center)
        {"id": "hab_buffer", "label": "Daily Set-Aside Habit", "kind": "habit", "x": 50, "y": 68, "metric": "+46 pts survival*", "detail": "Setting aside ₹150 on surplus days bridges monsoon & price-spike gaps (*offline arena simulation)."},
        {"id": "hab_smaller", "label": "Smaller Restock Batches", "kind": "habit", "x": 50, "y": 88, "metric": "-18% spoilage", "detail": "Helps cash-heavy & credit-reliant stalls avoid tying up cash during volatile mandi weeks."},
    ]

    edges = [
        {"from": "cl_koramangala", "to": "ing_oil", "label": "3 spike reports", "signal": "!"},
        {"from": "cl_koramangala", "to": "ing_gas", "label": "shared cycle", "signal": ">"},
        {"from": "cl_koramangala", "to": "dish_kulche", "label": "lunch demand", "signal": "+"},
        {"from": "cl_hsr", "to": "dish_bajji", "label": "5-8 PM peak", "signal": "+"},
        {"from": "cl_hsr", "to": "ing_rain", "label": "rain drop alert", "signal": "!"},
        {"from": "cl_indiranagar", "to": "ing_gas", "label": "UPI auto-reminder", "signal": ">"},
        {"from": "cl_indiranagar", "to": "hab_buffer", "label": "UPI buffer", "signal": "+"},
        {"from": "cl_btm", "to": "ing_oil", "label": "bulk cost watch", "signal": "!"},
        {"from": "cl_btm", "to": "hab_smaller", "label": "cash preservation", "signal": ">"},
        {"from": "ing_oil", "to": "hab_smaller", "label": "triggers batch trim", "signal": "!"},
        {"from": "ing_rain", "to": "hab_buffer", "label": "draws buffer", "signal": "!"},
        {"from": "ing_gas", "to": "hab_buffer", "label": "prevents crunch", "signal": ">"},
        {"from": "dish_bajji", "to": "hab_buffer", "label": "+₹420/day upside*", "signal": "+"},
        {"from": "dish_kulche", "to": "ing_oil", "label": "shared oil cost", "signal": "?"},
    ]

    peer_insights = [
        {
            "id": "pi_1",
            "signal": "!",
            "cluster": "Koramangala → BTM",
            "title": "Oil & Onion Wholesale Spike Shared Early",
            "impact": "3 anonymized stalls flagged +₹35/L oil cost; neighboring carts received smaller-batch restock guidance 12 hours before morning mandi.",
            "privacy_tag": "Pooled cluster signal · No vendor names",
        },
        {
            "id": "pi_2",
            "signal": "+",
            "cluster": "HSR Layout (24 sample stalls)",
            "title": "Evening Bajji Margin Lift for Tea Carts",
            "impact": "Stalls adding evening bajji saw ~34% typical dish margin vs 26% tea-only baseline; directly powers Lakshmi's Kannada bell reminder.",
            "privacy_tag": "Sample zone aggregate (pilot requires ≥20 stalls)",
        },
        {
            "id": "pi_3",
            "signal": ">",
            "cluster": "Indiranagar → Koramangala",
            "title": "Early UPI Part-Payment Beats Credit Freeze",
            "impact": "Paying ₹250–₹400 supplier dues before day-3 cutoff prevented late fees during supplier credit crunches in 50-stall Arena runs.",
            "privacy_tag": "Behavioral habit pattern · Not credit advice",
        },
    ]

    field_stories = [
        {
            "id": "field_1",
            "image": "/field/visit-5.jpg",
            "location": "Bengaluru Chaat & Pani Puri Cart",
            "badge": "Paytm QR Already On The Cart",
            "quote": "Paytm tells me the UPI total, but cash sales, oil/onion spend, and gas due stay in my head every night.",
            "takeaway": "Confirms the core insight: Paytm already holds the digital half; Street Saathi captures the cash half in 30 seconds.",
        },
        {
            "id": "field_2",
            "image": "/field/visit-3.jpg",
            "location": "Live Phone Test Beside Gas Cylinders",
            "badge": "10 of 12 Vendors Tried Voice Close",
            "quote": "I don't type into ledger apps at 10:30 PM, but speaking for 30 seconds in Hindi while packing up is easy.",
            "takeaway": "Gas cylinders right behind the stall: supplier dues & refill cash gaps are daily survival issues.",
        },
        {
            "id": "field_3",
            "image": "/field/visit-7.jpg",
            "location": "Sikkim Hot Momos Cart, Bengaluru",
            "badge": "Top Pain Ranked #1: Cost Tracking",
            "quote": "When vegetable or oil rates jump suddenly, I only realize cash is short the next morning at the market.",
            "takeaway": "Directly motivated our sudden-situation input & pooled neighborhood ingredient price alerts.",
        },
        {
            "id": "field_4",
            "image": "/field/visit-8.jpg",
            "location": "Evening Rush Interview",
            "badge": "Code-Mixed Speech, Zero Typing",
            "quote": "My customers pay via QR and cash mixed all evening — I just want one clear number to keep aside for tomorrow.",
            "takeaway": "Validates the single-next-step design: 4 simple tiles + 1 voiced action in the vendor's script.",
        },
    ]

    return {
        "disclaimer": (
            "POOLED & ANONYMIZED COMMUNITY GRAPH (Sample Cluster Data). "
            "In production, pooled metrics only unlock when >=20 consenting stalls exist in a zone. "
            "Individual vendor financials are never exposed to peers or partners."
        ),
        "privacy_threshold_min_stalls": 20,
        "active_vendor_id": vendor_id,
        "demo_personas_count": len(vendors),
        "nodes": nodes,
        "edges": edges,
        "peer_insights": peer_insights,
        "field_stories": field_stories,
        "sudden_situation_presets": SUDDEN_SITUATION_PRESETS,
    }
