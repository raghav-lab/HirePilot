# HirePilot

HirePilot is a privacy-conscious job search workspace for tracking roles, reviewing matches, managing recruiter conversations, and preparing applications. It combines a dark dashboard with a read-only public job discovery service and an optional Chrome extension for controlled application workflows.

> **Status:** this public portfolio repository is [raghav-lab/HirePilot](https://github.com/raghav-lab/HirePilot). Local product and service checks are documented in [TEST-REPORT.md](TEST-REPORT.md); GitHub Actions completed successfully for commit `e2c7662`. No hosted deployment has been activated. Remote FastAPI Google sign-in is implemented but needs the OAuth client and credentialed verification; Gmail and Cloudflare also need account configuration. Heroku deployment remains gated on active student credits and an explicit manual dispatch.

## Dashboard

These screenshots were captured locally with synthetic names, job history, and recruiter fixtures. They do not show a real applicant profile or mailbox.

![HirePilot overview dashboard](docs/screenshots/dashboard-overview.png)

| Application tracking | Recruiter outreach |
| --- | --- |
| ![Applications view](docs/screenshots/applications.png) | ![Recruiter outreach view](docs/screenshots/recruiter-outreach.png) |

## Features

- **Job discovery:** shared catalog of 107 verified Lever, Greenhouse, and Ashby boards; matching, saved searches, filters, and refresh controls.
- **Application tracking:** saved, needs review, approved, submitted, interview, and other outcomes are distinct states. A click alone does not mark an application submitted; evidence is required.
- **Application assistant:** pairs with the Chrome extension, previews visible supported forms, fills verified answers, and keeps uncertain answers, login, CAPTCHA, consent, and unsupported controls in human review.
- **Recruiter workflow:** import and edit contacts, block opt-outs, match recruiters to relevant openings, generate personalized drafts, record sent/replied states, and track follow-ups.
- **Gmail integration:** separate OAuth flows for send and read-only message-header tracking. Sending requires recipient and message review. Metadata sync does not read message bodies.
- **Private workspace:** profile data stays in the encrypted browser vault. Cloud storage, when configured, stores client-encrypted vault data. Public job cache data is separate.
- **Remote FastAPI sign-in:** production mode uses Google OpenID Connect, short-lived state/nonce/PKCE cookies, and revocable PostgreSQL sessions. The API stores the Google subject and a hash of each session token. The encrypted profile vault stays in browser storage, namespaced by account; login does not request Gmail access.
- **Background refresh:** the local Docker worker refreshes all 107 boards every 24 hours while the host runs. An opt-in daily GitHub Actions workflow publishes the 107 board snapshots and freshness markers to private Cloudflare R2; the Worker streams large cached feeds without parsing them into D1 rows.
- **Hosted boundaries:** Cloudflare serves public board data and Google-authenticated encrypted vault storage. It does not host the local FastAPI/Ollama resume and AI endpoints; the local PostgreSQL/Redis worker is a separate option.
- **Responsive dashboard:** nine destinations, compact mobile navigation, onboarding, keyboard search, and accessible status messaging.

## Technology

| Area | Technology |
| --- | --- |
| Dashboard | React 19, TypeScript, JavaScript, CSS |
| Local service | Python 3, FastAPI, optional PostgreSQL 17 and Redis 7.4 |
| Browser workflow | Chrome Manifest V3 extension |
| Hosted workspace | Cloudflare Workers, D1, private R2, static Worker assets |
| Scheduled hosted refresh | GitHub Actions, Wrangler R2 object uploads |
| Testing | Node test suites, Python unittest, Chrome for Testing, controlled ATS fixtures |
| Local containers | Docker Compose; Colima is a zero-cost Docker Engine option on macOS |

## Architecture

```mermaid
flowchart LR
  User[Applicant] --> Browser[Dashboard in Chrome]
  Browser -->|local workspace| API[FastAPI on 127.0.0.1:9031]
  Browser -->|remote API| OIDC[Google OIDC sign-in]
  OIDC --> API
  API --> Cache[Process cache]
  API --> PG[(PostgreSQL public job snapshots)]
  API -->|user IDs and session hashes| PG
  API --> Redis[(Redis cache and refresh queue)]
  Redis --> Refresh[Local background worker]
  Refresh --> PG
  Browser -->|hosted workspace| CF[Cloudflare Worker and static assets]
  CF --> D1[(D1 sessions and encrypted vault)]
  CF --> R2[(Private R2 board snapshots)]
  Actions[Scheduled GitHub Actions] -->|refreshes all 107 boards| R2
  Actions -->|public GET| ATS[Lever · Greenhouse · Ashby]
  API -->|read-only public GET| ATS
  CF -->|read-only public GET| ATS
  Browser -->|approved supported form flow| Extension[Chrome extension]
  Extension --> ATS
  Browser -->|user-authorized scopes| Gmail[Gmail API]
```

The local FastAPI mode works without PostgreSQL or Redis. Docker adds durable public-job snapshots and an independent refresh worker. The Cloudflare path is a hosted workspace using D1 for sessions and encrypted vault data, and R2 for public job snapshots. GitHub Actions publishes the daily feed snapshots outside the request-serving Worker. Read [ARCHITECTURE.md](ARCHITECTURE.md) for the data boundary and runtime details.

## Database design

### Local PostgreSQL discovery cache

| Table | Key and contents |
| --- | --- |
| `hirepilot_schema_migrations` | Applied numbered migration versions. |
| `hirepilot_board_snapshots` | `(provider, board_slug)` primary key; public ATS JSON plus fetched and expiry times. |
| `hirepilot_discovered_jobs` | `(provider, board_slug, provider_job_id)` primary key; normalized title, location, employment type, salary, posted time, apply URL, fetch time, and search vector. Cascades when its snapshot is replaced. |

Indexes cover expiry, full-text search (GIN), salary/currency/period, posting time, and location. Redis is a hot cache and refresh queue, not the durable source of job records. These services do not store applicant profile or resume data.

### Remote FastAPI accounts

`hirepilot_users` stores an opaque Google subject and account UUID. `hirepilot_sessions` stores only SHA-256 session-token hashes, account UUIDs, and expiry times. PostgreSQL never receives the browser profile, resume, contact list, or Gmail token. Local loopback mode does not require OAuth; the Heroku release phase applies the additive account migration before starting remote Google authentication.

### Hosted Cloudflare D1

The Wrangler Worker uses `sessions` for expiring session records, `vaults` for revisioned client-encrypted vault ciphertext, and retains `boards` for backward-compatible small public snapshots. New hosted snapshots live in a private R2 bucket as `boards/{provider}/{slug}.json`; a small `meta/{provider}/{slug}.json` sidecar records freshness. The Worker streams fresh R2 bodies and never parses the large board JSON in the request path. D1 is not connected to local PostgreSQL or Redis.

## Installation

### Run the dashboard on macOS

1. Download or clone this repository and open its folder.
2. Run `bash Start.command` from Terminal.
3. Open `http://127.0.0.1:9031` if it does not open automatically.
4. Create a local private workspace before entering personal profile data.

This mode needs Python 3.10+ and installs Python dependencies into the ignored `.venv` folder. It requires no Node runtime, database service, OAuth credential, or paid service. The local process cache lasts only while the service is running.

### Optional persistent local discovery

Install Docker Engine and Docker Compose, then run:

```sh
docker compose up --build
```

The API is published only on `127.0.0.1:9031`; PostgreSQL and Redis remain private to the Compose network. See [DEPLOYMENT.md](DEPLOYMENT.md) for service behavior and the zero-cost Colima setup. Do not expose the default Compose credentials on a shared host.

### Load the Chrome extension

In a separate Chrome profile, open `chrome://extensions`, enable Developer mode, choose **Load unpacked**, and select the `extension` folder. Keep the unpacked folder on disk and use a controlled test form for submission tests. The extension only handles supported portals and asks for human review when a form is uncertain.

### Develop and verify

Use Node.js 22+ and run:

```sh
bash Verify.command
```

The command installs locked Node/Python dependencies in local environments, builds the React overview, and runs the project checks. For a service-backed PostgreSQL/Redis run, follow the test setup in [TEST-REPORT.md](TEST-REPORT.md); do not treat tests that lack service URLs as integration coverage.

## Verified benchmarks

The 30 December 2026 synthetic Compose comparison used PostgreSQL 17 and Redis 7.4. Ten paced Locust users ran 560 requests per sample against loopback-only fixtures. No employer, profile, resume, mailbox, application, or email was used.

| Cache | Throughput | p50 | p95 | p99 | Failures | Repeated synthetic upstream calls avoided |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Off | 18.95 req/s | 42 ms | 68 ms | 74 ms | 0 / 560 | 0% |
| On | 18.96 req/s | 17 ms | 27 ms | 31 ms | 0 / 560 | 99.73% |

This is a cache comparison, not a capacity claim. The run was paced around 19 requests/second, and its p99 is sample-sensitive. See [BENCHMARKS.md](BENCHMARKS.md) for the full method, host-only pairs, memory and CPU measurements.

## Test results

Latest recorded verification in [TEST-REPORT.md](TEST-REPORT.md):

- Node test runner: **65 passed, 0 failed, 0 skipped**; the full `npm test` command also passed its direct suites and Cloudflare route checks.
- Python dependency audits: no known vulnerabilities reported for base or load-test requirements.
- Dashboard audit: nine destinations and the reported workflows were exercised with synthetic data. Mobile browser emulation covered 320, 360, and 390 px onboarding widths and all nine routes at 390 px with no horizontal overflow.
- Chrome for Testing: controlled extension fixture passed pairing, PDF attachment, one synthetic receipt, duplicate rejection, and request blocking.
- PostgreSQL + Redis: see the current service-backed result in [TEST-REPORT.md](TEST-REPORT.md); `Verify.command` without service URLs reports four optional service skips.
- Python: **41 tests** in the current suite; the default run has four optional service skips. The latest service-backed PostgreSQL/Redis run passed all 41 with zero skips.
- Local scheduled discovery: **107/107** snapshots refreshed, with 7,181 normalized public postings at the 30 December recorded check. R2 upload tests exercise the full catalog with synthetic fixtures; no live Cloudflare upload has been performed.
- No real email was sent, no real application was submitted, and no Cloudflare or Heroku deployment was performed. The public GitHub repository is the portfolio publication.

These results describe the recorded environment and checks. The hosted Worker shard test uses mocked ATS and D1 services; it is not a live Cloudflare execution result.

## Current limitations

- No Cloudflare account, D1 database, R2 bucket, production origin, or OAuth client is configured here. GitHub Actions completed the full check workflow for commit `e2c7662`; no hosted service is deployed.
- Scheduled GitHub Actions is best effort and can be delayed or missed. Its writer stays inert until `ENABLE_CLOUDFLARE_REFRESH=yes`. The local mock suite covers all 107 R2 object pairs and a large streamed response, but no live upload or Worker execution is verified. Fresh R2 snapshots are used for 36 hours; stale/missing data falls back to the Worker live route, whose upstream body is capped at 12 MB.
- Cloudflare hosting does not include local FastAPI/Ollama endpoints or the local PostgreSQL/Redis refresh worker. Unsupported resume formats may need pasted text; local AI compose/rewrite requires the loopback service and Ollama.
- Cloudflare R2 Standard has a free allowance of 10 GB-month, 1 million Class A operations, 10 million Class B operations, and free egress. These are account-level quotas and can change; monitor existing account usage and do not enable a paid plan.
- Heroku's student credit, when activated, covers at most $13/month for 24 months. The planned Eco/Postgres/Redis stack costs exactly $13/month with no headroom. Remote FastAPI authentication is implemented but has not been configured or verified against live Google OAuth or a hosted service. No resource is provisioned by this repository.
- Gmail requires a Google OAuth Web client, authorized origin and callback, consent-screen setup, and a test mailbox. Google may require verification for wider use of Gmail scopes.
- Chrome must remain open for its application queue. CAPTCHA, login, consent, missing answers, uncertain answers, and unsupported forms require manual action.
- Native OS file pickers, physical mobile devices, live OAuth consent, and sending to a real mailbox were not tested.
- The 107-board catalog is a set of verified public ATS feeds; it does not guarantee every listing is current, eligible, or relevant.

## Project notes

- [TASKS.md](TASKS.md) — current milestone status.
- [HANDOVER.md](HANDOVER.md) — product and workflow handoff.
- [SECURITY-PRIVACY.md](SECURITY-PRIVACY.md) — data map and security review.
- [DEPLOYMENT.md](DEPLOYMENT.md) — local and hosted setup, including the consolidated external setup requirements.
- [TEST-REPORT.md](TEST-REPORT.md) — detailed checks and their boundaries.
- [BENCHMARKS.md](BENCHMARKS.md) — reproducible synthetic benchmark results.
