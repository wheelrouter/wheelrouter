-- An interrupted stream may have incurred cost without terminal usage. Keep
-- this distinct from a verified zero; do not reinterpret historical rows.
ALTER TABLE "usage_event" DROP CONSTRAINT "usage_event_unknown_cost_scope_check";
ALTER TABLE "usage_event" ADD CONSTRAINT "usage_event_unknown_cost_scope_check"
  CHECK (("cost_micro_usd" IS NOT NULL
    OR ("is_byok" AND "api_type" = 'embeddings')
    OR ("streamed" AND "stream_accounting_state" IN ('pending', 'quarantined'))) IS TRUE);
