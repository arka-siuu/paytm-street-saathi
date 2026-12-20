"""SQLite database connection and schema management (swappable to Postgres via adapter)."""

from __future__ import annotations

import sqlite3
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator

from backend.config import get_settings

SCHEMA_SQL = """
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS vendors (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    phone TEXT NOT NULL,
    stall_type TEXT NOT NULL,
    language TEXT NOT NULL,
    paytm_mid TEXT NOT NULL UNIQUE,
    cluster_id TEXT NOT NULL,
    segment TEXT NOT NULL,
    daily_cash_float_inr INTEGER NOT NULL DEFAULT 500,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS counterparties (
    id TEXT PRIMARY KEY,
    vendor_id TEXT NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('supplier', 'customer')),
    verified_vpa TEXT NOT NULL,
    typical_amount_inr INTEGER NOT NULL DEFAULT 500,
    typical_cycle_days INTEGER NOT NULL DEFAULT 3,
    is_verified INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS settlements (
    id TEXT PRIMARY KEY,
    vendor_id TEXT NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
    paytm_mid TEXT NOT NULL,
    settlement_date TEXT NOT NULL,
    amount_inr INTEGER NOT NULL,
    txn_count INTEGER NOT NULL,
    soundbox_event_id TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'paytm_settlement_mock',
    created_at TEXT NOT NULL,
    UNIQUE(paytm_mid, settlement_date)
);

CREATE TABLE IF NOT EXISTS voice_closes (
    id TEXT PRIMARY KEY,
    vendor_id TEXT NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
    close_date TEXT NOT NULL,
    idempotency_key TEXT NOT NULL UNIQUE,
    language TEXT NOT NULL,
    input_mode TEXT NOT NULL, -- 'audio' | 'clip_fallback' | 'web_speech' | 'text_fallback' | 'manual_ai_off'
    transcript TEXT NOT NULL,
    masked_transcript TEXT NOT NULL,
    extraction_json TEXT NOT NULL,
    confidences_json TEXT NOT NULL,
    followup_question TEXT,
    followup_answer TEXT,
    reconciliation_status TEXT NOT NULL CHECK (reconciliation_status IN ('reconciled', 'mismatch_flagged', 'no_settlement_data_yet', 'manual_entry')),
    reconciliation_json TEXT NOT NULL,
    gap_json TEXT NOT NULL,
    next_step_json TEXT NOT NULL,
    audio_deleted INTEGER NOT NULL DEFAULT 1,
    audio_deleted_at TEXT,
    provider_used TEXT NOT NULL,
    is_cached_replay INTEGER NOT NULL DEFAULT 0,
    cost_inr REAL NOT NULL DEFAULT 0.0,
    latency_ms INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ledger_entries (
    id TEXT PRIMARY KEY,
    vendor_id TEXT NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
    close_id TEXT REFERENCES voice_closes(id) ON DELETE SET NULL,
    entry_date TEXT NOT NULL,
    entry_type TEXT NOT NULL CHECK (entry_type IN ('sale', 'purchase', 'due')),
    mode TEXT, -- 'cash' | 'digital' | NULL
    item_or_counterparty TEXT NOT NULL,
    amount_inr INTEGER NOT NULL CHECK (amount_inr >= 0),
    direction TEXT, -- 'owe' | 'owed' | NULL
    source TEXT NOT NULL CHECK (source IN ('spoken', 'settlement', 'manual')),
    confidence REAL NOT NULL DEFAULT 1.0,
    is_authoritative INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS trigger_events (
    id TEXT PRIMARY KEY,
    vendor_id TEXT NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
    close_id TEXT REFERENCES voice_closes(id) ON DELETE SET NULL,
    rule_id TEXT NOT NULL,
    inputs_json TEXT NOT NULL,
    decision TEXT NOT NULL,
    message TEXT NOT NULL,
    fired_at TEXT NOT NULL,
    acted INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS consents (
    id TEXT PRIMARY KEY,
    vendor_id TEXT NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
    purpose TEXT NOT NULL, -- 'ledger' | 'share_with:<partner_id>:<offer_id>' | 'pooled_analytics'
    grantee TEXT NOT NULL,
    language TEXT NOT NULL,
    script_version TEXT NOT NULL,
    granted_at TEXT NOT NULL,
    revoked_at TEXT,
    expires_at TEXT
);

CREATE TABLE IF NOT EXISTS agent_runs (
    id TEXT PRIMARY KEY,
    vendor_id TEXT NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
    close_id TEXT REFERENCES voice_closes(id) ON DELETE SET NULL,
    trigger_type TEXT NOT NULL,
    started_at TEXT NOT NULL,
    ended_at TEXT,
    outcome TEXT NOT NULL, -- 'done' | 'asked' | 'failed' | 'blocked' | 'manual_fallback'
    total_cost_inr REAL NOT NULL DEFAULT 0.0
);

CREATE TABLE IF NOT EXISTS agent_steps (
    id TEXT PRIMARY KEY,
    run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
    seq INTEGER NOT NULL,
    stage TEXT NOT NULL,
    tool TEXT NOT NULL,
    input_hash TEXT NOT NULL,
    input_preview TEXT NOT NULL,
    output_json TEXT NOT NULL,
    model TEXT,
    prompt_version TEXT,
    tokens_in INTEGER NOT NULL DEFAULT 0,
    tokens_out INTEGER NOT NULL DEFAULT 0,
    cost_inr REAL NOT NULL DEFAULT 0.0,
    validator_result TEXT NOT NULL, -- 'pass' | 'fail' | 'n/a'
    guard_decision TEXT NOT NULL,   -- 'allow' | 'deny' | 'flag' | 'fallback'
    idempotency_key TEXT,
    approved_by TEXT,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS payment_proposals (
    id TEXT PRIMARY KEY,
    vendor_id TEXT NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
    counterparty_id TEXT REFERENCES counterparties(id),
    payee_name TEXT NOT NULL,
    verified_vpa TEXT NOT NULL,
    amount_inr INTEGER NOT NULL CHECK (amount_inr > 0),
    fee_inr REAL NOT NULL DEFAULT 0.0,
    fee_bearer TEXT NOT NULL DEFAULT 'receiving_merchant_if_applicable',
    idempotency_key TEXT NOT NULL UNIQUE,
    anomaly_flags_json TEXT NOT NULL DEFAULT '[]',
    state TEXT NOT NULL CHECK (state IN ('proposed', 'held_for_review', 'approved_pin_handoff', 'expired', 'cancelled')),
    is_simulated INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    approved_at TEXT,
    cancelled_at TEXT
);

CREATE TABLE IF NOT EXISTS partner_offers (
    id TEXT PRIMARY KEY,
    partner_id TEXT NOT NULL,
    partner_name TEXT NOT NULL,
    partner_kind TEXT NOT NULL CHECK (partner_kind IN ('lender', 'insurer')),
    vendor_id TEXT NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    summary TEXT NOT NULL,
    disclaimer TEXT NOT NULL,
    requested_fields_json TEXT NOT NULL,
    is_mock INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS partner_access_logs (
    id TEXT PRIMARY KEY,
    partner_id TEXT NOT NULL,
    vendor_id TEXT NOT NULL,
    offer_id TEXT NOT NULL,
    allowed INTEGER NOT NULL,
    reason TEXT NOT NULL,
    fields_returned_json TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS system_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

-- Append-only enforcement triggers on agent_steps so audit history cannot be mutated or deleted
CREATE TRIGGER IF NOT EXISTS prevent_agent_steps_update
BEFORE UPDATE ON agent_steps
BEGIN
    SELECT RAISE(ABORT, 'agent_steps is append-only');
END;

CREATE TRIGGER IF NOT EXISTS prevent_agent_steps_delete
BEFORE DELETE ON agent_steps
BEGIN
    SELECT RAISE(ABORT, 'agent_steps is append-only');
END;
"""


def init_db(db_path: Path | None = None) -> Path:
    path = db_path or get_settings().database_path
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(path))
    try:
        conn.executescript(SCHEMA_SQL)
        conn.commit()
    finally:
        conn.close()
    return path


@contextmanager
def get_conn(db_path: Path | None = None) -> Iterator[sqlite3.Connection]:
    path = db_path or get_settings().database_path
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(path), timeout=30)  # queue behind a busy writer instead of failing
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()
