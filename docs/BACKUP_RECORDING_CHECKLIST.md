# Backup Screen-Recording & Stage Rehearsal Checklist

Stage failures lose hackathons. Complete this checklist **30 minutes before** going on stage in Bengaluru.

## Pre-Stage Hardware & Environment
- [ ] Run `python -m backend.db.seed --reset` to restore clean 4-persona 14-day state (Ramesh ₹1,150 settlement, Lakshmi pending consent).
- [ ] Verify `GET /api/health` returns `ai_enabled: true`, `has_gemini_key: true`, and `total_spent_inr` well under ₹10,000.
- [ ] Test close-range microphone on phone/laptop in the venue room; confirm browser audio output volume for Soundbox chime & Voice Readback.
- [ ] Open two browser tabs side-by-side (or mobile view + desktop Operator Console):
  1. **Vendor Screen** (Ramesh selected, Hindi)
  2. **Operator Console** (AI-Off switch & Trace viewer ready)

## Fallback Readiness (Test All 3)
- [ ] **Mic / Room Noise Fallback**: Open "Demo Clips & Text Mode" drawer -> click Ramesh Headline Clip -> runs through exact same live pipeline.
- [ ] **Provider / Network Fallback**: Switch LLM provider to `fallback_local` or `cached_replay` in Operator Console -> confirm labelled replay works offline.
- [ ] **Backup Video**: Record a crisp 4m30s 1080p MP4 screen recording covering all 4 Wow moments + Partner Consent Gate + AI-Off switch, saved locally on Desktop (`Street_Saathi_Backup_Demo.mp4`) with VLC pre-opened.

## 5-Minute Pacing Targets
1. **0:00–0:30** Cold Open: Tap **Soundbox** button ("Paytm par 1150 rupaye prapt hue"), then silence for cash.
2. **0:30–1:30** Wow 1: Hand mic to a judge to speak a fresh close in their own words (Hindi/Kannada/Tamil/Telugu/English).
3. **1:30–2:15** Wow 2: Ramesh speaks ₹1,200 on Paytm -> System flags ₹1,150 settlement mismatch, keeps settlement authoritative, preserves both figures.
4. **2:15–3:15** Wow 3: Tomorrow's restock + ₹400 gas due > cash in hand -> One explained next step read aloud + Mock Partner Offer ("Partner Decides").
5. **3:15–4:15** Wow 4: Flip to Operator Console -> show append-only trace, Code-vs-AI badges, Number Validator PASS, Cost-per-close -> flip **AI OFF** -> show Vendor Screen break into an empty manual form!
6. **4:15–5:00** Close: 25-vendor, 30-day Bengaluru pilot, 4-of-7 week-4 kill metric (≥40% proven / <20% kill), measured cost per close.
