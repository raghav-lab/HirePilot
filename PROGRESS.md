# HirePilot progress | 30 December 2026

## Production-readiness milestone

### Completed and verified

- **Infrastructure:** installed and started Docker Engine and Compose through Colima on macOS. The four-service Compose stack (FastAPI, PostgreSQL 17, Redis 7.4, refresh worker) built and reached healthy status. The API is published only on `127.0.0.1:9031`; database and Redis remain private.
- **PostgreSQL/Redis:** migrations 1 and 2 applied. The Compose-backed Python suite passed all 25 tests with both services enabled. Tests cover schema/indexes, normalized salary searches, concurrent snapshot writes, cache reuse, Lua rate-limit concurrency, stream reclaim, bounded retries and dead-letter behavior. Redis and PostgreSQL restart checks confirmed fallback and recovery.
- **Discovery:** expanded from 101 to 107 public Lever, Greenhouse and Ashby boards. The 30 December read-only check returned valid jobs from 107/107 boards, with 7,185 current open listings. New boards include Hevo Data and SuperApp (India early-career), Meesho, Sarvam AI and Razorpay (India-wide), and Drivetrain (India-wide; not labeled early-career). Hevo’s current Associate SDE posting explicitly mentions freshers. The catalog check updates the observed listing counts and verification date. The catalog is not proof that every company has a 2027 graduate opening. The overview’s automatic full-catalog scan now waits 24 hours after a scan while the unlocked dashboard is open; manual refresh remains available.
- **Matching and salary:** ranking still boosts explicit matching graduation year, early-career wording, India location and relevant skills. Currency and normalized salary period are separate, so annual and monthly values are not directly compared. Remote-country, experience and joining-date checks remain active. Undisclosed pay stays a review signal unless the user opts in.
- **Chrome 0.8.0:** Chrome for Testing 159.0.8154.112 passed the isolated synthetic fixture: unpaired rejection, pairing, PDF attachment, one fixture receipt, duplicate prevention and external-request blocking. Node fixtures also cover dynamic/multi-step pause-resume. Supported fields use saved facts and exact native dropdown choices. Unsupported controls, CAPTCHA, consent, login and unknown questions stop for review. Employer preview remains read-only and made no application submission.
- **Resume and dashboard:** local extraction supports PDF/DOCX/text and spreadsheet imports with size/page/entry bounds. The React overview builds successfully; the dashboard board picker now reports the configured board count and distinguishes India-wide from early-career/2027 boards. Existing responsive styles and empty/error states remain covered by the dashboard suite.
- **Discovery and reminders:** full-catalog overview refresh is throttled to once per 24 hours while the unlocked dashboard is open, with manual refresh available. Job records now accept application deadlines, and the existing reminders panel lists both deadlines and follow-ups.
- **Email:** Gmail metadata synchronization remains a header-only suggestion path. Synthetic tests confirm it does not send mail or change application status. No real mailbox was connected.
- **Security:** D1/R2 account, vault and ATS proxy handlers now enforce streamed JSON byte limits, even without a `Content-Length` header. Hosted account deletion requires a typed confirmation; synthetic tests cover deleting one account’s vault and all sessions. Added [SECURITY-PRIVACY.md](SECURITY-PRIVACY.md) with data map, controls, findings and deployment limits.
- **Dependency security:** npm audit reported zero vulnerabilities; a fresh local `pip-audit` over the installed Python environment (including transitive packages) reported no known vulnerabilities. Python requirements remain pinned but not hash-locked.
- **Performance:** added CPU sampling to the Locust harness. A matched Compose-backed pair completed 560 requests per mode with zero failures. Cache-off/on results: 18.95/18.96 req/s, p50 42/17 ms, p95 68/27 ms, p99 74/31 ms; API average CPU 15.16%/4.48%, peak RSS 136.62/69.73 MB, and 99.73% of repeat fixture calls avoided with caching. This is one paced comparison, not a capacity claim; full method and caveats are in [BENCHMARKS.md](BENCHMARKS.md).
- **Deployment and docs:** Docker/Compose and GitHub workflow files are present. Added [INTERVIEW-PREP.md](INTERVIEW-PREP.md), refreshed architecture and deployment documentation, and expanded ignore rules for local state, benchmark outputs, databases and logs.

### Latest verification

- `bash Verify.command`: passed after the discovery cadence and deadline reminder updates. **52 Node tests passed**; **25 Python tests ran, 23 passed and 2 optional-service tests skipped** because this invocation had no external integration URLs. Generated Worker checks passed, including account isolation, deletion, oversize request rejection and stale-write handling. npm reported zero vulnerabilities.
- `npm run test:chrome` with Chrome for Testing 159.0.8154.112: passed in a disposable profile. It verified unpaired rejection, pairing, synthetic PDF attachment, one receipt, duplicate prevention, and request blocking. The harness now picks a free loopback port and substitutes it only in a temporary extension copy, so the shipped origin allowlist remains unchanged.
- `npm run test:chrome:preview-live` with the same isolated browser: passed read-only checks for two ION pages, AiPrise, and Stripe; blocked nine non-GET requests and observed no form submission. See [TEST-REPORT.md](TEST-REPORT.md).
- Compose-backed `python -m unittest discover -s tests`: **25 passed, zero skipped** with PostgreSQL 17 and Redis 7.4.
- `npm run verify:boards -- --update`: **107/107** valid public ATS JSON responses, at least one open role per board, **7,185 listings** at the final check; source snapshots updated for 30 December 2026.
- Dashboard unit coverage visited all nine current sidebar routes. A complete control-by-control audit remains open in [TASKS.md](TASKS.md).

## Remaining work and blockers

- A local Git root commit exists on `main`, but there is no remote. GitHub Actions is configured but has not run on GitHub. No code was pushed publicly. The commit uses a machine-derived `.local` author email; set the intended Git author before pushing if correct attribution matters.
- Cloudflare D1, Google OAuth, R2/platform-host and production credentials are absent. No production deploy or live hosted account deletion was performed.
- Gmail OAuth/API synchronization has mocked test coverage only. A user-controlled test mailbox is needed for live verification; no email was sent.
- The user’s everyday Chrome profile and physical mobile devices were not tested. The existing isolated Chrome and read-only employer preview are synthetic/public checks.
- Employer-specific forms with login, CAPTCHA, consent, custom widgets or missing facts need human review. An uncertain submission remains unconfirmed to avoid duplicate attempts.
- The Chrome fixture and route smoke tests do not establish that every dashboard control works or that every employer portal is supported. See [TASKS.md](TASKS.md) for the remaining feature and audit work.
- Backup/restore, monitoring, alerting, remote authentication, live key rotation and a production incident process remain operator work before any shared deployment.

No real applications or emails were sent. No public release or production deployment was performed.
