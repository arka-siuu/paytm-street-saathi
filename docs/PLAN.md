# Paytm Street Saathi — Implementation Plan

## 1. Plain-Language Architecture

Paytm Street Saathi is a **modular monolith** with a mobile-first web UI and a Python FastAPI backend backed by SQLite:

```
[Low-Cost Phone Browser / Demo Laptop]
  ├── Vendor Screen (big Record button, 4 ledger tiles, 1 next step + Voice Readback, AI-Off degraded form)
  ├── Operator Console ("AI Brain": trace, transcript, JSON+confidences, code-vs-AI split, AI-Off switch, cost meter)
  ├── Consent & Partner View (vendor consent list + revoke, mock partner inbox gated by live consent)
  ├── Role Switcher (Owner, Staff, Field Agent, Ops — server-enforced least privilege)
  └── Scenario Lab (offline pre-computed cohort/shock simulations, clearly labelled)
           │  HTTP / JSON / Audio Blob
           ▼
[FastAPI Backend (backend/)]
  ├── api/           REST endpoints with server-side Role & Vendor scoping
  ├── core/          Deterministic engine (math, reconciliation, cash-gap, triggers, number validator, PII masker, budget guard)
  ├── adapters/      Swappable Paytm & AI adapters (Settlement/Soundbox mock, PaymentProposal mock, Partner mock, LLM, STT/TTS)
  ├── services/      Orchestration (voice close pipeline, consent service, audit service, payment proposal service, history query)
  ├── db/            SQLite schema, WAL connection, append-only audit trail, seed data & reset
  └── eval/          40–60 labelled closes across languages + automated eval runner
```

### Core Invariant: AI Extracts & Explains, Code Computes & Decides
- **AI (Probabilistic)**: Transcribes code-mixed speech, extracts structured fields (with per-field confidence and `null` for missing values), drafts at most 1 follow-up question, and words the next-step explanation using **only** numbers handed to it.
- **Code (Deterministic & Unit-Tested)**: Masks PII before model calls, validates schema, checks reconciliation against read-only settlement records, computes trailing-average restock need and cash gap, evaluates triggers, enforces the **Number Validator** (rejects any explanation citing a number not in its input), enforces wording guardrails (bans "approved", "eligible", "guaranteed"), manages idempotency keys & 10-minute payment expiries, and enforces consent gating and RBAC.

## 2. Module List

| Module | Responsibility |
| --- | --- |
| `backend/db/database.py` | SQLite schema (`vendors`, `voice_closes`, `ledger_entries`, `counterparties`, `settlements`, `trigger_events`, `consents`, `agent_runs`, `agent_steps`, `payment_proposals`, `partner_offers`, `partner_access_logs`, `system_settings`) |
| `backend/db/seed.py` | Deterministic 14-day seed for Lakshmi (Kannada), Ramesh (Hindi, with ₹1,150 vs ₹1,200 mismatch), Selvi (Tamil, missed close), Farid (Telugu/English, cash-heavy); one-command `--reset` |
| `backend/core/pii.py` | PII masker/unmasker for names, phone numbers, and UPI VPAs before/after LLM calls |
| `backend/core/math_engine.py` | Deterministic totals, trailing average restock estimate, cash-gap calculation, trigger evaluation, history aggregation |
| `backend/core/reconciliation.py` | Read-only settlement matching, mismatch detection (never overwrites settlement), status tagging |
| `backend/core/validators.py` | Extraction schema validator, **Number-in-Explanation Validator** (target: 0 unsupported numbers), forbidden-wording guardrail ("approved", "eligible", "guaranteed"), prompt-injection sanitizer |
| `backend/core/rbac.py` | Server-side role scoping (`owner`, `staff`, `field_agent`, `ops`, `partner`) |
| `backend/core/budget.py` | Per-run and cumulative INR cost tracker with hard cap (₹10,000 hackathon limit) |
| `backend/adapters/language.py` | Multi-provider STT (Gemini Audio, Sarvam optional, Web Speech/Text fallback) + LLM (Gemini 2.5 Flash + labelled deterministic fallback + labelled cached replay) |
| `backend/adapters/paytm.py` | Swappable `SettlementAdapter` (with webhook simulator), `PaymentProposalAdapter` (fee preview, idempotency, 10-min expiry, anomaly holds, simulated PIN handoff), `PartnerAdapter` (consent-gated mock offers) |
| `backend/services/audit.py` | Append-only `agent_run` and `agent_step` writer & reader |
| `backend/services/consent.py` | Spoken consent scripts (hi/kn/ta/te/en), grant/revoke, immediate enforcement, audio-deletion logging |
| `backend/services/close_pipeline.py` | End-to-end voice close orchestrator (consent check -> STT -> immediate audio delete + log -> PII mask -> extract -> follow-up check -> reconcile -> gap math -> explain + validate -> audit) |
| `backend/eval/dataset.json` & `runner.py` | 50 labelled closes (Hindi, Kannada, Tamil, Telugu, English, noisy, code-mixed, mid-sentence corrections, Hindi number words, adversarial prompt injections) + metrics reporter |
| `frontend/` | Mobile-first React + Vite + Tailwind app (Vendor Screen, Operator Console, Consent & Partner Inbox, Role Switcher, Scenario Lab) |
| `scripts/demo_runner.py` | Automated 5-minute demo script runner with timing & fallback verification |

## 3. Build Order

1. **Phase 0**: `docs/PLAN.md`, `docs/DECISIONS.md`, `docs/PROGRESS.md`, `.env.example`, `.gitignore`, git init.
2. **Phase 1 (Foundation)**: SQLite schema, 4 personas + 14-day history + Ramesh mismatch seed, consent service + scripts, append-only audit skeleton, server-side RBAC, unit tests.
3. **Phase 2 (Core Loop & Eval)**: PII masker, extraction schema + Gemini/fallback adapter, single follow-up logic, ledger writer, 50-case multilingual eval dataset + eval runner, unit tests.
4. **Phase 3 (Reconciliation & Gap)**: Settlement/Soundbox adapter + webhook simulator, mismatch handling, trailing-average gap math, next-step explanation + Number Validator + wording guardrail, voice readback, unit tests.
5. **Phase 4 (Operator Console)**: Full FastAPI routes + React mobile-first Vendor Screen + Operator Console ("AI Brain" trace view, code-vs-AI badge split, AI-Off switch that visibly degrades Vendor Screen to empty manual form, cost-per-close meter).
6. **Phase 5 (P1)**: Supplier payment proposal (idempotency, 10-min expiry, anomaly holds, simulated PIN handoff), consent-gated partner inbox (empty -> consented fields -> empty on revoke + blocked read logged), role views, history by voice, unit tests.
7. **Phase 6 (Resilience & Rehearsal)**: Pre-recorded clip fallback through live pipeline, provider fallback / text mode, labelled cached replay, one-command reset, scripted 5-minute demo runner, backup recording checklist.
8. **Phase 7 (P2)**: Missed-close & sales-dip triggers, Scenario Lab (clearly labelled offline pre-computed cohort/shock simulations).
9. **Phase 8 (Case Study & Final Verification)**: `docs/CASE_STUDY.md` with measured eval accuracy & cost, facts-vs-assumptions table, item-by-item Definition of Done audit, 3x end-to-end demo script runs (including fallback path) with timings.

## 4. Definition of Done Checklist (from Blueprint)

- [ ] A stranger speaks a fresh close in their own words and gets a correct record.
- [ ] A deliberate mismatch is flagged without overwriting settlement data.
- [ ] No number in any explanation falls outside its inputs, verified over the evaluation set.
- [ ] The AI-off switch visibly breaks the product.
- [ ] A spoken prompt-injection attempt has no effect.
- [ ] Consent, deletion and revocation each appear in the audit trail.
- [ ] The partner inbox is empty without consent and empty again after revocation.
- [ ] The payment proposal expires, rejects reuse and never moves money.
- [ ] The full script runs in under five minutes, three times in a row, including once through the fallback path.
- [ ] The case study carries measured accuracy and cost, and every claim is marked fact or assumption.

## 5. Deferred: Self-Hosted Indic LLM (Hex-1) on a Free GPU

**Status:** not started. Live demo runs on OpenRouter/Gemini; this is a post-demo experiment.

**What Hex-1 is.** `budecosystem/hex-1` is a 4B text-only model (Qwen3-4B-Base fine-tune; Hindi, Kannada, Tamil, Telugu, Malayalam; Apache-2.0). It has **no audio input**, so it can only replace the *extraction* step (transcript → JSON). Speech-to-text stays on Gemini / Sarvam / Whisper. It has no hosted API (not on OpenRouter or HF serverless) and no published instruction-following or JSON results, and it was trained on native scripts while our transcripts are mostly romanised Hinglish. Treat quality as unknown until measured.

**Where to run it (no cost).**

| Option | GPU | Use it for | Notes |
|---|---|---|---|
| Modal (Starter plan) | T4 / L4 / A10 | **Serving** a real endpoint the app calls | ~$30/month free credits; scales to zero; ~30–60 s cold start, so warm it before a demo |
| Kaggle notebooks | 2× T4 or P100 | Benchmarking, LoRA fine-tuning | ~30 GPU h/week, 12 h session cap; not a stable server |
| Google Colab (free) | T4 | Quick experiments | Sessions get recycled; free tier is not meant for hosting web services |
| This laptop (RTX 3050, 4 GB) | local | Offline fallback | Needs 4-bit GGUF (~2.5 GB) via llama.cpp → Ollama; bf16 (~8 GB) does not fit |

**Integration plan.**
1. Serve Hex-1 with vLLM on Modal (OpenAI-compatible `/v1/chat/completions`, JSON-guided decoding).
2. Add a generic `openai_compat` backend in `backend/adapters/llm_backends.py` (`OPENAI_COMPAT_BASE_URL`, `OPENAI_COMPAT_MODEL`, `OPENAI_COMPAT_API_KEY`), reusing the OpenRouter request path. It inherits the number validator, wording guardrail, deterministic fallback and the Model Uptime panel.
3. Benchmark with `python -m backend.eval.runner --provider openai_compat` next to `openrouter`, plus `qwen3:4b` (instruction-tuned base family) as a control, to see whether the Indic fine-tune actually helps.
4. If extraction JSON is weak, LoRA fine-tune on Kaggle using the 50-case eval set plus synthetic closes (hold the eval set out).

**Acceptance.** Ship as a selectable backend only if it matches OpenRouter on the 50-case eval (cash, digital, purchases, dues all correct), p95 extraction latency stays under 3 s warm, and zero unsupported numbers reach the vendor. Otherwise keep it as an offline demo talking point only.
