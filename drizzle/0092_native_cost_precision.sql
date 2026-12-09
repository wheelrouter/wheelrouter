-- Retain native decimal precision for reconciliation. micro-USD remains the
-- display/admission unit, never the source of a second customer debit.
ALTER TABLE usage_event ADD COLUMN IF NOT EXISTS native_cost_usd numeric(20,10);
ALTER TABLE usage_event ADD CONSTRAINT usage_event_native_cost_check CHECK (
  native_cost_usd IS NULL OR (native_instance_id IS NOT NULL AND native_cost_usd >= 0)
);
