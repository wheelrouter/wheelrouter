ALTER TABLE public."api_key"
  ADD COLUMN IF NOT EXISTS "tokens_per_minute" integer;
ALTER TABLE public."api_key_auth_code"
  ADD COLUMN IF NOT EXISTS "tokens_per_minute" integer;
ALTER TABLE public."api_key_auth_code"
  DROP CONSTRAINT IF EXISTS "api_key_auth_code_tokens_per_minute_positive_check";
ALTER TABLE public."api_key_auth_code"
  ADD CONSTRAINT "api_key_auth_code_tokens_per_minute_positive_check"
  CHECK ("tokens_per_minute" IS NULL OR "tokens_per_minute" > 0) NOT VALID;
ALTER TABLE public."api_key_auth_code"
  VALIDATE CONSTRAINT "api_key_auth_code_tokens_per_minute_positive_check";

ALTER TABLE public."api_key"
  DROP CONSTRAINT IF EXISTS "api_key_tokens_per_minute_positive_check";
ALTER TABLE public."api_key"
  ADD CONSTRAINT "api_key_tokens_per_minute_positive_check"
  CHECK ("tokens_per_minute" IS NULL OR "tokens_per_minute" > 0) NOT VALID;
ALTER TABLE public."api_key"
  VALIDATE CONSTRAINT "api_key_tokens_per_minute_positive_check";

CREATE TABLE IF NOT EXISTS public."api_key_token_window" (
  "api_key_id" text NOT NULL REFERENCES public."api_key"("id") ON DELETE CASCADE,
  "window_started_at" timestamptz NOT NULL,
  "reserved_tokens" integer NOT NULL DEFAULT 0,
  "settled_tokens" integer NOT NULL DEFAULT 0,
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "api_key_token_window_pk" PRIMARY KEY ("api_key_id", "window_started_at"),
  CONSTRAINT "api_key_token_window_non_negative_check"
    CHECK ("reserved_tokens" >= 0 AND "settled_tokens" >= 0)
);

CREATE TABLE IF NOT EXISTS public."api_key_token_reservation" (
  "id" text PRIMARY KEY,
  "api_key_id" text NOT NULL REFERENCES public."api_key"("id") ON DELETE CASCADE,
  "window_started_at" timestamptz NOT NULL,
  "reserved_tokens" integer NOT NULL,
  "counts_toward_limit" boolean NOT NULL DEFAULT true,
  "actual_tokens" integer,
  "state" text NOT NULL DEFAULT 'reserved',
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "dispatched_at" timestamptz,
  "closed_at" timestamptz,
  CONSTRAINT "api_key_token_reservation_window_fk"
    FOREIGN KEY ("api_key_id", "window_started_at")
    REFERENCES public."api_key_token_window"("api_key_id", "window_started_at")
    ON DELETE CASCADE,
  CONSTRAINT "api_key_token_reservation_values_check"
    CHECK ("reserved_tokens" > 0 AND ("actual_tokens" IS NULL OR "actual_tokens" >= 0)),
  CONSTRAINT "api_key_token_reservation_state_check" CHECK (
    ("state" = 'reserved' AND "actual_tokens" IS NULL AND "closed_at" IS NULL)
    OR ("state" = 'pending_reconciliation' AND "actual_tokens" IS NULL AND "dispatched_at" IS NOT NULL AND "closed_at" IS NULL)
    OR ("state" = 'settled' AND "actual_tokens" IS NOT NULL AND "dispatched_at" IS NOT NULL AND "closed_at" IS NOT NULL)
    OR ("state" = 'released' AND "actual_tokens" = 0 AND "dispatched_at" IS NULL AND "closed_at" IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS "api_key_token_reservation_key_window_idx"
  ON public."api_key_token_reservation" ("api_key_id", "window_started_at");
CREATE INDEX IF NOT EXISTS "api_key_token_reservation_pending_idx"
  ON public."api_key_token_reservation" ("created_at", "id")
  WHERE "state" IN ('reserved', 'pending_reconciliation');
