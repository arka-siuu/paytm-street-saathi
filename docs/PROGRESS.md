# Progress Tracker — Paytm Street Saathi

## Done
- **Phases 0–8 (Core MVP P0 + P1 + P2 + Case Study)**: Complete, 16/16 baseline tests passing.
- **Wow Layer Item 1 (Merchant Survival Arena)**:
  - Seeded, deterministic 50-stall × 30-day agent-based simulation (`backend/core/survival_sim.py`) running in ~67ms (far under 5s budget) with instant pre-recorded Sample Run fallback (`GET /api/arena/sample`).
  - Interactive side-by-side Bengaluru street-grid SVG maps (`frontend/src/components/SurvivalArena.tsx`), 5 live shock buttons with visual map overlays, 30-day playback clock + replay scrubber, animated p10–p90 cash-curve fan chart + Danger Line, click-to-inspect stall decision scores, and hard disclaimer ("Simulation, not a prediction. Not a credit assessment.").
- **Wow Layer Item 2 (Typed Decision Layer)**:
  - `DecisionAdapter` (`backend/adapters/decision.py`) with fast deterministic default policy (swappable to external model via config; never calls external API by default), logged to append-only `agent_steps`.
  - Dynamic Vendor Dashboard card reordering + highlighting + Cash-Gap Coverage Meter + `"Why is this card first?"` drawer + `"Test My Plan"` CTA.
  - Operator Console `"Decision Brain"` panel with live score bar chart, inputs, latency, and source label.
- **Wow Layer Items 3 & 4 (Demo Beat, Guided Tour, Polish)**:
  - In-app keyboard-driven `GuidedTour.tsx` covering all 6 beats of the 5-minute demo.
  - Live CSS voice waveform bars on Record button, status chips (AI mode, Reconciliation, Policy source), mobile-first 375px-checked layout.
  - Added 60-second Arena + Decision Brain beat to `scripts/demo_runner.py`.
- **Wow Layer Item 5 (Honesty, Tests, Verification)**:
  - Added `tests/test_phase5_decision_and_arena.py` (19/19 total tests passing).
  - Updated `docs/CASE_STUDY.md` with explicit deterministic vs simulated vs not-claimed boundaries.

## In Progress
- Running final 3x live + 1x sample demo runs, committing Item 5, creating public GitHub repo via `gh`, and pushing.

## Blocked
- None.

## Known Issues
- Local `GOOGLE_API_KEY` env var is invalid/expired; automatic fallback keeps all runs green. Teammate with valid `GOOGLE_API_KEY` can clone the public GitHub repo and immediately test live Gemini 2.5 Flash extraction & multimodal audio STT.
