# HirePilot architecture

## Runtime split

HirePilot has a loopback local runtime, a Wrangler Cloudflare Worker runtime, and a separate platform-host adapter. PostgreSQL and Redis are optional for local or self-hosted discovery; they do not replace the encrypted profile vault.

```mermaid
flowchart LR
  Browser[Dashboard] -->|same-origin UI/API| CF[Wrangler Cloudflare Worker]
  CF --> D1[(Cloudflare D1 sessions, encrypted vault and board cache)]
  Browser -->|platform-host workspace| Platform[Separate hosting/service.mjs adapter]
  Platform --> R2[(R2 encrypted vault object)]
  Browser --> Ext[Chrome extension]
  Ext -->|approved form flow| ATS[Lever, Greenhouse, Ashby]
  CF -->|read-only board requests| ATS
  Browser -->|local workspace| API[FastAPI on 127.0.0.1:9031]
  API --> Mem[256-entry process cache]
  API --> Redis[(Optional Redis cache and stream queue)]
  API --> PG[(Optional PostgreSQL public job cache)]
  API -->|read-only GET| ATS
  Redis --> WorkerJob[Optional local refresh worker]
  WorkerJob -->|read-only GET| ATS
  WorkerJob --> PG
```

The local FastAPI service accepts board IDs only for the three supported ATS providers. It rejects redirects, caps upstream JSON at 15 MB, and retries transient GET failures up to three total attempts. The test-only ATS base URL is accepted only when explicitly enabled and points to `127.0.0.1` or `localhost`.

## Local and self-hosted discovery

- **Process cache:** always available, bounded to 256 board snapshots, five-minute fresh TTL. This preserves the current no-service local mode.
- **PostgreSQL:** optional durable board snapshots and normalized public job rows. A board snapshot is keyed by `(provider, board_slug)`; a job is keyed by `(provider, board_slug, provider_job_id)`. Numbered migrations create expiry, full-text GIN, salary/currency/period, posted-date, and location indexes. Salary floors require an explicit currency and normalized period, so annual and monthly amounts are never compared directly. Public job details are replaced atomically when a board refresh succeeds.
- **Redis:** optional five-minute hot cache, one-hour stale snapshot, shared sliding-window request limiter, and a Redis Stream refresh queue. Redis has no applicant profile or resume fields in this design.
- **Worker:** when enabled, expired board reads can return a snapshot while a deduplicated refresh is queued. Redis consumer groups acknowledge completed work, reclaim jobs idle for 60 seconds, retry failures with bounded backoff, and keep failed jobs in a bounded dead-letter stream. Refresh writes use PostgreSQL upserts, so duplicate delivery does not duplicate records.
- **Cold requests:** fetch the public ATS endpoint synchronously, then write the cache. Per-process locks coalesce concurrent cold requests for the same board.

The default per-client limits are 1,200 board lookups/minute, 60 requests/minute for heavier parse/generation endpoints, and 300 PostgreSQL searches/minute. They can be changed with `HIREPILOT_RATE_LIMIT_JOBS`, `HIREPILOT_RATE_LIMIT_EXPENSIVE`, and `HIREPILOT_RATE_LIMIT_SEARCH`. Redis enforces a shared sliding window; the loopback fallback keeps the same limit in process memory.

The PostgreSQL schema is created by numbered files in `storage/migrations/`. `hirepilot_board_snapshots` has a `(provider, board_slug)` primary key and stores one current public JSON snapshot with fetch and expiry timestamps. `hirepilot_discovered_jobs` has a `(provider, board_slug, provider_job_id)` primary key and a cascading foreign key to the snapshot. It stores title, location, employment type, normalized salary amount/range/currency/period, posting time, apply URL, fetch time, and a generated search vector. Indexes cover expiry, GIN full-text search, currency+period+salary, descending posting time, and case-insensitive location prefix. `hirepilot_schema_migrations` records applied versions. The optional database never stores profile or resume fields. See [INTERVIEW-PREP.md](INTERVIEW-PREP.md) for the schema sketch and design notes.

When Redis is unavailable, the API falls back to PostgreSQL and then its process cache; refresh falls back to a synchronous upstream GET. When PostgreSQL is unavailable, the service keeps an in-memory copy and continues discovery. The request limiter then falls back to a process-local window with a 10,000-client identity cap, which is suitable for this single-instance loopback service but does not coordinate multiple replicas.

The optional `/api/discovered-jobs` query reads normalized rows from PostgreSQL and supports title terms, location prefix, and minimum salary/currency/period filters. It excludes rows whose board snapshot is over one hour past expiry. The existing dashboard continues to use its established board-discovery flow.

## Hosted workspace and privacy boundary

There are two distinct hosted vault adapters. The Wrangler-deployed `hosting/cloudflare.mjs` path stores hashed session IDs, Google subject IDs, revision tokens, and client-encrypted vault ciphertext in D1. The separate `hosting/service.mjs` adapter uses the platform-authenticated user ID as an R2 object key and stores the same client-encrypted format. The deployment workflow targets `hosting/cloudflare.mjs`; it does not require R2. Neither path stores decrypted profile facts. PostgreSQL and Redis contain only public ATS job snapshots and refresh metadata.

The refresh worker only reads public ATS posting endpoints. It has no application-form submit route and sends no email. CAPTCHA, login, employer consent, missing answers, and application submission remain in the existing human-review and Chrome flows.

## Deployment shape

`compose.yaml` runs the API, worker, PostgreSQL and Redis on one Docker host. Only the API port is published, and it is bound to `127.0.0.1`; database and Redis ports remain private to the Compose network. The API and worker run as an unprivileged user. PostgreSQL and Redis data use named volumes. Compose health checks gate API and worker startup.

The project can still run without Docker, PostgreSQL, Redis, Node, or a paid hosting service: `Start.command` uses the existing loopback FastAPI mode. For the Wrangler Cloudflare path, the D1 binding and Google OAuth values still need account-specific configuration; see [DEPLOYMENT.md](DEPLOYMENT.md). The platform-host adapter has a separate R2 binding. No production database or deployment credentials are committed here.
