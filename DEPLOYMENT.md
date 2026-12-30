# Deployment and operations

## Local zero-budget mode

The existing `bash Start.command` path stays dependency-light and binds to `127.0.0.1:9031`. Its short-lived board cache is in process memory. No applicant profile, resume, or application state is written by the API.

## Optional Docker stack

With Docker Engine and Compose installed, run:

```sh
docker compose up --build
```

Open `http://127.0.0.1:9031`. The API is the only published port and is mapped to loopback. PostgreSQL and Redis have no host port mapping. The default passwords are for a single-user loopback development setup only. For a shared host, set URL-safe `POSTGRES_PASSWORD` and `REDIS_PASSWORD` values in an ignored `.env` file before starting the stack. Do not commit that file.

The first PostgreSQL volume initialization loads `storage/migrations/001_discovery.sql`. The API also applies numbered, idempotent migrations when `HIREPILOT_AUTO_MIGRATE=1`. Compose waits for PostgreSQL and Redis health before starting the API, then waits for API health and schema migration before starting the refresh worker.

The worker reads the same 107-board catalog as the dashboard, queues a public GET refresh on startup, and repeats every 24 hours. It stores only public ATS snapshots in PostgreSQL and Redis. It continues with the dashboard closed while the host and Docker services stay running. Set `HIREPILOT_PUBLIC_REFRESH_SECONDS` on the worker to change the interval; values below 60 seconds are rejected.

At the 30 December 2026 verification, all 107 snapshots were fresh and the store contained 7,181 normalized postings. `ashby/openai` exceeded the 15 MB cap with optional compensation included; the worker retried without that optional field, saved the snapshot, and the dashboard's `/api/jobs` path served the cached result with HTTP 200. Redis had no queued or pending refresh entries after the run.

Useful operations:

```sh
docker compose ps
docker compose logs -f app worker
docker compose down
```

`docker compose down -v` deletes the PostgreSQL and Redis volumes. Use it only when you intend to remove all local discovery data. For a backup, use `pg_dump` against the `db` service; only public job data is stored there. Redis AOF is enabled for the refresh stream, and PostgreSQL remains the durable snapshot source.

The self-hosted services use open-source images and require no managed database subscription. They still need a host with disk, RAM, and Docker; this does not make a remote server free.

## Cloudflare Worker path

The current Worker remains the hosted workspace deployment. Deploy only after the Cloudflare account has these runtime resources and values configured:

- D1 binding `DB` for account sessions and metadata.
- The Worker stores the client-encrypted vault ciphertext in D1 alongside session metadata. No R2 binding is used by the Wrangler-deployed Worker.
- `APP_ORIGIN`, `GOOGLE_ID`, and `GOOGLE_SECRET` configured as the Worker’s runtime values/secrets.
- GitHub production environment variables: `CLOUDFLARE_ACCOUNT_ID`, `D1_DATABASE_ID`, `D1_DATABASE_NAME`, `APP_ORIGIN`, and `GOOGLE_ID`.
- GitHub production environment secrets: `CLOUDFLARE_API_TOKEN` and `GOOGLE_SECRET`.

`wrangler.jsonc` schedules an ATS snapshot refresh daily at 01:17 UTC. The current Cloudflare handler selects the eight non-global entries from the shared catalog; the local Compose worker covers all 107. The generated production config must bind D1 as `DB`; without that binding the scheduled handler returns without refreshing. This workspace does not contain the account-specific D1 database ID, OAuth client, or production origin. The production workflow is manual and cannot be treated as deployment-ready until those values are configured in the target account. `Deploy.command` also requires an interactive Cloudflare login. The separate platform-host adapter in `hosting/service.mjs` supports R2 but is not the entry point selected by `wrangler.jsonc` or the GitHub deploy workflow. No production deployment was run as part of this work.

## Google OAuth setup

Create or select a Google Cloud project, enable the Gmail API, configure the OAuth consent screen, and create a **Web application** OAuth client. Add the deployed `APP_ORIGIN` as an Authorized JavaScript origin and add `APP_ORIGIN/auth/callback` as an Authorized redirect URI. The app also needs the exact local origin when testing Gmail from the local dashboard. Add the account that will perform the credentialed test as a test user while the consent screen is in testing.

Configure these scopes on the consent screen: `openid`, `email`, `https://www.googleapis.com/auth/gmail.send`, and `https://www.googleapis.com/auth/gmail.metadata`. HirePilot requests sending and metadata access separately, only when their features are opened. The browser asks for the OAuth client ID; the client secret must stay server-side. Put the client ID in the protected GitHub production environment as `GOOGLE_ID`, the secret as `GOOGLE_SECRET`, and use the same client ID in the dashboard Gmail setup. `hosting/accounts.mjs` uses that client for Google account login and the `/auth/callback` exchange.

Google classifies `gmail.send` as sensitive and `gmail.metadata` as restricted. Verification may be required before the app can serve users beyond the configured test users; because the encrypted vault can store matched message-header metadata in D1, confirm Google's restricted-scope verification and security-assessment requirements before public use. Google production verification also requires an owned, verifiable domain and a public product homepage with privacy-policy and terms links. This repository does not yet include those public policy pages or a support address. Do not treat a shared `workers.dev` hostname as proof of domain ownership. Keep OAuth tokens out of the vault and repository.

For the GitHub deploy workflow, scope `CLOUDFLARE_API_TOKEN` to the target account and existing Worker with Workers Editor access, plus D1 edit access for the workflow's remote schema command. This config uses `workers.dev` and does not modify DNS routes, so zone route permissions are unnecessary unless a custom domain is added later.

The GitHub deploy workflow requires an explicit `workflow_dispatch` boolean and the `production` GitHub environment. It generates an ignored Wrangler config, performs a dry-run, applies the idempotent D1 schema, deploys the Worker, and updates the Google OAuth secret. Configure that environment’s protection rules and values before using it. Keep application/email integration secrets out of the repository and CI logs. The workflow only deploys the Cloudflare Worker; it does not start the optional PostgreSQL/Redis stack.

On macOS, the zero-cost Colima route can install Docker Engine and Compose without Docker Desktop: `brew install colima docker docker-compose`, then `colima start --cpu 2 --memory 4 --disk 30`. Use `docker-compose up --build`. If an existing Docker config references an unavailable credential helper, set a temporary empty `DOCKER_CONFIG` and `DOCKER_HOST=unix://$HOME/.colima/default/docker.sock`; do not edit or replace personal Docker credentials to work around it.

## Security and privacy checks

See [SECURITY-PRIVACY.md](SECURITY-PRIVACY.md) for the data map, assessed controls, findings and limits. The checklist below is for local or self-hosted operation.

- Keep D1, R2, PostgreSQL, and Redis credentials outside source control. `.env` and `.dev.vars*` are ignored and excluded from Docker build context.
- Do not publish PostgreSQL or Redis ports on a public interface. Change the Compose password defaults before running on a shared host.
- Keep the API bound to loopback unless a separately reviewed reverse proxy and authentication boundary are added. The API’s host and Origin checks are not a substitute for internet-facing authentication.
- The default API limits are 1,200 board requests, 60 heavy parsing/generation requests, and 300 stored-job searches per client per minute. Review these values before exposing any additional network boundary.
- Use a Redis password and private network. Redis is both a cache and a queue; losing Redis can delay refresh jobs, while PostgreSQL keeps successful snapshots.
- Back up PostgreSQL before schema changes. The migrations are numbered and idempotent; test each new migration with PostgreSQL before deployment.
- The ATS integration is read-only. Do not add submission, message-send, CAPTCHA, or consent automation to the discovery worker.
- Test fixtures use synthetic postings and `.invalid` apply URLs. Load tests call only loopback fixtures and the local HirePilot service.
