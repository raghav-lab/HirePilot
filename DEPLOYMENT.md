# Deployment and operations

No hosted resource has been provisioned or deployed. This guide records the tested local path and the gated hosted candidates. Keep the strict ₹0 budget: do not activate a paid plan, add a billable resource, or dispatch a production deploy until the selected path and its billing boundary are verified.

## Local zero-budget mode

Run `bash Start.command` and open `http://127.0.0.1:9031`. This mode keeps the existing loopback binding, uses the process cache, and needs no database or hosted service. It does not require Node at runtime.

## Optional Docker stack

With Docker Engine and Compose installed:

```sh
docker-compose up --build
```

Open `http://127.0.0.1:9031`. Only the API port is published and it is bound to loopback. PostgreSQL and Redis have no host port mapping. The default passwords are for single-user local development only. On a shared host, set unique URL-safe `POSTGRES_PASSWORD` and `REDIS_PASSWORD` values in an ignored `.env` file. Never commit `.env`.

The first PostgreSQL volume initialization loads `storage/migrations/001_discovery.sql`; the API applies later numbered migrations when `HIREPILOT_AUTO_MIGRATE=1`. The worker reads the same 107-board catalog and queues a full pass at startup and every 24 hours. It stores only public ATS snapshots and normalized listings. `/healthz` checks configured PostgreSQL and Redis before reporting ready. `docker-compose down -v` deletes the local data volumes.

On macOS, Colima can provide a local Docker Engine: `brew install colima docker docker-compose`, then `colima start --cpu 2 --memory 4 --disk 30`.

## Heroku candidate

Heroku is prepared as a candidate, but it does **not** satisfy a guaranteed ₹0 budget until the Student credits are visibly active on the personal Heroku account. The offer applies at most $13 USD per month for 24 months; unused monthly credit does not roll over. The intended service prices are:

| Resource | Plan | Monthly amount | Limits relevant to HirePilot |
| --- | --- | ---: | --- |
| Web dyno pool | Eco | $5 | 1,000 shared dyno hours/month; dynos sleep after inactivity. |
| PostgreSQL | Essential-0 | $5 | 1 GB storage and 20 connections. |
| Redis-compatible key/value | Mini | $3 | 25 MB and 20 connections. |
| **Total** |  | **$13** | Exactly consumes the maximum monthly student credit. |

Prices and the $13 credit are documented by [Heroku's current plan guide](https://www.heroku.com/pricing/), [Heroku Postgres plans](https://devcenter.heroku.com/articles/heroku-postgres-plans), and [Heroku's GitHub Student credit terms](https://help.heroku.com/Z3RHNRHD/how-does-the-heroku-for-github-students-program-work). This plan leaves no monthly headroom. Third-party paid add-ons are not covered by the credit. Heroku's Eco pool is shared across every Eco dyno on the account; the web process, Scheduler one-off jobs, and any other Eco workloads share its 1,000 hours. The app must not scale a persistent worker by default.

The repository has `.python-version` pinned to Python 3.13, `Procfile` entries for `web`, `release`, and optional persistent `worker`, and `requirements.txt` includes the PostgreSQL/Redis drivers. The release phase runs `scripts/migrate.py`. The web process binds `0.0.0.0:$PORT`; configured exact Host and HTTPS Origin checks retain the local default outside production. `/healthz` checks each configured service without returning connection details. The deployment workflow sets a four-connection PostgreSQL pool, caps process-cache entries and item sizes, and disables Redis board snapshots while keeping Redis available for rate limiting.

For a daily all-board refresh, Heroku Scheduler can run `python worker.py --once`. The free Scheduler add-on is best effort, and its one-off dynos consume Eco hours; it can rarely skip a run. This one-shot worker writes successful snapshots to PostgreSQL, retries failed boards, prunes expired records, and exits nonzero if any board or cleanup failed. Redis does not store large board snapshots on this plan.

The manual workflow `.github/workflows/deploy-heroku.yml` defaults to `deploy_heroku=false`, requires the `heroku-production` GitHub environment, checks for a user-set active-credit flag and existing database/Redis attachments, captures a PostgreSQL backup, applies release migrations, deploys, polls `/healthz`, and rolls the Heroku app release back after failed verification. It never provisions add-ons. Heroku app rollback does not roll back database contents; migrations must remain additive and backward-compatible. Essential-0 does not provide point-in-time rollback. A backup restore is a separate manual operation; see [PGBackups](https://devcenter.heroku.com/articles/heroku-postgres-backups) and [release rollback](https://devcenter.heroku.com/articles/releases).

FastAPI remote mode requires Google OIDC and PostgreSQL: set `HIREPILOT_AUTH_MODE=google`, `GOOGLE_CLIENT_ID`, and `GOOGLE_CLIENT_SECRET`. The app fails closed if HTTPS, an exact configured host/origin, either credential, or the database is missing. It provisions an account at first verified Google sign-in, stores only the Google subject and hashed revocable session tokens in PostgreSQL, and keeps the encrypted profile vault in account-namespaced browser storage. The service requests only `openid email` for login. Gmail scopes remain separate and are requested only from the Gmail feature. The release phase applies migration 003 before the remote service starts. Uvicorn access logging is disabled so the OAuth callback query is not written by the app server.

The Heroku deploy workflow requires the GitHub environment secrets `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, in addition to the existing Heroku credential and credit/auth-readiness variables. It installs them as Heroku config values without printing their values. Set `HEROKU_AUTH_READY=yes` only after the Google client and the exact app callback are configured. No OAuth client is configured or live-tested here; deployment stays manual and disabled.

No Heroku account, credit activation, add-on, app, Scheduler job, or deployment is configured. The Student offer may require billing setup; never enter billing details unless you choose to and have confirmed there is no charge or billable overage risk.

## Cloudflare Free hosted workspace and background refresh

The current hosted workspace remains the Wrangler Worker in `hosting/cloudflare.mjs`. D1 stores Google session metadata and client-encrypted vault ciphertext. A private R2 Standard bucket stores public ATS snapshots. GitHub Actions is scheduled to refresh the entire 107-board catalog daily at 04:23 UTC, away from the start of the hour, but the writer stays disabled until `ENABLE_CLOUDFLARE_REFRESH=yes`. GitHub notes scheduled jobs may be delayed or dropped during high load, and recommends scheduling away from the start of the hour. The Worker reads a small R2 freshness sidecar and streams a fresh board object directly to the browser; it does not parse a large job-board JSON body or store that response in a D1 row.

`scripts/refresh_cloudflare_r2.py` uses the same validated providers, bounded 15 MB reads, bounded retry behavior, and Ashby retry without optional compensation as the local fetcher. It writes `boards/{provider}/{slug}.json` and then `meta/{provider}/{slug}.json`. A board's old object and timestamp are left in place if its public fetch fails; an upload failure fails the workflow. The Worker trusts an R2 snapshot for at most 36 hours. An older/missing snapshot falls back to the live Worker route, whose live upstream cap is 12 MB. If the GitHub schedule is missed long enough, the large Ashby board may therefore be unavailable until a refresh succeeds. The GitHub schedule is best effort, not a delivery guarantee. Manual workflow dispatch is available.

The mock tests verify all 107 catalog entries, per-board freshness sidecars, a 14 MB response streamed by the Worker, stale fallback, and preservation when a fetch fails. They do not verify a live Cloudflare upload, the actual account's Free quotas, or a hosted Worker deployment.

The hosted Worker is not the local FastAPI/Ollama service. It supports public board reads from R2, Google sign-in, and the D1 encrypted-vault endpoints. It does not provide the local `/api/resume` or `/api/draft` endpoints; resume extraction falls back to supported in-browser parsing or manual text, and local Ollama compose/rewrite buttons are unavailable in the hosted mode. Local PostgreSQL/Redis storage and the local Compose worker are also not deployed by this Cloudflare path. Do not treat the static site being live as proof that these companion features are hosted.

Cloudflare documents a monthly R2 Standard free allowance of **10 GB-month, 1 million Class A operations, 10 million Class B operations, and free egress** in its [R2 pricing guide](https://developers.cloudflare.com/r2/pricing/). Usage beyond the allowance is billed. The first refresh overwrites a fixed 107 board keys plus 107 metadata keys, so expected writes are small; actual current account usage is unknown. Keep the bucket private, use Standard storage, disable public `r2.dev` access, and check the account's existing usage and billing controls before enabling the workflow. If account-level usage could exceed the free allowance, do not activate the writer. No paid Cloudflare service is required by the code.

The Worker deployment workflow is manual and defaults to no deployment. It runs service-backed tests and dependency audits, generates ignored account-specific Wrangler configuration with D1 and R2 bindings, dry-runs, applies the idempotent D1 schema, deploys, and updates the OAuth secret. The R2 bucket must already exist. The D1 board table is retained only for backward-compatible small snapshots; current scheduled publishing uses R2. No Cron Trigger is configured.

This repository is public and uses the standard `ubuntu-latest` GitHub-hosted runner. GitHub documents standard runner usage for public repositories as free in its [Actions billing guide](https://docs.github.com/en/billing/concepts/product-billing/github-actions). Artifact storage has a separate allowance; the six current load-report artifacts totaled 14,308 bytes at the final review. No Cloudflare account or Heroku resource is configured, and the Cloudflare refresh writer remains disabled until `ENABLE_CLOUDFLARE_REFRESH=yes` is explicitly set.

## Google OAuth for FastAPI account sign-in and Gmail

1. In Google Cloud Console, open **Google Auth Platform → Branding** and set HirePilot's product name and contact details. Open **Audience**, keep the app in Testing while validating, and add the Google account used for the test. Then open **Clients → Create client → Web application**. Google documents these screens in its [client ID setup guide](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid).
2. Under **Authorized JavaScript origins**, add the exact HTTPS dashboard origin on a domain you control. Under **Authorized redirect URIs**, add that origin plus `/auth/callback`. Schemes, hostname, and path must match exactly. For Heroku, configure a custom domain you control and point it at the Heroku app; do not treat `herokuapp.com` or `workers.dev` as a domain you own for public Google OAuth verification.
3. Keep the returned Web client ID and secret in a password manager. In the repository's **Settings → Environments → heroku-production → Environment secrets**, add `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. Do not enter secret values in chat, `.env.example`, source, or workflow YAML. In that environment's variables, set `HEROKU_APP_NAME`, `HEROKU_APP_HOST` (domain only), and `HEROKU_APP_ORIGIN` (`https://` plus the same domain). The workflow sets `HIREPILOT_AUTH_MODE=google` and the OAuth secrets only during an explicitly dispatched Heroku deployment.
4. The dashboard's Gmail panel uses the same Web client ID and asks the user for Gmail permissions only when they choose Send or read-only reply tracking. For the current Gmail features, enable the Gmail API and keep the OAuth screen in Testing with a test mailbox. The browser asks separately for `gmail.send` or `gmail.metadata`; remote account login asks only for `openid email`. Google's [web server flow guide](https://developers.google.com/identity/protocols/oauth2/web-server) describes the code exchange and exact redirect matching.

Google classifies `gmail.send` as sensitive and `gmail.metadata` as restricted in its [Gmail scope list](https://developers.google.com/workspace/gmail/api/auth/scopes). Verification and a security assessment may apply before wider Gmail use. Production OAuth requires an owned, verified domain and public home, privacy, and terms pages under Google's [OAuth policies](https://developers.google.com/identity/protocols/oauth2/policies). No Google credential, consent, Gmail token, message send, or live sign-in was tested.

The Cloudflare account path remains distinct: it uses `GOOGLE_ID` as a GitHub `production` environment variable and `GOOGLE_SECRET` as its secret. Never put the client secret in browser code, the repo, or chat. The dashboard's Gmail setup uses the client ID; Gmail access tokens remain in browser memory.

## One-time setup checklist

The public GitHub repository is ready. Use this sequence for whichever zero-cost hosting route you choose; do not enter credential values in chat.

1. **Choose the host and check charges first.** Standard GitHub-hosted runners remain free for this public repository. Review the selected Cloudflare account's free resource usage or confirm Heroku student credits are active before configuring either route. No paid resource should be activated.
2. **Create one Google Web client.** Follow the Google steps above. Add the exact dashboard origin and callback for the host you choose, keep consent in Testing, and add your test account. Use a domain you control for public consent. This client serves FastAPI sign-in; Gmail `send` and metadata access remain separate, explicit browser grants.
3. **For Cloudflare Free:** create a D1 database and private Standard R2 bucket; leave R2 public access and Workers Paid off. Create a deploy token with Worker edit and D1 edit access, plus a bucket-only R2 read/write token. In GitHub's `production` environment set variables `CLOUDFLARE_ACCOUNT_ID`, `D1_DATABASE_ID`, `D1_DATABASE_NAME`, `R2_BUCKET_NAME`, `APP_ORIGIN`, and `GOOGLE_ID`; set secrets `CLOUDFLARE_API_TOKEN` and `GOOGLE_SECRET`. At repository level set variables `CLOUDFLARE_ACCOUNT_ID` and `R2_BUCKET_NAME`, and secret `CLOUDFLARE_R2_REFRESH_TOKEN`. Keep `ENABLE_CLOUDFLARE_REFRESH` unset until account-wide Free usage is confirmed. The GitHub scheduled writer is best effort, not a guaranteed service.
4. **For Heroku:** confirm student credits are active before attaching anything; the planned Eco + Essential-0 + Mini stack is $13/month with no headroom. Configure a custom domain you control and set `HEROKU_APP_NAME`, `HEROKU_APP_HOST`, and `HEROKU_APP_ORIGIN` as GitHub environment variables. Set `HEROKU_API_KEY`, `GOOGLE_CLIENT_ID`, and `GOOGLE_CLIENT_SECRET` as environment secrets. Set `HEROKU_CREDITS_ACTIVE=yes` and `HEROKU_AUTH_READY=yes` only when those checks are true. Attach services manually; this repository never provisions them. Heroku Scheduler can run `python worker.py --once` but consumes Eco hours and is best effort.
5. **Verify before activation.** Confirm OAuth login, separate account vaults, logout, discovery, and `/healthz` using synthetic profile data and a test Google account. Check all 107 Cloudflare R2 data+metadata pairs if using that route. Keep real emails and employer submissions outside tests.
6. **Activate only after review.** The Cloudflare and Heroku deploy workflows default to false and were not dispatched. Set `ENABLE_CLOUDFLARE_REFRESH=yes` only after confirming quotas; dispatch either deployment workflow only when you explicitly authorize that external action.

## Security and backup reminders

- Keep `.env`, `.dev.vars*`, `.wrangler.deploy.jsonc`, and `.wrangler.refresh.jsonc` ignored. Keep OAuth values and API tokens in GitHub/Cloudflare secret settings only.
- Do not expose PostgreSQL or Redis publicly. Change local Compose defaults before sharing the host.
- Heroku backup capture happens before app deployment. Keep migrations additive. App rollback does not restore changed database data; any PG restore must be deliberate and manual.
- ATS discovery only reads public job APIs. Application submission and Gmail sending remain outside automated checks.
