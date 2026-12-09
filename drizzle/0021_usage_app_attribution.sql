ALTER TABLE "usage_event" ADD COLUMN "app_url" text;--> statement-breakpoint
ALTER TABLE "usage_event" ADD COLUMN "app_title" text;--> statement-breakpoint
CREATE INDEX "usage_event_app_url_idx" ON "usage_event" USING btree ("app_url");
