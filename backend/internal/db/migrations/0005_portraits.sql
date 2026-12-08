CREATE TABLE character_portraits (
    character_id BIGINT PRIMARY KEY REFERENCES characters(id) ON DELETE CASCADE,
    data         BYTEA NOT NULL,
    mime         TEXT NOT NULL,
    updated_at   TEXT NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))
);
