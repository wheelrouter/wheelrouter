BEGIN;

CREATE TABLE independent_candidate_identity.usage_operator_decisions (
    decision_id text PRIMARY KEY,
    request_id text NOT NULL UNIQUE,
    attempt_id text NOT NULL,
    operator_id text NOT NULL,
    reason_code text NOT NULL,
    decision text NOT NULL,
    receipt_id text UNIQUE,
    provider_request_id text,
    input_tokens bigint,
    output_tokens bigint,
    actual_micro_usd bigint,
    decided_at timestamptz NOT NULL,
    CONSTRAINT usage_operator_decision_request_fk
        FOREIGN KEY (request_id)
        REFERENCES independent_candidate_identity.usage_ledger_records (request_id)
        ON UPDATE RESTRICT
        ON DELETE RESTRICT,
    CONSTRAINT usage_operator_decision_id_format CHECK (
        char_length(decision_id) BETWEEN 1 AND 256
        AND decision_id = btrim(decision_id)
        AND decision_id !~ '[[:cntrl:]]'
    ),
    CONSTRAINT usage_operator_request_id_format CHECK (
        char_length(request_id) BETWEEN 1 AND 256
        AND request_id = btrim(request_id)
        AND request_id !~ '[[:cntrl:]]'
    ),
    CONSTRAINT usage_operator_attempt_id_format CHECK (
        char_length(attempt_id) BETWEEN 1 AND 256
        AND attempt_id = btrim(attempt_id)
        AND attempt_id !~ '[[:cntrl:]]'
    ),
    CONSTRAINT usage_operator_id_format CHECK (
        char_length(operator_id) BETWEEN 1 AND 256
        AND operator_id = btrim(operator_id)
        AND operator_id !~ '[[:cntrl:]]'
    ),
    CONSTRAINT usage_operator_reason_format CHECK (
        char_length(reason_code) BETWEEN 1 AND 256
        AND reason_code = btrim(reason_code)
        AND reason_code !~ '[[:cntrl:]]'
    ),
    CONSTRAINT usage_operator_decision_kind CHECK (decision IN ('settle', 'release')),
    CONSTRAINT usage_operator_receipt_format CHECK (
        receipt_id IS NULL OR (
            char_length(receipt_id) BETWEEN 1 AND 256
            AND receipt_id = btrim(receipt_id)
            AND receipt_id !~ '[[:cntrl:]]'
        )
    ),
    CONSTRAINT usage_operator_provider_request_format CHECK (
        provider_request_id IS NULL OR (
            char_length(provider_request_id) BETWEEN 1 AND 256
            AND provider_request_id = btrim(provider_request_id)
            AND provider_request_id !~ '[[:cntrl:]]'
        )
    ),
    CONSTRAINT usage_operator_decision_shape CHECK (
        (decision = 'release'
            AND receipt_id IS NULL AND provider_request_id IS NULL
            AND input_tokens IS NULL AND output_tokens IS NULL AND actual_micro_usd IS NULL)
        OR
        (decision = 'settle'
            AND receipt_id IS NOT NULL
            AND input_tokens IS NOT NULL AND input_tokens >= 0
            AND output_tokens IS NOT NULL AND output_tokens >= 0
            AND actual_micro_usd IS NOT NULL AND actual_micro_usd >= 0)
    )
);

COMMENT ON COLUMN independent_candidate_identity.usage_operator_decisions.operator_id IS
    'Stable non-secret operator principal identifier; raw authentication material is forbidden.';

CREATE FUNCTION independent_candidate_identity.enforce_usage_operator_decision_insert()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
    ledger_state text;
    ledger_attempt_id text;
    ledger_receipt_id text;
    ledger_provider_request_id text;
    ledger_input_tokens bigint;
    ledger_output_tokens bigint;
    ledger_actual_micro_usd bigint;
BEGIN
    SELECT state, attempt_id, receipt_id, provider_request_id,
           input_tokens, output_tokens, settled_micro_usd
    INTO ledger_state, ledger_attempt_id, ledger_receipt_id,
         ledger_provider_request_id, ledger_input_tokens,
         ledger_output_tokens, ledger_actual_micro_usd
    FROM independent_candidate_identity.usage_ledger_records
    WHERE request_id = NEW.request_id;
    IF NOT FOUND OR ledger_attempt_id IS DISTINCT FROM NEW.attempt_id THEN
        RAISE EXCEPTION 'operator decision does not match usage attempt';
    END IF;
    IF NEW.decision = 'release' AND ledger_state <> 'released' THEN
        RAISE EXCEPTION 'release decision requires released usage';
    END IF;
    IF NEW.decision = 'settle' AND (
        ledger_state <> 'settled'
        OR ledger_receipt_id IS DISTINCT FROM NEW.receipt_id
        OR ledger_provider_request_id IS DISTINCT FROM NEW.provider_request_id
        OR ledger_input_tokens IS DISTINCT FROM NEW.input_tokens
        OR ledger_output_tokens IS DISTINCT FROM NEW.output_tokens
        OR ledger_actual_micro_usd IS DISTINCT FROM NEW.actual_micro_usd
    ) THEN
        RAISE EXCEPTION 'settlement decision does not match settled usage';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER usage_operator_decision_insert_guard
BEFORE INSERT ON independent_candidate_identity.usage_operator_decisions
FOR EACH ROW EXECUTE FUNCTION independent_candidate_identity.enforce_usage_operator_decision_insert();

CREATE FUNCTION independent_candidate_identity.reject_usage_operator_decision_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION 'usage operator decisions are immutable';
END;
$$;

CREATE TRIGGER usage_operator_decision_immutable
BEFORE UPDATE OR DELETE ON independent_candidate_identity.usage_operator_decisions
FOR EACH ROW EXECUTE FUNCTION independent_candidate_identity.reject_usage_operator_decision_mutation();

ALTER TABLE independent_candidate_identity.usage_ledger_records
    DROP CONSTRAINT usage_ledger_lifecycle,
    ADD CONSTRAINT usage_ledger_lifecycle CHECK (
        (state = 'reserved'
            AND attempt_id IS NULL AND provider IS NULL
            AND receipt_id IS NULL AND provider_request_id IS NULL
            AND input_tokens IS NULL AND output_tokens IS NULL AND settled_micro_usd IS NULL)
        OR
        (state = 'released'
            AND ((attempt_id IS NULL AND provider IS NULL)
                OR (attempt_id IS NOT NULL AND provider IS NOT NULL))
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
    );

CREATE OR REPLACE FUNCTION independent_candidate_identity.enforce_usage_ledger_transition()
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
        OR (OLD.state = 'pending' AND NEW.state IN ('settled', 'released'))
    ) THEN
        RAISE EXCEPTION 'invalid usage ledger transition';
    END IF;
    RETURN NEW;
END;
$$;

CREATE FUNCTION independent_candidate_identity.require_pending_release_attribution()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM independent_candidate_identity.usage_operator_decisions
        WHERE request_id = NEW.request_id
          AND attempt_id = NEW.attempt_id
          AND decision = 'release'
    ) THEN
        RAISE EXCEPTION 'pending usage release requires operator attribution';
    END IF;
    RETURN NEW;
END;
$$;

CREATE CONSTRAINT TRIGGER usage_ledger_pending_release_attribution
AFTER UPDATE ON independent_candidate_identity.usage_ledger_records
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
WHEN (OLD.state = 'pending' AND NEW.state = 'released')
EXECUTE FUNCTION independent_candidate_identity.require_pending_release_attribution();

COMMIT;
