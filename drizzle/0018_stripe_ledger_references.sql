ALTER TABLE "credit_ledger" ADD COLUMN "stripe_checkout_session_id" text;
--> statement-breakpoint
ALTER TABLE "credit_ledger" ADD COLUMN "stripe_payment_intent_id" text;
--> statement-breakpoint
ALTER TABLE "credit_ledger" ADD COLUMN "stripe_invoice_id" text;
--> statement-breakpoint
ALTER TABLE "credit_ledger" ADD COLUMN "stripe_receipt_url" text;
