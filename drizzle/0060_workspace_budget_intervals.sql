ALTER TABLE "workspace" ADD COLUMN IF NOT EXISTS "daily_budget_micro_usd" integer;
ALTER TABLE "workspace" ADD COLUMN IF NOT EXISTS "weekly_budget_micro_usd" integer;
ALTER TABLE "workspace" ADD COLUMN IF NOT EXISTS "lifetime_budget_micro_usd" integer;
