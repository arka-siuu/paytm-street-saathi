# Paytm Street Saathi

**Team Bosonic String Theory** (Arko Mukherjee, Ayush Pandey) · Paytm Build for India AI Hackathon (Bengaluru, Dec 19–20, 2026)

A street food vendor speaks a 30-second daily closing note in code-mixed speech (Hindi, Kannada, Tamil, Telugu, or English). AI extracts the structured record and explains one next step; deterministic unit-tested code reconciles against read-only Paytm settlement data, computes tomorrow's cash gap, and enforces every guardrail.

[![ci](https://github.com/arka-siuu/paytm-street-saathi/actions/workflows/ci.yml/badge.svg)](https://github.com/arka-siuu/paytm-street-saathi/actions/workflows/ci.yml)

## How a close works (the agent)

Every evening close runs as one traced agent run. Each tool call is an append-only step you can inspect in **Operator Console → How it happened**:

| # | Step | Who does it |
|---|---|---|
| 1 | Consent check, audio deleted after use, names masked | code |
| 2 | Understand the voice note (amounts, dues, plans for new dishes) | AI (Gemini → fallbacks) |
| 3 | Match spoken Paytm amount against what Paytm actually settled | code |
| 4 | Cash check: counted vs expected cash, **one** follow-up question at most | code |
| 5 | Money check: cash + Paytm vs tomorrow's stock + dues | code |
| 6 | **Outcome check**: score yesterday's forecast against today's real sales | agent |
| 7 | **Forecast**: Monte Carlo on this stall's own days (2,000 simulations) for tomorrow's sales range, chance of being short, the week ahead, and the cost of any price hike it spots in recent purchases | agent |
| 8 | Next step in the vendor's language; every ₹ must match a computed number | AI + validator |
| 9 | Reminders (dues, missed closes, dish plans, and the agent's own risk or price-hike reminder) | rules + agent |
| 10 | Card order on the vendor's screen | trained model, rules as guard |

The forecast agent is scored on outcomes, not assumed right. Each forecast is stored, then checked against the next day's actual sales. **Models → Forecast agent** shows how often the 80% range held: 85.3% over 34 walk-forward days of demo history. The Survival Arena is the same idea at scale: a seeded Monte Carlo of 50 stalls over 30 days, with shocks.

Credit is never decided here. Partner offers are mock, consent-gated, and the partner decides. The agent's numbers are not shared without the vendor's consent.

## Opportunity agents (Operator Console → Agents)

Five deterministic agents run after every close and on a timer (`LIVE_AGENT_INTERVAL_S`, default 600 s). Each step is in the audit trace and in Observability (step timing and checker pass rates):

| Agent | Does |
|---|---|
| Planner | Decides which checks a stall needs. It skips stalls without ledger consent or with under 7 days of records. |
| Builder | Builds the evidence from the ledger and Paytm settlements: growth, steadiness, record days, Paytm share, margin, dues, UPI transaction counts, money owed to the vendor. |
| Scorer | Calculates the **Saathi cash-flow score** (0–100) from six fixed parts. It rises when a business grows steadily, keeps records and leaves a Paytm trail. It is not a bureau score and not a credit decision. |
| Recommender | Applies fixed rules to find good borrowers that a bureau-only check would miss, rising scores, customers to win back, insurance claim evidence, and money customers owe the vendor. |
| Checker | Passes a recommendation only if it has enough evidence, every number is traceable, it has no approval or guarantee wording, and it isn't a repeat. Credit and claim recommendations need the vendor's consent first, and the partner or insurer decides. |

Demo stories from the seeded history:
- **Farid:** rising business, score 81 → 90. Good borrower; ₹750 owed to him.
- **Selvi:** falling, score 72 → 64. 29% fewer Paytm customers, so a win-back cashback; claim evidence for her micro-cover.
- **Ramesh:** steady at about 85.
- **Lakshmi:** skipped until she consents.

## Models and fallbacks

Each close tries, in order:
1. Gemini 2.5 Flash, two tries;
2. Gemini 3.1 Flash-Lite (same key, separate quota);
3. OpenRouter;
4. optionally Amazon Bedrock (`BEDROCK_MODEL_ID`, paid from AWS credits);
5. finally, the offline parser and checked templates.

The demo never stops. Kannada, Tamil and Telugu next steps use checked templates; Hindi and English use AI wording.

## Observability and evals

**Operator Console → Observability** shows, per actual model and task:
- p50/p90/p95/p99/max latency and errors by kind;
- retries and fallbacks;
- guardrail pass rates;
- live vs offline close time;
- load tests;
- DeepEval and RAGAS scores.

Prometheus metrics are at `/metrics`; a Grafana dashboard is in `deploy/grafana`. See [docs/OBSERVABILITY.md](docs/OBSERVABILITY.md).

## CI/CD and deploy

- [`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs on every push and pull request to `dev` and `master`:
  - all tests;
  - the 50-case benchmark (0 failures required);
  - the offline demo script (every step must pass);
  - the typed frontend build;
  - a Docker build.

  On `master` the image is published to GHCR.
- AWS: `deploy/aws/up.sh` launches one small server with HTTPS, a $40 budget alarm and idle auto-stop. `deploy/aws/down.sh stop|destroy` turns it off. See [docs/DEPLOY_AWS.md](docs/DEPLOY_AWS.md).

## One-Command Setup
```powershell
# 1. Copy environment template and set GOOGLE_API_KEY (and optional SARVAM_API_KEY).
#    backend/config.py loads .env automatically; real environment variables take precedence.
Copy-Item .env.example .env        # bash: cp .env.example .env

# 2. Create a virtualenv and install backend dependencies
python -m venv .venv; .venv\Scripts\pip install -r requirements.txt   # bash: .venv/bin/pip install -r requirements.txt

# 3. Install frontend dependencies and build static bundle
cd frontend; npm install; npm run build; cd ..
```

## One-Command Seed Reset
```powershell
python -m backend.db.seed --reset
```
Restores all 4 blueprint personas (**Ramesh/Hindi**, **Lakshmi/Kannada**, **Selvi/Tamil**, **Farid/Telugu**) with 14 days of deterministic history each and Ramesh's deliberate **₹1,150 vs ₹1,200** Paytm settlement mismatch.

## One-Command Server Launch (Serves API + Mobile-First Web UI)
```powershell
python -m uvicorn backend.api.main:app --host 0.0.0.0 --port 8000
```
Open `http://localhost:8000` on a phone browser or demo laptop.

## One-Command Demo Script & Eval Verification
```powershell
# Run full 5-minute demo script end-to-end (live Gemini or offline fallback)
python -m scripts.demo_runner --mode live
python -m scripts.demo_runner --mode fallback

# Run 50-case multilingual evaluation benchmark
python -m backend.eval.runner --provider fallback_local
python -m backend.eval.runner --provider gemini

# Run all deterministic unit & API tests
python -m pytest tests/ -v
```

## Key Documentation
- [docs/MVP_BLUEPRINT.md](docs/MVP_BLUEPRINT.md) — Source-of-truth requirements & Definition of Done
- [docs/PLAN.md](docs/PLAN.md) — Architecture, modules, and build order
- [docs/DECISIONS.md](docs/DECISIONS.md) — Tech stack justification & flagged document conflicts
- [docs/CASE_STUDY.md](docs/CASE_STUDY.md) — Final-round case study with measured accuracy, cost, and facts-vs-assumptions table
- [docs/BACKUP_RECORDING_CHECKLIST.md](docs/BACKUP_RECORDING_CHECKLIST.md) — Stage resilience & rehearsal checklist
- [docs/TEST_CASES.md](docs/TEST_CASES.md) — Lines to try, with what each should show
- [docs/OBSERVABILITY.md](docs/OBSERVABILITY.md) — Telemetry, tail latency, DeepEval/RAGAS results, load tests
- [docs/PRODUCTION_PLAN.md](docs/PRODUCTION_PLAN.md) — Path to production
- [docs/DEPLOY_AWS.md](docs/DEPLOY_AWS.md) — Docker, HTTPS and AWS under $50
- [docs/CARRYOVER.md](docs/CARRYOVER.md) — Current state and open items
- [docs/Paytm_Street_Saathi_Video/](docs/Paytm_Street_Saathi_Video/) — 60-second explainer video, script, voiceover, compliance notes and render scripts

## On-device models (optional)

The Operator Console's **AI Insights** panel shows three models that run on the laptop CPU:

| Role | Model | Size |
|---|---|---|
| Speech-to-text (offline fallback) | Whisper base, int8 (74M params) | 142 MB |
| Text-to-speech (Hindi readback) | Piper `hi_IN-pratham-medium` (15.7M params) | 61 MB |
| Decision layer | `saathi-decision-mini-v1`, trained in this repo (0.86M params) | 3 MB, committed |

```bash
.venv/bin/pip install -r requirements-local-models.txt
mkdir -p models/tts
V=https://huggingface.co/rhasspy/piper-voices/resolve/main/hi/hi_IN/pratham/medium
curl -L -o models/tts/hi_IN-pratham-medium.onnx $V/hi_IN-pratham-medium.onnx
curl -L -o models/tts/hi_IN-pratham-medium.onnx.json $V/hi_IN-pratham-medium.onnx.json
.venv/bin/python -c "from faster_whisper import download_model; download_model('base', output_dir='models/stt/whisper-base')"
# Retrain the decision model (about 2 minutes on 4 CPU threads):
OMP_NUM_THREADS=4 .venv/bin/python -m backend.ml.train_decision
```

The **learning loop** toggle stores item and supplier words from each close (never amounts or names)
and passes them to Whisper as a hint; "Replay test" measures the effect on a held-out close.
