CREATE TABLE IF NOT EXISTS hirepilot_users (
    user_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    google_subject text NOT NULL UNIQUE CHECK (length(google_subject) BETWEEN 1 AND 255),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS hirepilot_sessions (
    token_hash char(64) PRIMARY KEY CHECK (token_hash ~ '^[0-9a-f]{64}$'),
    user_id uuid NOT NULL REFERENCES hirepilot_users(user_id) ON DELETE CASCADE,
    expires_at timestamptz NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS hirepilot_sessions_expiry_idx
    ON hirepilot_sessions (expires_at);

INSERT INTO hirepilot_schema_migrations (version) VALUES (3)
    ON CONFLICT (version) DO NOTHING;
