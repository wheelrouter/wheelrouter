ALTER TABLE "billing_credit_order"
  ADD COLUMN IF NOT EXISTS "stripe_payment_intent_id" text;
ALTER TABLE "billing_credit_order"
  ADD COLUMN IF NOT EXISTS "stripe_charge_id" text;
ALTER TABLE "billing_credit_order"
  ADD COLUMN IF NOT EXISTS "source" text NOT NULL DEFAULT 'checkout';
ALTER TABLE "billing_credit_order"
  ADD COLUMN IF NOT EXISTS "source_idempotency_key" text;

ALTER TABLE "billing_credit_order"
  DROP CONSTRAINT IF EXISTS "billing_credit_order_status_check";
ALTER TABLE "billing_credit_order"
  DROP CONSTRAINT IF EXISTS "billing_credit_order_status";
ALTER TABLE "billing_credit_order"
  ADD CONSTRAINT "billing_credit_order_status"
  CHECK ("status" IN ('pending_payment', 'pending_credit', 'credited', 'payment_failed'));
ALTER TABLE "billing_credit_order"
  DROP CONSTRAINT IF EXISTS "billing_credit_order_source";
ALTER TABLE "billing_credit_order"
  ADD CONSTRAINT "billing_credit_order_source"
  CHECK ("source" IN ('checkout', 'auto_top_up'));

CREATE UNIQUE INDEX IF NOT EXISTS "billing_credit_order_payment_intent_unique"
  ON "billing_credit_order" ("environment", "stripe_payment_intent_id")
  WHERE "stripe_payment_intent_id" IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "billing_credit_order_charge_unique"
  ON "billing_credit_order" ("environment", "stripe_charge_id")
  WHERE "stripe_charge_id" IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "billing_credit_order_source_idempotency_unique"
  ON "billing_credit_order" ("environment", "source", "source_idempotency_key")
  WHERE "source_idempotency_key" IS NOT NULL;

-- One durable row per Stripe refund/dispute object. The row survives product
-- identity deletion and is the recovery cursor when native balance mutation
-- committed but the HTTP or database response was lost.
CREATE TABLE IF NOT EXISTS "billing_credit_adjustment" (
  "id" text PRIMARY KEY NOT NULL,
  "order_id" text NOT NULL REFERENCES "billing_credit_order"("id"),
  "environment" text NOT NULL CHECK ("environment" IN ('test', 'live')),
  "kind" text NOT NULL CHECK ("kind" IN ('refund', 'dispute')),
  "stripe_adjustment_id" text NOT NULL,
  "last_stripe_event_id" text NOT NULL,
  "requested_credit_micro_usd" bigint NOT NULL CHECK ("requested_credit_micro_usd" > 0),
  "applied_credit_micro_usd" bigint NOT NULL DEFAULT 0 CHECK ("applied_credit_micro_usd" >= 0),
  "outstanding_debt_micro_usd" bigint NOT NULL DEFAULT 0 CHECK ("outstanding_debt_micro_usd" >= 0),
  "reversed_credit_micro_usd" bigint NOT NULL DEFAULT 0 CHECK ("reversed_credit_micro_usd" >= 0),
  "status" text NOT NULL DEFAULT 'pending'
    CHECK ("status" IN ('pending', 'applied', 'debt', 'reversed')),
  "last_error_code" text,
  "applied_at" timestamptz,
  "reversed_at" timestamptz,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "billing_credit_adjustment_amounts" CHECK (
    "applied_credit_micro_usd" <= "requested_credit_micro_usd"
    AND "outstanding_debt_micro_usd" <= "requested_credit_micro_usd"
    AND "reversed_credit_micro_usd" <= "applied_credit_micro_usd"
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS "billing_credit_adjustment_stripe_unique"
  ON "billing_credit_adjustment" ("environment", "kind", "stripe_adjustment_id");
CREATE INDEX IF NOT EXISTS "billing_credit_adjustment_order_status"
  ON "billing_credit_adjustment" ("order_id", "status", "created_at");
CREATE INDEX IF NOT EXISTS "billing_credit_adjustment_debt"
  ON "billing_credit_adjustment" ("environment", "status", "updated_at")
  WHERE "status" IN ('pending', 'debt');
