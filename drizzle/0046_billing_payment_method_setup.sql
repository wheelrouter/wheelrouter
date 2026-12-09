ALTER TABLE "billing_customer" ADD COLUMN IF NOT EXISTS "stripe_default_payment_method_id" text;
--> statement-breakpoint
ALTER TABLE "billing_customer" ADD COLUMN IF NOT EXISTS "payment_method_configured_at" timestamp;
