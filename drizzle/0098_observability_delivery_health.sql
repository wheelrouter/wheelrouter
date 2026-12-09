-- Persist only a destination's latest delivery health summary. Detailed
-- request URLs, headers, and content remain outside this table.

ALTER TABLE "observability_destination"
  ADD COLUMN IF NOT EXISTS "last_delivery_status" text;
ALTER TABLE "observability_destination"
  ADD COLUMN IF NOT EXISTS "last_delivery_at" timestamp;
ALTER TABLE "observability_destination"
  ADD COLUMN IF NOT EXISTS "last_delivery_error_code" text;
