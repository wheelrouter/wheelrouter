// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  ProviderChannelOperatorController,
  type ProviderChannelOperatorControllerLabels,
} from "./ProviderChannelOperatorController";
import type { ProviderChannelOperatorLabels } from "./ProviderChannelOperator";

const operator: ProviderChannelOperatorLabels = {
  actions: "Actions", channel: "Channel", credentialConfigured: "Configured",
  credentialMissing: "Missing", credentials: "Credentials", dataPolicy: "Policy",
  disable: "Disable", disabled: "Disabled", degraded: "Degraded", empty: "Empty",
  enable: "Enable", enabled: "Enabled", failureCount: (count) => `${count} failures`,
  features: "Features", health: "Health", priority: "Priority", recoveryDue: "Due",
  recoveryNotRequired: "Not required", recoveryScheduled: (value) => `After ${value}`,
  saveRouting: "Save routing", streaming: "Streaming", structuredOutputs: "Structured",
  tableLabel: "Provider channels", tools: "Tools", weight: "Weight",
};

const labels: ProviderChannelOperatorControllerLabels = {
  loadFailed: "Could not load channels",
  loading: "Loading channels",
  operator,
  retry: "Retry",
  updateFailed: "Could not update channel",
  updateSucceeded: "Channel updated",
};

const safeChannel = {
  data_policy: "configurable",
  failure_count: 0,
  features: { streaming: true, structured_outputs: true, tools: true },
  id: "channel-1",
  key_configured: true,
  name: "Primary",
  next_recovery_probe_at: null,
  priority: 10,
  provider: "openai",
  status: "enabled",
  weight: 100,
};

function listResponse(channel: Record<string, unknown> = safeChannel) {
  return Response.json({ data: [channel], object: "list" });
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("ProviderChannelOperatorController", () => {
  it("loads through the same-origin BFF without reading or persisting a browser secret", async () => {
    const fetcher = vi.fn().mockResolvedValue(listResponse({
      ...safeChannel,
      base_url: "https://user:secret@provider.invalid/v1",
      key_reference: "secret/provider/key",
      future_private_field: "do-not-render",
    }));
    const storageGet = vi.spyOn(Storage.prototype, "getItem");
    const storageSet = vi.spyOn(Storage.prototype, "setItem");
    render(<ProviderChannelOperatorController fetcher={fetcher} labels={labels} />);

    expect(await screen.findByRole("table", { name: operator.tableLabel })).toBeTruthy();
    const [url, init] = fetcher.mock.calls[0];
    expect(url).toBe("/api/provider-channels");
    expect(init).toEqual({ credentials: "same-origin", method: "GET" });
    expect(init.headers).toBeUndefined();
    expect(init.body).toBeUndefined();
    expect(document.body.textContent).not.toContain("provider.invalid");
    expect(document.body.textContent).not.toContain("secret/provider/key");
    expect(document.body.textContent).not.toContain("do-not-render");
    expect(storageGet).not.toHaveBeenCalled();
    expect(storageSet).not.toHaveBeenCalled();
  });

  it("PATCHes camelCase routing fields, blocks duplicate submission, and refreshes", async () => {
    let resolvePatch: ((response: Response) => void) | undefined;
    const fetcher = vi.fn()
      .mockResolvedValueOnce(listResponse())
      .mockImplementationOnce(() => new Promise<Response>((resolve) => { resolvePatch = resolve; }))
      .mockResolvedValueOnce(listResponse({ ...safeChannel, priority: 4, weight: 55 }));
    const storageGet = vi.spyOn(Storage.prototype, "getItem");
    const storageSet = vi.spyOn(Storage.prototype, "setItem");
    render(<ProviderChannelOperatorController fetcher={fetcher} labels={labels} />);
    await screen.findByRole("table", { name: operator.tableLabel });

    fireEvent.change(screen.getByRole("spinbutton", { name: "Primary: Priority" }), { target: { value: "4" } });
    fireEvent.change(screen.getByRole("spinbutton", { name: "Primary: Weight" }), { target: { value: "55" } });
    const save = screen.getByRole("button", { name: operator.saveRouting });
    fireEvent.click(save);
    fireEvent.click(save);
    expect(fetcher).toHaveBeenCalledTimes(2);

    const [url, init] = fetcher.mock.calls[1];
    expect(url).toBe("/api/provider-channels/channel-1");
    expect(init).toEqual({
      body: JSON.stringify({ priority: 4, weight: 55 }),
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      method: "PATCH",
    });
    expect(init.headers).not.toHaveProperty("Authorization");
    expect(storageGet).not.toHaveBeenCalled();
    expect(storageSet).not.toHaveBeenCalled();
    resolvePatch?.(Response.json({ status: "ok" }));
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(3));
    expect(await screen.findByText(labels.updateSucceeded)).toBeTruthy();
  });

  it("recovers from load and mutation errors without showing response bodies", async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(new Response("credential-leak", { status: 500 }))
      .mockResolvedValueOnce(listResponse())
      .mockResolvedValueOnce(new Response("upstream-secret", { status: 500 }));
    render(<ProviderChannelOperatorController fetcher={fetcher} labels={labels} />);

    expect((await screen.findByRole("alert")).textContent).toContain(labels.loadFailed);
    expect(document.body.textContent).not.toContain("credential-leak");
    fireEvent.click(screen.getByRole("button", { name: labels.retry }));
    await screen.findByRole("table", { name: operator.tableLabel });
    fireEvent.click(screen.getByRole("button", { name: operator.disable }));
    expect((await screen.findByRole("alert")).textContent).toContain(labels.updateFailed);
    expect(document.body.textContent).not.toContain("upstream-secret");
    expect(fetcher.mock.calls[2][1]).toMatchObject({ body: JSON.stringify({ status: "disabled" }) });
  });

  it("fails closed when the safe response shape is invalid", async () => {
    const fetcher = vi.fn().mockResolvedValue(listResponse({ ...safeChannel, weight: "100" }));
    render(<ProviderChannelOperatorController fetcher={fetcher} labels={labels} />);
    expect((await screen.findByRole("alert")).textContent).toContain(labels.loadFailed);
    expect(screen.queryByRole("table")).toBeNull();
  });
});
