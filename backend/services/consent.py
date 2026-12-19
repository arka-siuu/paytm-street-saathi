"""Purpose-bound spoken consent management (DPDP Act aligned) and audio deletion logging."""

from __future__ import annotations

import sqlite3
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any

from backend.services.audit import append_step, finish_run, start_run, utc_now_iso

CONSENT_SCRIPT_VERSION = "v1.1-dpdp-2026-native-script"

CONSENT_SCRIPTS: dict[str, str] = {
    "hi": (
        "नमस्ते! Paytm Street Saathi आपकी रोज़ की बिक्री, ख़र्च और उधार का हिसाब आपकी आवाज़ से लिखता है। "
        "लिखने के तुरंत बाद आपकी आवाज़ डिलीट कर दी जाती है। जब तक आप किसी ऑफ़र के लिए अलग से हाँ न कहें, "
        "आपका डेटा किसी लेंडर या पार्टनर के साथ शेयर नहीं होगा। क्या आप शुरू करने की अनुमति देते हैं?"
    ),
    "kn": (
        "ನಮಸ್ಕಾರ! Paytm Street Saathi ನಿಮ್ಮ ದಿನದ ಮಾರಾಟ, ಖರ್ಚು ಮತ್ತು ಬಾಕಿ ಲೆಕ್ಕವನ್ನು ನಿಮ್ಮ ಧ್ವನಿಯಿಂದ ಬರೆಯುತ್ತದೆ. "
        "ಬರೆದ ತಕ್ಷಣ ನಿಮ್ಮ ಧ್ವನಿ ಡಿಲೀಟ್ ಆಗುತ್ತದೆ. ಪ್ರತಿ ಆಫರ್‌ಗೆ ನೀವು ಪ್ರತ್ಯೇಕವಾಗಿ ಒಪ್ಪಿಗೆ ನೀಡದ ಹೊರತು "
        "ನಿಮ್ಮ ಡೇಟಾ ಯಾವುದೇ ಪಾರ್ಟ್ನರ್ ಜೊತೆ ಹಂಚಿಕೊಳ್ಳುವುದಿಲ್ಲ. ಶುರು ಮಾಡಲು ಒಪ್ಪಿಗೆ ನೀಡುತ್ತೀರಾ?"
    ),
    "ta": (
        "வணக்கம்! Paytm Street Saathi உங்கள் தினசரி விற்பனை, செலவு மற்றும் பாக்கி கணக்கை உங்கள் குரலில் இருந்து எழுதுகிறது. "
        "எழுதியவுடன் உங்கள் குரல் பதிவு நீக்கப்படும். ஒவ்வொரு ஆஃபருக்கும் நீங்கள் தனியாக சம்மதம் தராத வரை "
        "உங்கள் தகவல் எந்த பார்ட்னருடனும் பகிரப்படாது. தொடங்க சம்மதிக்கிறீர்களா?"
    ),
    "te": (
        "నమస్కారం! Paytm Street Saathi మీ రోజువారీ అమ్మకాలు, ఖర్చులు మరియు బాకీల లెక్కను మీ మాట ద్వారా రాస్తుంది. "
        "రాసిన వెంటనే మీ వాయిస్ డిలీట్ చేయబడుతుంది. ప్రతి ఆఫర్‌కు మీరు విడిగా ఒప్పుకోనంత వరకు "
        "మీ డేటా ఏ పార్ట్‌నర్‌తోనూ పంచుకోబడదు. ప్రారంభించడానికి మీరు అంగీకరిస్తారా?"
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
