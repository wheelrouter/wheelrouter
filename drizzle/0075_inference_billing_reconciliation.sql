-- Expand-only durable lease and retry metadata for billing reconciliation.
-- Existing unresolved requests become immediately eligible, while terminal
-- requests retain inert metadata for auditability.
ALTER TABLE public."inference_billing_request"
  ADD COLUMN "reconciliation_lease_owner" text,
  ADD COLUMN "reconciliation_lease_expires_at" timestamp,
  ADD COLUMN "reconciliation_attempt_count" integer NOT NULL DEFAULT 0,
  ADD COLUMN "reconciliation_max_attempts" integer NOT NULL DEFAULT 12,
  ADD COLUMN "reconciliation_status" text NOT NULL DEFAULT 'active',
  ADD COLUMN "reconciliation_fencing_token" text,
  ADD COLUMN "reconciliation_next_attempt_at" timestamp NOT NULL DEFAULT now(),
  ADD COLUMN "reconciliation_last_error" text;
--> statement-breakpoint
ALTER TABLE public."inference_billing_request"
  ADD CONSTRAINT "inference_billing_request_reconciliation_check" CHECK (
    "reconciliation_attempt_count" >= 0
    AND "reconciliation_max_attempts" > 0
    AND "reconciliation_status" IN ('active', 'manual_review', 'complete')
    AND (
      ("reconciliation_lease_owner" IS NULL
        AND "reconciliation_lease_expires_at" IS NULL
        AND "reconciliation_fencing_token" IS NULL)
      OR (length(btrim("reconciliation_lease_owner")) > 0
        AND "reconciliation_lease_expires_at" IS NOT NULL
        AND length(btrim("reconciliation_fencing_token")) > 0)
    )
  );
--> statement-breakpoint
CREATE INDEX "inference_billing_request_reconciliation_due_idx"
  ON public."inference_billing_request"
  ("reconciliation_next_attempt_at", "created_at", "id")
  WHERE "state" IN ('open', 'pending_reconciliation')
    AND "reconciliation_status" = 'active';
