CREATE TABLE "api_key_audit_event" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"actor_api_key_id" text,
	"target_api_key_id" text,
	"action" text NOT NULL,
	"metadata" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "api_key_audit_event" ADD CONSTRAINT "api_key_audit_event_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "api_key_audit_event" ADD CONSTRAINT "api_key_audit_event_actor_api_key_id_api_key_id_fk" FOREIGN KEY ("actor_api_key_id") REFERENCES "public"."api_key"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "api_key_audit_event" ADD CONSTRAINT "api_key_audit_event_target_api_key_id_api_key_id_fk" FOREIGN KEY ("target_api_key_id") REFERENCES "public"."api_key"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "api_key_audit_event_user_id_idx" ON "api_key_audit_event" USING btree ("user_id");
