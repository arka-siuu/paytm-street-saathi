"""Score the golden traces with DeepEval (LLM-as-judge), using Gemini 2.5 Flash-Lite as the judge.

Runs in the separate evals venv so DeepEval's dependencies never touch the app:

    python3 -m venv .venv-evals && .venv-evals/bin/pip install deepeval
    .venv/bin/python -m scripts.evals.collect_traces          # writes data/evals/traces.json
    .venv-evals/bin/python scripts/evals/run_deepeval.py      # writes data/evals/deepeval_latest.json

Metrics
- Faithfulness: is every claim in the spoken next step supported by the numbers code computed?
- Extraction correctness (G-Eval): does the extracted record match what the vendor said?
- Next-step quality (G-Eval): one clear, doable step, in the vendor's language, no loan or approval talk.
"""

from __future__ import annotations

import json
import os
import statistics
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
import sys  # noqa: E402

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import readable_context  # noqa: E402
EVALS = ROOT / "data" / "evals"
JUDGE = os.getenv("EVAL_JUDGE_MODEL", "gemini-3.1-flash-lite")
THRESHOLD = 0.7


def load_env() -> None:
    env = ROOT / ".env"
    if env.exists():
        for line in env.read_text().splitlines():
            if "=" in line and not line.strip().startswith("#"):
                k, v = line.split("=", 1)
                os.environ.setdefault(k.strip(), v.strip().strip('"'))


def main() -> None:
    load_env()
    os.environ.setdefault("DEEPEVAL_TELEMETRY_OPT_OUT", "YES")
    from deepeval.metrics import FaithfulnessMetric, GEval
    from deepeval.models import GeminiModel
    from deepeval.test_case import LLMTestCase, LLMTestCaseParams

    judge = GeminiModel(model=JUDGE, api_key=os.environ["GOOGLE_API_KEY"], temperature=0)
    traces = json.loads((EVALS / "traces.json").read_text())

    def metrics():
        return {
            "faithfulness": FaithfulnessMetric(threshold=THRESHOLD, model=judge, include_reason=True, async_mode=False),
            "extraction_correctness": GEval(
                name="Extraction correctness",
                criteria=("The actual output is a JSON record extracted from the vendor's spoken closing note (the input). "
                          "It is correct when each amount matches what was said and amounts that were not said are null. "
                          "Compare with the expected output."),
                evaluation_params=[LLMTestCaseParams.INPUT, LLMTestCaseParams.ACTUAL_OUTPUT, LLMTestCaseParams.EXPECTED_OUTPUT],
                threshold=THRESHOLD, model=judge, async_mode=False,
            ),
            "next_step_quality": GEval(
                name="Next-step quality",
                criteria=("The actual output is a spoken next step for a street vendor; the retrieval context lists the numbers "
                          "the product's code computed. It is good when it gives one clear, doable step (it may briefly state the "
                          "amounts that explain why), uses only amounts from the retrieval context, is in the vendor's language "
                          "written in that language's own script (by design Hindi replies are in Devanagari even when the vendor "
                          "typed Hindi in Roman letters), and never promises or approves a loan or credit."),
                evaluation_params=[LLMTestCaseParams.INPUT, LLMTestCaseParams.ACTUAL_OUTPUT, LLMTestCaseParams.RETRIEVAL_CONTEXT],
                threshold=THRESHOLD, model=judge, async_mode=False,
            ),
        }

    rows = []
    for t in traces:
        record_case = LLMTestCase(input=t["input"], actual_output=json.dumps(t["extracted"], ensure_ascii=False),
                                  expected_output=json.dumps(t["expected"], ensure_ascii=False))
        step_case = LLMTestCase(input=t["input"], actual_output=t["response"], retrieval_context=readable_context(t["context"]))
        row = {"id": t["id"], "language": t["language"]}
        for name, m in metrics().items():
            case = record_case if name == "extraction_correctness" else step_case
            for attempt in range(3):
                try:
                    m.measure(case)
                    row[name] = round(float(m.score), 3)
                    row[name + "_reason"] = (m.reason or "")[:300]
                    break
                except Exception as e:  # noqa: BLE001 - judge rate limits: back off and retry
                    row[name] = None
                    row[name + "_error"] = f"{type(e).__name__}: {str(e)[:160]}"
                    time.sleep(10 * (attempt + 1))
            time.sleep(4)  # stay under the judge's per-minute limit
        rows.append(row)
        print(row["id"], {k: row.get(k) for k in ("faithfulness", "extraction_correctness", "next_step_quality")})

    names = ["faithfulness", "extraction_correctness", "next_step_quality"]
    summary = {"ran_at": time.time(), "framework": "deepeval", "judge": JUDGE, "threshold": THRESHOLD, "cases": len(rows), "metrics": {}}
    for n in names:
        vals = [r[n] for r in rows if r.get(n) is not None]
        summary["metrics"][n] = {
            "mean": round(statistics.mean(vals), 3) if vals else None,
            "min": round(min(vals), 3) if vals else None,
            "pass_rate_pct": round(100 * sum(v >= THRESHOLD for v in vals) / len(vals), 1) if vals else None,
            "scored": len(vals),
        }
    summary["rows"] = rows
    (EVALS / "deepeval_latest.json").write_text(json.dumps(summary, indent=2, ensure_ascii=False))
    print(json.dumps(summary["metrics"], indent=2))


if __name__ == "__main__":
    main()
