"""The Survival Arena is a seeded Monte Carlo: random per-stall demand/cost noise and dip days.
These tests check it behaves like one (varies by seed, reproducible per seed, sane percentiles,
shocks hurt) and that the Saathi plan's advantage is not an artefact of one lucky seed."""

import statistics

from backend.core.survival_sim import run_survival_arena

SHOCKS = [
    {"id": "monsoon_drop", "start_day": 8, "duration_days": 5},
    {"id": "ingredient_spike", "start_day": 15, "duration_days": 5},
]
PLANS = ["do_nothing", "saathi_plan"]
SEEDS = range(1, 11)


def _run(seed, shocks=SHOCKS):
    return run_survival_arena(seed=seed, horizon_days=30, plans=PLANS, shocks=shocks, is_sample=False)["plans"]


def test_outcomes_vary_by_seed_but_repeat_for_the_same_seed():
    outcomes = {_run(s)["do_nothing"]["survived_out_of_100"] for s in SEEDS}
    assert len(outcomes) >= 4  # genuinely random across seeds
    a, b = _run(7), _run(7)
    assert a["saathi_plan"]["median_ending_cash_inr"] == b["saathi_plan"]["median_ending_cash_inr"]
    assert a["do_nothing"]["survived_out_of_100"] == b["do_nothing"]["survived_out_of_100"]


def test_percentile_band_brackets_the_median():
    for s in SEEDS:
        p = _run(s)["saathi_plan"]
        band = p["confidence_range_inr"]
        assert band["p10"] <= p["median_ending_cash_inr"] <= band["p90"]


def test_shocks_lower_survival_on_average():
    with_shocks = statistics.mean(_run(s)["do_nothing"]["survived_out_of_100"] for s in SEEDS)
    calm = statistics.mean(_run(s, shocks=[])["do_nothing"]["survived_out_of_100"] for s in SEEDS)
    assert with_shocks < calm


def test_saathi_plan_beats_doing_nothing_across_seeds():
    wins = sum(_run(s)["saathi_plan"]["survived_out_of_100"] > _run(s)["do_nothing"]["survived_out_of_100"] for s in SEEDS)
    assert wins >= 9  # observed 20/20 over seeds 1-20 on 20 Dec 2026
