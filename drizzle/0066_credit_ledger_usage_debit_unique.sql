DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public."credit_ledger"
    WHERE "type" = 'debit'
      AND "usage_event_id" IS NOT NULL
    GROUP BY "usage_event_id"
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'Cannot enforce one debit per usage event: duplicate debit settlements exist.'
      USING ERRCODE = '23505';
  END IF;
END
$$;
--> statement-breakpoint
CREATE UNIQUE INDEX CONCURRENTLY "credit_ledger_one_usage_debit"
  ON public."credit_ledger" ("usage_event_id")
  WHERE "type" = 'debit' AND "usage_event_id" IS NOT NULL;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_class AS index_class
    JOIN pg_index AS index_meta ON index_meta.indexrelid = index_class.oid
    WHERE index_class.relname = 'credit_ledger_one_usage_debit'
      AND index_meta.indisunique
      AND index_meta.indisvalid
      AND pg_get_indexdef(index_class.oid) LIKE '%(usage_event_id)%'
      AND pg_get_indexdef(index_class.oid) LIKE '%(type = ''debit''::text)%'
      AND pg_get_indexdef(index_class.oid) LIKE '%(usage_event_id IS NOT NULL)%'
  ) THEN
    RAISE EXCEPTION 'credit_ledger_one_usage_debit exists with an invalid definition.';
  END IF;
END
$$;
