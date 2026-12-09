BEGIN;

CREATE TABLE independent_candidate_identity.recovery_attempt_windows (
    partition_digest bytea PRIMARY KEY,
    window_started_at timestamptz NOT NULL,
    window_expires_at timestamptz NOT NULL,
    attempts bigint NOT NULL,
    updated_at timestamptz NOT NULL,
    CONSTRAINT recovery_attempt_windows_digest_length CHECK (octet_length(partition_digest) = 32),
    CONSTRAINT recovery_attempt_windows_expiry CHECK (window_expires_at > window_started_at),
    CONSTRAINT recovery_attempt_windows_attempts_positive CHECK (attempts > 0),
    CONSTRAINT recovery_attempt_windows_updated_range CHECK (
        updated_at >= window_started_at AND updated_at < window_expires_at
    )
);

CREATE INDEX recovery_attempt_windows_expiry_idx
    ON independent_candidate_identity.recovery_attempt_windows (window_expires_at, partition_digest);

COMMENT ON COLUMN independent_candidate_identity.recovery_attempt_windows.partition_digest IS
    'SHA-256 digest of an opaque trusted-ingress partition. Raw network and tenant identifiers must never be persisted.';

COMMIT;
