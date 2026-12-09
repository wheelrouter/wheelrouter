// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InsufficientCreditsDialog } from "./InsufficientCreditsDialog";

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute("open");
  };
});
afterEach(cleanup);
describe("Insufficient credits recovery", () => {
  it("opens an accessible modal with a credits destination and a free-model action", () => {
    const onFreeModels = vi.fn();
    const onClose = vi.fn();
    render(
      <InsufficientCreditsDialog
        onClose={onClose}
        onFreeModels={onFreeModels}
      />,
    );
    expect(screen.getByRole("dialog").getAttribute("open")).toBe("");
    expect(
      screen
        .getByRole("link", { name: "chatCredits.buy" })
        .getAttribute("href"),
    ).toBe("/dashboard#credits");
    fireEvent.click(screen.getByRole("button", { name: "chatCredits.free" }));
    expect(onFreeModels).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "chatCredits.close" }));
    expect(onClose).toHaveBeenCalledOnce();
  });
  it("handles Escape without leaving stale dialog state behind", () => {
    const onClose = vi.fn();
    render(
      <InsufficientCreditsDialog onClose={onClose} onFreeModels={vi.fn()} />,
    );
    fireEvent(
      screen.getByRole("dialog"),
      new Event("cancel", { bubbles: false, cancelable: true }),
    );
    expect(onClose).toHaveBeenCalledOnce();
  });
});
