/** Old saved error messages include diagnostics; summarize them without rewriting history. */
export function chatErrorSummary(content: string, t: (key: string) => string) {
  const code = content.match(/(?:Error code|Code|错误码):\s*([a-z_]+)/i)?.[1];
  const kind =
    code === "provider_not_configured"
      ? "provider_not_configured"
      : code === "upstream_auth_failed" || code === "invalid_api_key"
        ? "api_key_invalid"
        : code === "model_not_found" || code === "model_not_allowed"
          ? "model_scope"
          : code === "rate_limit_exceeded"
            ? "rate_limited"
            : "unknown";
  return t(`chat.consumerFailureBody.${kind}`);
}

export function isChatBillingFailure(failure: {
  error_code: string;
  http_status: number;
}) {
  const code = failure.error_code.toLowerCase();
  if (code === "provider_not_configured" || code === "upstream_auth_failed")
    return false;
  return (
    failure.http_status === 402 ||
    /credit|budget|quota|payment_required/.test(code)
  );
}

export function isInsufficientChatCredits(
  failure: { error_code: string } | null,
) {
  return failure?.error_code === "insufficient_credits";
}

export function isFreeChatModel(model: {
  id?: string;
  upstreamModel?: string;
  provider: string;
  pricing: { inputPerMillionUsd: number; outputPerMillionUsd: number };
}) {
  // The virtual auto-router has zero placeholder prices, not free inference.
  return (
    model.provider !== "gateway" &&
    model.id !== "gateway/auto" &&
    model.id !== "openrouter/auto" &&
    model.upstreamModel !== "openrouter/auto" &&
    model.pricing.inputPerMillionUsd === 0 &&
    model.pricing.outputPerMillionUsd === 0
  );
}
