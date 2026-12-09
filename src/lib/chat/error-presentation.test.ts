import { describe, expect, it } from "vitest";
import {
  chatErrorSummary,
  isChatBillingFailure,
  isInsufficientChatCredits,
  isFreeChatModel,
} from "./error-presentation";

describe("Chat error presentation", () => {
  it("opens the credit dialog only for a confirmed platform credit error", () => {
    expect(
      isInsufficientChatCredits({ error_code: "insufficient_credits" }),
    ).toBe(true);
    expect(
      isInsufficientChatCredits({ error_code: "provider_not_configured" }),
    ).toBe(false);
    expect(
      isInsufficientChatCredits({ error_code: "provider_payment_required" }),
    ).toBe(false);
    expect(isInsufficientChatCredits(null)).toBe(false);
  });
  it("excludes placeholder routing prices and paid models from the free list", () => {
    const pricing = { inputPerMillionUsd: 0, outputPerMillionUsd: 0 };
    expect(isFreeChatModel({ provider: "openrouter", pricing })).toBe(true);
    expect(isFreeChatModel({ provider: "gateway", pricing })).toBe(false);
    expect(isFreeChatModel({ provider: "openrouter", id: "openrouter/auto", pricing })).toBe(false);
    expect(isFreeChatModel({ provider: "openrouter", upstreamModel: "openrouter/auto", pricing })).toBe(false);
    expect(
      isFreeChatModel({
        provider: "openrouter",
        pricing: { ...pricing, outputPerMillionUsd: 1 },
      }),
    ).toBe(false);
  });
  it("explains missing configuration without blaming an expired key", () => {
    expect(
      chatErrorSummary(
        "服务商运行时未配置\n\n错误码: provider_not_configured\n\n错误信息: GEMINI_API_KEY is not configured on this gateway.",
        (key) => key,
      ),
    ).toBe("chat.consumerFailureBody.provider_not_configured");
  });
  it("does not recommend credits for missing provider configuration", () => {
    expect(
      isChatBillingFailure({
        error_code: "provider_not_configured",
        http_status: 503,
      }),
    ).toBe(false);
    expect(
      isChatBillingFailure({
        error_code: "upstream_auth_failed",
        http_status: 401,
      }),
    ).toBe(false);
    expect(
      isChatBillingFailure({
        error_code: "insufficient_credits",
        http_status: 402,
      }),
    ).toBe(true);
    expect(
      isChatBillingFailure({
        error_code: "workspace_budget_exceeded",
        http_status: 429,
      }),
    ).toBe(true);
  });
});
