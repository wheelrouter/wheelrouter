// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { SessionZdrControl } from "./SessionZdrControl";

const labels = {
  title: "Zero data retention",
  description: "Do not retain provider request data for this chat session.",
  enabled: "On",
  disabled: "Off",
};

afterEach(cleanup);

describe("SessionZdrControl", () => {
  it("exposes the controlled state, description, and explicit data hooks", () => {
    const { container } = render(
      <SessionZdrControl
        enabled
        labels={labels}
        onChange={vi.fn()}
      />,
    );

    const control = container.querySelector(
      '[data-chat-session-zdr="control"]',
    );
    const toggle = screen.getByRole("switch", { name: labels.title });
    const describedBy = toggle.getAttribute("aria-describedby")?.split(" ");

    expect(control).toBeTruthy();
    expect(toggle.getAttribute("data-chat-session-zdr")).toBe("switch");
    expect(toggle.getAttribute("aria-checked")).toBe("true");
    expect(describedBy).toHaveLength(2);
    expect(describedBy?.map((id) => document.getElementById(id)?.textContent)).toEqual([
      labels.description,
      labels.enabled,
    ]);
    expect(screen.getByText(labels.enabled).getAttribute("aria-live")).toBe(
      "polite",
    );
  });

  it("requests the opposite state without managing persistence", () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <SessionZdrControl
        enabled={false}
        labels={labels}
        onChange={onChange}
      />,
    );

    const toggle = screen.getByRole("switch", { name: labels.title });
    fireEvent.click(toggle);

    expect(onChange).toHaveBeenCalledWith(true);
    expect(toggle.getAttribute("aria-checked")).toBe("false");

    rerender(
      <SessionZdrControl enabled labels={labels} onChange={onChange} />,
    );
    fireEvent.click(screen.getByRole("switch", { name: labels.title }));
    expect(onChange).toHaveBeenLastCalledWith(false);
  });

  it("prevents changes while disabled", () => {
    const onChange = vi.fn();
    render(
      <SessionZdrControl
        disabled
        enabled={false}
        labels={labels}
        onChange={onChange}
      />,
    );

    const toggle = screen.getByRole("switch", { name: labels.title });
    expect((toggle as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(toggle);
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByText(labels.disabled)).toBeTruthy();
  });
});
