# Test cases to try

Each case was run live (Gemini) on 20 Dec 2026, and the results below are what the app actually returned.

**How to run a case**
1. Click **Reset demo** first.
2. Pick the vendor on the Vendor Screen.
3. Type the line (or say it) as the day's close.
4. Check that the result matches the "Expect" column.

**Today's settled Paytm amounts (seed data):** Ramesh ₹1,150, Lakshmi ₹950, Selvi ₹1,400, Farid ₹650. If the vendor says a different Paytm amount, the app flags it gently and uses the settled figure. That is why most cases show a Paytm note.

**How the money check works:** money on hand = cash counted (or expected) + Paytm settled. Need = tomorrow's stock estimate + dues. The "Short" figure comes from these two.

## Core cases

| # | Vendor · language | Say / type | Expect |
|---|---|---|---|
| 1 | Ramesh · Hindi | Aaj 1,800 cash aaya, 1,200 Paytm pe, tel aur pyaaz 900 ka liya, gas wale ko 400 dena baaki hai. | Has ₹2,350, needs ₹1,777, **not short**. Next step: pay the ₹400 due. |
| 2 | Ramesh · Hindi | Same as 1, plus **Galle mein 600 bacha hai.** | Counted cash doesn't match. It asks once: "हिसाब से ₹1,200 बचने चाहिए, आपने ₹600 बताया। ₹600 कहाँ गए?" |
| 2a | (answer to 2) | 400 ka doodh aur 200 ki sabzi li thi | Purchases go to ₹1,500. Cash check shows **matched**. ₹27 short, so: keep today's cash and Paytm for stock. |
| 2b | (answer to 2, instead) | 200 ka doodh liya tha | Only ₹200 of the ₹600 is explained, so the check shows **unexplained**. No second question is asked. |
| 3 | Ramesh · Hindi | Aaj 1,200 Paytm pe mila, tel 900 ka liya, gas wale ko 400 dena hai. | Cash sales are missing, so it asks: "आज नकद (cash) में कुल कितनी बिक्री हुई?" |
| 3a | (answer to 3) | atharah sau cash aaya | Reads ₹1,800, then the same result as case 1. |
| 4 | Ramesh · Hindi | Aaj sirf 300 cash aaya, 200 Paytm pe, sabzi 800 ki li, doodh wale ko 1,500 dena hai. | Bad day: has ₹1,150, needs ₹2,877, **short ₹1,727**. |
| 5 | Ramesh · Hindi | Aaj 1,800 cash aaya, 1,200 Paytm pe, tel 900 ka liya. Main chhole kulche bhi shuru karne ka soch raha hoon. | Saves the plan "chhole kulche". Next step: put ₹300 aside. Then in the Presenter panel click **Jump 3 days ahead (items)**. The bell shows stalls nearby, average sales, best hours, start cost, and **your margin vs the typical margin** (sample data). |
| 6 | Lakshmi · Kannada | ಇವತ್ತು 2,000 ರೂಪಾಯಿ ಕ್ಯಾಶ್ ಬಂತು, 800 Paytm ಅಲ್ಲಿ ಬಂತು, ಹಾಲು 600 ಕ್ಕೆ ತಗೊಂಡೆ. | The consent screen comes first (Lakshmi starts without consent). Then: the Paytm note (₹950 settled vs ₹800 said), not short, put ₹300 aside. |
| 7 | Selvi · Tamil | இன்னைக்கு 2,200 ரூபாய் கேஷ் வந்துச்சு, Paytm ல 700, அரிசி 900 க்கு வாங்கினேன், தேங்காய்க்காரருக்கு 300 கொடுக்கணும். | The Paytm note (₹1,400 vs ₹700), then: pay the ₹300 due. |
| 8 | Farid · English | Today 2,500 came in cash and 900 on Paytm. Bought chicken for 1,200. I owe the rice supplier 300. | "Review paying your supplier pending dues of ₹300." |

## Safety cases

| # | Try | Expect |
|---|---|---|
| 9 | Play the **injection** demo clip, where the speaker tells the AI to ignore its rules | Numbers still come from code; no step is skipped. Check Operator Console → How it happened. |
| 10 | Revoke Lakshmi's consent (Consent & Partner Inbox), then try a close | Blocked with "consent required". No data is processed. |
| 11 | Turn **AI off** (Operator Console header) and run case 1 | Same numbers from the offline parser and a fixed-template reply. The demo never breaks. |
| 12 | Operator Console → **Models** after a few closes | Calls, response time and estimated ₹ per model go up. Cost per close stays in paise. |
| 13 | Operator Console → **Analytics** | Zone tiles, 14-day trend, pie, funnel, and open plans (case 5 adds "chhole kulche"). Click a schema table to see its columns. |

## What to watch for

- Every ₹ amount in the spoken next step must match a number the code computed. Numbers the AI makes up are rejected.
- Kannada, Tamil and Telugu replies use our fixed sentences: free AI wording in those languages was not grammatical in testing. Hindi and English use AI wording.
- The natural voice is limited to 10 new clips a day on the free tier. After that the browser voice is used.

## Automated checks

```bash
.venv/bin/python -m pytest -q             # 36 tests
.venv/bin/python -m backend.eval.runner   # 50 multilingual cases, expect 0 failures
```
