BEGIN;

ALTER TABLE independent_candidate_identity.subjects
    ADD COLUMN status text NOT NULL DEFAULT 'active',
    ADD COLUMN disabled_at timestamptz,
    ADD COLUMN version bigint NOT NULL DEFAULT 0,
    ADD CONSTRAINT subjects_status CHECK (status IN ('active', 'disabled')),
    ADD CONSTRAINT subjects_lifecycle CHECK (
        (status = 'active' AND disabled_at IS NULL)
        OR (status = 'disabled' AND disabled_at IS NOT NULL AND disabled_at >= created_at)
    ),
    ADD CONSTRAINT subjects_version_nonnegative CHECK (version >= 0);

CREATE INDEX subjects_active_created_idx
    ON independent_candidate_identity.subjects (created_at DESC, id)
    WHERE status = 'active' AND disabled_at IS NULL;

COMMENT ON COLUMN independent_candidate_identity.subjects.version IS
    'Increment on the first active-to-disabled transition; retries preserve the original disabled_at.';

COMMIT;
