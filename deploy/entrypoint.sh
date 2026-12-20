#!/bin/sh
set -e
# First start on a fresh volume: create and seed the demo database.
if [ ! -f "$DATABASE_PATH" ]; then
  python -m backend.db.seed --reset
fi
exec python -m uvicorn backend.api.main:app --host 0.0.0.0 --port 8000 --proxy-headers --forwarded-allow-ips='*'
