"""Background worker for retryable, read-only ATS board refresh jobs."""
import logging
import json
import os
from pathlib import Path
import signal
import sys
import threading
import time
import uuid

from discovery import DiscoveryService, InvalidBoard

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
LOGGER = logging.getLogger("hirepilot.worker")
stopping = threading.Event()


def stop(*_args):
    stopping.set()


def load_public_boards(path=None):
    """Read the checked-in browser catalog so scheduled refreshes use the same sources."""
    path = Path(path) if path else Path(__file__).with_name("web") / "boards.js"
    source = path.read_text(encoding="utf-8")
    prefix = "globalThis.HirePilotBoards=Object.freeze("
    suffix = "].map(Object.freeze))"
    start = source.index(prefix) + len(prefix)
    end = source.rindex(suffix) + 1
    rows = json.loads(source[start:end])
    boards, seen = [], set()
    for row in rows:
        provider, slug = row.get("provider"), row.get("slug")
        if not provider or not slug:
            continue
        identity = (provider, slug)
        if identity not in seen:
            boards.append(identity)
            seen.add(identity)
    return boards


def enqueue_public_boards(queue, boards):
    queued = 0
    for provider, slug in boards:
        try:
            queued += bool(queue.enqueue(provider, slug))
        except Exception as exc:
            LOGGER.warning("Could not schedule public board refresh (%s)", type(exc).__name__)
    return queued


def maybe_schedule_refresh(queue, boards, now, next_refresh, interval):
    if now < next_refresh:
        return next_refresh, 0
    return now + interval, enqueue_public_boards(queue, boards)


def process_entry(queue, service, entry_id, fields, delay=time.sleep):
    provider, slug = fields.get("provider", ""), fields.get("slug", "")
    try:
        service.refresh(provider, slug)
        queue.release(provider, slug)
        queue.ack(entry_id)
        return "completed"
    except InvalidBoard:
        try:
            queue.dead_letter(fields, "InvalidBoard")
            queue.release(provider, slug)
            queue.ack(entry_id)
            return "dead-lettered"
        except Exception as exc:
            LOGGER.warning("Could not finish invalid refresh (%s)", type(exc).__name__)
            return "pending"
    except Exception as exc:
        try:
            attempt = max(0, int(fields.get("attempt", "0")))
        except (TypeError, ValueError):
            attempt = 0
        LOGGER.warning("Public board refresh failed for %s/%s (%s), attempt %s", provider, slug, type(exc).__name__, attempt + 1)
        if attempt < 3:
            delay(min(0.25 * (2 ** attempt), 2.0))
            try:
                queue.retry(fields, attempt + 1)
                queue.ack(entry_id)
                return "retry-queued"
            except Exception as queue_error:
                LOGGER.warning("Could not enqueue refresh retry (%s)", type(queue_error).__name__)
                return "pending"
        try:
            queue.dead_letter(fields, type(exc).__name__)
            queue.release(provider, slug)
            queue.ack(entry_id)
            return "dead-lettered"
        except Exception as queue_error:
            LOGGER.warning("Could not finish failed refresh (%s)", type(queue_error).__name__)
            return "pending"


def refresh_once(service, boards=None, *, delay=time.sleep, attempts=None):
    """Refresh the complete public catalog for a scheduled one-off process."""
    boards = load_public_boards() if boards is None else list(boards)
    if not service.pg:
        raise RuntimeError("A configured PostgreSQL store is required for one-off refreshes")
    if attempts is None:
        try:
            attempts = int(os.getenv("HIREPILOT_ONE_SHOT_ATTEMPTS", "2"))
        except ValueError:
            attempts = 2
    attempts = max(1, min(attempts, 5))
    succeeded = 0
    failures = []
    for provider, slug in boards:
        for attempt in range(attempts):
            try:
                service.refresh(provider, slug)
                succeeded += 1
                break
            except Exception as exc:
                LOGGER.warning(
                    "One-off public board refresh failed for %s/%s (%s), attempt %s/%s",
                    provider, slug, type(exc).__name__, attempt + 1, attempts,
                )
                if attempt + 1 < attempts:
                    delay(min(1.0 * (2 ** attempt), 5.0))
        else:
            failures.append((provider, slug))
    prune_failed = False
    try:
        service.pg.prune()
    except Exception as exc:
        prune_failed = True
        LOGGER.warning("One-off expired board cleanup failed (%s)", type(exc).__name__)
    LOGGER.info(
        "One-off public refresh finished (catalog=%s, refreshed=%s, failed=%s, cleanup_failed=%s)",
        len(boards), succeeded, len(failures), prune_failed,
    )
    return {"catalog": len(boards), "refreshed": succeeded, "failed": len(failures), "cleanup_failed": prune_failed}


def run():
    os.environ.setdefault("HIREPILOT_REDIS_SOCKET_TIMEOUT", "7")
    service = DiscoveryService()
    try:
        if not service.redis or not service.queue:
            raise RuntimeError("REDIS_URL must point to a ready Redis service")
        queue = service.queue
        queue.ensure_group()
        consumer = "worker-" + uuid.uuid4().hex[:12]
        interval = int(os.getenv("HIREPILOT_PUBLIC_REFRESH_SECONDS", "86400"))
        if interval < 60:
            raise RuntimeError("HIREPILOT_PUBLIC_REFRESH_SECONDS must be at least 60")
        boards = load_public_boards()
        next_refresh = time.monotonic()
        LOGGER.info("Scheduled public board refresh enabled (%s boards, every %s seconds)", len(boards), interval)
        next_prune = time.monotonic() + 30
        while not stopping.is_set():
            now = time.monotonic()
            next_refresh, queued = maybe_schedule_refresh(queue, boards, now, next_refresh, interval)
            if queued:
                LOGGER.info("Queued %s public board refreshes", queued)
            if service.pg and time.monotonic() >= next_prune:
                try:
                    service.pg.prune()
                except Exception as exc:
                    LOGGER.warning("Expired board cleanup failed (%s)", type(exc).__name__)
                next_prune = time.monotonic() + 3600
            try:
                batches = queue.read(consumer)
            except Exception as exc:
                LOGGER.warning("Queue read failed (%s)", type(exc).__name__)
                stopping.wait(2)
                continue
            for _stream, entries in batches:
                for entry_id, fields in entries:
                    process_entry(queue, service, entry_id, fields, delay=stopping.wait)
    finally:
        service.close()


def main(argv=None):
    import argparse
    parser = argparse.ArgumentParser(description="Refresh public job board snapshots")
    parser.add_argument("--once", action="store_true", help="refresh the complete catalog once and exit")
    args = parser.parse_args(argv)
    if args.once:
        service = DiscoveryService()
        try:
            result = refresh_once(service)
            return 1 if result["failed"] or result["cleanup_failed"] else 0
        except Exception as exc:
            LOGGER.error("One-off public refresh could not start (%s)", type(exc).__name__)
            return 1
        finally:
            service.close()
    signal.signal(signal.SIGINT, stop)
    signal.signal(signal.SIGTERM, stop)
    run()
    return 0


if __name__ == "__main__":
    sys.exit(main())
