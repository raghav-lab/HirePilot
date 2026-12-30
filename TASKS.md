# HirePilot task checklist

Updated 30 December 2026 after reading the project docs and running the local verification script.

## Current audit and verification

- [x] Read `README.md`, `HANDOVER.md`, `TEST-REPORT.md`, `PROGRESS.md`, `ARCHITECTURE.md`, `SECURITY-PRIVACY.md`, `DEPLOYMENT.md`, `BENCHMARKS.md`, `INTERVIEW-PREP.md`, and `AGENTS.md`.
- [x] Inspect the current dashboard, extension, server, hosting adapters, and existing test inventory before changing behavior.
- [x] Re-run `bash Verify.command` after the discovery cadence and deadline reminder updates: build and worker checks passed, 52 Node tests passed, and 25 Python tests ran (23 passed, 2 optional service tests skipped).
- [x] Run `npm run verify:boards -- --update`: 107/107 public ATS endpoints returned valid job JSON and open listings; snapshot updated to 7,185 postings.
- [x] Run `npm run test:chrome` in an isolated Chrome for Testing 159.0.8154.112 profile. The fixture verified pairing, attachment, one receipt, duplicate rejection, and request blocking.
- [x] Visit all nine current dashboard navigation routes in the dashboard test.
- [x] Repeat the four-page read-only live preview. The harness blocked nine non-GET requests and observed no submit event.
- [x] Add an application deadline field and include deadlines alongside follow-ups in the reminders panel; cover record creation and reminder display with synthetic data.
- [ ] Exercise every dashboard button and form in a real browser; add regression coverage for reproducible failures.
- [x] Record synthetic, read-only live, and unavailable external checks separately in `TEST-REPORT.md`.
- [x] Create a local initial Git commit after checking the file list and ignore rules. No remote or public push was configured.

## Product audit

Legend: **Verified** means covered by current source and/or tests in this workspace. **Partial** means a working subset exists, with the listed gaps. **Unverified** means credentials, external access, or broader browser evidence is missing. **Missing** means the requested user-facing workflow is not present as a complete feature.

| Area | Current classification | Evidence and remaining work |
| --- | --- | --- |
| Dashboard and routes | Partial | Nine routes render in the dashboard test. The requested dedicated Inbox, Resume Studio, Interview Prep, Analytics, Notifications, and separate Autofill destinations are not all present as navigation pages; some related actions are embedded in other screens. Audit individual controls in a browser. |
| Job discovery | Partial | Public ATS catalog, manual board search, job filtering, matching, bookmarks/saved searches, and duplicate detection exist. Catalog currently has 107 boards, including the verified Drivetrain Lever board. The overview now auto-refreshes matches once per 24 hours while unlocked and open, with manual refresh available. There is no scan while the dashboard is closed; expanded source coverage remains open. |
| Profile and autofill | Partial | Local PDF/DOCX/TXT extraction with field review and conservative supported-form handling exist. Custom widgets, radio/checkbox answers, CAPTCHA, consent, login, and uncertain facts intentionally go to review. Verify the packaged extension in isolated Chrome. |
| Autopilot | Partial | User-approved batches, limits up to 100, pairing, queue states, pause/cancel, PDF transfer, duplicate guards, and evidence-based receipts exist. It is not an always-on scheduler; queue state is browser-session scoped. Test recovery and failure paths in Chrome. |
| Recruiter outreach | Partial | CSV/XLSX import, contact validation/deduplication, role matching, drafts, Gmail send and header-only sync paths exist. Live OAuth, test-mailbox delivery, opt-outs, scheduled sending, follow-ups, and bounce handling remain unverified or incomplete. |
| Resume Studio | Partial | Resume parsing, job-fit signals, tailoring/draft tooling, and print/text export paths exist. Multiple named versions, formatting-preserving PDF/DOCX export, and submitted-version history need an end-to-end audit. |
| Application tracking | Partial | Saved/review/applied and later stages, notes/history, date filters, evidence recording, application deadlines, and follow-up reminders exist. Gmail suggestions are header-only and require human review; reliable automatic status synchronization is not established. |
| Extra features | Partial | Skill overlap/gaps, exclusions, application deadlines, follow-up reminders, and overview activity are present. Scam indicators, conversion analytics, weekly reports, and referral management need a source-level and UI audit. |
| Security and deployment | Partial | Local encrypted vault, loopback API, request bounds, account-isolation tests, and deployment configs exist. Live OAuth/hosted storage, backup restore, monitoring, and production configuration have not been verified. Keep local operation at zero cost. |
| Docs and release artifacts | Partial | Architecture, security, deployment, benchmark, interview, handover, and test-report docs exist. A local root commit is present, but no Git remote or GitHub Actions run exists. Set the intended Git author identity before pushing. |

## Next work, in order

1. Complete the button, form, and workflow audit for the current nine routes; report unexercised or external-only controls honestly.
2. Close the highest-impact local workflow gaps found by that audit, with regression tests and documentation.
3. Expand discovery and assess an on-device daily schedule that works without the dashboard remaining open.
4. Harden the end-to-end test harness with synthetic accounts, employer fixtures, and a mock Gmail provider; never submit real applications or send real email during development.
5. Revisit live OAuth, hosted storage, public deployment, and mailbox verification only when user-owned credentials or access are available.

