CREATE TABLE IF NOT EXISTS sub2api_managed_account (
  id text PRIMARY KEY,
  user_id text NOT NULL,
  environment text NOT NULL CHECK (environment IN ('test', 'live')),
  instance_id text NOT NULL,
  origin text NOT NULL,
  group_id integer NOT NULL CHECK (group_id > 0),
  core_user_id integer CHECK (core_user_id > 0),
  core_email text NOT NULL,
  password_encrypted text NOT NULL,
  created_at timestamp NOT NULL DEFAULT now(),
  UNIQUE (user_id, environment),
  UNIQUE (instance_id, core_user_id),
  UNIQUE (instance_id, core_email)
);
CREATE TABLE IF NOT EXISTS sub2api_managed_key (
  id text PRIMARY KEY,
  account_id text NOT NULL REFERENCES sub2api_managed_account(id),
  api_key_id text NOT NULL,
  core_key_id integer CHECK (core_key_id > 0),
  key_encrypted text NOT NULL,
  created_at timestamp NOT NULL DEFAULT now(),
  UNIQUE (account_id, api_key_id),
  UNIQUE (account_id, core_key_id)
);
-- Financial identity survives deletion of a frontend login/key. No cascade.
