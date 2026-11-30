-- +goose Up
-- Shared trips (docs/architecture.md section 6). Tokens are stored only as SHA-256 hashes.
-- Rows are purged 24 h after expires_at (docs/security.md 3.8).
CREATE TABLE trips (
    id               uuid        PRIMARY KEY,
    write_token_hash bytea       NOT NULL,
    view_token_hash  bytea       NOT NULL UNIQUE,
    pack_version     text        NOT NULL CHECK (length(pack_version) BETWEEN 1 AND 32),
    route            text[]      NOT NULL CHECK (cardinality(route) BETWEEN 2 AND 200),
    alarm_at         smallint    NOT NULL CHECK (alarm_at >= 0),
    display_name     text        CHECK (display_name IS NULL OR length(display_name) <= 30),
    last_seq         integer     NOT NULL DEFAULT 0,
    last_station     smallint,
    last_state       text,
    last_confidence  smallint    CHECK (last_confidence IS NULL OR last_confidence BETWEEN 0 AND 100),
    last_at          timestamptz,
    created_at       timestamptz NOT NULL DEFAULT now(),
    expires_at       timestamptz NOT NULL,
    ended_at         timestamptz
);

CREATE INDEX trips_expires_at_idx ON trips (expires_at);

-- +goose Down
DROP TABLE trips;
