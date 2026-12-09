ALTER TABLE "usage_event" ADD COLUMN "api_key_id" text;--> statement-breakpoint
ALTER TABLE "usage_event" ADD COLUMN "api_key_name" text;--> statement-breakpoint
ALTER TABLE "usage_event" ADD CONSTRAINT "usage_event_api_key_id_api_key_id_fk" FOREIGN KEY ("api_key_id") REFERENCES "public"."api_key"("id") ON DELETE set null ON UPDATE no action;