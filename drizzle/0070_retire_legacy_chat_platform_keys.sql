UPDATE public."api_key"
SET "revoked_at" = NOW()
WHERE "name" = '__chat_platform__'
  AND "revoked_at" IS NULL;
