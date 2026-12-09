CREATE TABLE IF NOT EXISTS "workspace" (
  "id" text PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL,
  "name" text NOT NULL,
  "slug" text NOT NULL,
  "description" text,
  "default_text_model" text,
  "default_image_model" text,
  "default_provider_sort" text,
  "is_observability_io_logging_enabled" boolean DEFAULT false NOT NULL,
  "is_observability_broadcast_enabled" boolean DEFAULT false NOT NULL,
  "is_data_discount_logging_enabled" boolean DEFAULT true NOT NULL,
  "io_logging_sampling_rate_ppm" integer DEFAULT 1000000 NOT NULL,
  "io_logging_api_key_ids" text,
  "created_by" text NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp,
  CONSTRAINT "workspace_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "workspace_user_id_idx" ON "workspace" USING btree ("user_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "workspace_user_slug_unique" ON "workspace" USING btree ("user_id","slug");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "workspace_member" (
  "id" text PRIMARY KEY NOT NULL,
  "workspace_id" text NOT NULL,
  "user_id" text NOT NULL,
  "role" text DEFAULT 'member' NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL,
  CONSTRAINT "workspace_member_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "workspace_member_workspace_id_idx" ON "workspace_member" USING btree ("workspace_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "workspace_member_unique" ON "workspace_member" USING btree ("workspace_id","user_id");
