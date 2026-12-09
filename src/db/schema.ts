import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  customType,
  foreignKey,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { UsagePriceVersion } from "#/lib/inference-billing/usage-billing-terms";

const fileBytes = customType<{ data: Uint8Array; driverData: Buffer }>({
  dataType: () => "bytea",
  toDriver: value => Buffer.from(value),
  fromDriver: value => new Uint8Array(value),
});

// Standalone native-cost accounting. No user/key/window cascade may erase the
// lifetime spend history. This foundation does not activate a dispatch limit.
export const managedSpendScope = pgTable('managed_spend_scope', {
  scopeId: text('scope_id').primaryKey(),
  instanceId: text('instance_id').notNull(),
  environment: text('environment').$type<'test' | 'live'>().notNull(),
  origin: text('origin').notNull(),
  groupId: bigint('group_id', { mode: 'number' }).notNull(),
  capUsd: numeric('cap_usd', { precision: 30, scale: 10 }).notNull(),
  heldUsd: numeric('held_usd', { precision: 30, scale: 10 }).notNull().default('0'),
  spentUsd: numeric('spent_usd', { precision: 30, scale: 10 }).notNull().default('0'),
  status: text('status').$type<'active' | 'halted'>().notNull().default('active'),
  haltReason: text('halt_reason'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, table => [
  uniqueIndex('managed_spend_scope_target_unique').on(table.instanceId, table.environment, table.origin, table.groupId),
  check('managed_spend_scope_target_check', sql`${table.environment} IN ('test', 'live') AND ${table.groupId} > 0`),
  check('managed_spend_scope_amounts_check', sql`${table.capUsd} > 0 AND ${table.heldUsd} >= 0 AND ${table.spentUsd} >= 0 AND ${table.capUsd} <> 'NaN'::numeric AND ${table.heldUsd} <> 'NaN'::numeric AND ${table.spentUsd} <> 'NaN'::numeric`),
  check('managed_spend_scope_status_check', sql`(${table.status} = 'active' AND ${table.haltReason} IS NULL AND ${table.spentUsd} + ${table.heldUsd} <= ${table.capUsd}) OR (${table.status} = 'halted' AND ${table.haltReason} IS NOT NULL)`),
])

export const managedSpendReservation = pgTable('managed_spend_reservation', {
  scopeId: text('scope_id').notNull().references(() => managedSpendScope.scopeId, { onDelete: 'restrict' }),
  requestId: text('request_id').notNull(),
  generationId: text('generation_id').notNull(),
  apiKeyId: text('api_key_id').notNull(),
  userId: text('user_id').notNull(),
  nativeUserId: bigint('native_user_id', { mode: 'number' }).notNull(),
  nativeKeyId: bigint('native_key_id', { mode: 'number' }).notNull(),
  modelId: text('model_id').notNull(),
  priceEvidenceRef: text('price_evidence_ref').notNull(),
  priceEvidenceSha256: text('price_evidence_sha256').notNull(),
  upperBoundUsd: numeric('upper_bound_usd', { precision: 30, scale: 10 }).notNull(),
  actualCostUsd: numeric('actual_cost_usd', { precision: 30, scale: 10 }),
  nativeRequestId: text('native_request_id'),
  nativeReceiptId: bigint('native_receipt_id', { mode: 'number' }),
  state: text('state').$type<'reserved' | 'dispatched' | 'pending' | 'released' | 'settled'>().notNull().default('reserved'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  dispatchedAt: timestamp('dispatched_at', { withTimezone: true }),
  closedAt: timestamp('closed_at', { withTimezone: true }),
}, table => [
  primaryKey({ columns: [table.scopeId, table.requestId] }),
  uniqueIndex('managed_spend_receipt_unique').on(table.scopeId, table.nativeReceiptId),
  index('managed_spend_reservation_state_idx').on(table.scopeId, table.state),
  check('managed_spend_reservation_identity_check', sql`${table.nativeUserId} > 0 AND ${table.nativeKeyId} > 0 AND (${table.nativeReceiptId} IS NULL OR ${table.nativeReceiptId} > 0) AND ${table.priceEvidenceSha256} ~ '^[a-f0-9]{64}$'`),
  check('managed_spend_reservation_amounts_check', sql`${table.upperBoundUsd} > 0 AND ${table.upperBoundUsd} <> 'NaN'::numeric AND (${table.actualCostUsd} IS NULL OR (${table.actualCostUsd} >= 0 AND ${table.actualCostUsd} <> 'NaN'::numeric))`),
  check('managed_spend_reservation_state_check', sql`
    (${table.state} = 'reserved' AND ${table.dispatchedAt} IS NULL AND ${table.closedAt} IS NULL AND ${table.actualCostUsd} IS NULL AND ${table.nativeReceiptId} IS NULL AND ${table.nativeRequestId} IS NULL)
    OR (${table.state} IN ('dispatched', 'pending') AND ${table.dispatchedAt} IS NOT NULL AND ${table.closedAt} IS NULL AND ${table.actualCostUsd} IS NULL AND ${table.nativeReceiptId} IS NULL)
    OR (${table.state} = 'released' AND ${table.dispatchedAt} IS NULL AND ${table.closedAt} IS NOT NULL AND ${table.actualCostUsd} IS NULL AND ${table.nativeReceiptId} IS NULL AND ${table.nativeRequestId} IS NULL)
    OR (${table.state} = 'settled' AND ${table.dispatchedAt} IS NOT NULL AND ${table.closedAt} IS NOT NULL AND ${table.actualCostUsd} IS NOT NULL AND ${table.nativeReceiptId} IS NOT NULL AND ${table.nativeRequestId} IS NOT NULL)`),
])

// Supplier attempts have their own lifetime budget and no native/customer
// identity or cascading user/key relationship. No settlement is implied.
export const supplierAttemptScope = pgTable('supplier_attempt_scope', {
  scopeId: text('scope_id').primaryKey(),
  deploymentId: text('deployment_id').notNull(),
  environment: text('environment').$type<'test' | 'live'>().notNull(),
  capMicroUsd: bigint('cap_micro_usd', { mode: 'bigint' }).notNull(),
  reservedMicroUsd: bigint('reserved_micro_usd', { mode: 'bigint' }).notNull().default(0n),
  policyEvidenceRef: text('policy_evidence_ref').notNull(),
  policyEvidenceSha256: text('policy_evidence_sha256').notNull(),
  manifestSha256: text('manifest_sha256').notNull(),
  status: text('status').$type<'active' | 'halted'>().notNull().default('active'),
  protocolVersion: integer('protocol_version').notNull().default(1),
  intentRequired: boolean('intent_required').notNull().default(false),
  haltReason: text('halt_reason'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, table => [
  uniqueIndex('supplier_attempt_scope_deployment_unique').on(table.deploymentId, table.environment),
  check('supplier_attempt_scope_protocol_check', sql`(${table.protocolVersion}=1 AND ${table.intentRequired}=false) OR (${table.protocolVersion}=2 AND ${table.intentRequired}=true)`),
  check('supplier_attempt_scope_identity_check', sql`length(${table.scopeId}) BETWEEN 1 AND 256 AND length(${table.deploymentId}) BETWEEN 1 AND 256 AND ${table.environment} IN ('test','live')`),
  check('supplier_attempt_scope_amount_check', sql`${table.capMicroUsd} > 0 AND ${table.reservedMicroUsd} >= 0 AND ${table.reservedMicroUsd} <= ${table.capMicroUsd}`),
  check('supplier_attempt_scope_evidence_check', sql`length(${table.policyEvidenceRef}) BETWEEN 1 AND 256 AND ${table.policyEvidenceSha256} ~ '^[a-f0-9]{64}$' AND ${table.manifestSha256} ~ '^[a-f0-9]{64}$'`),
  check('supplier_attempt_scope_status_check', sql`(${table.status}='active' AND ${table.haltReason} IS NULL) OR (${table.status}='halted' AND ${table.haltReason} IS NOT NULL)`),
])

// Immutable snapshots survive user/key deletion. SQL migration 0107 also owns
// protocol/claim/seal triggers: generated table DDL alone is not this fence.
export const supplierDispatchIntent = pgTable('supplier_dispatch_intent', {
  intentId: uuid('intent_id').primaryKey(),
  scopeId: text('scope_id').notNull().references(() => supplierAttemptScope.scopeId, { onDelete: 'restrict' }),
  issuerId: text('issuer_id').notNull(),
  requestId: text('request_id').notNull(),
  generationId: text('generation_id').notNull(),
  userId: text('user_id').notNull(),
  workspaceId: text('workspace_id'),
  apiKeyId: text('api_key_id').notNull(),
  nativeInstanceId: text('native_instance_id').notNull(),
  nativeEnvironment: text('native_environment').$type<'test' | 'live'>().notNull(),
  nativeUserId: text('native_user_id').notNull(),
  nativeKeyId: text('native_key_id').notNull(),
  bodySha256: text('body_sha256').notNull(),
  modelId: text('model_id').notNull(),
  policySha256: text('policy_sha256').notNull(),
  state: text('state').$type<'OPEN' | 'SEALED'>().notNull().default('OPEN'),
  sealedClaimCount: bigint('sealed_claim_count', { mode: 'bigint' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  sealedAt: timestamp('sealed_at', { withTimezone: true }),
}, table => [
  uniqueIndex('supplier_dispatch_intent_scope_unique').on(table.scopeId, table.intentId),
  uniqueIndex('supplier_dispatch_intent_request_unique').on(table.issuerId, table.requestId),
  uniqueIndex('supplier_dispatch_intent_generation_unique').on(table.issuerId, table.generationId),
  check('supplier_dispatch_intent_identity_check', sql`length(${table.issuerId}) BETWEEN 1 AND 512 AND length(${table.requestId}) BETWEEN 1 AND 256 AND length(${table.generationId}) BETWEEN 1 AND 256
    AND length(${table.userId}) BETWEEN 1 AND 256 AND (${table.workspaceId} IS NULL OR length(${table.workspaceId}) BETWEEN 1 AND 256)
    AND length(${table.apiKeyId}) BETWEEN 1 AND 256 AND length(${table.nativeInstanceId}) BETWEEN 1 AND 256
    AND ${table.nativeEnvironment} IN ('test','live') AND ${table.nativeUserId} ~ '^[1-9][0-9]{0,18}$' AND ${table.nativeKeyId} ~ '^[1-9][0-9]{0,18}$'`),
  check('supplier_dispatch_intent_binding_check', sql`length(${table.modelId}) BETWEEN 1 AND 256 AND ${table.bodySha256} ~ '^[a-f0-9]{64}$' AND ${table.policySha256} ~ '^[a-f0-9]{64}$'`),
  check('supplier_dispatch_intent_state_check', sql`(${table.state}='OPEN' AND ${table.sealedClaimCount} IS NULL AND ${table.sealedAt} IS NULL)
    OR (${table.state}='SEALED' AND ${table.sealedClaimCount}>=0 AND ${table.sealedClaimCount} IS NOT NULL AND ${table.sealedAt} IS NOT NULL)`),
])

export const supplierAttemptReservation = pgTable('supplier_attempt_reservation', {
  attemptId: uuid('attempt_id').primaryKey(),
  scopeId: text('scope_id').notNull().references(() => supplierAttemptScope.scopeId, { onDelete: 'restrict' }),
  intentId: uuid('intent_id'),
  supplierOrigin: text('supplier_origin').notNull(),
  credentialSha256: text('credential_sha256').notNull(),
  modelId: text('model_id').notNull(),
  requestPath: text('request_path').notNull(),
  bodySha256: text('body_sha256').notNull(),
  upperBoundMicroUsd: bigint('upper_bound_micro_usd', { mode: 'bigint' }).notNull(),
  policyEvidenceRef: text('policy_evidence_ref').notNull(),
  policyEvidenceSha256: text('policy_evidence_sha256').notNull(),
  manifestSha256: text('manifest_sha256').notNull(),
  state: text('state').$type<'claimed'>().notNull().default('claimed'),
  claimedAt: timestamp('claimed_at', { withTimezone: true }).notNull().defaultNow(),
}, table => [
  foreignKey({ name: 'supplier_attempt_reservation_intent_fk', columns: [table.scopeId, table.intentId], foreignColumns: [supplierDispatchIntent.scopeId, supplierDispatchIntent.intentId] }).onDelete('restrict'),
  index('supplier_attempt_reservation_intent_idx').on(table.scopeId, table.intentId),
  index('supplier_attempt_reservation_scope_idx').on(table.scopeId, table.claimedAt),
  check('supplier_attempt_reservation_bound_check', sql`${table.upperBoundMicroUsd} > 0`),
  check('supplier_attempt_reservation_binding_check', sql`${table.requestPath}='/v1/chat/completions' AND length(${table.supplierOrigin})>0 AND length(${table.modelId}) BETWEEN 1 AND 256 AND ${table.credentialSha256} ~ '^[a-f0-9]{64}$' AND ${table.bodySha256} ~ '^[a-f0-9]{64}$'`),
  check('supplier_attempt_reservation_evidence_check', sql`length(${table.policyEvidenceRef}) BETWEEN 1 AND 256 AND ${table.policyEvidenceSha256} ~ '^[a-f0-9]{64}$' AND ${table.manifestSha256} ~ '^[a-f0-9]{64}$'`),
  check('supplier_attempt_reservation_state_check', sql`${table.state}='claimed'`),
])

export const gatewayFile = pgTable("gateway_file", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  // Immutable access snapshots: key/workspace deletion must not broaden access
  // or silently erase uploads. Normal key authentication still gates every read.
  apiKeyId: text("api_key_id").notNull(),
  workspaceId: text("workspace_id"),
  source: text("source").$type<"user_upload">().notNull(),
  filename: text("filename").notNull(),
  mimeType: text("mime_type").notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  bytes: fileBytes("bytes").notNull(),
  createdAt: timestamp("created_at", { precision: 3 }).notNull().defaultNow(),
}, table => [
  index("gateway_file_owner_created_idx").on(table.userId, table.apiKeyId, table.workspaceId, table.createdAt, table.id),
  check("gateway_file_source_check", sql`${table.source} = 'user_upload'`),
  check("gateway_file_size_check", sql`${table.sizeBytes} BETWEEN 0 AND 104857600 AND octet_length(${table.bytes}) = ${table.sizeBytes}`),
]);

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull(),
  image: text("image"),
  createdAt: timestamp("created_at").notNull(),
  updatedAt: timestamp("updated_at").notNull(),
});

export const walletAddress = pgTable("wallet_address", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  address: text("address").notNull(),
  chainId: integer("chain_id").notNull(),
  isPrimary: boolean("is_primary").notNull().default(false),
  createdAt: timestamp("created_at").notNull(),
}, table => [
  uniqueIndex("wallet_address_identity_idx").on(sql`lower(${table.address})`, table.chainId),
  index("wallet_address_user_idx").on(table.userId),
  check("wallet_address_valid", sql`${table.address} ~ '^0x[0-9a-fA-F]{40}$' AND ${table.chainId} > 0`),
]);

// Onboarding wizard (sub-project A). One row per user, created lazily on the
// first wizard step. `onboardingKeyId` is the idempotency lock for the auto
// created platform key — a key is created only when this column is still null,
// so concurrent reveals / refreshes never spray multiple keys. `completedAt`
// is the wizard gate: null means the wizard is not finished. No plaintext key
// material is ever stored here; only the api_key.id reference.
export const userOnboarding = pgTable(
  "user_onboarding",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .unique()
      .references(() => user.id, { onDelete: "cascade" }),
    accountType: text("account_type"), // 'individual' | 'organization' | null
    currentStep: integer("current_step").notNull().default(1),
    onboardingKeyId: text("onboarding_key_id"), // api_key.id — idempotency lock
    surveySource: text("survey_source"),
    completedAt: timestamp("completed_at"), // null = wizard not finished
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [uniqueIndex("user_onboarding_user_id_idx").on(table.userId)],
);

// Account-level preferences (OpenRouter "Preferences" settings). One row per
// user; mirrors the dashboard Preferences toggles + date format so the page
// remembers across sessions.
export const userPreference = pgTable(
  "user_preference",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .unique()
      .references(() => user.id, { onDelete: "cascade" }),
    analyticsCookies: boolean("analytics_cookies").notNull().default(false),
    lowBalanceAlerts: boolean("low_balance_alerts").notNull().default(false),
    chatCompletionNotifications: boolean("chat_completion_notifications")
      .notNull()
      .default(false),
    dateFormat: text("date_format").notNull().default("default"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [uniqueIndex("user_preference_user_id_idx").on(table.userId)],
);

// Account-level data privacy policy (OpenRouter "Privacy" settings). One row per
// user; booleans mirror the dashboard Privacy toggles. Defaults match
// OpenRouter — only "free endpoints may train" is on by default.
export const userDataPolicy = pgTable(
  "user_data_policy",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .unique()
      .references(() => user.id, { onDelete: "cascade" }),
    zdrNonFrontier: boolean("zdr_non_frontier").notNull().default(false),
    zdrAnthropic: boolean("zdr_anthropic").notNull().default(false),
    zdrOpenai: boolean("zdr_openai").notNull().default(false),
    zdrGoogle: boolean("zdr_google").notNull().default(false),
    paidTrain: boolean("paid_train").notNull().default(false),
    freeTrain: boolean("free_train").notNull().default(true),
    freePublish: boolean("free_publish").notNull().default(false),
    dataDiscount: boolean("data_discount").notNull().default(false),
    // Comma-separated provider ids the account exclusively allows / always
    // ignores during routing. Empty string = no restriction.
    allowedProviders: text("allowed_providers").notNull().default(""),
    ignoredProviders: text("ignored_providers").notNull().default(""),
    // Newline-separated phrases that should never trip a content/prompt-injection
    // guardrail. Matching is case-insensitive and exact.
    promptInjectionAllowlist: text("prompt_injection_allowlist")
      .notNull()
      .default(""),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [uniqueIndex("user_data_policy_user_id_idx").on(table.userId)],
);

export const session = pgTable("session", {
  id: text("id").primaryKey(),
  expiresAt: timestamp("expires_at").notNull(),
  token: text("token").notNull().unique(),
  createdAt: timestamp("created_at").notNull(),
  updatedAt: timestamp("updated_at").notNull(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
});

// Transitional identity bridge while existing product extensions still use a
// Better Auth user id and sub2api owns customer identity/billing. Links are
// created only after both sessions are independently authenticated.
export const sub2apiUserLink = pgTable(
  "sub2api_user_link",
  {
    id: text("id").primaryKey(),
    localUserId: text("local_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    coreUserId: bigint("core_user_id", { mode: "number" }).notNull(),
    coreEmailSnapshot: text("core_email_snapshot").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    lastVerifiedAt: timestamp("last_verified_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("sub2api_user_link_local_user_unique").on(table.localUserId),
    uniqueIndex("sub2api_user_link_core_user_unique").on(table.coreUserId),
    check("sub2api_user_link_core_user_positive", sql`${table.coreUserId} > 0`),
  ],
);

// Immutable payment/fulfillment history; intentionally does not cascade when
// product identities or diagnostic core links are deleted.
export const billingCreditOrder = pgTable('billing_credit_order', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  environment: text('environment').$type<'test' | 'live'>().notNull(),
  authority: text('authority').$type<'wheelrouter' | 'sub2api'>().notNull(),
  amountMicroUsd: bigint('amount_micro_usd', { mode: 'number' }).notNull(),
  chargeAmountCents: integer('charge_amount_cents').notNull(),
  stripeCustomerId: text('stripe_customer_id').notNull(),
  stripeCheckoutSessionId: text('stripe_checkout_session_id'),
  stripePaymentIntentId: text('stripe_payment_intent_id'),
  stripeChargeId: text('stripe_charge_id'),
  source: text('source').$type<'checkout' | 'auto_top_up'>().notNull().default('checkout'),
  sourceIdempotencyKey: text('source_idempotency_key'),
  coreUserId: bigint('core_user_id', { mode: 'number' }),
  coreInstanceId: text('core_instance_id'),
  coreRedemptionCode: text('core_redemption_code'),
  status: text('status').$type<'pending_payment' | 'pending_credit' | 'credited' | 'payment_failed'>().notNull().default('pending_payment'),
  receiptUrl: text('receipt_url'),
  lastErrorCode: text('last_error_code'),
  paidAt: timestamp('paid_at', { withTimezone: true }),
  creditedAt: timestamp('credited_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, table => [
  uniqueIndex('billing_credit_order_checkout_unique').on(table.environment, table.stripeCheckoutSessionId),
  uniqueIndex('billing_credit_order_payment_intent_unique').on(table.environment, table.stripePaymentIntentId).where(sql`${table.stripePaymentIntentId} is not null`),
  uniqueIndex('billing_credit_order_charge_unique').on(table.environment, table.stripeChargeId).where(sql`${table.stripeChargeId} is not null`),
  uniqueIndex('billing_credit_order_source_idempotency_unique').on(table.environment, table.source, table.sourceIdempotencyKey).where(sql`${table.sourceIdempotencyKey} is not null`),
  index('billing_credit_order_user_created').on(table.userId, table.environment, table.createdAt),
  uniqueIndex('billing_credit_order_native_code_unique').on(table.coreInstanceId, table.coreRedemptionCode),
  check('billing_credit_order_environment', sql`${table.environment} in ('test', 'live')`),
  check('billing_credit_order_status', sql`${table.status} in ('pending_payment', 'pending_credit', 'credited', 'payment_failed')`),
  check('billing_credit_order_source', sql`${table.source} in ('checkout', 'auto_top_up')`),
  check('billing_credit_order_amount', sql`${table.amountMicroUsd} > 0 and ${table.chargeAmountCents} > 0`),
  check('billing_credit_order_target', sql`(${table.authority} = 'wheelrouter' and ${table.coreUserId} is null and ${table.coreInstanceId} is null and ${table.coreRedemptionCode} is null) or (${table.authority} = 'sub2api' and ${table.coreUserId} is not null and ${table.coreUserId} > 0 and ${table.coreInstanceId} is not null and ${table.coreRedemptionCode} is not null)`),
]);

export const billingCreditAdjustment = pgTable('billing_credit_adjustment', {
  id: text('id').primaryKey(),
  orderId: text('order_id').notNull().references(() => billingCreditOrder.id),
  environment: text('environment').$type<'test' | 'live'>().notNull(),
  kind: text('kind').$type<'refund' | 'dispute'>().notNull(),
  stripeAdjustmentId: text('stripe_adjustment_id').notNull(),
  lastStripeEventId: text('last_stripe_event_id').notNull(),
  requestedCreditMicroUsd: bigint('requested_credit_micro_usd', { mode: 'number' }).notNull(),
  appliedCreditMicroUsd: bigint('applied_credit_micro_usd', { mode: 'number' }).notNull().default(0),
  outstandingDebtMicroUsd: bigint('outstanding_debt_micro_usd', { mode: 'number' }).notNull().default(0),
  reversedCreditMicroUsd: bigint('reversed_credit_micro_usd', { mode: 'number' }).notNull().default(0),
  status: text('status').$type<'pending' | 'applied' | 'debt' | 'reversed'>().notNull().default('pending'),
  lastErrorCode: text('last_error_code'),
  appliedAt: timestamp('applied_at', { withTimezone: true }),
  reversedAt: timestamp('reversed_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, table => [
  uniqueIndex('billing_credit_adjustment_stripe_unique').on(table.environment, table.kind, table.stripeAdjustmentId),
  index('billing_credit_adjustment_order_status').on(table.orderId, table.status, table.createdAt),
  index('billing_credit_adjustment_debt').on(table.environment, table.status, table.updatedAt),
  check('billing_credit_adjustment_environment', sql`${table.environment} in ('test', 'live')`),
  check('billing_credit_adjustment_kind', sql`${table.kind} in ('refund', 'dispute')`),
  check('billing_credit_adjustment_status', sql`${table.status} in ('pending', 'applied', 'debt', 'reversed')`),
  check('billing_credit_adjustment_amounts', sql`${table.requestedCreditMicroUsd} > 0 and ${table.appliedCreditMicroUsd} >= 0 and ${table.outstandingDebtMicroUsd} >= 0 and ${table.reversedCreditMicroUsd} >= 0 and ${table.appliedCreditMicroUsd} <= ${table.requestedCreditMicroUsd} and ${table.outstandingDebtMicroUsd} <= ${table.requestedCreditMicroUsd} and ${table.reversedCreditMicroUsd} <= ${table.appliedCreditMicroUsd}`),
]);

export const account = pgTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at"),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at"),
  scope: text("scope"),
  password: text("password"),
  createdAt: timestamp("created_at").notNull(),
  updatedAt: timestamp("updated_at").notNull(),
});

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at"),
  updatedAt: timestamp("updated_at"),
});

export const apiKey = pgTable(
  "api_key",
  {
    id: text("id").primaryKey(),
    openRouterId: serial("openrouter_id").notNull(),
    name: text("name").notNull(),
    keyHash: text("key_hash").notNull().unique(),
    keyPrefix: text("key_prefix").notNull(),
    keyLast4: text("key_last4").notNull(),
    allowedModels: text("allowed_models"),
    requestsPerMinute: integer("requests_per_minute"),
    tokensPerMinute: integer("tokens_per_minute"),
    monthlyBudgetMicroUsd: integer("monthly_budget_micro_usd"),
    budgetResetInterval: text("budget_reset_interval"),
    canManageKeys: boolean("can_manage_keys").notNull().default(false),
    isProvisioningKey: boolean("is_provisioning_key").notNull().default(false),
    includeByokUsageInLimits: boolean("include_byok_usage_in_limits")
      .notNull()
      .default(true),
    workspaceId: text("workspace_id").references(() => workspace.id, {
      onDelete: "cascade",
    }),
    creatorUserId: text("creator_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    lastUsedAt: timestamp("last_used_at"),
    expiresAt: timestamp("expires_at"),
    disabledAt: timestamp("disabled_at"),
    revokedAt: timestamp("revoked_at"),
  },
  (table) => [
    uniqueIndex("api_key_openrouter_id_unique").on(table.openRouterId),
    index("api_key_user_id_idx").on(table.userId),
    index("api_key_expires_at_idx").on(table.expiresAt),
    index("api_key_workspace_id_idx").on(table.workspaceId),
    check(
      "api_key_tokens_per_minute_positive_check",
      sql`${table.tokensPerMinute} IS NULL OR ${table.tokensPerMinute} > 0`,
    ),
  ],
);

export const apiKeyTokenWindow = pgTable(
  "api_key_token_window",
  {
    apiKeyId: text("api_key_id")
      .notNull()
      .references(() => apiKey.id, { onDelete: "cascade" }),
    windowStartedAt: timestamp("window_started_at", {
      withTimezone: true,
    }).notNull(),
    reservedTokens: integer("reserved_tokens").notNull().default(0),
    settledTokens: integer("settled_tokens").notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.apiKeyId, table.windowStartedAt] }),
    check(
      "api_key_token_window_non_negative_check",
      sql`${table.reservedTokens} >= 0 AND ${table.settledTokens} >= 0`,
    ),
  ],
);

export const apiKeyTokenReservation = pgTable(
  "api_key_token_reservation",
  {
    id: text("id").primaryKey(),
    apiKeyId: text("api_key_id")
      .notNull()
      .references(() => apiKey.id, { onDelete: "cascade" }),
    windowStartedAt: timestamp("window_started_at", {
      withTimezone: true,
    }).notNull(),
    admissionId: text("admission_id"),
    generationId: text("generation_id"),
    workspaceId: text("workspace_id"),
    estimatedCostMicroUsd: bigint("estimated_cost_micro_usd", { mode: "number" }),
    isByok: boolean("is_byok").notNull().default(false),
    reservedTokens: integer("reserved_tokens").notNull(),
    countsTowardLimit: boolean("counts_toward_limit").notNull().default(true),
    actualTokens: integer("actual_tokens"),
    state: text("state")
      .$type<"reserved" | "pending_reconciliation" | "released" | "settled">()
      .notNull()
      .default("reserved"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    dispatchedAt: timestamp("dispatched_at", { withTimezone: true }),
    closedAt: timestamp("closed_at", { withTimezone: true }),
  },
  (table) => [
    index("inference_admission_key_created_idx").on(table.apiKeyId, table.createdAt),
    index("inference_admission_workspace_created_idx").on(table.workspaceId, table.createdAt),
    index("inference_admission_generation_idx").on(table.generationId),
    check("admission_estimated_cost_nonnegative", sql`${table.estimatedCostMicroUsd} IS NULL OR ${table.estimatedCostMicroUsd} >= 0`),
    index("api_key_token_reservation_key_window_idx").on(
      table.apiKeyId,
      table.windowStartedAt,
    ),
    index("api_key_token_reservation_pending_idx")
      .on(table.createdAt, table.id)
      .where(sql`${table.state} IN ('reserved', 'pending_reconciliation')`),
    foreignKey({
      name: "api_key_token_reservation_window_fk",
      columns: [table.apiKeyId, table.windowStartedAt],
      foreignColumns: [
        apiKeyTokenWindow.apiKeyId,
        apiKeyTokenWindow.windowStartedAt,
      ],
    }).onDelete("cascade"),
    check(
      "api_key_token_reservation_values_check",
      sql`${table.reservedTokens} > 0 AND (${table.actualTokens} IS NULL OR ${table.actualTokens} >= 0)`,
    ),
    check(
      "api_key_token_reservation_state_check",
      sql`
        (${table.state} = 'reserved' AND ${table.actualTokens} IS NULL AND ${table.closedAt} IS NULL)
        OR (${table.state} = 'pending_reconciliation' AND ${table.actualTokens} IS NULL AND ${table.dispatchedAt} IS NOT NULL AND ${table.closedAt} IS NULL)
        OR (${table.state} = 'settled' AND ${table.actualTokens} IS NOT NULL AND ${table.dispatchedAt} IS NOT NULL AND ${table.closedAt} IS NOT NULL)
        OR (${table.state} = 'released' AND ${table.actualTokens} = 0 AND ${table.dispatchedAt} IS NULL AND ${table.closedAt} IS NOT NULL)
      `,
    ),
  ],
);

export const apiKeyAuthCode = pgTable(
  "api_key_auth_code",
  {
    id: text("id").primaryKey(),
    code: text("code").notNull().unique(),
    callbackUrl: text("callback_url"),
    codeChallenge: text("code_challenge"),
    codeChallengeMethod: text("code_challenge_method"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    allowedModels: text("allowed_models"),
    requestsPerMinute: integer("requests_per_minute"),
    tokensPerMinute: integer("tokens_per_minute"),
    monthlyBudgetMicroUsd: integer("monthly_budget_micro_usd"),
    budgetResetInterval: text("budget_reset_interval"),
    includeByokUsageInLimits: boolean("include_byok_usage_in_limits")
      .notNull()
      .default(true),
    workspaceId: text("workspace_id"),
    expiresAt: timestamp("expires_at").notNull(),
    usedAt: timestamp("used_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("api_key_auth_code_user_id_idx").on(table.userId),
    index("api_key_auth_code_code_idx").on(table.code),
    index("api_key_auth_code_workspace_id_idx").on(table.workspaceId),
    check(
      "api_key_auth_code_tokens_per_minute_positive_check",
      sql`${table.tokensPerMinute} IS NULL OR ${table.tokensPerMinute} > 0`,
    ),
  ],
);

export const apiKeyAuditEvent = pgTable(
  "api_key_audit_event",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    actorApiKeyId: text("actor_api_key_id").references(() => apiKey.id, {
      onDelete: "set null",
    }),
    targetApiKeyId: text("target_api_key_id").references(() => apiKey.id, {
      onDelete: "set null",
    }),
    action: text("action").notNull(),
    metadata: text("metadata"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [index("api_key_audit_event_user_id_idx").on(table.userId)],
);

export const chatRoom = pgTable(
  "chat_room",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    // NULL is the legacy/default-account scope. Explicit workspace rooms must
    // carry a validated workspace id; historical rows are deliberately not
    // guessed into a workspace during migration.
    workspaceId: text("workspace_id").references(() => workspace.id, {
      onDelete: "cascade",
    }),
    title: text("title").notNull(),
    modelIds: text("model_ids").notNull(),
    messagesJson: text("messages_json").notNull().default("[]"),
    deletedAt: timestamp("deleted_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    check(
      "chat_room_workspace_id_nonblank_check",
      sql`${table.workspaceId} IS NULL OR length(btrim(${table.workspaceId})) > 0`,
    ),
    index("chat_room_user_id_idx").on(table.userId),
    index("chat_room_user_workspace_updated_idx").on(
      table.userId,
      table.workspaceId,
      table.updatedAt,
    ),
    index("chat_room_updated_at_idx").on(table.updatedAt),
    uniqueIndex("chat_room_user_room_unique").on(table.userId, table.id),
  ],
);

// Durable Chat runtime defaults. A row belongs to exactly one personal or
// workspace scope. Only bounded, implemented capabilities are persisted here;
// unavailable server tools remain fail-closed in the capability layer.
export const chatRuntimeSetting = pgTable(
  "chat_runtime_setting",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").references(() => user.id, {
      onDelete: "cascade",
    }),
    workspaceId: text("workspace_id").references(() => workspace.id, {
      onDelete: "cascade",
    }),
    datetimeEnabled: boolean("datetime_enabled").notNull().default(false),
    enabledServerTools: jsonb("enabled_server_tools")
      .$type<string[]>()
      .notNull()
      .default([]),
    memoryEnabled: boolean("memory_enabled").notNull().default(true),
    memoryMaxMessages: integer("memory_max_messages").notNull().default(8),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    check(
      "chat_runtime_setting_single_scope_check",
      sql`(${table.userId} IS NOT NULL AND ${table.workspaceId} IS NULL) OR (${table.userId} IS NULL AND ${table.workspaceId} IS NOT NULL)`,
    ),
    check(
      "chat_runtime_setting_memory_max_messages_check",
      sql`${table.memoryMaxMessages} BETWEEN 1 AND 80`,
    ),
    uniqueIndex("chat_runtime_setting_user_unique")
      .on(table.userId)
      .where(sql`${table.userId} IS NOT NULL`),
    uniqueIndex("chat_runtime_setting_workspace_unique")
      .on(table.workspaceId)
      .where(sql`${table.workspaceId} IS NOT NULL`),
  ],
);

export const developerApp = pgTable(
  "developer_app",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    appUrl: text("app_url").notNull(),
    appTitle: text("app_title"),
    description: text("description"),
    categories: text("categories"),
    isPublic: boolean("is_public").notNull().default(false),
    publicOptInAt: timestamp("public_opt_in_at"),
    verificationToken: text("verification_token").notNull(),
    verificationStatus: text("verification_status")
      .notNull()
      .default("pending"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    index("developer_app_user_id_idx").on(table.userId),
    uniqueIndex("developer_app_user_url_unique").on(table.userId, table.appUrl),
  ],
);

export const usageEvent = pgTable(
  "usage_event",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    apiKeyId: text("api_key_id").references(() => apiKey.id, {
      onDelete: "set null",
    }),
    apiKeyName: text("api_key_name"),
    // Immutable attribution snapshot. API keys may later move workspaces or be
    // deleted; historical usage and billing must keep the request-time scope.
    workspaceId: text("workspace_id"),
    appId: text("app_id").references(() => developerApp.id, {
      onDelete: "set null",
    }),
    model: text("model").notNull(),
    provider: text("provider").notNull(),
    statusCode: text("status_code").notNull(),
    promptTokens: integer("prompt_tokens").notNull().default(0),
    completionTokens: integer("completion_tokens").notNull().default(0),
    totalTokens: integer("total_tokens").notNull().default(0),
    // Null is unavailable Responses evidence, BYOK embeddings, or unresolved stream accounting.
    costMicroUsd: integer("cost_micro_usd").default(0),
    cachedTokens: integer("cached_tokens").notNull().default(0),
    cacheWriteTokens: integer("cache_write_tokens").notNull().default(0),
    cacheDiscountMicroUsd: integer("cache_discount_micro_usd")
      .notNull()
      .default(0),
    responseCacheSourceId: text("response_cache_source_id"),
    latencyMs: integer("latency_ms"),
    providerRequestId: text("provider_request_id"),
    inferenceBillingAttemptId: text("inference_billing_attempt_id"),
    // Immutable native attribution; never infer historical targets from today's config.
    nativeInstanceId: text("native_instance_id"),
    nativeEnvironment: text("native_environment").$type<'test' | 'live'>(),
    nativeOrigin: text("native_origin"),
    nativeUserId: integer("native_user_id"),
    nativeKeyId: integer("native_key_id"),
    nativeRequestId: text("native_request_id"),
    nativeReceiptId: bigint("native_receipt_id", { mode: 'number' }),
    nativeCostUsd: numeric("native_cost_usd", { precision: 20, scale: 10 }),
    nativeCheckedAt: timestamp("native_checked_at", { withTimezone: true }),
    // Native media receipts are projections only. Sub2API remains the debit
    // authority; these fields preserve the exact billable unit behind cost.
    nativeBillingMode: text("native_billing_mode").$type<'token' | 'per_request' | 'image' | 'video'>(),
    nativeMediaType: text("native_media_type"),
    nativeImageCount: integer("native_image_count"),
    nativeImageSize: text("native_image_size"),
    nativeImageInputSize: text("native_image_input_size"),
    nativeImageOutputSize: text("native_image_output_size"),
    nativeImageSizeBreakdown: jsonb("native_image_size_breakdown").$type<Record<string, number>>(),
    byokCredentialId: text("byok_credential_id"),
    isByok: boolean("is_byok").notNull().default(false),
    finishReason: text("finish_reason"),
    streamed: boolean("streamed").notNull().default(false),
    traceId: text("trace_id"),
    traceName: text("trace_name"),
    spanName: text("span_name"),
    generationName: text("generation_name"),
    parentSpanId: text("parent_span_id"),
    sessionId: text("session_id"),
    appUrl: text("app_url"),
    appTitle: text("app_title"),
    appCategories: text("app_categories"),
    apiType: text("api_type").notNull().default("completions"),
    errorMessage: text("error_message"),
    streamAccountingState: text("stream_accounting_state"),
    streamAccountingClosedAt: timestamp("stream_accounting_closed_at"),
    // Ordered, sanitized provider attempts captured from gateway routing. This
    // is operational metadata only; prompts, completions, and credentials are
    // never stored here.
    routeAttempts: text("route_attempts"),
    // Aggregate-only guardrail audit evidence. Never persist rule identity,
    // matched content, model text, payloads, or raw errors in these fields.
    guardrailFlagCount: integer("guardrail_flag_count").notNull().default(0),
    guardrailRedactionCount: integer("guardrail_redaction_count")
      .notNull()
      .default(0),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("usage_event_user_id_idx").on(table.userId),
    check(
      "usage_event_unknown_cost_scope_check",
      sql`(${table.costMicroUsd} IS NOT NULL OR (${table.isByok} AND ${table.apiType} = 'embeddings') OR (${table.streamed} AND ${table.streamAccountingState} IN ('pending', 'quarantined')) OR (${table.apiType} = 'completions' AND ${table.errorMessage} IN ('response_usage_unavailable', 'response_provider_failure')) OR (${table.nativeInstanceId} IS NOT NULL AND ${table.streamAccountingState} = 'pending' AND ${table.errorMessage} = 'native_receipt_pending')) IS TRUE`,
    ),
    check('usage_event_native_target_check', sql`((${table.nativeInstanceId} IS NULL AND ${table.nativeEnvironment} IS NULL AND ${table.nativeOrigin} IS NULL AND ${table.nativeUserId} IS NULL AND ${table.nativeKeyId} IS NULL AND ${table.nativeRequestId} IS NULL AND ${table.nativeReceiptId} IS NULL) OR (${table.nativeInstanceId} IS NOT NULL AND ${table.nativeEnvironment} IN ('test','live') AND ${table.nativeOrigin} IS NOT NULL AND ${table.nativeUserId} > 0 AND ${table.nativeKeyId} > 0 AND ${table.nativeRequestId} IS NOT NULL)) IS TRUE`),
    uniqueIndex('usage_event_native_request_unique').on(table.nativeInstanceId, table.nativeEnvironment, table.nativeRequestId),
    uniqueIndex('usage_event_native_receipt_unique').on(table.nativeInstanceId, table.nativeEnvironment, table.nativeReceiptId),
    check('usage_event_native_cost_check', sql`${table.nativeCostUsd} IS NULL OR (${table.nativeInstanceId} IS NOT NULL AND ${table.nativeCostUsd} >= 0)`),
    check('usage_event_native_media_check', sql`(
      (${table.nativeBillingMode} IS NULL OR ${table.nativeBillingMode} IN ('token','per_request','image','video'))
      AND (${table.nativeImageCount} IS NULL OR ${table.nativeImageCount} >= 0)
      AND ((${table.nativeBillingMode} IS NULL AND ${table.nativeMediaType} IS NULL AND ${table.nativeImageCount} IS NULL AND ${table.nativeImageSize} IS NULL AND ${table.nativeImageInputSize} IS NULL AND ${table.nativeImageOutputSize} IS NULL AND ${table.nativeImageSizeBreakdown} IS NULL)
        OR ${table.nativeInstanceId} IS NOT NULL)
    ) IS TRUE`),
    check(
      "usage_event_guardrail_flag_count_check",
      sql`${table.guardrailFlagCount} >= 0`,
    ),
    check(
      "usage_event_guardrail_redaction_count_check",
      sql`${table.guardrailRedactionCount} >= 0`,
    ),
    index("usage_event_app_id_idx").on(table.appId),
    index("usage_event_app_url_idx").on(table.appUrl),
    index("usage_event_app_categories_idx").on(table.appCategories),
    index("usage_event_byok_credential_id_idx").on(table.byokCredentialId),
    index("usage_event_trace_id_idx").on(table.traceId),
    index("usage_event_session_id_idx").on(table.sessionId),
    index("usage_event_inference_billing_attempt_idx").on(
      table.inferenceBillingAttemptId,
    ),
    foreignKey({
      name: "usage_event_inference_billing_attempt_fk",
      columns: [table.inferenceBillingAttemptId],
      foreignColumns: [inferenceBillingAttempt.id],
    }).onDelete("restrict"),
    index("usage_event_stream_accounting_pending_idx")
      .on(table.createdAt, table.id)
      .where(sql`${table.streamAccountingState} = 'pending'`),
    index("usage_event_user_workspace_created_idx").on(
      table.userId,
      table.workspaceId,
      table.createdAt,
    ),
  ],
);

export const generationFeedback = pgTable(
  "generation_feedback",
  {
    id: text("id").primaryKey(),
    generationId: text("generation_id")
      .notNull()
      .references(() => usageEvent.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    apiKeyId: text("api_key_id").references(() => apiKey.id, {
      onDelete: "set null",
    }),
    category: text("category").notNull(),
    comment: text("comment"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("generation_feedback_generation_created_idx").on(
      table.generationId,
      table.createdAt,
    ),
    index("generation_feedback_user_created_idx").on(
      table.userId,
      table.createdAt,
    ),
  ],
);

export const datasetRequestLog = pgTable(
  "dataset_request_log",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    apiKeyId: text("api_key_id").references(() => apiKey.id, {
      onDelete: "set null",
    }),
    dataset: text("dataset").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("dataset_request_log_user_created_idx").on(
      table.userId,
      table.createdAt,
    ),
    index("dataset_request_log_api_key_created_idx").on(
      table.apiKeyId,
      table.createdAt,
    ),
  ],
);

export const providerIncident = pgTable(
  "provider_incident",
  {
    id: text("id").primaryKey(),
    provider: text("provider").notNull(),
    severity: text("severity").notNull(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    source: text("source").notNull().default("manual"),
    startedAt: timestamp("started_at").notNull(),
    resolvedAt: timestamp("resolved_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    index("provider_incident_started_idx").on(table.startedAt),
    index("provider_incident_provider_started_idx").on(
      table.provider,
      table.startedAt,
    ),
  ],
);

export const generationContent = pgTable(
  "generation_content",
  {
    generationId: text("generation_id")
      .primaryKey()
      .references(() => usageEvent.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    apiKeyId: text("api_key_id").references(() => apiKey.id, {
      onDelete: "set null",
    }),
    inputJson: text("input_json").notNull(),
    outputJson: text("output_json").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    expiresAt: timestamp("expires_at"),
  },
  (table) => [
    index("generation_content_user_id_idx").on(table.userId),
    index("generation_content_api_key_id_idx").on(table.apiKeyId),
    index("generation_content_expires_at_idx").on(table.expiresAt),
  ],
);

export const responseCacheEntry = pgTable(
  "response_cache_entry",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    cacheKeyHash: text("cache_key_hash").notNull(),
    promptCacheKey: text("prompt_cache_key").notNull(),
    model: text("model").notNull(),
    provider: text("provider").notNull(),
    // JSON entries store the serialized body here. The original migration made
    // this column NOT NULL, so streaming rows store an inert `{}` while their
    // assembled SSE body lives in `bodyText`.
    responseJson: text("response_json").notNull(),
    bodyText: text("body_text"),
    contentType: text("content_type"),
    isStreaming: boolean("is_streaming").notNull().default(false),
    sourceGenerationId: text("source_generation_id").references(
      () => usageEvent.id,
      {
        onDelete: "set null",
      },
    ),
    hitCount: integer("hit_count").notNull().default(0),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
    expiresAt: timestamp("expires_at").notNull(),
  },
  (table) => [
    index("response_cache_entry_user_id_idx").on(table.userId),
    index("response_cache_entry_expires_at_idx").on(table.expiresAt),
    index("response_cache_entry_user_updated_idx").on(
      table.userId,
      table.updatedAt,
    ),
    uniqueIndex("response_cache_entry_key_hash_unique").on(table.cacheKeyHash),
  ],
);

export const workspace = pgTable(
  "workspace",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    description: text("description"),
    defaultTextModel: text("default_text_model"),
    defaultImageModel: text("default_image_model"),
    defaultProviderSort: text("default_provider_sort"),
    dailyBudgetMicroUsd: integer("daily_budget_micro_usd"),
    weeklyBudgetMicroUsd: integer("weekly_budget_micro_usd"),
    monthlyBudgetMicroUsd: integer("monthly_budget_micro_usd"),
    lifetimeBudgetMicroUsd: integer("lifetime_budget_micro_usd"),
    isObservabilityIoLoggingEnabled: boolean(
      "is_observability_io_logging_enabled",
    )
      .notNull()
      .default(false),
    isObservabilityBroadcastEnabled: boolean(
      "is_observability_broadcast_enabled",
    )
      .notNull()
      .default(false),
    isDataDiscountLoggingEnabled: boolean("is_data_discount_logging_enabled")
      .notNull()
      .default(true),
    ioLoggingSamplingRatePpm: integer("io_logging_sampling_rate_ppm")
      .notNull()
      .default(1_000_000),
    ioLoggingApiKeyIds: text("io_logging_api_key_ids"),
    createdBy: text("created_by").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at"),
  },
  (table) => [
    index("workspace_user_id_idx").on(table.userId),
    uniqueIndex("workspace_user_slug_unique").on(table.userId, table.slug),
  ],
);

export const workspaceMember = pgTable(
  "workspace_member",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    // OpenRouter's public contract identifies organization members by user id.
    // Keep this as plain text so future Google/Slack/enterprise directories can
    // map external identities without requiring a local Better Auth user row.
    userId: text("user_id").notNull(),
    // Restricted by 0104_workspace_developer_billing_roles.sql to
    // owner/admin/member/viewer/developer/billing.
    role: text("role").notNull().default("member"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("workspace_member_workspace_id_idx").on(table.workspaceId),
    uniqueIndex("workspace_member_unique").on(table.workspaceId, table.userId),
  ],
);

// Pending invite-by-email for a workspace. Delivery uses the shared account
// email provider, while the row remains the authority for expiry, revocation,
// rejection and single-use acceptance even when the address already belongs
// to a Better Auth user.
//
// The raw high-entropy token exists only in the encrypted delivery outbox and
// email delivery process. Only its SHA-256 hash is uniquely indexed here.
// `email` is stored lowercased for exact matching against signed-in user.email.
export const workspaceInvite = pgTable(
  "workspace_invite",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    // Restricted by 0104_workspace_developer_billing_roles.sql to
    // admin/member/viewer/developer/billing.
    role: text("role").notNull().default("member"),
    tokenHash: text("token_hash"),
    activeDeliveryVersion: integer("active_delivery_version").notNull().default(0),
    nextDeliveryVersion: integer("next_delivery_version").notNull().default(0),
    invitedBy: text("invited_by").notNull(),
    acceptedAt: timestamp("accepted_at"),
    acceptedByUserId: text("accepted_by_user_id"),
    rejectedAt: timestamp("rejected_at"),
    rejectedByUserId: text("rejected_by_user_id"),
    revokedAt: timestamp("revoked_at"),
    revokedByUserId: text("revoked_by_user_id"),
    expiredAt: timestamp("expired_at"),
    expiresAt: timestamp("expires_at").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    index("workspace_invite_workspace_id_idx").on(table.workspaceId),
    uniqueIndex("workspace_invite_token_hash_unique").on(table.tokenHash),
    uniqueIndex("workspace_invite_workspace_email_unique").on(
      table.workspaceId,
      table.email,
    ),
  ],
);

export const workspaceInviteOutbox = pgTable(
  "workspace_invite_outbox",
  {
    id: text("id").primaryKey(),
    inviteId: text("invite_id")
      .notNull()
      .references(() => workspaceInvite.id, { onDelete: "cascade" }),
    deliveryVersion: integer("delivery_version").notNull(),
    invitedBy: text("invited_by").notNull(),
    role: text("role").notNull(),
    expiresAt: timestamp("expires_at").notNull(),
    tokenHash: text("token_hash").notNull(),
    encryptedToken: text("encrypted_token").notNull(),
    encryptionKeyVersion: integer("encryption_key_version").notNull().default(1),
    encryptionIv: text("encryption_iv").notNull(),
    encryptionTag: text("encryption_tag").notNull(),
    status: text("status").notNull().default("pending"),
    attemptCount: integer("attempt_count").notNull().default(0),
    leaseExpiresAt: timestamp("lease_expires_at"),
    leaseOwner: text("lease_owner"),
    leaseToken: text("lease_token"),
    lastErrorAt: timestamp("last_error_at"),
    sentAt: timestamp("sent_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("workspace_invite_outbox_version_unique").on(
      table.inviteId,
      table.deliveryVersion,
    ),
    index("workspace_invite_outbox_pending_idx").on(table.status, table.createdAt),
  ],
);

export const workspaceInviteAuditEvent = pgTable(
  "workspace_invite_audit_event",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    inviteId: text("invite_id").notNull(),
    actorUserId: text("actor_user_id"),
    action: text("action").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("workspace_invite_audit_workspace_id_idx").on(table.workspaceId),
    index("workspace_invite_audit_invite_id_idx").on(table.inviteId),
  ],
);

export const observabilityDestination = pgTable(
  "observability_destination",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    name: text("name"),
    type: text("type").notNull(),
    enabled: boolean("enabled").notNull().default(true),
    privacyMode: boolean("privacy_mode").notNull().default(false),
    samplingRatePpm: integer("sampling_rate_ppm").notNull().default(1_000_000),
    apiKeyHashes: text("api_key_hashes"),
    filterRules: text("filter_rules"),
    encryptedConfig: text("encrypted_config").notNull(),
    encryptionIv: text("encryption_iv").notNull(),
    encryptionTag: text("encryption_tag").notNull(),
    lastDeliveryStatus: text("last_delivery_status"),
    lastDeliveryAt: timestamp("last_delivery_at"),
    lastDeliveryErrorCode: text("last_delivery_error_code"),
    deletedAt: timestamp("deleted_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("observability_destination_id_user_workspace_unique").on(
      table.id,
      table.userId,
      table.workspaceId,
    ),
    uniqueIndex("observability_destination_id_workspace_unique").on(
      table.id,
      table.workspaceId,
    ),
    index("observability_destination_user_id_idx").on(table.userId),
    index("observability_destination_workspace_id_idx").on(table.workspaceId),
    index("observability_destination_type_idx").on(table.type),
  ],
);

// Append-only operator actions. Runtime code should insert a new row for each
// destination lifecycle transition and never rewrite historical audit events.
export const observabilityDestinationAuditEvent = pgTable(
  "observability_destination_audit_event",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    destinationId: text("destination_id").notNull(),
    actorUserId: text("actor_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    action: text("action")
      .$type<"created" | "enabled" | "disabled" | "deleted">()
      .notNull(),
    occurredAt: timestamp("occurred_at").notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      name: "observability_destination_audit_event_destination_scope_fk",
      columns: [table.destinationId, table.workspaceId],
      foreignColumns: [
        observabilityDestination.id,
        observabilityDestination.workspaceId,
      ],
    }).onDelete("cascade"),
    index("observability_destination_audit_destination_occurred_idx").on(
      table.destinationId,
      table.occurredAt,
    ),
    index("observability_destination_audit_workspace_occurred_idx").on(
      table.workspaceId,
      table.occurredAt,
    ),
    check(
      "observability_destination_audit_action_check",
      sql`${table.action} IN ('created', 'enabled', 'disabled', 'deleted')`,
    ),
  ],
);

// Append-only delivery outcomes. Runtime code should insert a new row for
// every terminal delivery attempt rather than rewriting historical events.
export const observabilityDeliveryEvent = pgTable(
  "observability_delivery_event",
  {
    id: text("id").primaryKey(),
    destinationId: text("destination_id").notNull(),
    userId: text("user_id").notNull(),
    workspaceId: text("workspace_id").notNull(),
    status: text("status").$type<"delivered" | "failed">().notNull(),
    errorCode: text("error_code").$type<
      "timeout" | "rejected" | "network" | "unknown"
    >(),
    attemptCount: integer("attempt_count").notNull(),
    occurredAt: timestamp("occurred_at").notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      name: "observability_delivery_event_destination_scope_fk",
      columns: [table.destinationId, table.userId, table.workspaceId],
      foreignColumns: [
        observabilityDestination.id,
        observabilityDestination.userId,
        observabilityDestination.workspaceId,
      ],
    }).onDelete("cascade"),
    index("observability_delivery_event_destination_occurred_idx").on(
      table.destinationId,
      table.occurredAt,
    ),
    index("observability_delivery_event_user_workspace_occurred_idx").on(
      table.userId,
      table.workspaceId,
      table.occurredAt,
    ),
    check(
      "observability_delivery_event_status_check",
      sql`${table.status} IN ('delivered', 'failed')`,
    ),
    check(
      "observability_delivery_event_error_code_check",
      sql`${table.errorCode} IS NULL OR ${table.errorCode} IN ('timeout', 'rejected', 'network', 'unknown')`,
    ),
    check(
      "observability_delivery_event_attempt_count_check",
      sql`${table.attemptCount} BETWEEN 1 AND 3`,
    ),
  ],
);

export const guardrail = pgTable(
  "guardrail",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description"),
    allowedModels: text("allowed_models"),
    ignoredModels: text("ignored_models"),
    allowedProviders: text("allowed_providers"),
    ignoredProviders: text("ignored_providers"),
    limitMicroUsd: integer("limit_micro_usd"),
    resetInterval: text("reset_interval"),
    enforceZdrAnthropic: boolean("enforce_zdr_anthropic"),
    enforceZdrGoogle: boolean("enforce_zdr_google"),
    enforceZdrOpenai: boolean("enforce_zdr_openai"),
    enforceZdrOther: boolean("enforce_zdr_other"),
    enforceZdrXai: boolean("enforce_zdr_xai"),
    contentFilters: text("content_filters"),
    contentFilterBuiltins: text("content_filter_builtins"),
    deletedAt: timestamp("deleted_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at"),
  },
  (table) => [
    index("guardrail_user_id_idx").on(table.userId),
    index("guardrail_workspace_id_idx").on(table.workspaceId),
  ],
);

export const guardrailKeyAssignment = pgTable(
  "guardrail_key_assignment",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    guardrailId: text("guardrail_id")
      .notNull()
      .references(() => guardrail.id, { onDelete: "cascade" }),
    // OpenRouter assignment APIs address keys by SHA-256 hash. Persisting the
    // hash keeps the assignment stable without ever requiring plaintext keys.
    keyHash: text("key_hash").notNull(),
    assignedBy: text("assigned_by"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("guardrail_key_assignment_user_id_idx").on(table.userId),
    index("guardrail_key_assignment_guardrail_id_idx").on(table.guardrailId),
    uniqueIndex("guardrail_key_assignment_unique").on(
      table.guardrailId,
      table.keyHash,
    ),
  ],
);

export const guardrailMemberAssignment = pgTable(
  "guardrail_member_assignment",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    guardrailId: text("guardrail_id")
      .notNull()
      .references(() => guardrail.id, { onDelete: "cascade" }),
    memberUserId: text("member_user_id").notNull(),
    assignedBy: text("assigned_by"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("guardrail_member_assignment_user_id_idx").on(table.userId),
    index("guardrail_member_assignment_guardrail_id_idx").on(table.guardrailId),
    uniqueIndex("guardrail_member_assignment_unique").on(
      table.guardrailId,
      table.memberUserId,
    ),
  ],
);

export const preset = pgTable(
  "preset",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    description: text("description"),
    status: text("status").notNull().default("active"),
    designatedVersionId: text("designated_version_id"),
    statusUpdatedAt: timestamp("status_updated_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    index("preset_user_id_idx").on(table.userId),
    index("preset_workspace_id_idx").on(table.workspaceId),
    uniqueIndex("preset_user_slug_unique").on(table.userId, table.slug),
  ],
);

export const presetVersion = pgTable(
  "preset_version",
  {
    id: text("id").primaryKey(),
    presetId: text("preset_id")
      .notNull()
      .references(() => preset.id, { onDelete: "cascade" }),
    creatorId: text("creator_id").references(() => user.id, {
      onDelete: "set null",
    }),
    version: integer("version").notNull(),
    systemPrompt: text("system_prompt"),
    config: text("config").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    index("preset_version_preset_id_idx").on(table.presetId),
    uniqueIndex("preset_version_unique").on(table.presetId, table.version),
  ],
);

export const presetAuditEvent = pgTable(
  "preset_audit_event",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    actorApiKeyId: text("actor_api_key_id").references(() => apiKey.id, {
      onDelete: "set null",
    }),
    presetId: text("preset_id").references(() => preset.id, {
      onDelete: "set null",
    }),
    presetVersionId: text("preset_version_id").references(
      () => presetVersion.id,
      {
        onDelete: "set null",
      },
    ),
    action: text("action").notNull(),
    metadata: text("metadata"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("preset_audit_event_user_id_idx").on(table.userId),
    index("preset_audit_event_preset_id_idx").on(table.presetId),
  ],
);

export const billingCustomer = pgTable(
  "billing_customer",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .unique()
      .references(() => user.id, { onDelete: "restrict" }),
    stripeCustomerId: text("stripe_customer_id").notNull().unique(),
    stripeEnvironment: text("stripe_environment")
      .notNull()
      .default("legacy_unknown"),
    stripeDefaultPaymentMethodId: text("stripe_default_payment_method_id"),
    stripeSubscriptionId: text("stripe_subscription_id"),
    paymentMethodConfiguredAt: timestamp("payment_method_configured_at"),
    status: text("status").notNull().default("inactive"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    index("billing_customer_user_id_idx").on(table.userId),
    check(
      "billing_customer_stripe_environment_check",
      sql`${table.stripeEnvironment} IN ('test', 'live', 'legacy_unknown')`,
    ),
  ],
);

// Financial identity snapshots outlive API keys, credentials and ordinary
// usage retention. No ownership/usage cascade may erase these records.
export const inferenceBillingRequest = pgTable(
  "inference_billing_request",
  {
    id: text("id").primaryKey(),
    generationId: text("generation_id").notNull(),
    userId: text("user_id").notNull(),
    workspaceId: text("workspace_id"),
    apiKeyId: text("api_key_id"),
    apiSurface: text("api_surface")
      .$type<"chat" | "responses" | "embeddings">()
      .notNull(),
    authorizedPlatformChargeMicroUsd: integer(
      "authorized_platform_charge_micro_usd",
    ).notNull(),
    state: text("state")
      .$type<"open" | "pending_reconciliation" | "released" | "settled">()
      .notNull()
      .default("open"),
    settledPlatformChargeMicroUsd: integer("settled_platform_charge_micro_usd"),
    platformDispatchRisk: boolean("platform_dispatch_risk")
      .notNull()
      .default(false),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    closedAt: timestamp("closed_at"),
    reconciliationLeaseOwner: text("reconciliation_lease_owner"),
    reconciliationLeaseExpiresAt: timestamp("reconciliation_lease_expires_at"),
    reconciliationAttemptCount: integer("reconciliation_attempt_count")
      .notNull()
      .default(0),
    reconciliationMaxAttempts: integer("reconciliation_max_attempts")
      .notNull()
      .default(12),
    reconciliationStatus: text("reconciliation_status")
      .$type<"active" | "manual_review" | "complete">()
      .notNull()
      .default("active"),
    reconciliationFencingToken: text("reconciliation_fencing_token"),
    reconciliationNextAttemptAt: timestamp("reconciliation_next_attempt_at")
      .notNull()
      .defaultNow(),
    reconciliationLastError: text("reconciliation_last_error"),
  },
  (table) => [
    uniqueIndex("inference_billing_request_generation_unique").on(
      table.generationId,
    ),
    index("inference_billing_request_user_created_idx").on(
      table.userId,
      table.createdAt,
    ),
    index("inference_billing_request_unresolved_created_idx")
      .on(table.createdAt, table.id)
      .where(sql`${table.state} IN ('open', 'pending_reconciliation')`),
    index("inference_billing_request_reconciliation_due_idx")
      .on(table.reconciliationNextAttemptAt, table.createdAt, table.id)
      .where(
        sql`${table.state} IN ('open', 'pending_reconciliation') AND ${table.reconciliationStatus} = 'active'`,
      ),
    check(
      "inference_billing_request_identity_check",
      sql`
      length(btrim(${table.id})) > 0
      AND length(btrim(${table.generationId})) > 0
      AND length(btrim(${table.userId})) > 0
      AND ${table.apiSurface} IN ('chat', 'responses', 'embeddings')
      AND (${table.workspaceId} IS NULL OR length(btrim(${table.workspaceId})) > 0)
      AND (${table.apiKeyId} IS NULL OR length(btrim(${table.apiKeyId})) > 0)
    `,
    ),
    check(
      "inference_billing_request_charge_check",
      sql`
      ${table.authorizedPlatformChargeMicroUsd} >= 0
      AND (${table.settledPlatformChargeMicroUsd} IS NULL OR (
        ${table.settledPlatformChargeMicroUsd} >= 0
        AND ${table.settledPlatformChargeMicroUsd} <= ${table.authorizedPlatformChargeMicroUsd}
      ))
    `,
    ),
    check(
      "inference_billing_request_state_check",
      sql`
      (${table.state} IN ('open', 'pending_reconciliation')
        AND ${table.settledPlatformChargeMicroUsd} IS NULL AND ${table.closedAt} IS NULL)
      OR (${table.state} = 'settled'
        AND ${table.settledPlatformChargeMicroUsd} IS NOT NULL AND ${table.closedAt} IS NOT NULL)
      OR (${table.state} = 'released'
        AND ${table.settledPlatformChargeMicroUsd} = 0 AND ${table.closedAt} IS NOT NULL
        AND ${table.platformDispatchRisk} = false)
    `,
    ),
    check(
      "inference_billing_request_reconciliation_check",
      sql`
      ${table.reconciliationAttemptCount} >= 0
      AND ${table.reconciliationMaxAttempts} > 0
      AND ${table.reconciliationStatus} IN ('active', 'manual_review', 'complete')
      AND (
        (${table.reconciliationLeaseOwner} IS NULL
          AND ${table.reconciliationLeaseExpiresAt} IS NULL
          AND ${table.reconciliationFencingToken} IS NULL)
        OR (length(btrim(${table.reconciliationLeaseOwner})) > 0
          AND ${table.reconciliationLeaseExpiresAt} IS NOT NULL
          AND length(btrim(${table.reconciliationFencingToken})) > 0)
      )
    `,
    ),
  ],
);

export const inferenceBillingAttempt = pgTable(
  "inference_billing_attempt",
  {
    id: text("id").primaryKey(),
    billingRequestId: text("billing_request_id").notNull(),
    attemptIndex: integer("attempt_index").notNull(),
    modelId: text("model_id").notNull(),
    provider: text("provider").notNull(),
    // Immutable request-time attribution. Provider channel configuration may
    // be deleted later, so this snapshot deliberately has no configuration FK.
    providerChannelId: text("provider_channel_id"),
    upstreamModelId: text("upstream_model_id"),
    endpointRef: text("endpoint_ref"),
    fundingKind: text("funding_kind").$type<"platform" | "byok">().notNull(),
    byokCredentialId: text("byok_credential_id"),
    // Full pricing validation and immutable replay comparison belong to the
    // billing module; this JSON is the captured version, not a live catalog FK.
    priceSnapshot: jsonb("price_snapshot")
      .$type<UsagePriceVersion & { schemaVersion: 1 }>()
      .notNull(),
    state: text("state")
      .$type<"prepared" | "dispatched" | "failed" | "finalized" | "unknown">()
      .notNull()
      .default("prepared"),
    providerRequestId: text("provider_request_id"),
    upstreamCostMicroUsd: integer("upstream_cost_micro_usd"),
    upstreamCostEvidence: text("upstream_cost_evidence")
      .$type<"unknown" | "provider_reported" | "price_calculated">()
      .notNull()
      .default("unknown"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    closedAt: timestamp("closed_at"),
  },
  (table) => [
    foreignKey({
      name: "inference_billing_attempt_request_fk",
      columns: [table.billingRequestId],
      foreignColumns: [inferenceBillingRequest.id],
    }).onDelete("restrict"),
    uniqueIndex("inference_billing_attempt_request_sequence_unique").on(
      table.billingRequestId,
      table.attemptIndex,
    ),
    check(
      "inference_billing_attempt_identity_check",
      sql`
      length(btrim(${table.id})) > 0 AND ${table.attemptIndex} >= 0
      AND length(btrim(${table.modelId})) > 0 AND length(btrim(${table.provider})) > 0
    `,
    ),
    check(
      "inference_billing_attempt_provider_channel_id_check",
      sql`${table.providerChannelId} IS NULL OR length(btrim(${table.providerChannelId})) > 0`,
    ),
    check(
      "inference_billing_attempt_funding_check",
      sql`
      (${table.fundingKind} = 'platform' AND ${table.byokCredentialId} IS NULL)
      OR (${table.fundingKind} = 'byok' AND ${table.byokCredentialId} IS NOT NULL
        AND length(btrim(${table.byokCredentialId})) > 0)
    `,
    ),
    check(
      "inference_billing_attempt_price_snapshot_check",
      sql`(
      jsonb_typeof(${table.priceSnapshot}) = 'object'
      AND ${table.priceSnapshot}->'schemaVersion' = '1'::jsonb
      AND jsonb_typeof(${table.priceSnapshot}->'id') = 'string'
      AND length(btrim(${table.priceSnapshot}->>'id')) > 0
      AND ${table.priceSnapshot}->>'modelId' = ${table.modelId}
      AND ${table.priceSnapshot}->>'provider' = ${table.provider}
      AND jsonb_typeof(${table.priceSnapshot}->'upstreamPricing') = 'object'
      AND jsonb_typeof(${table.priceSnapshot}->'platformChargePricing') = 'object'
    ) IS TRUE`,
    ),
    check(
      "inference_billing_attempt_cost_check",
      sql`
      (${table.upstreamCostEvidence} = 'unknown' AND ${table.upstreamCostMicroUsd} IS NULL)
      OR (${table.upstreamCostEvidence} IN ('provider_reported', 'price_calculated')
        AND ${table.upstreamCostMicroUsd} IS NOT NULL AND ${table.upstreamCostMicroUsd} >= 0)
    `,
    ),
    check(
      "inference_billing_attempt_state_check",
      sql`
      (${table.state} IN ('prepared', 'dispatched') AND ${table.closedAt} IS NULL)
      OR (${table.state} = 'finalized' AND ${table.closedAt} IS NOT NULL
        AND ${table.upstreamCostMicroUsd} IS NOT NULL)
      OR (${table.state} = 'unknown' AND ${table.closedAt} IS NOT NULL)
      OR (${table.state} = 'failed' AND ${table.closedAt} IS NOT NULL
        AND ${table.upstreamCostMicroUsd} IS NULL)
    `,
    ),
  ],
);

export const creditWallet = pgTable(
  "credit_wallet",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .unique()
      .references(() => user.id, { onDelete: "restrict" }),
    balanceMicroUsd: integer("balance_micro_usd").notNull().default(0),
    testBalanceMicroUsd: integer("test_balance_micro_usd").notNull().default(0),
    // Quarantined funding is evidence only; inference never spends this column.
    legacyBalanceMicroUsd: bigint("legacy_balance_micro_usd", { mode: "number" })
      .notNull()
      .default(0),
    lowBalanceAlertMicroUsd: integer("low_balance_alert_micro_usd")
      .notNull()
      .default(1_000_000),
    autoTopUpEnabled: boolean("auto_top_up_enabled").notNull().default(false),
    autoTopUpAmountMicroUsd: integer("auto_top_up_amount_micro_usd")
      .notNull()
      .default(10_000_000),
    // Set when an off-session auto-top-up charge succeeds. The auto-top-up
    // engine treats a future value as an active cooldown so a burst of
    // low-balance debits cannot fan out into multiple Stripe charges.
    autoTopUpCooldownUntil: timestamp("auto_top_up_cooldown_until"),
    testAutoTopUpCooldownUntil: timestamp("test_auto_top_up_cooldown_until"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [index("credit_wallet_user_id_idx").on(table.userId)],
);

// Immutable cutover evidence survives deletion of the operational wallet/owner.
export const creditWalletEnvironmentCutover = pgTable(
  "credit_wallet_environment_cutover",
  {
    walletId: text("wallet_id").primaryKey(),
    userId: text("user_id").notNull(),
    originalBalanceMicroUsd: integer("original_balance_micro_usd").notNull(),
    verifiedLiveNetMicroUsd: bigint("verified_live_net_micro_usd", { mode: "number" }).notNull(),
    spendableBalanceMicroUsd: integer("spendable_balance_micro_usd").notNull(),
    quarantinedBalanceMicroUsd: bigint("quarantined_balance_micro_usd", { mode: "number" }).notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [check(
    "credit_wallet_environment_cutover_amount_check",
    sql`${table.quarantinedBalanceMicroUsd} >= 0 AND ${table.originalBalanceMicroUsd}::bigint = ${table.spendableBalanceMicroUsd}::bigint + ${table.quarantinedBalanceMicroUsd} AND ${table.spendableBalanceMicroUsd} <= ${table.verifiedLiveNetMicroUsd}`,
  )],
);

export const creditLedger = pgTable(
  "credit_ledger",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    // Financial snapshot: usage cleanup must not clear the debit identity.
    usageEventId: text("usage_event_id"),
    type: text("type").notNull(),
    billingEnvironment: text("billing_environment")
      .notNull()
      .default("live"),
    externalId: text("external_id").unique(),
    stripeCheckoutSessionId: text("stripe_checkout_session_id"),
    stripePaymentIntentId: text("stripe_payment_intent_id"),
    stripeInvoiceId: text("stripe_invoice_id"),
    stripeReceiptUrl: text("stripe_receipt_url"),
    amountMicroUsd: integer("amount_micro_usd").notNull(),
    balanceAfterMicroUsd: integer("balance_after_micro_usd").notNull(),
    description: text("description"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("credit_ledger_user_id_idx").on(table.userId),
    uniqueIndex("credit_ledger_one_usage_debit")
      .on(table.usageEventId)
      .where(
        sql`${table.type} = 'debit' AND ${table.usageEventId} IS NOT NULL`,
      ),
    check(
      "credit_ledger_billing_environment_check",
      sql`${table.billingEnvironment} IN ('test', 'live', 'legacy_unknown')`,
    ),
  ],
);

export const stripeWebhookEvent = pgTable(
  "stripe_webhook_event",
  {
    // Stripe retries webhooks, so the Stripe event id is the natural
    // idempotency key for safely processing billing side effects once.
    id: text("id").primaryKey(),
    stripeEventId: text("stripe_event_id").notNull(),
    billingEnvironment: text("billing_environment").notNull(),
    livemode: boolean("livemode"),
    type: text("type").notNull(),
    status: text("status").notNull().default("processing"),
    errorMessage: text("error_message"),
    processingToken: text("processing_token"),
    processingLeaseExpiresAt: timestamp("processing_lease_expires_at", { withTimezone: true }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    processedAt: timestamp("processed_at"),
  },
  (table) => [
    index("stripe_webhook_event_type_idx").on(table.type),
    uniqueIndex("stripe_webhook_event_environment_event_unique").on(
      table.billingEnvironment,
      table.stripeEventId,
    ),
    check(
      "stripe_webhook_event_environment_check",
      sql`${table.billingEnvironment} IN ('test', 'live', 'legacy_unknown')`,
    ),
    check(
      "stripe_webhook_event_mode_check",
      sql`(${table.billingEnvironment} = 'legacy_unknown' AND ${table.livemode} IS NULL) OR (${table.billingEnvironment} IN ('test', 'live') AND ${table.livemode} = (${table.billingEnvironment} = 'live'))`,
    ),
  ],
);

export const supportActionLog = pgTable(
  "support_action_log",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    actorApiKeyId: text("actor_api_key_id").references(() => apiKey.id, {
      onDelete: "set null",
    }),
    authType: text("auth_type").notNull(),
    category: text("category").notNull(),
    severity: text("severity").notNull(),
    supportAction: text("support_action"),
    action: text("action").notNull(),
    applyStatus: text("apply_status").notNull(),
    dryRun: boolean("dry_run").notNull().default(true),
    requestItemRank: integer("request_item_rank").notNull(),
    queueName: text("queue_name").notNull(),
    operatorNote: text("operator_note"),
    evidenceHrefs: text("evidence_hrefs"),
    requiredEvidenceHrefs: text("required_evidence_hrefs"),
    missingRequiredEvidenceHrefs: text("missing_required_evidence_hrefs"),
    auditVerificationHref: text("audit_verification_href"),
    auditVerificationStatus: text("audit_verification_status").notNull(),
    receiptJson: text("receipt_json").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("support_action_log_user_id_idx").on(table.userId),
    index("support_action_log_created_at_idx").on(table.createdAt),
    index("support_action_log_support_action_idx").on(table.supportAction),
    index("support_action_log_apply_status_idx").on(table.applyStatus),
  ],
);

export const supportCloseoutLog = pgTable(
  "support_closeout_log",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    actorApiKeyId: text("actor_api_key_id").references(() => apiKey.id, {
      onDelete: "set null",
    }),
    authType: text("auth_type").notNull(),
    actionLogId: text("action_log_id")
      .notNull()
      .references(() => supportActionLog.id, { onDelete: "cascade" }),
    closeoutAction: text("closeout_action").notNull(),
    closeoutStatus: text("closeout_status").notNull(),
    closeTicketAllowed: boolean("close_ticket_allowed")
      .notNull()
      .default(false),
    appliedStatus: text("applied_status").notNull(),
    blockedReasons: text("blocked_reasons"),
    evidenceHrefs: text("evidence_hrefs"),
    operatorNote: text("operator_note"),
    requestJson: text("request_json").notNull(),
    readinessJson: text("readiness_json").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("support_closeout_log_user_id_idx").on(table.userId),
    index("support_closeout_log_action_log_id_idx").on(table.actionLogId),
    index("support_closeout_log_created_at_idx").on(table.createdAt),
    index("support_closeout_log_status_idx").on(table.appliedStatus),
  ],
);

export const providerCredential = pgTable(
  "provider_credential",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    name: text("name").notNull(),
    keyPrefix: text("key_prefix").notNull(),
    keyLast4: text("key_last4").notNull(),
    allowedApiKeyHashes: text("allowed_api_key_hashes"),
    allowedModels: text("allowed_models"),
    allowedUserIds: text("allowed_user_ids"),
    disabledAt: timestamp("disabled_at"),
    encryptedKey: text("encrypted_key").notNull(),
    encryptionIv: text("encryption_iv").notNull(),
    encryptionTag: text("encryption_tag").notNull(),
    isFallback: boolean("is_fallback").notNull().default(false),
    sortOrder: integer("sort_order").notNull().default(0),
    workspaceId: text("workspace_id"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    lastUsedAt: timestamp("last_used_at"),
    revokedAt: timestamp("revoked_at"),
  },
  (table) => [index("provider_credential_user_id_idx").on(table.userId)],
);

export const sub2apiManagedAccount = pgTable('sub2api_managed_account', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  environment: text('environment').$type<'test' | 'live'>().notNull(),
  instanceId: text('instance_id').notNull(),
  origin: text('origin').notNull(),
  groupId: integer('group_id').notNull(),
  coreUserId: integer('core_user_id'),
  coreEmail: text('core_email').notNull(),
  passwordEncrypted: text('password_encrypted').notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, table => [
  uniqueIndex('sub2api_managed_account_user_env_idx').on(table.userId, table.environment),
  uniqueIndex('sub2api_managed_account_core_user_idx').on(table.instanceId, table.coreUserId),
  uniqueIndex('sub2api_managed_account_core_email_idx').on(table.instanceId, table.coreEmail),
])

export const sub2apiManagedKey = pgTable('sub2api_managed_key', {
  id: text('id').primaryKey(),
  accountId: text('account_id').notNull().references(() => sub2apiManagedAccount.id),
  apiKeyId: text('api_key_id').notNull(),
  coreKeyId: integer('core_key_id'),
  keyEncrypted: text('key_encrypted').notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, table => [
  uniqueIndex('sub2api_managed_key_local_idx').on(table.accountId, table.apiKeyId),
  uniqueIndex('sub2api_managed_key_core_idx').on(table.accountId, table.coreKeyId),
])

export const providerChannel = pgTable(
  "provider_channel",
  {
    id: text("id").primaryKey(),
    provider: text("provider").notNull(),
    name: text("name").notNull(),
    status: text("status").notNull().default("enabled"),
    routingGroup: text("routing_group").notNull().default("default"),
    priority: integer("priority").notNull().default(100),
    weight: integer("weight").notNull().default(100),
    baseUrl: text("base_url"),
    keyReference: text("key_reference"),
    supportedModels: text("supported_models"),
    regions: text("regions"),
    dataPolicy: text("data_policy").notNull().default("standard"),
    supportsStreaming: boolean("supports_streaming").notNull().default(false),
    supportsStructuredOutputs: boolean("supports_structured_outputs")
      .notNull()
      .default(false),
    supportsTools: boolean("supports_tools").notNull().default(false),
    failureCount: integer("failure_count").notNull().default(0),
    lastErrorMessage: text("last_error_message"),
    lastHealthyAt: timestamp("last_healthy_at"),
    disabledAt: timestamp("disabled_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    index("provider_channel_provider_idx").on(table.provider),
    index("provider_channel_status_idx").on(table.status),
    index("provider_channel_routing_group_idx").on(table.routingGroup),
  ],
);

export const fusionRun = pgTable(
  "fusion_run",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    prompt: text("prompt").notNull(),
    selectedModels: text("selected_models").notNull(),
    fuserModel: text("fuser_model").notNull(),
    preset: text("preset").notNull(),
    candidatesJson: text("candidates_json").notNull(),
    fusedJson: text("fused_json").notNull(),
    degradationReason: text("degradation_reason"),
    status: text("status").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    index("fusion_run_user_workspace_updated_at_idx").on(
      table.userId,
      table.workspaceId,
      table.updatedAt,
    ),
    index("fusion_run_workspace_status_idx").on(
      table.workspaceId,
      table.status,
    ),
  ],
);
