ALTER TABLE "credit_wallet" ADD COLUMN "low_balance_alert_micro_usd" integer DEFAULT 1000000 NOT NULL;
--> statement-breakpoint
ALTER TABLE "credit_wallet" ADD COLUMN "auto_top_up_enabled" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "credit_wallet" ADD COLUMN "auto_top_up_amount_micro_usd" integer DEFAULT 10000000 NOT NULL;
