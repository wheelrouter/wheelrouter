CREATE TABLE "api_key_auth_code" (
	"id" text PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"allowed_models" text,
	"requests_per_minute" integer,
	"monthly_budget_micro_usd" integer,
	"budget_reset_interval" text,
	"include_byok_usage_in_limits" boolean DEFAULT true NOT NULL,
	"expires_at" timestamp NOT NULL,
	"used_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "api_key_auth_code_code_unique" UNIQUE("code")
);
--> statement-breakpoint
ALTER TABLE "api_key_auth_code" ADD CONSTRAINT "api_key_auth_code_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "api_key_auth_code_user_id_idx" ON "api_key_auth_code" USING btree ("user_id");
--> statement-breakpoint
CREATE INDEX "api_key_auth_code_code_idx" ON "api_key_auth_code" USING btree ("code");
