"""Deterministic seed data for the 4 blueprint personas + 14 days history + one-command reset."""

from __future__ import annotations

import argparse
import json
import os
import sqlite3
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any

from backend.config import get_settings
from backend.db.database import get_conn, init_db
from backend.services.audit import append_step, finish_run, start_run, utc_now_iso
from backend.services.consent import CONSENT_SCRIPT_VERSION

PERSONAS: list[dict[str, Any]] = [
    {
        "id": "vendor_ramesh",
        "name": "Ramesh Kumar",
        "phone": "+919845011223",
        "stall_type": "Chaat Stall",
        "language": "hi",
        "paytm_mid": "PTM_MID_RAMESH_001",
        "cluster_id": "blr_koramangala_01",
        "segment": "mixed_daily_restocker",
        "daily_cash_float_inr": 300,
        "today_settlement_inr": 1150,  # Deliberate Rs 50 mismatch vs spoken Rs 1,200!
        "today_txn_count": 29,
        "base_cash": 1750,
        "base_digital": 1150,
        "base_purchase": 1350,
        "missed_last_2_days": False,
        "sales_dip_recent": False,
        "grant_initial_ledger_consent": True,
        "counterparties": [
            ("cp_ramesh_gas", "Shree Balaji Gas Agency", "supplier", "balajigas@paytm", 400, 3),
            ("cp_ramesh_oil", "Mahesh Wholesale Oil & Veg", "supplier", "maheshoil@paytm", 950, 2),
        ],
    },
    {
        "id": "vendor_lakshmi",
        "name": "Lakshmi Devi",
        "phone": "+919845022334",
        "stall_type": "Tea & Bajji Cart",
        "language": "kn",
        "paytm_mid": "PTM_MID_LAKSHMI_002",
        "cluster_id": "blr_hsr_02",
        "segment": "mixed_daily_restocker",
        "daily_cash_float_inr": 400,
        "today_settlement_inr": 950,
        "today_txn_count": 38,
        "base_cash": 1100,
        "base_digital": 950,
        "base_purchase": 800,
        "missed_last_2_days": False,
        "sales_dip_recent": False,
        "grant_initial_ledger_consent": False,  # Demonstrates spoken consent capture before first close!
        "counterparties": [
            ("cp_lakshmi_milk", "Nandini Milk Distributor", "supplier", "nandinihsr@paytm", 450, 2),
            ("cp_lakshmi_flour", "Srinivas Besan & Tea", "supplier", "srinivastea@paytm", 500, 4),
        ],
    },
    {
        "id": "vendor_selvi",
        "name": "Selvi Murugan",
        "phone": "+919845033445",
        "stall_type": "Tiffin Counter",
        "language": "ta",
        "paytm_mid": "PTM_MID_SELVI_003",
        "cluster_id": "blr_indiranagar_03",
        "segment": "digital_first_irregular",
        "daily_cash_float_inr": 500,
        "today_settlement_inr": 1400,
        "today_txn_count": 44,
        "base_cash": 900,
        "base_digital": 1450,
        "base_purchase": 1000,
        "missed_last_2_days": True,  # Demonstrates missed-close trigger
        "sales_dip_recent": True,    # Demonstrates sales-dip trigger
        "grant_initial_ledger_consent": True,
        "counterparties": [
            ("cp_selvi_rice", "Cauvery Batter & Rice", "supplier", "cauveryrice@paytm", 700, 3),
            ("cp_selvi_gas", "Indane Gas Indiranagar", "supplier", "indaneind@paytm", 500, 5),
        ],
    },
    {
        "id": "vendor_farid",
        "name": "Farid Ahmed",
        "phone": "+919845044556",
        "stall_type": "Biryani Stall",
        "language": "te",
        "paytm_mid": "PTM_MID_FARID_004",
        "cluster_id": "blr_btm_04",
        "segment": "cash_heavy_daily_restocker",
        "daily_cash_float_inr": 600,
        "today_settlement_inr": 650,
        "today_txn_count": 14,
        "base_cash": 2600,
        "base_digital": 700,
        "base_purchase": 1700,
        "missed_last_2_days": False,
        "sales_dip_recent": False,
        "sales_trend_pct_per_day": 1.2,  # rising business: cash-flow score climbs
        "grant_initial_ledger_consent": True,
        "counterparties": [
            ("cp_farid_meat", "Deccan Fresh Poultry", "supplier", "deccanpoultry@paytm", 1200, 2),
            ("cp_farid_spices", "Charminar Spices & Rice", "supplier", "charminarrice@paytm", 800, 4),
        ],
    },
]


# How each stall's daily purchases usually split (for the 14-day history only).
PURCHASE_SPLIT = {
    "vendor_ramesh": [("potato & chana", 0.35), ("oil", 0.25), ("onion & veg", 0.2), ("gas", 0.2)],
    "vendor_lakshmi": [("milk", 0.4), ("tea & sugar", 0.2), ("besan & oil", 0.25), ("gas", 0.15)],
    "vendor_selvi": [("rice & batter", 0.4), ("coconut & veg", 0.25), ("oil", 0.15), ("gas", 0.2)],
    "vendor_farid": [("chicken", 0.45), ("rice", 0.25), ("spices & oil", 0.15), ("gas", 0.15)],
}


def seed_database(db_path: Path | None = None, reset: bool = False, reference_date: date | None = None) -> dict[str, Any]:
    path = db_path or get_settings().database_path
    if reset and path.exists():
        for suffix in ("", "-wal", "-shm"):
            target = Path(str(path) + suffix)
            if target.exists():
                target.unlink()

    init_db(path)
    today = reference_date or date.today()
    now_iso = utc_now_iso()

    with get_conn(path) as conn:
        # Clear existing non-audit tables if seeding on an existing db without file unlink
        existing = conn.execute("SELECT COUNT(*) AS c FROM vendors").fetchone()["c"]
        if existing > 0 and not reset:
            return {"status": "already_seeded", "vendors": existing, "db_path": str(path)}

        # Default system settings
        conn.execute(
            "INSERT OR REPLACE INTO system_settings (key, value, updated_at) VALUES (?, ?, ?)",
            ("ai_enabled", "true", now_iso),
        )
        conn.execute(
            "INSERT OR REPLACE INTO system_settings (key, value, updated_at) VALUES (?, ?, ?)",
            ("stt_provider", get_settings().stt_provider, now_iso),
        )
        conn.execute(
            "INSERT OR REPLACE INTO system_settings (key, value, updated_at) VALUES (?, ?, ?)",
            ("llm_provider", get_settings().llm_provider, now_iso),
        )

        total_ledger_rows = 0
        total_settlements = 0

        for p in PERSONAS:
            conn.execute(
                """
                INSERT INTO vendors (id, name, phone, stall_type, language, paytm_mid, cluster_id, segment, daily_cash_float_inr, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    p["id"],
                    p["name"],
                    p["phone"],
                    p["stall_type"],
                    p["language"],
                    p["paytm_mid"],
                    p["cluster_id"],
                    p["segment"],
                    p["daily_cash_float_inr"],
                    now_iso,
                ),
            )

            # Seed verified counterparties
            for cp_id, cp_name, kind, vpa, typ_amt, cycle_days in p["counterparties"]:
                conn.execute(
                    """
                    INSERT INTO counterparties (id, vendor_id, name, kind, verified_vpa, typical_amount_inr, typical_cycle_days, is_verified, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)
                    """,
                    (cp_id, p["id"], cp_name, kind, vpa, typ_amt, cycle_days, now_iso),
                )

            # Seed initial ledger consent if applicable
            if p["grant_initial_ledger_consent"]:
                exp = (datetime.now(timezone.utc) + timedelta(days=180)).isoformat()
                conn.execute(
                    """
                    INSERT INTO consents (id, vendor_id, purpose, grantee, language, script_version, granted_at, revoked_at, expires_at)
                    VALUES (?, ?, 'ledger', 'paytm_street_saathi', ?, ?, ?, NULL, ?)
                    """,
                    (f"cns_seed_{p['id']}", p["id"], p["language"], CONSENT_SCRIPT_VERSION, now_iso, exp),
                )
                run_id = start_run(conn, p["id"], trigger_type="seed_onboarding_consent")
                append_step(
                    conn,
                    run_id,
                    seq=1,
                    stage="consent",
                    tool="consent_grant",
                    input_payload={"vendor_id": p["id"], "purpose": "ledger", "language": p["language"]},
                    output_payload={"status": "granted", "script_version": CONSENT_SCRIPT_VERSION},
                    validator_result="pass",
                    guard_decision="allow",
                    approved_by="vendor",
                )
                finish_run(conn, run_id, outcome="done")

            # Seed 14 days of deterministic history (days -14 to -1)
            for days_ago in range(14, 0, -1):
                entry_day = today - timedelta(days=days_ago)
                day_str = entry_day.isoformat()
                # Deterministic variation by day index
                delta = ((days_ago * 73) % 240) - 100
                cash_amt = max(300, p["base_cash"] + delta)
                digital_amt = max(200, p["base_digital"] + (delta // 2))
                purchase_amt = max(250, p["base_purchase"] + ((days_ago * 41) % 180) - 60)

                trend = p.get("sales_trend_pct_per_day", 0)
                if trend:  # older days were lower: the business has been growing
                    cash_amt = int(cash_amt * (1 - trend * days_ago / 100))
                    digital_amt = int(digital_amt * (1 - trend * days_ago / 100))

                if p["sales_dip_recent"] and days_ago <= 7:
                    cash_amt = int(cash_amt * 0.55)
                    digital_amt = int(digital_amt * 0.60)

                # Always seed Paytm settlement record for historical days
                conn.execute(
                    """
                    INSERT INTO settlements (id, vendor_id, paytm_mid, settlement_date, amount_inr, txn_count, soundbox_event_id, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        f"stl_{p['id']}_{day_str}",
                        p["id"],
                        p["paytm_mid"],
                        day_str,
                        digital_amt,
                        max(8, digital_amt // 40),
                        f"SBX-{p['paytm_mid'][-3:]}-{day_str.replace('-', '')}",
                        now_iso,
                    ),
                )
                total_settlements += 1

                # Skip voice ledger entries for Selvi's last 2 days to trigger missed-close rule
                if p["missed_last_2_days"] and days_ago <= 2:
                    continue

                # Cash sale
                conn.execute(
                    """
                    INSERT INTO ledger_entries (id, vendor_id, close_id, entry_date, entry_type, mode, item_or_counterparty, amount_inr, direction, source, confidence, is_authoritative, created_at)
                    VALUES (?, ?, NULL, ?, 'sale', 'cash', 'daily_cash_sales', ?, NULL, 'spoken', 0.94, 1, ?)
                    """,
                    (f"le_cash_{p['id']}_{day_str}", p["id"], day_str, cash_amt, now_iso),
                )
                # Digital sale (authoritative from settlement)
                conn.execute(
                    """
                    INSERT INTO ledger_entries (id, vendor_id, close_id, entry_date, entry_type, mode, item_or_counterparty, amount_inr, direction, source, confidence, is_authoritative, created_at)
                    VALUES (?, ?, NULL, ?, 'sale', 'digital', 'paytm_upi_settlement', ?, NULL, 'settlement', 1.0, 1, ?)
                    """,
                    (f"le_dig_{p['id']}_{day_str}", p["id"], day_str, digital_amt, now_iso),
                )
                # Purchases, split into the stall's usual items (same daily total)
                split = PURCHASE_SPLIT.get(p["id"], [("ingredients", 1.0)])
                left = purchase_amt
                for k, (item, share) in enumerate(split):
                    amt = left if k == len(split) - 1 else int(round(purchase_amt * share))
                    left -= amt
                    conn.execute(
                        """
                        INSERT INTO ledger_entries (id, vendor_id, close_id, entry_date, entry_type, mode, item_or_counterparty, amount_inr, direction, source, confidence, is_authoritative, created_at)
                        VALUES (?, ?, NULL, ?, 'purchase', 'cash', ?, ?, NULL, 'spoken', 0.91, 1, ?)
                        """,
                        (f"le_pur_{p['id']}_{day_str}_{k}", p["id"], day_str, item, amt, now_iso),
                    )
                total_ledger_rows += 2 + len(split)

            # Seed TODAY's Paytm settlement record (read-only authoritative source!)
            today_str = today.isoformat()
            conn.execute(
                """
                INSERT INTO settlements (id, vendor_id, paytm_mid, settlement_date, amount_inr, txn_count, soundbox_event_id, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    f"stl_{p['id']}_{today_str}",
                    p["id"],
                    p["paytm_mid"],
                    today_str,
                    p["today_settlement_inr"],
                    p["today_txn_count"],
                    f"SBX-{p['paytm_mid'][-3:]}-{today_str.replace('-', '')}-LIVE",
                    now_iso,
                ),
            )
            total_settlements += 1

        # Design doc screen 5: Lakshmi's "evening bajji" intent, plus sample pooled zone numbers per item.
        from backend.services import intents as _intents

        _intents.seed_demo(conn, today)

        # Money customers owe Farid (spoken "owed" dues), and a mock micro-cover Selvi already holds.
        for k, (days_ago, who, amt) in enumerate([(4, "canteen order customer", 450), (2, "office tiffin customer", 300)]):
            conn.execute(
                """INSERT INTO ledger_entries (id, vendor_id, close_id, entry_date, entry_type, mode, item_or_counterparty, amount_inr, direction, source, confidence, is_authoritative, created_at)
                   VALUES (?, 'vendor_farid', NULL, ?, 'due', NULL, ?, ?, 'owed', 'spoken', 0.9, 1, ?)""",
                (f"le_owed_farid_{k}", (today - timedelta(days=days_ago)).isoformat(), who, amt, now_iso),
            )
        from backend.services import opportunity_agents as _oa

        _oa.ensure_tables(conn)
        conn.execute(
            "INSERT INTO vendor_covers (id, vendor_id, insurer_id, insurer_name, cover, covers_json, since, is_mock) VALUES (?, ?, ?, ?, ?, ?, ?, 1)",
            ("cover_selvi_monsoon", "vendor_selvi", "partner_suraksha_ins", "Suraksha Stall Micro-Insurance (Mock Partner)",
             "Monsoon & Equipment Micro-Cover (mock)", json.dumps(["monsoon_sales_loss", "equipment"]), (today - timedelta(days=60)).isoformat()),
        )

        # Forecast agent: walk forward through each stall's 14 days so calibration exists from day one.
        from backend.services import forecast_agent as _fa

        _fa.ensure_tables(conn)
        for p in PERSONAS:
            _fa.backfill(conn, p["id"], today.isoformat())

        # Seed mock partner offers (always labelled mock and partner-decided, NEVER "approved"/"eligible")
        offers = [
            (
                "offer_ramesh_wc",
                "partner_kiran_nbfc",
                "Kiran Micro-Credit NBFC (Mock Partner)",
                "lender",
                "vendor_ramesh",
                "Working Capital Restock Line (Mock Offer — Partner Decides)",
                "Indicative small-ticket restock facility up to Rs 10,000. Partner lender independently assesses and decides; Key Fact Statement (KFS) issued directly by partner under RBI Digital Lending Directions (2025).",
                "MOCK OFFER: Paytm Street Saathi is a referral channel only. No approval or eligibility is implied. Final assessment and decision belong solely to the partner.",
                json.dumps(["vendor_name", "stall_type", "14d_avg_daily_sales_inr", "reconciliation_rate_pct", "active_close_days"]),
            ),
            (
                "offer_ramesh_ins",
                "partner_suraksha_ins",
                "Suraksha Stall Micro-Insurance (Mock Partner)",
                "insurer",
                "vendor_ramesh",
                "Monsoon & Equipment Micro-Cover (Mock Offer — Insurer Underwrites)",
                "Indicative daily-stall cover offered via Paytm Insurance Broking arm. Underwriting and policy terms decided solely by the insurer.",
                "MOCK OFFER: Distributed via insurance broking arm; insurer underwrites and decides. Not an approval or guarantee.",
                json.dumps(["vendor_name", "stall_type", "cluster_id", "active_close_days"]),
            ),
            (
                "offer_farid_wc",
                "partner_kiran_nbfc",
                "Kiran Micro-Credit NBFC (Mock Partner)",
                "lender",
                "vendor_farid",
                "Working Capital Restock Line (Mock Offer — Partner Decides)",
                "Indicative restock facility for high-volume stalls. Partner independently assesses and issues Key Fact Statement.",
                "MOCK OFFER: Partner decides independently. No approval or eligibility is implied.",
                json.dumps(["vendor_name", "stall_type", "14d_avg_daily_sales_inr", "active_close_days"]),
            ),
        ]
        for offer in offers:
            conn.execute(
                """
                INSERT INTO partner_offers (
                    id, partner_id, partner_name, partner_kind, vendor_id, title, summary,
                    disclaimer, requested_fields_json, is_mock, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
                """,
                (*offer, now_iso),
            )

        # First sweep of the opportunity agents so the Agents tab has evidence and history from the start.
        _oa.sweep(conn, trigger="seed", as_of=(today - timedelta(days=1)).isoformat())

    return {
        "status": "seeded",
        "vendors": len(PERSONAS),
        "ledger_entries": total_ledger_rows,
        "settlements": total_settlements,
        "db_path": str(path),
        "reference_date": today.isoformat(),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Seed or reset Paytm Street Saathi database.")
    parser.add_argument("--reset", action="store_true", help="Wipe and recreate database from scratch.")
    args = parser.parse_args()
    result = seed_database(reset=args.reset)
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
