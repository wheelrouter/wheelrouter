-- Expand only. Historical usage has no recoverable price/authorization snapshot
-- and is deliberately not backfilled. External identities are financial
-- snapshots, without cascades from ordinary usage or account/key retention.
CREATE TABLE public."inference_billing_request" (
  "id" text PRIMARY KEY,
  "generation_id" text NOT NULL,
  "user_id" text NOT NULL,
  "workspace_id" text,
  "api_key_id" text,
  "api_surface" text NOT NULL,
  "authorized_platform_charge_micro_usd" integer NOT NULL,
  "state" text NOT NULL DEFAULT 'open',
  "settled_platform_charge_micro_usd" integer,
  "platform_dispatch_risk" boolean NOT NULL DEFAULT false,
  "created_at" timestamp NOT NULL DEFAULT now(),
  "closed_at" timestamp,
  CONSTRAINT "inference_billing_request_identity_check" CHECK (
    length(btrim("id")) > 0 AND length(btrim("generation_id")) > 0
    AND length(btrim("user_id")) > 0
    AND "api_surface" IN ('chat', 'responses', 'embeddings')
    AND ("workspace_id" IS NULL OR length(btrim("workspace_id")) > 0)
    AND ("api_key_id" IS NULL OR length(btrim("api_key_id")) > 0)
  ),
  CONSTRAINT "inference_billing_request_charge_check" CHECK (
    "authorized_platform_charge_micro_usd" >= 0
    AND ("settled_platform_charge_micro_usd" IS NULL OR (
      "settled_platform_charge_micro_usd" >= 0
      AND "settled_platform_charge_micro_usd" <= "authorized_platform_charge_micro_usd"
    ))
  ),
  CONSTRAINT "inference_billing_request_state_check" CHECK (
    ("state" IN ('open', 'pending_reconciliation')
      AND "settled_platform_charge_micro_usd" IS NULL AND "closed_at" IS NULL)
    OR ("state" = 'settled'
      AND "settled_platform_charge_micro_usd" IS NOT NULL AND "closed_at" IS NOT NULL)
    OR ("state" = 'released'
      AND "settled_platform_charge_micro_usd" = 0 AND "closed_at" IS NOT NULL
      AND "platform_dispatch_risk" = false)
  )
);
--> statement-breakpoint
CREATE UNIQUE INDEX "inference_billing_request_generation_unique"
  ON public."inference_billing_request" ("generation_id");
--> statement-breakpoint
CREATE INDEX "inference_billing_request_user_created_idx"
  ON public."inference_billing_request" ("user_id", "created_at");
--> statement-breakpoint
CREATE INDEX "inference_billing_request_unresolved_created_idx"
  ON public."inference_billing_request" ("created_at", "id")
  WHERE "state" IN ('open', 'pending_reconciliation');
--> statement-breakpoint
CREATE TABLE public."inference_billing_attempt" (
  "id" text PRIMARY KEY,
  "billing_request_id" text NOT NULL,
  "attempt_index" integer NOT NULL,
  "model_id" text NOT NULL,
  "provider" text NOT NULL,
  "upstream_model_id" text,
  "endpoint_ref" text,
  "funding_kind" text NOT NULL,
  "byok_credential_id" text,
  "price_snapshot" jsonb NOT NULL,
  "state" text NOT NULL DEFAULT 'prepared',
  "provider_request_id" text,
  "upstream_cost_micro_usd" integer,
  "upstream_cost_evidence" text NOT NULL DEFAULT 'unknown',
  "created_at" timestamp NOT NULL DEFAULT now(),
  "closed_at" timestamp,
  CONSTRAINT "inference_billing_attempt_request_fk" FOREIGN KEY ("billing_request_id")
    REFERENCES public."inference_billing_request" ("id") ON DELETE RESTRICT,
  CONSTRAINT "inference_billing_attempt_identity_check" CHECK (
    length(btrim("id")) > 0 AND "attempt_index" >= 0
    AND length(btrim("model_id")) > 0 AND length(btrim("provider")) > 0
  ),
  CONSTRAINT "inference_billing_attempt_funding_check" CHECK (
    ("funding_kind" = 'platform' AND "byok_credential_id" IS NULL)
    OR ("funding_kind" = 'byok' AND "byok_credential_id" IS NOT NULL
      AND length(btrim("byok_credential_id")) > 0)
  ),
  CONSTRAINT "inference_billing_attempt_price_snapshot_check" CHECK ((
    jsonb_typeof("price_snapshot") = 'object'
    AND "price_snapshot"->'schemaVersion' = '1'::jsonb
    AND jsonb_typeof("price_snapshot"->'id') = 'string'
    AND length(btrim("price_snapshot"->>'id')) > 0
    AND "price_snapshot"->>'modelId' = "model_id"
    AND "price_snapshot"->>'provider' = "provider"
    AND jsonb_typeof("price_snapshot"->'upstreamPricing') = 'object'
    AND jsonb_typeof("price_snapshot"->'platformChargePricing') = 'object'
  ) IS TRUE),
  CONSTRAINT "inference_billing_attempt_cost_check" CHECK (
    ("upstream_cost_evidence" = 'unknown' AND "upstream_cost_micro_usd" IS NULL)
    OR ("upstream_cost_evidence" IN ('provider_reported', 'price_calculated')
      AND "upstream_cost_micro_usd" IS NOT NULL AND "upstream_cost_micro_usd" >= 0)
  ),
  CONSTRAINT "inference_billing_attempt_state_check" CHECK (
    ("state" IN ('prepared', 'dispatched') AND "closed_at" IS NULL)
    OR ("state" = 'finalized' AND "closed_at" IS NOT NULL
      AND "upstream_cost_micro_usd" IS NOT NULL)
    OR ("state" = 'unknown' AND "closed_at" IS NOT NULL)
    OR ("state" = 'failed' AND "closed_at" IS NOT NULL
      AND "upstream_cost_micro_usd" IS NULL)
  )
);
--> statement-breakpoint
CREATE UNIQUE INDEX "inference_billing_attempt_request_sequence_unique"
  ON public."inference_billing_attempt" ("billing_request_id", "attempt_index");
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public."lock_inference_billing_platform_dispatch_risk"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  request_state text;
BEGIN
  IF NEW."funding_kind" = 'platform'
    AND NEW."state" IN ('dispatched', 'unknown', 'finalized') THEN
    SELECT "state"
      INTO request_state
      FROM public."inference_billing_request"
      WHERE "id" = NEW."billing_request_id"
      FOR UPDATE;

    IF request_state = 'released' THEN
      RAISE EXCEPTION 'cannot dispatch a platform attempt for a released billing request'
        USING ERRCODE = '23514';
    END IF;

    UPDATE public."inference_billing_request"
      SET "platform_dispatch_risk" = true
      WHERE "id" = NEW."billing_request_id";
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "inference_billing_attempt_platform_dispatch_risk_trigger"
BEFORE INSERT OR UPDATE OF "state", "funding_kind", "billing_request_id"
ON public."inference_billing_attempt"
FOR EACH ROW
EXECUTE FUNCTION public."lock_inference_billing_platform_dispatch_risk"();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public."enforce_inference_billing_request_release"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'UPDATE'
    AND OLD."platform_dispatch_risk"
    AND NOT NEW."platform_dispatch_risk" THEN
    RAISE EXCEPTION 'platform dispatch risk is irreversible'
      USING ERRCODE = '23514';
  END IF;

  IF NEW."state" = 'released'
    AND (
      NEW."platform_dispatch_risk"
      OR EXISTS (
        SELECT 1
          FROM public."inference_billing_attempt"
          WHERE "billing_request_id" = NEW."id"
            AND "funding_kind" = 'platform'
            AND "state" IN ('dispatched', 'unknown', 'finalized')
      )
    ) THEN
    RAISE EXCEPTION 'cannot release a billing request with platform dispatch risk'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "inference_billing_request_release_guard_trigger"
BEFORE INSERT OR UPDATE OF "state", "platform_dispatch_risk"
ON public."inference_billing_request"
FOR EACH ROW
EXECUTE FUNCTION public."enforce_inference_billing_request_release"();
