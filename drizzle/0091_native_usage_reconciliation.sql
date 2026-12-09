-- Additive native attribution; no historical wallet or usage migration.
ALTER TABLE usage_event ADD COLUMN IF NOT EXISTS native_instance_id text;
ALTER TABLE usage_event ADD COLUMN IF NOT EXISTS native_environment text;
ALTER TABLE usage_event ADD COLUMN IF NOT EXISTS native_origin text;
ALTER TABLE usage_event ADD COLUMN IF NOT EXISTS native_user_id integer;
ALTER TABLE usage_event ADD COLUMN IF NOT EXISTS native_key_id integer;
ALTER TABLE usage_event ADD COLUMN IF NOT EXISTS native_request_id text;
ALTER TABLE usage_event ADD COLUMN IF NOT EXISTS native_receipt_id bigint;
ALTER TABLE usage_event ADD COLUMN IF NOT EXISTS native_checked_at timestamptz;
CREATE UNIQUE INDEX IF NOT EXISTS usage_event_native_request_unique ON usage_event(native_instance_id,native_environment,native_request_id);
CREATE UNIQUE INDEX IF NOT EXISTS usage_event_native_receipt_unique ON usage_event(native_instance_id,native_environment,native_receipt_id);
ALTER TABLE usage_event ADD CONSTRAINT usage_event_native_target_check CHECK (((native_instance_id IS NULL AND native_environment IS NULL AND native_origin IS NULL AND native_user_id IS NULL AND native_key_id IS NULL AND native_request_id IS NULL AND native_receipt_id IS NULL) OR (native_instance_id IS NOT NULL AND native_environment IN ('test','live') AND native_origin IS NOT NULL AND native_user_id > 0 AND native_key_id > 0 AND native_request_id IS NOT NULL)) IS TRUE);
ALTER TABLE usage_event DROP CONSTRAINT usage_event_unknown_cost_scope_check;
ALTER TABLE usage_event ADD CONSTRAINT usage_event_unknown_cost_scope_check CHECK ((
  cost_micro_usd IS NOT NULL
  OR (is_byok AND api_type = 'embeddings')
  OR (streamed AND stream_accounting_state IN ('pending','quarantined'))
  OR (api_type = 'completions' AND error_message IN ('response_usage_unavailable','response_provider_failure'))
  OR (native_instance_id IS NOT NULL AND stream_accounting_state = 'pending' AND error_message = 'native_receipt_pending')
) IS TRUE);
