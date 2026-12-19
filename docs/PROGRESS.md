# Progress Tracker — Paytm Street Saathi

## Done
- **Phase 0**: `docs/PLAN.md`, `docs/DECISIONS.md`, `docs/MVP_BLUEPRINT.md`, `.env.example`, `.gitignore`, git initialized.
- **Phase 1 (Foundation)**: SQLite schema, append-only `agent_steps` DB triggers, 4-persona 14-day seed + Ramesh mismatch, multilingual consent, server-side RBAC. (4/4 tests passing)
- **Phase 2 (Core Loop & Eval Suite)**:
  - PII masker (`backend/core/pii.py`), API budget guard (`backend/core/budget.py`), strict Pydantic `ExtractionRecord`, Number-in-Explanation Validator, Regulatory Wording Guardrail, Prompt Injection Detector (`backend/core/validators.py`).
  - Multi-provider `LanguageAdapter` (`backend/adapters/language.py`): Gemini 2.5 Flash LLM + multimodal STT, Sarvam optional STT, deterministic Indic fallback parser, labelled cached replay.
  - 50-case multilingual evaluation dataset (`hi`, `kn`, `ta`, `te`, `en`) + automated eval runner (`backend/eval/runner.py`). Local fallback eval: 100% per-field accuracy, 6/6 prompt injections detected, 0 unsupported numbers, 0 regulatory wording violations. (9/9 tests passing)

## In Progress
- **Phase 3 (Reconciliation & Gap)**: Mock Paytm Settlement/Soundbox adapter + webhook simulator, reconciliation engine (read-only settlement, flags mismatch without overwriting), deterministic trailing-average cash-gap math, triggers, full end-to-end voice close pipeline (`backend/services/close_pipeline.py`), unit tests.

## Blocked
- None.

## Known Issues
- None.
