"""Score the golden traces with RAGAS, using Gemini as judge and Gemini embeddings.

The "retrieved context" is the set of facts the code computed (cash, Paytm settled, stock estimate,
dues, shortfall); the "response" is the spoken next step. So:
- Faithfulness: share of claims in the next step that those computed facts support.
- Response relevancy: how well the next step answers the vendor's own note (embedding similarity).

    .venv-evals/bin/python scripts/evals/run_ragas.py     # writes data/evals/ragas_latest.json
"""

from __future__ import annotations

import json
import math
import os
import statistics
import time
import warnings
from pathlib import Path

warnings.filterwarnings("ignore")
ROOT = Path(__file__).resolve().parents[2]
import sys  # noqa: E402

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import readable_context  # noqa: E402
EVALS = ROOT / "data" / "evals"
JUDGE = os.getenv("EVAL_JUDGE_MODEL", "gemini-3.1-flash-lite")
EMBED = os.getenv("EVAL_EMBED_MODEL", "models/gemini-embedding-001")


def load_env() -> None:
    env = ROOT / ".env"
    if env.exists():
        for line in env.read_text().splitlines():
            if "=" in line and not line.strip().startswith("#"):
                k, v = line.split("=", 1)
                os.environ.setdefault(k.strip(), v.strip().strip('"'))


def main() -> None:
    load_env()
    os.environ.setdefault("RAGAS_DO_NOT_TRACK", "true")
    from langchain_google_genai import ChatGoogleGenerativeAI, GoogleGenerativeAIEmbeddings
    from ragas import EvaluationDataset, RunConfig, evaluate
    from ragas.embeddings import LangchainEmbeddingsWrapper
    from ragas.llms import LangchainLLMWrapper
    from ragas.metrics import Faithfulness, ResponseRelevancy

    key = os.environ["GOOGLE_API_KEY"]
    llm = LangchainLLMWrapper(ChatGoogleGenerativeAI(model=JUDGE, google_api_key=key, temperature=0))
    emb = LangchainEmbeddingsWrapper(GoogleGenerativeAIEmbeddings(model=EMBED, google_api_key=key))
    traces = json.loads((EVALS / "traces.json").read_text())
    ds = EvaluationDataset.from_list([
        {"user_input": t["input"], "response": t["response"], "retrieved_contexts": readable_context(t["context"])} for t in traces
    ])
    result = evaluate(ds, metrics=[Faithfulness(), ResponseRelevancy(strictness=1)], llm=llm, embeddings=emb,
                      run_config=RunConfig(max_workers=2, timeout=120, max_retries=6, max_wait=60), show_progress=False)
    df = result.to_pandas()
    rows = []
    for t, (_, r) in zip(traces, df.iterrows()):
        def num(x):
            return None if x is None or (isinstance(x, float) and math.isnan(x)) else round(float(x), 3)
        rows.append({"id": t["id"], "language": t["language"], "faithfulness": num(r.get("faithfulness")),
                     "answer_relevancy": num(r.get("answer_relevancy"))})
        print(rows[-1])
    summary = {"ran_at": time.time(), "framework": "ragas", "judge": JUDGE, "embeddings": EMBED, "cases": len(rows), "metrics": {}}
    for n in ("faithfulness", "answer_relevancy"):
        vals = [r[n] for r in rows if r[n] is not None]
        summary["metrics"][n] = {"mean": round(statistics.mean(vals), 3) if vals else None,
                                 "min": round(min(vals), 3) if vals else None, "scored": len(vals)}
    summary["rows"] = rows
    (EVALS / "ragas_latest.json").write_text(json.dumps(summary, indent=2, ensure_ascii=False))
    print(json.dumps(summary["metrics"], indent=2))


if __name__ == "__main__":
    main()
