"""Purpose-bound spoken consent management (DPDP Act aligned) and audio deletion logging."""

from __future__ import annotations

import sqlite3
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any

from backend.services.audit import append_step, finish_run, start_run, utc_now_iso

CONSENT_SCRIPT_VERSION = "v1.0-dpdp-2026"

CONSENT_SCRIPTS: dict[str, str] = {
    "hi": (
        "Namaste! Paytm Street Saathi aapki roz ki bikri, kharch aur udhaar ka hisaab "
        "aapki aawaz se likhne ke liye banaya gaya hai. Aawaz likhne ke turant baad delete "
        "kar di jayegi. Aapka data kisi bhi lender ya partner ke saath tab tak share nahi "
        "hoga jab tak aap us offer ke liye alag se haan na kahein. Kya aap shuru karne ki "
        "anumati dete hain?"
    ),
    "kn": (
        "Namaskara! Paytm Street Saathi nimma dinada marata, kharchu mattu baaki hisaab "
        "nimma dhvaniyinda bareyalu sahaya maduttade. Nimma dhvani baraha aada takshana "
        "delete aaguttade. Neevu pratyekavagi oppige needade yaava partner jote nimma data "
        "share aaguvudilla. Shuru madalu oppige needuttira?"
    ),
    "ta": (
        "Vanakkam! Paytm Street Saathi ungal dhinachari virpanai, selavu matrum baaki "
        "kanakkai ungal kuralil ezhudha udhavum. Kural ezhudhiyavudan udane neekkappadum. "
        "Neengal thaniyaga sammadham tharammal entha partner-ukkum ungal thagaval "
        "pagirappadadhu. Thodanga sammadhikkireergala?"
    ),
    "te": (
        "Namaskaram! Paytm Street Saathi mee roju ammakalu, kharchulu mariyu baakilu "
        "mee maata dwara raayadaniki sahayam chestundi. Mee voice text ayina ventane "
        "delete cheyabadutundi. Meeru pratyekanga oppukokunda ye partner tho data share "
        "cheyabadadu. Prarambhinchadaniki meeru sammathistunnara?"
    ),
    "en": (
        "Hello! Paytm Street Saathi records your daily sales, purchases, and dues from "
        "your voice. Your audio is deleted immediately after transcription. Nothing is "
        "shared with any partner unless you explicitly agree for that specific offer. "
        "Do you give consent to begin?"
    ),
}


def get_consent_script(language: str) -> dict[str, str]:
    lang = language if language in CONSENT_SCRIPTS else "en"
    return {
        "language": lang,
        "script_version": CONSENT_SCRIPT_VERSION,
        "script_text": CONSENT_SCRIPTS[lang],
    }


def grant_consent(
    conn: sqlite3.Connection,
    vendor_id: str,
    purpose: str,
    grantee: str,
    language: str,
    expires_in_days: int = 180,
) -> dict[str, Any]:
    now = datetime.now(timezone.utc)
    expires_at = (now + timedelta(days=expires_in_days)).isoformat()
    consent_id = f"cns_{uuid.uuid4().hex[:12]}"
    conn.execute(
        """
        INSERT INTO consents (id, vendor_id, purpose, grantee, language, script_version, granted_at, revoked_at, expires_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?)
        """,
        (consent_id, vendor_id, purpose, grantee, language, CONSENT_SCRIPT_VERSION, now.isoformat(), expires_at),
    )

    run_id = start_run(conn, vendor_id, trigger_type="consent_grant")
    append_step(
        conn,
        run_id,
        seq=1,
        stage="consent",
        tool="consent_grant",
        input_payload={"vendor_id": vendor_id, "purpose": purpose, "grantee": grantee, "language": language},
        output_payload={"consent_id": consent_id, "script_version": CONSENT_SCRIPT_VERSION, "status": "granted"},
        validator_result="pass",
        guard_decision="allow",
        approved_by="vendor",
    )
    finish_run(conn, run_id, outcome="done")

    return {
        "id": consent_id,
        "vendor_id": vendor_id,
        "purpose": purpose,
        "grantee": grantee,
        "language": language,
        "script_version": CONSENT_SCRIPT_VERSION,
        "granted_at": now.isoformat(),
        "revoked_at": None,
        "expires_at": expires_at,
    }


def has_active_consent(conn: sqlite3.Connection, vendor_id: str, purpose: str) -> bool:
    now_iso = utc_now_iso()
    row = conn.execute(
        """
        SELECT id FROM consents
        WHERE vendor_id = ? AND purpose = ? AND revoked_at IS NULL
          AND (expires_at IS NULL OR expires_at > ?)
        ORDER BY granted_at DESC LIMIT 1
        """,
        (vendor_id, purpose, now_iso),
    ).fetchone()
    return row is not None


def revoke_consent(conn: sqlite3.Connection, vendor_id: str, consent_id: str) -> dict[str, Any] | None:
    row = conn.execute(
        "SELECT * FROM consents WHERE id = ? AND vendor_id = ?",
        (consent_id, vendor_id),
    ).fetchone()
    if not row:
        return None
    revoked_at = utc_now_iso()
    conn.execute(
        "UPDATE consents SET revoked_at = ? WHERE id = ?",
        (revoked_at, consent_id),
    )

    run_id = start_run(conn, vendor_id, trigger_type="consent_revoke")
    append_step(
        conn,
        run_id,
        seq=1,
        stage="consent",
        tool="consent_revoke",
        input_payload={"vendor_id": vendor_id, "consent_id": consent_id, "purpose": row["purpose"]},
        output_payload={"consent_id": consent_id, "revoked_at": revoked_at, "status": "revoked"},
        validator_result="pass",
        guard_decision="allow",
        approved_by="vendor",
    )
    finish_run(conn, run_id, outcome="done")

    updated = dict(row)
    updated["revoked_at"] = revoked_at
    return updated


def list_consents(conn: sqlite3.Connection, vendor_id: str) -> list[dict[str, Any]]:
    rows = conn.execute(
        "SELECT * FROM consents WHERE vendor_id = ? ORDER BY granted_at DESC",
        (vendor_id,),
    ).fetchall()
    return [dict(r) for r in rows]
