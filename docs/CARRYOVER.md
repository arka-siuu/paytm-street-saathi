# Carryover: where Street Saathi stands (20 Dec 2026)

Read this first when picking the work back up. It lists what works today, how to run it, how to demo it, what is still open, and where everything lives.

## 1. Branches and repo

- GitHub: `arka-siuu/paytm-street-saathi`. All of this work is on **`dev`**; `master` is Arko's original base.
- If HTTPS push asks for credentials, push over SSH: `git push git@github.com:arka-siuu/paytm-street-saathi.git dev:dev`.
- Commit style: one sentence, no co-author line.
- Keys live only in `.env`, which git ignores (`GOOGLE_API_KEY`, `OPENROUTER_API_KEY`, optional `SARVAM_API_KEY`). Never put them in `.env.example` or in a commit.

## Live deployment (20 Dec 2026)

- **Link:** https://d3b2iounuh0ub1.cloudfront.net
  - AWS CloudFront with Amazon's HTTPS certificate, so it opens on the office Wi-Fi.
  - The old `sslip.io` link was blocked there by "firewall policy 26".
- **Server:**
  - One `t4g.small` in Mumbai (`i-0343ed45c93225c11`), fixed Elastic IP 52.66.71.44, Docker and Caddy.
  - Only CloudFront can reach it on port 80; direct IP access is closed.
- **Cost guards:**
  - `street-saathi-total-cap`: $50 cap with email alerts.
  - An automatic **server stop at $45** (AWS Budgets action, role `street-saathi-budget-stop`).
  - **Idle auto-stop** after 3 hours of near-zero CPU.
- **Running cost:** about $18/month while running; CloudFront stays in its free tier.
- **Commands:**
  - `deploy/aws/down.sh stop` keeps the same link.
  - `deploy/aws/up.sh` restarts and redeploys the committed code.
  - `deploy/aws/down.sh destroy` removes everything, including CloudFront and the Elastic IP.
- **If SSH is blocked on a network,** `up.sh` tunnels through an EC2 Instance Connect Endpoint automatically.

## CI/CD

`.github/workflows/ci.yml` runs on every push and pull request to `dev` and `master`:
- pytest (43 tests, including the probabilistic arena checks);
- the 50-case offline benchmark, which must have 0 failures;
- the offline demo script, where every beat must pass;
- the typed frontend build;
- a Docker build.

On `master`, the tested image is pushed to `ghcr.io/arka-siuu/paytm-street-saathi`. Deploying to AWS stays manual: `deploy/aws/up.sh`.

## 2. Run it

```bash
cp .env.example .env            # then add the keys
python -m venv .venv && .venv/bin/pip install -r requirements.txt
cd frontend && npm install && npm run build && cd ..
.venv/bin/python -m backend.db.seed --reset
.venv/bin/uvicorn backend.api.main:app --host 0.0.0.0 --port 8000
```

Open `http://localhost:8000`. The phone browser needs HTTPS for the microphone. Over plain HTTP the phone can still use the typed and demo-clip closes.

Checks before any push. All of these passed on 20 Dec:

```bash
.venv/bin/python -m pytest -q                 # 36 passed
.venv/bin/python -m backend.eval.runner       # 0 failures
cd frontend && npx tsc --noEmit && npm run build
```

## 3. What works (tested live on 20 Dec)

| Area | What it does | Where |
|---|---|---|
| Voice close | Vendor speaks the day; Gemini 2.5 Flash turns it into a record; the audio is deleted after use | `backend/services/close_pipeline.py` |
| Money check | Money on hand = cash counted (or expected) + Paytm received. Short = tomorrow's stock + dues − money on hand. All of it is code, not AI | `backend/core/math_engine.py` |
| Cash check | If the counted cash doesn't match the expected cash, it asks one question ("₹200 कहाँ गए?") and re-checks. Only one follow-up is ever asked | `close_pipeline.py` step 8b |
| Missed cash figure | If the vendor answers the follow-up ("1800 cash mein aaya", "atharah sau") and the model still has no cash number, code reads it from the answer | `close_pipeline.py` |
| Next step | One short instruction in the vendor's script. Every number in it is checked against the computed numbers | `backend/adapters/language.py` |
| Voice reply | Gemini TTS natural voice, cached on disk; browser voice as fallback | `backend/adapters/llm_backends.py`, `frontend/src/speech.ts` |
| Dish reminders | Vendor says "chhole kulche bhi shuru karne ka soch raha hoon". After 2–3 days with no sign of it in the ledger, the bell shows zone numbers: stalls nearby, average sales, best hours, start cost, and **their own 7-day margin vs the typical margin for that dish** | `backend/services/intents.py` |
| Vendor phone | Native script (hi/kn/ta/te/en), donut showing where the money went, kept amount, bell | `frontend/src/components/VendorView.tsx` |
| Owner dashboard | Design-doc page 5 | Operator Console → Overview / How it happened |
| **Models tab** | Each model up/ready/down (with the reason, e.g. "daily limit reached"), calls, p50 latency, latency bars, estimated ₹ cost, cost per close, and the roadmap from rules to reinforcement learning | Operator Console → Models (`/api/ops/model-board`) |
| **Observability tab** | p50/p90/p95/p99/max per actual model and operation, error kinds, retries and fallbacks, live vs offline close time, guardrail pass rates, golden set, DeepEval and RAGAS scores, load tests, per-route API time; `/metrics` for Prometheus. See `docs/OBSERVABILITY.md` | Operator Console → Observability (`/api/ops/observability`) |
| **Analytics tab** | Design-doc page 6: active businesses, % recording 4 of 7 days, earned per day by zone, 14-day zone trend, where the money goes, habit funnel, open intents, **data schema** with row counts and columns | Operator Console → Analytics (`/api/analytics/zones`, `/api/analytics/schema`) |
| Decision model | `saathi-decision-mini-v1`, 0.86M params, trained by us; orders the cards. Rules still guard every yes/no | `backend/ml/` |

## 4. Demo script (5 minutes)

For 13 tested phrases with the expected results, see `docs/TEST_CASES.md`.

1. **Reset demo** (Operator Console header).
2. Vendor Screen → Ramesh (Hindi) → play the "cash count" demo clip, or speak a close. Show the kept amount, the cash check pill and the donut.
3. Play the "intent" clip ("…chhole kulche bhi…"). In the Presenter panel click **Jump 3 days ahead (items)** and the bell opens with the zone numbers and the margin comparison.
4. Switch to Lakshmi (Kannada) and show the bell with the bajji reminder.
5. Operator Console → **How it happened**: every step in plain words.
6. **Models**: what is up, how fast, what it cost (paise per close). Then the rules → trained model → learning → RL roadmap.
7. **Analytics**: the zone view Paytm would see, then the schema.

## 5. Known limits (say these honestly if asked)

- **Gemini TTS free tier = 10 clips a day.** The limit was hit on 20 Dec. Clips are cached on disk (`data/tts_cache/`) so repeats are free, and after the limit the phone falls back to the browser voice. Fix: enable billing on the Google project, or add a Sarvam key (named in the design doc).
- **Zone numbers are sample data** and are labelled as such on screen. That covers stalls nearby, average sales, start cost and typical margin. The design rule is to show pooled numbers only when a zone has at least 20 businesses; the 4 demo vendors are below that.
- **Pain ranking only, no counts.** In the deck the three pains are ranked (cost tracking > time > next step) from the field visits. We did not record counts, so none are shown.
- **Reinforcement learning is planned, not built.** Today it is rules plus a trained ordering model plus a feedback log. The next step is a contextual bandit choosing which next step to show, inside the rule guard. See `docs/PRODUCTION_PLAN.md`.
- Kannada, Tamil and Telugu next steps use fixed templates, because free AI wording in those languages was ungrammatical in live tests. A native speaker still needs to review the templates.
- The free OpenRouter backup model is slow; Gemini is primary.

## 6. Open items, in order

0. Kannada and Tamil templates give two instructions in one reply (DeepEval next-step quality 0.2). Split the Paytm-mismatch note from the step.

1. Enable billing or a Sarvam key for voice, then re-test all 5 languages.
2. Replace the sample zone stats with pooled Paytm settlement data once the minimum is met (the real-time margin comparison in the bell then becomes real).
3. Supplier payment from the "pay due" step. This was the vendors' top ask after the trial.
4. Contextual bandit for next-step choice (log shown step → action taken → next-day outcome).
5. HTTPS for the phone microphone (tunnel or a cert).

## 7. Deck

- `docs/Paytm_Street_Saathi_Case_Study.pptx` (10 slides) and `docs/Paytm_Street_Saathi_Case_Study_Deck.pdf`.
- Slide 1: a hand-drawn scene (customer pays by UPI, vendor forgets what oil, gas and milk cost) that fades in on open, plus the title **Paytm Street Saathi**.
- Slide 2: the photo of us talking with a vendor, plus the three ranked pains.
- Slide 4: two different field photos (images9 and image2) at full 3:4, uncropped, plus the 12 met / 10 tried chart.
- Source: `docs/deck_src/`.
  - `sketch.mjs` draws the cover layers with rough.js.
  - `build.js` is the pptxgenjs generator.
  - `animate.py` adds the slide-1 fade-ins.
  - The photos come from `~/Desktop/Docspaytm/images` (resized into the deck folder's `img/` as v1–v9).
