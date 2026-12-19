# Progress Tracker — Paytm Street Saathi

## Done
- **Phase 0**: `docs/PLAN.md`, `docs/DECISIONS.md`, `docs/MVP_BLUEPRINT.md`, `.env.example`, `.gitignore`, git initialized.
- **Phase 1 (Foundation)**:
  - SQLite schema with WAL mode, foreign keys, and DB-level append-only triggers on `agent_steps`.
  - Deterministic seed (`backend/db/seed.py --reset`) for 4 personas (Ramesh/hi, Lakshmi/kn, Selvi/ta, Farid/te) with 14 days of history each + Ramesh's ₹1,150 vs ₹1,200 settlement mismatch.
  - Multilingual spoken consent service (`hi`, `kn`, `ta`, `te`, `en`), immediate revocation, and audit logging.
  - Server-side RBAC field scoping (`owner`, `staff`, `field_agent`, `ops`, `partner`).
  - Phase 1 unit tests passing (4/4).

## In Progress
- **Phase 2 (Core Loop & Eval Suite)**: PII masker, extraction schema, validators (Number Validator, forbidden wording, prompt injection guard), Gemini + deterministic fallback language adapter, single follow-up logic, ledger writer, 50-case multilingual eval dataset & runner.

## Blocked
- None.

## Known Issues
- None.
