ALTER TABLE "api_key_auth_code"
ADD COLUMN IF NOT EXISTS "callback_url" text,
ADD COLUMN IF NOT EXISTS "code_challenge" text,
ADD COLUMN IF NOT EXISTS "code_challenge_method" text;
