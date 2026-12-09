-- Account deletion is not a financial retention policy. Refuse hard deletion
-- until an explicit archival/anonymization workflow has handled these records.
ALTER TABLE "billing_customer" DROP CONSTRAINT "billing_customer_user_id_user_id_fk";
ALTER TABLE "billing_customer" ADD CONSTRAINT "billing_customer_user_id_user_id_fk"
  FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE RESTRICT;
ALTER TABLE "credit_wallet" DROP CONSTRAINT "credit_wallet_user_id_user_id_fk";
ALTER TABLE "credit_wallet" ADD CONSTRAINT "credit_wallet_user_id_user_id_fk"
  FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE RESTRICT;
ALTER TABLE "credit_ledger" DROP CONSTRAINT "credit_ledger_user_id_user_id_fk";
ALTER TABLE "credit_ledger" ADD CONSTRAINT "credit_ledger_user_id_user_id_fk"
  FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE RESTRICT;

-- Keep the original generation identity after ordinary usage retention.
-- The existing unique debit index must continue preventing a second charge
-- even after usage is removed. Historical NULL references cannot be inferred.
ALTER TABLE "credit_ledger" DROP CONSTRAINT "credit_ledger_usage_event_id_usage_event_id_fk";
