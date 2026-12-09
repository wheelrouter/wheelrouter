ALTER TABLE api_key_token_reservation ADD COLUMN admission_id text;
ALTER TABLE api_key_token_reservation ADD COLUMN generation_id text;
ALTER TABLE api_key_token_reservation ADD COLUMN workspace_id text;
ALTER TABLE api_key_token_reservation ADD COLUMN estimated_cost_micro_usd bigint;
ALTER TABLE api_key_token_reservation ADD COLUMN is_byok boolean NOT NULL DEFAULT false;
ALTER TABLE api_key_token_reservation ADD CONSTRAINT admission_estimated_cost_nonnegative CHECK (estimated_cost_micro_usd IS NULL OR estimated_cost_micro_usd >= 0);
CREATE INDEX inference_admission_key_created_idx ON api_key_token_reservation (api_key_id, created_at);
CREATE INDEX inference_admission_workspace_created_idx ON api_key_token_reservation (workspace_id, created_at);
CREATE INDEX inference_admission_generation_idx ON api_key_token_reservation (generation_id);
