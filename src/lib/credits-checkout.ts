import type Stripe from "stripe";
import type { BillingEnvironment } from "./billing-environment";

export type CreditsCheckoutInput = {
  mode: "setup" | "payment";
  amountUsd: number;
  crypto: boolean;
  hosted?: boolean;
};

export function buildHostedPaymentMethodSetupParams(input: {
  cancelUrl: string;
  customerId: string;
  environment: BillingEnvironment;
  purpose: "auto_top_up_payment_method" | "onboarding_wizard_payment_method";
  successUrl: string;
  userId: string;
}): Stripe.Checkout.SessionCreateParams {
  return {
    cancel_url: input.cancelUrl,
    currency: "usd",
    customer: input.customerId,
    metadata: {
      billingEnvironment: input.environment,
      purpose: input.purpose,
      userId: input.userId,
    },
    mode: "setup",
    success_url: input.successUrl,
  };
}

export function buildCreditsCheckoutParams(
  input: CreditsCheckoutInput & {
    customerId: string;
    userId: string;
    environment: BillingEnvironment;
    appUrl: string;
  },
): Stripe.Checkout.SessionCreateParams {
  if (
    !Number.isSafeInteger(input.amountUsd) ||
    input.amountUsd < 5 ||
    input.amountUsd > 10000
  )
    throw new Error("Amount must be a whole number between 5 and 10000 USD.");
  if (input.mode === "setup" && input.crypto)
    throw new Error("Crypto cannot be saved for automatic charging.");
  const metadata = {
    billingEnvironment: input.environment,
    userId: input.userId,
  };
  const shared: Stripe.Checkout.SessionCreateParams = {
    customer: input.customerId,
    ...(input.hosted
      ? {
          ui_mode: "hosted_page" as const,
          success_url: `${input.appUrl}/dashboard?payment=${input.mode}#credits`,
          cancel_url: `${input.appUrl}/dashboard#credits`,
        }
      : {
          ui_mode: "elements" as const,
          return_url: `${input.appUrl}/dashboard?payment=${input.mode}#credits`,
        }),
    mode: input.mode,
    metadata:
      input.mode === "setup"
        ? { ...metadata, purpose: "auto_top_up_payment_method" }
        : { ...metadata, creditsMicroUsd: String(input.amountUsd * 1_000_000) },
  };
  if (input.mode === "setup")
    return {
      ...shared,
      currency: "usd",
      payment_method_types: ["card", "link"],
    };
  return {
    ...shared,
    ...(input.crypto ? { payment_method_types: ["crypto"] as const } : {}),
    line_items: [
      {
        price_data: {
          currency: "usd",
          product_data: { name: `$${input.amountUsd} WheelRouter credits` },
          unit_amount: input.amountUsd * 100,
        },
        quantity: 1,
      },
    ],
    payment_intent_data: {
      metadata: {
        ...metadata,
        creditsMicroUsd: String(input.amountUsd * 1_000_000),
      },
    },
  };
}
