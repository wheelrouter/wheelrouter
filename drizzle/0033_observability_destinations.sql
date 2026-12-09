CREATE TABLE IF NOT EXISTS "observability_destination" (
  "id" text PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL,
  "workspace_id" text NOT NULL,
  "name" text,
  "type" text NOT NULL,
  "enabled" boolean DEFAULT true NOT NULL,
  "privacy_mode" boolean DEFAULT false NOT NULL,
  "sampling_rate_ppm" integer DEFAULT 1000000 NOT NULL,
  "api_key_hashes" text,
  "filter_rules" text,
  "encrypted_config" text NOT NULL,
  "encryption_iv" text NOT NULL,
  "encryption_tag" text NOT NULL,
  "deleted_at" timestamp,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL,
  CONSTRAINT "observability_destination_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action,
  CONSTRAINT "observability_destination_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "observability_destination_user_id_idx" ON "observability_destination" USING btree ("user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "observability_destination_workspace_id_idx" ON "observability_destination" USING btree ("workspace_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "observability_destination_type_idx" ON "observability_destination" USING btree ("type");
