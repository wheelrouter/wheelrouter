-- Expand-only intent foundation. Legacy claims stay unlinked; no backfill,
-- promotion, refund or native zero-charge assertion is performed.
ALTER TABLE supplier_attempt_scope ADD COLUMN protocol_version integer NOT NULL DEFAULT 1;
--> statement-breakpoint
ALTER TABLE supplier_attempt_scope ADD COLUMN intent_required boolean NOT NULL DEFAULT false;
--> statement-breakpoint
ALTER TABLE supplier_attempt_scope ADD CONSTRAINT supplier_attempt_scope_protocol_check
  CHECK ((protocol_version=1 AND intent_required=false) OR (protocol_version=2 AND intent_required=true));
--> statement-breakpoint
CREATE TABLE supplier_dispatch_intent (
  intent_id uuid PRIMARY KEY,
  scope_id text NOT NULL REFERENCES supplier_attempt_scope(scope_id) ON DELETE RESTRICT,
  issuer_id text NOT NULL,
  request_id text NOT NULL,
  generation_id text NOT NULL,
  user_id text NOT NULL,
  workspace_id text,
  api_key_id text NOT NULL,
  native_instance_id text NOT NULL,
  native_environment text NOT NULL,
  native_user_id text NOT NULL,
  native_key_id text NOT NULL,
  body_sha256 text NOT NULL,
  model_id text NOT NULL,
  policy_sha256 text NOT NULL,
  state text NOT NULL DEFAULT 'OPEN',
  sealed_claim_count bigint,
  created_at timestamptz NOT NULL DEFAULT now(),
  sealed_at timestamptz,
  CONSTRAINT supplier_dispatch_intent_identity_check CHECK (
    length(issuer_id) BETWEEN 1 AND 512 AND length(request_id) BETWEEN 1 AND 256 AND length(generation_id) BETWEEN 1 AND 256
    AND length(user_id) BETWEEN 1 AND 256 AND (workspace_id IS NULL OR length(workspace_id) BETWEEN 1 AND 256)
    AND length(api_key_id) BETWEEN 1 AND 256 AND length(native_instance_id) BETWEEN 1 AND 256
    AND native_environment IN ('test','live') AND native_user_id ~ '^[1-9][0-9]{0,18}$' AND native_key_id ~ '^[1-9][0-9]{0,18}$'),
  CONSTRAINT supplier_dispatch_intent_binding_check CHECK (length(model_id) BETWEEN 1 AND 256 AND body_sha256 ~ '^[a-f0-9]{64}$' AND policy_sha256 ~ '^[a-f0-9]{64}$'),
  CONSTRAINT supplier_dispatch_intent_state_check CHECK (
    (state='OPEN' AND sealed_claim_count IS NULL AND sealed_at IS NULL)
    OR (state='SEALED' AND sealed_claim_count>=0 AND sealed_claim_count IS NOT NULL AND sealed_at IS NOT NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX supplier_dispatch_intent_scope_unique ON supplier_dispatch_intent(scope_id,intent_id);
--> statement-breakpoint
CREATE UNIQUE INDEX supplier_dispatch_intent_request_unique ON supplier_dispatch_intent(issuer_id,request_id);
--> statement-breakpoint
CREATE UNIQUE INDEX supplier_dispatch_intent_generation_unique ON supplier_dispatch_intent(issuer_id,generation_id);
--> statement-breakpoint
ALTER TABLE supplier_attempt_reservation ADD COLUMN intent_id uuid;
--> statement-breakpoint
ALTER TABLE supplier_attempt_reservation ADD CONSTRAINT supplier_attempt_reservation_intent_fk
  FOREIGN KEY (scope_id,intent_id) REFERENCES supplier_dispatch_intent(scope_id,intent_id) ON DELETE RESTRICT;
--> statement-breakpoint
CREATE INDEX supplier_attempt_reservation_intent_idx ON supplier_attempt_reservation(scope_id,intent_id);
--> statement-breakpoint
CREATE FUNCTION supplier_attempt_scope_protocol_fence() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='DELETE' THEN
    IF OLD.intent_required THEN RAISE EXCEPTION 'supplier_intent_scope_immutable' USING ERRCODE='23514'; END IF;
    RETURN OLD;
  END IF;
  IF NEW.protocol_version IS DISTINCT FROM OLD.protocol_version OR NEW.intent_required IS DISTINCT FROM OLD.intent_required
    OR (OLD.intent_required AND (NEW.scope_id,NEW.deployment_id,NEW.environment,NEW.cap_micro_usd,NEW.policy_evidence_ref,NEW.policy_evidence_sha256,NEW.manifest_sha256)
      IS DISTINCT FROM (OLD.scope_id,OLD.deployment_id,OLD.environment,OLD.cap_micro_usd,OLD.policy_evidence_ref,OLD.policy_evidence_sha256,OLD.manifest_sha256)) THEN
    RAISE EXCEPTION 'supplier_intent_scope_immutable' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER supplier_attempt_scope_protocol_fence BEFORE UPDATE OR DELETE ON supplier_attempt_scope
  FOR EACH ROW EXECUTE FUNCTION supplier_attempt_scope_protocol_fence();
--> statement-breakpoint
CREATE FUNCTION supplier_dispatch_intent_fence() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE scoped supplier_attempt_scope%ROWTYPE; claimed bigint;
BEGIN
  -- COUNT must see claims committed before the scope lock was acquired, even
  -- when a caller has configured another default transaction isolation.
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'supplier_intent_isolation_required' USING ERRCODE='23514';
  END IF;
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'supplier_intent_immutable' USING ERRCODE='23514'; END IF;
  SELECT * INTO scoped FROM supplier_attempt_scope WHERE scope_id=NEW.scope_id FOR UPDATE;
  IF NOT FOUND OR NOT scoped.intent_required OR scoped.protocol_version<>2 THEN
    RAISE EXCEPTION 'supplier_intent_protocol_required' USING ERRCODE='23514';
  END IF;
  IF NEW.issuer_id IS DISTINCT FROM scoped.deployment_id || ':' || scoped.environment OR NEW.native_environment IS DISTINCT FROM scoped.environment
    OR NEW.policy_sha256 IS DISTINCT FROM scoped.manifest_sha256 THEN
    RAISE EXCEPTION 'supplier_intent_binding_mismatch' USING ERRCODE='23514';
  END IF;
  IF TG_OP='INSERT' THEN
    IF NEW.state<>'OPEN' OR NEW.sealed_claim_count IS NOT NULL OR NEW.sealed_at IS NOT NULL OR scoped.status<>'active' THEN
      RAISE EXCEPTION 'supplier_intent_initial_state' USING ERRCODE='23514';
    END IF;
  ELSE
    IF (to_jsonb(NEW)-'state'-'sealed_claim_count'-'sealed_at') IS DISTINCT FROM (to_jsonb(OLD)-'state'-'sealed_claim_count'-'sealed_at')
      OR OLD.state<>'OPEN' OR NEW.state<>'SEALED' OR NEW.sealed_at IS NULL THEN
      RAISE EXCEPTION 'supplier_intent_immutable' USING ERRCODE='23514';
    END IF;
    SELECT count(*) INTO claimed FROM supplier_attempt_reservation WHERE scope_id=NEW.scope_id AND intent_id=NEW.intent_id;
    IF NEW.sealed_claim_count IS DISTINCT FROM claimed THEN
      RAISE EXCEPTION 'supplier_intent_count_mismatch' USING ERRCODE='23514';
    END IF;
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER supplier_dispatch_intent_fence BEFORE INSERT OR UPDATE OR DELETE ON supplier_dispatch_intent
  FOR EACH ROW EXECUTE FUNCTION supplier_dispatch_intent_fence();
--> statement-breakpoint
CREATE FUNCTION supplier_attempt_reservation_intent_fence() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE scoped supplier_attempt_scope%ROWTYPE; intent supplier_dispatch_intent%ROWTYPE;
BEGIN
  IF TG_OP<>'INSERT' THEN
    -- Never erase or re-parent linked accounting evidence. Legacy rows are not
    -- converted by UPDATE; introducing intent links requires a new claim.
    IF OLD.intent_id IS NOT NULL OR (TG_OP='UPDATE' AND NEW.intent_id IS NOT NULL) THEN
      RAISE EXCEPTION 'supplier_intent_claim_immutable' USING ERRCODE='23514';
    END IF;
    IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  END IF;
  SELECT * INTO scoped FROM supplier_attempt_scope WHERE scope_id=NEW.scope_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'supplier_intent_scope_missing' USING ERRCODE='23514'; END IF;
  IF scoped.intent_required THEN
    IF current_setting('transaction_isolation') <> 'read committed' THEN
      RAISE EXCEPTION 'supplier_intent_isolation_required' USING ERRCODE='23514';
    END IF;
    IF scoped.protocol_version<>2 OR NEW.intent_id IS NULL THEN
      RAISE EXCEPTION 'supplier_intent_required' USING ERRCODE='23514';
    END IF;
    SELECT * INTO intent FROM supplier_dispatch_intent WHERE scope_id=NEW.scope_id AND intent_id=NEW.intent_id FOR UPDATE;
    IF NOT FOUND OR intent.state<>'OPEN' OR intent.model_id IS DISTINCT FROM NEW.model_id
      OR intent.body_sha256 IS DISTINCT FROM NEW.body_sha256 OR intent.policy_sha256 IS DISTINCT FROM NEW.manifest_sha256
      OR NEW.manifest_sha256 IS DISTINCT FROM scoped.manifest_sha256 OR scoped.status<>'active' THEN
      RAISE EXCEPTION 'supplier_intent_claim_denied' USING ERRCODE='23514';
    END IF;
  ELSIF NEW.intent_id IS NOT NULL THEN
    RAISE EXCEPTION 'supplier_intent_protocol_required' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER supplier_attempt_reservation_intent_fence BEFORE INSERT OR UPDATE OR DELETE ON supplier_attempt_reservation
  FOR EACH ROW EXECUTE FUNCTION supplier_attempt_reservation_intent_fence();
