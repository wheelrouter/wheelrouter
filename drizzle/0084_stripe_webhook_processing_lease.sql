-- Additive recovery state; legacy receipts remain untouched and receive a
-- bounded grace period from created_at when next delivered to the new handler.
ALTER TABLE "stripe_webhook_event"
  ADD COLUMN "processing_token" text,
  ADD COLUMN "processing_lease_expires_at" timestamp with time zone;
