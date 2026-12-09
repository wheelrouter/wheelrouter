CREATE TABLE "provider_credential" (
  "id" text PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL,
  "provider" text NOT NULL,
  "name" text NOT NULL,
  "key_prefix" text NOT NULL,
  "key_last4" text NOT NULL,
  "encrypted_key" text NOT NULL,
  "encryption_iv" text NOT NULL,
  "encryption_tag" text NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "last_used_at" timestamp,
  "revoked_at" timestamp
);
--> statement-breakpoint
ALTER TABLE "provider_credential" ADD CONSTRAINT "provider_credential_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "provider_credential_user_id_idx" ON "provider_credential" USING btree ("user_id");
