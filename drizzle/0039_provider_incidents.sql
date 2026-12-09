CREATE TABLE IF NOT EXISTS "provider_incident" (
  "id" text PRIMARY KEY,
  "provider" text NOT NULL,
  "severity" text NOT NULL,
  "title" text NOT NULL,
  "body" text NOT NULL,
  "source" text DEFAULT 'manual' NOT NULL,
  "started_at" timestamp NOT NULL,
  "resolved_at" timestamp,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "provider_incident_started_idx"
  ON "provider_incident" USING btree ("started_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "provider_incident_provider_started_idx"
  ON "provider_incident" USING btree ("provider", "started_at");
