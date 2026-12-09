-- Supplier-attempt admission only. Independent of native customer receipts and
-- of 0104/0105. No scope provisioning, inferred price, settlement or expiry.
CREATE TABLE supplier_attempt_scope (
  scope_id text PRIMARY KEY,
  deployment_id text NOT NULL,
  environment text NOT NULL,
  cap_micro_usd bigint NOT NULL,
  reserved_micro_usd bigint NOT NULL DEFAULT 0,
  policy_evidence_ref text NOT NULL,
  policy_evidence_sha256 text NOT NULL,
  manifest_sha256 text NOT NULL,
  status text NOT NULL DEFAULT 'active',
  halt_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT supplier_attempt_scope_identity_check CHECK (length(scope_id) BETWEEN 1 AND 256 AND length(deployment_id) BETWEEN 1 AND 256 AND environment IN ('test','live')),
  CONSTRAINT supplier_attempt_scope_amount_check CHECK (cap_micro_usd > 0 AND reserved_micro_usd >= 0 AND reserved_micro_usd <= cap_micro_usd),
  CONSTRAINT supplier_attempt_scope_evidence_check CHECK (length(policy_evidence_ref) BETWEEN 1 AND 256 AND policy_evidence_sha256 ~ '^[a-f0-9]{64}$' AND manifest_sha256 ~ '^[a-f0-9]{64}$'),
  CONSTRAINT supplier_attempt_scope_status_check CHECK ((status='active' AND halt_reason IS NULL) OR (status='halted' AND halt_reason IS NOT NULL))
);
--> statement-breakpoint
-- One lifetime budget shared across every supplier, credential and model of
-- this trusted deployment/environment. A new scope name cannot reset it.
CREATE UNIQUE INDEX supplier_attempt_scope_deployment_unique ON supplier_attempt_scope (deployment_id,environment);
--> statement-breakpoint
CREATE TABLE supplier_attempt_reservation (
  attempt_id uuid PRIMARY KEY,
  scope_id text NOT NULL REFERENCES supplier_attempt_scope(scope_id) ON DELETE RESTRICT,
  supplier_origin text NOT NULL,
  credential_sha256 text NOT NULL,
  model_id text NOT NULL,
  request_path text NOT NULL,
  body_sha256 text NOT NULL,
  upper_bound_micro_usd bigint NOT NULL,
  policy_evidence_ref text NOT NULL,
  policy_evidence_sha256 text NOT NULL,
  manifest_sha256 text NOT NULL,
  state text NOT NULL DEFAULT 'claimed',
  claimed_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT supplier_attempt_reservation_bound_check CHECK (upper_bound_micro_usd > 0),
  CONSTRAINT supplier_attempt_reservation_binding_check CHECK (request_path='/v1/chat/completions' AND length(supplier_origin)>0 AND length(model_id) BETWEEN 1 AND 256 AND credential_sha256 ~ '^[a-f0-9]{64}$' AND body_sha256 ~ '^[a-f0-9]{64}$'),
  CONSTRAINT supplier_attempt_reservation_evidence_check CHECK (length(policy_evidence_ref) BETWEEN 1 AND 256 AND policy_evidence_sha256 ~ '^[a-f0-9]{64}$' AND manifest_sha256 ~ '^[a-f0-9]{64}$'),
  CONSTRAINT supplier_attempt_reservation_state_check CHECK (state='claimed')
);
--> statement-breakpoint
CREATE INDEX supplier_attempt_reservation_scope_idx ON supplier_attempt_reservation (scope_id,claimed_at);
