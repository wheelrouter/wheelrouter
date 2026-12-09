BEGIN;

CREATE TABLE independent_candidate_identity.sessions (
    id text PRIMARY KEY,
    subject_id text NOT NULL,
    prefix varchar(16) NOT NULL,
    token_digest bytea NOT NULL,
    status text NOT NULL DEFAULT 'active',
    created_at timestamptz NOT NULL,
    expires_at timestamptz NOT NULL,
    revoked_at timestamptz,
    version bigint NOT NULL DEFAULT 0,
    CONSTRAINT sessions_subject_fk
        FOREIGN KEY (subject_id)
        REFERENCES independent_candidate_identity.subjects (id)
        ON UPDATE RESTRICT
        ON DELETE RESTRICT,
    CONSTRAINT sessions_id_format CHECK (id ~ '^ses_[0-9a-f]{32}$'),
    CONSTRAINT sessions_prefix_length CHECK (char_length(prefix) = 16),
    CONSTRAINT sessions_prefix_format CHECK (prefix ~ '^wrs_ses_[0-9a-f]{8}$'),
    CONSTRAINT sessions_token_digest_length CHECK (octet_length(token_digest) = 32),
    CONSTRAINT sessions_token_digest_unique UNIQUE (token_digest),
    CONSTRAINT sessions_status CHECK (status IN ('active', 'revoked')),
    CONSTRAINT sessions_expiry CHECK (expires_at > created_at),
    CONSTRAINT sessions_lifecycle CHECK (
        (status = 'active' AND revoked_at IS NULL)
        OR (status = 'revoked' AND revoked_at IS NOT NULL AND revoked_at >= created_at)
    ),
    CONSTRAINT sessions_version_nonnegative CHECK (version >= 0),
    CONSTRAINT sessions_subject_id_unique UNIQUE (subject_id, id)
);

CREATE INDEX sessions_subject_created_idx
    ON independent_candidate_identity.sessions (subject_id, created_at DESC, id);

CREATE INDEX sessions_active_expiry_idx
    ON independent_candidate_identity.sessions (expires_at, subject_id)
    WHERE status = 'active' AND revoked_at IS NULL;

COMMENT ON COLUMN independent_candidate_identity.sessions.token_digest IS
    'SHA-256 digest of an opaque session token. Plaintext tokens must never be persisted.';
COMMENT ON COLUMN independent_candidate_identity.sessions.version IS
    'Increment on the first active-to-revoked transition; retries preserve the original revoked_at.';

COMMIT;
