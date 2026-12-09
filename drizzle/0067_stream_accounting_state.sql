ALTER TABLE public."usage_event"
  ADD COLUMN IF NOT EXISTS "stream_accounting_state" text;
--> statement-breakpoint
ALTER TABLE public."usage_event"
  ADD COLUMN IF NOT EXISTS "stream_accounting_closed_at" timestamp;
--> statement-breakpoint
UPDATE public."usage_event"
  SET "stream_accounting_state" = 'pending'
  WHERE "streamed" = true
    AND "error_message" = 'stream_accounting_pending'
    AND "stream_accounting_state" IS NULL;
--> statement-breakpoint
UPDATE public."usage_event"
  SET "stream_accounting_state" = 'finalized'
  WHERE "streamed" = true
    AND "stream_accounting_state" IS NULL
    AND "error_message" IS DISTINCT FROM 'stream_accounting_pending';
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'usage_event_stream_accounting_state_check'
      AND conrelid = 'public."usage_event"'::regclass
  ) THEN
    ALTER TABLE public."usage_event"
      ADD CONSTRAINT "usage_event_stream_accounting_state_check"
      CHECK (
        "stream_accounting_state" IS NULL
        OR "stream_accounting_state" IN ('pending', 'finalized', 'quarantined')
      );
  END IF;
END
$$;
--> statement-breakpoint
CREATE INDEX CONCURRENTLY "usage_event_stream_accounting_pending_idx"
  ON public."usage_event" ("created_at", "id")
  WHERE "stream_accounting_state" = 'pending';
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_class AS index_class
    JOIN pg_index AS index_meta ON index_meta.indexrelid = index_class.oid
    JOIN pg_namespace AS index_namespace ON index_namespace.oid = index_class.relnamespace
    WHERE index_class.relname = 'usage_event_stream_accounting_pending_idx'
      AND index_namespace.nspname = 'public'
      AND index_meta.indrelid = 'public."usage_event"'::regclass
      AND index_meta.indisvalid
      AND pg_get_indexdef(index_class.oid) LIKE '%(created_at, id)%'
      AND pg_get_indexdef(index_class.oid) LIKE '%stream_accounting_state = ''pending''::text%'
  ) THEN
    RAISE EXCEPTION 'usage_event_stream_accounting_pending_idx exists with an invalid definition.';
  END IF;
END
$$;
