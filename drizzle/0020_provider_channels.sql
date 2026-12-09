CREATE TABLE "provider_channel" (
  "id" text PRIMARY KEY NOT NULL,
  "provider" text NOT NULL,
  "name" text NOT NULL,
  "status" text DEFAULT 'enabled' NOT NULL,
  "routing_group" text DEFAULT 'default' NOT NULL,
  "priority" integer DEFAULT 100 NOT NULL,
  "weight" integer DEFAULT 100 NOT NULL,
  "base_url" text,
  "key_reference" text,
  "supported_models" text,
  "regions" text,
  "data_policy" text DEFAULT 'standard' NOT NULL,
  "supports_streaming" boolean DEFAULT false NOT NULL,
  "supports_structured_outputs" boolean DEFAULT false NOT NULL,
  "supports_tools" boolean DEFAULT false NOT NULL,
  "failure_count" integer DEFAULT 0 NOT NULL,
  "last_error_message" text,
  "last_healthy_at" timestamp,
  "disabled_at" timestamp,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "provider_channel_provider_idx" ON "provider_channel" USING btree ("provider");
--> statement-breakpoint
CREATE INDEX "provider_channel_status_idx" ON "provider_channel" USING btree ("status");
--> statement-breakpoint
CREATE INDEX "provider_channel_routing_group_idx" ON "provider_channel" USING btree ("routing_group");
