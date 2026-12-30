# HirePilot verification report | 31 December 2026

Checks use synthetic user/application data, mocked Gmail, public ATS GETs, and controlled employer fixtures. No real email was sent and no real application was submitted.

## Local checks

| Check | Result |
| --- | --- |
| `bash Verify.command` | Passed. React/TypeScript build completed. `npm audit` found 0 vulnerabilities among 57 audited packages. Python unittest discovery completed and the generated Worker/account-isolation checks passed. |
| `npm test` | Passed. Node's built-in runner reported **64 passed, 0 failed, 0 skipped**; the command's direct core, platform, outreach, and Cloudflare route checks also passed. |
| Python dependency audit | `pip-audit -r requirements.txt` and `pip-audit -r requirements-load.txt` both reported no known vulnerabilities. |
| Dashboard controls | Synthetic UI tests visited all nine destinations and exercised overview/search/reminders, job CRUD and filters, discovery/saved searches, recruiter template and contact imports, opt-out editing, outreach pagination, follow-up controls, personalized drafts, mocked Gmail, evidence drafting, local AI compose/rewrite, resume tools, encrypted backup/restore, PDF storage, extension pairing, and queue pause/resume/cancel/sync. |
| Dashboard layout | Chrome emulation checked onboarding at 320, 360, and 390 px and all nine routes at 390 px. Recorded viewport width matched document scroll width; no horizontal overflow was found. Physical phone and native file-picker behavior were not tested. |
| Application extension | The controlled Chrome for Testing 159.0.8154.112 fixture passed pairing, PDF attachment, one synthetic receipt, duplicate rejection and network blocking. It did not submit an employer application. |
| PostgreSQL + Redis integration | **36 passed, 0 skipped** in a temporary Python 3.13 test container connected to the local PostgreSQL 17 and Redis 7.4 services. This includes schema/snapshot, concurrency, cache, shared rate limit, queue reclaim, retry, recovery, one-shot refresh, memory budget, oversize fallback, and deploy-gate coverage. |
| Python default run | `bash Verify.command` ran **36 tests, 34 passed, 2 optional service skips** because integration URLs were unset. The separate service-backed run above had both URLs set and no skips. |
| FastAPI health and origin | Unit checks verify loopback behavior, allow a configured HTTPS origin, return 200 when optional backing services are healthy, and return a generic 503 when a configured service is unavailable. No connection detail is returned. |
| Local Docker health | Rebuilt Compose API and worker were healthy alongside PostgreSQL 17 and Redis 7.4; `http://127.0.0.1:9031/healthz` returned `{"status":"ok"}`. |
| Workflow safety | Cloudflare R2 publishing is inert until `ENABLE_CLOUDFLARE_REFRESH=yes`; manual Worker deployment defaults false. Workflow test coverage checks the refresh opt-in gate. |
| Cloudflare R2 cache | Synthetic tests refresh all **107** catalog entries into data objects plus freshness sidecars, preserve prior data on failed fetches, and retry a Wrangler upload. A Worker route mock passes a 14 MB body without parsing it, reports an R2 cache hit, and rejects expired sidecar freshness in favor of the live route. No live Cloudflare object was read or written. |
| Heroku preparation | Procfile, Python version, migration script, workflow gate, backup-before-deploy and app rollback path are prepared. No Heroku CLI login, app, add-on, student-credit activation or deployment was available or attempted. |
| Benchmark evidence | The existing 30 December synthetic Compose comparison remains the latest recorded benchmark: 560 requests per cache mode, zero failures, paced about 19 req/s; cache-on p50/p95 were 17/27 ms vs 42/68 ms and avoided 99.73% of repeated fixture upstream calls. See [BENCHMARKS.md](BENCHMARKS.md); this is not a capacity claim. |

## GitHub and repository hygiene

`gh` 2.95.0 is installed and authenticated as `raghav-lab`. The private repository `https://github.com/raghav-lab/HirePilot` is updated on remote `main`. Recent GitHub Actions runs remain **queued**, with no runner assigned; no hosted CI result is claimed. GitHub Status currently reports Actions operational, which does not establish the cause of the queue delay.

The full local Git object database, including unreachable objects, and all current tracked and untracked repository files were scanned for common credential signatures and sensitive paths. No credential-pattern match or non-fixture sensitive path was found. The three dashboard screenshots were visually reviewed and contain synthetic UI data. `examples/contacts.csv` contains two addresses under the reserved `example.org` domain; current test addresses use reserved `.example` domains. All six commits reachable from `main` use the requested Git identity. Seven historical commit objects remain unreachable locally; two old root snapshots have different author identities, and none is part of pushed `main`. No history rewrite was performed. The requested author email remains in Git metadata; older project notes repeated it in prose, but current documentation omits that email.

## Hosted and external boundaries

- Cloudflare Worker, D1, R2, Google OAuth and the scheduled GitHub publisher have not been exercised against an owned Cloudflare account. Scheduled GitHub runs may be delayed or missed. Board data older than 36 hours is not served from R2 and falls back to the Worker live proxy, which has a 12 MB response cap.
- Heroku credits are not active here. The proposed Eco + Essential-0 + Mini service set is $13/month, exactly the current maximum monthly Student credit with no headroom. Heroku Scheduler uses Eco hours and is best effort. Heroku public API use is blocked pending remote authentication.
- The latest live public-board validation and 107 fresh PostgreSQL snapshots were recorded on 30 December. The 31 December R2 test used synthetic records and does not make an updated live-listing claim.
- Google OAuth consent, Gmail inbox access, real recruiter email, employer login, CAPTCHA and real application submission were not tested.

See [TASKS.md](TASKS.md), [DEPLOYMENT.md](DEPLOYMENT.md), [SECURITY-PRIVACY.md](SECURITY-PRIVACY.md), and [HANDOVER.md](HANDOVER.md) for remaining work and external setup.
