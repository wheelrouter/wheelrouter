CREATE TABLE IF NOT EXISTS wallet_address (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  address text NOT NULL,
  chain_id integer NOT NULL,
  is_primary boolean NOT NULL DEFAULT false,
  created_at timestamp NOT NULL,
  CONSTRAINT wallet_address_valid CHECK (address ~ '^0x[0-9a-fA-F]{40}$' AND chain_id > 0)
);
CREATE UNIQUE INDEX IF NOT EXISTS wallet_address_identity_idx ON wallet_address (lower(address), chain_id);
CREATE INDEX IF NOT EXISTS wallet_address_user_idx ON wallet_address (user_id);
