"""Train Saathi Decision Mini on simulated vendor evenings.

Run:  OMP_NUM_THREADS=4 .venv/bin/python -m backend.ml.train_decision
Teacher: the typed decision policy in backend/adapters/decision.py labels every simulated
evening; the network learns to reproduce its card ranking, urgency, action and triggers.
"""

from __future__ import annotations

import argparse
import json
import platform
import time

import numpy as np

from backend.adapters.decision import DecisionAdapter, DecisionState
from backend.ml.decision_model import (
    ACTIONS, CARDS, LANGS, METRICS_PATH, MODEL_DIR, MODEL_NAME, N_IN, N_OUT, SHOCKS, WEIGHTS_PATH,
    decode, featurize, forward, init_params, param_count,
)


def simulate_state(rng: np.random.Generator) -> DecisionState:
    def rupees(p_zero: float, lo: float, hi: float) -> int:
        return 0 if rng.random() < p_zero else int(np.exp(rng.uniform(np.log(lo), np.log(hi))))
    restock = rupees(0.0, 300, 4000)
    cash = rupees(0.05, 100, 6000)
    # Boundary cases on purpose: dues equal to cash, gap equal to restock, etc.
    dues = rupees(0.45, 50, 2500) if rng.random() > 0.05 else cash
    gap = rupees(0.5, 50, 3000) if rng.random() > 0.03 else restock
    return DecisionState(
        cash_gap_inr=gap, pending_dues_inr=dues, dues_due_soon=bool(rng.random() < 0.3),
        mismatch_flag=bool(rng.random() < 0.25), close_streak_days=int(rng.integers(0, 31)),
        hour_of_day=int(rng.integers(6, 24)), language=str(rng.choice(LANGS)),
        cash_in_hand_inr=cash, tomorrow_restock_inr=restock,
        recent_shocks=[k for k in SHOCKS if rng.random() < 0.15],
    )


def label(teacher: DecisionAdapter, s: DecisionState) -> np.ndarray:
    o = teacher.evaluate(s)
    return np.asarray(
        [o.card_scores[c] for c in CARDS] + [o.next_step_urgency] + [o.action_scores[a] for a in ACTIONS]
        + [float(o.fire_restock_trigger), float(o.fire_due_trigger)], dtype=np.float32)


def make_dataset(n: int, seed: int) -> tuple[np.ndarray, np.ndarray, list[DecisionState]]:
    rng = np.random.default_rng(seed)
    teacher = DecisionAdapter(mode="deterministic")
    states = [simulate_state(rng) for _ in range(n)]
    return np.stack([featurize(s) for s in states]), np.stack([label(teacher, s) for s in states]), states


def loss_and_grads(p, x, y):
    out, (xn, h0, h1) = forward(p, x, cache=True)
    s = 1 / (1 + np.exp(-out))
    n = len(x)
    # Scores: MSE on sigmoid outputs; triggers: binary cross-entropy (weighted up, they gate actions).
    k = N_OUT - 2
    mse = ((s[:, :k] - y[:, :k]) ** 2).mean()
    eps = 1e-7
    bce = -(y[:, k:] * np.log(s[:, k:] + eps) + (1 - y[:, k:]) * np.log(1 - s[:, k:] + eps)).mean()
    d = np.empty_like(out)
    d[:, :k] = 2 * (s[:, :k] - y[:, :k]) * s[:, :k] * (1 - s[:, :k]) / (n * k)
    d[:, k:] = 0.05 * (s[:, k:] - y[:, k:]) / (n * 2)
    g = {"W2": h1.T @ d, "b2": d.sum(0)}
    dh1 = (d @ p["W2"].T) * (h1 > 0)
    g |= {"W1": h0.T @ dh1, "b1": dh1.sum(0)}
    dh0 = (dh1 @ p["W1"].T) * (h0 > 0)
    g |= {"W0": xn.T @ dh0, "b0": dh0.sum(0)}
    return float(mse + 0.05 * bce), g


def evaluate(p, x, y, states) -> dict[str, float]:
    out = forward(p, x)
    agree = {"top_card": 0, "card_order": 0, "action": 0, "urgency_label": 0, "restock_trigger": 0, "due_trigger": 0}
    mae = 0.0
    lab = lambda u: "high" if u >= 0.70 else ("medium" if u >= 0.40 else "low")  # noqa: E731
    for row, yt in zip(out, y):
        d = decode(row)
        tc = dict(zip(CARDS, yt[:4])); ta = dict(zip(ACTIONS, yt[5:10]))
        t_order = sorted(CARDS, key=lambda c: (-round(float(tc[c]), 3), c))
        m_order = sorted(CARDS, key=lambda c: (-round(d["card_scores"][c], 3), c))
        agree["top_card"] += t_order[0] == m_order[0]
        agree["card_order"] += t_order == m_order
        agree["action"] += max(ACTIONS, key=lambda a: ta[a]) == max(ACTIONS, key=lambda a: d["action_scores"][a])
        agree["urgency_label"] += lab(float(yt[4])) == lab(d["urgency"])
        agree["restock_trigger"] += (d["p_restock"] >= 0.5) == bool(yt[10])
        agree["due_trigger"] += (d["p_due"] >= 0.5) == bool(yt[11])
        mae += float(np.abs(np.array(list(d["card_scores"].values())) - yt[:4]).mean())
    n = len(y)
    return {k: round(100 * v / n, 2) for k, v in agree.items()} | {"card_score_mae": round(mae / n, 4)}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--train", type=int, default=100_000)
    ap.add_argument("--test", type=int, default=10_000)
    ap.add_argument("--epochs", type=int, default=12)
    ap.add_argument("--batch", type=int, default=256)
    ap.add_argument("--lr", type=float, default=1e-3)
    a = ap.parse_args()

    t0 = time.time()
    xtr, ytr, _ = make_dataset(a.train, seed=1)
    xte, yte, ste = make_dataset(a.test, seed=2)
    data_s = time.time() - t0

    p = init_params()
    p["mu"] = xtr.mean(0); p["sigma"] = xtr.std(0) + 1e-6
    trainable = [k for k in p if k[0] in "Wb"]
    m = {k: np.zeros_like(p[k]) for k in trainable}; v = {k: np.zeros_like(p[k]) for k in trainable}
    rng = np.random.default_rng(0)
    step, curve = 0, []
    t1 = time.time()
    for epoch in range(1, a.epochs + 1):
        lr = a.lr * (0.5 * (1 + np.cos(np.pi * (epoch - 1) / a.epochs)))  # cosine decay
        idx = rng.permutation(len(xtr)); losses = []
        for i in range(0, len(idx), a.batch):
            b = idx[i:i + a.batch]
            loss, g = loss_and_grads(p, xtr[b], ytr[b]); losses.append(loss); step += 1
            for k in trainable:  # Adam
                m[k] = 0.9 * m[k] + 0.1 * g[k]; v[k] = 0.999 * v[k] + 0.001 * g[k] ** 2
                p[k] -= (lr * (m[k] / (1 - 0.9 ** step)) / (np.sqrt(v[k] / (1 - 0.999 ** step)) + 1e-8)).astype(np.float32)
        val = evaluate(p, xte[:2000], yte[:2000], ste[:2000])
        curve.append({"epoch": epoch, "train_loss": round(float(np.mean(losses)), 6), "val_top_card_pct": val["top_card"],
                      "val_action_pct": val["action"], "val_trigger_pct": round((val["restock_trigger"] + val["due_trigger"]) / 2, 2)})
        print(json.dumps(curve[-1]), flush=True)
    train_s = time.time() - t1

    test = evaluate(p, xte, yte, ste)
    # Inference speed: one evening at a time, as in production.
    t2 = time.perf_counter()
    for row in xte[:500]:
        decode(forward(p, row[None, :])[0])
    infer_ms = (time.perf_counter() - t2) * 1000 / 500

    MODEL_DIR.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(WEIGHTS_PATH, **p)
    metrics = {
        "model": MODEL_NAME,
        "architecture": f"MLP {N_IN} -> 1024 -> 800 -> {N_OUT} (ReLU), numpy",
        "parameters": param_count(p),
        "task": "Typed decision layer: card ranking, urgency, stall action, restock and due triggers",
        "teacher": "deterministic-typed-policy-v1 (labels simulated evenings)",
        "train_examples": a.train, "test_examples": a.test, "epochs": a.epochs, "batch": a.batch,
        "data_generation_s": round(data_s, 1), "train_time_s": round(train_s, 1),
        "inference_ms_per_close_cpu": round(infer_ms, 3),
        "weights_mb": round(WEIGHTS_PATH.stat().st_size / 1e6, 2),
        "hardware": f"{platform.processor() or platform.machine()} CPU, numpy, no GPU",
        "trained_at": time.strftime("%Y-%m-%d %H:%M"),
        "test_agreement_pct": test,
        "curve": curve,
    }
    METRICS_PATH.write_text(json.dumps(metrics, indent=2))
    print(json.dumps({k: metrics[k] for k in ("parameters", "train_time_s", "inference_ms_per_close_cpu", "weights_mb", "test_agreement_pct")}, indent=2))


if __name__ == "__main__":
    main()
