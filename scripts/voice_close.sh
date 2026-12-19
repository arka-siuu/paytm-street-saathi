#!/usr/bin/env bash
# Record a real voice close from the laptop mic and run it through the full pipeline.
# Usage: scripts/voice_close.sh [seconds=10] [vendor=vendor_ramesh] [lang=hi]   (backend must be on :8000)
set -euo pipefail
secs=${1:-10}; vendor=${2:-vendor_ramesh}; lang=${3:-hi}
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
echo "Speak your close now (${secs}s)..."
ffmpeg -loglevel error -f pulse -i default -t "$secs" -ac 1 -ar 16000 -c:a libopus "$tmp/close.webm"
python3 - "$tmp/close.webm" "$lang" > "$tmp/req.json" <<'PY'
import base64, json, sys, uuid
print(json.dumps({"audio_base64": base64.b64encode(open(sys.argv[1], "rb").read()).decode(),
                  "mime_type": "audio/webm", "language": sys.argv[2], "idempotency_key": f"mic-{uuid.uuid4().hex[:8]}"}))
PY
curl -s -X POST "localhost:8000/api/vendors/$vendor/closes/audio" -H 'content-type: application/json' -d @"$tmp/req.json" | python3 -c '
import json, sys
r = json.load(sys.stdin)
if "detail" in r: sys.exit(f"ERROR: {r[\"detail\"]}")
e, d = r["extraction"], r["decision"]
print("Heard:      ", r["transcript"])
print("Cash/UPI:   ", e["cash_sales_inr"], "/", e["digital_sales_claimed_inr"], "| purchases", e["purchases_total_inr"], "| dues", [x["amount_inr"] for x in e["dues"]])
if e["needs_followup"]: print("Follow-up:  ", e["followup_question"])
print("Paytm check:", r["reconciliation"]["status"], "| cash gap", r["gap"]["cash_gap_inr"])
print("Next step:  ", r["next_step"]["explanation_text"])
print("Decision:   ", d["model_name"], f"({d[\"latency_ms\"]} ms)", "| top card", d["emphasized_card"])
print("Total:      ", r["latency_ms"], "ms | cost Rs", r["cost_inr"], "| audio deleted:", r["audio_deleted"])'
