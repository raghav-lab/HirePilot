# HirePilot

HirePilot is a privacy-conscious job search workspace for tracking roles, reviewing matches, managing recruiter conversations, and preparing applications. It combines a dark dashboard with a read-only public job discovery service and an optional Chrome extension for controlled application workflows.

> **Status:** local product and service checks are documented in [TEST-REPORT.md](TEST-REPORT.md). No production deployment or public GitHub repository exists yet. Gmail and hosted Cloudflare setup require account credentials and user-controlled configuration.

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
- **Background refresh:** the local Docker worker refreshes all 107 boards every 24 hours while the host runs. The Cloudflare Worker is configured for five staggered daily shards covering all 107 catalog entries; see [deployment limits](DEPLOYMENT.md#cloudflare-worker-path).
- **Responsive dashboard:** nine destinations, compact mobile navigation, onboarding, keyboard search, and accessible status messaging.

## Technology

| Area | Technology |
| --- | --- |
| Dashboard | React 19, TypeScript, JavaScript, CSS |
| Local service | Python 3, FastAPI, optional PostgreSQL 17 and Redis 7.4 |
| Browser workflow | Chrome Manifest V3 extension |
| Hosted workspace | Cloudflare Workers, D1, static Worker assets |
| Testing | Node test suites, Python unittest, Chrome for Testing, controlled ATS fixtures |
| Local containers | Docker Compose; Colima is a zero-cost Docker Engine option on macOS |

## Architecture

```mermaid
flowchart LR
  User[Applicant] --> Browser[Dashboard in Chrome]
  Browser -->|local workspace| API[FastAPI on 127.0.0.1:9031]
  API --> Cache[Process cache]
  API --> PG[(PostgreSQL public job snapshots)]
  API --> Redis[(Redis cache and refresh queue)]
  Redis --> Refresh[Local background worker]
  Refresh --> PG
  Browser -->|hosted workspace| CF[Cloudflare Worker and static assets]
  CF --> D1[(D1 sessions, encrypted vault, board cache)]
  API -->|read-only public GET| ATS[Lever · Greenhouse · Ashby]
  CF -->|read-only public GET| ATS
  Browser -->|approved supported form flow| Extension[Chrome extension]
  Extension --> ATS
  Browser -->|user-authorized scopes| Gmail[Gmail API]
```

The local FastAPI mode works without PostgreSQL or Redis. Docker adds durable public-job snapshots and an independent refresh worker. The Cloudflare path is a separate hosted workspace using D1; it does not run PostgreSQL or Redis. The extension requires Chrome to remain open for its queue. Read [ARCHITECTURE.md](ARCHITECTURE.md) for the data boundary and runtime details.

## Database design

### Local PostgreSQL discovery cache

| Table | Key and contents |
| --- | --- |
| `hirepilot_schema_migrations` | Applied numbered migration versions. |
| `hirepilot_board_snapshots` | `(provider, board_slug)` primary key; public ATS JSON plus fetched and expiry times. |
| `hirepilot_discovered_jobs` | `(provider, board_slug, provider_job_id)` primary key; normalized title, location, employment type, salary, posted time, apply URL, fetch time, and search vector. Cascades when its snapshot is replaced. |

Indexes cover expiry, full-text search (GIN), salary/currency/period, posting time, and location. Redis is a hot cache and refresh queue, not the durable source of job records. These services do not store applicant profile or resume data.

### Hosted Cloudflare D1

The Wrangler Worker uses `sessions` for expiring session records, `vaults` for revisioned client-encrypted vault ciphertext, and `boards` for public ATS cache snapshots. D1 is not connected to the local PostgreSQL/Redis stack. The current hosted cache has a per-row size limit; oversized board data may be skipped rather than partially reported as fresh.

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

- Node: **65 passed, 0 failed, 0 skipped**.
- Dashboard audit: nine destinations and the reported workflows were exercised with synthetic data. Mobile browser emulation covered 320, 360, and 390 px onboarding widths and all nine routes at 390 px with no horizontal overflow.
- Chrome for Testing: controlled extension fixture passed pairing, PDF attachment, one synthetic receipt, duplicate rejection, and request blocking.
- PostgreSQL + Redis: **27 passed, 0 skipped** with both services running.
- Python: **27 passed, 0 skipped** in the service-backed run. `Verify.command` without service URLs reports two optional integration skips.
- Local scheduled discovery: **107/107** snapshots refreshed, with 7,181 normalized public postings at the recorded check.
- No real email was sent, no real application was submitted, and no hosted deployment or external publication was performed.

These results describe the recorded environment and checks. The hosted Worker shard test uses mocked ATS and D1 services; it is not a live Cloudflare execution result.

## Current limitations

- No Cloudflare account, D1 database, production origin, or OAuth client is configured here. The GitHub repository has not been created and the initial push has not happened.
- Hosted cron is now split into five daily invocations and covers all 107 catalog entries in local mock tests. It uses all five Cron Trigger slots allowed on a Free account; existing triggers in that account may prevent this configuration. Cloudflare Free allows 10 ms CPU per cron invocation and D1 rows up to 2 MB. A known large Ashby board response exceeds the current cache-row threshold, so the hosted schedule cannot yet claim all 107 snapshots were stored successfully. This needs a real Free-account run and, if required, a chunked cache design.
- Cloudflare D1 and Worker quotas can change; no paid resource is required or enabled by this repository. Verify current plan limits before deployment.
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
