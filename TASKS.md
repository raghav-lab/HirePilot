# HirePilot product work

Updated 31 December 2026. Keep the catalog at 107 while finishing product, reliability, and deployment work.

## Priority status

1. **Dashboard audit — synthetic workflow coverage passed.** The dashboard tests visit all nine destinations and exercise job CRUD/search/filter, saved searches, recruiter imports and editing, outreach pagination, follow-ups, draft generation, resume tools, application review, queue controls, reminders, settings, encrypted backup/restore, and pairing. Previous audits fixed the restore submit handler and missing recruiter CSV template. Chrome emulation covered all routes at 390 px and onboarding at 320, 360, and 390 px without horizontal overflow. Native file pickers and real Google consent remain unverified.
2. **Recruiter workflow — implemented and mocked.** Import, deduplication, role matching, opt-out suppression, personalized drafts, manual sent/replied tracking, header-only Gmail reply suggestions, and follow-up eligibility are implemented. No real email was sent. Gmail requires the user's OAuth client and test mailbox for live verification.
3. **Google OAuth — implementation complete; live consent pending.** FastAPI remote sign-in uses code exchange, state, nonce, PKCE, verified ID tokens, seven-day revocable sessions, and PostgreSQL-backed account IDs. The browser vault remains encrypted and keyed by the authenticated account. FastAPI login requests only `openid email`; Gmail send and metadata scopes remain separate. Synthetic tests cover verification, account separation, and logout. Live Google credentials and consent are still required.
4. **Scheduled discovery — local service verified; hosted writer prepared and opt-in gated.** The local worker processes all 107 boards every 24 hours while Compose services run. The hosted design uses daily GitHub Actions to fetch all boards and write private R2 data and freshness objects, but it is inert until `ENABLE_CLOUDFLARE_REFRESH=yes`. Local tests cover all 107 object pairs, the 14 MB streaming path, per-board preservation on failures, and freshness expiry. No Cloudflare R2 account is connected, so hosted operation and size are not live verified. The GitHub schedule can be delayed or missed; data older than 36 hours falls back to the Worker live path.
5. **Application workflow — controlled fixtures passed.** Pairing, approval, one-at-a-time dispatch, bounded recovery, conservative form filling, duplicate prevention, and receipt-based confirmation are covered. Unknown answers, login, CAPTCHA, consent, and uncertain submission outcomes remain manual review. No real application was submitted.
6. **PostgreSQL + Redis — verified with both services active.** The dependency-complete Python suite ran the full service-backed set with zero skips against PostgreSQL 17 and Redis 7.4, including Google account migrations and session isolation. `Verify.command` without service URLs has optional service integration skips.
7. **Visual design and onboarding — locally reviewed.** The dark dashboard was reviewed in Chrome at desktop and emulated mobile widths; all nine destinations fit 390 px and onboarding fits 320/360/390 px. A physical phone was unavailable.
8. **GitHub — public portfolio repository and CI verified.** `raghav-lab/HirePilot` is public and unauthenticated GitHub API and web requests both return it successfully. Commit `e2c7662` passed all Actions checks, including service-backed PostgreSQL/Redis tests, audits, build, load smoke, and Docker build. The previous runner queue has cleared.
9. **Deployment — prepared, not activated.** Heroku is gated behind user-confirmed active student credits, Google OAuth secrets, and a manual workflow. The planned stack costs exactly $13/month before credit: Eco $5, Essential-0 Postgres $5, Mini Key-Value Store $3. No headroom. The Cloudflare Free route uses Workers, D1, and Standard R2 within published free allowances; it requires account resources and credentials. Neither path has been provisioned or deployed.
10. **Documentation — current.** README, architecture, deployment, privacy, benchmarks, test report, tasks, handover, and `.env.example` describe remote authentication, Google configuration, R2 opt-in, verified synthetic checks, and current hosted limitations. No live OAuth or deployment results are claimed.

## Current verification

- `bash Verify.command`: passed. It builds the React overview, runs npm audit (0 vulnerabilities in 57 packages), Node checks, Python unittest discovery, and the generated Worker check. Python ran 41 tests with four optional PostgreSQL/Redis skips because service URLs were unset.
- Python integration: PostgreSQL 17 and Redis 7.4 were active; `HP_TEST_DATABASE_URL` and `HP_TEST_REDIS_URL` were set in an ephemeral Python 3.13 test container; 41 passed with zero skips.
- The R2 mock test verifies exact catalog coverage, each data object followed by its freshness sidecar, and no overwrite when fetching fails. This is not a live Cloudflare execution.
- Python dependency audits report no known vulnerabilities in base or load-test requirements. The Cloudflare deploy workflow now runs PostgreSQL/Redis-backed tests and both dependency audits before any manually authorized deployment.
- No real application was submitted, no email was sent, and no deployment was performed.

## External actions

See [DEPLOYMENT.md](DEPLOYMENT.md#one-time-setup-checklist) for the combined Cloudflare, Google OAuth, Heroku credit, and deployment steps. Never put secret values in chat, source files, workflow logs, or Git history.
