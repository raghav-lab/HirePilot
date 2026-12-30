web: uvicorn server:app --host 0.0.0.0 --port $PORT --proxy-headers --no-access-log
release: python scripts/migrate.py
worker: python worker.py
