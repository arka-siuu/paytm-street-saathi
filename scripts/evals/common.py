"""Shared helpers for the eval scorers (run from the separate evals venv)."""

LABELS = {
    "cash_sales_inr": "Cash sales today",
    "settlement_digital_inr": "Paytm actually settled today",
    "claimed_digital_inr": "Paytm amount the vendor said",
    "purchases_total_inr": "Stock bought today",
    "pending_dues_inr": "Money owed to suppliers (dues)",
    "cash_in_hand_inr": "Cash in hand",
    "money_available_inr": "Money available (cash in hand + Paytm settled)",
    "total_needed_inr": "Needed for tomorrow (stock estimate + dues)",
    "tomorrow_restock_estimate_inr": "Tomorrow's stock estimate",
    "cash_gap_inr": "Shortfall for tomorrow",
    "suggested_set_aside_inr": "Suggested savings to set aside tonight",
}


def readable_context(context: list[str]) -> list[str]:
    """Turn 'pending_dues_inr = 400' into 'Money owed to suppliers (dues): ₹400' for the judge."""
    out = []
    for line in context:
        key, _, val = line.partition(" = ")
        out.append(f"{LABELS.get(key, key)}: ₹{val}")
    return out
