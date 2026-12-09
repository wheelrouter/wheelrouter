BEGIN;

CREATE TABLE independent_candidate_identity.credit_reservations (
    reservation_id text PRIMARY KEY,
    subject_id text NOT NULL,
    amount_micro_usd bigint NOT NULL,
    reserve_reference text NOT NULL,
    reserve_idempotency_digest bytea NOT NULL,
    reserve_request_digest bytea NOT NULL,
    state text NOT NULL DEFAULT 'reserved',
    terminal_reference text,
    terminal_idempotency_digest bytea,
    terminal_request_digest bytea,
    captured_amount_micro_usd bigint,
    captured_credit_event_id bigint,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT credit_reservations_subject_fk
        FOREIGN KEY (subject_id)
        REFERENCES independent_candidate_identity.subjects (id)
        ON UPDATE RESTRICT
        ON DELETE RESTRICT,
    CONSTRAINT credit_reservations_capture_event_fk
        FOREIGN KEY (captured_credit_event_id)
        REFERENCES independent_candidate_identity.customer_credit_events (event_id)
        ON UPDATE RESTRICT
        ON DELETE RESTRICT,
    CONSTRAINT credit_reservations_id_format CHECK (
        char_length(reservation_id) BETWEEN 1 AND 256
        AND reservation_id = btrim(reservation_id)
        AND reservation_id !~ '[[:cntrl:]]'
    ),
    CONSTRAINT credit_reservations_amount_positive CHECK (amount_micro_usd > 0),
    CONSTRAINT credit_reservations_reserve_reference_format CHECK (
        char_length(reserve_reference) BETWEEN 1 AND 256
        AND reserve_reference = btrim(reserve_reference)
        AND reserve_reference !~ '[[:cntrl:]]'
    ),
    CONSTRAINT credit_reservations_reserve_idempotency_length
        CHECK (octet_length(reserve_idempotency_digest) = 32),
    CONSTRAINT credit_reservations_reserve_request_length
        CHECK (octet_length(reserve_request_digest) = 32),
    CONSTRAINT credit_reservations_state CHECK (state IN ('reserved', 'captured', 'released')),
    CONSTRAINT credit_reservations_terminal_reference_format CHECK (
        terminal_reference IS NULL OR (
            char_length(terminal_reference) BETWEEN 1 AND 256
            AND terminal_reference = btrim(terminal_reference)
            AND terminal_reference !~ '[[:cntrl:]]'
        )
    ),
    CONSTRAINT credit_reservations_terminal_idempotency_length CHECK (
        terminal_idempotency_digest IS NULL OR octet_length(terminal_idempotency_digest) = 32
    ),
    CONSTRAINT credit_reservations_terminal_request_length CHECK (
        terminal_request_digest IS NULL OR octet_length(terminal_request_digest) = 32
    ),
    CONSTRAINT credit_reservations_captured_amount CHECK (
        captured_amount_micro_usd IS NULL OR
        (captured_amount_micro_usd > 0 AND captured_amount_micro_usd <= amount_micro_usd)
    ),
    CONSTRAINT credit_reservations_lifecycle CHECK (
        (state = 'reserved'
            AND terminal_reference IS NULL
            AND terminal_idempotency_digest IS NULL
            AND terminal_request_digest IS NULL
            AND captured_amount_micro_usd IS NULL
            AND captured_credit_event_id IS NULL)
        OR
        (state = 'captured'
            AND terminal_reference IS NOT NULL
            AND terminal_idempotency_digest IS NOT NULL
            AND terminal_request_digest IS NOT NULL
            AND captured_amount_micro_usd IS NOT NULL
            AND captured_credit_event_id IS NOT NULL)
        OR
        (state = 'released'
            AND terminal_reference IS NOT NULL
            AND terminal_idempotency_digest IS NOT NULL
            AND terminal_request_digest IS NOT NULL
            AND captured_amount_micro_usd IS NULL
            AND captured_credit_event_id IS NULL)
    ),
    CONSTRAINT credit_reservations_time_order CHECK (updated_at >= created_at),
    CONSTRAINT credit_reservations_subject_reserve_reference_unique
        UNIQUE (subject_id, reserve_reference),
    CONSTRAINT credit_reservations_subject_reserve_idempotency_unique
        UNIQUE (subject_id, reserve_idempotency_digest),
    CONSTRAINT credit_reservations_subject_terminal_reference_unique
        UNIQUE (subject_id, terminal_reference),
    CONSTRAINT credit_reservations_subject_terminal_idempotency_unique
        UNIQUE (subject_id, terminal_idempotency_digest),
    CONSTRAINT credit_reservations_capture_event_unique UNIQUE (captured_credit_event_id)
);

CREATE INDEX credit_reservations_active_subject_idx
    ON independent_candidate_identity.credit_reservations (subject_id, reservation_id)
    WHERE state = 'reserved';

CREATE FUNCTION independent_candidate_identity.enforce_credit_reservation_insert()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
    subject_status text;
    ledger_balance numeric;
    reserved_balance numeric;
BEGIN
    IF NEW.state <> 'reserved' THEN
        RAISE EXCEPTION 'credit reservations must begin reserved';
    END IF;
    SELECT status INTO subject_status
    FROM independent_candidate_identity.subjects
    WHERE id = NEW.subject_id
    FOR UPDATE;
    IF NOT FOUND OR subject_status <> 'active' THEN
        RAISE EXCEPTION 'credit reservation subject is unavailable';
    END IF;
    SELECT COALESCE(SUM(
        CASE event_kind WHEN 'grant' THEN amount_micro_usd::numeric ELSE -amount_micro_usd::numeric END
    ), 0) INTO ledger_balance
    FROM independent_candidate_identity.customer_credit_events
    WHERE subject_id = NEW.subject_id;
    SELECT COALESCE(SUM(amount_micro_usd::numeric), 0) INTO reserved_balance
    FROM independent_candidate_identity.credit_reservations
    WHERE subject_id = NEW.subject_id AND state = 'reserved';
    IF NEW.amount_micro_usd > ledger_balance - reserved_balance THEN
        RAISE EXCEPTION 'insufficient available customer credit';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER credit_reservation_insert_guard
BEFORE INSERT ON independent_candidate_identity.credit_reservations
FOR EACH ROW EXECUTE FUNCTION independent_candidate_identity.enforce_credit_reservation_insert();

CREATE FUNCTION independent_candidate_identity.enforce_credit_reservation_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
    capture_subject text;
    capture_kind text;
    capture_amount bigint;
    capture_reference text;
    capture_idempotency bytea;
    capture_request bytea;
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'credit reservations are immutable history';
    END IF;
    IF OLD.state IN ('captured', 'released') THEN
        RAISE EXCEPTION 'terminal credit reservations cannot change';
    END IF;
    IF NEW.reservation_id IS DISTINCT FROM OLD.reservation_id
       OR NEW.subject_id IS DISTINCT FROM OLD.subject_id
       OR NEW.amount_micro_usd IS DISTINCT FROM OLD.amount_micro_usd
       OR NEW.reserve_reference IS DISTINCT FROM OLD.reserve_reference
       OR NEW.reserve_idempotency_digest IS DISTINCT FROM OLD.reserve_idempotency_digest
       OR NEW.reserve_request_digest IS DISTINCT FROM OLD.reserve_request_digest
       OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
        RAISE EXCEPTION 'credit reservation identity cannot change';
    END IF;
    IF OLD.state <> 'reserved' OR NEW.state NOT IN ('captured', 'released') THEN
        RAISE EXCEPTION 'invalid credit reservation transition';
    END IF;
    IF NEW.state = 'captured' THEN
        SELECT subject_id, event_kind, amount_micro_usd, external_reference,
               idempotency_digest, request_digest
        INTO capture_subject, capture_kind, capture_amount, capture_reference,
             capture_idempotency, capture_request
        FROM independent_candidate_identity.customer_credit_events
        WHERE event_id = NEW.captured_credit_event_id;
        IF NOT FOUND
           OR capture_subject IS DISTINCT FROM NEW.subject_id
           OR capture_kind IS DISTINCT FROM 'debit'
           OR capture_amount IS DISTINCT FROM NEW.captured_amount_micro_usd
           OR capture_reference IS DISTINCT FROM NEW.terminal_reference
           OR capture_idempotency IS DISTINCT FROM NEW.terminal_idempotency_digest
           OR capture_request IS DISTINCT FROM NEW.terminal_request_digest THEN
            RAISE EXCEPTION 'captured credit event does not match reservation';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER credit_reservation_immutable_guard
BEFORE UPDATE OR DELETE ON independent_candidate_identity.credit_reservations
FOR EACH ROW EXECUTE FUNCTION independent_candidate_identity.enforce_credit_reservation_mutation();

COMMENT ON TABLE independent_candidate_identity.credit_reservations IS
    'Append-preserving credit holds; capture and release are immutable terminal outcomes.';
COMMENT ON COLUMN independent_candidate_identity.credit_reservations.reserve_idempotency_digest IS
    'Domain-separated SHA-256 digest; raw idempotency keys must never be persisted.';
COMMENT ON COLUMN independent_candidate_identity.credit_reservations.terminal_idempotency_digest IS
    'Domain-separated SHA-256 digest; raw terminal idempotency keys must never be persisted.';

COMMIT;
