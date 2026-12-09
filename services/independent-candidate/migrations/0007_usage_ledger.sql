BEGIN;

CREATE TABLE independent_candidate_identity.usage_ledger_records (
    request_id text PRIMARY KEY,
    subject_id text NOT NULL,
    key_id text NOT NULL,
    model text NOT NULL,
    reserved_micro_usd bigint NOT NULL,
    state text NOT NULL DEFAULT 'reserved',
    attempt_id text,
    provider text,
    receipt_id text,
    provider_request_id text,
    input_tokens bigint,
    output_tokens bigint,
    settled_micro_usd bigint,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    version bigint NOT NULL DEFAULT 0,
    CONSTRAINT usage_ledger_subject_key_fk
        FOREIGN KEY (subject_id, key_id)
        REFERENCES independent_candidate_identity.api_keys (subject_id, id)
        ON UPDATE RESTRICT
        ON DELETE RESTRICT,
    CONSTRAINT usage_ledger_request_id_format CHECK (
        char_length(request_id) BETWEEN 1 AND 256
        AND request_id = btrim(request_id)
        AND request_id !~ '[[:cntrl:]]'
    ),
    CONSTRAINT usage_ledger_model_format CHECK (
        char_length(model) BETWEEN 1 AND 256
        AND model = btrim(model)
        AND model !~ '[[:cntrl:]]'
    ),
    CONSTRAINT usage_ledger_reserved_nonnegative CHECK (reserved_micro_usd >= 0),
    CONSTRAINT usage_ledger_state CHECK (state IN ('reserved', 'dispatched', 'pending', 'settled', 'released')),
    CONSTRAINT usage_ledger_attempt_format CHECK (
        attempt_id IS NULL OR (
            char_length(attempt_id) BETWEEN 1 AND 256
            AND attempt_id = btrim(attempt_id)
            AND attempt_id !~ '[[:cntrl:]]'
        )
    ),
    CONSTRAINT usage_ledger_provider_format CHECK (
        provider IS NULL OR (
            char_length(provider) BETWEEN 1 AND 256
            AND provider = btrim(provider)
            AND provider !~ '[[:cntrl:]]'
        )
    ),
    CONSTRAINT usage_ledger_receipt_format CHECK (
        receipt_id IS NULL OR (
            char_length(receipt_id) BETWEEN 1 AND 256
            AND receipt_id = btrim(receipt_id)
            AND receipt_id !~ '[[:cntrl:]]'
        )
    ),
    CONSTRAINT usage_ledger_provider_request_format CHECK (
        provider_request_id IS NULL OR (
            char_length(provider_request_id) BETWEEN 1 AND 256
            AND provider_request_id = btrim(provider_request_id)
            AND provider_request_id !~ '[[:cntrl:]]'
        )
    ),
    CONSTRAINT usage_ledger_settlement_nonnegative CHECK (
        input_tokens IS NULL OR input_tokens >= 0
    ),
    CONSTRAINT usage_ledger_output_nonnegative CHECK (
        output_tokens IS NULL OR output_tokens >= 0
    ),
    CONSTRAINT usage_ledger_amount_range CHECK (
        settled_micro_usd IS NULL
        OR (settled_micro_usd >= 0 AND settled_micro_usd <= reserved_micro_usd)
    ),
    CONSTRAINT usage_ledger_lifecycle CHECK (
        (state IN ('reserved', 'released')
            AND attempt_id IS NULL AND provider IS NULL
            AND receipt_id IS NULL AND provider_request_id IS NULL
            AND input_tokens IS NULL AND output_tokens IS NULL AND settled_micro_usd IS NULL)
        OR
        (state IN ('dispatched', 'pending')
            AND attempt_id IS NOT NULL AND provider IS NOT NULL
            AND receipt_id IS NULL AND provider_request_id IS NULL
            AND input_tokens IS NULL AND output_tokens IS NULL AND settled_micro_usd IS NULL)
        OR
        (state = 'settled'
            AND attempt_id IS NOT NULL AND provider IS NOT NULL
            AND receipt_id IS NOT NULL
            AND input_tokens IS NOT NULL AND output_tokens IS NOT NULL
            AND settled_micro_usd IS NOT NULL)
    ),
    CONSTRAINT usage_ledger_time_order CHECK (updated_at >= created_at),
    CONSTRAINT usage_ledger_version_nonnegative CHECK (version >= 0),
    CONSTRAINT usage_ledger_receipt_unique UNIQUE (receipt_id)
);

CREATE INDEX usage_ledger_subject_created_idx
    ON independent_candidate_identity.usage_ledger_records (subject_id, created_at DESC, request_id);

CREATE INDEX usage_ledger_pending_idx
    ON independent_candidate_identity.usage_ledger_records (updated_at, request_id)
    WHERE state = 'pending';

COMMENT ON TABLE independent_candidate_identity.usage_ledger_records IS
    'Append-preserving request lifecycle: terminal settlement and release facts are never overwritten.';

CREATE FUNCTION independent_candidate_identity.enforce_usage_ledger_transition()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    IF NEW.request_id IS DISTINCT FROM OLD.request_id
       OR NEW.subject_id IS DISTINCT FROM OLD.subject_id
       OR NEW.key_id IS DISTINCT FROM OLD.key_id
       OR NEW.model IS DISTINCT FROM OLD.model
       OR NEW.reserved_micro_usd IS DISTINCT FROM OLD.reserved_micro_usd
       OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
        RAISE EXCEPTION 'immutable usage reservation fields cannot change';
    END IF;
    IF OLD.state IN ('settled', 'released') THEN
        RAISE EXCEPTION 'terminal usage records cannot change';
    END IF;
    IF NOT (
        (OLD.state = 'reserved' AND NEW.state IN ('dispatched', 'released'))
        OR (OLD.state = 'dispatched' AND NEW.state IN ('pending', 'settled'))
        OR (OLD.state = 'pending' AND NEW.state = 'settled')
    ) THEN
        RAISE EXCEPTION 'invalid usage ledger transition';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER usage_ledger_transition_guard
BEFORE UPDATE ON independent_candidate_identity.usage_ledger_records
FOR EACH ROW EXECUTE FUNCTION independent_candidate_identity.enforce_usage_ledger_transition();

COMMIT;
