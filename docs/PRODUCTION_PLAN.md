# Street Saathi: from demo to production

**Goal:** take the working demo to a 25-vendor pilot and then to scale, keeping Arko's core (append-only ledger, consent, audit, typed decision policy) as the backbone and adding this week's work (native-script phone, natural voice, trained decision model, learning loop) on top of it.

## 1. What we have today

| Piece | Who built it | State | Keeps or changes in production |
|---|---|---|---|
| Ledger (`ledger_entries`), append-only run audit (`agent_run`, `agent_step`), RBAC, purpose-bound consent | Arko (phases 1–3) | Working, SQLite | **Keeps.** Moves to Postgres with row-level security (design doc A9.1) |
| Close pipeline: PII mask → extract → reconcile with Paytm → gap math → checked explanation → triggers | Arko (phases 2–3) | Working | **Keeps.** Runs in a queue worker instead of inside the HTTP request |
| Typed decision policy and 50-stall Survival Arena | Arko (wow layer) | Working | **Keeps** as the policy guard and the simulator that makes training data |
| Trained decision model `saathi-decision-mini-v1` (0.86M params) | This week | Working, shadow-checked by the policy | Retrained from real pilot outcomes (section 3) |
| Vendor phone in the vendor's own script (hi/kn/ta/te/en), bundled fonts | This week | Working | Becomes the installable Android web app, later React Native |
| Natural voice readback (Gemini TTS, browser voice as fallback) | This week | Working | Sarvam Bulbul added as the second voice (design doc A11.0 names Sarvam) |
| Learning loop (item words from confirmed closes → speech hint) | This week | Working, toggle in ops | Extended to the full feedback loop in section 3 |
| Owner dashboard in the design-doc layout; raw traces under "Under the hood" | This week | Working | Becomes the role-based central dashboard (owner, field agent, Paytm ops, partner) |

## 2. Production architecture (changes only)

| Area | Demo | Production | Why |
|---|---|---|---|
| Database | SQLite file | Postgres, row-level security keyed on tenant and role | One enforcement point for access (A9.2) |
| Close processing | Inside the API request | Valkey queue + worker (arq); API returns at once, phone polls or gets a push | Survives provider slowness; queue length drives autoscaling |
| Speech to text | Gemini, then OpenRouter | Sarvam or Gemini, chosen per language from measured accuracy; on-device Whisper stays ops-only | Indian languages and code-mixed speech |
| Voice readback | Gemini TTS | Sarvam Bulbul first, Gemini second, browser last; audio cached per sentence | Natural voice in all five languages |
| Paytm data | Mock settlement webhook | Real settlement feed for consenting vendors, read-only | The reconciliation is only as good as this feed |
| Login | Role picker | OIDC (Paytm merchant login for vendors), roles in the token and checked again in the database | One login for all roles |
| Secrets | `.env` file | Secrets manager; keys never logged | A9.2 rule |
| Monitoring | In-app uptime panel | Prometheus + Grafana: closes processed, follow-up rate, correction rate, provider latency and errors, cost per close | Measure work done, not status codes |
| Audio | Deleted after transcription | Same, plus a deletion record per close in the audit | DPDP |

## 3. The learning loop in production

Honest framing: this is a **feedback loop from confirmed records**, not reinforcement learning on vendors' money. The ledger is the only source of truth; nothing learns from an unconfirmed number.

| Signal (from Arko's ledger and audit) | What it improves | How it is used | Guard |
|---|---|---|---|
| Item and supplier words in confirmed closes | Speech recognition | Per-cluster vocabulary hint for speech-to-text (built) | Never amounts or names; vendor can switch off |
| Vendor corrections and "OK" taps on the mismatch line | Extraction | Correction rate per language; corrected closes go into the labelled test set | A prompt or model change ships only if the test set does not get worse |
| Answers to follow-up questions | Follow-up rules | Which missing fields are worth asking about | Still at most one question per close |
| Did the vendor act on the next step? (due paid on Paytm, cash set aside, close next day) | Decision model | Weekly retrain of the card order and urgency from real outcomes; later a contextual bandit over which next step to show | Policy guard still decides every yes/no trigger; new model runs in shadow for a week first |
| Arena simulation (Arko) | Cold start | Keeps generating training evenings for rare cases (price shocks, missed closes) | Simulated and real data reported separately |

**Promotion rule for any model or prompt change:** shadow run → offline eval on the labelled set (50 typed closes + pilot recordings) → no regression on amounts correct, follow-up correct, injections blocked, unsupported numbers = 0 → then 10% of vendors → then all.

## 4. Phases

| Phase | Length | What ships | Done when |
|---|---|---|---|
| 0. Harden | 2 weeks | Postgres + row-level security, queue worker, OIDC, real settlement feed (read-only) for pilot vendors, Sarvam TTS/STT adapter, Grafana | Pilot environment passes the test suite and a 200-close load test |
| 1. Pilot | 30 days | 25 food vendors, one Bengaluru cluster; records and suggestions only; learning loop on | The one metric: ≥ 40% close on 4 of 7 days in week 4 (below 20% stops it) |
| 2. Payments | after a passing pilot | Pay a verified supplier from the due card (UPI PIN on the vendor's phone), field-agent dashboard | Payment failure and dispute rate tracked; zero payments without vendor approval |
| 3. Partners | after legal review | Consent-per-offer partner view, pooled zone dashboard (minimum 20 businesses) | DPDP review signed off |

## 5. Open items before the pilot

- Native speaker review of the Kannada, Tamil and Telugu screen text.
- Microphone needs HTTPS on phones: serve the pilot app on a real domain with TLS.
- Confirm with Paytm which settlement fields we can read, and how often.
- Pick Sarvam vs Gemini per language from pilot recordings, not from our typed test set.
