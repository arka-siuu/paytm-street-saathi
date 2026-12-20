"""Send real traffic at the running server and measure tail latency from the client side.

Closed-loop: `--concurrency` workers each send the next request as soon as the last one returns,
so the numbers describe that load, not an open-arrival rate. Every request also lands in the
server's telemetry, so the Observability tab shows the same run from the inside.

    .venv/bin/python -m scripts.load_probe --mode offline --n 200 --concurrency 8
    .venv/bin/python -m scripts.load_probe --mode live --n 12 --concurrency 2   # uses model quota
"""

from __future__ import annotations

import argparse
import json
import threading
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
LINES = [
    "Aaj 1,800 cash aaya, 1,200 Paytm pe, tel aur pyaaz 900 ka liya, gas wale ko 400 dena baaki hai.",
    "Aaj sirf 300 cash aaya, 200 Paytm pe, sabzi 800 ki li, doodh wale ko 1,500 dena hai.",
    "Aaj 2,100 cash, 900 Paytm, aloo 700 ka liya.",
    "Aaj 1,500 cash aaya, 1,000 Paytm pe, gas 400 ki li, doodh wale ko 300 dena hai.",
]


def pct(v: list[float], p: float) -> float | None:
    if not v:
        return None
    s = sorted(v)
    return round(s[max(0, min(len(s) - 1, -(-int(p * 1000) * len(s) // 1000) - 1))], 1)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="http://localhost:8000")
    ap.add_argument("--mode", choices=["offline", "live"], default="offline")
    ap.add_argument("--n", type=int, default=200)
    ap.add_argument("--concurrency", type=int, default=8)
    args = ap.parse_args()

    provider = "fallback_local" if args.mode == "offline" else None
    lat: list[float] = []
    errors: dict[str, int] = {}
    lock = threading.Lock()
    counter = iter(range(args.n))

    def worker() -> None:
        while True:
            with lock:
                i = next(counter, None)
            if i is None:
                return
            body = {"transcript": LINES[i % len(LINES)], "language": "hi", "idempotency_key": f"probe-{time.time()}-{i}"}
            if provider:
                body["provider_override"] = provider
            req = urllib.request.Request(f"{args.base}/api/vendors/vendor_ramesh/closes", data=json.dumps(body).encode(),
                                         headers={"content-type": "application/json"}, method="POST")
            t0 = time.perf_counter()
            try:
                urllib.request.urlopen(req, timeout=120).read()
                with lock:
                    lat.append((time.perf_counter() - t0) * 1000)
            except Exception as e:  # noqa: BLE001
                with lock:
                    k = getattr(e, "code", None) or type(e).__name__
                    errors[str(k)] = errors.get(str(k), 0) + 1

    t0 = time.perf_counter()
    threads = [threading.Thread(target=worker) for _ in range(args.concurrency)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    wall = time.perf_counter() - t0
    res = {
        "ran_at": time.time(), "mode": args.mode, "requests": args.n, "concurrency": args.concurrency,
        "ok": len(lat), "errors": errors, "error_rate_pct": round(100 * (args.n - len(lat)) / args.n, 1),
        "throughput_rps": round(args.n / wall, 2), "wall_s": round(wall, 1),
        "p50_ms": pct(lat, 0.50), "p90_ms": pct(lat, 0.90), "p95_ms": pct(lat, 0.95), "p99_ms": pct(lat, 0.99),
        "max_ms": round(max(lat), 1) if lat else None,
    }
    out = ROOT / "data" / "evals" / "load_latest.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    prev = json.loads(out.read_text()) if out.exists() else {}
    prev[f"{args.mode}_c{args.concurrency}"] = res
    out.write_text(json.dumps(prev, indent=2))
    print(json.dumps(res, indent=2))


if __name__ == "__main__":
    main()
