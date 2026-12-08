CREATE TABLE characters (
    id          BIGSERIAL PRIMARY KEY,
    profile_id  BIGINT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    name        TEXT NOT NULL,
    data        TEXT NOT NULL,           -- JSON con las elecciones (rules.Choices); la hoja se recalcula
    created_at  TEXT NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')),
    updated_at  TEXT NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))
);
CREATE INDEX characters_profile ON characters(profile_id);

-- Las imágenes viven en la base (BYTEA, máx. 2 MB c/u): no hace falta disco persistente.
CREATE TABLE character_art (
    kind       TEXT NOT NULL CHECK (kind IN ('race','class','background')),
    ref_id     TEXT NOT NULL,
    data       BYTEA NOT NULL,
    mime       TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')),
    PRIMARY KEY (kind, ref_id)
);
