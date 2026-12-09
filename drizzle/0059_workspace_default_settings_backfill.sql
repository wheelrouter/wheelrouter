ALTER TABLE "workspace" ADD COLUMN IF NOT EXISTS "default_text_model" text;
--> statement-breakpoint
ALTER TABLE "workspace" ADD COLUMN IF NOT EXISTS "default_image_model" text;
--> statement-breakpoint
ALTER TABLE "workspace" ADD COLUMN IF NOT EXISTS "default_provider_sort" text;
--> statement-breakpoint
ALTER TABLE "workspace" ADD COLUMN IF NOT EXISTS "is_observability_io_logging_enabled" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "workspace" ADD COLUMN IF NOT EXISTS "is_observability_broadcast_enabled" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "workspace" ADD COLUMN IF NOT EXISTS "is_data_discount_logging_enabled" boolean DEFAULT true NOT NULL;
--> statement-breakpoint
ALTER TABLE "workspace" ADD COLUMN IF NOT EXISTS "io_logging_sampling_rate_ppm" integer DEFAULT 1000000 NOT NULL;
--> statement-breakpoint
ALTER TABLE "workspace" ADD COLUMN IF NOT EXISTS "io_logging_api_key_ids" text;
