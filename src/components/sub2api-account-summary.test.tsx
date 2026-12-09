// @vitest-environment jsdom
import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ getAccountSummary: vi.fn() }));

vi.mock("#/lib/sub2api-user-auth", () => ({
  Sub2ApiAuthError: class extends Error {
    code = "core_summary_failed";
  },
  sub2ApiUserAuthClient: { getAccountSummary: mocks.getAccountSummary },
}));
vi.mock("#/lib/i18n", () => ({
  useI18n: () => ({ t: (key: string) => key }),
}));

import { Sub2ApiAccountSummary } from "./sub2api-account-summary";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("Sub2ApiAccountSummary", () => {
  it("explains that connected Chat is disabled without claiming the account is ready", async () => {
    mocks.getAccountSummary.mockResolvedValue({
      connected: true,
      source: "sub2api",
      capturedAt: "2026-09-18T00:00:00.000Z",
      account: {
        id: 41,
        email: "preview@example.invalid",
        status: "active",
        balance: 0,
        concurrency: 1,
        allowedGroups: [1, 2],
      },
      routing: {
        enabled: false,
        providers: ["anthropic", "openai"],
        status: "disabled",
        supplierStatus: "requires_admin_verification",
      },
    });

    const view = render(<Sub2ApiAccountSummary />);

    await waitFor(() => {
      expect(
        view.container.querySelector("[data-sub2api-routing-status]")
          ?.textContent,
      ).toContain("sub2apiSummary.routingDisabled");
    });
    expect(view.container.textContent).toContain("Anthropic · OpenAI");
    expect(view.container.textContent).toContain(
      "sub2apiSummary.supplierVerificationRequired",
    );
  });
});
