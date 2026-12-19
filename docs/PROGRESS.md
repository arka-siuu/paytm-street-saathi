# Progress Tracker — Paytm Street Saathi

## Done
- **Phase 0**: `docs/PLAN.md`, `docs/DECISIONS.md`, `docs/MVP_BLUEPRINT.md`, `.env.example`, `.gitignore`, git initialized.
- **Phase 1 (Foundation)**: SQLite schema, append-only `agent_steps` DB triggers, 4-persona 14-day seed + Ramesh mismatch, multilingual consent, server-side RBAC.
- **Phase 2 (Core Loop & Eval Suite)**: PII masker, budget guard, Pydantic extraction schema, Number Validator, Regulatory Wording Guardrail, Prompt Injection Detector, multi-provider LanguageAdapter, 50-case multilingual eval suite (100% local fallback accuracy, 6/6 injection detection, 0 unsupported numbers).
- **Phase 3 (Reconciliation, Gap Math & Paytm Adapters)**:
  - `backend/core/reconciliation.py`: Read-only settlement reconciliation keeping both figures on mismatch without overwriting.
  - `backend/core/math_engine.py`: Trailing-average restock estimate, cash-gap math, triggers (`restock_gap`, `due_reminder`, `cash_heavy_day`, `missed_close`, `sales_dip`), voice history SQL engine.
  - `backend/adapters/paytm.py`: Swappable `SettlementAdapter` (+ webhook simulator), `PaymentProposalAdapter` (idempotency, 10-min expiry, single-use, anomaly holds, simulated PIN handoff), `PartnerAdapter` (live consent-gated inbox + blocked read logging).
  - `backend/services/close_pipeline.py`: End-to-end voice close orchestrator + degraded AI-Off manual form.
  - All 14 backend unit tests passing.

## In Progress
- **Phase 4 (FastAPI Server + Vendor Screen + Operator Console)** and **Phase 5 (P1 UI surfaces: Payments, Partner Inbox, Roles, History by Voice)** + **Phase 7 (Scenario Lab)**.

## Blocked
- None.

## Known Issues
- None.
