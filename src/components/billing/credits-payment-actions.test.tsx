// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeAll, expect, it, vi } from "vitest";
const api = vi.hoisted(() => ({
  checkout: vi.fn(),
  save: vi.fn(),
  loadStripe: vi.fn(),
}));
vi.mock("@stripe/stripe-js/pure", () => ({ loadStripe: api.loadStripe }));
vi.mock("#/lib/billing", () => ({ createCreditsCheckout: api.checkout }));
vi.mock("#/lib/credits", () => ({ updateCreditWalletControls: api.save }));
const translate = (key: string) => key;
vi.mock("#/lib/i18n", () => ({
  useI18n: () => ({ t: translate, locale: "en" }),
}));
import {
  CreditsPaymentActions,
  StripeCheckoutForm,
} from "./credits-payment-actions";
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
const wallet = {
  autoTopUpEnabled: false,
  autoTopUpAmountMicroUsd: 10000000,
  lowBalanceAlertMicroUsd: 2000000,
};

function mockCompletedEmbeddedCheckout() {
  const mount = vi.fn();
  const confirm = vi.fn().mockResolvedValue({
    type: "success",
    session: { status: { type: "complete", paymentStatus: "paid" } },
  });
  api.checkout.mockResolvedValue({
    publishableKey: "pk_test_fixture",
    clientSecret: "fixture_checkout",
  });
  api.loadStripe.mockResolvedValue({
    initCheckoutElementsSdk: () => ({
      loadActions: async () => ({
        type: "success",
        actions: {
          confirm,
          getSession: () => ({ canConfirm: true, livemode: false }),
        },
      }),
      createPaymentElement: () => ({
        mount,
        destroy: vi.fn(),
        on: (event: string, callback: () => void) => {
          if (event === "ready") callback();
        },
      }),
      on: vi.fn(),
    }),
  });
  return { confirm, mount };
}

async function completeEmbeddedPayment() {
  fireEvent.click(screen.getByRole("button", { name: "creditsFlow.add" }));
  fireEvent.click(
    screen.getByRole("button", { name: "creditsFlow.continue" }),
  );
  fireEvent.click(
    await screen.findByRole("button", { name: "creditsFlow.purchase" }),
  );
}
it("requires payment setup before showing auto-charge settings and reports missing configuration honestly", async () => {
  api.checkout.mockResolvedValue({ error: "payment_not_configured" });
  render(
    <CreditsPaymentActions
      wallet={wallet}
      paymentMethodConfigured={false}
      onRefresh={async () => {}}
    />,
  );
  expect(
    screen.queryByText("dashboard.billingCreditsAutoTopUpEnable"),
  ).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "creditsFlow.add" }));
  await screen.findByText("creditsFlow.payment_not_configured");
  expect(
    screen.queryByRole("button", { name: "creditsFlow.retry" }),
  ).toBeNull();
  expect(api.checkout).toHaveBeenCalledWith({
    data: { mode: "setup", amountUsd: 10, crypto: false },
  });
  expect(screen.queryByPlaceholderText(/1234/)).toBeNull();
  fireEvent.click(screen.getByRole("switch", { name: "creditsFlow.oneTime" }));
});
it("validates the purchase amount before starting a payment session", async () => {
  api.checkout.mockResolvedValue({ error: "payment_not_configured" });
  render(
    <CreditsPaymentActions
      wallet={wallet}
      paymentMethodConfigured
      onRefresh={async () => {}}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "creditsFlow.add" }));
  const amount = screen.getByRole("spinbutton", { name: "creditsFlow.amount" });
  fireEvent.change(amount, { target: { value: "0" } });
  expect(
    screen
      .getByRole("button", { name: "creditsFlow.continue" })
      .hasAttribute("disabled"),
  ).toBe(true);
  fireEvent.change(amount, { target: { value: "25" } });
  fireEvent.click(screen.getByRole("button", { name: "creditsFlow.continue" }));
  await waitFor(() =>
    expect(api.checkout).toHaveBeenCalledWith({
      data: { mode: "payment", amountUsd: 25, crypto: false },
    }),
  );
});
it("saves auto top-up and its real balance threshold together", async () => {
  api.save.mockResolvedValue({});
  const refresh = vi.fn(async () => {});
  render(
    <CreditsPaymentActions
      wallet={wallet}
      paymentMethodConfigured
      onRefresh={refresh}
    />,
  );
  fireEvent.click(
    screen.getByRole("switch", {
      name: "dashboard.billingCreditsAutoTopUpEnable",
    }),
  );
  fireEvent.click(
    screen.getByRole("button", { name: "dashboard.billingCreditsSave" }),
  );
  await waitFor(() =>
    expect(api.save).toHaveBeenCalledWith({
      data: {
        autoTopUpEnabled: true,
        autoTopUpAmountUsd: "10",
        lowBalanceAlertUsd: "2",
      },
    }),
  );
  expect(refresh).toHaveBeenCalled();
});

it("resynchronizes auto top-up controls after the wallet refreshes", () => {
  const view = render(
    <CreditsPaymentActions
      wallet={wallet}
      paymentMethodConfigured
      onRefresh={async () => {}}
    />,
  );

  view.rerender(
    <CreditsPaymentActions
      wallet={{
        autoTopUpEnabled: true,
        autoTopUpAmountMicroUsd: 25_000_000,
        lowBalanceAlertMicroUsd: 5_000_000,
      }}
      paymentMethodConfigured
      onRefresh={async () => {}}
    />,
  );

  expect(
    (screen.getByRole("switch", {
      name: "dashboard.billingCreditsAutoTopUpEnable",
    }) as HTMLInputElement).checked,
  ).toBe(true);
  expect(
    (screen.getByRole("spinbutton", {
      name: "creditsFlow.threshold",
    }) as HTMLInputElement).value,
  ).toBe("5");
  expect(
    (screen.getByRole("spinbutton", {
      name: "dashboard.billingCreditsAutoTopUpAmount",
    }) as HTMLInputElement).value,
  ).toBe("25");
});

it("leaves wallet refresh untouched when payment setup fails", async () => {
  api.checkout.mockRejectedValue(new Error("network"));
  const refresh = vi.fn(async () => {});
  render(
    <CreditsPaymentActions
      wallet={wallet}
      paymentMethodConfigured={false}
      onRefresh={refresh}
    />,
  );
  fireEvent.click(
    screen.getByRole("button", { name: "creditsFlow.addMethod" }),
  );
  await screen.findByText("creditsFlow.payment_unavailable");
  expect(
    screen.getByRole("button", { name: "creditsFlow.retry" }),
  ).toBeDefined();
  expect(refresh).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "profileSummary.close" }));
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("refreshes payment status exactly once after checkout completes", async () => {
  const { confirm } = mockCompletedEmbeddedCheckout();
  const refresh = vi.fn(async () => {});
  render(
    <CreditsPaymentActions
      wallet={wallet}
      paymentMethodConfigured
      onRefresh={refresh}
    />,
  );

  await completeEmbeddedPayment();

  await waitFor(() =>
    expect(
      document.querySelector('[data-billing-payment-recovery="ready"]'),
    ).not.toBeNull(),
  );
  expect(screen.getByText("creditsFlow.paymentStatusReady")).toBeDefined();
  expect(refresh).toHaveBeenCalledOnce();
  expect(api.checkout).toHaveBeenCalledOnce();
  expect(confirm).toHaveBeenCalledOnce();
});

it("recovers a failed status refresh without retrying checkout or payment", async () => {
  const { confirm } = mockCompletedEmbeddedCheckout();
  let resolveRetry: (() => void) | undefined;
  const refresh = vi
    .fn<() => Promise<void>>()
    .mockRejectedValueOnce(new Error("private refresh failure"))
    .mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resolveRetry = resolve;
        }),
    );
  render(
    <CreditsPaymentActions
      wallet={wallet}
      paymentMethodConfigured
      onRefresh={refresh}
    />,
  );

  await completeEmbeddedPayment();

  await waitFor(() =>
    expect(
      document.querySelector('[data-billing-payment-recovery="failed"]'),
    ).not.toBeNull(),
  );
  expect(screen.getByText("creditsFlow.paymentStatusFailed")).toBeDefined();
  expect(screen.queryByText("private refresh failure")).toBeNull();
  const retry = screen.getByRole("button", {
    name: "creditsFlow.checkPaymentStatus",
  });

  fireEvent.click(retry);

  await waitFor(() =>
    expect(
      document.querySelector('[data-billing-payment-recovery="pending"]'),
    ).not.toBeNull(),
  );
  expect((retry as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(retry);
  expect(refresh).toHaveBeenCalledTimes(2);
  expect(api.checkout).toHaveBeenCalledOnce();
  expect(confirm).toHaveBeenCalledOnce();

  await act(async () => resolveRetry?.());

  await waitFor(() =>
    expect(
      document.querySelector('[data-billing-payment-recovery="ready"]'),
    ).not.toBeNull(),
  );
  expect(screen.getByText("creditsFlow.paymentStatusReady")).toBeDefined();
  expect(refresh).toHaveBeenCalledTimes(2);
  expect(api.checkout).toHaveBeenCalledOnce();
  expect(confirm).toHaveBeenCalledOnce();
});

it("mounts tabbed provider fields, reports confirm errors and refreshes only after completion", async () => {
  api.checkout.mockResolvedValue({
    publishableKey: "pk_test_fixture",
    clientSecret: "fixture_checkout",
  });
  const mount = vi.fn();
  const destroy = vi.fn();
  const confirm = vi
    .fn()
    .mockResolvedValueOnce({
      type: "error",
      error: { message: "Card declined" },
    })
    .mockResolvedValueOnce({
      type: "success",
      session: { status: { type: "complete", paymentStatus: "paid" } },
    });
  const createPaymentElement = vi.fn(() => ({
    mount,
    destroy,
    on: (event: string, callback: () => void) => {
      if (event === "ready") callback();
    },
  }));
  const initCheckoutElementsSdk = vi.fn(() => ({
    loadActions: async () => ({
      type: "success",
      actions: {
        confirm,
        getSession: () => ({ canConfirm: true, livemode: false }),
      },
    }),
    createPaymentElement,
    on: vi.fn(),
  }));
  api.loadStripe.mockResolvedValue({ initCheckoutElementsSdk });
  const complete = vi.fn();
  const view = render(
    <StripeCheckoutForm
      mode="payment"
      amountUsd={25}
      crypto={false}
      onComplete={complete}
    />,
  );
  await waitFor(() =>
    expect(mount).toHaveBeenCalledWith(expect.any(HTMLElement)),
  );
  expect(createPaymentElement).toHaveBeenCalledWith(
    expect.objectContaining({
      layout: "tabs",
      wallets: { googlePay: "auto", applePay: "auto", link: "auto" },
    }),
  );
  expect(complete).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "creditsFlow.purchase" }));
  await screen.findByText("Card declined");
  expect(complete).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "creditsFlow.purchase" }));
  await waitFor(() => expect(complete).toHaveBeenCalledOnce());
  expect(confirm).toHaveBeenCalledWith({ redirect: "if_required" });
  view.unmount();
  expect(destroy).toHaveBeenCalledOnce();
});

it("ignores delayed provider initialization after the dialog closes", async () => {
  let resolve: (value: unknown) => void = () => {};
  api.checkout.mockReturnValue(
    new Promise((r) => {
      resolve = r;
    }),
  );
  const view = render(
    <StripeCheckoutForm
      mode="setup"
      amountUsd={10}
      crypto={false}
      onComplete={vi.fn()}
    />,
  );
  view.unmount();
  resolve({
    publishableKey: "pk_test_fixture",
    clientSecret: "fixture_checkout",
  });
  await Promise.resolve();
  expect(api.loadStripe).not.toHaveBeenCalled();
});

it("explains unsupported crypto without offering an ineffective retry or reporting completion", async () => {
  api.checkout.mockResolvedValue({ error: "crypto_not_available" });
  const complete = vi.fn();
  render(
    <StripeCheckoutForm
      mode="payment"
      amountUsd={10}
      crypto
      onComplete={complete}
    />,
  );
  await screen.findByText("creditsFlow.crypto_not_available");
  expect(
    screen.queryByRole("button", { name: "creditsFlow.retry" }),
  ).toBeNull();
  expect(complete).not.toHaveBeenCalled();
  expect(api.loadStripe).not.toHaveBeenCalled();
});

it("keeps the form available if secure wallet checkout cannot be started", async () => {
  api.checkout
    .mockResolvedValueOnce({
      publishableKey: "pk_test_fixture",
      clientSecret: "fixture_checkout",
    })
    .mockResolvedValueOnce({ error: "payment_unavailable" });
  api.loadStripe.mockResolvedValue({
    initCheckoutElementsSdk: () => ({
      loadActions: async () => ({
        type: "success",
        actions: { getSession: () => ({ canConfirm: false, livemode: false }) },
      }),
      on: vi.fn(),
      createPaymentElement: () => ({
        mount: vi.fn(),
        destroy: vi.fn(),
        on: (event: string, callback: () => void) => {
          if (event === "ready") callback();
        },
      }),
    }),
  });
  const complete = vi.fn();
  render(
    <StripeCheckoutForm
      mode="setup"
      amountUsd={10}
      crypto={false}
      onComplete={complete}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Google Pay" }));
  fireEvent.click(
    await screen.findByRole("button", { name: "creditsFlow.secureCheckout" }),
  );
  await screen.findByText("creditsFlow.payment_unavailable");
  expect(api.checkout).toHaveBeenLastCalledWith({
    data: { mode: "setup", amountUsd: 10, crypto: false, hosted: true },
  });
  fireEvent.click(screen.getByRole("button", { name: "creditsFlow.card" }));
  expect(
    screen.getByRole("button", { name: "creditsFlow.saveMethod" }),
  ).toBeDefined();
  expect(complete).not.toHaveBeenCalled();
});

it("switches payment panels and exposes the third method through the dropdown", async () => {
  api.checkout.mockResolvedValue({ error: "payment_not_configured" });
  const cryptoPurchase = vi.fn();
  render(
    <StripeCheckoutForm
      mode="setup"
      amountUsd={10}
      crypto={false}
      onComplete={vi.fn()}
      onCryptoPurchase={cryptoPurchase}
    />,
  );
  await screen.findByText("creditsFlow.payment_not_configured");
  fireEvent.click(screen.getByRole("button", { name: "Cash App Pay" }));
  expect(
    screen
      .getByRole("button", { name: "Cash App Pay" })
      .getAttribute("aria-pressed"),
  ).toBe("true");
  expect(screen.getByText("creditsFlow.cashAppUnavailable")).toBeDefined();
  expect(
    screen.queryByRole("button", { name: "creditsFlow.saveMethod" }),
  ).toBeNull();
  fireEvent.change(
    screen.getByRole("combobox", { name: "creditsFlow.moreMethods" }),
    { target: { value: "crypto" } },
  );
  expect(screen.queryByRole("button", { name: "Cash App Pay" })).toBeNull();
  expect(
    screen
      .getByRole("button", { name: "creditsFlow.crypto" })
      .getAttribute("aria-pressed"),
  ).toBe("true");
  fireEvent.click(
    screen.getByRole("button", { name: "creditsFlow.cryptoContinue" }),
  );
  expect(cryptoPurchase).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole("button", { name: "creditsFlow.card" }));
  expect(
    screen
      .getByRole("button", { name: "creditsFlow.card" })
      .getAttribute("aria-pressed"),
  ).toBe("true");
});

it('shows granted-credit guidance instead of purchase or saved-card controls when purchases are disabled', () => {
  render(<CreditsPaymentActions paymentMethodConfigured wallet={{ ...wallet, purchasesEnabled: false }} onRefresh={async () => {}} />);
  expect(screen.getByText('billing.purchasesDisabledBody')).toBeTruthy();
  expect(screen.queryByRole('button')).toBeNull();
  expect(api.checkout).not.toHaveBeenCalled();
  expect(api.loadStripe).not.toHaveBeenCalled();
});
