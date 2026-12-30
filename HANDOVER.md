# HirePilot engineering handover | 31 December 2026

## Current state

HirePilot is a dark browser dashboard with a local FastAPI companion, optional PostgreSQL/Redis discovery services, a controlled Chrome extension, and a separate Cloudflare Worker workspace. The public ATS catalog stays at 107 boards. The dashboard audit and synthetic extension flows are covered by local tests; live Google OAuth and all real email/application side effects remain untested by design.

`main` is at `8282f83` on the private `raghav-lab/HirePilot` remote. Repo-local Git identity matches the requested identity. The initial push was authorized and completed. Its first Actions run remained queued through repeated checks, so no hosted CI result is claimed. Current deployment-preparation changes are local; commit and push them normally, then inspect the new Actions result. Do not force-push.

## Recent deployment work

- FastAPI accepts a configured HTTPS origin for production while retaining loopback defaults. `/healthz` returns 503 when configured PostgreSQL or Redis is unavailable. Compose and Docker health checks use this endpoint.
- PostgreSQL pool max, process-cache entry count, and cache entry byte limit are configurable. Redis board snapshot caching can be disabled while retaining Redis-backed rate limiting/queue services.
- `worker.py --once` refreshes the full board catalog, retries failed boards a bounded number of times, prunes expired snapshots, and returns failure if a board or cleanup failed. `scripts/migrate.py` is the Heroku release migration command.
- Heroku files include `.python-version`, `Procfile`, persistence requirements, `.env.example`, and a manually dispatched deploy workflow with a false-by-default input, pre-deploy backup, health check, user-set active-credit gate, and app-release rollback. It does not provision services or activate charges.
- Cloudflare Workers no longer spend all Cron Trigger slots refreshing board data. A scheduled GitHub Actions workflow is inert until the owner explicitly sets `ENABLE_CLOUDFLARE_REFRESH=yes`; when enabled, it fetches all 107 boards and uploads private R2 board objects plus per-board freshness sidecars. The Worker streams fresh R2 bodies, so large snapshots need neither Worker JSON parsing nor storage in a D1 row. Failed source fetches preserve the prior object. Local mock coverage passed; no Cloudflare account or upload was used.

Heroku's planned one-web-process architecture is Eco dyno pool ($5/month, 1,000 shared hours), Essential-0 Postgres ($5/month, 1 GB, 20 connections), and Mini Key-Value Store ($3/month, 25 MB): total $13/month before credits. The Student offer is at most $13/month for 24 months after account activation; it provides no budget headroom. Heroku Scheduler is best effort and its one-off dynos consume the Eco hours. Redis board caching is disabled on this plan; PostgreSQL keeps complete snapshots. Do not activate this stack until the credit is visibly active and the user accepts the billing setup.

The Cloudflare Free alternative uses Worker + D1 + Standard R2 and GitHub Actions. Current R2 free allowance is 10 GB-month, 1 million Class A operations, 10 million Class B operations, and free egress. Actual account usage and scheduled execution still need a live check. GitHub Free private Actions include $12 monthly compute; usage beyond the included amount is blocked without a valid payment method, while a payment method can allow billable overage. Do not enable paid resources.

## Tests and safety boundary

`bash Verify.command` passed on 31 December 2026. It built the React overview, audited Node dependencies with zero reported vulnerabilities, passed npm checks, ran Python unittest discovery (36 tests, 2 optional service skips), and checked the generated Worker. A separate Python 3.13 test container connected to the active PostgreSQL 17 and Redis 7.4 Compose services with `HP_TEST_DATABASE_URL` and `HP_TEST_REDIS_URL`; all 36 tests passed with zero skips. The final local dependency audit also reported no known vulnerabilities in either Python requirements file.

No real application was submitted, no recruiter email was sent, and no hosted deployment occurred. The Heroku path exposes the local API methods without a user login system; do not make it a public sensitive-profile service until a remote authentication boundary is added. Keep PostgreSQL and Redis private. The Cloudflare route uses the existing Google identity session for vault operations and serves only public board data from R2.

## Code map

| Area | Entry points | Purpose |
| --- | --- | --- |
| Dashboard | `web/app.js`, `web/automation.js`, `web/discover.js`, `src/overview.tsx` | Workspace, discovery, recruiter outreach, settings, and application review. |
| Browser vault/resumes | `web/core.js`, `web/account.js`, `web/files.js`, `web/autopilot.js` | Client encryption, extraction, account sync, and optional encrypted PDF storage. |
| Chrome extension | `extension/manifest.json`, `background.js`, `bridge.js`, `queue.js`, `action.js`, `receipt.js` | Pairing, queue, conservative supported-form interaction, and evidence. |
| Local API | `server.py`, `discovery.py` | Loopback service, file parsing, read-only ATS requests, health, stores, and rate limits. |
| Background jobs | `worker.py`, `scripts/refresh_cloudflare_r2.py` | Redis stream processing or scheduled full-catalog R2 publication. |
| Cloudflare | `hosting/cloudflare.mjs`, `hosting/accounts.mjs`, `hosting/accounts.sql` | Google identity, encrypted D1 vault, Worker routing, and R2-backed public board reads. |
| Heroku | `Procfile`, `scripts/migrate.py`, `.github/workflows/deploy-heroku.yml` | Runtime entry points, release migration, gated manual deployment prep. |
| Verification | `tests/`, `.github/workflows/` | Synthetic dashboard, API, account, browser, queue, integration and CI checks. |

## Product invariants

- A submit click or extension attempt never proves an application succeeded. Only reliable receipt evidence or manual confirmation does.
- Unknown answers, login, CAPTCHA, consent, custom form controls, and uncertain submission outcomes stay in human review. Never blindly retry an uncertain application.
- Gmail sending requires per-message review; metadata sync reads headers only and does not auto-change application stages.
- All ATS integration and scheduled discovery uses public read-only endpoints. Never send real email or submit a real application during tests.
- Do not commit vault exports, contacts, resumes, browser sessions, OAuth tokens, or `.env` files. Keep synthetic fixtures clearly separate.

## Next actions

1. Commit the reviewed local work with the configured repository identity and push normally to private `main`; inspect the queued initial Actions run and the new run. Fix failures and push corrections.
2. Follow the one-time [deployment and OAuth setup guide](DEPLOYMENT.md#one-time-setup-checklist). The R2 schedule stays inert until its free-tier check and explicit enable flag. Heroku requires active-credit and authentication-readiness gates plus a manual dispatch.
