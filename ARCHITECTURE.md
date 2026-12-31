# HirePilot architecture

## Runtime split

HirePilot has a loopback local runtime, a Google-authenticated FastAPI remote mode prepared for Heroku, a Wrangler Cloudflare Worker runtime, and a platform-host adapter. PostgreSQL and Redis are optional for local discovery; they do not replace the encrypted profile vault.

```mermaid
flowchart LR
  Browser[Dashboard] -->|same-origin UI/API| CF[Wrangler Cloudflare Worker]
  CF --> D1[(Cloudflare D1 sessions and encrypted vault)]
  CF --> R2[(Private R2 public-board snapshots)]
  Actions[Scheduled GitHub Actions] -->|fetch and publish 107 board snapshots| R2
  Actions -->|public read-only GET| ATS[Lever, Greenhouse, Ashby]
  Browser -->|platform-host workspace| Platform[Separate hosting/service.mjs adapter]
  Platform --> R2[(R2 encrypted vault object)]
  Browser --> Ext[Chrome extension]
  Ext -->|approved form flow| ATS[Lever, Greenhouse, Ashby]
  CF -->|read-only board requests| ATS
  Browser -->|local workspace| API[FastAPI on 127.0.0.1:9031]
  Browser -->|authenticated remote API| API
  API -->|OIDC code exchange and public key verification| Google[Google OAuth]
  API --> Mem[Configurable bounded process cache]
  API --> Redis[(Optional Redis cache and stream queue)]
  API --> PG[(PostgreSQL public jobs, account IDs, session hashes)]
  API -->|read-only GET| ATS
  Redis --> WorkerJob[Optional local refresh worker]
  WorkerJob -->|read-only GET| ATS
  WorkerJob --> PG
```

The local FastAPI service accepts board IDs only for the three supported ATS providers. It rejects redirects, caps upstream JSON at 15 MB, and retries transient GET failures up to three total attempts. The test-only ATS base URL is accepted only when explicitly enabled and points to `127.0.0.1` or `localhost`.

## Local and self-hosted discovery

- **Process cache:** always available, bounded to 256 board snapshots by default, five-minute fresh TTL. Entry count and maximum cached snapshot size are configurable; oversized snapshots can still be returned and stored in PostgreSQL without being retained in process memory.
- **PostgreSQL:** optional durable board snapshots and normalized public job rows. A board snapshot is keyed by `(provider, board_slug)`; a job is keyed by `(provider, board_slug, provider_job_id)`. Numbered migrations create expiry, full-text GIN, salary/currency/period, posted-date, and location indexes. Salary floors require an explicit currency and normalized period, so annual and monthly amounts are never compared directly. Public job details are replaced atomically when a board refresh succeeds.
- **Redis:** optional five-minute hot cache, one-hour stale snapshot, shared sliding-window request limiter, and a Redis Stream refresh queue. Redis has no applicant profile or resume fields in this design.
- **Worker:** when enabled, expired board reads can return a snapshot while a deduplicated refresh is queued. Redis consumer groups acknowledge completed work, reclaim jobs idle for 60 seconds, retry failures with bounded backoff, and keep failed jobs in a bounded dead-letter stream. Refresh writes use PostgreSQL upserts, so duplicate delivery does not duplicate records. `worker.py --once` refreshes the full catalog for a scheduled one-off process, retries a failing board at most twice, prunes expired snapshots, and exits nonzero on failure.
- **Cold requests:** fetch the public ATS endpoint synchronously, then write the cache. Per-process locks coalesce concurrent cold requests for the same board.

The default per-client limits are 1,200 board lookups/minute, 60 requests/minute for heavier parse/generation endpoints, and 300 PostgreSQL searches/minute. They can be changed with `HIREPILOT_RATE_LIMIT_JOBS`, `HIREPILOT_RATE_LIMIT_EXPENSIVE`, and `HIREPILOT_RATE_LIMIT_SEARCH`. Redis enforces a shared sliding window; the loopback fallback keeps the same limit in process memory.

The PostgreSQL schema is created by numbered files in `storage/migrations/`. `hirepilot_board_snapshots` has a `(provider, board_slug)` primary key and stores one current public JSON snapshot with fetch and expiry timestamps. `hirepilot_discovered_jobs` has a `(provider, board_slug, provider_job_id)` primary key and a cascading foreign key to the snapshot. It stores title, location, employment type, normalized salary amount/range/currency/period, posting time, apply URL, fetch time, and a generated search vector. `hirepilot_users` contains an opaque Google subject and account UUID; `hirepilot_sessions` contains only a token hash, owner UUID, and expiry. No decrypted profile, resume, contacts, or Gmail token is stored in PostgreSQL. Indexes cover expiry, GIN full-text search, currency+period+salary, descending posting time, and case-insensitive location prefix. `hirepilot_schema_migrations` records applied versions. See [INTERVIEW-PREP.md](INTERVIEW-PREP.md) for the schema sketch and design notes.

When Redis is unavailable, the API falls back to PostgreSQL and then its process cache; refresh falls back to a synchronous upstream GET. When PostgreSQL is unavailable, the service keeps an in-memory copy and continues discovery. The request limiter then falls back to a process-local window with a 10,000-client identity cap, which is suitable for this single-instance loopback service but does not coordinate multiple replicas.

The optional `/api/discovered-jobs` query reads normalized rows from PostgreSQL and supports title terms, location prefix, and minimum salary/currency/period filters. It excludes rows whose board snapshot is over one hour past expiry. The existing dashboard continues to use its established board-discovery flow.

## Hosted workspace and privacy boundary

The Wrangler-deployed `hosting/cloudflare.mjs` path stores hashed session IDs, Google subject IDs, revision tokens, and client-encrypted vault ciphertext in D1. Its public job route checks private R2 board objects and freshness sidecars first, streaming fresh JSON bodies without parsing large responses in the Worker; D1 keeps backward-compatible small snapshots. The separate `hosting/service.mjs` adapter also uses R2 for an independently hosted encrypted vault. These two R2 uses require distinct bindings and object prefixes. Neither vault path stores decrypted profile facts. PostgreSQL and Redis contain only public ATS job snapshots and refresh metadata.

The scheduled `scripts/refresh_cloudflare_r2.py` process is in a private-repository GitHub Actions workflow scheduled daily at 04:23 UTC or manually. The job is inert until `ENABLE_CLOUDFLARE_REFRESH=yes`. It fetches each catalog entry through the bounded public GET fetcher, writes the transformed job array to `boards/{provider}/{slug}.json`, then writes a small freshness sidecar to `meta/{provider}/{slug}.json`. It preserves the last successful snapshot on a fetch/upload failure and fails the workflow if any board did not complete. The Worker serves an R2 snapshot up to 36 hours old; after that it falls back to its live proxy. GitHub schedule events are best effort and can be delayed or missed. This path is mock-tested, not live Cloudflare-tested.

The Wrangler Worker handles static assets, the public `/api/jobs` route, Google session routes, and encrypted-vault routes. It does not host the local FastAPI `/api/resume` or `/api/draft` endpoints, Ollama, PostgreSQL, Redis, or the local refresh worker. Supported document extraction can run in the browser; unsupported formats and optional AI compose/rewrite still need the local service. Keep this feature boundary visible when evaluating the hosted site.

The refresh worker only reads public ATS posting endpoints. It has no application-form submit route and sends no email. CAPTCHA, login, employer consent, missing answers, and application submission remain in the existing human-review and Chrome flows.

## Deployment shape

`compose.yaml` runs the API, worker, PostgreSQL and Redis on one Docker host. Only the API port is published, and it is bound to `127.0.0.1`; database and Redis ports remain private to the Compose network. The API and worker run as an unprivileged user. PostgreSQL and Redis data use named volumes. Health checks gate API and worker startup, and API readiness checks configured backing services.

The project can still run without Docker, PostgreSQL, Redis, Node, or a paid hosting service: `Start.command` uses the existing loopback FastAPI mode. For the Wrangler Cloudflare path, D1, a private Standard R2 bucket, the GitHub R2 refresh token, and Google OAuth values need account-specific configuration; see [DEPLOYMENT.md](DEPLOYMENT.md). The Heroku path now has a fail-closed Google authentication boundary but remains unconfigured and unverified until the operator adds OAuth credentials and confirms service/billing readiness. No production database or deployment credentials are committed here.

GitHub Actions is configured for PostgreSQL/Redis integration tests, dependency audits, frontend build, generated Worker checks, load smoke and Docker build. The workflow completed successfully for commit `e2c7662`. Hosted deployment remains a separate manual action.
