BEGIN;

CREATE SCHEMA IF NOT EXISTS independent_candidate_identity;

CREATE TABLE independent_candidate_identity.subjects (
    id text PRIMARY KEY,
    created_at timestamptz NOT NULL,
    CONSTRAINT subjects_id_format CHECK (id ~ '^sub_[0-9a-f]{32}$')
);

CREATE TABLE independent_candidate_identity.api_keys (
    id text PRIMARY KEY,
    subject_id text NOT NULL,
    prefix varchar(16) NOT NULL,
    secret_digest bytea NOT NULL,
    status text NOT NULL DEFAULT 'active',
    scope_all boolean NOT NULL,
    scopes jsonb NOT NULL,
    restrictions jsonb,
    created_at timestamptz NOT NULL,
    revoked_at timestamptz,
    version bigint NOT NULL DEFAULT 0,
    CONSTRAINT api_keys_subject_fk
        FOREIGN KEY (subject_id)
        REFERENCES independent_candidate_identity.subjects (id)
        ON UPDATE RESTRICT
        ON DELETE RESTRICT,
    CONSTRAINT api_keys_id_format CHECK (id ~ '^key_[0-9a-f]{32}$'),
    CONSTRAINT api_keys_prefix_length CHECK (char_length(prefix) = 16),
    CONSTRAINT api_keys_secret_digest_length CHECK (octet_length(secret_digest) = 32),
    CONSTRAINT api_keys_status CHECK (status IN ('active', 'revoked')),
    CONSTRAINT api_keys_scopes_array CHECK (jsonb_typeof(scopes) = 'array'),
    CONSTRAINT api_keys_scope_grant CHECK (
        (scope_all AND scopes = '[]'::jsonb)
        OR (NOT scope_all AND jsonb_array_length(scopes) > 0)
    ),
    CONSTRAINT api_keys_restrictions_object CHECK (
        restrictions IS NULL OR jsonb_typeof(restrictions) = 'object'
    ),
    CONSTRAINT api_keys_lifecycle CHECK (
        (status = 'active' AND revoked_at IS NULL)
        OR (status = 'revoked' AND revoked_at IS NOT NULL AND revoked_at >= created_at)
    ),
    CONSTRAINT api_keys_version_nonnegative CHECK (version >= 0),
    CONSTRAINT api_keys_secret_digest_unique UNIQUE (secret_digest),
    CONSTRAINT api_keys_subject_id_unique UNIQUE (subject_id, id)
);

CREATE INDEX api_keys_subject_created_idx
    ON independent_candidate_identity.api_keys (subject_id, created_at DESC, id);

CREATE INDEX api_keys_active_prefix_idx
    ON independent_candidate_identity.api_keys (prefix)
    WHERE status = 'active';

COMMENT ON COLUMN independent_candidate_identity.api_keys.version IS
    'Increment on the first active-to-revoked transition; atomic owner-and-id updates preserve the original revoked_at on retries.';

COMMIT;
