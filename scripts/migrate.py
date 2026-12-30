"""Apply the checked-in additive PostgreSQL migrations for a release phase."""
import os
import sys

from discovery import PostgresBoardStore


def main():
    database_url = os.getenv("DATABASE_URL", "")
    if not database_url:
        sys.exit("DATABASE_URL is required for the release migration phase.")
    store = PostgresBoardStore(database_url)
    try:
        store.ensure_schema()
        store.ping()
    finally:
        store.close()


if __name__ == "__main__":
    main()
