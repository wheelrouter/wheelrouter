-- Financial records deliberately retain immutable user/core snapshots, not
-- cascading foreign keys. Existing balances and history are unchanged.
CREATE TABLE IF NOT EXISTS "billing_credit_order" (
  "id" text PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL,
  "environment" text NOT NULL CHECK ("environment" IN ('test', 'live')),
  "authority" text NOT NULL CHECK ("authority" IN ('wheelrouter', 'sub2api')),
  "amount_micro_usd" bigint NOT NULL CHECK ("amount_micro_usd" > 0),
  "charge_amount_cents" integer NOT NULL CHECK ("charge_amount_cents" > 0),
  "stripe_customer_id" text NOT NULL,
  "stripe_checkout_session_id" text,
  "core_user_id" bigint,
  "core_instance_id" text,
  "core_redemption_code" text,
  "status" text NOT NULL DEFAULT 'pending_payment'
    CHECK ("status" IN ('pending_payment', 'pending_credit', 'credited')),
  "receipt_url" text,
  "last_error_code" text,
  "paid_at" timestamptz,
  "credited_at" timestamptz,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "billing_credit_order_target" CHECK (
    ("authority" = 'wheelrouter' AND "core_user_id" IS NULL AND "core_instance_id" IS NULL AND "core_redemption_code" IS NULL)
    OR ("authority" = 'sub2api' AND "core_user_id" IS NOT NULL AND "core_user_id" > 0 AND "core_instance_id" IS NOT NULL AND "core_redemption_code" IS NOT NULL)
  )
);
CREATE UNIQUE INDEX IF NOT EXISTS "billing_credit_order_checkout_unique"
  ON "billing_credit_order" ("environment", "stripe_checkout_session_id");
CREATE INDEX IF NOT EXISTS "billing_credit_order_user_created"
  ON "billing_credit_order" ("user_id", "environment", "created_at");
CREATE UNIQUE INDEX IF NOT EXISTS "billing_credit_order_native_code_unique"
  ON "billing_credit_order" ("core_instance_id", "core_redemption_code");
