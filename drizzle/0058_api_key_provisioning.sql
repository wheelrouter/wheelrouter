ALTER TABLE "api_key" ADD COLUMN IF NOT EXISTS "is_provisioning_key" boolean DEFAULT false NOT NULL;
