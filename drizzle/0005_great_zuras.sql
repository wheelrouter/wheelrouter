ALTER TABLE "usage_event" ADD COLUMN "latency_ms" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "usage_event" ADD COLUMN "provider_request_id" text;--> statement-breakpoint
ALTER TABLE "usage_event" ADD COLUMN "error_message" text;