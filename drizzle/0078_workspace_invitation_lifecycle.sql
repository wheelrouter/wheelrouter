ALTER TABLE "workspace_invite" ADD COLUMN IF NOT EXISTS "rejected_at" timestamp;
ALTER TABLE "workspace_invite" ADD COLUMN IF NOT EXISTS "rejected_by_user_id" text;
ALTER TABLE "workspace_invite" ADD COLUMN IF NOT EXISTS "revoked_at" timestamp;
ALTER TABLE "workspace_invite" ADD COLUMN IF NOT EXISTS "revoked_by_user_id" text;
ALTER TABLE "workspace_invite" ADD COLUMN IF NOT EXISTS "expired_at" timestamp;
ALTER TABLE "workspace_invite" ADD COLUMN IF NOT EXISTS "expires_at" timestamp;
ALTER TABLE "workspace_invite" ADD COLUMN IF NOT EXISTS "updated_at" timestamp NOT NULL DEFAULT now();
ALTER TABLE "workspace_invite" ADD COLUMN IF NOT EXISTS "token_hash" text;
ALTER TABLE "workspace_invite" ADD COLUMN IF NOT EXISTS "active_delivery_version" integer NOT NULL DEFAULT 0;
ALTER TABLE "workspace_invite" ADD COLUMN IF NOT EXISTS "next_delivery_version" integer NOT NULL DEFAULT 0;

UPDATE "workspace_invite"
SET "token_hash" = encode(sha256(convert_to("token", 'UTF8')), 'hex'),
    "active_delivery_version" = 1,
    "next_delivery_version" = 1
WHERE "token_hash" IS NULL;

DROP INDEX IF EXISTS "workspace_invite_token_unique";
ALTER TABLE "workspace_invite" DROP COLUMN IF EXISTS "token";
CREATE UNIQUE INDEX IF NOT EXISTS "workspace_invite_token_hash_unique"
  ON "workspace_invite" ("token_hash");

CREATE TABLE IF NOT EXISTS "workspace_invite_outbox" (
  "id" text PRIMARY KEY,
  "invite_id" text NOT NULL REFERENCES "workspace_invite"("id") ON DELETE CASCADE,
  "delivery_version" integer NOT NULL,
  "invited_by" text NOT NULL,
  "role" text NOT NULL,
  "expires_at" timestamp NOT NULL,
  "token_hash" text NOT NULL,
  "encrypted_token" text NOT NULL,
  "encryption_key_version" integer NOT NULL DEFAULT 1,
  "encryption_iv" text NOT NULL,
  "encryption_tag" text NOT NULL,
  "status" text NOT NULL DEFAULT 'pending',
  "attempt_count" integer NOT NULL DEFAULT 0,
  "lease_expires_at" timestamp,
  "lease_owner" text,
  "lease_token" text,
  "last_error_at" timestamp,
  "sent_at" timestamp,
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now(),
  CONSTRAINT "workspace_invite_outbox_status_check" CHECK ("status" IN ('pending', 'sending', 'failed', 'sent', 'superseded')),
  CONSTRAINT "workspace_invite_outbox_version_check" CHECK ("delivery_version" > 0),
  CONSTRAINT "workspace_invite_outbox_encryption_key_version_check" CHECK ("encryption_key_version" > 0),
  CONSTRAINT "workspace_invite_outbox_lease_check" CHECK (
    ("lease_owner" IS NULL AND "lease_token" IS NULL AND "lease_expires_at" IS NULL)
    OR ("status" = 'sending' AND "lease_owner" IS NOT NULL AND "lease_token" IS NOT NULL AND "lease_expires_at" IS NOT NULL)
  )
);
CREATE UNIQUE INDEX IF NOT EXISTS "workspace_invite_outbox_version_unique"
  ON "workspace_invite_outbox" ("invite_id", "delivery_version");
CREATE INDEX IF NOT EXISTS "workspace_invite_outbox_pending_idx"
  ON "workspace_invite_outbox" ("status", "created_at");

UPDATE "workspace_invite"
SET "expires_at" = "created_at" + interval '7 days'
WHERE "expires_at" IS NULL;

ALTER TABLE "workspace_invite" ALTER COLUMN "expires_at" SET NOT NULL;

CREATE TABLE IF NOT EXISTS "workspace_invite_audit_event" (
  "id" text PRIMARY KEY,
  "workspace_id" text NOT NULL REFERENCES "workspace"("id") ON DELETE CASCADE,
  "invite_id" text NOT NULL,
  "actor_user_id" text,
  "action" text NOT NULL,
  "created_at" timestamp NOT NULL DEFAULT now(),
  CONSTRAINT "workspace_invite_audit_action_check" CHECK (
    "action" IN ('created', 'resent', 'accepted', 'rejected', 'revoked', 'expired')
  )
);

CREATE INDEX IF NOT EXISTS "workspace_invite_audit_workspace_id_idx"
  ON "workspace_invite_audit_event" ("workspace_id");
CREATE INDEX IF NOT EXISTS "workspace_invite_audit_invite_id_idx"
  ON "workspace_invite_audit_event" ("invite_id");

ALTER TABLE "workspace_invite"
  DROP CONSTRAINT IF EXISTS "workspace_invite_terminal_state_check";
ALTER TABLE "workspace_invite"
  ADD CONSTRAINT "workspace_invite_terminal_state_check" CHECK (
    num_nonnulls("accepted_at", "rejected_at", "revoked_at", "expired_at") <= 1
  );
