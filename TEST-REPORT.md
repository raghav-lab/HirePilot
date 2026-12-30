# Verification report | 30 December 2026

HirePilot 0.8.0 was checked in the active Mac workspace. Tests used synthetic user/application data and a loopback ATS fixture. A separate live ATS check read public job JSON only. No real application or email was sent.

## Automated and local checks

| Check | Result |
| --- | --- |
| `bash Verify.command` | Passed. TypeScript and esbuild completed; npm audited 57 locked packages with zero vulnerabilities. |
| Node suite | **52 passed, zero failed.** Includes matching, salary/eligibility, dashboard, encryption, hosted accounts, email metadata suggestions, form checks, multi-step pause/resume, queue, PDF attachment, receipts and the synthetic Chrome extension integration. The dashboard test visited all nine current navigation routes, checks the daily automatic discovery cadence, and verifies deadline reminders. |
| Python suite through `Verify.command` | **25 ran: 23 passed, 2 optional-service tests skipped.** The skips require explicit PostgreSQL and Redis integration URLs. The run included request bounds, salary-period validation, loopback security, fallback rate limiting, discovery and worker retry cases. |
| Generated hosting worker | Passed account isolation, stale-write rejection, account deletion confirmation, streamed body limits and ATS request size checks. |
| Docker Compose build/runtime | Built the API and worker images with Colima. PostgreSQL 17, Redis 7.4, API and worker became healthy. Migrations 1 and 2 were applied. Only the API is published on `127.0.0.1:9031`. |
| PostgreSQL + Redis integration | **25 passed, zero skipped** with both services enabled. Coverage includes migrations/indexes, concurrent snapshot updates, salary-period search, cache reuse, shared rate-limit concurrency, Redis pending-job reclaim, bounded retry/recovery and dead-letter behavior. |
| Service failure checks | Stopping Redis left database-backed reads available; Redis recovery restored the shared cache/limiter. Stopping PostgreSQL left dashboard GETs available and returned 503 for stored search; database recovery restored search. |
| ATS board availability | `npm run verify:boards -- --update`: **107/107** public Lever, Greenhouse and Ashby endpoints returned valid job JSON and each had open listings. The observed total was **7,185** postings. This check added Drivetrain from its public Lever board and recorded it as India-wide, not early-career. Catalog counts and check dates were updated for 30 December; availability can change. |
| Load benchmark | A matched Compose-backed cache-off/on pair completed 560 requests per mode with zero failures. Throughput, p50/p95/p99, CPU, RSS, and avoided fixture calls are recorded with scope limits in [BENCHMARKS.md](BENCHMARKS.md). This paced workload does not establish production capacity. |
| Chrome form fixture | Chrome for Testing 159.0.8154.112 ran in a disposable profile with synthetic records. The extension rejected an unpaired queue request, paired, attached the synthetic PDF, produced one fixture receipt, rejected a duplicate and blocked non-fixture requests. The fixture used a temporary extension copy with only its local test origin changed; the shipped allowlist was not broadened. No real employer page or profile was used. |
| Live employer preview | Repeated in an isolated Chrome profile in this workspace. Two ION India 2027 application pages each showed 35 visible controls, including two dropdowns and 22 textareas, plus CAPTCHA and declarations. AiPrise showed no form; Stripe showed job-search controls. Nine non-GET requests were blocked. No profile was shared and no form was filled or submitted. |
| Gmail synchronization | Mocked metadata API tests passed. They verify header-only suggestions, no message-send request and no application status changes. No live mailbox was connected. |
| Dependency audit | `npm audit` reported zero vulnerabilities. A fresh `pip-audit --local` run over the installed environment, including transitive packages, found no known vulnerabilities. This result is time-bound. |
| Packaging/privacy | Hosted extension archive had the expected eight extension files and manifest 0.8.0. The local scan found no `.env`, private keys, resume/PDF, vault export or personal contact list. `examples/contacts.csv` is synthetic and uses reserved example domains. |
| CI/deployment | Workflow YAML parses and the local deployment config test verifies D1-only config generation without serializing secrets. A local Git `main` branch exists but has no remote or commit; GitHub Actions has not run from this workspace. No production deployment was performed. |

## Limits and external verification boundary

The browser preview was read-only. It did not fill profile data, solve CAPTCHA, accept declarations, click employer submission, or test employer multi-step transitions. Synthetic fixtures cover supported native controls and ensure unknown/custom fields, questions and states pause for review. The current extension deliberately does not guess radio/checkbox answers, consent or custom widgets.

The route smoke test visits all nine current sidebar destinations, but this is not a complete button-by-button audit. The user-facing audit remains open for deeper form and control checks in each route.

The user’s everyday Chrome profile and physical mobile devices were not tested. OAuth, live D1/R2 storage and account deletion were not exercised against production resources. Gmail OAuth and synchronization need an authorized test mailbox. The all-board check verifies public ATS responses and open-role counts, not role eligibility, freshness beyond check time, or 2027 graduate status. No real application or email was sent.

See [SECURITY-PRIVACY.md](SECURITY-PRIVACY.md) for the threat boundaries and remaining risks, and [PROGRESS.md](PROGRESS.md) for milestone status.
