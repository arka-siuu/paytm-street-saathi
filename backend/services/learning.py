"""Learning loop: every confirmed close teaches the on-device speech model the vendors' words.

When the loop is on, item and supplier words from each close (never amounts, never personal
names) are added to a vocabulary that is passed to local Whisper as a hint, and vendor
corrections (answers to follow-up questions) are logged. The Operator Console shows the
vocabulary growing, the correction rate by day, and a replay test that measures the effect.
"""

from __future__ import annotations

import json
import re
import sqlite3
from datetime import datetime, timezone
from typing import Any

LEARNING_SCHEMA = """
CREATE TABLE IF NOT EXISTS learning_vocab (
    term TEXT PRIMARY KEY,
    count INTEGER NOT NULL,
    first_seen TEXT NOT NULL,
    last_seen TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS learning_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ts TEXT NOT NULL,
    vendor_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    detail_json TEXT NOT NULL
);
"""

# Supplier words are learned only in role form ("doodh wale"), so a person's name is never stored.
_ROLE = re.compile(r"\b([a-z]+)\s*(?:wala|wale|waala|waale|vala|vale)\b")
_STOP = {"aur", "ka", "ki", "ke", "ko", "se", "the", "and", "of", "liya", "li", "name"}


def ensure_tables(conn: sqlite3.Connection) -> None:
    conn.executescript(LEARNING_SCHEMA)


def is_enabled(conn: sqlite3.Connection) -> bool:
    row = conn.execute("SELECT value FROM system_settings WHERE key = 'learning_loop'").fetchone()
    return bool(row) and row["value"] == "true"


def set_enabled(conn: sqlite3.Connection, enabled: bool) -> None:
    conn.execute(
        "INSERT OR REPLACE INTO system_settings (key, value, updated_at) VALUES ('learning_loop', ?, ?)",
        ("true" if enabled else "false", _now()),
    )


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def terms_from_extraction(extraction: dict[str, Any], transcript: str = "") -> list[str]:
    terms: list[str] = []
    for p in extraction.get("purchases") or []:
        for w in re.findall(r"[a-zA-Z]+", str(p.get("item", "")).lower()):
            if len(w) > 2 and w not in _STOP:
                terms.append(w)
    for d in extraction.get("dues") or []:
        for w in _ROLE.findall(str(d.get("counterparty", "")).lower()):
            if len(w) > 2 and w not in _STOP:
                terms.append(f"{w} wale")
    for w in _ROLE.findall(transcript.lower()):
        if len(w) > 2 and w not in _STOP:
            terms.append(f"{w} wale")
    return list(dict.fromkeys(terms))


def record_close(conn: sqlite3.Connection, vendor_id: str, extraction: dict[str, Any], followup_answer: str | None, stt_model: str | None, masked_transcript: str = "") -> None:
    if not is_enabled(conn):
        return
    ensure_tables(conn)
    now = _now()
    terms = terms_from_extraction(extraction, masked_transcript)
    for t in terms:
        conn.execute(
            """INSERT INTO learning_vocab (term, count, first_seen, last_seen) VALUES (?, 1, ?, ?)
               ON CONFLICT(term) DO UPDATE SET count = count + 1, last_seen = excluded.last_seen""",
            (t, now, now),
        )
    conn.execute(
        "INSERT INTO learning_events (ts, vendor_id, kind, detail_json) VALUES (?, ?, 'close_learned', ?)",
        (now, vendor_id, json.dumps({"terms": terms, "stt_model": stt_model})),
    )
    if followup_answer:
        conn.execute(
            "INSERT INTO learning_events (ts, vendor_id, kind, detail_json) VALUES (?, ?, 'vendor_correction', ?)",
            (now, vendor_id, json.dumps({"field": "followup_answer"})),
        )


def learned_terms(conn: sqlite3.Connection, limit: int = 28) -> list[str]:
    ensure_tables(conn)
    rows = conn.execute("SELECT term FROM learning_vocab ORDER BY count DESC, last_seen DESC LIMIT ?", (limit,)).fetchall()
    return [r["term"] for r in rows]


def stats(conn: sqlite3.Connection) -> dict[str, Any]:
    ensure_tables(conn)
    vocab = conn.execute("SELECT term, count FROM learning_vocab ORDER BY count DESC, last_seen DESC LIMIT 30").fetchall()
    kinds = {r["kind"]: r["c"] for r in conn.execute("SELECT kind, COUNT(*) AS c FROM learning_events GROUP BY kind")}
    days = conn.execute(
        """SELECT substr(ts, 1, 10) AS day,
                  SUM(kind = 'close_learned') AS closes,
                  SUM(kind = 'vendor_correction') AS corrections
           FROM learning_events GROUP BY day ORDER BY day DESC LIMIT 14"""
    ).fetchall()
    return {
        "enabled": is_enabled(conn),
        "closes_learned": kinds.get("close_learned", 0),
        "vendor_corrections": kinds.get("vendor_correction", 0),
        "vocab_size": conn.execute("SELECT COUNT(*) AS c FROM learning_vocab").fetchone()["c"],
        "top_terms": [{"term": r["term"], "count": r["count"]} for r in vocab],
        "by_day": [
            {"day": r["day"], "closes": r["closes"], "corrections": r["corrections"],
             "correction_rate_pct": round(100 * r["corrections"] / r["closes"], 1) if r["closes"] else None}
            for r in reversed(days)
        ],
    }
