-- Expand only. Historical attempts and usage events are deliberately not
-- backfilled because their request-time provider-channel identity cannot be
-- reconstructed safely from mutable configuration.
ALTER TABLE public."inference_billing_attempt"
  ADD COLUMN "provider_channel_id" text;
--> statement-breakpoint
ALTER TABLE public."inference_billing_attempt"
  ADD CONSTRAINT "inference_billing_attempt_provider_channel_id_check" CHECK (
    "provider_channel_id" IS NULL OR length(btrim("provider_channel_id")) > 0
  );
--> statement-breakpoint
ALTER TABLE public."usage_event"
  ADD COLUMN "inference_billing_attempt_id" text;
--> statement-breakpoint
ALTER TABLE public."usage_event"
  ADD CONSTRAINT "usage_event_inference_billing_attempt_fk"
  FOREIGN KEY ("inference_billing_attempt_id")
  REFERENCES public."inference_billing_attempt" ("id") ON DELETE RESTRICT;
--> statement-breakpoint
CREATE INDEX "usage_event_inference_billing_attempt_idx"
  ON public."usage_event" ("inference_billing_attempt_id");
