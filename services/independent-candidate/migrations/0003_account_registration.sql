BEGIN;

CREATE TABLE independent_candidate_identity.registration_credentials (
    credential_digest bytea PRIMARY KEY,
    status text NOT NULL DEFAULT 'available',
    created_at timestamptz NOT NULL,
    expires_at timestamptz NOT NULL,
    consumed_at timestamptz,
    subject_id text,
    version bigint NOT NULL DEFAULT 0,
    CONSTRAINT registration_credentials_digest_length
        CHECK (octet_length(credential_digest) = 32),
    CONSTRAINT registration_credentials_status
        CHECK (status IN ('available', 'consumed')),
    CONSTRAINT registration_credentials_expiry
        CHECK (expires_at > created_at),
    CONSTRAINT registration_credentials_lifecycle CHECK (
        (status = 'available' AND consumed_at IS NULL AND subject_id IS NULL)
        OR
        (status = 'consumed' AND consumed_at IS NOT NULL AND consumed_at >= created_at AND subject_id IS NOT NULL)
    ),
    CONSTRAINT registration_credentials_version_nonnegative CHECK (version >= 0),
    CONSTRAINT registration_credentials_subject_fk
        FOREIGN KEY (subject_id)
        REFERENCES independent_candidate_identity.subjects (id)
        ON UPDATE RESTRICT
        ON DELETE RESTRICT,
    CONSTRAINT registration_credentials_subject_unique UNIQUE (subject_id)
);

CREATE TABLE independent_candidate_identity.registration_receipts (
    idempotency_digest bytea PRIMARY KEY,
    request_digest bytea NOT NULL,
    subject_id text NOT NULL,
    created_at timestamptz NOT NULL,
    CONSTRAINT registration_receipts_idempotency_digest_length
        CHECK (octet_length(idempotency_digest) = 32),
    CONSTRAINT registration_receipts_request_digest_length
        CHECK (octet_length(request_digest) = 32),
    CONSTRAINT registration_receipts_subject_fk
        FOREIGN KEY (subject_id)
        REFERENCES independent_candidate_identity.subjects (id)
        ON UPDATE RESTRICT
        ON DELETE RESTRICT,
    CONSTRAINT registration_receipts_subject_unique UNIQUE (subject_id)
);

COMMENT ON COLUMN independent_candidate_identity.registration_credentials.credential_digest IS
    'SHA-256 digest of a one-time registration credential. Plaintext credentials must never be persisted.';
COMMENT ON COLUMN independent_candidate_identity.registration_receipts.idempotency_digest IS
    'SHA-256 digest of the caller idempotency key; the raw key must never be persisted.';
COMMENT ON COLUMN independent_candidate_identity.registration_receipts.request_digest IS
    'Domain-separated request fingerprint used to reject conflicting idempotency-key reuse.';

COMMIT;
