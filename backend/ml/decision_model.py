"""Saathi Decision Mini: a small MLP (about 0.86M parameters) trained on this laptop.

It learns the typed decision layer: which card to show first, how urgent tonight's step is,
which stall action to suggest, and two yes/no triggers (restock gap, supplier due).
Inference is plain numpy, under a millisecond on CPU, with no network and no GPU.
"""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path
from typing import Any

import numpy as np

MODEL_NAME = "saathi-decision-mini-v1"
MODEL_DIR = Path(__file__).resolve().parent / "models"
WEIGHTS_PATH = MODEL_DIR / f"{MODEL_NAME}.npz"
METRICS_PATH = MODEL_DIR / f"{MODEL_NAME}.metrics.json"

CARDS = ["gap", "dues", "sales", "purchases"]
ACTIONS = ["set_aside_buffer", "restock_smaller", "pay_due_early", "trim_waste_and_alert", "do_nothing"]
SHOCKS = ["ingredient_spike", "monsoon_drop", "credit_crunch"]
LANGS = ["hi", "kn", "ta", "te", "en"]
# Output layout: 4 card scores, 1 urgency, 5 action scores (all 0..1), then 2 trigger logits.
N_OUT = len(CARDS) + 1 + len(ACTIONS) + 2


def featurize(s: Any) -> np.ndarray:
    """Turn a DecisionState (or any object with the same fields) into a fixed feature vector."""
    gap, dues, cash, restock = s.cash_gap_inr, s.pending_dues_inr, s.cash_in_hand_inr, s.tomorrow_restock_inr
    shocks = set(s.recent_shocks)
    f = [
        min(gap / 1000, 10), min(dues / 1000, 10), min(cash / 1000, 10), min(restock / 1000, 10),
        min(gap / max(1, restock), 3), min(dues / max(1, cash), 3),
        float(gap > 0), float(dues > 0),
        float(cash > 0 and dues >= 0.35 * cash), float(dues > 0 and cash >= dues), float(cash > restock),
        float(s.dues_due_soon), float(s.mismatch_flag),
        s.hour_of_day / 23, float(s.hour_of_day >= 20),
        min(s.close_streak_days, 30) / 30, float(s.close_streak_days < 4),
        float(len(shocks) > 0),
        *[float(k in shocks) for k in SHOCKS],
        *[float(s.language == l) for l in LANGS],
    ]
    return np.asarray(f, dtype=np.float32)


N_IN = 26


def init_params(hidden: tuple[int, int] = (1024, 800), seed: int = 7) -> dict[str, np.ndarray]:
    rng = np.random.default_rng(seed)
    sizes = [N_IN, *hidden, N_OUT]
    p: dict[str, np.ndarray] = {}
    for i in range(len(sizes) - 1):
        p[f"W{i}"] = (rng.standard_normal((sizes[i], sizes[i + 1])) * np.sqrt(2 / sizes[i])).astype(np.float32)
        p[f"b{i}"] = np.zeros(sizes[i + 1], dtype=np.float32)
    return p


def param_count(p: dict[str, np.ndarray]) -> int:
    return int(sum(v.size for k, v in p.items() if k[0] in "Wb"))


def forward(p: dict[str, np.ndarray], x: np.ndarray, cache: bool = False):
    """Raw network output (pre-activation) for a batch x of shape (n, N_IN)."""
    x = (x - p["mu"]) / p["sigma"]
    h0 = np.maximum(x @ p["W0"] + p["b0"], 0)
    h1 = np.maximum(h0 @ p["W1"] + p["b1"], 0)
    out = h1 @ p["W2"] + p["b2"]
    return (out, (x, h0, h1)) if cache else out


def _sigmoid(z: np.ndarray) -> np.ndarray:
    return 1 / (1 + np.exp(-z))


def decode(out: np.ndarray) -> dict[str, Any]:
    """Map one raw output row to named, 0..1 scores and yes/no probabilities."""
    s = _sigmoid(out.astype(np.float64))
    i = 0
    cards = {c: float(s[i + k]) for k, c in enumerate(CARDS)}; i += len(CARDS)
    urgency = float(s[i]); i += 1
    actions = {a: float(s[i + k]) for k, a in enumerate(ACTIONS)}; i += len(ACTIONS)
    return {"card_scores": cards, "urgency": urgency, "action_scores": actions,
            "p_restock": float(s[i]), "p_due": float(s[i + 1])}


@lru_cache(maxsize=1)
def load() -> dict[str, np.ndarray] | None:
    if not WEIGHTS_PATH.exists():
        return None
    with np.load(WEIGHTS_PATH) as z:
        return {k: z[k] for k in z.files}


def predict(state: Any) -> dict[str, Any] | None:
    p = load()
    if p is None:
        return None
    return decode(forward(p, featurize(state)[None, :])[0])


def metrics() -> dict[str, Any] | None:
    return json.loads(METRICS_PATH.read_text()) if METRICS_PATH.exists() else None
