CREATE TABLE IF NOT EXISTS gateway_file (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  api_key_id text NOT NULL,
  workspace_id text,
  source text NOT NULL,
  filename text NOT NULL,
  mime_type text NOT NULL,
  size_bytes integer NOT NULL,
  bytes bytea NOT NULL,
  created_at timestamp(3) NOT NULL DEFAULT now(),
  CONSTRAINT gateway_file_source_check CHECK (source = 'user_upload'),
  CONSTRAINT gateway_file_size_check CHECK (
    size_bytes BETWEEN 0 AND 104857600 AND octet_length(bytes) = size_bytes
  )
);
CREATE INDEX IF NOT EXISTS gateway_file_owner_created_idx
  ON gateway_file(user_id, api_key_id, workspace_id, created_at, id);
