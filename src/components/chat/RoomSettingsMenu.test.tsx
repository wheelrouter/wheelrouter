// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { RoomSettingsMenu } from "./RoomSettingsMenu";

const labels = {
  menu: "Room settings",
  parameters: "Parameters",
  displayPreferences: "Display preferences",
  duplicateRoom: "Duplicate room",
  exportRoom: "Export room",
  getMarkdown: "Get Markdown",
  importRoom: "Import room",
  clearModels: "Clear models",
  clearChat: "Clear chat",
  confirmClearModels: "Remove every selected model?",
  confirmClearChat: "Delete every message in this chat?",
  cancel: "Cancel",
  confirm: "Confirm",
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function renderMenu(disabled?: ComponentProps<typeof RoomSettingsMenu>["disabled"]) {
  const callbacks = {
    onOpenParameters: vi.fn(),
    onOpenDisplayPreferences: vi.fn(),
    onDuplicateRoom: vi.fn(),
    onExportRoom: vi.fn(),
    onGetMarkdown: vi.fn(),
    onImportRoom: vi.fn(),
    onClearModels: vi.fn(),
    onClearChat: vi.fn(),
  };
  render(
    <RoomSettingsMenu labels={labels} disabled={disabled} {...callbacks} />,
  );
  return callbacks;
}

describe("RoomSettingsMenu", () => {
  it("exposes an accessible popover and restores trigger focus after Escape", () => {
    renderMenu();
    const trigger = screen.getByRole("button", { name: labels.menu });
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(trigger.getAttribute("aria-controls")).toBeTruthy();

    fireEvent.click(trigger);
    const menu = screen.getByRole("menu", { name: labels.menu });
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(menu.parentElement?.id).toBe(trigger.getAttribute("aria-controls"));

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("supports standard menu arrow, Home, and End navigation", () => {
    renderMenu({ clearModels: true });
    fireEvent.click(screen.getByRole("button", { name: labels.menu }));
    const enabledItems = screen
      .getAllByRole("menuitem")
      .filter((item) => !(item as HTMLButtonElement).disabled);
    expect(document.activeElement).toBe(enabledItems[0]);

    fireEvent.keyDown(enabledItems[0], { key: "End" });
    expect(document.activeElement).toBe(enabledItems.at(-1));
    fireEvent.keyDown(enabledItems.at(-1)!, { key: "ArrowDown" });
    expect(document.activeElement).toBe(enabledItems[0]);
    fireEvent.keyDown(enabledItems[0], { key: "ArrowUp" });
    expect(document.activeElement).toBe(enabledItems.at(-1));
    fireEvent.keyDown(enabledItems.at(-1)!, { key: "Home" });
    expect(document.activeElement).toBe(enabledItems[0]);
  });

  it("dismisses on outside pointer interaction and restores trigger focus", () => {
    renderMenu();
    const trigger = screen.getByRole("button", { name: labels.menu });
    fireEvent.click(trigger);
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("duplicates immediately but confirms before clearing models", () => {
    const callbacks = renderMenu();
    const trigger = screen.getByRole("button", { name: labels.menu });
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole("menuitem", { name: labels.parameters }));
    expect(callbacks.onOpenParameters).toHaveBeenCalledOnce();

    fireEvent.click(trigger);
    const displayPreferences = screen.getByRole("menuitem", {
      name: labels.displayPreferences,
    });
    expect(
      displayPreferences.getAttribute("data-chat-room-settings-action"),
    ).toBe("display-preferences");
    fireEvent.click(displayPreferences);
    expect(callbacks.onOpenDisplayPreferences).toHaveBeenCalledOnce();
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(trigger);

    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole("menuitem", { name: labels.duplicateRoom }));
    expect(callbacks.onDuplicateRoom).toHaveBeenCalledOnce();
    expect(screen.queryByRole("menu")).toBeNull();

    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole("menuitem", { name: labels.clearModels }));
    expect(callbacks.onClearModels).not.toHaveBeenCalled();
    expect(screen.getByRole("alertdialog").textContent).toContain(
      labels.confirmClearModels,
    );
    fireEvent.click(screen.getByRole("button", { name: labels.confirm }));
    expect(callbacks.onClearModels).toHaveBeenCalledOnce();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("exports immediately and forwards selected JSON files for import", () => {
    const callbacks = renderMenu();
    const trigger = screen.getByRole("button", { name: labels.menu });
    fireEvent.click(trigger);
    const exportAction = screen.getByRole("menuitem", {
      name: labels.exportRoom,
    });
    expect(exportAction.getAttribute("data-chat-room-settings-action")).toBe(
      "export-room",
    );
    fireEvent.click(exportAction);
    expect(callbacks.onExportRoom).toHaveBeenCalledOnce();
    expect(screen.queryByRole("menu")).toBeNull();

    fireEvent.click(trigger);
    const importAction = screen.getByRole("menuitem", {
      name: labels.importRoom,
    });
    expect(importAction.getAttribute("data-chat-room-settings-action")).toBe(
      "import-room",
    );
    const input = document.querySelector<HTMLInputElement>(
      '[data-chat-room-settings-import-input="true"]',
    )!;
    expect(input.accept).toBe("application/json,.json");
    const click = vi.spyOn(input, "click");
    fireEvent.click(importAction);
    expect(click).toHaveBeenCalledOnce();

    const file = new File(['{"title":"Imported"}'], "room.json", {
      type: "application/json",
    });
    fireEvent.change(input, { target: { files: [file] } });
    expect(callbacks.onImportRoom).toHaveBeenCalledWith(file);
    expect(input.value).toBe("");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("exports Markdown once and restores trigger focus", () => {
    const callbacks = renderMenu();
    const trigger = screen.getByRole("button", { name: labels.menu });
    fireEvent.click(trigger);
    const markdown = screen.getByRole("menuitem", { name: labels.getMarkdown });
    expect(markdown.getAttribute("data-chat-room-settings-action")).toBe("get-markdown");
    fireEvent.click(markdown);
    expect(callbacks.onGetMarkdown).toHaveBeenCalledOnce();
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("confirms clear chat and cancel never invokes a destructive callback", () => {
    const callbacks = renderMenu();
    const trigger = screen.getByRole("button", { name: labels.menu });
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole("menuitem", { name: labels.clearChat }));
    expect(callbacks.onClearChat).not.toHaveBeenCalled();
    expect(screen.getByRole("alertdialog").textContent).toContain(
      labels.confirmClearChat,
    );

    fireEvent.click(screen.getByRole("button", { name: labels.cancel }));
    expect(callbacks.onClearChat).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("menuitem", { name: labels.clearChat }));
    fireEvent.click(screen.getByRole("button", { name: labels.confirm }));
    expect(callbacks.onClearChat).toHaveBeenCalledOnce();
  });

  it("supports whole-menu and per-action disabled states", () => {
    const { unmount } = render(
      <RoomSettingsMenu
        labels={labels}
        disabled
        onOpenParameters={vi.fn()}
        onOpenDisplayPreferences={vi.fn()}
        onDuplicateRoom={vi.fn()}
        onExportRoom={vi.fn()}
        onGetMarkdown={vi.fn()}
        onImportRoom={vi.fn()}
        onClearModels={vi.fn()}
        onClearChat={vi.fn()}
      />,
    );
    expect(screen.getByRole("button", { name: labels.menu })).toHaveProperty(
      "disabled",
      true,
    );
    unmount();

    renderMenu({ clearModels: true });
    fireEvent.click(screen.getByRole("button", { name: labels.menu }));
    expect(
      screen.getByRole("menuitem", { name: labels.clearModels }),
    ).toHaveProperty("disabled", true);
    expect(
      screen.getByRole("menuitem", { name: labels.duplicateRoom }),
    ).toHaveProperty("disabled", false);

    cleanup();
    renderMenu({
      displayPreferences: true,
      exportRoom: true,
      importRoom: true,
    });
    fireEvent.click(screen.getByRole("button", { name: labels.menu }));
    expect(
      screen.getByRole("menuitem", { name: labels.displayPreferences }),
    ).toHaveProperty("disabled", true);
    expect(
      screen.getByRole("menuitem", { name: labels.exportRoom }),
    ).toHaveProperty("disabled", true);
    expect(
      screen.getByRole("menuitem", { name: labels.importRoom }),
    ).toHaveProperty("disabled", true);
  });
});
