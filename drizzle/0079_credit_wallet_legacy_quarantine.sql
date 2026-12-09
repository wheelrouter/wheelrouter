-- 0077 labelled old ledger entries but did not remove their funds from the
-- spendable wallet. Keep that evidence and quarantine the unproven balance.
-- Locks cover the snapshot and update, including concurrent top-ups/holds.
LOCK TABLE public."credit_wallet", public."credit_ledger" IN ACCESS EXCLUSIVE MODE;
--> statement-breakpoint
ALTER TABLE public."credit_wallet" ADD COLUMN "legacy_balance_micro_usd" bigint NOT NULL DEFAULT 0;
--> statement-breakpoint
-- Financial identity snapshots deliberately have no cascading owner FK.
CREATE TABLE public."credit_wallet_environment_cutover" (
  "wallet_id" text PRIMARY KEY,
  "user_id" text NOT NULL,
  "original_balance_micro_usd" integer NOT NULL,
  "verified_live_net_micro_usd" bigint NOT NULL,
  "spendable_balance_micro_usd" integer NOT NULL,
  "quarantined_balance_micro_usd" bigint NOT NULL,
  "created_at" timestamp NOT NULL DEFAULT now(),
  CONSTRAINT "credit_wallet_environment_cutover_amount_check" CHECK (
    "quarantined_balance_micro_usd" >= 0
    AND "original_balance_micro_usd"::bigint = "spendable_balance_micro_usd"::bigint + "quarantined_balance_micro_usd"
    AND "spendable_balance_micro_usd" <= "verified_live_net_micro_usd"
  )
);
--> statement-breakpoint
DO $$
BEGIN
  -- A later release of an old hold would otherwise turn unknown money live.
  -- Resolve these requests before cutover; do not guess that dispatch was free.
  IF EXISTS (
    SELECT 1 FROM public."credit_ledger" reservation
    WHERE reservation."billing_environment" = 'legacy_unknown'
      AND reservation."type" = 'reservation'
      AND NOT EXISTS (
        SELECT 1 FROM public."credit_ledger" release
        WHERE release."external_id" = reservation."external_id" || '-release'
          AND release."user_id" = reservation."user_id"
          AND release."type" = 'reservation_release'
          AND release."amount_micro_usd"::bigint = -reservation."amount_micro_usd"::bigint
      )
  ) THEN
    RAISE EXCEPTION 'Legacy credit reservations remain unresolved; reconcile them before wallet environment cutover';
  END IF;
END $$;
--> statement-breakpoint
WITH live_net AS (
  SELECT ledger."user_id", sum(ledger."amount_micro_usd"::bigint) AS amount
  FROM public."credit_ledger" ledger
  WHERE ledger."billing_environment" = 'live'
    -- A post-0077 release of a pre-0077 hold is still unproven funding.
    AND NOT (
      ledger."type" = 'reservation_release' AND EXISTS (
        SELECT 1 FROM public."credit_ledger" reservation
        WHERE reservation."billing_environment" = 'legacy_unknown'
          AND reservation."type" = 'reservation'
          AND ledger."external_id" = reservation."external_id" || '-release'
          AND ledger."user_id" = reservation."user_id"
      )
    )
  GROUP BY ledger."user_id"
), snapshots AS (
  INSERT INTO public."credit_wallet_environment_cutover" (
    "wallet_id", "user_id", "original_balance_micro_usd", "verified_live_net_micro_usd",
    "spendable_balance_micro_usd", "quarantined_balance_micro_usd"
  )
  SELECT wallet."id", wallet."user_id", wallet."balance_micro_usd", coalesce(live_net.amount, 0),
    least(wallet."balance_micro_usd"::bigint, coalesce(live_net.amount, 0))::integer,
    wallet."balance_micro_usd"::bigint - least(wallet."balance_micro_usd"::bigint, coalesce(live_net.amount, 0))
  FROM public."credit_wallet" wallet
  LEFT JOIN live_net ON live_net."user_id" = wallet."user_id"
  -- Do not mint funds from ledger drift or forgive a historical negative balance.
  ON CONFLICT ("wallet_id") DO NOTHING
  RETURNING "wallet_id", "spendable_balance_micro_usd", "quarantined_balance_micro_usd"
)
UPDATE public."credit_wallet" wallet
SET "balance_micro_usd" = snapshots."spendable_balance_micro_usd",
    "legacy_balance_micro_usd" = snapshots."quarantined_balance_micro_usd",
    "updated_at" = now()
FROM snapshots WHERE wallet."id" = snapshots."wallet_id";
