# HirePilot engineering handover

## Production-readiness additions | 30 December 2026

`discovery.py` adds optional PostgreSQL and Redis infrastructure for the FastAPI local/self-hosted discovery path. PostgreSQL stores public board snapshots and normalized job metadata only. Redis supplies the short cache, shared rate limiter and read-only board-refresh stream. `worker.py` refreshes allowlisted public ATS board APIs; it has no submit or mail-sending route. Local mode still works without either service. Hosted D1/R2 handlers now stream and cap JSON request bodies instead of relying only on `Content-Length`; account deletion is covered by synthetic tests.

The stack is defined in `Dockerfile` and `compose.yaml`; only `127.0.0.1:9031` is published. Numbered SQL migrations under `storage/migrations/` are applied at initial PostgreSQL volume creation and by the API’s migration runner. `tests/load/` is a Locust benchmark with a loopback-only synthetic ATS fixture. See `ARCHITECTURE.md`, `DEPLOYMENT.md`, `BENCHMARKS.md` and `TEST-REPORT.md` for details and evidence.

The latest Compose-backed Python suite passed all 25 tests with PostgreSQL 17 and Redis 7.4 enabled. It exercises migrations, concurrent snapshot replacement, Redis cache hits, rate-limit concurrency, stream reclaim, retry recovery and dead lettering. The full Docker stack builds and starts; app, database, Redis and worker health checks passed. Redis and PostgreSQL outage tests confirmed degraded reads and recovery after restart. GitHub Actions is configured for the same services, a synthetic load smoke test, security audits and image build; the workflow itself has not run from this workspace. Cloudflare production D1/OAuth credentials are absent, and no deploy was run.

## Current state

This workspace was exported from a private hosted project. Local source changes do not update that hosted project. The export had no Git history, deployment credentials or live database. A local root commit now exists on `main`; no remote is configured. Git used a machine-derived `.local` author email, so set the intended Git author identity before pushing if correct attribution matters.

The earlier Chrome report showed a batch rejected before dispatch; it did not establish a Hevo Data submission. Extension 0.8.0 adds a read-only form preview and retains pairing expiry checks. The local Chrome fixture run verifies the synthetic submission path. Live employer preview is separate and never fills or submits. Check existing records before any real retry.

An isolated Chrome for Testing 159.0.8154.112 run passes against a local dashboard bridge and a controlled Lever-shaped HTTPS form. It covers rejection before pairing, synthetic profile pairing, a PDF attachment, one receipt, duplicate prevention and a request interceptor that permits only the local fixtures. It does not test the user’s everyday Chrome profile. `npm run test:chrome:preview-live -- /path/to/Chrome-for-Testing` separately exercises preview code on public employer pages with non-GET requests blocked and a submit-event guard. Two ION 2027 India graduate postings exposed 35 visible controls each; the initial view included five application-like fields plus CAPTCHA and declarations. [Software Developer](https://jobs.lever.co/ion/6f66cbb4-c882-4234-b84e-68baea56e1ea/apply) and [Technical Product Analyst](https://jobs.lever.co/ion/83539ab9-431f-43e3-9179-f891eeb16db9/apply). AiPrise exposed no visible form in Chrome, and Stripe resolved to a general role search page. No profile was supplied or form submitted.

Discovery uses 107 public Lever, Greenhouse and Ashby board entries. The 30 December read-only live API check confirmed 107/107 endpoints with open roles and 7,185 listings at that check. India-facing boards include Hevo Data, SuperApp, Meesho, Sarvam AI, Razorpay and Drivetrain. Drivetrain is tagged India-wide, not early-career; its current public board includes India full-time openings. Hevo Data and SuperApp are flagged for early-career discovery; ION remains the explicit 2027 graduate board and AiPrise the India early-career board. Listings at Meesho, Sarvam, Razorpay and Drivetrain are not assumed to be fresher roles; each posting must pass the actual eligibility filters. Stripe remains a global board because its official URL resolved to a general role search page. Matching also boosts explicit graduation-year, India-location and early-career evidence within listings. Some ATS slugs contain dots, so local and hosted API validation allows dots inside an alphanumeric-leading slug but still rejects path separators. Re-run `npm run verify:boards` for current availability; listings and endpoints can change. This catalog does not claim that every company has a current India fresher role.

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

1. Verify the actual Chrome extension with an isolated profile and synthetic employer pages. Intercept external requests in the test browser and fail closed on unexpected traffic. Confirm no request is sent when pairing is missing or rejected. Confirm the intended profile, expiry, attachment and exactly one submission for an approved fixture. Verify the dashboard shows the same reference. Check duplicate attempts, timeouts and changed email.
2. Keep discovery current. The catalog now has 107 boards. Re-run the public endpoint check, replace stale boards, and grow the India graduate shortlist from official employer listings. Keep remote-country restrictions, work authorization and salary uncertainty visible. Treat a board as a source, not proof of fresher eligibility.
3. Protect user preferences. Prioritize full-time roles using the saved profile’s graduation year, salary floor, location and skills. Internships require verified pay above the configured monthly floor and remain outside full-time Autopilot. Never hardcode profile preferences or invent grades, skills, experience or offer details.
4. Keep approval, dispatch and confirmation separate. The daily setting limits attempts up to 100. It cannot guarantee 100 confirmed applications. One approved batch runs at roughly one role per minute while Chrome is running and pairing remains valid. Restart clears waiting work. There is no always-on background service. Evaluate recovery, safe deduplication across devices, and stale attempts before increasing volume.
5. Verify contact imports and job-specific outreach in a test mailbox. Gmail metadata sync is currently mocked; the authenticated live mailbox path still needs an authorized test account. Check opt-outs and duplicates. Review data retention, account isolation, backups and dependency security before a wider launch.

## Practical debugging

If the dashboard shows the older pairing path, inspect chrome://extensions for duplicate copies and reload the extension and page. Verify the exact dashboard origin, manifest 0.8.0 and a fresh Chrome profile. Use the service worker inspector for sanitized state transitions only. Never export raw session storage. Treat an uncertain submission as pending review.
