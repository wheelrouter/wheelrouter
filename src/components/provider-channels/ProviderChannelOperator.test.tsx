// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  ProviderChannelOperator,
  type ProviderChannelOperatorLabels,
  type ProviderChannelOperatorRecord,
} from "./ProviderChannelOperator";

const labels: ProviderChannelOperatorLabels = {
  actions: "Actions",
  channel: "Channel",
  credentialConfigured: "Credential configured",
  credentialMissing: "Credential missing",
  credentials: "Credentials",
  dataPolicy: "Data policy",
  disable: "Disable",
  disabled: "Disabled",
  degraded: "Degraded",
  empty: "No provider channels",
  enable: "Enable",
  enabled: "Enabled",
  failureCount: (count) => `${count} failures`,
  features: "Features",
  health: "Health",
  priority: "Priority",
  recoveryDue: "Recovery probe due",
  recoveryNotRequired: "No recovery probe required",
  recoveryScheduled: (timestamp) => `Recovery after ${timestamp}`,
  saveRouting: "Save routing",
  streaming: "Streaming",
  structuredOutputs: "Structured outputs",
  tableLabel: "Provider channels",
  tools: "Tools",
  weight: "Weight",
};

const channel: ProviderChannelOperatorRecord = {
  dataPolicy: "zero-data-retention",
  failureCount: 3,
  features: { streaming: true, structuredOutputs: false, tools: true },
  id: "channel-1",
  keyConfigured: true,
  name: "Primary OpenAI",
  nextRecoveryProbeAt: "2026-09-24T05:00:00.000Z",
  priority: 10,
  provider: "openai",
  status: "degraded",
  weight: 80,
};

afterEach(cleanup);

describe("ProviderChannelOperator", () => {
  it("shows safe health, credential, recovery and capability state", () => {
    render(
      <ProviderChannelOperator
        channels={[channel]}
        labels={labels}
        now="2026-09-24T04:00:00.000Z"
        onEnabledChange={vi.fn()}
        onRoutingChange={vi.fn()}
      />,
    );

    const table = screen.getByRole("table", { name: labels.tableLabel });
    expect(within(table).getByText("Degraded")).toBeTruthy();
    expect(within(table).getByText("3 failures")).toBeTruthy();
    expect(
      within(table).getByText("Recovery after 2026-09-24T05:00:00.000Z"),
    ).toBeTruthy();
    expect(within(table).getByText("Credential configured")).toBeTruthy();
    expect(within(table).getByText("Streaming")).toBeTruthy();
    expect(within(table).getByText("Tools")).toBeTruthy();
    expect(within(table).queryByText("Structured outputs")).toBeNull();
    expect(within(table).getByText("zero-data-retention")).toBeTruthy();
  });

  it("submits controlled priority, weight and enablement callbacks", () => {
    const onEnabledChange = vi.fn();
    const onRoutingChange = vi.fn();
    render(
      <ProviderChannelOperator
        channels={[channel]}
        labels={labels}
        onEnabledChange={onEnabledChange}
        onRoutingChange={onRoutingChange}
      />,
    );

    const priority = screen.getByRole("spinbutton", {
      name: "Primary OpenAI: Priority",
    });
    const weight = screen.getByRole("spinbutton", {
      name: "Primary OpenAI: Weight",
    });
    fireEvent.change(priority, { target: { value: "4" } });
    fireEvent.change(weight, { target: { value: "55" } });
    fireEvent.click(screen.getByRole("button", { name: "Save routing" }));
    expect(onRoutingChange).toHaveBeenCalledWith("channel-1", {
      priority: 4,
      weight: 55,
    });

    fireEvent.click(screen.getByRole("button", { name: "Disable" }));
    expect(onEnabledChange).toHaveBeenCalledWith("channel-1", false);
  });

  it("disables all mutation controls for pending rows", () => {
    const onEnabledChange = vi.fn();
    const onRoutingChange = vi.fn();
    render(
      <ProviderChannelOperator
        channels={[channel]}
        labels={labels}
        onEnabledChange={onEnabledChange}
        onRoutingChange={onRoutingChange}
        pendingIds={[channel.id]}
      />,
    );

    for (const control of [
      ...screen.getAllByRole("spinbutton"),
      ...screen.getAllByRole("button"),
    ]) {
      expect(control).toHaveProperty("disabled", true);
    }
    fireEvent.click(screen.getByRole("button", { name: "Disable" }));
    expect(onEnabledChange).not.toHaveBeenCalled();
    expect(onRoutingChange).not.toHaveBeenCalled();
  });

  it("keeps card-transformed rows and fields semantically labelled on mobile", () => {
    const { container } = render(
      <ProviderChannelOperator
        channels={[channel]}
        labels={labels}
        onEnabledChange={vi.fn()}
        onRoutingChange={vi.fn()}
      />,
    );

    expect(screen.getByRole("row", { name: "Primary OpenAI (openai)" })).toBeTruthy();
    const cells = [...container.querySelectorAll("tbody td")];
    expect(cells.map((cell) => cell.getAttribute("data-label"))).toEqual([
      "Channel",
      "Health",
      "Credentials",
      "Features",
      "Data policy",
      "Priority",
      "Weight",
      "Actions",
    ]);
    expect(screen.getByRole("spinbutton", { name: "Primary OpenAI: Priority" })).toBeTruthy();
    expect(screen.getByRole("spinbutton", { name: "Primary OpenAI: Weight" })).toBeTruthy();
  });

  it("does not render credential references, values, or configured base URLs", () => {
    const unsafeInput = {
      ...channel,
      baseUrl: "https://user:secret@provider.invalid/v1",
      keyReference: "env:REAL_PROVIDER_KEY",
      secretValue: "never-render-this-secret",
    } as ProviderChannelOperatorRecord;
    const { container } = render(
      <ProviderChannelOperator
        channels={[unsafeInput]}
        labels={labels}
        onEnabledChange={vi.fn()}
        onRoutingChange={vi.fn()}
      />,
    );

    expect(container.textContent).not.toContain("REAL_PROVIDER_KEY");
    expect(container.textContent).not.toContain("never-render-this-secret");
    expect(container.textContent).not.toContain("provider.invalid");
  });
});
