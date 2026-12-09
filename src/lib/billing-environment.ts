export const BILLING_ENVIRONMENTS = ["test", "live"] as const;

export type BillingEnvironment = (typeof BILLING_ENVIRONMENTS)[number];

export type StripeBillingIdentity = {
  environment: BillingEnvironment;
  livemode: boolean;
};

export function resolveStripeBillingIdentity(input: {
  environment?: string;
  secretKey?: string;
}): StripeBillingIdentity | null {
  const secretKey = input.secretKey?.trim();
  const configuredEnvironment = input.environment?.trim();

  if (!secretKey && !configuredEnvironment) {
    return null;
  }
  if (!secretKey || !configuredEnvironment) {
    throw new Error(
      "BILLING_ENVIRONMENT and STRIPE_SECRET_KEY must be configured together.",
    );
  }
  if (!isBillingEnvironment(configuredEnvironment)) {
    throw new Error('BILLING_ENVIRONMENT must be exactly "test" or "live".');
  }

  const keyEnvironment = secretKey.startsWith("sk_test_")
    ? "test"
    : secretKey.startsWith("sk_live_")
      ? "live"
      : null;
  if (!keyEnvironment) {
    throw new Error(
      "STRIPE_SECRET_KEY must be a Stripe test or live secret key with an identifiable mode.",
    );
  }
  if (keyEnvironment !== configuredEnvironment) {
    throw new Error(
      `BILLING_ENVIRONMENT=${configuredEnvironment} does not match the Stripe ${keyEnvironment} key.`,
    );
  }

  return {
    environment: configuredEnvironment,
    livemode: configuredEnvironment === "live",
  };
}

export function assertStripeObjectEnvironment(
  identity: StripeBillingIdentity,
  input: { livemode: boolean; metadata?: Record<string, string> | null },
) {
  if (input.livemode !== identity.livemode) {
    throw new Error("Stripe object mode does not match BILLING_ENVIRONMENT.");
  }
  const metadataEnvironment = input.metadata?.billingEnvironment;
  if (metadataEnvironment && metadataEnvironment !== identity.environment) {
    throw new Error("Stripe object billingEnvironment metadata does not match.");
  }
}

export function buildBillingEnvironmentScopedId(
  environment: BillingEnvironment,
  externalId: string,
) {
  const normalized = externalId.trim();
  if (!normalized) {
    throw new Error("Billing external id is required.");
  }
  return `stripe:${environment}:${normalized}`;
}

export function resolveStripeAdjustmentUserId(input: {
  ledgerUserId?: string | null;
  metadataUserId?: string | null;
}) {
  return input.ledgerUserId?.trim() || input.metadataUserId?.trim() || null;
}

export function requireStripeAdjustmentUserId(
  input: Parameters<typeof resolveStripeAdjustmentUserId>[0],
  reference: string,
) {
  const userId = resolveStripeAdjustmentUserId(input);
  if (!userId) {
    throw new Error(`Stripe ${reference} is pending its payment ledger entry.`);
  }
  return userId;
}

export function isBillingEnvironment(value: string): value is BillingEnvironment {
  return BILLING_ENVIRONMENTS.includes(value as BillingEnvironment);
}

export function resolveBillingBalanceView(
  identity: StripeBillingIdentity | null,
  wallet: { balanceMicroUsd: number; testBalanceMicroUsd: number },
) {
  const environment = identity?.environment ?? "live";
  return {
    balanceMicroUsd:
      environment === "test"
        ? wallet.testBalanceMicroUsd
        : wallet.balanceMicroUsd,
    billingEnvironment: environment,
    stripeConfigured: identity !== null,
  };
}
