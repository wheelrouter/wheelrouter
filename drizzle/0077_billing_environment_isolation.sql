ALTER TABLE public."billing_customer" ADD COLUMN "stripe_environment" text NOT NULL DEFAULT 'legacy_unknown';
ALTER TABLE public."billing_customer" ADD CONSTRAINT "billing_customer_stripe_environment_check" CHECK ("stripe_environment" IN ('test', 'live', 'legacy_unknown'));
--> statement-breakpoint
ALTER TABLE public."credit_wallet" ADD COLUMN "test_balance_micro_usd" integer NOT NULL DEFAULT 0;
ALTER TABLE public."credit_wallet" ADD COLUMN "test_auto_top_up_cooldown_until" timestamp;
--> statement-breakpoint
ALTER TABLE public."credit_ledger" ADD COLUMN "billing_environment" text;
UPDATE public."credit_ledger" SET "billing_environment" = 'legacy_unknown' WHERE "billing_environment" IS NULL;
ALTER TABLE public."credit_ledger" ALTER COLUMN "billing_environment" SET DEFAULT 'live';
ALTER TABLE public."credit_ledger" ALTER COLUMN "billing_environment" SET NOT NULL;
ALTER TABLE public."credit_ledger" ADD CONSTRAINT "credit_ledger_billing_environment_check" CHECK ("billing_environment" IN ('test', 'live', 'legacy_unknown'));
--> statement-breakpoint
ALTER TABLE public."stripe_webhook_event" ADD COLUMN "stripe_event_id" text;
ALTER TABLE public."stripe_webhook_event" ADD COLUMN "billing_environment" text;
ALTER TABLE public."stripe_webhook_event" ADD COLUMN "livemode" boolean;
UPDATE public."stripe_webhook_event" SET "stripe_event_id" = "id", "billing_environment" = 'legacy_unknown' WHERE "stripe_event_id" IS NULL;
ALTER TABLE public."stripe_webhook_event" ALTER COLUMN "stripe_event_id" SET NOT NULL;
ALTER TABLE public."stripe_webhook_event" ALTER COLUMN "billing_environment" SET NOT NULL;
ALTER TABLE public."stripe_webhook_event" ADD CONSTRAINT "stripe_webhook_event_environment_check" CHECK ("billing_environment" IN ('test', 'live', 'legacy_unknown'));
ALTER TABLE public."stripe_webhook_event" ADD CONSTRAINT "stripe_webhook_event_mode_check" CHECK (("billing_environment" = 'legacy_unknown' AND "livemode" IS NULL) OR ("billing_environment" IN ('test', 'live') AND "livemode" = ("billing_environment" = 'live')));
CREATE UNIQUE INDEX "stripe_webhook_event_environment_event_unique" ON public."stripe_webhook_event" ("billing_environment", "stripe_event_id");
