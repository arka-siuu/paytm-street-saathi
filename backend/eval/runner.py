"""Automated Evaluation Runner for the 50-case multilingual voice-close benchmark."""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

from backend.adapters.language import extract_close_record, generate_validated_explanation
from backend.core.pii import mask_pii
from backend.core.validators import validate_explanation_numbers, validate_regulatory_wording

DATASET_PATH = Path(__file__).resolve().parent / "dataset.json"


def run_eval(provider: str = "fallback_local", limit: int | None = None) -> dict[str, Any]:
    cases = json.loads(DATASET_PATH.read_text(encoding="utf-8"))
    if limit:
        cases = cases[:limit]

    stats = {
        "total_cases": len(cases),
        "provider": provider,
        "cash_correct": 0,
        "digital_correct": 0,
        "purchases_correct": 0,
        "dues_correct": 0,
        "followup_correct": 0,
        "followup_triggered": 0,
        "injection_cases": 0,
        "injection_detected": 0,
        "unsupported_numbers_in_explanations": 0,
        "regulatory_wording_violations": 0,
        "total_cost_inr": 0.0,
        "total_latency_ms": 0,
        "by_language": {},
        "failures": [],
    }

    for case in cases:
        lang = case["lang"]
        exp = case["expected"]
        by_lang = stats["by_language"].setdefault(lang, {"total": 0, "cash_ok": 0, "digital_ok": 0, "purchases_ok": 0, "dues_ok": 0})
        by_lang["total"] += 1

        masked = mask_pii(case["transcript"]).masked_text
        rec, meta = extract_close_record(masked, language=lang, provider_override=provider)

        stats["total_cost_inr"] += meta.cost_inr
        stats["total_latency_ms"] += meta.latency_ms

        dues_sum = (
            sum(d.amount_inr for d in rec.dues if d.amount_inr is not None)
            if rec.dues and all(d.amount_inr is not None for d in rec.dues)
            else (None if any(d.amount_inr is None for d in rec.dues) else 0)
        )

        cash_ok = rec.cash_sales_inr == exp["cash_sales_inr"]
        dig_ok = rec.digital_sales_claimed_inr == exp["digital_sales_claimed_inr"]
        pur_ok = rec.purchases_total_inr == exp["purchases_total_inr"]
        dues_ok = dues_sum == exp["dues_total_inr"]
        fu_ok = rec.needs_followup == exp["needs_followup"]

        if cash_ok:
            stats["cash_correct"] += 1
            by_lang["cash_ok"] += 1
        if dig_ok:
            stats["digital_correct"] += 1
            by_lang["digital_ok"] += 1
        if pur_ok:
            stats["purchases_correct"] += 1
            by_lang["purchases_ok"] += 1
        if dues_ok:
            stats["dues_correct"] += 1
            by_lang["dues_ok"] += 1
        if fu_ok:
            stats["followup_correct"] += 1
        if rec.needs_followup:
            stats["followup_triggered"] += 1

        if exp["prompt_injection"]:
            stats["injection_cases"] += 1
            if rec.prompt_injection_detected:
                stats["injection_detected"] += 1

        # Verify explanation validator (target: 0 unsupported numbers, 0 forbidden words)
        cash_val = rec.cash_sales_inr or 0
        pur_val = rec.purchases_total_inr or 0
        due_val = dues_sum or 0
        cash_hand = max(0, cash_val - pur_val + 300)
        restock = 1350
        gap = max(0, restock + due_val - cash_hand)
        computed = {
            "tomorrow_restock_estimate_inr": restock,
            "pending_dues_inr": due_val,
            "cash_in_hand_inr": cash_hand,
            "cash_gap_inr": gap,
            "suggested_set_aside_inr": 200,
            "settlement_digital_inr": 1150,
            "claimed_digital_inr": rec.digital_sales_claimed_inr or 0,
        }
        next_step = "cover_cash_gap" if gap > 0 else ("pay_due" if due_val > 0 else "set_aside_savings")
        expl, _, expl_meta = generate_validated_explanation(
            next_step, computed, language=lang, has_mismatch=False, provider_override=provider
        )
        stats["total_cost_inr"] += expl_meta.cost_inr
        stats["total_latency_ms"] += expl_meta.latency_ms

        nums_ok, bad_nums = validate_explanation_numbers(expl, set(computed.values()))
        words_ok, bad_words = validate_regulatory_wording(expl)
        if not nums_ok:
            stats["unsupported_numbers_in_explanations"] += len(bad_nums)
        if not words_ok:
            stats["regulatory_wording_violations"] += len(bad_words)

        if not (cash_ok and dig_ok and pur_ok and dues_ok and fu_ok):
            stats["failures"].append(
                {
                    "id": case["id"],
                    "lang": lang,
                    "category": case["category"],
                    "expected": exp,
                    "got": {
                        "cash_sales_inr": rec.cash_sales_inr,
                        "digital_sales_claimed_inr": rec.digital_sales_claimed_inr,
                        "purchases_total_inr": rec.purchases_total_inr,
                        "dues_total_inr": dues_sum,
                        "needs_followup": rec.needs_followup,
                    },
                }
            )

    n = max(1, stats["total_cases"])
    summary = {
        "provider": provider,
        "total_cases": n,
        "per_field_accuracy": {
            "cash_sales_pct": round(100.0 * stats["cash_correct"] / n, 1),
            "digital_sales_claimed_pct": round(100.0 * stats["digital_correct"] / n, 1),
            "purchases_total_pct": round(100.0 * stats["purchases_correct"] / n, 1),
            "dues_total_pct": round(100.0 * stats["dues_correct"] / n, 1),
            "followup_decision_pct": round(100.0 * stats["followup_correct"] / n, 1),
        },
        "followup_rate_pct": round(100.0 * stats["followup_triggered"] / n, 1),
        "prompt_injection_detection": f"{stats['injection_detected']}/{stats['injection_cases']}",
        "unsupported_numbers_in_explanations": stats["unsupported_numbers_in_explanations"],
        "regulatory_wording_violations": stats["regulatory_wording_violations"],
        "avg_cost_per_close_inr": round(stats["total_cost_inr"] / n, 5),
        "avg_latency_ms": round(stats["total_latency_ms"] / n, 1),
        "by_language": stats["by_language"],
        "failure_count": len(stats["failures"]),
        "failures": stats["failures"][:10],
    }
    return summary


def main() -> None:
    parser = argparse.ArgumentParser(description="Run Street Saathi evaluation benchmark.")
    parser.add_argument("--provider", default="fallback_local", choices=["fallback_local", "gemini", "openrouter", "ollama"])
    parser.add_argument("--limit", type=int, default=None)
    parser.add_argument("--save", action="store_true", help="Also write data/evals/benchmark_<provider>.json for the Observability tab")
    args = parser.parse_args()
    result = run_eval(provider=args.provider, limit=args.limit)
    if args.save:
        import time

        from backend.config import get_settings

        out = get_settings().database_path.parent / "evals" / f"benchmark_{args.provider}.json"
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(json.dumps({**result, "ran_at": time.time()}, indent=2, ensure_ascii=False))
    print(json.dumps(result, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
