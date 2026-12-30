# HirePilot verification report | 30 December 2026

Tests use synthetic user/application records, mocked Gmail, and controlled employer fixtures. No real email was sent and no real application was submitted.

## Local checks

| Check | Result |
| --- | --- |
| `bash Verify.command` | Passed. TypeScript and esbuild completed; npm audited 57 locked packages with zero vulnerabilities. |
| Node suite | **59 passed, zero failed, zero skipped.** Includes core, platform, outreach, deployment, account, dashboard, Gmail metadata, worker, and controlled extension integration checks. |
| Dashboard controls | Synthetic UI tests visited all nine destinations and exercised overview metrics/chart/search/reminders, job CRUD and filters, discovery and saved-search actions, contact editing/opt-out/import, job and recruiter CSV import preview/confirmation, personalized outreach, mocked Gmail follow-up, profile extraction, backup/delete cancel, extension pairing, and queue pause/resume/cancel/sync. |
| Dashboard browser layout | Chrome device emulation checked the onboarding form at 320, 360, and 390 px, and all nine routes at 390 px. `document.documentElement.scrollWidth` matched the viewport at each checked size; no horizontal overflow was found. Desktop onboarding was also visually reviewed. Native OS file-picker interaction and a physical phone were not tested. |
| Application extension | Chrome for Testing 159.0.8154.112 passed the isolated fixture: unpaired rejection, pairing, PDF attachment, one synthetic receipt, duplicate guard, and network block. No real employer page was submitted. |
| Background public discovery | Compose app, worker, PostgreSQL, and Redis are healthy. The worker queued all 107 boards at startup with an 86,400-second interval. The live store had 107 snapshots refreshed within 30 minutes and 7,181 normalized postings. The oversized `ashby/openai` response succeeded after retrying without optional compensation data; the dashboard's `/api/jobs` path returned its 14.4 MB cached payload with HTTP 200. Redis showed zero queued and zero pending refresh entries after the pass. |
| PostgreSQL + Redis integration | **27 passed, zero skipped** in a temporary test container connected to the running local services. Covered schema/indexes, snapshot replacement/concurrency, cache reuse, shared rate limits, pending-job reclaim, retries, recovery, and the oversized Ashby fallback. |
| `Verify.command` Python run | 27 tests; 25 passed and 2 optional-service cases skipped because the host shell had no `HP_TEST_DATABASE_URL`/`HP_TEST_REDIS_URL`. The separate Compose-backed run set both URLs and had zero skips. |
| Generated hosting Worker | Passed account isolation, stale-write rejection, account deletion confirmation, streamed request limits, ATS request checks, and OAuth response headers. |
| Build/runtime | Docker app and worker were rebuilt; app, database, Redis, and worker health checks passed. Only the app is exposed on `127.0.0.1:9031`. |
| Schedule configuration | Self-hosted worker queues the shared 107-board list at startup and every 86,400 seconds. `wrangler.jsonc` configures a daily `17 1 * * *` UTC cron. The hosted handler currently refreshes its prioritized non-global board subset; the production D1 binding and account were unavailable, so hosted execution is unverified. |
| Gmail behavior | Mocked tests verify metadata-only API calls and review suggestions without changing application stages. UI tests cover personalized message generation, manual sent/replied states, follow-up eligibility, and a single mocked Gmail follow-up. No live OAuth consent, mailbox read, or message send occurred. |
| Git and repository hygiene | Local Git identity is `Raghav Chauhan <chauhanraghav215@gmail.com>` and the unpublished root author was corrected. No remote is configured. Ignore rules exclude `.env*`, resumes, PDFs, spreadsheets, database files, local Wrangler secrets, and backups. |

## External boundaries

- Live OAuth needs a user-owned Google OAuth Web client, authorized application origin and callback, configured consent screen, and test mailbox. `gmail.send` and `gmail.metadata` are separate requests; the latter exposes headers only. Google may require OAuth verification before wider use.
- Cloudflare D1, the production origin, OAuth settings, and account credentials were not available. No hosted deployment or external publication was performed.
- The oversized Ashby response is retried without optional compensation fields when the normal response exceeds the 15 MB cap. The live run refreshed all 107 configured snapshots, but that one board's structured compensation data may be absent from the reduced response.
- ATS preview is read-only. CAPTCHA, consent, login, custom widgets, uncertain answers, and employer-specific workflow transitions remain human review steps.
- The configured 107-board catalog is adequate for this milestone; this report does not claim every posting is suitable, current after the check, or early-career eligible.

See [TASKS.md](TASKS.md), [HANDOVER.md](HANDOVER.md), [SECURITY-PRIVACY.md](SECURITY-PRIVACY.md), and [DEPLOYMENT.md](DEPLOYMENT.md) for ongoing work and operational limits.
