ALTER TABLE "developer_app" ADD COLUMN "categories" text;--> statement-breakpoint
ALTER TABLE "developer_app" ADD COLUMN "is_public" boolean DEFAULT true NOT NULL;
