# Paytm Street Saathi

**Team Bosonic String Theory** (Arko Mukherjee, Ayush Pandey) · Paytm Build for India AI Hackathon (Bengaluru, Dec 19–20, 2026)

A street food vendor speaks a 30-second daily closing note in code-mixed speech (Hindi, Kannada, Tamil, Telugu, or English). AI extracts the structured record and explains one next step; deterministic unit-tested code reconciles against read-only Paytm settlement data, computes tomorrow's cash gap, and enforces every guardrail.

## One-Command Setup
```powershell
# 1. Copy environment template and set GOOGLE_API_KEY (and optional SARVAM_API_KEY).
#    backend/config.py loads .env automatically; real environment variables take precedence.
Copy-Item .env.example .env        # bash: cp .env.example .env

# 2. Create a virtualenv and install backend dependencies
python -m venv .venv; .venv\Scripts\pip install -r requirements.txt   # bash: .venv/bin/pip install -r requirements.txt

# 3. Install frontend dependencies and build static bundle
cd frontend; npm install; npm run build; cd ..
```

## One-Command Seed Reset
```powershell
python -m backend.db.seed --reset
```
Restores all 4 blueprint personas (**Ramesh/Hindi**, **Lakshmi/Kannada**, **Selvi/Tamil**, **Farid/Telugu**) with 14 days of deterministic history each and Ramesh's deliberate **₹1,150 vs ₹1,200** Paytm settlement mismatch.

## One-Command Server Launch (Serves API + Mobile-First Web UI)
```powershell
python -m uvicorn backend.api.main:app --host 0.0.0.0 --port 8000
```
Open `http://localhost:8000` on a phone browser or demo laptop.

## One-Command Demo Script & Eval Verification
```powershell
# Run full 5-minute demo script end-to-end (live Gemini or offline fallback)
python -m scripts.demo_runner --mode live
python -m scripts.demo_runner --mode fallback

# Run 50-case multilingual evaluation benchmark
python -m backend.eval.runner --provider fallback_local
python -m backend.eval.runner --provider gemini

# Run all deterministic unit & API tests
python -m pytest tests/ -v
```

## Key Documentation
- [docs/MVP_BLUEPRINT.md](docs/MVP_BLUEPRINT.md) — Source-of-truth requirements & Definition of Done
- [docs/PLAN.md](docs/PLAN.md) — Architecture, modules, and build order
- [docs/DECISIONS.md](docs/DECISIONS.md) — Tech stack justification & flagged document conflicts
- [docs/CASE_STUDY.md](docs/CASE_STUDY.md) — Final-round case study with measured accuracy, cost, and facts-vs-assumptions table
- [docs/BACKUP_RECORDING_CHECKLIST.md](docs/BACKUP_RECORDING_CHECKLIST.md) — Stage resilience & rehearsal checklist

## On-device models (optional)

The Operator Console's **AI Insights** panel shows three models that run on the laptop CPU:

| Role | Model | Size |
|---|---|---|
| Speech-to-text (offline fallback) | Whisper base, int8 (74M params) | 142 MB |
| Text-to-speech (Hindi readback) | Piper `hi_IN-pratham-medium` (15.7M params) | 61 MB |
| Decision layer | `saathi-decision-mini-v1`, trained in this repo (0.86M params) | 3 MB, committed |

```bash
.venv/bin/pip install -r requirements-local-models.txt
mkdir -p models/tts
V=https://huggingface.co/rhasspy/piper-voices/resolve/main/hi/hi_IN/pratham/medium
curl -L -o models/tts/hi_IN-pratham-medium.onnx $V/hi_IN-pratham-medium.onnx
curl -L -o models/tts/hi_IN-pratham-medium.onnx.json $V/hi_IN-pratham-medium.onnx.json
.venv/bin/python -c "from faster_whisper import download_model; download_model('base', output_dir='models/stt/whisper-base')"
# Retrain the decision model (about 2 minutes on 4 CPU threads):
OMP_NUM_THREADS=4 .venv/bin/python -m backend.ml.train_decision
```

The **learning loop** toggle stores item and supplier words from each close (never amounts or names)
and passes them to Whisper as a hint; "Replay test" measures the effect on a held-out close.
