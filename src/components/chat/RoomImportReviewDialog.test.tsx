// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { RoomImportReviewDialog } from "./RoomImportReviewDialog";

const labels = {
  cancel: "Cancel",
  confirm: "Import room",
  messages: "messages",
  models: "models",
  notice: "Creates a new room.",
  title: "Review import",
};

afterEach(cleanup);

function renderDialog() {
  const onCancel = vi.fn();
  const onConfirm = vi.fn();
  render(
    <RoomImportReviewDialog
      labels={labels}
      room={{ messageCount: 2, modelCount: 1, title: "Imported room" }}
      onCancel={onCancel}
      onConfirm={onConfirm}
    />,
  );
  return { onCancel, onConfirm };
}

describe("RoomImportReviewDialog", () => {
  it("describes the import and focuses the confirm action", () => {
    renderDialog();
    expect(screen.getByRole("dialog", { name: labels.title })).toBeTruthy();
    expect(screen.getByText("2 messages · 1 models")).toBeTruthy();
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: labels.confirm }),
    );
  });

  it("traps Tab in both directions and recaptures escaped focus", () => {
    renderDialog();
    const cancel = screen.getByRole("button", { name: labels.cancel });
    const confirm = screen.getByRole("button", { name: labels.confirm });
    fireEvent.keyDown(confirm, { key: "Tab" });
    expect(document.activeElement).toBe(cancel);
    fireEvent.keyDown(cancel, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(confirm);
    document.body.focus();
    fireEvent.keyDown(document, { key: "Tab" });
    expect(document.activeElement).toBe(cancel);
  });

  it("cancels on Escape and pointer interaction with the backdrop only", () => {
    const first = renderDialog();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(first.onCancel).toHaveBeenCalledOnce();
    cleanup();
    const second = renderDialog();
    const backdrop = document.querySelector(
      '[data-chat-room-import-review="true"]',
    )!;
    fireEvent.pointerDown(screen.getByRole("dialog"));
    expect(second.onCancel).not.toHaveBeenCalled();
    fireEvent.pointerDown(backdrop);
    expect(second.onCancel).toHaveBeenCalledOnce();
    expect(second.onConfirm).not.toHaveBeenCalled();
  });

  it.each(["escape", "cancel", "backdrop"] as const)(
    "restores opener focus after %s closes the dialog",
    (method) => {
      function Harness() {
        const [open, setOpen] = useState(false);
        return (
          <>
            <button type="button" onClick={() => setOpen(true)}>
              Open settings
            </button>
            {open ? (
              <RoomImportReviewDialog
                labels={labels}
                room={{
                  messageCount: 2,
                  modelCount: 1,
                  title: "Imported room",
                }}
                onCancel={() => setOpen(false)}
                onConfirm={() => setOpen(false)}
              />
            ) : null}
          </>
        );
      }

      render(<Harness />);
      const opener = screen.getByRole("button", { name: "Open settings" });
      opener.focus();
      fireEvent.click(opener);
      if (method === "escape") {
        fireEvent.keyDown(document, { key: "Escape" });
      } else if (method === "cancel") {
        fireEvent.click(screen.getByRole("button", { name: labels.cancel }));
      } else {
        fireEvent.pointerDown(
          document.querySelector('[data-chat-room-import-review="true"]')!,
        );
      }
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(document.activeElement).toBe(opener);
    },
  );
});
