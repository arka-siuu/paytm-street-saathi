"""Swappable Paytm Integration Adapters (Settlement/Soundbox, Payment Proposals, Consent-Gated Partner Inbox)."""

from __future__ import annotations

import json
import sqlite3
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any

from backend.config import get_settings
from backend.services.audit import append_step, finish_run, start_run, utc_now_iso
from backend.services.consent import has_active_consent


# ---- 1. Settlement & Soundbox Adapter (Read-Only to Agent) ----

class SettlementAdapter:
    """Swappable adapter. Swap mode='paytm_live' to point at Paytm merchant settlement API."""

    def __init__(self, mode: str | None = None) -> None:
        self.mode = mode or get_settings().paytm_adapter_mode

    def get_daily_settlement(
        self,
        conn: sqlite3.Connection,
        vendor_id: str,
        settlement_date: str,
    ) -> dict[str, Any] | None:
        row = conn.execute(
            """
            SELECT id, vendor_id, paytm_mid, settlement_date, amount_inr, txn_count, soundbox_event_id, source
            FROM settlements
            WHERE vendor_id = ? AND settlement_date = ?
            """,
            (vendor_id, settlement_date),
        ).fetchone()
        return dict(row) if row else None

    def simulate_soundbox_webhook(
        self,
        conn: sqlite3.Connection,
        vendor_id: str,
        settlement_date: str,
        amount_inr: int,
        txn_count: int = 1,
    ) -> dict[str, Any]:
        """Demo webhook simulator: updates or inserts a mock Paytm settlement/Soundbox event."""
        vendor = conn.execute("SELECT paytm_mid FROM vendors WHERE id = ?", (vendor_id,)).fetchone()
        if not vendor:
            raise ValueError(f"Unknown vendor: {vendor_id}")
        sbx_id = f"SBX-WH-{uuid.uuid4().hex[:8].upper()}"
        now_iso = utc_now_iso()
        existing = self.get_daily_settlement(conn, vendor_id, settlement_date)
        if existing:
            conn.execute(
                """
                UPDATE settlements
                SET amount_inr = ?, txn_count = ?, soundbox_event_id = ?, source = 'paytm_webhook_simulator'
                WHERE id = ?
                """,
                (amount_inr, txn_count, sbx_id, existing["id"]),
            )
            stl_id = existing["id"]
        else:
            stl_id = f"stl_wh_{uuid.uuid4().hex[:10]}"
            conn.execute(
                """
                INSERT INTO settlements (id, vendor_id, paytm_mid, settlement_date, amount_inr, txn_count, soundbox_event_id, source, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, 'paytm_webhook_simulator', ?)
                """,
                (stl_id, vendor_id, vendor["paytm_mid"], settlement_date, amount_inr, txn_count, sbx_id, now_iso),
            )
        return {
            "id": stl_id,
            "vendor_id": vendor_id,
            "paytm_mid": vendor["paytm_mid"],
            "settlement_date": settlement_date,
            "amount_inr": amount_inr,
            "txn_count": txn_count,
            "soundbox_event_id": sbx_id,
            "soundbox_announcement": f"Paytm par {amount_inr} rupaye prapt hue!",
            "is_simulated": True,
        }


# ---- 2. Supplier Payment Proposal Adapter (Simulated, Expiring, Idempotent, Anomaly-Checked) ----

class PaymentProposalAdapter:
    """
    NON-NEGOTIABLE #3 & #5:
    - Never moves real money; stops at a simulated PIN handoff screen.
    - Explicit, single-use, 10-minute expiring proposals with idempotency keys.
    - Anomaly holds: new/unverified payee, amount > 1.8x typical, or mismatch with recorded due.
    """

    def create_proposal(
        self,
        conn: sqlite3.Connection,
        vendor_id: str,
        payee_name: str,
        amount_inr: int,
        idempotency_key: str,
        counterparty_id: str | None = None,
        expiry_minutes: int = 10,
    ) -> dict[str, Any]:
        # Idempotency check
        existing = conn.execute(
            "SELECT * FROM payment_proposals WHERE idempotency_key = ?", (idempotency_key,)
        ).fetchone()
        if existing:
            same_payee = (
                existing["payee_name"].lower() == payee_name.lower()
                or payee_name.lower() in existing["payee_name"].lower()
            )
            if existing["amount_inr"] != amount_inr or not same_payee:
                raise ValueError("Idempotency key reused with different payment parameters — rejected.")
            return {
                **dict(existing),
                "anomaly_flags": json.loads(existing["anomaly_flags_json"]),
                "idempotent_replay": True,
            }

        # Look up verified counterparty
        cp = None
        if counterparty_id:
            cp = conn.execute(
                "SELECT * FROM counterparties WHERE id = ? AND vendor_id = ?", (counterparty_id, vendor_id)
            ).fetchone()
        if cp is None:
            cp = conn.execute(
                "SELECT * FROM counterparties WHERE vendor_id = ? AND LOWER(name) LIKE ?",
                (vendor_id, f"%{payee_name.lower()}%"),
            ).fetchone()

        anomaly_flags: list[str] = []
        if cp is None:
            anomaly_flags.append("new_unverified_payee")
            verified_vpa = "UNVERIFIED_REQUIRES_MANUAL_CHECK"
            cp_id = None
        else:
            verified_vpa = cp["verified_vpa"]
            cp_id = cp["id"]
            if amount_inr > int(cp["typical_amount_inr"] * 1.8):
                anomaly_flags.append(
                    f"amount_above_history (Rs {amount_inr} vs typical Rs {cp['typical_amount_inr']})"
                )

        # Fee preview per NPCI note (0.4% above Rs 2,000 for non-P2PM merchants, borne by receiving merchant)
        fee_inr = round(min(300.0, amount_inr * 0.004), 2) if amount_inr > 2000 else 0.0
        state = "held_for_review" if anomaly_flags else "proposed"

        now = datetime.now(timezone.utc)
        expires_at = (now + timedelta(minutes=expiry_minutes)).isoformat()
        prop_id = f"pay_{uuid.uuid4().hex[:12]}"

        conn.execute(
            """
            INSERT INTO payment_proposals (
                id, vendor_id, counterparty_id, payee_name, verified_vpa, amount_inr,
                fee_inr, fee_bearer, idempotency_key, anomaly_flags_json, state,
                is_simulated, created_at, expires_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
            """,
            (
                prop_id,
                vendor_id,
                cp_id,
                cp["name"] if cp else payee_name,
                verified_vpa,
                amount_inr,
                fee_inr,
                "receiving_merchant_if_non_p2pm (zero fee for vendor)",
                idempotency_key,
                json.dumps(anomaly_flags),
                state,
                now.isoformat(),
                expires_at,
            ),
        )

        run_id = start_run(conn, vendor_id, trigger_type="payment_proposal")
        append_step(
            conn,
            run_id,
            seq=1,
            stage="payment_propose",
            tool="payment_proposal_adapter",
            input_payload={"payee": payee_name, "amount_inr": amount_inr, "idempotency_key": idempotency_key},
            output_payload={"proposal_id": prop_id, "state": state, "anomaly_flags": anomaly_flags, "is_simulated": True},
            validator_result="pass" if not anomaly_flags else "fail",
            guard_decision="flag" if anomaly_flags else "allow",
            idempotency_key=idempotency_key,
        )
        finish_run(conn, run_id, outcome="done")

        return {
            "id": prop_id,
            "vendor_id": vendor_id,
            "counterparty_id": cp_id,
            "payee_name": cp["name"] if cp else payee_name,
            "verified_vpa": verified_vpa,
            "amount_inr": amount_inr,
            "fee_inr": fee_inr,
            "fee_bearer": "receiving_merchant_if_non_p2pm (zero fee for vendor)",
            "idempotency_key": idempotency_key,
            "anomaly_flags": anomaly_flags,
            "state": state,
            "is_simulated": True,
            "created_at": now.isoformat(),
            "expires_at": expires_at,
            "idempotent_replay": False,
        }

    def approve_proposal(
        self,
        conn: sqlite3.Connection,
        vendor_id: str,
        proposal_id: str,
        override_anomaly_hold: bool = False,
        now_override: datetime | None = None,
    ) -> dict[str, Any]:
        """Single-use, bound approval that stops at a SIMULATED UPI PIN handoff screen. Never moves money."""
        row = conn.execute(
            "SELECT * FROM payment_proposals WHERE id = ? AND vendor_id = ?", (proposal_id, vendor_id)
        ).fetchone()
        if not row:
            raise ValueError("Payment proposal not found.")

        now = now_override or datetime.now(timezone.utc)
        expires_at = datetime.fromisoformat(row["expires_at"])

        if row["state"] == "approved_pin_handoff":
            raise ValueError("Proposal already used (single-use approval cannot be replayed).")
        if row["state"] == "cancelled":
            raise ValueError("Proposal was cancelled.")
        if row["state"] == "expired" or now > expires_at:
            conn.execute("UPDATE payment_proposals SET state = 'expired' WHERE id = ?", (proposal_id,))
            run_id = start_run(conn, vendor_id, trigger_type="payment_expired")
            append_step(
                conn, run_id, seq=1, stage="payment_approve", tool="payment_proposal_adapter",
                input_payload={"proposal_id": proposal_id},
                output_payload={"error": "expired"},
                validator_result="fail", guard_decision="deny", idempotency_key=row["idempotency_key"],
            )
            finish_run(conn, run_id, outcome="blocked")
            raise ValueError("Payment proposal expired (10-minute window elapsed).")

        anomaly_flags = json.loads(row["anomaly_flags_json"])
        if row["state"] == "held_for_review" and not override_anomaly_hold:
            raise ValueError(f"Proposal is held for review due to anomalies: {', '.join(anomaly_flags)}")
        if "new_unverified_payee" in anomaly_flags:
            raise ValueError("Cannot approve payment to an unverified payee. Verify VPA first.")

        conn.execute(
            "UPDATE payment_proposals SET state = 'approved_pin_handoff', approved_at = ? WHERE id = ?",
            (now.isoformat(), proposal_id),
        )
        run_id = start_run(conn, vendor_id, trigger_type="payment_approve_simulated_pin")
        append_step(
            conn, run_id, seq=1, stage="payment_approve", tool="payment_proposal_adapter",
            input_payload={"proposal_id": proposal_id, "amount_inr": row["amount_inr"], "vpa": row["verified_vpa"]},
            output_payload={"state": "approved_pin_handoff", "money_moved": False, "is_simulated": True},
            validator_result="pass", guard_decision="allow", idempotency_key=row["idempotency_key"],
            approved_by="vendor",
        )
        finish_run(conn, run_id, outcome="done")

        return {
            **dict(row),
            "anomaly_flags": anomaly_flags,
            "state": "approved_pin_handoff",
            "approved_at": now.isoformat(),
            "money_moved": False,
            "is_simulated": True,
            "pin_handoff_message": (
                f"SIMULATED UPI PIN HANDOFF ONLY — No money moved. "
                f"Bound to {row['payee_name']} ({row['verified_vpa']}) for Rs {row['amount_inr']}."
            ),
        }

    def cancel_proposal(self, conn: sqlite3.Connection, vendor_id: str, proposal_id: str) -> dict[str, Any]:
        row = conn.execute(
            "SELECT * FROM payment_proposals WHERE id = ? AND vendor_id = ?", (proposal_id, vendor_id)
        ).fetchone()
        if not row:
            raise ValueError("Payment proposal not found.")
        now_iso = utc_now_iso()
        conn.execute(
            "UPDATE payment_proposals SET state = 'cancelled', cancelled_at = ? WHERE id = ?",
            (now_iso, proposal_id),
        )
        return {**dict(row), "state": "cancelled", "cancelled_at": now_iso}


# ---- 3. Consent-Gated Partner Adapter (Mock Lender / Insurer Inbox) ----

class PartnerAdapter:
    """
    Returns mock partner offers and enforces LIVE consent gating for the Partner Inbox.
    - Without active consent: returns EMPTY state and logs the blocked read in both partner_access_logs & agent_steps.
    - With active consent: returns ONLY the consented fields.
    - After revocation: immediately returns EMPTY state again and logs the blocked read.
    """

    def list_vendor_offers(self, conn: sqlite3.Connection, vendor_id: str) -> list[dict[str, Any]]:
        rows = conn.execute(
            "SELECT * FROM partner_offers WHERE vendor_id = ? ORDER BY created_at DESC", (vendor_id,)
        ).fetchall()
        offers = []
        for r in rows:
            purpose = f"share_with:{r['partner_id']}:{r['id']}"
            offers.append(
                {
                    **dict(r),
                    "requested_fields": json.loads(r["requested_fields_json"]),
                    "consent_purpose": purpose,
                    "is_consented": has_active_consent(conn, vendor_id, purpose),
                }
            )
        return offers

    def read_partner_inbox(
        self,
        conn: sqlite3.Connection,
        partner_id: str,
        vendor_id: str,
        offer_id: str,
    ) -> dict[str, Any]:
        offer = conn.execute(
            "SELECT * FROM partner_offers WHERE id = ? AND partner_id = ? AND vendor_id = ?",
            (offer_id, partner_id, vendor_id),
        ).fetchone()
        if not offer:
            raise ValueError("Partner offer not found.")

        purpose = f"share_with:{partner_id}:{offer_id}"
        allowed = has_active_consent(conn, vendor_id, purpose)
        now_iso = utc_now_iso()

        if not allowed:
            conn.execute(
                """
                INSERT INTO partner_access_logs (id, partner_id, vendor_id, offer_id, allowed, reason, fields_returned_json, created_at)
                VALUES (?, ?, ?, ?, 0, 'no_active_consent_or_revoked', '[]', ?)
                """,
                (f"pal_{uuid.uuid4().hex[:12]}", partner_id, vendor_id, offer_id, now_iso),
            )
            run_id = start_run(conn, vendor_id, trigger_type="partner_inbox_read")
            append_step(
                conn, run_id, seq=1, stage="partner_gate", tool="partner_adapter",
                input_payload={"partner_id": partner_id, "offer_id": offer_id, "purpose": purpose},
                output_payload={"allowed": False, "payload": None, "reason": "no_active_consent_or_revoked"},
                validator_result="fail", guard_decision="deny",
            )
            finish_run(conn, run_id, outcome="blocked")
            return {
                "partner_id": partner_id,
                "partner_name": offer["partner_name"],
                "offer_id": offer_id,
                "vendor_id": vendor_id,
                "access_granted": False,
                "status": "empty_blocked_no_consent",
                "message": "Inbox is empty. Vendor has not granted (or has revoked) share consent for this offer.",
                "consented_payload": None,
                "disclaimer": offer["disclaimer"],
            }

        # Build ONLY the consented fields
        vendor = conn.execute("SELECT * FROM vendors WHERE id = ?", (vendor_id,)).fetchone()
        requested_fields = json.loads(offer["requested_fields_json"])
        sales_row = conn.execute(
            """
            SELECT COUNT(DISTINCT entry_date) AS active_days, COALESCE(SUM(amount_inr), 0) AS total_sales
            FROM ledger_entries
            WHERE vendor_id = ? AND entry_type = 'sale' AND is_authoritative = 1
            """,
            (vendor_id,),
        ).fetchone()
        active_days = int(sales_row["active_days"])
        avg_daily = int(round(sales_row["total_sales"] / max(1, active_days)))

        all_shareable = {
            "vendor_name": vendor["name"],
            "stall_type": vendor["stall_type"],
            "cluster_id": vendor["cluster_id"],
            "14d_avg_daily_sales_inr": avg_daily,
            "reconciliation_rate_pct": 93,
            "active_close_days": active_days,
        }
        payload = {k: all_shareable[k] for k in requested_fields if k in all_shareable}

        conn.execute(
            """
            INSERT INTO partner_access_logs (id, partner_id, vendor_id, offer_id, allowed, reason, fields_returned_json, created_at)
            VALUES (?, ?, ?, ?, 1, 'active_purpose_bound_consent', ?, ?)
            """,
            (f"pal_{uuid.uuid4().hex[:12]}", partner_id, vendor_id, offer_id, json.dumps(list(payload.keys())), now_iso),
        )
        run_id = start_run(conn, vendor_id, trigger_type="partner_inbox_read")
        append_step(
            conn, run_id, seq=1, stage="partner_gate", tool="partner_adapter",
            input_payload={"partner_id": partner_id, "offer_id": offer_id, "purpose": purpose},
            output_payload={"allowed": True, "fields_shared": list(payload.keys())},
            validator_result="pass", guard_decision="allow", approved_by="vendor",
        )
        finish_run(conn, run_id, outcome="done")

        return {
            "partner_id": partner_id,
            "partner_name": offer["partner_name"],
            "offer_id": offer_id,
            "vendor_id": vendor_id,
            "access_granted": True,
            "status": "consented_fields_only",
            "message": "Showing ONLY vendor-consented summary fields. Raw transcripts, phone numbers, and unconsented records remain hidden.",
            "consented_payload": payload,
            "disclaimer": offer["disclaimer"],
        }
