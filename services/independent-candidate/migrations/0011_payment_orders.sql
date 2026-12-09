BEGIN;

CREATE TABLE independent_candidate_identity.payment_orders (
    order_id text PRIMARY KEY,
    subject_id text NOT NULL,
    amount_micro_usd bigint NOT NULL,
    customer_reference_digest bytea NOT NULL,
    create_idempotency_digest bytea NOT NULL,
    create_request_digest bytea NOT NULL,
    grant_reference text NOT NULL,
    grant_idempotency_digest bytea NOT NULL,
    grant_request_digest bytea NOT NULL,
    state text NOT NULL DEFAULT 'pending',
    provider text,
    provider_event_digest bytea,
    provider_reference_digest bytea,
    outcome_request_digest bytea,
    grant_credit_event_id bigint,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT payment_orders_subject_fk FOREIGN KEY (subject_id)
        REFERENCES independent_candidate_identity.subjects (id) ON UPDATE RESTRICT ON DELETE RESTRICT,
    CONSTRAINT payment_orders_grant_event_fk FOREIGN KEY (grant_credit_event_id)
        REFERENCES independent_candidate_identity.customer_credit_events (event_id) ON UPDATE RESTRICT ON DELETE RESTRICT,
    CONSTRAINT payment_orders_id_format CHECK (
        char_length(order_id) BETWEEN 1 AND 256 AND order_id = btrim(order_id) AND order_id !~ '[[:cntrl:]]'
    ),
    CONSTRAINT payment_orders_amount_positive CHECK (amount_micro_usd > 0),
    CONSTRAINT payment_orders_customer_reference_digest_length CHECK (octet_length(customer_reference_digest) = 32),
    CONSTRAINT payment_orders_create_idempotency_digest_length CHECK (octet_length(create_idempotency_digest) = 32),
    CONSTRAINT payment_orders_create_request_digest_length CHECK (octet_length(create_request_digest) = 32),
    CONSTRAINT payment_orders_grant_reference_format CHECK (grant_reference ~ '^payment_order_grant_[0-9a-f]{64}$'),
    CONSTRAINT payment_orders_grant_idempotency_digest_length CHECK (octet_length(grant_idempotency_digest) = 32),
    CONSTRAINT payment_orders_grant_request_digest_length CHECK (octet_length(grant_request_digest) = 32),
    CONSTRAINT payment_orders_state CHECK (state IN ('pending', 'fulfilled', 'failed')),
    CONSTRAINT payment_orders_provider_format CHECK (
        provider IS NULL OR (char_length(provider) BETWEEN 1 AND 64 AND provider = btrim(provider) AND provider ~ '^[a-z0-9_-]+$')
    ),
    CONSTRAINT payment_orders_provider_event_digest_length CHECK (
        provider_event_digest IS NULL OR octet_length(provider_event_digest) = 32
    ),
    CONSTRAINT payment_orders_provider_reference_digest_length CHECK (
        provider_reference_digest IS NULL OR octet_length(provider_reference_digest) = 32
    ),
    CONSTRAINT payment_orders_outcome_request_digest_length CHECK (
        outcome_request_digest IS NULL OR octet_length(outcome_request_digest) = 32
    ),
    CONSTRAINT payment_orders_lifecycle CHECK (
        (state = 'pending' AND provider IS NULL AND provider_event_digest IS NULL
            AND provider_reference_digest IS NULL AND outcome_request_digest IS NULL
            AND grant_credit_event_id IS NULL)
        OR
        (state = 'fulfilled' AND provider IS NOT NULL AND provider_event_digest IS NOT NULL
            AND provider_reference_digest IS NOT NULL AND outcome_request_digest IS NOT NULL
            AND grant_credit_event_id IS NOT NULL)
        OR
        (state = 'failed' AND provider IS NOT NULL AND provider_event_digest IS NOT NULL
            AND provider_reference_digest IS NOT NULL AND outcome_request_digest IS NOT NULL
            AND grant_credit_event_id IS NULL)
    ),
    CONSTRAINT payment_orders_time_order CHECK (updated_at >= created_at),
    CONSTRAINT payment_orders_subject_customer_reference_unique UNIQUE (subject_id, customer_reference_digest),
    CONSTRAINT payment_orders_subject_create_idempotency_unique UNIQUE (subject_id, create_idempotency_digest),
    CONSTRAINT payment_orders_provider_event_unique UNIQUE (provider, provider_event_digest),
    CONSTRAINT payment_orders_provider_reference_unique UNIQUE (provider, provider_reference_digest),
    CONSTRAINT payment_orders_grant_reference_unique UNIQUE (grant_reference),
    CONSTRAINT payment_orders_grant_event_unique UNIQUE (grant_credit_event_id)
);

CREATE INDEX payment_orders_subject_order_idx
    ON independent_candidate_identity.payment_orders (subject_id, order_id);

CREATE FUNCTION independent_candidate_identity.enforce_payment_order_insert()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE subject_status text;
BEGIN
    IF NEW.state <> 'pending' THEN RAISE EXCEPTION 'payment orders must begin pending'; END IF;
    SELECT status INTO subject_status FROM independent_candidate_identity.subjects
    WHERE id = NEW.subject_id FOR UPDATE;
    IF NOT FOUND OR subject_status <> 'active' THEN RAISE EXCEPTION 'payment order subject is unavailable'; END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER payment_order_insert_guard
BEFORE INSERT ON independent_candidate_identity.payment_orders
FOR EACH ROW EXECUTE FUNCTION independent_candidate_identity.enforce_payment_order_insert();

CREATE FUNCTION independent_candidate_identity.enforce_payment_order_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    grant_subject text; grant_kind text; grant_amount bigint; grant_external_reference text;
    grant_idempotency bytea; grant_request bytea;
BEGIN
    IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'payment orders are immutable history'; END IF;
    IF OLD.state IN ('fulfilled', 'failed') THEN RAISE EXCEPTION 'terminal payment orders cannot change'; END IF;
    IF NEW.order_id IS DISTINCT FROM OLD.order_id OR NEW.subject_id IS DISTINCT FROM OLD.subject_id
       OR NEW.amount_micro_usd IS DISTINCT FROM OLD.amount_micro_usd
       OR NEW.customer_reference_digest IS DISTINCT FROM OLD.customer_reference_digest
       OR NEW.create_idempotency_digest IS DISTINCT FROM OLD.create_idempotency_digest
       OR NEW.create_request_digest IS DISTINCT FROM OLD.create_request_digest
       OR NEW.grant_reference IS DISTINCT FROM OLD.grant_reference
       OR NEW.grant_idempotency_digest IS DISTINCT FROM OLD.grant_idempotency_digest
       OR NEW.grant_request_digest IS DISTINCT FROM OLD.grant_request_digest
       OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
        RAISE EXCEPTION 'payment order identity cannot change';
    END IF;
    IF OLD.state <> 'pending' OR NEW.state NOT IN ('fulfilled', 'failed') THEN
        RAISE EXCEPTION 'invalid payment order transition';
    END IF;
    IF NEW.state = 'fulfilled' THEN
        SELECT subject_id, event_kind, amount_micro_usd, external_reference, idempotency_digest, request_digest
        INTO grant_subject, grant_kind, grant_amount, grant_external_reference, grant_idempotency, grant_request
        FROM independent_candidate_identity.customer_credit_events WHERE event_id = NEW.grant_credit_event_id;
        IF NOT FOUND OR grant_subject IS DISTINCT FROM NEW.subject_id OR grant_kind IS DISTINCT FROM 'grant'
           OR grant_amount IS DISTINCT FROM NEW.amount_micro_usd
           OR grant_external_reference IS DISTINCT FROM NEW.grant_reference
           OR grant_idempotency IS DISTINCT FROM NEW.grant_idempotency_digest
           OR grant_request IS DISTINCT FROM NEW.grant_request_digest THEN
            RAISE EXCEPTION 'payment order grant does not match immutable order';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER payment_order_immutable_guard
BEFORE UPDATE OR DELETE ON independent_candidate_identity.payment_orders
FOR EACH ROW EXECUTE FUNCTION independent_candidate_identity.enforce_payment_order_mutation();

COMMENT ON TABLE independent_candidate_identity.payment_orders IS
    'Payment-neutral order state; provider event and reference values are stored only as domain-separated digests.';
COMMENT ON COLUMN independent_candidate_identity.payment_orders.create_idempotency_digest IS
    'Domain-separated SHA-256 digest; raw idempotency keys must never be persisted.';
COMMENT ON COLUMN independent_candidate_identity.payment_orders.provider_event_digest IS
    'Domain-separated SHA-256 digest; raw provider event identifiers must never be persisted.';
COMMENT ON COLUMN independent_candidate_identity.payment_orders.provider_reference_digest IS
    'Domain-separated SHA-256 digest; raw provider reference values must never be persisted.';

COMMIT;
