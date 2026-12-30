"""Background worker for retryable, read-only ATS board refresh jobs."""
import logging
import os
import signal
import threading
import time
import uuid

from discovery import DiscoveryService, InvalidBoard

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
LOGGER = logging.getLogger("hirepilot.worker")
stopping = threading.Event()


def stop(*_args):
    stopping.set()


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
        LOGGER.warning("Board refresh failed (%s), attempt %s", type(exc).__name__, attempt + 1)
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


def run():
    os.environ.setdefault("HIREPILOT_REDIS_SOCKET_TIMEOUT", "7")
    service = DiscoveryService()
    try:
        if not service.redis or not service.queue:
            raise RuntimeError("REDIS_URL must point to a ready Redis service")
        queue = service.queue
        queue.ensure_group()
        consumer = "worker-" + uuid.uuid4().hex[:12]
        next_prune = time.monotonic() + 30
        while not stopping.is_set():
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


if __name__ == "__main__":
    signal.signal(signal.SIGINT, stop)
    signal.signal(signal.SIGTERM, stop)
    run()
