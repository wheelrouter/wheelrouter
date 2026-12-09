BEGIN;

CREATE TABLE independent_candidate_identity.account_recovery_credentials (
    token_digest bytea PRIMARY KEY,
    subject_id text NOT NULL,
    prefix varchar(16) NOT NULL,
    status text NOT NULL DEFAULT 'available',
    created_at timestamptz NOT NULL,
    expires_at timestamptz NOT NULL,
    consumed_at timestamptz,
    version bigint NOT NULL DEFAULT 0,
    CONSTRAINT account_recovery_credentials_subject_fk
        FOREIGN KEY (subject_id)
        REFERENCES independent_candidate_identity.subjects (id)
        ON UPDATE RESTRICT
        ON DELETE RESTRICT,
    CONSTRAINT account_recovery_credentials_digest_length CHECK (octet_length(token_digest) = 32),
    CONSTRAINT account_recovery_credentials_prefix_length CHECK (char_length(prefix) = 16),
    CONSTRAINT account_recovery_credentials_prefix_format CHECK (prefix ~ '^wrr_rec_[A-Za-z0-9_-]{8}$'),
    CONSTRAINT account_recovery_credentials_status CHECK (status IN ('available', 'consumed')),
    CONSTRAINT account_recovery_credentials_expiry CHECK (expires_at > created_at),
    CONSTRAINT account_recovery_credentials_lifecycle CHECK (
        (status = 'available' AND consumed_at IS NULL)
        OR
        (status = 'consumed' AND consumed_at IS NOT NULL AND consumed_at >= created_at AND consumed_at < expires_at)
    ),
    CONSTRAINT account_recovery_credentials_version_nonnegative CHECK (version >= 0)
);

CREATE INDEX account_recovery_credentials_subject_created_idx
    ON independent_candidate_identity.account_recovery_credentials (subject_id, created_at DESC);

CREATE INDEX account_recovery_credentials_available_expiry_idx
    ON independent_candidate_identity.account_recovery_credentials (expires_at, subject_id)
    WHERE status = 'available' AND consumed_at IS NULL;

COMMENT ON COLUMN independent_candidate_identity.account_recovery_credentials.token_digest IS
    'SHA-256 digest of a one-time account-recovery token. Plaintext tokens must never be persisted.';

COMMIT;
