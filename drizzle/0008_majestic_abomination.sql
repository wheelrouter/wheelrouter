ALTER TABLE "credit_ledger" ADD COLUMN "external_id" text;--> statement-breakpoint
ALTER TABLE "credit_ledger" ADD CONSTRAINT "credit_ledger_external_id_unique" UNIQUE("external_id");