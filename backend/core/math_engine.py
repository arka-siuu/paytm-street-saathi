"""Deterministic financial math engine: sums, trailing restock average, cash gap, triggers, and history queries."""

from __future__ import annotations

import re
import sqlite3
from datetime import date, timedelta
from typing import Any


def compute_trailing_restock_estimate(
    conn: sqlite3.Connection,
    vendor_id: str,
    before_date: str,
    lookback_days: int = 7,
) -> dict[str, Any]:
    """Compute tomorrow's restock need from deterministic trailing average of recent daily purchases."""
    rows = conn.execute(
        """
        SELECT entry_date, SUM(amount_inr) AS daily_total
        FROM ledger_entries
        WHERE vendor_id = ? AND entry_type = 'purchase' AND entry_date < ?
        GROUP BY entry_date
        ORDER BY entry_date DESC
        LIMIT ?
        """,
        (vendor_id, before_date, lookback_days),
    ).fetchall()

    if not rows:
        return {"tomorrow_restock_estimate_inr": 800, "sample_days": 0, "method": "default_fallback"}

    totals = [int(r["daily_total"]) for r in rows]
    avg_val = int(round(sum(totals) / len(totals)))
    return {
        "tomorrow_restock_estimate_inr": avg_val,
        "sample_days": len(totals),
        "method": f"{len(totals)}d_trailing_average",
    }


def compute_cash_gap(
    cash_sales_inr: int,
    purchases_total_inr: int,
    pending_dues_inr: int,
    daily_cash_float_inr: int,
    tomorrow_restock_estimate_inr: int,
    paytm_received_inr: int = 0,
    counted_cash_inr: int | None = None,
) -> dict[str, Any]:
    """
    100% deterministic money check for tomorrow.
    expected_cash   = daily_cash_float + cash_sales - today_purchases
    cash_in_hand    = what the vendor counted, if they said it; otherwise expected_cash
    money_available = cash_in_hand + today's Paytm receipts (usable for tomorrow's stock and dues)
    total_needed    = tomorrow_restock_estimate + pending_dues
    cash_gap        = max(0, total_needed - money_available)
    """
    expected_cash = max(0, int(daily_cash_float_inr) + int(cash_sales_inr) - int(purchases_total_inr))
    cash_in_hand = int(counted_cash_inr) if counted_cash_inr is not None else expected_cash
    paytm = max(0, int(paytm_received_inr or 0))
    money_available = cash_in_hand + paytm
    total_needed = int(tomorrow_restock_estimate_inr) + int(pending_dues_inr)
    cash_gap = max(0, total_needed - money_available)
    surplus = max(0, money_available - total_needed)
    suggested_set_aside = min(300, max(100, (surplus // 50) * 50)) if surplus >= 100 else 0

    if cash_gap > 0:
        next_step_type = "cover_cash_gap"
    elif pending_dues_inr > 0:
        next_step_type = "pay_due"
    else:
        next_step_type = "set_aside_savings"

    return {
        "daily_cash_float_inr": int(daily_cash_float_inr),
        "cash_sales_inr": int(cash_sales_inr),
        "purchases_total_inr": int(purchases_total_inr),
        "expected_cash_inr": expected_cash,
        "cash_in_hand_inr": cash_in_hand,
        "cash_source": "counted" if counted_cash_inr is not None else "estimated",
        "paytm_received_inr": paytm,
        "money_available_inr": money_available,
        "tomorrow_restock_estimate_inr": int(tomorrow_restock_estimate_inr),
        "pending_dues_inr": int(pending_dues_inr),
        "total_needed_inr": total_needed,
        "cash_gap_inr": cash_gap,
        "surplus_inr": surplus,
        "suggested_set_aside_inr": suggested_set_aside,
        "next_step_type": next_step_type,
        "computed_by": "deterministic_code",
    }


def check_cash_count(expected_cash_inr: int, stated_cash_inr: int | None) -> dict[str, Any] | None:
    """Compare the cash the vendor says is left with what the day's numbers say should be left."""
    if stated_cash_inr is None:
        return None
    diff = int(stated_cash_inr) - int(expected_cash_inr)
    tolerance = max(50, round(0.05 * max(expected_cash_inr, 1)))
    return {
        "expected_cash_inr": int(expected_cash_inr),
        "stated_cash_inr": int(stated_cash_inr),
        "difference_inr": diff,
        "tolerance_inr": tolerance,
        "status": "matched" if abs(diff) <= tolerance else "mismatch",
    }


def evaluate_triggers(
    conn: sqlite3.Connection,
    vendor_id: str,
    close_date: str,
    gap_result: dict[str, Any],
    cash_sales_inr: int,
    digital_sales_inr: int,
    language: str = "hi",
) -> list[dict[str, Any]]:
    """Deterministic trigger rules on computed data (restock_gap, due_reminder, cash_heavy_day, missed_close, sales_dip)."""
    lang = language if language in {"hi", "kn", "ta", "te", "en"} else "en"
    triggers: list[dict[str, Any]] = []

    # 1. Restock gap (Demo P0)
    if gap_result["cash_gap_inr"] > 0:
        g = gap_result["cash_gap_inr"]
        triggers.append(
            {
                "rule_id": "restock_gap",
                "decision": "fire",
                "inputs": {
                    "cash_gap_inr": g,
                    "tomorrow_restock_estimate_inr": gap_result["tomorrow_restock_estimate_inr"],
                    "cash_in_hand_inr": gap_result["cash_in_hand_inr"],
                },
                "message": {
                    "hi": f"Kal ke stock aur baaki due ke liye Rs {g} kam pad sakte hain.",
                    "kn": f"Naalina stock mattu baaki ge Rs {g} korate aagabahudu.",
                    "ta": f"Naalai stock matrum baaki ku Rs {g} kuraivaga irukkalam.",
                    "te": f"Repati stock mariyu baaki kosam Rs {g} takkuva ravochu.",
                    "en": f"Tomorrow's stock and dues may be short by Rs {g}.",
                }[lang],
            }
        )

    # 2. Due reminder (Demo P0)
    if gap_result["pending_dues_inr"] > 0:
        d = gap_result["pending_dues_inr"]
        triggers.append(
            {
                "rule_id": "due_reminder",
                "decision": "fire",
                "inputs": {"pending_dues_inr": d},
                "message": {
                    "hi": f"Supplier ka Rs {d} baaki hai — payment proposal review karein.",
                    "kn": f"Supplier ge Rs {d} baaki ide — payment proposal pariseelisi.",
                    "ta": f"Supplier-ukku Rs {d} baaki ulladhu — payment proposal paarkavum.",
                    "te": f"Supplier ki Rs {d} baaki undi — payment proposal chudandi.",
                    "en": f"Supplier due of Rs {d} is pending — review payment proposal.",
                }[lang],
            }
        )

    # 3. Cash-heavy day (P2)
    total_sales = cash_sales_inr + digital_sales_inr
    if total_sales > 0 and (cash_sales_inr / total_sales) >= 0.70:
        pct = int(round(100 * cash_sales_inr / total_sales))
        triggers.append(
            {
                "rule_id": "cash_heavy_day",
                "decision": "fire",
                "inputs": {"cash_share_pct": pct, "cash_sales_inr": cash_sales_inr, "total_sales_inr": total_sales},
                "message": {
                    "hi": f"Aaj {pct}% bikri cash mein hui hai — bachat ke liye alag rakhein.",
                    "kn": f"Ivattu {pct}% marata cash nalli aagide — ulitaayakke pakkakke idi.",
                    "ta": f"Indru {pct}% virpanai cash-il nadandhadhu — semippaga vaiyungal.",
                    "te": f"Eeroju {pct}% ammakalu cash lo jarigayi — podupu pakkana pettandi.",
                    "en": f"Cash-heavy day ({pct}% cash sales) — consider setting aside daily savings.",
                }[lang],
            }
        )

    # 4. Sales dip (P2): last 5 days avg < 75% of prior 9 days avg
    hist = conn.execute(
        """
        SELECT entry_date, SUM(amount_inr) AS daily_sales
        FROM ledger_entries
        WHERE vendor_id = ? AND entry_type = 'sale' AND is_authoritative = 1 AND entry_date <= ?
        GROUP BY entry_date
        ORDER BY entry_date DESC
        LIMIT 14
        """,
        (vendor_id, close_date),
    ).fetchall()
    if len(hist) >= 10:
        recent_avg = sum(r["daily_sales"] for r in hist[:5]) / 5.0
        prior_avg = sum(r["daily_sales"] for r in hist[5:]) / len(hist[5:])
        if prior_avg > 0 and recent_avg < 0.75 * prior_avg:
            drop_pct = int(round(100 * (1 - recent_avg / prior_avg)))
            triggers.append(
                {
                    "rule_id": "sales_dip",
                    "decision": "fire",
                    "inputs": {"recent_avg_inr": int(round(recent_avg)), "prior_avg_inr": int(round(prior_avg)), "drop_pct": drop_pct},
                    "message": {
                        "hi": f"Pichle 5 dinon ki bikri {drop_pct}% kam rahi hai — kya koi khaas wajah hai?",
                        "kn": f"Kaleda 5 dinagala marata {drop_pct}% kadime aagide — enadaru vishesha karana ideya?",
                        "ta": f"Kadandha 5 naatkal virpanai {drop_pct}% kuraindulladhu — edhavadhu kaaranama?",
                        "te": f"Gatha 5 rojula ammakalu {drop_pct}% thaggayi — emaina kaaranam unda?",
                        "en": f"Sales dipped {drop_pct}% over the last 5 days compared to your baseline.",
                    }[lang],
                }
            )

    return triggers


def check_proactive_vendor_triggers(
    conn: sqlite3.Connection,
    vendor_id: str,
    reference_date: date | None = None,
) -> list[dict[str, Any]]:
    """Evaluate missed-close and sales-dip proactive triggers across a vendor's history."""
    ref = reference_date or date.today()
    vendor = conn.execute("SELECT * FROM vendors WHERE id = ?", (vendor_id,)).fetchone()
    if not vendor:
        return []
    lang = vendor["language"]
    proactive: list[dict[str, Any]] = []

    last_row = conn.execute(
        "SELECT MAX(entry_date) AS last_date FROM ledger_entries WHERE vendor_id = ? AND source = 'spoken'",
        (vendor_id,),
    ).fetchone()
    if last_row and last_row["last_date"]:
        last_dt = date.fromisoformat(last_row["last_date"])
        days_missed = (ref - last_dt).days
        if days_missed >= 2:
            proactive.append(
                {
                    "rule_id": "missed_close",
                    "decision": "fire",
                    "inputs": {"last_close_date": last_row["last_date"], "days_missed": days_missed},
                    "message": {
                        "hi": f"Pichle {days_missed} dinon ka hisaab reh gaya hai — ab 30 second mein batayenge?",
                        "kn": f"Kaleda {days_missed} dinagala hisaab baki ide — eega 30 second nalli heluttira?",
                        "ta": f"Kadandha {days_missed} naatkal kanakku vidupattadhu — ippo 30 second-il solgireergala?",
                        "te": f"Gatha {days_missed} rojula lekka miss ayindi — ippudu 30 seconds lo cheptara?",
                        "en": f"You missed {days_missed} days of voice closes — want to record today's in 30 seconds?",
                    }.get(lang, f"You missed {days_missed} days of voice closes."),
                }
            )

    # Also check sales dip
    hist = conn.execute(
        """
        SELECT entry_date, SUM(amount_inr) AS daily_sales
        FROM ledger_entries
        WHERE vendor_id = ? AND entry_type = 'sale' AND is_authoritative = 1
        GROUP BY entry_date
        ORDER BY entry_date DESC
        LIMIT 14
        """,
        (vendor_id,),
    ).fetchall()
    if len(hist) >= 10:
        recent_avg = sum(r["daily_sales"] for r in hist[:5]) / 5.0
        prior_avg = sum(r["daily_sales"] for r in hist[5:]) / len(hist[5:])
        if prior_avg > 0 and recent_avg < 0.75 * prior_avg:
            drop_pct = int(round(100 * (1 - recent_avg / prior_avg)))
            proactive.append(
                {
                    "rule_id": "sales_dip",
                    "decision": "fire",
                    "inputs": {"recent_avg_inr": int(round(recent_avg)), "prior_avg_inr": int(round(prior_avg)), "drop_pct": drop_pct},
                    "message": {
                        "hi": f"Is hafte bikri {drop_pct}% kam hai (Rs {int(round(recent_avg))}/din vs Rs {int(round(prior_avg))}/din).",
                        "kn": f"Ee vaara marata {drop_pct}% kadime ide (Rs {int(round(recent_avg))}/dina vs Rs {int(round(prior_avg))}/dina).",
                        "ta": f"Indha vaaram virpanai {drop_pct}% kuraindulladhu (Rs {int(round(recent_avg))}/naal vs Rs {int(round(prior_avg))}/naal).",
                        "te": f"Ee vaaram ammakalu {drop_pct}% thaggayi (Rs {int(round(recent_avg))}/roju vs Rs {int(round(prior_avg))}/roju).",
                        "en": f"Sales dipped {drop_pct}% this week (Rs {int(round(recent_avg))}/day vs Rs {int(round(prior_avg))}/day).",
                    }.get(lang, f"Sales dipped {drop_pct}% this week."),
                }
            )

    # Also return any seeded/persisted trigger events (e.g. Lakshmi's Kannada bajji intent)
    persisted = conn.execute(
        "SELECT rule_id, decision, inputs_json, message, fired_at FROM trigger_events WHERE vendor_id = ? ORDER BY fired_at DESC LIMIT 5",
        (vendor_id,),
    ).fetchall()
    seen_rules = {t["rule_id"] for t in proactive}
    import json
    for r in persisted:
        if r["rule_id"] not in seen_rules:
            proactive.append(
                {
                    "rule_id": r["rule_id"],
                    "decision": r["decision"],
                    "inputs": json.loads(r["inputs_json"]),
                    "message": r["message"],
                }
            )
    return proactive


WEEKDAY_MAP = {
    "monday": 0, "somvaar": 0, "somvar": 0, "somavara": 0,
    "tuesday": 1, "mangalvaar": 1, "mangalvar": 1, "mangalavara": 1,
    "wednesday": 2, "budhvaar": 2, "budhvar": 2,
    "thursday": 3, "guruvaar": 3, "guruvar": 3,
    "friday": 4, "shukravaar": 4, "shukravar": 4,
    "saturday": 5, "shanivaar": 5, "shanivar": 5,
    "sunday": 6, "ravivaar": 6, "ravivar": 6,
}


def query_history_by_voice(
    conn: sqlite3.Connection,
    vendor_id: str,
    question: str,
    language: str = "hi",
    reference_date: date | None = None,
) -> dict[str, Any]:
    """
    Deterministic voice history lookup (Blueprint 6.8).
    Maps question -> exact SQL query -> code computes figures -> phrases ONLY returned figures.
    """
    ref = reference_date or date.today()
    low = question.lower()
    lang = language if language in {"hi", "kn", "ta", "te", "en"} else "en"

    # Determine target window
    target_dates: list[str] = []
    window_label = "last 7 days"

    if any(w in low for w in ("yesterday", "kal", "ninne", "netru", "ninna")):
        d = ref - timedelta(days=1)
        target_dates = [d.isoformat()]
        window_label = d.isoformat()
    else:
        matched_wd = None
        for word, wd in WEEKDAY_MAP.items():
            if word in low:
                matched_wd = wd
                break
        if matched_wd is not None:
            # Find most recent occurrence of that weekday strictly before ref (or up to 7 days ago)
            delta = (ref.weekday() - matched_wd) % 7
            if delta == 0:
                delta = 7
            d = ref - timedelta(days=delta)
            target_dates = [d.isoformat()]
            window_label = f"{d.strftime('%A')} ({d.isoformat()})"
        elif "14" in low or "two week" in low or "do hafte" in low:
            target_dates = [(ref - timedelta(days=i)).isoformat() for i in range(1, 15)]
            window_label = "last 14 days"
        else:
            target_dates = [(ref - timedelta(days=i)).isoformat() for i in range(1, 8)]
            window_label = "last 7 days"

    placeholders = ",".join("?" for _ in target_dates)
    rows = conn.execute(
        f"""
        SELECT entry_type, mode, COALESCE(SUM(amount_inr), 0) AS total
        FROM ledger_entries
        WHERE vendor_id = ? AND is_authoritative = 1 AND entry_date IN ({placeholders})
        GROUP BY entry_type, mode
        """,
        (vendor_id, *target_dates),
    ).fetchall()

    cash_sales = 0
    digital_sales = 0
    purchases = 0
    for r in rows:
        if r["entry_type"] == "sale" and r["mode"] == "cash":
            cash_sales = int(r["total"])
        elif r["entry_type"] == "sale" and r["mode"] == "digital":
            digital_sales = int(r["total"])
        elif r["entry_type"] == "purchase":
            purchases += int(r["total"])

    total_sales = cash_sales + digital_sales
    net_after_purchases = total_sales - purchases

    # Vendor-facing label in the vendor's own script
    if window_label.startswith("last "):
        n = window_label.split()[1]
        local_label = {"hi": f"पिछले {n} दिन", "kn": f"ಕಳೆದ {n} ದಿನ", "ta": f"கடந்த {n} நாட்கள்", "te": f"గత {n} రోజులు", "en": window_label}[lang]
    else:
        d_only = target_dates[0]
        local_label = f"{d_only[8:10]}/{d_only[5:7]}" if lang != "en" else window_label

    answer_templates = {
        "hi": f"{local_label} में आपकी कुल बिक्री ₹{total_sales} रही (नकद ₹{cash_sales}, Paytm ₹{digital_sales}) और ख़र्च ₹{purchases} रहा।",
        "kn": f"{local_label} ರಲ್ಲಿ ನಿಮ್ಮ ಒಟ್ಟು ಮಾರಾಟ ₹{total_sales} (ನಗದು ₹{cash_sales}, Paytm ₹{digital_sales}), ಖರ್ಚು ₹{purchases}.",
        "ta": f"{local_label}: உங்கள் மொத்த விற்பனை ₹{total_sales} (ரொக்கம் ₹{cash_sales}, Paytm ₹{digital_sales}), செலவு ₹{purchases}.",
        "te": f"{local_label}: మీ మొత్తం అమ్మకాలు ₹{total_sales} (నగదు ₹{cash_sales}, Paytm ₹{digital_sales}), ఖర్చు ₹{purchases}.",
        "en": f"For {window_label}, total sales were ₹{total_sales} (cash ₹{cash_sales}, Paytm ₹{digital_sales}) and purchases were ₹{purchases}.",
    }

    return {
        "question": question,
        "window_label": window_label,
        "dates_queried": target_dates,
        "computed_by": "deterministic_sql",
        "cash_sales_inr": cash_sales,
        "digital_sales_inr": digital_sales,
        "total_sales_inr": total_sales,
        "purchases_inr": purchases,
        "net_after_purchases_inr": net_after_purchases,
        "answer_text": answer_templates[lang],
    }
