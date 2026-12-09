// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  BYOK_FREE_MONTHLY_REQUESTS,
  BYOK_PLATFORM_FEE_RATE,
} from "#/lib/byok-platform-fee";
import { PricingPage } from "./PricingPage";

const i18n = vi.hoisted(() => ({ locale: "en" as "en" | "zh-CN" }));
vi.mock("#/lib/i18n", () => ({ useI18n: () => ({ ...i18n, t: (key: string) => key }) }));
afterEach(() => {
  cleanup();
  i18n.locale = "en";
});

describe("Pricing comparison and FAQ", () => {
  it("keeps BYOK fees separate from credit top-ups and does not sell unavailable enterprise entitlements", () => {
    const { container } = render(<PricingPage />);
    const fees = container.querySelector('[data-pricing-feature="fees"]')!;
    expect(fees.textContent).toContain("No separate top-up fee");
    expect(fees.textContent).not.toContain(`${BYOK_PLATFORM_FEE_RATE * 100}%`);
    const byok = container.querySelector('[data-pricing-feature="byok"]')!;
    expect(byok.textContent).toContain(
      new Intl.NumberFormat("en").format(BYOK_FREE_MONTHLY_REQUESTS),
    );
    expect(byok.textContent).toContain(
      `${BYOK_PLATFORM_FEE_RATE * 100}% of provider cost`,
    );
    expect(screen.getAllByText("Not yet offered")).toHaveLength(2);
    const sla = container.querySelector('[data-pricing-feature="sla"]')!;
    expect(sla.querySelectorAll(".price-yes")).toHaveLength(0);
    expect(
      screen.getByRole("link", { name: "Buy Credits" }).getAttribute("href"),
    ).toBe("/dashboard?locale=en#credits");
  });
  it("links discovery resources to usable local pages", () => {
    render(<PricingPage />);
    for (const path of ['/playground', '/examples', '/api-reference']) {
      expect(document.querySelector(`a[href="${path}?locale=en"]`)).toBeTruthy();
    }
  });
  it("starts all 24 questions collapsed and lets each question expand independently", () => {
    const { container } = render(<PricingPage />);
    const questions = container.querySelectorAll("details");
    expect(questions).toHaveLength(24);
    expect(container.querySelectorAll("details[open]")).toHaveLength(0);
    fireEvent.click(screen.getByText("How does pricing work?"));
    expect(questions[0].hasAttribute("open")).toBe(true);
    expect(container.querySelectorAll("details[open]")).toHaveLength(1);
    fireEvent.click(screen.getByText("Are there any platform fees?"));
    expect(container.querySelectorAll("details[open]")).toHaveLength(2);
    fireEvent.click(screen.getByText("How does pricing work?"));
    expect(questions[0].hasAttribute("open")).toBe(false);
    expect(questions[1].hasAttribute("open")).toBe(true);
  });
  it("keeps Chinese pricing, answers, and action destinations localized", () => {
    i18n.locale = "zh-CN";
    const { container } = render(<PricingPage />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("价格");
    expect(
      screen.getByRole("link", { name: "购买额度" }).getAttribute("href"),
    ).toBe("/dashboard?locale=zh-CN#credits");
    expect(container.querySelectorAll(".price-faq-group")).toHaveLength(6);
    expect(screen.getByText("是否收取平台费？")).toBeTruthy();
    expect(
      container
        .querySelector('[data-pricing-feature="management"] a')
        ?.getAttribute("href"),
    ).toBe("/dashboard?locale=zh-CN#mgmt-keys");
  });
});
