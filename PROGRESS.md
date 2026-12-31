# HirePilot progress | 31 December 2026

## Product state

- **Dashboard:** synthetic UI audit covers nine routes, core job and recruiter workflows, follow-ups, review states, profile tools, encrypted backup/restore, reminders, and extension pairing. Desktop and emulated mobile checks found no horizontal overflow at the recorded widths.
- **Applications:** supported Chrome workflows distinguish preview, review, dispatch, and evidence-backed confirmation. Controlled fixture checks passed pairing, attachment, one synthetic receipt, duplicate rejection, and request blocking. Unknown answers, CAPTCHA, login, consent, and uncertain status stay in manual review.
- **Recruiter outreach:** contact import, suppression, matching, personalized drafts, follow-up tracking, manual sent/replied states, and mocked Gmail metadata/sending paths are covered. No real mailbox or recipient was used.
- **Job discovery:** 107 public Lever, Greenhouse, and Ashby boards remain the catalog. The local worker refreshes in the background while the host and services run. The hosted publisher now fetches all 107 via scheduled GitHub Actions and writes each successful snapshot plus freshness metadata to private R2; live setup is still required.
- **Local services:** Compose services include PostgreSQL 17 and Redis 7.4. Health checks now cover configured dependencies, and the API pool/cache limits are configurable. The one-shot worker refreshes the full catalog and fails its process if any board or cleanup step fails.
- **Cloudflare:** the Worker can stream a fresh large snapshot from R2; daily GitHub Actions avoids the Worker Cron CPU and D1 row-size bottlenecks. The run is scheduled for 04:23 UTC, away from the top of the hour, but remains inert until `ENABLE_CLOUDFLARE_REFRESH=yes`. The Worker and uploader are locally tested only; no R2 bucket, D1 database, deploy token, or live execution exists. Hosted mode does not provide the local FastAPI/Ollama endpoints.
- **Heroku:** Python runtime, Procfile, release migration, health endpoint, cache/pool limits, manual deployment workflow, backup-before-deploy, and app-release rollback are prepared. Heroku's student credit and service account are not active here. Deployment is gated by a user-set credit confirmation and a manual workflow dispatch. Exact planned monthly cost is $13 USD with no headroom.
- **GitHub:** `raghav-lab/HirePilot` is public as authorized. GitHub Actions passed for `e2c7662`, including PostgreSQL/Redis integration tests, dependency audits, Node checks, generated Worker validation, load smoke, and Docker build. No cloud deployment was performed.

## Latest checks

- `bash Verify.command` passed: build, `npm audit` (0 vulnerabilities in 57 packages), Node tests, Python suite, and generated Worker checks.
- Node's test runner reported 65 passing subtests with no failures or skips. Python's default run reported 41 tests, with four optional service-backed tests skipped when service URLs were unset; the service-backed run against PostgreSQL and Redis passed all 41 with zero skips.
- R2 tests exercise the full 107-entry catalog with synthetic feeds, a 14 MB Worker cache stream, sidecar freshness, failure preservation, and upload retry behavior. No live R2 upload occurred.
- Python dependency audits found no known vulnerabilities in either requirements file. The Cloudflare deploy workflow runs service-backed PostgreSQL/Redis checks and audits before a manually dispatched deploy.
- No real application was submitted, no email was sent, and no hosted deployment was performed.

## External boundary

The one consolidated setup guide is in [DEPLOYMENT.md](DEPLOYMENT.md#one-time-setup-checklist). Required user actions include selecting the Cloudflare path and configuring its free account resources, Google OAuth, the narrowly scoped R2 refresh token, or confirming active Heroku credits and exact plans before any manual deployment. Public repository publication was authorized and completed; external Cloudflare/Heroku deployment was not performed.
