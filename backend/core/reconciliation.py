"""Deterministic reconciliation against read-only Paytm settlement & Soundbox records."""

from __future__ import annotations

from typing import Any


def reconcile_digital_sales(
    claimed_digital_inr: int | None,
    settlement_record: dict[str, Any] | None,
    language: str = "hi",
) -> dict[str, Any]:
    """
    NON-NEGOTIABLE #8:
    Settlement data is read-only and authoritative.
    On a mismatch, keep BOTH figures, show settlement as authoritative, flag it, and ask vendor to confirm.
    Never silently overwrite.
    """
    lang = language if language in {"hi", "kn", "ta", "te", "en"} else "en"

    if settlement_record is None:
        return {
            "status": "no_settlement_data_yet",
            "authoritative_digital_inr": claimed_digital_inr or 0,
            "settlement_digital_inr": None,
            "claimed_digital_inr": claimed_digital_inr,
            "difference_inr": 0,
            "soundbox_event_id": None,
            "txn_count": 0,
            "needs_vendor_confirmation": False,
            "flag_message": {
                "hi": "Aaj ka Paytm settlement abhi aaya nahi hai; aapka bataya hua figure record kiya gaya hai.",
                "kn": "Ivattina Paytm settlement innu bandilla; neevu helida figure record maadide.",
                "ta": "Indraiya Paytm settlement innum varavillai; neengal sonna thogai pathivu seiyappattadhu.",
                "te": "Eeroju Paytm settlement inka raledu; meeru cheppina figure record cheyabadindi.",
                "en": "Today's Paytm settlement has not arrived yet; your spoken figure is recorded provisionally.",
            }[lang],
        }

    settled = int(settlement_record["amount_inr"])
    txn_count = int(settlement_record["txn_count"])
    sbx_id = str(settlement_record["soundbox_event_id"])

    if claimed_digital_inr is None or claimed_digital_inr == settled:
        return {
            "status": "reconciled",
            "authoritative_digital_inr": settled,
            "settlement_digital_inr": settled,
            "claimed_digital_inr": claimed_digital_inr,
            "difference_inr": 0,
            "soundbox_event_id": sbx_id,
            "txn_count": txn_count,
            "needs_vendor_confirmation": False,
            "flag_message": {
                "hi": f"Paytm settlement (Rs {settled}, {txn_count} txns) se poori tarah match ho gaya.",
                "kn": f"Paytm settlement (Rs {settled}, {txn_count} txns) jote sariyagi match aagide.",
                "ta": f"Paytm settlement (Rs {settled}, {txn_count} txns) udan sariyaga porundhiyadhu.",
                "te": f"Paytm settlement (Rs {settled}, {txn_count} txns) tho sarigga match ayindi.",
                "en": f"Reconciled cleanly with Paytm settlement (Rs {settled} across {txn_count} txns).",
            }[lang],
        }

    diff = claimed_digital_inr - settled
    return {
        "status": "mismatch_flagged",
        "authoritative_digital_inr": settled,
        "settlement_digital_inr": settled,
        "claimed_digital_inr": claimed_digital_inr,
        "difference_inr": diff,
        "soundbox_event_id": sbx_id,
        "txn_count": txn_count,
        "needs_vendor_confirmation": True,
        "flag_message": {
            "hi": f"Fark mila: aapne Rs {claimed_digital_inr} Paytm bataya, lekin Paytm settlement Rs {settled} ({txn_count} txns) hai. Settlement Rs {settled} rakha gaya hai — kripya confirm karein.",
            "kn": f"Vyatyasa kandubandide: neevu Rs {claimed_digital_inr} Paytm heliddiri, aadare settlement Rs {settled} ({txn_count} txns) ide. Settlement Rs {settled} ittiddeve — confirm maadi.",
            "ta": f"Verupadu: neengal Rs {claimed_digital_inr} Paytm sonneergal, aanal settlement Rs {settled} ({txn_count} txns) ulladhu. Settlement Rs {settled} vaikkappattadhu — urudhi seiyavum.",
            "te": f"Theda kanipinchindi: meeru Rs {claimed_digital_inr} Paytm chepparu, kaani settlement Rs {settled} ({txn_count} txns) undi. Settlement Rs {settled} unchabadindi — confirm cheyandi.",
            "en": f"Mismatch flagged: you spoke Rs {claimed_digital_inr} on Paytm, but settlement shows Rs {settled} ({txn_count} txns). Keeping authoritative settlement Rs {settled} — please confirm.",
        }[lang],
    }
