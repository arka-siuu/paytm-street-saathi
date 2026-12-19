# Progress Tracker — Paytm Street Saathi

## Done
- **Phase 0**: `docs/PLAN.md`, `docs/DECISIONS.md`, `docs/MVP_BLUEPRINT.md`, `.env.example`, `.gitignore`.
- **Phase 1 (Foundation)**: SQLite schema, append-only `agent_steps` DB triggers, 4-persona 14-day seed + Ramesh ₹1,150 vs ₹1,200 mismatch, multilingual consent, server-side RBAC.
- **Phase 2 (Core Loop & Eval Suite)**: PII masker, budget guard, Pydantic extraction schema, Number Validator, Regulatory Wording Guardrail, Prompt Injection Detector, multi-provider LanguageAdapter, 50-case multilingual eval suite (100% fallback accuracy, 6/6 injection detection, 0 unsupported numbers, 0 regulatory wording violations).
- **Phase 3 (Reconciliation & Gap)**: Read-only settlement reconciliation, trailing-average gap math, triggers, Paytm adapters, end-to-end voice close pipeline.
- **Phase 4 (Operator Console & Vendor Screen)**: Full FastAPI REST API + mobile-first React/Vite/Tailwind SPA (0 TS errors, 62.5 kB gzipped), Operator Console trace viewer, AI-Off switch breaking the product into an empty manual form, cost-per-close meter.
- **Phase 5 (P1)**: Supplier payment proposal (idempotency, 10-min expiry, anomaly holds, simulated PIN handoff), consent-gated partner inbox (empty -> granted -> revoked empty + blocked read logs), server-enforced role views, history by voice.
- **Phase 6 (Resilience & Rehearsal)**: Pre-recorded demo clips through live pipeline, provider fallback & labelled cached replay, one-command reset, automated 5-minute `scripts/demo_runner.py`, `docs/BACKUP_RECORDING_CHECKLIST.md`, `README.md`.
- **Phase 7 (P2)**: Missed-close & sales-dip triggers, offline pre-computed Scenario Lab tab.
- **Phase 8 (Case Study & Final Verification)**: `docs/CASE_STUDY.md` complete with measured eval metrics and facts-vs-assumptions table; 16/16 unit & API tests passing; 3x end-to-end demo script runs completed in 0.38s / 0.43s / 0.37s.

## In Progress
- None — ready for final demo rehearsal!

## Blocked
- None (Note: `GOOGLE_API_KEY` in current machine env returned `API_KEY_INVALID`; paste a fresh key in `.env` before going on stage to run live Gemini 2.5 Flash extraction & multimodal audio STT).

## Known Issues
- None.
