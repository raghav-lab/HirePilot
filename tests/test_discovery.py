import os
import unittest
import urllib.error
import time
import uuid
from concurrent.futures import ThreadPoolExecutor
from unittest.mock import patch

from discovery import (
    DiscoveryService,
    DiscoveryUnavailable,
    JOB_QUEUE_STREAM,
    PostgresBoardStore,
    InvalidBoard,
    RateLimited,
    RateLimiter,
    RedisBoardQueue,
    _job_rows,
    _MemoryCache,
    board_url,
    fetch_board,
)
from worker import load_public_boards, maybe_schedule_refresh, process_entry, refresh_once


class Response:
    def __init__(self, body):
        self.body = body

    def __enter__(self):
        return self

    def __exit__(self, *_args):
        return None

    def read(self, _size):
        return self.body


class Opener:
    def __init__(self, action):
        self.action = action

    def open(self, request, timeout):
        self.assert_timeout = timeout == 15
        self.assert_accept = request.get_header("Accept") == "application/json"
        self.user_agent = request.get_header("User-agent")
        result = self.action()
        if isinstance(result, Exception):
            raise result
        return Response(result)


class FakeRedis:
    def __init__(self):
        self.values = {}
        self.entries = []

    def set(self, key, value, nx=False, ex=None):
        if nx and key in self.values:
            return False
        self.values[key] = value
        return True

    def xadd(self, stream, fields, **_kwargs):
        self.entries.append((stream, fields))
        return str(len(self.entries))

    def eval(self, _script, _key_count, dedupe, stream, _ttl, provider, slug, identity):
        if dedupe in self.values:
            return 1
        self.values[dedupe] = "1"
        self.entries.append((stream, {
            "provider": provider, "slug": slug, "attempt": "0", "idempotency_key": identity,
        }))
        return "1-0"

    def delete(self, key):
        self.values.pop(key, None)


class QueueActions:
    def __init__(self):
        self.calls = []

    def retry(self, fields, attempt):
        self.calls.append(("retry", fields["attempt"], attempt))

    def dead_letter(self, fields, error_type):
        self.calls.append(("dead", fields["attempt"], error_type))

    def release(self, provider, slug):
        self.calls.append(("release", provider, slug))

    def ack(self, entry_id):
        self.calls.append(("ack", entry_id))


class DiscoveryTests(unittest.TestCase):
    def test_memory_cache_respects_entry_budget(self):
        cache = _MemoryCache(max_entries=2, max_entry_bytes=12)
        now = time.time()
        cache.set("small", {"payload": {"id": "ok"}, "fetched_at": now, "expires_at": now + 300})
        cache.set("large", {"payload": {"text": "x" * 100}, "fetched_at": now, "expires_at": now + 300})
        self.assertIsNotNone(cache.get("small", now))
        self.assertIsNone(cache.get("large", now))

    def test_redis_board_cache_can_be_disabled_without_disabling_rate_limit_redis(self):
        class Redis:
            def __init__(self):
                self.calls = []
            def get(self, key):
                self.calls.append(("get", key))
                return None
            def setex(self, *args):
                self.calls.append(("setex", args[0]))
        service = object.__new__(DiscoveryService)
        service.redis = Redis()
        service.redis_board_cache = False
        self.assertIsNone(service._redis_read("lever", "fixture"))
        service._redis_write("lever", "fixture", {"payload": [], "fetched_at": 1, "expires_at": 2})
        self.assertEqual(service.redis.calls, [])

    def test_one_off_refresh_retries_failures_and_prunes_old_snapshots(self):
        class Store:
            def __init__(self):
                self.pruned = 0
            def prune(self):
                self.pruned += 1
        class Service:
            def __init__(self):
                self.pg = Store()
                self.calls = {}
            def refresh(self, provider, slug):
                key = (provider, slug)
                self.calls[key] = self.calls.get(key, 0) + 1
                if key == ("ashby", "retry") and self.calls[key] == 1:
                    raise TimeoutError("synthetic upstream timeout")
                if key == ("lever", "failed"):
                    raise TimeoutError("synthetic upstream timeout")
        service = Service()
        delays = []
        result = refresh_once(service, [("ashby", "retry"), ("lever", "failed")], delay=delays.append, attempts=2)
        self.assertEqual(result, {"catalog": 2, "refreshed": 1, "failed": 1, "cleanup_failed": False})
        self.assertEqual(service.calls[("ashby", "retry")], 2)
        self.assertEqual(service.calls[("lever", "failed")], 2)
        self.assertEqual(service.pg.pruned, 1)
        self.assertEqual(delays, [1.0, 1.0])

    def test_test_fixture_is_loopback_only_and_explicit(self):
        with patch.dict(os.environ, {
            "HIREPILOT_ENABLE_TEST_ATS": "1",
            "HIREPILOT_TEST_ATS_BASE_URL": "http://127.0.0.1:9040",
        }):
            self.assertEqual(board_url("greenhouse", "fixture-board"), "http://127.0.0.1:9040/greenhouse/fixture-board")
        with patch.dict(os.environ, {
            "HIREPILOT_ENABLE_TEST_ATS": "1",
            "HIREPILOT_TEST_ATS_BASE_URL": "https://employer.example/api",
        }):
            with self.assertRaises(InvalidBoard):
                board_url("greenhouse", "fixture-board")
        with patch.dict(os.environ, {
            "HIREPILOT_ENABLE_TEST_ATS": "0",
            "HIREPILOT_TEST_ATS_BASE_URL": "http://localhost:9040",
        }):
            with self.assertRaises(InvalidBoard):
                board_url("greenhouse", "fixture-board")

    def test_fetch_retries_transient_get_error(self):
        actions = [urllib.error.URLError("fixture connection reset"), b'{"jobs":[]}']
        calls = []
        openers = []

        def make_opener(_handler):
            opener = Opener(lambda: actions.pop(0))
            openers.append(opener)
            return opener

        result = fetch_board(
            "greenhouse", "fixture-board", opener_factory=make_opener,
            sleep=lambda _delay: calls.append("retry"),
        )
        self.assertEqual(result, {"jobs": []})
        self.assertEqual(calls, ["retry"])
        self.assertTrue(all(opener.assert_timeout and opener.assert_accept for opener in openers))
        self.assertTrue(all("public ATS job discovery" in opener.user_agent for opener in openers))

    def test_oversized_ashby_board_retries_without_optional_compensation(self):
        urls = []
        actions = [b" " * 15_000_001, b'{"jobs":[{"title":"Synthetic role"}]}' ]

        class Capture:
            def open(self, request, timeout):
                self.timeout = timeout
                urls.append(request.full_url)
                self.accept = request.get_header("Accept")
                self.user_agent = request.get_header("User-agent")
                return Response(actions.pop(0))

        opener = Capture()
        result = fetch_board("ashby", "openai", opener_factory=lambda _handler: opener)
        self.assertEqual(result, {"jobs": [{"title": "Synthetic role"}]})
        self.assertEqual(len(urls), 2)
        self.assertIn("includeCompensation=true", urls[0])
        self.assertIn("includeCompensation=false", urls[1])
        self.assertEqual(opener.timeout, 15)
        self.assertEqual(opener.accept, "application/json")
        self.assertIn("public ATS job discovery", opener.user_agent)

    def test_fetch_does_not_retry_unknown_board(self):
        calls = []

        def make_opener(_handler):
            def fail():
                calls.append("request")
                return urllib.error.HTTPError("https://example.invalid", 404, "missing", {}, None)
            return Opener(fail)

        with self.assertRaises(DiscoveryUnavailable):
            fetch_board("greenhouse", "fixture-board", opener_factory=make_opener, sleep=lambda _delay: None)
        self.assertEqual(calls, ["request"])

    def test_cache_hit_prevents_duplicate_fetch(self):
        calls = []

        def fetch(provider, slug):
            calls.append((provider, slug))
            return {"jobs": [{"id": "synthetic-1"}]}

        with patch.dict(os.environ, {"DATABASE_URL": "", "REDIS_URL": ""}):
            service = DiscoveryService(fetcher=fetch)
            try:
                self.assertEqual(service.lookup("greenhouse", "fixture-board")[1], "miss")
                self.assertEqual(service.lookup("greenhouse", "fixture-board")[1], "memory-hit")
                self.assertEqual(len(calls), 1)
            finally:
                service.close()

    def test_salary_and_job_fields_are_kept_without_guessing(self):
        rows = _job_rows("greenhouse", "fixture-board", {"jobs": [
            {"id": "synthetic-1", "title": "Graduate Engineer", "location": {"name": "Pune"},
             "employmentType": "Full time", "salaryRange": {"min": 600000, "max": 900000, "currency": "INR", "period": "yearly"}},
            {"id": "synthetic-2", "title": "Graduate Engineer", "compensation": "Competitive"},
            {"id": "synthetic-1", "title": "Graduate Engineer Updated", "location": {"name": "Pune"},
             "salaryRange": {"min": 600000, "max": 900000, "currency": "INR", "period": "annual"}},
        ]}, 1_800_000_000)
        self.assertEqual(len(rows), 2)
        self.assertEqual(rows[0]["title"], "Graduate Engineer Updated")
        self.assertEqual(rows[0]["salary_currency"], "INR")
        self.assertEqual(str(rows[0]["salary_min"]), "600000.00")
        self.assertEqual(rows[0]["salary_period"], "annual")
        self.assertIsNone(rows[1]["salary_min"])
        self.assertEqual(rows[0]["location"], "Pune")

    def test_process_rate_limit(self):
        limiter = RateLimiter(limit=2, window_seconds=60)
        limiter.check("127.0.0.1:jobs")
        limiter.check("127.0.0.1:jobs")
        with self.assertRaises(RateLimited):
            limiter.check("127.0.0.1:jobs")
        for index in range(limiter.PROCESS_IDENTITY_CAP + 25):
            limiter.check("synthetic-client:" + str(index))
        self.assertEqual(len(limiter.entries), limiter.PROCESS_IDENTITY_CAP)

    def test_refresh_queue_deduplicates_board_identity(self):
        redis = FakeRedis()
        queue = RedisBoardQueue(redis)
        self.assertTrue(queue.enqueue("greenhouse", "fixture-board"))
        self.assertTrue(queue.enqueue("greenhouse", "fixture-board"))
        self.assertEqual(len(redis.entries), 1)
        fields = redis.entries[0][1]
        self.assertEqual(fields["attempt"], "0")
        self.assertEqual(len(fields["idempotency_key"]), 64)

    def test_background_worker_schedules_the_shared_public_board_catalog_once_per_interval(self):
        class ScheduleQueue:
            def __init__(self):
                self.items = set()

            def enqueue(self, provider, slug):
                identity = (provider, slug)
                if identity in self.items:
                    return False
                self.items.add(identity)
                return True

        boards = load_public_boards()
        self.assertEqual(len(boards), 107)
        self.assertEqual(len(set(boards)), len(boards))
        self.assertTrue(all(provider in {"lever", "greenhouse", "ashby"} for provider, _slug in boards))
        queue = ScheduleQueue()
        next_run, queued = maybe_schedule_refresh(queue, boards, now=99, next_refresh=100, interval=86400)
        self.assertEqual((next_run, queued), (100, 0))
        next_run, queued = maybe_schedule_refresh(queue, boards, now=100, next_refresh=100, interval=86400)
        self.assertEqual((next_run, queued), (86500, 107))
        later, queued = maybe_schedule_refresh(queue, boards, now=86499, next_refresh=next_run, interval=86400)
        self.assertEqual((later, queued), (86500, 0))

    def test_worker_retries_then_dead_letters_without_duplicate_dispatch(self):
        class FailedService:
            def refresh(self, _provider, _slug):
                raise RuntimeError("synthetic upstream failure")

        queue = QueueActions()
        delays = []
        result = process_entry(queue, FailedService(), "entry-1", {
            "provider": "greenhouse", "slug": "fixture-board", "attempt": "2",
        }, delay=delays.append)
        self.assertEqual(result, "retry-queued")
        self.assertEqual(queue.calls, [("retry", "2", 3), ("ack", "entry-1")])
        self.assertEqual(delays, [1.0])

        queue = QueueActions()
        result = process_entry(queue, FailedService(), "entry-2", {
            "provider": "greenhouse", "slug": "fixture-board", "attempt": "3",
        }, delay=delays.append)
        self.assertEqual(result, "dead-lettered")
        self.assertEqual(queue.calls[0], ("dead", "3", "RuntimeError"))
        self.assertEqual(queue.calls[-1], ("ack", "entry-2"))

    @unittest.skipUnless(os.getenv("HP_TEST_DATABASE_URL"), "HP_TEST_DATABASE_URL is not configured")
    def test_postgres_snapshot_normalization_and_search(self):
        store = PostgresBoardStore(os.environ["HP_TEST_DATABASE_URL"])
        slug = "test-" + uuid.uuid4().hex[:12]
        concurrent_slug = "test-" + uuid.uuid4().hex[:12]
        now = time.time()
        try:
            store.ensure_schema()
            store.set("greenhouse", slug, {"jobs": [{
                "id": "synthetic-pg-job",
                "title": "Graduate Engineer 2027",
                "location": {"name": "Pune, India"},
                "employmentType": "Full time",
                "salaryRange": {"min": 600000, "max": 900000, "currency": "INR", "period": "annual"},
            }, {
                "id": "synthetic-pg-min-only",
                "title": "Graduate Engineer 2027",
                "location": {"name": "Pune, India"},
                "salaryRange": {"min": 800000, "currency": "INR", "period": "annual"},
            }]}, now, now + 300)
            cached = store.get("greenhouse", slug)
            self.assertEqual(cached["payload"]["jobs"][0]["id"], "synthetic-pg-job")
            rows = store.search("Graduate Engineer", "Pune", 700000, "INR", "annual", 100)
            self.assertTrue(any(row[1] == slug and row[2] == "synthetic-pg-job" for row in rows))
            self.assertTrue(any(row[1] == slug and row[2] == "synthetic-pg-min-only" for row in rows))
            monthly = store.search("Graduate Engineer", "Pune", 700000, "INR", "monthly", 100)
            self.assertFalse(any(row[1] == slug for row in monthly))
            with store.pool.connection() as conn:
                indexes = {row[0] for row in conn.execute(
                    "SELECT indexname FROM pg_indexes WHERE tablename = 'hirepilot_discovered_jobs'"
                ).fetchall()}
            self.assertIn("hirepilot_discovered_jobs_search_idx", indexes)
            self.assertIn("hirepilot_discovered_jobs_salary_idx", indexes)
            self.assertIn("hirepilot_discovered_jobs_posted_idx", indexes)

            def save_snapshot(index):
                store.set("greenhouse", concurrent_slug, {"jobs": [{
                    "id": "concurrent-" + str(index), "title": "Concurrent Graduate Engineer",
                }]}, now + index, now + 300 + index)

            with ThreadPoolExecutor(max_workers=4) as executor:
                list(executor.map(save_snapshot, range(8)))
            with store.pool.connection() as conn:
                count = conn.execute(
                    "SELECT count(*) FROM hirepilot_discovered_jobs WHERE provider=%s AND board_slug=%s",
                    ("greenhouse", concurrent_slug),
                ).fetchone()[0]
            self.assertEqual(count, 1)
        finally:
            with store.pool.connection() as conn:
                conn.execute("DELETE FROM hirepilot_board_snapshots WHERE provider=%s AND board_slug IN (%s,%s)", ("greenhouse", slug, concurrent_slug))
            store.close()

    @unittest.skipUnless(os.getenv("HP_TEST_REDIS_URL"), "HP_TEST_REDIS_URL is not configured")
    def test_redis_queue_dedup_and_atomic_rate_limit(self):
        import redis
        client = redis.Redis.from_url(os.environ["HP_TEST_REDIS_URL"], decode_responses=True)
        stream = JOB_QUEUE_STREAM + ":test:" + uuid.uuid4().hex[:12]
        queue = RedisBoardQueue(
            client, stream=stream, group="test-" + uuid.uuid4().hex[:12], claim_idle_ms=5,
        )
        slug = "test-" + uuid.uuid4().hex[:12]
        cache_slug = "test-" + uuid.uuid4().hex[:12]
        cache_key = "hirepilot:board:v1:greenhouse:" + cache_slug
        try:
            queue.ensure_group()
            self.assertTrue(queue.enqueue("greenhouse", slug))
            self.assertTrue(queue.enqueue("greenhouse", slug))
            messages = queue.read("crashed-consumer", block_ms=1)
            self.assertEqual(len(messages[0][1]), 1)
            entry_id = messages[0][1][0][0]
            time.sleep(0.01)
            reclaimed = queue.read("recovery-consumer", block_ms=1)
            self.assertEqual(reclaimed[0][1][0][0], entry_id)

            class FailOnceService:
                calls = 0

                def refresh(self, _provider, _slug):
                    self.calls += 1
                    if self.calls == 1:
                        raise RuntimeError("synthetic transient error")

            service = FailOnceService()
            result = process_entry(queue, service, entry_id, reclaimed[0][1][0][1], delay=lambda _seconds: None)
            self.assertEqual(result, "retry-queued")
            retry_message = queue.read("recovery-consumer", block_ms=1)[0][1][0]
            self.assertEqual(retry_message[1]["attempt"], "1")
            self.assertEqual(process_entry(queue, service, retry_message[0], retry_message[1]), "completed")
            self.assertEqual(client.xlen(stream), 0)

            dead_slug = "test-" + uuid.uuid4().hex[:12]
            queue.enqueue("greenhouse", dead_slug)
            dead_entry = queue.read("dead-consumer", block_ms=1)[0][1][0]

            class FailedService:
                def refresh(self, *_args):
                    raise RuntimeError("synthetic permanent error")

            result = process_entry(
                queue, FailedService(), dead_entry[0], {**dead_entry[1], "attempt": "3"},
                delay=lambda _seconds: None,
            )
            self.assertEqual(result, "dead-lettered")
            dead_rows = client.xrange(stream + ":dead")
            self.assertEqual(len(dead_rows), 1)
            self.assertEqual(dead_rows[0][1]["error_type"], "RuntimeError")

            limiter = RateLimiter(client, limit=2)
            identity = "test:" + uuid.uuid4().hex
            limiter.check(identity)
            limiter.check(identity)
            with self.assertRaises(RateLimited):
                limiter.check(identity)
            concurrent_identity = "test-concurrent:" + uuid.uuid4().hex

            def attempt(_index):
                try:
                    limiter.check(concurrent_identity)
                    return True
                except RateLimited:
                    return False

            with ThreadPoolExecutor(max_workers=12) as executor:
                results = list(executor.map(attempt, range(24)))
            self.assertEqual(sum(results), 2)

            fetch_calls = []

            def fetch(provider, board_slug):
                fetch_calls.append((provider, board_slug))
                return {"jobs": [{"id": "synthetic-redis-cache"}]}

            redis_url = os.environ["HP_TEST_REDIS_URL"]
            with patch.dict(os.environ, {"DATABASE_URL": "", "REDIS_URL": redis_url, "HIREPILOT_WORKER_ENABLED": "0"}):
                first = DiscoveryService(fetcher=fetch)
                self.assertEqual(first.lookup("greenhouse", cache_slug)[1], "miss")
                first.close()
                second = DiscoveryService(fetcher=fetch)
                try:
                    self.assertEqual(second.lookup("greenhouse", cache_slug)[1], "redis-hit")
                finally:
                    second.close()
            self.assertEqual(len(fetch_calls), 1)
        finally:
            queue.release("greenhouse", slug)
            client.delete(stream, stream + ":dead", cache_key, cache_key + ":stale")
            client.close()


if __name__ == "__main__":
    unittest.main()
