BEGIN;

CREATE TABLE independent_candidate_identity.customer_credit_events (
    event_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    subject_id text NOT NULL,
    event_kind text NOT NULL,
    amount_micro_usd bigint NOT NULL,
    external_reference text NOT NULL,
    idempotency_digest bytea NOT NULL,
    request_digest bytea NOT NULL,
    balance_after_micro_usd bigint NOT NULL,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT customer_credit_events_subject_fk
        FOREIGN KEY (subject_id)
        REFERENCES independent_candidate_identity.subjects (id)
        ON UPDATE RESTRICT
        ON DELETE RESTRICT,
    CONSTRAINT customer_credit_events_kind CHECK (event_kind IN ('grant', 'debit')),
    CONSTRAINT customer_credit_events_amount_positive CHECK (amount_micro_usd > 0),
    CONSTRAINT customer_credit_events_reference_format CHECK (
        char_length(external_reference) BETWEEN 1 AND 256
        AND external_reference = btrim(external_reference)
        AND external_reference !~ '[[:cntrl:]]'
    ),
    CONSTRAINT customer_credit_events_idempotency_digest_length
        CHECK (octet_length(idempotency_digest) = 32),
    CONSTRAINT customer_credit_events_request_digest_length
        CHECK (octet_length(request_digest) = 32),
    CONSTRAINT customer_credit_events_balance_nonnegative CHECK (balance_after_micro_usd >= 0),
    CONSTRAINT customer_credit_events_subject_reference_unique
        UNIQUE (subject_id, external_reference),
    CONSTRAINT customer_credit_events_subject_idempotency_unique
        UNIQUE (subject_id, idempotency_digest)
);

CREATE INDEX customer_credit_events_subject_event_idx
    ON independent_candidate_identity.customer_credit_events (subject_id, event_id);

CREATE FUNCTION independent_candidate_identity.enforce_customer_credit_insert()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
    subject_status text;
    current_balance numeric;
    next_balance numeric;
BEGIN
    SELECT status INTO subject_status
    FROM independent_candidate_identity.subjects
    WHERE id = NEW.subject_id
    FOR UPDATE;
    IF NOT FOUND OR subject_status <> 'active' THEN
        RAISE EXCEPTION 'credit subject is unavailable';
    END IF;

    SELECT COALESCE(SUM(
        CASE event_kind
            WHEN 'grant' THEN amount_micro_usd::numeric
            WHEN 'debit' THEN -amount_micro_usd::numeric
        END
    ), 0) INTO current_balance
    FROM independent_candidate_identity.customer_credit_events
    WHERE subject_id = NEW.subject_id;

    IF NEW.event_kind = 'grant' THEN
        next_balance := current_balance + NEW.amount_micro_usd;
    ELSE
        next_balance := current_balance - NEW.amount_micro_usd;
    END IF;
    IF next_balance < 0 THEN
        RAISE EXCEPTION 'insufficient customer credit';
    END IF;
    IF next_balance > 9223372036854775807 THEN
        RAISE EXCEPTION 'customer credit exceeds bigint capacity';
    END IF;
    NEW.balance_after_micro_usd := next_balance::bigint;
    RETURN NEW;
END;
$$;

CREATE TRIGGER customer_credit_insert_guard
BEFORE INSERT ON independent_candidate_identity.customer_credit_events
FOR EACH ROW EXECUTE FUNCTION independent_candidate_identity.enforce_customer_credit_insert();

CREATE FUNCTION independent_candidate_identity.reject_customer_credit_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION 'customer credit events are append-only';
END;
$$;

CREATE TRIGGER customer_credit_immutable_guard
BEFORE UPDATE OR DELETE ON independent_candidate_identity.customer_credit_events
FOR EACH ROW EXECUTE FUNCTION independent_candidate_identity.reject_customer_credit_mutation();

COMMENT ON TABLE independent_candidate_identity.customer_credit_events IS
    'Append-only customer credit grants and debits denominated in integer micro-USD.';
COMMENT ON COLUMN independent_candidate_identity.customer_credit_events.idempotency_digest IS
    'Domain-separated SHA-256 digest; raw idempotency keys must never be persisted.';

COMMIT;
