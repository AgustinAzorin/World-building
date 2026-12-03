CREATE TABLE login_attempts (
    key          TEXT    PRIMARY KEY,
    fails        INTEGER NOT NULL DEFAULT 0,
    locked_until TEXT    NOT NULL DEFAULT '',
    updated_at   TEXT    NOT NULL
);
