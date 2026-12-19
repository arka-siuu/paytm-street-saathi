# Architecture & Tech Stack Decisions

## Stack Choice (10-Line Justification)
1. **Backend: Python 3.11 + FastAPI + Pydantic v2** — Fast, typed, async-ready, and already installed with zero setup friction; ideal for AI orchestration and deterministic financial logic in one modular monolith.
2. **Database: SQLite (WAL mode) behind a repository layer** — Zero Docker/daemon setup, single-file instant seed reset, full ACID transactions, and trivially swappable to Postgres by changing one connection adapter.
3. **Frontend: React + Vite + TypeScript + Tailwind CSS** — Lightweight, mobile-first SPA that loads fast on low-cost Android phone browsers in sunlight, while hosting the Vendor Screen, Operator Console, Consent/Partner View, Role Switcher, and Scenario Lab in one deployable bundle.
4. **LLM Adapter: Google Gemini (`gemini-2.5-flash`) via REST (`httpx`) + deterministic fallback** — Already authenticated via `GOOGLE_API_KEY`, supports strict JSON schema output, native Indic code-mixed understanding, and ultra-low per-close cost (< ₹0.10/close).
5. **Speech-to-Text (STT) Adapter: Multi-provider** — Primary: Gemini multimodal audio transcription (handles Hindi/Kannada/Tamil/Telugu/English code-mixing natively, deletes temp audio immediately); Secondary: Browser Web Speech API + optional Sarvam AI (`SARVAM_API_KEY`); Fallback: Pre-recorded clip replay & manual text mode.
6. **Text-to-Speech (TTS) Adapter: Browser Web SpeechSynthesis (`hi-IN`, `kn-IN`, `ta-IN`, `te-IN`, `en-IN`) + optional Sarvam TTS** — Instant, offline-capable voice readback on Android Chrome with zero API cost.
7. **Deterministic Math & Validation Engine: Pure Python modules + `pytest`** — Zero LLM involvement in sums, reconciliation, gap math, trigger rules, idempotency, expiry, or number-in-explanation verification.
8. **Paytm Integration Boundary: Explicit Adapter Interfaces** — `SettlementAdapter`, `PaymentProposalAdapter`, `PartnerAdapter`, and `LanguageAdapter` isolate all mocks so swapping to real Paytm APIs is a config change.
9. **Security & Audit: Append-only SQLite `agent_run` / `agent_step` tables + PII Tokenizer** — Names, phone numbers, and VPAs are masked before any model call and restored only for display.
10. **Resilience: Budget Cap, Cached Replay, One-Command Reset** — Hard per-run and cumulative INR budget cap (₹10,000 hackathon guard), labelled cached replay on timeout, and one-command seed reset.

## Flagged Document Conflicts (Blueprint Wins)
Per instructions, where `Street_Saathi_Product_Design.md` or the one-pager conflicts with `Paytm Street Saathi Final MVP Blueprint.md`, the **Blueprint wins**:
1. **Headline Hindi Persona**: `Street_Saathi_Product_Design.md` names him **Ravi** (dosa cart). Blueprint names him **Ramesh** (chaat stall, ₹1,800 cash, ₹1,200 digital vs ₹1,150 settlement, ₹900 oil+onion, ₹400 gas due). **Using Ramesh (Blueprint).**
2. **Audio Deletion Timing**: `Street_Saathi_Product_Design.md` says audio is kept for "days, then deleted". Blueprint says audio is **deleted immediately after transcription** and the deletion is logged. **Using immediate deletion after transcription (Blueprint).**
3. **Infrastructure Footprint**: `Street_Saathi_Product_Design.md` recommends Docker Compose + Postgres + Valkey + MinIO + Next.js. Blueprint is implementation-neutral and prioritizes shipping a rock-solid live P0+P1 prototype in hours. **Using FastAPI + SQLite + Vite React SPA** with clean adapters for Postgres/S3/Paytm swap.
