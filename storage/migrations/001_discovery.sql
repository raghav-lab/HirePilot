CREATE TABLE IF NOT EXISTS hirepilot_schema_migrations (
    version integer PRIMARY KEY,
    applied_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS hirepilot_board_snapshots (
    provider text NOT NULL CHECK (provider IN ('greenhouse', 'lever', 'ashby')),
    board_slug text NOT NULL CHECK (length(board_slug) BETWEEN 1 AND 90),
    payload jsonb NOT NULL,
    fetched_at timestamptz NOT NULL,
    expires_at timestamptz NOT NULL,
    PRIMARY KEY (provider, board_slug)
);

CREATE INDEX IF NOT EXISTS hirepilot_board_snapshots_expiry_idx
    ON hirepilot_board_snapshots (expires_at);

CREATE TABLE IF NOT EXISTS hirepilot_discovered_jobs (
    provider text NOT NULL,
    board_slug text NOT NULL,
    provider_job_id text NOT NULL,
    title text NOT NULL DEFAULT '',
    location text NOT NULL DEFAULT '',
    employment_type text NOT NULL DEFAULT '',
    salary_min numeric(14, 2),
    salary_max numeric(14, 2),
    salary_currency text NOT NULL DEFAULT '',
    posted_at timestamptz,
    apply_url text,
    fetched_at timestamptz NOT NULL,
    search_vector tsvector NOT NULL DEFAULT ''::tsvector,
    PRIMARY KEY (provider, board_slug, provider_job_id),
    FOREIGN KEY (provider, board_slug)
        REFERENCES hirepilot_board_snapshots (provider, board_slug)
        ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS hirepilot_discovered_jobs_search_idx
    ON hirepilot_discovered_jobs USING GIN (search_vector);

CREATE INDEX IF NOT EXISTS hirepilot_discovered_jobs_salary_idx
    ON hirepilot_discovered_jobs (salary_currency, salary_max, salary_min)
    WHERE salary_min IS NOT NULL OR salary_max IS NOT NULL;

CREATE INDEX IF NOT EXISTS hirepilot_discovered_jobs_posted_idx
    ON hirepilot_discovered_jobs (posted_at DESC NULLS LAST);

CREATE INDEX IF NOT EXISTS hirepilot_discovered_jobs_location_idx
    ON hirepilot_discovered_jobs (lower(location) text_pattern_ops);

INSERT INTO hirepilot_schema_migrations (version) VALUES (1)
    ON CONFLICT (version) DO NOTHING;
