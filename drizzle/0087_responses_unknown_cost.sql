-- A native Responses request can finish without reliable usage even when it
-- is not streamed. Preserve unknown cost with an explicit evidence marker.
-- Existing rows and financial ledger history are unchanged.
ALTER TABLE usage_event DROP CONSTRAINT usage_event_unknown_cost_scope_check;
ALTER TABLE usage_event ADD CONSTRAINT usage_event_unknown_cost_scope_check
  CHECK ((cost_micro_usd IS NOT NULL
    OR (is_byok AND api_type = 'embeddings')
    OR (streamed AND stream_accounting_state IN ('pending', 'quarantined'))
    OR (api_type = 'completions' AND error_message IN
      ('response_usage_unavailable', 'response_provider_failure'))) IS TRUE);
