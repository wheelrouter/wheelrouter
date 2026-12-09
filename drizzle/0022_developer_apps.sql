CREATE TABLE "developer_app" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"app_url" text NOT NULL,
	"app_title" text,
	"description" text,
	"verification_token" text NOT NULL,
	"verification_status" text DEFAULT 'pending' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "developer_app" ADD CONSTRAINT "developer_app_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "usage_event" ADD COLUMN "app_id" text;
--> statement-breakpoint
ALTER TABLE "usage_event" ADD CONSTRAINT "usage_event_app_id_developer_app_id_fk" FOREIGN KEY ("app_id") REFERENCES "public"."developer_app"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "developer_app_user_id_idx" ON "developer_app" USING btree ("user_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "developer_app_user_url_unique" ON "developer_app" USING btree ("user_id","app_url");
--> statement-breakpoint
CREATE INDEX "usage_event_app_id_idx" ON "usage_event" USING btree ("app_id");
