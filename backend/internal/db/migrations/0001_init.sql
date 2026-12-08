CREATE TABLE profiles (
    id                   BIGSERIAL PRIMARY KEY,
    name                 TEXT    NOT NULL UNIQUE,
    role                 TEXT    NOT NULL CHECK (role IN ('player', 'dm')),
    color                TEXT    NOT NULL,
    sigil                TEXT    NOT NULL,
    password_hash        TEXT    NOT NULL,
    must_change_password INTEGER NOT NULL DEFAULT 1,
    created_at           TEXT    NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))
);

CREATE TABLE sessions (
    seq        BIGSERIAL,
    token_hash TEXT    PRIMARY KEY,
    profile_id BIGINT  NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    expires_at TEXT    NOT NULL,
    created_at TEXT    NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))
);

CREATE INDEX idx_sessions_profile ON sessions(profile_id);
