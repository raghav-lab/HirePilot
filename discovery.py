"""Read-only ATS discovery, cache, queue, and rate-limit primitives."""
import hashlib
import json
import logging
import os
import random
import re
import threading
import time
import urllib.error
import urllib.request
import uuid
from collections import OrderedDict, defaultdict, deque
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation
from pathlib import Path
from urllib.parse import urlparse

LOGGER = logging.getLogger("hirepilot.discovery")
BOARDS = {
    "lever": "https://api.lever.co/v0/postings/{}?mode=json",
    "greenhouse": "https://boards-api.greenhouse.io/v1/boards/{}/jobs?content=true",
    "ashby": "https://api.ashbyhq.com/posting-api/job-board/{}?includeCompensation=true",
}
BOARD_SLUG = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,89}$")
TRANSIENT_HTTP_STATUS = {408, 425, 429, 500, 502, 503, 504}
DEFAULT_CACHE_TTL = 300
DEFAULT_STALE_TTL = 3600
JOB_QUEUE_STREAM = "hirepilot:board-refresh:v1"
JOB_QUEUE_GROUP = "hirepilot-board-refreshers-v1"


class InvalidBoard(ValueError):
    pass


class DiscoveryUnavailable(RuntimeError):
    pass


class RateLimited(RuntimeError):
    def __init__(self, retry_after):
        self.retry_after = max(1, int(retry_after))
        super().__init__("Rate limit exceeded")


def validate_board(provider, slug):
    if provider not in BOARDS or not isinstance(slug, str) or not BOARD_SLUG.fullmatch(slug):
        raise InvalidBoard("Invalid board ID")
    return provider, slug


def board_url(provider, slug):
    validate_board(provider, slug)
    test_base = os.getenv("HIREPILOT_TEST_ATS_BASE_URL", "")
    if test_base:
        target = urlparse(test_base)
        if (
            os.getenv("HIREPILOT_ENABLE_TEST_ATS") != "1"
            or target.scheme != "http"
            or target.hostname not in ("127.0.0.1", "localhost")
            or target.port is None
            or target.path not in ("", "/")
            or target.query
            or target.fragment
            or target.username
            or target.password
        ):
            raise InvalidBoard("Test ATS must be a loopback fixture")
        return test_base.rstrip("/") + "/" + provider + "/" + slug
    return BOARDS[provider].format(slug)


def fetch_board(provider, slug, *, attempts=3, opener_factory=None, sleep=time.sleep):
    """Fetch a public board endpoint with bounded retries for transient GET failures."""
    url = board_url(provider, slug)
    request = urllib.request.Request(url, headers={
        "Accept": "application/json",
        "User-Agent": "HirePilot/0.8 (+public ATS job discovery; no form submissions)",
    })
    opener_factory = opener_factory or urllib.request.build_opener
    last_error = None
    for attempt in range(attempts):
        try:
            opener = opener_factory(_NoRedirect())
            with opener.open(request, timeout=15) as response:
                raw = response.read(15_000_001)
            if len(raw) > 15_000_000:
                smaller_url = url.replace("includeCompensation=true", "includeCompensation=false")
                if provider == "ashby" and smaller_url != url:
                    smaller_request = urllib.request.Request(smaller_url, headers=request.headers)
                    with opener.open(smaller_request, timeout=15) as response:
                        raw = response.read(15_000_001)
                if len(raw) > 15_000_000:
                    raise DiscoveryUnavailable("ATS board response exceeds size limit")
            return json.loads(raw)
        except urllib.error.HTTPError as exc:
            last_error = exc
            if exc.code not in TRANSIENT_HTTP_STATUS or attempt + 1 >= attempts:
                break
        except (urllib.error.URLError, TimeoutError, OSError, json.JSONDecodeError) as exc:
            last_error = exc
            if attempt + 1 >= attempts:
                break
        sleep(min(0.15 * (2 ** attempt) + random.random() * 0.05, 1.0))
    raise DiscoveryUnavailable(type(last_error).__name__ if last_error else "ATS request failed") from None


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *_args):
        return None


def _job_rows(provider, slug, payload, fetched_at):
    raw_rows = payload if isinstance(payload, list) else payload.get("jobs", []) if isinstance(payload, dict) else []
    if not isinstance(raw_rows, list):
        return []
    output = {}
    for job in raw_rows[:2000]:
        if not isinstance(job, dict):
            continue
        job_id = job.get("id") or job.get("jobId") or job.get("requisitionId")
        if not isinstance(job_id, (str, int)) or isinstance(job_id, bool):
            continue
        job_id = str(job_id)
        if not job_id or len(job_id) > 500:
            continue
        title = _text(job.get("title") or job.get("text"), 1000)
        location_value = job.get("location")
        if isinstance(location_value, dict):
            location_value = location_value.get("name") or location_value.get("location")
        if not location_value and isinstance(job.get("categories"), dict):
            location_value = job["categories"].get("location")
        location = _text(location_value, 1000)
        employment_type = _text(
            job.get("employmentType") or job.get("commitment")
            or (job.get("categories", {}).get("commitment") if isinstance(job.get("categories"), dict) else ""),
            300,
        )
        salary = job.get("salaryRange") or job.get("compensation") or {}
        if not isinstance(salary, dict):
            salary = {}
        salary_min = _money(_first_present(salary.get("min"), salary.get("minimum"), job.get("salaryMin")))
        salary_max = _money(_first_present(salary.get("max"), salary.get("maximum"), job.get("salaryMax")))
        currency = _text(salary.get("currency") or job.get("salaryCurrency"), 3).upper()
        if not re.fullmatch(r"[A-Z]{3}", currency):
            currency = ""
        salary_period = _salary_period(_first_present(
            salary.get("period"), salary.get("interval"), salary.get("frequency"),
            job.get("salaryPeriod"), job.get("salaryFrequency"),
        ))
        if salary_min is not None and salary_max is not None and salary_min > salary_max:
            salary_min = salary_max = None
            currency = salary_period = ""
        posted_at = _posted_at(job.get("postedAt") or job.get("publishedAt") or job.get("createdAt"))
        apply_url = job.get("absolute_url") or job.get("hostedUrl") or job.get("applyUrl") or job.get("jobUrl")
        output[job_id] = {
            "provider": provider,
            "board_slug": slug,
            "provider_job_id": job_id,
            "title": title,
            "location": location,
            "employment_type": employment_type,
            "salary_min": salary_min,
            "salary_max": salary_max,
            "salary_currency": currency,
            "salary_period": salary_period,
            "posted_at": posted_at,
            "apply_url": _text(apply_url, 4000) or None,
            "fetched_at": datetime.fromtimestamp(fetched_at, timezone.utc),
        }
    return list(output.values())


def _text(value, max_length):
    if isinstance(value, (str, int, float)) and not isinstance(value, bool):
        return str(value).strip()[:max_length]
    return ""


def _first_present(*values):
    return next((value for value in values if value is not None), None)


def _money(value):
    if isinstance(value, bool) or not isinstance(value, (int, float, str, Decimal)):
        return None
    try:
        amount = Decimal(str(value))
        if not amount.is_finite() or abs(amount) >= Decimal("1000000000000"):
            return None
        return amount.quantize(Decimal("0.01"))
    except (InvalidOperation, ValueError):
        return None


def _salary_period(value):
    text = re.sub(r"[\s_-]+", " ", _text(value, 40).strip().lower())
    aliases = {
        "annual": "annual", "annually": "annual", "year": "annual", "yearly": "annual",
        "per year": "annual", "per annum": "annual", "annum": "annual",
        "monthly": "monthly", "month": "monthly", "per month": "monthly",
        "weekly": "weekly", "week": "weekly", "per week": "weekly",
        "daily": "daily", "day": "daily", "per day": "daily",
        "hourly": "hourly", "hour": "hourly", "per hour": "hourly",
    }
    return aliases.get(text, "")


def _posted_at(value):
    try:
        if isinstance(value, (int, float)) and not isinstance(value, bool):
            seconds = value / 1000 if value > 10_000_000_000 else value
            return datetime.fromtimestamp(seconds, timezone.utc)
        if isinstance(value, str) and value:
            parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
            return parsed.replace(tzinfo=timezone.utc) if parsed.tzinfo is None else parsed
    except (OverflowError, OSError, ValueError):
        pass
    return None


class _MemoryCache:
    def __init__(self, max_entries=None, max_entry_bytes=None):
        if max_entries is None:
            try:
                max_entries = int(os.getenv("HIREPILOT_MEMORY_CACHE_ENTRIES", "256"))
            except ValueError:
                max_entries = 256
        if max_entry_bytes is None:
            try:
                max_entry_bytes = int(os.getenv("HIREPILOT_MEMORY_CACHE_MAX_ENTRY_BYTES", "0"))
            except ValueError:
                max_entry_bytes = 0
        self.max_entries = max(1, min(max_entries, 4096))
        self.max_entry_bytes = max(0, max_entry_bytes)
        self.entries = OrderedDict()
        self.lock = threading.Lock()

    def get(self, key, now):
        with self.lock:
            item = self.entries.get(key)
            if item is None:
                return None
            self.entries.move_to_end(key)
            payload, fetched_at, expires_at = item
            if expires_at + DEFAULT_STALE_TTL < now:
                self.entries.pop(key, None)
                return None
            return {"payload": payload, "fetched_at": fetched_at, "expires_at": expires_at}

    def set(self, key, item):
        if self.max_entry_bytes:
            try:
                size = len(json.dumps(item["payload"], separators=(",", ":")).encode("utf-8"))
            except (TypeError, ValueError, UnicodeError):
                return
            if size > self.max_entry_bytes:
                with self.lock:
                    self.entries.pop(key, None)
                return
        with self.lock:
            self.entries[key] = (item["payload"], item["fetched_at"], item["expires_at"])
            self.entries.move_to_end(key)
            while len(self.entries) > self.max_entries:
                self.entries.popitem(last=False)


class PostgresBoardStore:
    """Optional durable public-job snapshot store; it never contains applicant data."""
    def __init__(self, url):
        from psycopg_pool import ConnectionPool
        try:
            max_size = int(os.getenv("HIREPILOT_DB_POOL_MAX", "8"))
        except ValueError:
            max_size = 8
        self.pool = ConnectionPool(
            conninfo=url,
            min_size=0,
            max_size=max(1, min(max_size, 20)),
            timeout=2,
            kwargs={"connect_timeout": 2},
            open=True,
            name="hirepilot-discovery",
        )

    def ensure_schema(self):
        migrations = sorted((Path(__file__).parent / "storage" / "migrations").glob("[0-9][0-9][0-9]_*.sql"))
        with self.pool.connection() as conn:
            conn.execute("SELECT pg_advisory_xact_lock(91827364, 1)")
            conn.execute("CREATE TABLE IF NOT EXISTS hirepilot_schema_migrations (version integer PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())")
            for migration in migrations:
                version = int(migration.name.split("_", 1)[0])
                applied = conn.execute("SELECT 1 FROM hirepilot_schema_migrations WHERE version = %s", (version,)).fetchone()
                if applied:
                    continue
                for statement in migration.read_text(encoding="utf-8").split(";"):
                    if statement.strip():
                        conn.execute(statement)

    def ping(self):
        with self.pool.connection() as conn:
            conn.execute("SELECT 1")

    def get(self, provider, slug):
        with self.pool.connection() as conn:
            row = conn.execute(
                "SELECT payload, fetched_at, expires_at FROM hirepilot_board_snapshots WHERE provider = %s AND board_slug = %s",
                (provider, slug),
            ).fetchone()
        if not row:
            return None
        payload, fetched_at, expires_at = row
        return {"payload": payload, "fetched_at": fetched_at.timestamp(), "expires_at": expires_at.timestamp()}

    def set(self, provider, slug, payload, fetched_at, expires_at):
        from psycopg.types.json import Jsonb
        jobs = _job_rows(provider, slug, payload, fetched_at)
        with self.pool.connection() as conn:
            conn.execute(
                "INSERT INTO hirepilot_board_snapshots (provider, board_slug, payload, fetched_at, expires_at) VALUES (%s,%s,%s,%s,%s) "
                "ON CONFLICT (provider, board_slug) DO UPDATE SET payload=EXCLUDED.payload, fetched_at=EXCLUDED.fetched_at, expires_at=EXCLUDED.expires_at",
                (provider, slug, Jsonb(payload), datetime.fromtimestamp(fetched_at, timezone.utc), datetime.fromtimestamp(expires_at, timezone.utc)),
            )
            conn.execute("DELETE FROM hirepilot_discovered_jobs WHERE provider = %s AND board_slug = %s", (provider, slug))
            if jobs:
                with conn.cursor() as cursor:
                    cursor.executemany(
                        "INSERT INTO hirepilot_discovered_jobs (provider, board_slug, provider_job_id, title, location, employment_type, salary_min, salary_max, salary_currency, salary_period, posted_at, apply_url, fetched_at, search_vector) "
                        "VALUES (%(provider)s,%(board_slug)s,%(provider_job_id)s,%(title)s,%(location)s,%(employment_type)s,%(salary_min)s,%(salary_max)s,%(salary_currency)s,%(salary_period)s,%(posted_at)s,%(apply_url)s,%(fetched_at)s,to_tsvector('simple', coalesce(%(title)s,'') || ' ' || coalesce(%(location)s,'') || ' ' || coalesce(%(employment_type)s,'')))",
                        jobs,
                    )

    def search(self, query="", location="", salary_min=None, currency="", salary_period="", limit=100):
        clauses = []
        values = []
        query = query.strip()[:200]
        location = location.strip()[:200]
        if query:
            clauses.append("j.search_vector @@ plainto_tsquery('simple', %s)")
            values.append(query)
        if location:
            clauses.append("lower(j.location) LIKE lower(%s) ESCAPE E'\\\\'")
            values.append(_like_prefix(location) + "%")
        if currency:
            clauses.append("j.salary_currency = %s")
            values.append(currency.upper())
        if salary_period:
            clauses.append("j.salary_period = %s")
            values.append(salary_period)
        if salary_min is not None:
            clauses.append("COALESCE(j.salary_max, j.salary_min) >= %s")
            values.append(Decimal(str(salary_min)))
        sql = "SELECT j.provider, j.board_slug, j.provider_job_id, j.title, j.location, j.employment_type, j.salary_min, j.salary_max, j.salary_currency, j.salary_period, j.posted_at, j.apply_url, j.fetched_at "
        sql += "FROM hirepilot_discovered_jobs AS j JOIN hirepilot_board_snapshots AS b USING (provider, board_slug) "
        sql += "WHERE b.expires_at > now() - interval '1 hour'"
        if clauses:
            sql += " AND " + " AND ".join(clauses)
        sql += " ORDER BY j.posted_at DESC NULLS LAST LIMIT %s"
        values.append(max(1, min(int(limit), 500)))
        with self.pool.connection() as conn:
            return conn.execute(sql, values).fetchall()

    def prune(self):
        with self.pool.connection() as conn:
            conn.execute("DELETE FROM hirepilot_board_snapshots WHERE expires_at < now() - interval '1 day'")

    def close(self):
        self.pool.close()


def _like_prefix(text):
    return text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


class RedisBoardQueue:
    ENQUEUE_LUA = """
local created = redis.call('SET', KEYS[1], '1', 'NX', 'EX', ARGV[1])
if not created then return 1 end
local id = redis.call('XADD', KEYS[2], '*', 'provider', ARGV[2], 'slug', ARGV[3], 'attempt', '0', 'idempotency_key', ARGV[4])
return id
"""

    def __init__(self, client, *, stream=JOB_QUEUE_STREAM, group=JOB_QUEUE_GROUP, claim_idle_ms=60_000):
        self.client = client
        self.stream = stream
        self.group = group
        self.claim_idle_ms = claim_idle_ms

    @staticmethod
    def _dedupe(provider, slug):
        digest = hashlib.sha256(f"{provider}:{slug}".encode()).hexdigest()
        return "hirepilot:board-refresh:dedupe:" + digest

    def enqueue(self, provider, slug):
        dedupe = self._dedupe(provider, slug)
        idempotency_key = hashlib.sha256(f"{provider}:{slug}".encode()).hexdigest()
        return bool(self.client.eval(
            self.ENQUEUE_LUA, 2, dedupe, self.stream, 900,
            provider, slug, idempotency_key,
        ))

    def ensure_group(self):
        try:
            self.client.xgroup_create(self.stream, self.group, id="0-0", mkstream=True)
        except Exception as exc:
            if "BUSYGROUP" not in str(exc):
                raise

    def read(self, consumer, block_ms=5000):
        try:
            _next, reclaimed, _deleted = self.client.xautoclaim(
                self.stream,
                self.group,
                consumer,
                min_idle_time=self.claim_idle_ms,
                start_id="0-0",
                count=1,
            )
            if reclaimed:
                return [(JOB_QUEUE_STREAM, reclaimed)]
        except Exception as exc:
            # Redis versions/proxies without XAUTOCLAIM still consume new jobs. The
            # supported Redis 7.2+ deployment includes this command for crash recovery.
            if "unknown command" not in str(exc).lower() and "unknown subcommand" not in str(exc).lower():
                LOGGER.warning("Redis pending-job claim failed (%s)", type(exc).__name__)
        return self.client.xreadgroup(self.group, consumer, {self.stream: ">"}, count=1, block=block_ms)

    def ack(self, entry_id):
        pipe = self.client.pipeline(transaction=True)
        pipe.xack(self.stream, self.group, entry_id)
        pipe.xdel(self.stream, entry_id)
        pipe.execute()

    def retry(self, fields, attempt):
        job = dict(fields)
        job["attempt"] = str(attempt)
        self.client.xadd(self.stream, job)

    def dead_letter(self, fields, error_type):
        job = dict(fields)
        job["error_type"] = str(error_type)[:80]
        self.client.xadd(self.stream + ":dead", job, maxlen=1_000, approximate=True)

    def release(self, provider, slug):
        self.client.delete(self._dedupe(provider, slug))


class RateLimiter:
    PROCESS_IDENTITY_CAP = 10_000
    LUA = """
local key = KEYS[1]
local now = tonumber(ARGV[1])
local window = tonumber(ARGV[2])
local maximum = tonumber(ARGV[3])
redis.call('ZREMRANGEBYSCORE', key, 0, now - window)
local used = redis.call('ZCARD', key)
if used >= maximum then
  local first = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
  return {0, math.max(1, math.ceil((tonumber(first[2]) + window - now) / 1000))}
end
redis.call('ZADD', key, now, ARGV[4])
redis.call('PEXPIRE', key, window)
return {1, 0}
"""

    def __init__(self, redis_client=None, limit=1200, window_seconds=60):
        self.redis = redis_client
        self.limit = limit
        self.window_seconds = window_seconds
        self.entries = OrderedDict()
        self.lock = threading.Lock()

    def check(self, identity, limit=None):
        maximum = self.limit if limit is None else max(1, min(int(limit), 100_000))
        digest = hashlib.sha256(identity.encode()).hexdigest()
        now_ms = int(time.time() * 1000)
        if self.redis:
            try:
                allowed, retry_after = self.redis.eval(
                    self.LUA, 1, "hirepilot:rate:" + digest, now_ms,
                    self.window_seconds * 1000, maximum, f"{now_ms}:{uuid.uuid4().hex}",
                )
                if not int(allowed):
                    raise RateLimited(retry_after)
                return
            except RateLimited:
                raise
            except Exception as exc:
                LOGGER.warning("Redis rate limiter unavailable (%s); using process-local limits", type(exc).__name__)
        now = time.monotonic()
        with self.lock:
            events = self.entries.get(digest)
            if events is None:
                if len(self.entries) >= self.PROCESS_IDENTITY_CAP:
                    self.entries.popitem(last=False)
                events = deque()
                self.entries[digest] = events
            else:
                self.entries.move_to_end(digest)
            while events and events[0] <= now - self.window_seconds:
                events.popleft()
            if len(events) >= maximum:
                raise RateLimited(self.window_seconds - (now - events[0]))
            events.append(now)


class DiscoveryService:
    def __init__(self, *, fetcher=fetch_board, cache_ttl=DEFAULT_CACHE_TTL, stale_ttl=DEFAULT_STALE_TTL):
        self.fetcher = fetcher
        self.cache_ttl = cache_ttl
        self.stale_ttl = stale_ttl
        self.memory = _MemoryCache()
        self.key_locks = defaultdict(threading.Lock)
        self.pg = None
        self.redis = None
        self.queue_enabled = os.getenv("HIREPILOT_WORKER_ENABLED") == "1"
        database_url = os.getenv("DATABASE_URL", "")
        self.database_configured = bool(database_url)
        if database_url:
            store = None
            try:
                store = PostgresBoardStore(database_url)
                if os.getenv("HIREPILOT_AUTO_MIGRATE") == "1":
                    store.ensure_schema()
                self.pg = store
            except Exception as exc:
                if store:
                    try:
                        store.close()
                    except Exception:
                        pass
                LOGGER.warning("PostgreSQL discovery store unavailable (%s)", type(exc).__name__)
                self.pg = None
        redis_url = os.getenv("REDIS_URL", "")
        self.redis_configured = bool(redis_url)
        self.redis_board_cache = os.getenv("HIREPILOT_REDIS_BOARD_CACHE", "1") != "0"
        if redis_url:
            try:
                import redis
                self.redis = redis.Redis.from_url(
                    redis_url,
                    decode_responses=True,
                    socket_connect_timeout=0.5,
                    socket_timeout=max(0.5, float(os.getenv("HIREPILOT_REDIS_SOCKET_TIMEOUT", "0.5"))),
                    health_check_interval=30,
                )
            except Exception as exc:
                LOGGER.warning("Redis discovery cache unavailable (%s)", type(exc).__name__)
                self.redis = None
        self.queue = RedisBoardQueue(self.redis) if self.redis else None
        self.rate_limiter = RateLimiter(self.redis)

    def _key(self, provider, slug):
        return f"{provider}:{slug}"

    def _redis_read(self, provider, slug, stale=False):
        if not self.redis or not self.redis_board_cache:
            return None
        key = "hirepilot:board:v1:" + self._key(provider, slug) + (":stale" if stale else "")
        try:
            raw = self.redis.get(key)
            return json.loads(raw) if raw else None
        except Exception as exc:
            LOGGER.warning("Redis board cache read failed (%s)", type(exc).__name__)
            return None

    def _redis_write(self, provider, slug, item):
        if not self.redis or not self.redis_board_cache:
            return
        try:
            envelope = json.dumps(item, separators=(",", ":"))
            key = "hirepilot:board:v1:" + self._key(provider, slug)
            self.redis.setex(key, max(1, int(item["expires_at"] - time.time())), envelope)
            self.redis.setex(key + ":stale", self.stale_ttl, envelope)
        except Exception as exc:
            LOGGER.warning("Redis board cache write failed (%s)", type(exc).__name__)

    def _database_read(self, provider, slug):
        if not self.pg:
            return None
        try:
            return self.pg.get(provider, slug)
        except Exception as exc:
            LOGGER.warning("PostgreSQL board cache read failed (%s)", type(exc).__name__)
            return None

    def _database_write(self, provider, slug, item):
        if not self.pg:
            return
        try:
            self.pg.set(provider, slug, item["payload"], item["fetched_at"], item["expires_at"])
        except Exception as exc:
            LOGGER.warning("PostgreSQL board cache write failed (%s)", type(exc).__name__)

    def _store(self, provider, slug, payload):
        fetched_at = time.time()
        item = {"payload": payload, "fetched_at": fetched_at, "expires_at": fetched_at + self.cache_ttl}
        self.memory.set(self._key(provider, slug), item)
        self._database_write(provider, slug, item)
        self._redis_write(provider, slug, item)
        return item

    def _stale_response(self, provider, slug, item):
        age = time.time() - float(item["fetched_at"])
        if age > self.stale_ttl:
            return None
        if self.queue_enabled and self.queue:
            try:
                self.queue.enqueue(provider, slug)
                return item["payload"], "stale"
            except Exception as exc:
                LOGGER.warning("Board refresh queue unavailable (%s)", type(exc).__name__)
        return None

    def _cached(self, provider, slug):
        now = time.time()
        item = self.memory.get(self._key(provider, slug), now)
        if item:
            if item["expires_at"] >= now:
                return item["payload"], "memory-hit"
            stale = self._stale_response(provider, slug, item)
            if stale:
                return stale
        item = self._redis_read(provider, slug)
        if item:
            self.memory.set(self._key(provider, slug), item)
            if float(item["expires_at"]) >= now:
                return item["payload"], "redis-hit"
        item = self._redis_read(provider, slug, stale=True)
        if item:
            stale = self._stale_response(provider, slug, item)
            if stale:
                return stale
        item = self._database_read(provider, slug)
        if item:
            self.memory.set(self._key(provider, slug), item)
            if item["expires_at"] >= now:
                self._redis_write(provider, slug, item)
                return item["payload"], "postgres-hit"
            stale = self._stale_response(provider, slug, item)
            if stale:
                return stale
        return None

    def lookup(self, provider, slug):
        validate_board(provider, slug)
        if os.getenv("HIREPILOT_DISABLE_DISCOVERY_CACHE") == "1":
            return self.fetcher(provider, slug), "disabled"
        cached = self._cached(provider, slug)
        if cached:
            return cached
        key = self._key(provider, slug)
        with self.key_locks[key]:
            cached = self._cached(provider, slug)
            if cached:
                return cached
            payload = self.fetcher(provider, slug)
            self._store(provider, slug, payload)
            return payload, "miss"

    def refresh(self, provider, slug):
        validate_board(provider, slug)
        payload = self.fetcher(provider, slug)
        self._store(provider, slug, payload)
        return payload

    def health(self):
        """Check configured backing services without exposing connection details."""
        try:
            if self.database_configured:
                if not self.pg:
                    return False
                self.pg.ping()
            if self.redis_configured:
                if not self.redis:
                    return False
                self.redis.ping()
            return True
        except Exception as exc:
            LOGGER.warning("Configured discovery service health check failed (%s)", type(exc).__name__)
            return False

    def close(self):
        if self.pg:
            self.pg.close()
        if self.redis:
            try:
                self.redis.close()
            except Exception:
                pass


