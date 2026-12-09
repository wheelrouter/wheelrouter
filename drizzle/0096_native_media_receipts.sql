-- Preserve exact native media billing evidence without creating a second
-- WheelRouter debit. These nullable columns do not rewrite historical usage.
ALTER TABLE usage_event ADD COLUMN IF NOT EXISTS native_billing_mode text;
ALTER TABLE usage_event ADD COLUMN IF NOT EXISTS native_media_type text;
ALTER TABLE usage_event ADD COLUMN IF NOT EXISTS native_image_count integer;
ALTER TABLE usage_event ADD COLUMN IF NOT EXISTS native_image_size text;
ALTER TABLE usage_event ADD COLUMN IF NOT EXISTS native_image_input_size text;
ALTER TABLE usage_event ADD COLUMN IF NOT EXISTS native_image_output_size text;
ALTER TABLE usage_event ADD COLUMN IF NOT EXISTS native_image_size_breakdown jsonb;

ALTER TABLE usage_event ADD CONSTRAINT usage_event_native_media_check CHECK ((
  (native_billing_mode IS NULL OR native_billing_mode IN ('token','per_request','image','video'))
  AND (native_image_count IS NULL OR native_image_count >= 0)
  AND ((native_billing_mode IS NULL AND native_media_type IS NULL AND native_image_count IS NULL
    AND native_image_size IS NULL AND native_image_input_size IS NULL
    AND native_image_output_size IS NULL AND native_image_size_breakdown IS NULL)
    OR native_instance_id IS NOT NULL)
) IS TRUE);
