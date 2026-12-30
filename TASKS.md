# HirePilot product work

Updated 30 December 2026. Scope follows the user's priority list. The public board catalog stays at 107 while product workflows are completed.

## Priority status

1. **Dashboard controls and responsive audit — locally verified.** The synthetic dashboard suite visits all nine routes and covers job CRUD/search/filter/sort, discovery and saved searches, recruiter templates and imports, outreach pagination and follow-up tracking, evidence drafting, local AI compose/rewrite, resume text export and print, application review, queue controls, profile extraction, encrypted backup and restore, PDF remember/forget, reminders, and settings. Tests found and fixed a restore dialog submit-handler collision and the missing recruiter CSV template. Chrome device emulation checked onboarding at 320, 360, and 390 px and all nine routes at 390 px; no horizontal overflow was found. Real Google consent and native OS file-picker behavior still need the user's environment.
2. **Recruiter workflow — core paths implemented and mocked.** Contact import, recruiter/role matching, opt-out blocks, personalized drafts, manual sent/replied tracking, metadata-only reply suggestions, and follow-up eligibility are covered. Gmail follow-ups require a per-message confirmation; mail-app follow-ups require manual sent confirmation. No real message was sent. Live Gmail access remains unverified without credentials.
3. **Gmail OAuth — implementation ready for credentialed verification.** The browser requests a Google Web client ID and keeps Gmail tokens in memory. Sending and metadata-only sync use separate scopes. The exact Google setup, OAuth verification status, and a test mailbox remain external requirements.
4. **Discovery with the dashboard closed — verified locally for all 107 boards.** The Compose worker queues all 107 boards at startup and every 24 hours. The live PostgreSQL store has 107 fresh snapshots and 7,181 normalized listings; Redis has no queued or pending refresh entries. An oversized Ashby response now retries without its optional compensation field and stays within the 15 MB cap. The Cloudflare Worker has a daily cron handler for its prioritized non-global board subset; production D1 and the Cloudflare account are not connected here.
5. **Supported application workflow — controlled fixtures verified.** Approval, one-at-a-time dispatch, recovery, conservative form filling, uncertain-answer review, duplicate prevention, and receipt-based status are covered. Chrome for Testing passed the isolated synthetic ATS fixture. No real application was submitted.
6. **PostgreSQL + Redis — verified.** App, worker, PostgreSQL 17, and Redis 7.4 are healthy on Colima. The service-backed Python suite ran 27 tests with zero skips, covering schema/snapshots, concurrency, cache, rate limits, stream reclaim, retries, recovery, and the oversized Ashby fallback.
7. **Visual design and onboarding — locally reviewed.** The dark dashboard and responsive layout were reviewed in real Chrome at desktop and emulated mobile sizes. All nine routes fit a 390 px viewport without horizontal overflow; the onboarding page also fits at 320 and 360 px. A physical phone and everyday Chrome profile were not available for review.
8. **Git identity and repository hygiene — committed locally.** Repository-local identity is `Raghav Chauhan <chauhanraghav215@gmail.com>`. The unpublished root commit author was corrected and the product work is committed locally. No remote is configured and nothing was published.
9. **Zero-cost deployment — local stack verified; hosted setup awaits external access.** Compose runs on Colima with no managed database subscription. The Cloudflare Worker path has static checks but no D1 binding or live account. Production deployment and publication were not run.
10. **Reports — current.** This file and `TEST-REPORT.md` reflect the latest test and live-store results.

## Current verification

- `npm run build`: passed. `npm test`: 65 passed, zero failed or skipped; generated Worker and account-isolation checks passed.
- `Verify.command` created/used the project `.venv`; its Python suite ran 27 tests with 25 passed and 2 optional service skips when test URLs were unset. With PostgreSQL and Redis test URLs set, the dependency-complete container suite ran 27/27 with zero skips. System Python still lacks `openpyxl`; use `Verify.command` for the complete project environment.
- Chrome for Testing 159.0.8154.112: isolated fixture passed pairing, PDF attachment, one controlled receipt, duplicate rejection, and request blocking.
- Dashboard browser review: nine routes at 390 px had no horizontal overflow; onboarding also passed at 320 and 360 px.
- Live discovery: 107/107 catalog snapshots refreshed in the last 30 minutes; the public-data store contained 7,181 normalized postings. The `/api/jobs` dashboard lookup returned the `ashby/openai` fallback payload from Redis (HTTP 200, 14.4 MB). Redis queue and pending counts were zero after the pass.
- No real email, application, hosted deploy, or external publication occurred.

## External steps still needed

1. Supply a Google OAuth Web client ID and confidential client secret, authorize the deployed origin and `/auth/callback`, and provide a test mailbox. Gmail scope verification may be required before general use.
2. Supply Cloudflare account and D1 identifiers, a production origin, and a Cloudflare API token through the protected GitHub production environment before the hosted deployment can be dry-run or deployed.
3. Authorize repository remote selection and GitHub publication separately. There is no configured remote and no publication has happened.
