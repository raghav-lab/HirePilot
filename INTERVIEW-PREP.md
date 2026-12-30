# HirePilot interview preparation

## Project summary

HirePilot is a job-search workspace with a browser dashboard, a Chrome form assistant, and optional local discovery infrastructure. It combines job discovery, profile-based matching, conservative application-form assistance, and status tracking. Its central reliability rule is that a queue attempt, a click, and an employer-confirmed application are different states. An application is not marked confirmed just because a button was clicked.

The development target is a zero-rupee local workflow. PostgreSQL, Redis, Docker, Locust and GitHub Actions are optional or local infrastructure. Cloudflare Free is prepared as the hosted path, with account-level R2 and Actions limits to verify. Heroku's planned Eco + Essential-0 + Mini stack costs exactly $13/month and is viable only while the student's $13 monthly credit is active; it has no headroom and is gated.

## One-minute architecture explanation

The dashboard is mostly browser JavaScript, with a React overview compiled from `src/overview.tsx`. A local FastAPI companion binds to loopback for parsing and public ATS discovery. It can run with only an in-process cache or use PostgreSQL for durable public job snapshots and Redis for hot caching, rate limits and a refresh queue. A separate worker refreshes allowlisted public ATS APIs.

The Chrome Manifest V3 extension pairs with the dashboard for a short time, receives only approved profile fields, and inspects supported employer forms. It fills only recognized fields from saved facts. Unknown questions, custom widgets, login, CAPTCHA and consent stop the flow for review. Receipts or manual evidence are required to move from attempted to confirmed.

The user vault is encrypted in the browser before storage. The Wrangler Cloudflare path stores encrypted ciphertext and account/session metadata in D1. Public ATS snapshots use a private R2 bucket, separate from the encrypted-vault R2 adapter and from local PostgreSQL discovery. A scheduled GitHub Action refreshes the complete catalog and writes a timestamp sidecar per board. The Worker streams fresh R2 JSON rather than parsing large snapshots under a short CPU budget.

## Runtime and data flow

```mermaid
flowchart LR
  UI[Dashboard] -->|loopback API| API[FastAPI]
  UI -->|short approved pairing| Ext[Chrome extension]
  Ext -->|supported employer pages| ATS[Lever, Greenhouse, Ashby]
  API -->|read-only GET| ATS
  API --> Mem[Bounded process cache]
  API --> PG[(PostgreSQL public job snapshots)]
  API --> Redis[(Redis cache, limiter, stream)]
  Redis --> Worker[Refresh worker]
  Worker -->|read-only GET| ATS
  Worker --> PG
  UI -->|encrypted vault| D1[(Wrangler D1)]
  Actions[Scheduled GitHub Actions] -->|daily 107-board refresh| R2[(Private R2 snapshots)]
  CF[Cloudflare Worker] --> R2
  UI -->|platform workspace| R2Vault[(Separate R2 vault adapter)]
```

### Main components

| Component | Main files | Responsibility |
| --- | --- | --- |
| Dashboard | `web/app.js`, `web/automation.js`, `web/discover.js`, `src/overview.tsx` | Profile, discovery, matching, queue review, status history and dashboard views. |
| Vault and resume tools | `web/core.js`, `web/account.js`, `web/files.js`, `web/autopilot.js` | Client-side encryption, local/hosted sync, extraction and optional local encrypted PDF storage. |
| Chrome extension | `extension/manifest.json`, `background.js`, `bridge.js`, `queue.js`, `action.js`, `receipt.js` | Pairing, short-lived job queue, conservative form handling, attachment and receipt evidence. |
| Local service | `server.py`, `discovery.py` | Loopback API, public-board fetching, bounded document parsing, optional local generation, cache/store integration and API rate limits. |
| Refresh worker | `worker.py`, `scripts/refresh_cloudflare_r2.py` | Local Redis-stream refresh or one-shot PostgreSQL pass; scheduled R2 publisher fetches all public ATS board APIs and preserves prior objects on source failures. |
| Hosted paths | `hosting/cloudflare.mjs`, `hosting/accounts.mjs`, `hosting/service.mjs` | D1/Google OAuth Worker, R2 public board cache, and a separate platform-authenticated R2 vault adapter. |
| Verification | `tests/`, `.github/workflows/` | Synthetic form, browser, account, discovery, integration and CI checks. |

## Job discovery and matching

The board catalog has 107 configured Lever, Greenhouse and Ashby boards. A verification script checks that each public endpoint returns valid job data and at least one open role at check time. On 30 December 2026, all 107 returned listings, totaling 7,185 open postings. Drivetrain is included as an India-wide board; its postings are not presumed to be fresher roles. This is a source catalog, not proof that every board has a fresher role. The list can go stale as companies change ATS providers or close postings.

Matching uses explainable signals: skill overlap, role/title relevance, location, pay, graduation batch, employment type, experience and joining-date constraints. The score is a ranking aid, not a probability of selection. A job with unknown salary gets a review signal or is excluded from automated selection unless the user opts in. Salary comparison uses currency and normalized pay period; ₹/year and ₹/month are not compared as if they were the same unit. Internship floors require verified monthly pay.

Duplicate checks use provider/job identity where available and company, role, location or normalized URL for imported and tracked records. Expired or stale board data is bounded by the snapshot expiry policy. The job discovery API exposes title text, location and explicit currency/period salary filters.

## Application safety and status model

The extension starts from a user-approved role and a short pairing grant. The bridge checks expiry and the saved data snapshot. On supported employer pages, it recognizes conservative labels and native text, email, phone, number, URL, select and textarea controls. Native dropdown choices require an exact saved value. It does not invent a missing value, answer a custom prompt, accept a declaration or bypass verification.

File uploads use a selected PDF through the browser’s native upload control. Multi-step support is bounded and can pause for the user to advance. Radio buttons, checkboxes, custom comboboxes, contenteditable fields, passwords, CAPTCHAs, consent and ambiguous controls are sent to manual review. Preview mode inspects the visible form only; it does not access the paired profile or submit.

Status tracking distinguishes saved, selected, review, attempted and confirmed evidence. The form engine’s attempt or submit event is not sufficient confirmation. A detected employer reference/receipt or a user’s manual verification is needed to mark the application as submitted. If the outcome is uncertain, it stays in review and must not be blindly retried.

## Persistence and indexing

The optional PostgreSQL schema is in `storage/migrations/`.

```text
hirepilot_schema_migrations(version, applied_at)

hirepilot_board_snapshots(
  provider, board_slug, payload, fetched_at, expires_at,
  PRIMARY KEY(provider, board_slug)
)

hirepilot_discovered_jobs(
  provider, board_slug, provider_job_id, title, location,
  employment_type, salary_min, salary_max, salary_currency,
  salary_period, posted_at, apply_url, fetched_at, search_vector,
  PRIMARY KEY(provider, board_slug, provider_job_id),
  FOREIGN KEY(provider, board_slug) REFERENCES hirepilot_board_snapshots
)
```

The snapshot primary key keeps one current cached response per board. The composite job key makes a refresh idempotent for a provider listing. A foreign key with cascade removes normalized job rows when the parent snapshot is pruned. Indexes cover snapshot expiry; GIN full-text search; currency, salary period and range; posted date; and case-insensitive location prefix. Salary fields are `numeric(14,2)` and the currency and period are stored separately.

Profile, contact and resume information are intentionally absent from these tables. PostgreSQL is a public job cache, not the user vault.

## Cache, queues, retries and idempotency

The process cache defaults to 256 entries and works without external services; entry count and maximum stored snapshot size are configurable. Redis stores hot and stale snapshots, enforces a shared sliding-window limit with an atomic Lua script, and carries refresh requests in a stream. A dedupe key avoids enqueuing the same board repeatedly. Consumer groups permit pending-work reclaim after an idle threshold. Retry count and backoff are bounded; exhausted work moves to a dead-letter stream. PostgreSQL upserts and board keys make repeat refreshes safe. `worker.py --once` provides a bounded, full-catalog process for scheduled one-off use.

When Redis is down, discovery can use PostgreSQL and then process memory; the worker queue is unavailable, so a cold refresh can happen synchronously. When PostgreSQL is down, the service can keep process/Redis copies but cannot provide durable search. The request limiter falls back to process-local state and therefore does not coordinate replicas. These fallbacks fit a local single-instance deployment, not a horizontally scaled public service.

## Security decisions

- Keep the application vault client-encrypted so the storage adapter sees ciphertext and metadata, not decrypted profile facts.
- Use `PBKDF2-SHA-256` with 600,000 iterations to derive an AES-GCM-256 key in browser code. This increases passphrase guessing cost but does not protect a weak passphrase from all offline attacks.
- Keep the local service bound to loopback. Host, Origin and custom-header checks add browser request protections; they are not a substitute for remote authentication.
- Limit parsing and upstream responses, reject redirects and validate provider/slug before constructing ATS URLs.
- Keep Redis and PostgreSQL private to Compose and publish only the local API on `127.0.0.1`.
- Keep the R2 bucket private, use a bucket-scoped refresh token, and never store applicant data in the public board cache.
- Keep extension permissions narrow and use a review stop when the form cannot be understood safely.
- Bound hosted request bodies during streaming; a `Content-Length` header alone is not a reliable size guard.
- Separate the Wrangler+D1 deployment from the platform-host+R2 adapter. They are different hosting paths with different identity/configuration assumptions.

## Performance evidence and trade-offs

`BENCHMARKS.md` contains two host-only pairs and one matched Compose-backed pair. The Compose comparison used 10 users at a paced ~19 requests/second for 30 seconds, with synthetic listings and zero failures. The cache-on run reduced measured p50/p95 and avoided 99.73% of repeat fixture requests. One pair is insufficient for capacity or stable p99 claims. API CPU/RSS exclude Locust, fixture, database, Redis and the Colima VM. Redis effectiveness is not isolated from the process cache.

Trade-offs to discuss:

- **Local-first vs managed services:** a no-service path preserves a zero-cost option; PostgreSQL and Redis are opt-in for durable cache and shared coordination.
- **Conservative automation vs coverage:** exact labels and native controls reduce false answers and accidental submissions, but many real ATS forms need a human.
- **Encrypted vault vs server-side search:** encrypted profiles limit server functionality; matching on user preferences happens in the browser, and public job search data can remain server-side.
- **One-process fallback vs distributed consistency:** local mode stays useful if Redis/PostgreSQL are absent, but fallback rate limits and in-memory state do not coordinate replicas.
- **User verification vs automation throughput:** evidence-based status avoids duplicate applications, even though it requires review when employers do not expose a receipt.

## Deployment and CI

`compose.yaml` runs the local API, PostgreSQL, Redis and worker. The API port is loopback-only; database and Redis have no host port mapping. Named volumes persist discovery state. GitHub Actions defines PostgreSQL/Redis-backed tests, dependency audits, build, synthetic load smoke and Docker build. The repository is private at `raghav-lab/HirePilot`; the initial push is at `8282f83`, and its first Actions run was queued during the current check. A second workflow prepares daily R2 snapshots. The Heroku deploy workflow is manually dispatched and gated by active credit and an authentication-readiness flag.

The Cloudflare workflow is manually dispatched and gated by a boolean and the `production` environment. It builds/tests, creates ignored account-specific Wrangler config, dry-runs, applies D1 schema and deploys. It has not been run because production credentials/resources are absent. No public push or deployment was made.

## Interview questions and answer prompts

1. **Why use both PostgreSQL and Redis?** PostgreSQL gives durable board snapshots and indexed search; Redis accelerates hot reads, coordinates rate limits and carries short-lived work. The process cache keeps basic use service-free.
2. **How do you prevent duplicate jobs?** Provider, board and provider job ID form the database identity. Queue requests have a board dedupe key. Retries upsert the same composite identity rather than insert a new job.
3. **How do you prevent duplicate applications?** The extension tracks attempt IDs and guards repeated dispatch; the dashboard merges receipts and history. A timeout or unknown result remains review, because blind retry can create a duplicate.
4. **Why not automate every form control?** A wrong answer or consent click has a real external effect. The engine only fills known facts into recognized controls and routes unsupported controls or missing information to a person.
5. **How are salary filters correct across sources?** Persist amount, currency and period separately. Require currency and period for a floor and normalize only known periods; unknown compensation remains unknown.
6. **What is the queue’s failure model?** Redis Streams consumer groups track pending work. An idle pending message can be reclaimed, transient failures retry with a bound, and exhausted work is dead-lettered. Durable board results are in Postgres.
7. **What happens if Redis fails?** The API can read PostgreSQL/process cache and can synchronously fetch a cold board. The worker queue and cross-instance rate coordination are degraded until Redis returns.
8. **What happens if Postgres fails?** The API keeps discovery available through Redis/process copies where possible. Durable search and updates are unavailable until database recovery.
9. **How is profile data protected?** The browser derives an AES-GCM key from a passphrase with PBKDF2 and sends ciphertext to storage. Public job snapshots are separate and do not include profile fields.
10. **How do you protect against SSRF?** User input selects only a known provider and validated slug. The endpoint host is constructed from a fixed provider map, redirects are rejected, response size/time are bounded, and test overrides must be explicitly enabled and loopback-only.
11. **What did the benchmark actually prove?** It proved that a bounded, paced synthetic workload completed without failures and that caching avoided most repeat fixture requests in that run. It did not prove production capacity or a stable p99.
12. **What remains before production?** Live OAuth and deletion verification, an authorized Gmail test account, backups/restore, monitoring, remote authentication if needed, security review of the deployed environment, a real GitHub CI run, and production deployment checks.

## Honest limitations

The board catalog can become stale. The match score is not a hiring prediction. Employer form markup varies and the extension deliberately stops on uncertain controls. Gmail sync is mocked and no mailbox was connected during verification. The hosted OAuth, D1 and R2 paths were not deployed; scheduled runs are best effort and can be delayed. The Heroku API has no remote login system and is not ready for public sensitive-profile use. Local container load tests are not a public capacity test. Read [TEST-REPORT.md](TEST-REPORT.md), [BENCHMARKS.md](BENCHMARKS.md), and [SECURITY-PRIVACY.md](SECURITY-PRIVACY.md) for current evidence and boundaries.
