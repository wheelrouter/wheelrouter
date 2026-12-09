-- Expand-only aggregate guardrail audit evidence. These counts intentionally
-- exclude rule identities, labels, patterns, payloads, model text, raw matches,
-- and errors.
ALTER TABLE public."usage_event"
  ADD COLUMN "guardrail_flag_count" integer DEFAULT 0 NOT NULL,
  ADD COLUMN "guardrail_redaction_count" integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE public."usage_event"
  ADD CONSTRAINT "usage_event_guardrail_flag_count_check"
  CHECK ("guardrail_flag_count" >= 0);
--> statement-breakpoint
ALTER TABLE public."usage_event"
  ADD CONSTRAINT "usage_event_guardrail_redaction_count_check"
  CHECK ("guardrail_redaction_count" >= 0);
