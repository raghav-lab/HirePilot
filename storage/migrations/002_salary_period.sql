ALTER TABLE hirepilot_discovered_jobs
    ADD COLUMN IF NOT EXISTS salary_period text NOT NULL DEFAULT '';

DROP INDEX IF EXISTS hirepilot_discovered_jobs_salary_idx;

CREATE INDEX hirepilot_discovered_jobs_salary_idx
    ON hirepilot_discovered_jobs (salary_currency, salary_period, salary_max, salary_min)
    WHERE salary_min IS NOT NULL OR salary_max IS NOT NULL;

INSERT INTO hirepilot_schema_migrations (version) VALUES (2)
    ON CONFLICT (version) DO NOTHING;
