# Security and privacy assessment | 31 December 2026

## Scope and evidence

This review covers the source in this workspace: the loopback FastAPI service, Chrome extension, encrypted browser vault, Wrangler Cloudflare Worker with D1, the separate platform-host adapter with R2, PostgreSQL/Redis discovery services, CI workflows, and tests. It is a defensive code review and controlled test pass. It is not an external penetration test, a production configuration review, or a certification.

Checked evidence includes account isolation and stale-write tests, synthetic account deletion, local Host/Origin/API-header checks, CSP response checks, loopback-only synthetic ATS fixtures, bounded parsing/file tests, dependency audits, and local Docker service tests. The hosted adapters have no production credentials in this workspace, so their live identity-provider and storage configuration remains unverified.

## Data map

| Data | Where it is handled | Persistence and boundary |
| --- | --- | --- |
| Name, contact details, education, answers and job/application records | Browser dashboard and Chrome extension | The vault is encrypted in the browser with PBKDF2-SHA-256 (600,000 iterations) and AES-GCM-256 before local or hosted storage. Decryption uses the passphrase in the browser. |
| Optional resume PDF for an application batch | Browser IndexedDB and extension transfer | Optional browser-only encrypted storage; application attachment goes to the employer page only after the user starts the approved flow. The local parsing API does not persist uploaded files. |
| Hosted vault ciphertext and revision | Cloudflare D1 or the separate R2 adapter | Stores ciphertext and account/session metadata. The Wrangler deployment uses D1; R2 belongs to a separate platform-host adapter. |
| Session token | Browser cookie and D1 digest | The raw random token is in a Secure, HttpOnly, SameSite=Lax `__Host-` cookie. D1 stores its SHA-256 digest, owner ID and eight-hour expiry. |
| Public job listings and refresh metadata | Process cache, Redis, PostgreSQL, and optionally Cloudflare R2 | Public ATS data only. R2 uses fixed provider/slug object keys and small freshness sidecars. Redis contains cache and queue fields, not profile or resume values. PostgreSQL keys snapshots and jobs by provider, board slug and provider job ID. |
| Gmail recruiter signals | Browser Gmail API flow and encrypted workspace | The metadata path requests Gmail metadata scope and fetches From, Subject and Date headers. It proposes a signal; it does not change an application stage. Sending is a separate explicit user action and is not part of synchronization. |
| Local logs | API and worker | Current application logs use request-independent operational messages and exception types; they do not intentionally log profile fields, resume bytes or vault ciphertext. |

## Controls implemented

- **Local network boundary:** `Start.command` and the default local API bind to `127.0.0.1:9031`. The server checks the exact Host, same-origin Origin on non-GET calls, and the `X-HirePilot` header. A configured HTTPS origin is supported for a future deployment. OpenAPI and debug routes are disabled. These checks suit loopback mode and do not authenticate an internet-facing service.
- **Content security:** local and hosted pages set a restrictive CSP with `object-src 'none'`, `base-uri 'none'`, `frame-ancestors 'none'`, and allowlisted script, frame and API destinations. Responses also use `nosniff`, `no-store`, and `Referrer-Policy: no-referrer`.
- **Hosted authentication and authorization:** the Wrangler path uses Google OpenID Connect identity, verifies the returned email, stores only the Google subject and a digest of the random session ID, applies an eight-hour expiry, scopes vault reads/writes to the session owner, and uses optimistic revision checks. The R2 adapter scopes the object key to the platform-authenticated user ID and uses conditional writes.
- **Deletion:** local deletion clears the browser vault and stored resume. Hosted deletion requires typing `DELETE`; the D1 path removes the vault and all sessions for that account, while the platform R2 adapter deletes that user’s vault object. Synthetic tests verify confirmation and isolation. This does not delete the user’s Google account, Gmail, employer submissions, or data held by the hosting platform.
- **Input and file bounds:** the local API caps request bodies at 5 MB. PDF extraction rejects encrypted documents and documents over 15 pages. DOCX parsing limits ZIP entry count and expanded size; spreadsheet parsing caps rows and columns. Hosted account/vault and job proxy JSON is read with a byte limit while streaming, so requests without `Content-Length` cannot bypass those caps.
- **Discovery and SSRF controls:** provider and slug validation only form URLs for Lever, Greenhouse and Ashby. Redirects are rejected, upstream reads have size/time bounds, and retries apply only to public GET requests. The test-origin override requires an explicit test flag and a loopback target.
- **Queue and rate controls:** Redis provides atomic shared request windows and a deduplicated read-only refresh stream. Failed jobs retry with bounded attempts and go to a dead-letter stream. The loopback process fallback keeps a 10,000-client identity cap. PostgreSQL and Redis are private to the Compose network; only the loopback API port is published.
- **Hosted public board cache:** the scheduled R2 writer stores only public ATS responses and a per-board timestamp. The R2 bucket is intended to remain private and accessible only through the Worker binding and a bucket-scoped GitHub refresh token. The current workflow does not make the bucket public. Account-level R2 usage and GitHub Actions billing settings must be reviewed before enabling it.
- **Operational health and resource bounds:** `/healthz` checks configured PostgreSQL/Redis availability. PostgreSQL connection-pool maximum, in-memory cache entry count/size, and Redis board-snapshot caching are configurable. These improve resource control but do not add authentication.
- **Extension permissions:** Manifest V3 uses `activeTab`, `scripting`, `storage`, and `alarms`, with host permissions limited to Lever, Greenhouse and Ashby job pages. The dashboard bridge is limited to the HirePilot site and localhost. Form preview reads visible structure without sharing profile data. Unsupported controls, missing facts, login, CAPTCHA and declarations stop for human review.
- **Dependency and repository hygiene:** `package-lock.json` and exact Python requirement pins are present. Python requirements are not hash-locked, so installs do not enforce package digests. `.gitignore` and `.dockerignore` exclude environment files, keys/config, browser/runtime data, resumes/documents, backups, dependency directories and local state. The only example contacts file uses reserved example domains and is a synthetic fixture.

## Findings and remaining risk

| Severity | Finding | Status |
| --- | --- | --- |
| High before hardening | Hosted handlers previously relied on `Content-Length` checks before calling `request.json()`. Streaming bodies without that header were not bounded by application code. | Fixed: D1, R2 and board proxy paths now enforce streamed byte limits. Regression tests cover oversized bodies without setting a content-length header. |
| High if exposed | The local API has no user authentication. Host/Origin/header checks and loopback binding are not a remote authentication boundary. | Deployment constraint: keep it on loopback. A shared/network deployment needs a reviewed authenticated reverse proxy or service auth layer first. |
| Medium | No live OAuth/D1/R2 account was available. Cookie behavior, OAuth redirect configuration, production limits, actual account deletion, R2 access, and backup/restore have not been exercised against production resources. | Unverified; needs an owned test tenant and credentials. |
| Medium | Scheduled private-repository Actions can be delayed or missed. Its R2 token can update public board cache objects; misuse could cause quota consumption or stale/misleading data. | Use a bucket-scoped token, keep the bucket private, review workflow logs and freshness sidecars, and monitor account-wide free usage. |
| Medium | Gmail metadata sync has mocked tests only. The real OAuth consent, provider quotas, message matching and token revocation path have not been checked with an authorized test mailbox. | Unverified; no mailbox was read or email sent during this work. |
| Medium | Chrome automation still relies on employer DOM labels and form behavior. Custom widgets, radio/checkbox declarations, CAPTCHAs, logins and missing answers are intentionally reviewed manually. | Expected limitation; synthetic forms cover conservative handling. Do not broaden automation by guessing answers or clicking through consent. |
| Medium | Local PostgreSQL and Redis use development defaults. Compose is loopback-only, but defaults are not suitable for a shared host. There is no production backup schedule, restore drill, alerting or key rotation process. | Documented; keep these services local until an operator configures and verifies those controls. |
| Low | Dependency audit results only describe the lockfiles and installed environment at the time of the check. They do not prove runtime safety or exclude unknown vulnerabilities. | Re-run audits during release preparation. |
| Low | Python requirements specify exact versions but do not include hashes. The local vulnerability audit checked installed packages; pip installs do not verify a release digest for every package. | Consider generating a reviewed, hash-locked transitive requirements file as a separate release-hardening change. |
| Low | There is no third-party penetration test, formal threat model review, or mobile/browser accessibility audit in this milestone. | Not performed. |

## Operational checklist before any public deployment

1. Configure a dedicated Cloudflare test account, exact redirect origins, D1 schema, a private Standard R2 bucket, scoped secrets and environment protection; test login, expiry, logout, isolation, concurrency, deletion, and large-board reads there.
2. Keep the local API private. If a remote API is required, add a deliberate authentication boundary, TLS, trusted-proxy rules, abuse monitoring and a deployment-specific rate policy before exposing it.
3. Set unique high-entropy database and Redis credentials, preserve private network access, and verify PostgreSQL backup plus restore. Decide how Redis queue loss is recovered.
4. Review retention for job history, email headers, encrypted backups and stored PDFs. Verify that backups can be restored and deleted, and document key/passphrase recovery limits.
5. Run the full test suite, `npm audit`, `pip-audit`, container scan and dependency review against the release commit. Review generated extension files, manifest permissions and packaged archive contents.
6. Use a controlled mailbox and employer fixtures for integration checks. Keep employer submission, CAPTCHA, consent and real email sending outside automated tests.

## Test boundary

No real application, recruiter message or email was sent during this assessment. Employer page previews and ATS availability checks are read-only. Heroku, Cloudflare R2 and Worker deployments were not performed. The Heroku FastAPI route still lacks a user authentication layer and must stay behind an explicit deployment gate. The final local and Compose test totals are recorded in [TEST-REPORT.md](TEST-REPORT.md).
