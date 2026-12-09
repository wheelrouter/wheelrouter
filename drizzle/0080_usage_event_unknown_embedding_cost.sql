-- Retain usage/identity evidence even when BYOK embedding cost is unknown.
-- Existing zero costs are not reclassified without provider evidence.
ALTER TABLE public."usage_event" ALTER COLUMN "cost_micro_usd" DROP NOT NULL;
--> statement-breakpoint
ALTER TABLE public."usage_event" ADD CONSTRAINT "usage_event_unknown_cost_scope_check"
  CHECK ("cost_micro_usd" IS NOT NULL OR ("is_byok" AND "api_type" = 'embeddings'));
