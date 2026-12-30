# HirePilot engineering handover

## Production-readiness additions | 30 December 2026

`discovery.py` adds optional PostgreSQL and Redis infrastructure for the FastAPI local/self-hosted discovery path. PostgreSQL stores public board snapshots and normalized job metadata only. Redis supplies the short cache, shared rate limiter and read-only board-refresh stream. `worker.py` now queues all 107 configured public ATS boards on startup and every 24 hours; it has no submit or mail-sending route. Local mode still works without either service. Hosted D1/R2 handlers stream and cap JSON request bodies instead of relying only on `Content-Length`; account deletion is covered by synthetic tests.

The stack is defined in `Dockerfile` and `compose.yaml`; only `127.0.0.1:9031` is published. Numbered SQL migrations under `storage/migrations/` are applied at initial PostgreSQL volume creation and by the API’s migration runner. `tests/load/` is a Locust benchmark with a loopback-only synthetic ATS fixture. See `ARCHITECTURE.md`, `DEPLOYMENT.md`, `BENCHMARKS.md` and `TEST-REPORT.md` for details and evidence.

The latest Compose-backed Python suite passed all 27 tests with PostgreSQL 17 and Redis 7.4 enabled, with zero skipped. It exercises migrations, concurrent snapshot replacement, Redis cache hits, rate-limit concurrency, stream reclaim, retry recovery, dead lettering, and the oversized Ashby fallback. The full Docker stack builds and starts; app, database, Redis and worker health checks passed. GitHub Actions is configured for the same services, a synthetic load smoke test, security audits and image build; the workflow itself has not run from this workspace. Cloudflare production D1/OAuth credentials are absent, and no deploy was run.

## Current state

This workspace was exported from a private hosted project. Local source changes do not update that hosted project. The original export had no Git history, deployment credentials or live database. A local history now exists on `main`; its reachable commits use Raghav Chauhan <chauhanraghav215@gmail.com>, and the repository-local Git identity is configured to match. No remote is configured. Two unreachable pre-correction commit objects remain local and will not be included in a normal push.

The earlier Chrome report showed a batch rejected before dispatch; it did not establish a Hevo Data submission. Extension 0.8.0 adds a read-only form preview and retains pairing expiry checks. The local Chrome fixture run verifies the synthetic submission path. Live employer preview is separate and never fills or submits. Check existing records before any real retry.

An isolated Chrome for Testing 159.0.8154.112 run passes against a local dashboard bridge and a controlled Lever-shaped HTTPS form. It covers rejection before pairing, synthetic profile pairing, a PDF attachment, one receipt, duplicate prevention and a request interceptor that permits only the local fixtures. It does not test the user’s everyday Chrome profile. `npm run test:chrome:preview-live -- /path/to/Chrome-for-Testing` separately exercises preview code on public employer pages with non-GET requests blocked and a submit-event guard. Two ION 2027 India graduate postings exposed 35 visible controls each; the initial view included five application-like fields plus CAPTCHA and declarations. [Software Developer](https://jobs.lever.co/ion/6f66cbb4-c882-4234-b84e-68baea56e1ea/apply) and [Technical Product Analyst](https://jobs.lever.co/ion/83539ab9-431f-43e3-9179-f891eeb16db9/apply). AiPrise exposed no visible form in Chrome, and Stripe resolved to a general role search page. No profile was supplied or form submitted.

Discovery uses 107 public Lever, Greenhouse and Ashby board entries. The 30 December read-only live API check confirmed 107/107 endpoints with open roles and 7,185 listings at that check. The catalog is sufficient for the current release; work is focused on user workflows rather than adding more boards. The Compose worker queued the full catalog on startup and repeats every 24 hours while services run. A live PostgreSQL check found all 107 snapshots fresh and 7,181 normalized listings. The oversized `ashby/openai` response succeeded after retrying without optional compensation fields, and `/api/jobs` served its cached fallback with HTTP 200. Redis queue and pending counts were zero after the pass. The Cloudflare Worker is now configured with five daily shards and a mock test attempts all 107 entries. Its account and D1 binding are unavailable here; the 12 MB Worker body limit and 1.5 MB D1 cache threshold still exclude the known 14.4 MB Ashby response.

Recruitment email synchronization requests Gmail metadata only. It fetches recent inbox message IDs and From, Subject and Date headers for local matching suggestions. Suggestions require human review and do not change application stages. The Gmail flow is mocked in tests; no real mailbox was read in this handover.

## Workflow and code map

| Area | Entry points | Current behavior |
| --- | --- | --- |
| UI | web/index.html, web/app.js, src/overview.tsx | Script order lives in index.html. The overview is React. Other screens use browser JavaScript. |
| Profile | web/account.js, web/core.js, web/files.js, web/autopilot.js | Vault, extraction and optional local encrypted PDF storage. Review extracted values. The batch uses one shared PDF up to 3 MB. |
| Search | web/boards.js, web/discover.js, web/matching.js, collect.py | 107 configured ATS boards. India, early-career and matching graduation-batch postings rank first. Search can return partial results. |
| Selection | web/autopilot.js, web/automation.js | Full-time ranking, score and pay filters, company exclusions, one role per employer and a daily cap. Unknown pay requires opt-in. |
| Chrome | extension/manifest.json, bridge.js, queue.js, background.js, action.js, receipt.js | Content script → service worker → session queue → employer tab → form checks → reference detection. The unpaired popup can inspect visible form structure in read-only preview mode. |
| Evidence | web/automation.js, web/workflow.js | Sync merges attempts. Reference detection or manual verification is needed for confirmed status. |
| Outreach | web/outreach.js, web/matching.js, web/studio.js | Contact import and drafts, Gmail send capability, and separate read-only metadata sync for recruiter mail. Live Gmail access and delivery have not been verified. |
| Local API | server.py, Start.command | FastAPI loopback server. Handles board requests, parsing and optional local generation. |
| Hosting | hosting/build.py, hosting/service.mjs, hosting/cloudflare.mjs, hosting/accounts.* | Private site build and separate Cloudflare deployment paths. Deploy.command publishes to Cloudflare. Avoid it during local testing. |
| Quality | tests/, .github/workflows/test.yml | Dashboard, worker, matching, queue, form engine, receipts, outreach and account checks. |

## Priorities and acceptance criteria

1. The synthetic dashboard control audit covers all nine routes and the major controls, including encrypted backup restore, recruiter CSV template downloads, PDF storage, evidence drafting and follow-up controls. It fixed a duplicate-form-ID submit-handler bug and the missing recruiter template. Chrome device emulation found no horizontal overflow on the onboarding screen at 320, 360, or 390 px and on all routes at 390 px. Live OS file picking still depends on the user's browser.
2. Contact import, matching, personalized drafts, manual sent/replied states, follow-up controls, and mocked Gmail metadata/send flows are covered. Live OAuth consent and mailbox behavior need the user's OAuth Web client and test mailbox; do not send to real recipients during verification.
3. Keep application dispatch and confirmation distinct. The isolated Chrome fixture covers pairing, attachment, one controlled receipt, duplicate prevention and blocked requests. Real employer submissions remain outside testing. Employer logins, CAPTCHA, consent and uncertain/custom questions stay in manual review.
4. Keep the local stack and hosted path separate. The local PostgreSQL/Redis stack is service-backed and tested with no skipped integration cases. The hosted D1/OAuth deployment still needs account-specific values and explicit publication authorization.

## Practical debugging

If the dashboard shows the older pairing path, inspect chrome://extensions for duplicate copies and reload the extension and page. Verify the exact dashboard origin, manifest 0.8.0 and a fresh Chrome profile. Use the service worker inspector for sanitized state transitions only. Never export raw session storage. Treat an uncertain submission as pending review.
