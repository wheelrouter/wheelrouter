ALTER TABLE "usage_event" ADD COLUMN "app_categories" text;--> statement-breakpoint
CREATE INDEX "usage_event_app_categories_idx" ON "usage_event" USING btree ("app_categories");
