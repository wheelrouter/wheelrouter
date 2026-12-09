ALTER TABLE "user_data_policy"
  ADD COLUMN IF NOT EXISTS "prompt_injection_allowlist" text NOT NULL DEFAULT '';
