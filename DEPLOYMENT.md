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

**Security blocker:** the FastAPI API has no user login system. Host/Origin checks and rate limits are not a remote authentication boundary. The workflow also requires `HEROKU_AUTH_READY=yes` in the protected Heroku environment; set that only after an authenticated deployment design is implemented and reviewed. Do not make the Heroku API a public service for sensitive resume/profile requests before then.

No Heroku account, credit activation, add-on, app, Scheduler job, or deployment is configured. The Student offer may require billing setup; never enter billing details unless you choose to and have confirmed there is no charge or billable overage risk.

## Cloudflare Free hosted workspace and background refresh

The current hosted workspace remains the Wrangler Worker in `hosting/cloudflare.mjs`. D1 stores Google session metadata and client-encrypted vault ciphertext. A private R2 Standard bucket stores public ATS snapshots. GitHub Actions is scheduled to refresh the entire 107-board catalog daily at 04:23 UTC, away from the start of the hour, but the writer stays disabled until `ENABLE_CLOUDFLARE_REFRESH=yes`. GitHub notes scheduled jobs may be delayed or dropped during high load, and recommends scheduling away from the start of the hour. The Worker reads a small R2 freshness sidecar and streams a fresh board object directly to the browser; it does not parse a large job-board JSON body or store that response in a D1 row.

`scripts/refresh_cloudflare_r2.py` uses the same validated providers, bounded 15 MB reads, bounded retry behavior, and Ashby retry without optional compensation as the local fetcher. It writes `boards/{provider}/{slug}.json` and then `meta/{provider}/{slug}.json`. A board's old object and timestamp are left in place if its public fetch fails; an upload failure fails the workflow. The Worker trusts an R2 snapshot for at most 36 hours. An older/missing snapshot falls back to the live Worker route, whose live upstream cap is 12 MB. If the GitHub schedule is missed long enough, the large Ashby board may therefore be unavailable until a refresh succeeds. The GitHub schedule is best effort, not a delivery guarantee. Manual workflow dispatch is available.

The mock tests verify all 107 catalog entries, per-board freshness sidecars, a 14 MB response streamed by the Worker, stale fallback, and preservation when a fetch fails. They do not verify a live Cloudflare upload, the actual account's Free quotas, or a hosted Worker deployment.

The hosted Worker is not the local FastAPI/Ollama service. It supports public board reads from R2, Google sign-in, and the D1 encrypted-vault endpoints. It does not provide the local `/api/resume` or `/api/draft` endpoints; resume extraction falls back to supported in-browser parsing or manual text, and local Ollama compose/rewrite buttons are unavailable in the hosted mode. Local PostgreSQL/Redis storage and the local Compose worker are also not deployed by this Cloudflare path. Do not treat the static site being live as proof that these companion features are hosted.

Cloudflare documents a monthly R2 Standard free allowance of **10 GB-month, 1 million Class A operations, 10 million Class B operations, and free egress** in its [R2 pricing guide](https://developers.cloudflare.com/r2/pricing/). Usage beyond the allowance is billed. The first refresh overwrites a fixed 107 board keys plus 107 metadata keys, so expected writes are small; actual current account usage is unknown. Keep the bucket private, use Standard storage, disable public `r2.dev` access, and check the account's existing usage and billing controls before enabling the workflow. If account-level usage could exceed the free allowance, do not activate the writer. No paid Cloudflare service is required by the code.

The Worker deployment workflow is manual and defaults to no deployment. It runs service-backed tests and dependency audits, generates ignored account-specific Wrangler configuration with D1 and R2 bindings, dry-runs, applies the idempotent D1 schema, deploys, and updates the OAuth secret. The R2 bucket must already exist. The D1 board table is retained only for backward-compatible small snapshots; current scheduled publishing uses R2. No Cron Trigger is configured.

GitHub Free includes $12 USD/month of private-repository Actions compute and 500 MB artifact storage. GitHub's [Actions billing guide](https://docs.github.com/en/billing/concepts/product-billing/github-actions) says usage beyond the included quota is blocked without a payment method; a payment method can permit billable overage. Check the account setting. If a payment method is present, set a $0 Actions budget or do not enable scheduled runs. The workflow does not publish snapshot artifacts.

## Google OAuth for Gmail and hosted account sign-in

Create a Google Cloud project, enable Gmail API, configure the consent screen, and create a **Web application** OAuth client. Add the exact local dashboard origin and the deployed `APP_ORIGIN` as Authorized JavaScript origins. Add `APP_ORIGIN/auth/callback` as an Authorized redirect URI. Keep the consent screen in testing and add the authorized test mailbox. Google's [web OAuth setup guide](https://developers.google.com/identity/oauth2/web/guides/get-google-api-clientid) documents these origin and redirect fields.

Configure `openid`, `email`, `https://www.googleapis.com/auth/gmail.send`, and `https://www.googleapis.com/auth/gmail.metadata`. HirePilot requests sending and metadata access separately; metadata sync reads From, Subject, and Date headers only. Google's [current Gmail scope list](https://developers.google.com/workspace/gmail/api/auth/scopes) classifies `gmail.send` as sensitive and `gmail.metadata` as restricted. Google verification and security-assessment requirements may apply before wider use. Production OAuth also requires an owned, verified domain and a public home page with privacy and terms links under Google's [OAuth policies](https://developers.google.com/identity/protocols/oauth2/policies). Do not publish the current `workers.dev` origin as if it proves domain ownership.

For the Cloudflare account workflow, store `GOOGLE_ID` as a GitHub `production` environment variable and `GOOGLE_SECRET` as its secret. Never put the client secret in browser code, the repo, or chat. The dashboard's Gmail setup uses the client ID; access tokens remain in browser memory.

## One-time setup checklist

The private GitHub repository is already created and the initial push is already complete. Follow this single sequence only for a hosted Cloudflare deployment; no credential value should be sent to chat.

1. **Confirm GitHub Actions has a no-charge budget.** Review the private-repository Actions allowance. If a payment method is attached, set an Actions budget of $0 or leave the scheduled cache workflow disabled. GitHub's included compute is finite.
2. **Create Cloudflare Free resources manually.** In a Cloudflare account, create a D1 database and a private Standard R2 bucket. Keep R2 public access disabled and do not enable Workers Paid. Record the account ID, D1 name/ID, and bucket name. Check account-wide R2 use against the free limits before continuing.
3. **Create two narrowly scoped Cloudflare API tokens.** The deploy token needs account Worker edit and D1 edit access for the account/database. The refresh token needs R2 object read/write access only to the selected bucket. Never place either token in the repository.
4. **Configure GitHub Actions settings.** In the `production` environment set variables `CLOUDFLARE_ACCOUNT_ID`, `D1_DATABASE_ID`, `D1_DATABASE_NAME`, `R2_BUCKET_NAME`, `APP_ORIGIN`, and `GOOGLE_ID`; set secrets `CLOUDFLARE_API_TOKEN` and `GOOGLE_SECRET`. At repository level set variables `CLOUDFLARE_ACCOUNT_ID` and `R2_BUCKET_NAME`, and secret `CLOUDFLARE_R2_REFRESH_TOKEN`. Leave `ENABLE_CLOUDFLARE_REFRESH` unset for now. Keep both workflows on `ubuntu-latest` and do not add paid runners.
5. **Configure Google OAuth.** Enable Gmail API, add the local and chosen production origins, add the callback URI, configure the four scopes above, keep the consent screen in testing, and add your test mailbox. Verify account sign-in and Gmail flows only with that mailbox. Never send a real email as part of test runs.
6. **Enable the scheduled board cache only after the free allowance is confirmed.** Set repository variable `ENABLE_CLOUDFLARE_REFRESH=yes`; until then, the daily 04:23 UTC workflow is inert. Run `Refresh public job cache` manually once, then review its result: it must report 107/107 boards refreshed. Failed boards must remain visibly failed; a success is not inferred from the schedule firing.
7. **Set production environment protection.** Require your review on the `production` environment. After reviewing the code and test result, explicitly dispatch `HirePilot production deploy` with `deploy_production=true` only when you authorize the Cloudflare release. I have not dispatched it.
8. **Verify the hosted product.** Check `/health`/account login, account isolation, vault save/restore/delete, `/api/jobs` for ordinary and large boards, all 107 R2 data+metadata pairs, and the freshness response headers. Do not send recruiter emails or submit employer applications.
9. **Heroku is a separate optional route.** Student benefits are expected to become available after the user's stated 72-hour wait. Confirm credits are active in Heroku before any setup. The exact $13/month Eco + Essential-0 + Mini design has no headroom and the API-auth blocker remains. To use the gated workflow, configure the protected environment with `HEROKU_API_KEY`, `HEROKU_APP_NAME`, `HEROKU_APP_ORIGIN`, `HEROKU_CREDITS_ACTIVE=yes`, and `HEROKU_AUTH_READY=yes`, attach the exact plans manually, and configure Scheduler's `python worker.py --once` job. Do not run it before account credits and the remote-auth implementation are verified.

## Security and backup reminders

- Keep `.env`, `.dev.vars*`, `.wrangler.deploy.jsonc`, and `.wrangler.refresh.jsonc` ignored. Keep OAuth values and API tokens in GitHub/Cloudflare secret settings only.
- Do not expose PostgreSQL or Redis publicly. Change local Compose defaults before sharing the host.
- Heroku backup capture happens before app deployment. Keep migrations additive. App rollback does not restore changed database data; any PG restore must be deliberate and manual.
- ATS discovery only reads public job APIs. Application submission and Gmail sending remain outside automated checks.
