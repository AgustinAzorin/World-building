CREATE TABLE characters (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    profile_id  INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    name        TEXT NOT NULL,
    data        TEXT NOT NULL,           -- JSON con las elecciones (rules.Choices); la hoja se recalcula
    created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
    updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX characters_profile ON characters(profile_id);

CREATE TABLE character_art (
    kind       TEXT NOT NULL CHECK (kind IN ('race','class','background')),
    ref_id     TEXT NOT NULL,
    file       TEXT NOT NULL,
    mime       TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
    PRIMARY KEY (kind, ref_id)
);
