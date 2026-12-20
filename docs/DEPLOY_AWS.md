# Deploying Street Saathi on AWS (budget: under $50 of the $90 credits)

One small EC2 server running Docker. Caddy gives free automatic HTTPS, which also lets phone browsers use the microphone. Prometheus and Grafana are optional.

## Why not RDS

The app uses SQLite. That is fine for a demo: the load test does about 14 closes a second on one writer, see `OBSERVABILITY.md`. RDS would mean porting the app to Postgres (half a day of work) and would add about $15–20 a month. SQLite lives on the server's disk in a Docker volume. Move to RDS Postgres when there are real pilot users (see `PRODUCTION_PLAN.md`).

## Cost (Mumbai, ap-south-1; approximate, check the AWS pricing page)

| Item | Size | ≈ per month |
|---|---|---|
| EC2 `t4g.small` (2 vCPU ARM, 2 GB) | app + Caddy + Prometheus + Grafana | ~$12 |
| EBS gp3 disk | 20 GB | ~$2 |
| Public IPv4 address | 1 | ~$3.65 |
| Data transfer out | demo traffic, a few GB | ~$0–1 |
| **Total** | | **~$18 a month** |

- Without Prometheus and Grafana, `t4g.micro` (1 GB) is enough, for about $10 a month in total.
- **Two months of running stays under $40.** Stop the instance when it isn't needed: a stopped instance costs only the disk and IP, about $5–6 a month.
- **Set the budget alarm first:** Billing → Budgets → Create budget → Monthly cost budget → **$40**, with email alerts at 50%, 80% and 100%. Two budgets are free.

## How it's served

`up.sh` puts **CloudFront** in front of the server by default:
- The link is `https://<id>.cloudfront.net` with Amazon's certificate. It opens on strict office or college Wi-Fi that blocks new or wildcard-DNS sites like `*.sslip.io`.
- It stays in CloudFront's always-free tier (1 TB and 10 million requests a month).
- The server keeps one **Elastic IP** (same price as the public IP it already has), so the link survives stop and start.
- Port 80 accepts only CloudFront's address range.
- `CDN=0 deploy/aws/up.sh` uses the older direct `sslip.io` + Let's Encrypt mode.

## One-command scripts (recommended)

Everything the scripts create is tagged `Project=street-saathi`, so it is easy to find and delete.

```bash
aws configure                                  # once: access key, secret, region ap-south-1
deploy/aws/budget.sh you@example.com 50        # once: $50 total cap from today, email alerts at 50/80/100% and forecast
deploy/aws/up.sh                               # launch t4g.small, deploy, print the https URL (about 8 min the first time)
deploy/aws/status.sh                           # what's running + month-to-date cost
deploy/aws/down.sh stop                        # stop when not demoing (keeps data, ~$5/month)
deploy/aws/down.sh destroy                     # delete everything ($0 afterwards)
```

Cost guards:
- **Spending cap.** A $50 total counted from the day it is created (not reset monthly). It emails you at 50%, 80% and 100%, and when the forecast passes $50. Usage is counted before credits, so it tracks what uses the credits.
- **Idle auto-stop.** The server stops by itself after 3 hours of near-zero CPU, so a forgotten demo can't run all month.
- **One server only.** `up.sh` reuses the tagged server instead of launching a second one.
- **SSH locked down.** Only your laptop's IP can SSH in, and the keys file is copied over SSH, never into the image or git.

Note: after a stop/start the public IP changes. Run `up.sh` again to redeploy with the new HTTPS address.

## Steps (manual, same result)

1. **Launch the server.** EC2 → Launch instance:
   - Image: **Ubuntu 24.04 ARM64**. Type: **t4g.small**. Disk: 20 GB gp3.
   - Key pair: create one and keep the `.pem` file.
   - Security group: allow **22 from your IP only**, and **80 and 443 from anywhere**.
2. **Install Docker:**
   ```bash
   ssh -i key.pem ubuntu@<public-ip>
   curl -fsSL https://get.docker.com | sudo sh && sudo usermod -aG docker ubuntu && exit   # then ssh back in
   ```
3. **Get the code and keys:**
   ```bash
   git clone -b dev https://github.com/arka-siuu/paytm-street-saathi.git && cd paytm-street-saathi
   nano .env        # paste your keys here, ON THE SERVER ONLY (never commit them, never bake them into the image)
   ```
4. **Start the app.** sslip.io turns the IP into a hostname, so Let's Encrypt can issue a certificate with no domain purchase:
   ```bash
   export SITE=$(curl -s https://checkip.amazonaws.com | tr . -).sslip.io
   GRAFANA_PASSWORD=unused docker compose up -d --build           # app + HTTPS
   # optional metrics:
   GRAFANA_PASSWORD='choose-a-strong-one' docker compose --profile metrics up -d --build
   echo "https://$SITE"   "https://grafana.$SITE"
   ```
   The first build takes about 5 minutes on the instance. Then open `https://<ip-with-dashes>.sslip.io` on a phone; the microphone works because it is HTTPS.
5. **Update to a new version:** `git pull && docker compose up -d --build`. The data volume is kept.

## Notes

- `/metrics` is blocked on the public URL. Prometheus reads it inside the Docker network.
- The Operator Console is open to anyone with the URL, which is fine for a demo URL. Before real vendors use it, add login (planned in `PRODUCTION_PLAN.md`).
- Back up the data: `docker run --rm -v paytm-street-saathi_saathi-data:/d -v $PWD:/b alpine tar czf /b/data.tgz -C /d .`
- Tested locally on 20 Dec:
  - The image builds (703 MB).
  - Inside the container: health check, web app and `/metrics` respond, and a live Gemini close took 1.8 s.
  - It runs as a non-root user and has no `.env` inside.
  - The Caddy config validates.

## OpenRouter top-up

$5 on OpenRouter is enough: a close costs about ₹0.03 (about $0.0004) with Gemini 2.5 Flash, so $5 covers well over 10,000 closes. After paying, change two lines in `.env` (on the laptop and on the server):

```
OPENROUTER_MODEL=google/gemini-2.5-flash
OPENROUTER_STT_MODEL=google/gemini-2.5-flash
```

Free Gemini stays first. When it hits a rate limit, the fast paid OpenRouter model answers in about 1–2 s instead of the slow free model (8–32 s, as seen in the load test). Credits on the account also raise OpenRouter's limits on its free models.

Voice replies (text to speech) still come from Gemini's free tier (10 new clips a day, cached on disk). OpenRouter doesn't cover that in this app. For more voice, add a Sarvam key or enable Gemini billing.
