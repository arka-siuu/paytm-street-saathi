"""
"Thinking of adding X" follow-ups (design doc A6, trigger "Intent follow-up").

A close that mentions a new dish is stored as an intent. If nothing changed in the vendor's ledger for 2+ days
(the item never shows up in a later close), the vendor gets one notification in their own language with pooled
nearby numbers for that item. Pooled numbers are shown only when they cover at least MIN_POOL businesses.
"""

from __future__ import annotations

import re
import sqlite3
import uuid
from datetime import date, datetime, timedelta, timezone
from typing import Any

MIN_POOL = 20  # design doc A8.5: anything covering fewer than 20 businesses is hidden
FOLLOWUP_AFTER_DAYS = 2

SCHEMA = """
CREATE TABLE IF NOT EXISTS vendor_intents (
    id TEXT PRIMARY KEY,
    vendor_id TEXT NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
    item_key TEXT NOT NULL,
    item_said TEXT NOT NULL,
    quote TEXT NOT NULL,
    language TEXT NOT NULL,
    said_on TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open', -- open | dismissed | started
    close_id TEXT
);
CREATE TABLE IF NOT EXISTS zone_item_stats (
    cluster_id TEXT NOT NULL,
    item_key TEXT NOT NULL,
    businesses INTEGER NOT NULL,
    stalls_selling INTEGER NOT NULL,
    avg_sales_per_day_inr INTEGER NOT NULL,
    best_hours TEXT NOT NULL,
    start_cost_inr INTEGER NOT NULL,
    typical_margin_pct INTEGER,
    source TEXT NOT NULL, -- 'sample' in the demo; 'pooled_ledger' in production
    PRIMARY KEY (cluster_id, item_key)
);
"""

# Spoken variants -> one key. Latin, Devanagari, Kannada, Tamil and Telugu spellings.
ITEM_ALIASES: dict[str, list[str]] = {
    "chhole_kulche": ["chhole kulche", "chole kulche", "chhole kulcha", "chole kulcha", "kulche", "kulcha", "छोले कुलचे", "कुलचे"],
    "bajji": ["bajji", "bhajji", "ಬಜ್ಜಿ", "பஜ்ஜி", "బజ్జీ", "pakoda", "pakora", "पकौड़े"],
    "momos": ["momos", "momo", "मोमोज़", "मोमो"],
    "manchurian": ["manchurian", "मंचूरियन"],
    "egg_rice": ["egg rice", "ಎಗ್ ರೈಸ್"],
    "chowmein": ["chowmein", "chow mein", "noodles", "चाउमीन"],
    "pani_puri": ["pani puri", "golgappe", "panipuri", "पानी पूरी", "गोलगप्पे"],
    "sandwich": ["sandwich", "सैंडविच"],
    "dosa": ["dosa", "ದೋಸೆ", "தோசை", "దోస"],
}


def ensure_tables(conn: sqlite3.Connection) -> None:
    conn.executescript(SCHEMA)
    cols = {r["name"] for r in conn.execute("PRAGMA table_info(zone_item_stats)")}
    if "typical_margin_pct" not in cols:
        conn.execute("ALTER TABLE zone_item_stats ADD COLUMN typical_margin_pct INTEGER")


def vendor_margin_pct(conn: sqlite3.Connection, vendor_id: str, ref: date, days: int = 7) -> int | None:
    """The vendor's own margin over the last week, from the ledger: (earned - spent) / earned."""
    since = (ref - timedelta(days=days - 1)).isoformat()
    r = conn.execute(
        """SELECT SUM(CASE WHEN entry_type='sale' AND is_authoritative=1 THEN amount_inr ELSE 0 END) earned,
                  SUM(CASE WHEN entry_type='purchase' THEN amount_inr ELSE 0 END) spent
           FROM ledger_entries WHERE vendor_id = ? AND entry_date >= ?""",
        (vendor_id, since),
    ).fetchone()
    if not r or not r["earned"]:
        return None
    return round(100 * (r["earned"] - (r["spent"] or 0)) / r["earned"])


def item_key(item: str) -> str:
    low = item.lower().strip()
    for key, names in ITEM_ALIASES.items():
        if any(n.lower() in low for n in names):
            return key
    return re.sub(r"\s+", "_", low)[:40] or "item"


def _quote_for(masked_transcript: str, item: str) -> str:
    for part in re.split(r"[,;।.!?]+", masked_transcript):
        if item and item.lower() in part.lower():
            return part.strip()[:120]
    return item


def record_intent(
    conn: sqlite3.Connection, vendor_id: str, item: str, masked_transcript: str, language: str,
    said_on: str, close_id: str | None = None,
) -> str | None:
    """Store a new intent unless the same item is already open for this vendor."""
    ensure_tables(conn)
    key = item_key(item)
    if conn.execute(
        "SELECT 1 FROM vendor_intents WHERE vendor_id = ? AND item_key = ? AND status = 'open'", (vendor_id, key)
    ).fetchone():
        return None
    iid = f"int_{uuid.uuid4().hex[:10]}"
    conn.execute(
        "INSERT INTO vendor_intents (id, vendor_id, item_key, item_said, quote, language, said_on, status, close_id)"
        " VALUES (?, ?, ?, ?, ?, ?, ?, 'open', ?)",
        (iid, vendor_id, key, item, _quote_for(masked_transcript, item), language, said_on, close_id),
    )
    return iid


def _seen_in_ledger_since(conn: sqlite3.Connection, vendor_id: str, key: str, since: str) -> bool:
    names = ITEM_ALIASES.get(key, [key.replace("_", " ")])
    rows = conn.execute(
        "SELECT item_or_counterparty FROM ledger_entries WHERE vendor_id = ? AND entry_date > ? AND source = 'spoken'",
        (vendor_id, since),
    ).fetchall()
    return any(n.lower() in (r["item_or_counterparty"] or "").lower() for r in rows for n in names)


def zone_stats(conn: sqlite3.Connection, cluster_id: str, key: str) -> dict[str, Any] | None:
    row = conn.execute(
        "SELECT * FROM zone_item_stats WHERE cluster_id = ? AND item_key = ?", (cluster_id, key)
    ).fetchone()
    if not row or row["businesses"] < MIN_POOL:
        return None
    return {k: row[k] for k in row.keys() if k not in ("cluster_id", "item_key")}


def due_followups(conn: sqlite3.Connection, vendor_id: str, ref: date | None = None) -> list[dict[str, Any]]:
    """Open intents at least FOLLOWUP_AFTER_DAYS old where the ledger shows nothing changed."""
    ensure_tables(conn)
    ref = ref or date.today()
    vendor = conn.execute("SELECT cluster_id FROM vendors WHERE id = ?", (vendor_id,)).fetchone()
    out = []
    for r in conn.execute(
        "SELECT * FROM vendor_intents WHERE vendor_id = ? AND status = 'open' ORDER BY said_on", (vendor_id,)
    ).fetchall():
        age = (ref - date.fromisoformat(r["said_on"])).days
        if age < FOLLOWUP_AFTER_DAYS:
            continue
        if _seen_in_ledger_since(conn, vendor_id, r["item_key"], r["said_on"]):
            conn.execute("UPDATE vendor_intents SET status = 'started' WHERE id = ?", (r["id"],))
            continue
        out.append(
            {
                "id": r["id"],
                "kind": "intent_followup",
                "item": r["item_said"],
                "item_key": r["item_key"],
                "quote": r["quote"],
                "said_on": r["said_on"],
                "days_ago": age,
                "zone": zone_stats(conn, vendor["cluster_id"], r["item_key"]) if vendor else None,
                "your_margin_pct": vendor_margin_pct(conn, vendor_id, ref),
            }
        )
    return out


def open_intents(conn: sqlite3.Connection, vendor_id: str) -> list[dict[str, Any]]:
    ensure_tables(conn)
    return [dict(r) for r in conn.execute(
        "SELECT * FROM vendor_intents WHERE vendor_id = ? AND status = 'open' ORDER BY said_on DESC", (vendor_id,)
    ).fetchall()]


def set_status(conn: sqlite3.Connection, vendor_id: str, intent_id: str, status: str) -> bool:
    ensure_tables(conn)
    cur = conn.execute(
        "UPDATE vendor_intents SET status = ? WHERE id = ? AND vendor_id = ?", (status, intent_id, vendor_id)
    )
    return cur.rowcount > 0


def age_for_demo(conn: sqlite3.Connection, vendor_id: str, days: int) -> int:
    """Demo control: pretend open intents were said `days` earlier, so the follow-up can be shown live."""
    ensure_tables(conn)
    rows = conn.execute("SELECT id, said_on FROM vendor_intents WHERE vendor_id = ? AND status = 'open'", (vendor_id,)).fetchall()
    for r in rows:
        new = (date.fromisoformat(r["said_on"]) - timedelta(days=days)).isoformat()
        conn.execute("UPDATE vendor_intents SET said_on = ? WHERE id = ?", (new, r["id"]))
    return len(rows)


# Sample pooled numbers for the demo, labelled source='sample' and shown as "sample data" on screen.
SAMPLE_ZONE_STATS = [
    # cluster, item, businesses pooled, stalls selling it, avg sales/day, best hours, start cost, typical margin %
    ("blr_koramangala_01", "chhole_kulche", 214, 18, 620, "8–11 am", 1500, 48),
    ("blr_koramangala_01", "momos", 214, 27, 540, "5–9 pm", 2200, 52),
    ("blr_koramangala_01", "manchurian", 214, 22, 480, "6–10 pm", 900, 45),
    ("blr_hsr_02", "bajji", 286, 31, 460, "4–7 pm", 800, 55),
    ("blr_hsr_02", "chhole_kulche", 286, 9, 580, "8–11 am", 1500, 47),
    ("blr_btm_04", "egg_rice", 159, 24, 510, "7–11 pm", 1200, 42),
    ("blr_btm_04", "chhole_kulche", 159, 6, 540, "8–11 am", 1500, 46),
    ("blr_indiranagar_03", "dosa", 341, 40, 700, "7–10 am", 2500, 50),
    ("blr_indiranagar_03", "chhole_kulche", 341, 12, 650, "8–11 am", 1500, 49),
]


def seed_demo(conn: sqlite3.Connection, ref: date) -> None:
    ensure_tables(conn)
    conn.execute("DELETE FROM zone_item_stats")
    conn.executemany(
        "INSERT INTO zone_item_stats (cluster_id, item_key, businesses, stalls_selling, avg_sales_per_day_inr, best_hours,"
        " start_cost_inr, typical_margin_pct, source) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'sample')",
        SAMPLE_ZONE_STATS,
    )
    conn.execute("DELETE FROM vendor_intents")
    # Design doc screen 5: Lakshmi said she might add evening bajji three days ago.
    conn.execute(
        "INSERT INTO vendor_intents (id, vendor_id, item_key, item_said, quote, language, said_on, status, close_id)"
        " VALUES ('int_lakshmi_bajji', 'vendor_lakshmi', 'bajji', 'ಸಂಜೆ ಬಜ್ಜಿ', 'ಸಂಜೆ ಬಜ್ಜಿ ಕೂಡ ಮಾಡ್ತೀನಿ', 'kn', ?, 'open', NULL)",
        ((ref - timedelta(days=3)).isoformat(),),
    )


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()
