# Observability and evals

All of this lives in **Operator Console → Observability**. The same numbers are exposed in Prometheus format at `/metrics`, so Grafana can chart them too.

## What is measured

| Source | What | Where it's stored |
|---|---|---|
| Every model call | provider, actual model, operation (`extract`, `explain`, `transcribe`, `tts`), status, error kind (429 / 5xx / timeout / bad output / 4xx), retry attempt number, tokens, ₹ cost, latency | `data/telemetry.db` (separate file, so a demo reset doesn't wipe the history) |
| Every close | end-to-end pipeline time, tagged **live** or **offline** | same |
| Every guardrail, per close | numbers grounded, no loan wording, injection, live vs offline extraction, AI wording vs template, follow-up needed | same |
| Every product API call | route, status, server time (dashboard polling excluded) | same |
| Eval runs | golden set, DeepEval, RAGAS, load tests | `data/evals/*.json` |

Percentiles use the nearest rank, so a p99 is a latency that actually happened, never an interpolated one.

## How to refresh the numbers

```bash
# 1. Golden set through the real pipeline (9 cases; about 18 model calls). Writes data/evals/traces.json
.venv/bin/python -m scripts.evals.collect_traces

# 2. LLM-judge scores (separate venv; see requirements-evals.txt)
.venv-evals/bin/python scripts/evals/run_deepeval.py    # about 6 min (judge rate limit)
.venv-evals/bin/python scripts/evals/run_ragas.py       # about 2 min

# 3. Load tests against the running server (closed loop)
.venv/bin/python -m scripts.load_probe --mode offline --n 200 --concurrency 8
.venv/bin/python -m scripts.load_probe --mode live --n 12 --concurrency 2   # uses model quota

# 4. 50-case multilingual benchmark
.venv/bin/python -m backend.eval.runner --save
```

The judge is `gemini-3.1-flash-lite`, which has its own quota separate from the app's model. Embeddings use `gemini-embedding-001`.

## Results on 20 Dec 2026

**Golden set (live Gemini, 9 cases):** 100% exact match on cash, Paytm, stock bought, dues and intent. 100% of numbers grounded.

**DeepEval** (pass threshold 0.7):

| Metric | Run 1 | Run 2 |
|---|---|---|
| Faithfulness | 0.93 (9/9 pass) | 0.92 (9/9) |
| Extraction correctness | 1.00 (9/9) | 1.00 (9/9) |
| Next-step quality | 0.59 (4/9) | 0.76 (6/9) |

Run 2 changed only the evaluation setup, not the product:
- The judge sees the computed numbers as readable sentences.
- The rubric states the design rule that Hindi replies are in Devanagari even when the vendor types in Roman letters.

Both runs are kept: `deepeval_run1.json` and `deepeval_latest.json`.

**Still failing in run 2:**
- **Kannada and Tamil (0.2):** our fixed templates give two instructions in one reply, the Paytm-mismatch note and the step. This is a real issue, still open.
- **Hindi bad day (0.6):** the judge says ₹1,150 is not in the context. It is (`money_available`), so this is a judge error.

**RAGAS:**

| Metric | Run 1 | Run 2 |
|---|---|---|
| Faithfulness | 0.39 | 0.62 |
| Answer relevancy | 0.68 | 0.68 |

Faithfulness rose because the context became readable instead of raw keys. RAGAS faithfulness is built for factual answers, so it scores short instructions badly. For example, "Review paying your supplier pending dues of ₹300." scores 0.0 on RAGAS and 1.0 on DeepEval faithfulness.

**Load tests** (closed loop):

| Run | Errors | p50 | p95 | p99 | Max |
|---|---|---|---|---|---|
| Offline, 1 at a time (200) | 0% | 74 ms | 98 ms | 117 ms | 144 ms |
| Offline, 8 at a time (200) | 0% | 446 ms | 1.12 s | 1.47 s | 1.67 s |
| Live, 2 at a time, before fix (12) | 0% | 2.03 s | 34.1 s | 34.1 s | 34.1 s |
| Live, 2 at a time, after fix (12) | 0% | 2.07 s | 2.53 s | 2.53 s | 2.53 s |

At 8 concurrent requests, offline throughput is about 14.8 closes/s, the same as 13.1/s at 1. The single SQLite writer is the ceiling, so production moves to Postgres (see PRODUCTION_PLAN.md).

## Problems the observability found, and the fixes

1. **Locked database under load.** At 8 concurrent closes, one request failed with `database is locked` and p99 was 3.5 s. Cause: each close held the SQLite write lock for the whole pipeline, model calls included.
   - Fix: commit the audit steps before each model call, and wait up to 30 s for the lock.
   - Result: 0 errors, p99 1.47 s.
2. **34-second live tail.** Under concurrency, Gemini 2.5 Flash returned 429 (per-minute limit). The next fallback, `gemini-2.5-flash-lite`, is retired for new keys (404). So calls fell through to the free OpenRouter model, which takes 8–32 s.
   - Fix: the fallback is now `gemini-3.1-flash-lite`, and a 429 is not retried on the same model.
   - Result: live p99 went from 34 s to 2.5 s.

## Fallback chain (one key, one project)

The chain is:
1. Gemini 2.5 Flash, two tries. A 429 is not retried, because a rate limit won't clear in a second.
2. `GEMINI_FALLBACK_MODELS` (default `gemini-3.1-flash-lite`).
3. OpenRouter.
4. The offline parser and fixed templates.

Each Gemini model has its own quota, so this is resilience within one project.

**Why not several Gemini keys?** We do not rotate several free keys to get around the free tier. Google's terms treat that as circumventing rate limits, and the account can be suspended. For more headroom, turn on billing for the one project: paid tiers have much higher limits and 2.5 Flash costs about ₹0.03 per close here. A second key from a separate, billed project used purely as a backup (not to dodge limits) is fine to add later in the same chain.
