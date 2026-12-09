-- Independent foundation; no dependency on the unregistered 0104 workspace
-- role migration. No automatic scope, grant, payment or runtime activation.
CREATE TABLE managed_spend_scope (
  scope_id text PRIMARY KEY,
  instance_id text NOT NULL,
  environment text NOT NULL,
  origin text NOT NULL,
  group_id bigint NOT NULL,
  cap_usd numeric(30,10) NOT NULL,
  held_usd numeric(30,10) NOT NULL DEFAULT 0,
  spent_usd numeric(30,10) NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'active',
  halt_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT managed_spend_scope_target_check CHECK (environment IN ('test', 'live') AND group_id > 0),
  CONSTRAINT managed_spend_scope_amounts_check CHECK (cap_usd > 0 AND held_usd >= 0 AND spent_usd >= 0 AND cap_usd <> 'NaN'::numeric AND held_usd <> 'NaN'::numeric AND spent_usd <> 'NaN'::numeric),
  -- A real overage must be recorded, not rolled back by a spent <= cap check.
  CONSTRAINT managed_spend_scope_status_check CHECK (
    (status = 'active' AND halt_reason IS NULL AND spent_usd + held_usd <= cap_usd)
    OR (status = 'halted' AND halt_reason IS NOT NULL)
  )
);
--> statement-breakpoint
CREATE UNIQUE INDEX managed_spend_scope_target_unique ON managed_spend_scope (instance_id, environment, origin, group_id);
--> statement-breakpoint
CREATE TABLE managed_spend_reservation (
  scope_id text NOT NULL REFERENCES managed_spend_scope(scope_id) ON DELETE RESTRICT,
  request_id text NOT NULL,
  generation_id text NOT NULL,
  -- Immutable text identities: intentionally no user/key/window cascade.
  api_key_id text NOT NULL,
  user_id text NOT NULL,
  native_user_id bigint NOT NULL,
  native_key_id bigint NOT NULL,
  model_id text NOT NULL,
  price_evidence_ref text NOT NULL,
  price_evidence_sha256 text NOT NULL,
  upper_bound_usd numeric(30,10) NOT NULL,
  actual_cost_usd numeric(30,10),
  native_request_id text,
  native_receipt_id bigint,
  state text NOT NULL DEFAULT 'reserved',
  created_at timestamptz NOT NULL DEFAULT now(),
  dispatched_at timestamptz,
  closed_at timestamptz,
  PRIMARY KEY (scope_id, request_id),
  CONSTRAINT managed_spend_reservation_identity_check CHECK (native_user_id > 0 AND native_key_id > 0 AND (native_receipt_id IS NULL OR native_receipt_id > 0) AND price_evidence_sha256 ~ '^[a-f0-9]{64}$'),
  CONSTRAINT managed_spend_reservation_amounts_check CHECK (upper_bound_usd > 0 AND upper_bound_usd <> 'NaN'::numeric AND (actual_cost_usd IS NULL OR (actual_cost_usd >= 0 AND actual_cost_usd <> 'NaN'::numeric))),
  CONSTRAINT managed_spend_reservation_state_check CHECK (
    (state = 'reserved' AND dispatched_at IS NULL AND closed_at IS NULL AND actual_cost_usd IS NULL AND native_receipt_id IS NULL AND native_request_id IS NULL)
    OR (state IN ('dispatched', 'pending') AND dispatched_at IS NOT NULL AND closed_at IS NULL AND actual_cost_usd IS NULL AND native_receipt_id IS NULL)
    OR (state = 'released' AND dispatched_at IS NULL AND closed_at IS NOT NULL AND actual_cost_usd IS NULL AND native_receipt_id IS NULL AND native_request_id IS NULL)
    OR (state = 'settled' AND dispatched_at IS NOT NULL AND closed_at IS NOT NULL AND actual_cost_usd IS NOT NULL AND native_receipt_id IS NOT NULL AND native_request_id IS NOT NULL)
  )
);
--> statement-breakpoint
CREATE UNIQUE INDEX managed_spend_receipt_unique ON managed_spend_reservation (scope_id, native_receipt_id);
--> statement-breakpoint
CREATE INDEX managed_spend_reservation_state_idx ON managed_spend_reservation (scope_id, state);
