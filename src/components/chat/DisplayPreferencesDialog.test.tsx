// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  DisplayPreferencesDialog,
  type ChatDisplayPreferences,
} from "./DisplayPreferencesDialog";

const labels = {
  title: "Display preferences",
  description: "Choose how conversations are displayed.",
  density: "Density",
  comfortable: "Comfortable",
  compact: "Compact",
  lineWidth: "Line width",
  standard: "Standard",
  wide: "Wide",
  close: "Close display preferences",
};

const value: ChatDisplayPreferences = {
  density: "comfortable",
  lineWidth: "standard",
};

afterEach(cleanup);

describe("DisplayPreferencesDialog", () => {
  it("renders an accessible modal with grouped controlled preferences", () => {
    const onChange = vi.fn();

    render(
      <DisplayPreferencesDialog
        labels={labels}
        onChange={onChange}
        onClose={vi.fn()}
        open
        value={value}
      />,
    );

    const dialog = screen.getByRole("dialog", { name: labels.title });
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(dialog.getAttribute("data-chat-display-preferences")).toBe("dialog");
    expect(screen.getByText(labels.description)).toBeTruthy();

    const density = screen.getByRole("group", { name: labels.density });
    const lineWidth = screen.getByRole("group", { name: labels.lineWidth });
    expect(
      (within(density).getByRole("radio", {
        name: labels.comfortable,
      }) as HTMLInputElement).checked,
    ).toBe(true);
    expect(
      (within(lineWidth).getByRole("radio", {
        name: labels.standard,
      }) as HTMLInputElement).checked,
    ).toBe(true);

    fireEvent.click(within(density).getByRole("radio", { name: labels.compact }));
    fireEvent.click(within(lineWidth).getByRole("radio", { name: labels.wide }));

    expect(onChange).toHaveBeenNthCalledWith(1, {
      density: "compact",
      lineWidth: "standard",
    });
    expect(onChange).toHaveBeenNthCalledWith(2, {
      density: "comfortable",
      lineWidth: "wide",
    });
  });

  it("closes from Escape, the close button, and the backdrop only", () => {
    const onClose = vi.fn();
    const { container } = render(
      <DisplayPreferencesDialog
        labels={labels}
        onChange={vi.fn()}
        onClose={onClose}
        open
        value={value}
      />,
    );

    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: labels.close }));

    const backdrop = container.querySelector<HTMLElement>(
      '[data-chat-display-preferences="backdrop"]',
    );
    expect(backdrop).toBeTruthy();
    fireEvent.pointerDown(screen.getByRole("dialog"));
    fireEvent.pointerDown(backdrop!);

    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it("locks page scrolling, traps Tab, and recaptures programmatic focus", () => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "scroll";
    const { unmount } = render(
      <>
        <button type="button">Outside control</button>
        <DisplayPreferencesDialog
          labels={labels}
          onChange={vi.fn()}
          onClose={vi.fn()}
          open
          value={value}
        />
      </>,
    );

    const close = screen.getByRole("button", { name: labels.close });
    const last = screen.getByRole("radio", { name: labels.wide });
    const outside = screen.getByRole("button", { name: "Outside control" });
    expect(document.body.style.overflow).toBe("hidden");
    expect(document.activeElement).toBe(close);

    last.focus();
    fireEvent.keyDown(last, { key: "Tab" });
    expect(document.activeElement).toBe(close);
    fireEvent.keyDown(close, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(last);

    outside.focus();
    expect(document.activeElement).toBe(close);

    unmount();
    expect(document.body.style.overflow).toBe("scroll");
    document.body.style.overflow = previousOverflow;
  });

  it.each(["escape", "close", "backdrop"] as const)(
    "restores opener focus after %s closes the dialog",
    (method) => {
      function Harness() {
        const [open, setOpen] = useState(false);
        return (
          <>
            <button type="button" onClick={() => setOpen(true)}>
              Open display preferences
            </button>
            <DisplayPreferencesDialog
              labels={labels}
              onChange={vi.fn()}
              onClose={() => setOpen(false)}
              open={open}
              value={value}
            />
          </>
        );
      }

      render(<Harness />);
      const opener = screen.getByRole("button", {
        name: "Open display preferences",
      });
      opener.focus();
      fireEvent.click(opener);

      if (method === "escape") {
        fireEvent.keyDown(document, { key: "Escape" });
      } else if (method === "close") {
        fireEvent.click(screen.getByRole("button", { name: labels.close }));
      } else {
        fireEvent.pointerDown(
          document.querySelector(
            '[data-chat-display-preferences="backdrop"]',
          )!,
        );
      }

      expect(screen.queryByRole("dialog")).toBeNull();
      expect(document.activeElement).toBe(opener);
      expect(document.body.style.overflow).toBe("");
    },
  );

  it("does not render while closed", () => {
    render(
      <DisplayPreferencesDialog
        labels={labels}
        onChange={vi.fn()}
        onClose={vi.fn()}
        open={false}
        value={value}
      />,
    );

    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
