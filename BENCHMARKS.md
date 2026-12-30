# HirePilot performance report | 31 December 2026

## Local cache comparison | 29 December

These are two cache-off/cache-on pairs against the same loopback-only synthetic ATS fixture. No employer board, application form, profile, resume, mailbox, application, or email was used.

| Pair | Cache | Requests | Throughput | p50 | p95 | p99 | Peak API RSS | Failures | Fixture calls / board requests |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | Off | 560 | 18.84 req/s | 28 ms | 34 ms | 37 ms | 72.22 MB | 0 / 560 | 380 / 380 (0%) |
| 1 | On | 560 | 18.97 req/s | 13 ms | 27 ms | 160 ms | 70.72 MB | 0 / 560 | 1 / 375 (99.73% avoided) |
| 2 | Off | 560 | 18.96 req/s | 25 ms | 33 ms | 49 ms | 73.05 MB | 0 / 560 | 368 / 368 (0%) |
| 2 | On | 560 | 18.96 req/s | 18 ms | 25 ms | 27 ms | 70.72 MB | 0 / 560 | 1 / 381 (99.74% avoided) |

The cached runs reduced p50 and p95 in both pairs and avoided 99.7% of repeated synthetic upstream calls. Throughput stayed close to 19 requests/second because the scenario paces each of its 10 users at two requests/second. Peak RSS varied by about 2.3 MB across samples. The first cached run had a 160 ms p99 while the repeated run had 27 ms, so the two samples do not support a stable p99 improvement claim. This run is a cache comparison, not a capacity estimate.

## Method for the 29 December runs

- Locust 2.48.0, Python 3.13.2, 10 users, 2 users/second spawn rate, 30 seconds per run.
- Weighted tasks: four synthetic `POST /api/jobs` lookups for each dashboard `GET /` and board catalog `GET /boards.js` task. Each fixture response contains 300 generated postings and an `example.invalid` apply URL.
- The app and fixture bind to random loopback ports. The test-only origin override rejects non-loopback addresses. Only the local HirePilot service and fixture were called.
- Cache-off sets `HIREPILOT_DISABLE_DISCOVERY_CACHE=1`; cache-on uses the bounded process cache. Both runs include the current retry and rate-limit code. PostgreSQL and Redis were not connected during this benchmark.
- Peak RSS is the local API process maximum sampled by `psutil` every 100 ms. It excludes Locust, PostgreSQL, Redis, Docker, and the fixture process.
- Percentiles are Locust’s approximated response-time percentiles. Each row has 560 total requests and roughly 370 board POSTs; p99 values are therefore sensitive to a few slow requests.

## Reproduction

```sh
python3 -m venv .venv-load
.venv-load/bin/python -m pip install -r requirements-load.txt
.venv-load/bin/python tests/load/run_local.py --cache-mode off --users 10 --spawn-rate 2 --duration 30 --output /private/tmp/hirepilot-off
.venv-load/bin/python tests/load/run_local.py --cache-mode on --users 10 --spawn-rate 2 --duration 30 --output /private/tmp/hirepilot-on
```

The runner writes Locust CSV files and a JSON summary under the selected output prefix. The 29 December host-only runs had no PostgreSQL/Redis load. The Compose-backed pair below includes both services; multi-instance performance remains unmeasured.

## Compose-backed cache comparison | 30 December

This matched pair used the running local Compose stack with PostgreSQL 17, Redis 7.4, and a disposable API/fixture container. The fixture generated 300 synthetic postings with `example.invalid` apply URLs. No employer board, profile, resume, mailbox, application, or email was used.

| Cache | Requests | Throughput | p50 | p95 | p99 | API avg CPU | API peak CPU | API peak RSS | Failures | Fixture calls / board requests |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Off | 560 | 18.95 req/s | 42 ms | 68 ms | 74 ms | 15.16% | 105.60% | 136.62 MB | 0 / 560 | 365 / 365 (0% avoided) |
| On | 560 | 18.96 req/s | 17 ms | 27 ms | 31 ms | 4.48% | 39.20% | 69.73 MB | 0 / 560 | 1 / 372 (99.73% avoided) |

The task mix and pacing were identical: 10 users, 2 users/second spawn, 30 seconds, weighted board lookups plus dashboard and catalog GETs. API process CPU was sampled every 100 ms and can exceed 100% when a process uses more than one core. RSS and CPU exclude Locust, the fixture process, PostgreSQL, Redis, and the Colima VM. With caching enabled, the first cold miss populated PostgreSQL and Redis; repeated requests mostly hit the API process cache. The avoided-call metric therefore measures end-to-end cache effectiveness, not the Redis hit ratio alone.

This is one matched Compose pair, not a capacity test. p99 is based on roughly 560 requests and is sensitive to a few slow samples. No stable p99 improvement or production throughput claim is made. The earlier host-only pairs are preserved above for comparison; the workload was paced near 19 requests/second in both environments.

## Host-only repeat | 31 December

The updated API and Google-auth dependency set were rechecked against a new synthetic loopback ATS fixture. Each mode used 10 paced users for 30 seconds, with the same task mix and 3 users/second spawn rate. The two samples ran separately and had slightly different request counts.

| Cache | Requests | Throughput | p50 | p95 | p99 | API avg CPU | API peak CPU | API peak RSS | Failures | Fixture calls / board requests |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Off | 576 | 19.50 req/s | 27 ms | 57 ms | 79 ms | 6.80% | 47.60% | 85.98 MB | 0 / 576 | 376 / 376 (0% avoided) |
| On | 556 | 19.49 req/s | 18 ms | 28 ms | 31 ms | 3.55% | 30.20% | 83.38 MB | 0 / 556 | 1 / 360 (99.72% avoided) |

The samples had no failed requests and the cache-on sample made one synthetic upstream call. Request-count variance and approximate percentiles limit direct tail-latency comparisons; this is a smoke benchmark, not a capacity estimate. PostgreSQL and Redis were not connected during this host-only repeat. The Compose-backed pair remains the service-load evidence above.

## Hosted cache work | 31 December

The GitHub Actions + R2 publisher and Worker streaming route have functional synthetic coverage, including a 14 MB mocked response and all 107 catalog entries. No Cloudflare account or live R2 object was used, so there is no hosted latency, throughput, quota, or cache-hit benchmark to report. Treat R2 as an architecture and correctness check until a user-configured Free account can be measured independently.
