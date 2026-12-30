# HirePilot verification report | 31 December 2026

Checks use synthetic user/application data, mocked Gmail, public ATS GETs, and controlled employer fixtures. No real email was sent and no real application was submitted.

## Local checks

| Check | Result |
| --- | --- |
| `bash Verify.command` | Passed. React/TypeScript build completed. `npm audit` found 0 vulnerabilities among 57 audited packages. Python unittest discovery completed and the generated Worker/account-isolation checks passed. |
| `npm test` | Passed. Node's built-in runner reported **65 passed, 0 failed, 0 skipped**; the direct core, platform, outreach, and Cloudflare route checks also passed. |
| Python dependency audit | `pip-audit -r requirements.txt` and `pip-audit -r requirements-load.txt` both reported no known vulnerabilities, including the Google Auth request transport. |
| Dashboard controls | Synthetic UI tests visited all nine destinations and exercised overview/search/reminders, job CRUD and filters, discovery/saved searches, recruiter template and contact imports, opt-out editing, outreach pagination, follow-up controls, personalized drafts, mocked Gmail, evidence drafting, local AI compose/rewrite, resume tools, encrypted backup/restore, PDF storage, extension pairing, and queue pause/resume/cancel/sync. A remote-session check verifies different Google account IDs get different encrypted local storage namespaces. |
| Dashboard layout | Chrome emulation checked onboarding at 320, 360, and 390 px and all nine routes at 390 px. Recorded viewport width matched document scroll width; no horizontal overflow was found. Physical phone and native file-picker behavior were not tested. |
| Application extension | Chrome for Testing 159.0.8154.112 passed the controlled fixture: unpaired rejection, synthetic pairing, one submission to the local synthetic employer, PDF attachment, confirmed receipt `QA-12345`, duplicate prevention, and request blocking. No real employer received a request. |
| Live Chrome previews | Four public ATS pages were opened in an isolated profile. The run filled and submitted no form; it blocked all 9 non-GET page requests. Two ION forms exposed CAPTCHA/declaration review controls; one Stripe page had no application fields. This read-only snapshot does not prove form compatibility for every board. |
| PostgreSQL + Redis integration | **41 passed, 0 skipped** in an isolated Python 3.13 container connected to PostgreSQL 17 and Redis 7.4. Coverage includes migration 003, synthetic Google sign-in/session creation, account separation, logout revocation, signed-token signature/audience/issuer/expiry checks, discovery, cache, rate limits, worker queue, retries, and service health. |
| Python default run | `bash Verify.command` ran **41 tests, 37 passed, 4 optional service skips** because the host run had no test service URLs. The separate PostgreSQL/Redis run above had both URLs set and no skips. |
| FastAPI remote auth | Anonymous API calls fail with 401; missing remote credentials, HTTPS host/origin, or database fail closed with 503. Synthetic Google ID tokens are verified locally with a test RSA key. Live Google credentials and consent were not used. |
| Docker image | The production image built with `auth.py` and the Google verifier. The service-backed test container connected to both private services and passed; no public service was started. |
| Workflow safety | Cloudflare R2 publishing is inert until `ENABLE_CLOUDFLARE_REFRESH=yes`; manual Worker deployment defaults false. Workflow test coverage checks the refresh opt-in gate. |
| Cloudflare R2 cache | Synthetic tests refresh all **107** catalog entries into data objects plus freshness sidecars, preserve prior data on failed fetches, and retry a Wrangler upload. A Worker route mock passes a 14 MB body without parsing it, reports an R2 cache hit, and rejects expired sidecar freshness in favor of the live route. No live Cloudflare object was read or written. |
| Heroku preparation | Procfile, Python version, migration script, workflow gate, backup-before-deploy and app rollback path are prepared. No Heroku CLI login, app, add-on, student-credit activation or deployment was available or attempted. |
| Benchmark evidence | The 31 December host-only synthetic pair completed at about 19.5 requests/second with zero failures. Cache-on p50/p95/p99 were 18/28/31 ms vs cache-off 27/57/79 ms, with 1/360 vs 376/376 synthetic ATS calls. See [BENCHMARKS.md](BENCHMARKS.md); this is one smoke pair, not a capacity claim. |

## GitHub and repository hygiene

`gh` 2.95.0 is installed and authenticated as `raghav-lab`. The repository `https://github.com/raghav-lab/HirePilot` was verified private before the latest push; `main` is at `6aad9ac` with the requested author identity. The five push checks inspected at that head were **queued**, and the test job had `runner_id: null`; no hosted CI result is claimed. Repository Actions are enabled and the workflow requests `ubuntu-latest`. GitHub Status currently reports Actions run-start delays and says the impact includes standard runners, consistent with the queue. The billing API requires an additional CLI `user` scope; account plan, remaining allowance, and overage controls are not visible with current authorization.

The full local Git object database, including unreachable objects, and all current tracked and untracked repository files were scanned for common credential signatures and sensitive paths. No credential-pattern match or non-fixture sensitive path was found. The three dashboard screenshots were visually reviewed and contain synthetic UI data. `examples/contacts.csv` contains two addresses under the reserved `example.org` domain; current test addresses use reserved `.example` domains. The repository-local Git identity and pushed commit match the requested name and email. Seven historical commit objects remain unreachable locally; two old root snapshots have different author identities, and none is part of pushed `main`. No history rewrite was performed. The requested author email remains in Git metadata; older project notes repeated it in prose, but current documentation omits that email.

## Hosted and external boundaries

- Cloudflare Worker, D1, R2, Google OAuth and the scheduled GitHub publisher have not been exercised against an owned Cloudflare account. Scheduled GitHub runs may be delayed or missed. Board data older than 36 hours is not served from R2 and falls back to the Worker live proxy, which has a 12 MB response cap.
- Heroku credits are not active here. The proposed Eco + Essential-0 + Mini service set is $13/month, exactly the current maximum monthly Student credit with no headroom. Heroku Scheduler uses Eco hours and is best effort. Remote auth is implemented, but Heroku, an owned custom domain, Google credentials, and production host verification are unconfigured.
- The latest live public-board validation and 107 fresh PostgreSQL snapshots were recorded on 30 December. The 31 December R2 test used synthetic records and does not make an updated live-listing claim.
- Google OAuth consent and live Gmail access were not tested. No recruiter email or real application was sent. Employer login, CAPTCHA, and uncertain answers remain manual review.

See [TASKS.md](TASKS.md), [DEPLOYMENT.md](DEPLOYMENT.md), [SECURITY-PRIVACY.md](SECURITY-PRIVACY.md), and [HANDOVER.md](HANDOVER.md) for remaining work and external setup.
